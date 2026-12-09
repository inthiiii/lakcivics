import json
from pathlib import Path
import time
from typing import Any, AsyncGenerator
import uuid

from google.adk.agents import BaseAgent, ParallelAgent, SequentialAgent
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.adk.tools import FunctionTool
from google.genai import types

from agents.document_agent import ALLOWED_EXTENSIONS, extract_documents_parallel
from agents.report_agent import write_preflight_report
from app.config import get_settings
from schemas.models import (
    CheckResult,
    ExtractedDocument,
    JourneyPlan,
    LanguageCode,
    PreflightReport,
    Rule,
    TraceStep,
)
from tools.checks import run_all_checks
from tools.journey import build_journey_plan
from tools.retrieval import (
    DEFAULT_RULES_PATH,
    filter_applicable_rules,
    load_or_compute_rule_embeddings,
    load_rules,
    retrieve_related_rules_for_documents,
)


def _run_deterministic_checks_tool(
    rules_payload: list[dict[str, Any]],
    documents_payload: list[dict[str, Any]],
    answers: dict[str, Any],
) -> list[dict[str, Any]]:
    """ADK FunctionTool wrapper for deterministic rule checks."""
    rules = [Rule.model_validate(r) for r in rules_payload]
    docs = [ExtractedDocument.model_validate(d) for d in documents_payload]
    results = run_all_checks(rules, docs, answers)
    return [r.model_dump(mode="json") for r in results]


def _build_journey_plan_tool(
    rules_payload: list[dict[str, Any]],
    checks_payload: list[dict[str, Any]],
) -> dict[str, Any]:
    """ADK FunctionTool wrapper for NetworkX journey ordering."""
    rules = [Rule.model_validate(r) for r in rules_payload]
    checks = [CheckResult.model_validate(c) for c in checks_payload]
    plan = build_journey_plan(rules, checks)
    return plan.model_dump(mode="json")


CHECKS_FUNCTION_TOOL = FunctionTool(func=_run_deterministic_checks_tool)
JOURNEY_FUNCTION_TOOL = FunctionTool(func=_build_journey_plan_tool)


class DocumentIntelligenceAgent(BaseAgent):
    """ADK agent wrapping parallel Gemini document extraction."""

    async def _run_async_impl(
        self, ctx: InvocationContext
    ) -> AsyncGenerator[Event, None]:
        started = time.perf_counter()
        raw_paths: list[str] = ctx.session.state.get("file_paths", [])
        file_paths = [Path(p) for p in raw_paths]
        try:
            docs, usages = await extract_documents_parallel(file_paths)
            latency_ms = int((time.perf_counter() - started) * 1000)
            total_in = sum(u.input_tokens for u in usages)
            total_out = sum(u.output_tokens for u in usages)
            model_used = usages[0].model if usages else get_settings().gemini_model_fast
            trace = TraceStep(
                agent=self.name,
                model=model_used,
                latency_ms=latency_ms,
                input_tokens=total_in,
                output_tokens=total_out,
                status="ok",
                detail=f"Extracted {len(docs)} document(s)",
            )
            yield Event(
                author=self.name,
                actions=EventActions(
                    state_delta={
                        "extracted_documents": [d.model_dump(mode="json") for d in docs],
                        "trace_document_agent": trace.model_dump(mode="json"),
                    }
                ),
            )
        except Exception as exc:
            latency_ms = int((time.perf_counter() - started) * 1000)
            trace = TraceStep(
                agent=self.name,
                model=get_settings().gemini_model_fast,
                latency_ms=latency_ms,
                status="error",
                detail=str(exc),
            )
            yield Event(
                author=self.name,
                actions=EventActions(
                    state_delta={
                        "extracted_documents": [],
                        "trace_document_agent": trace.model_dump(mode="json"),
                    }
                ),
            )
            raise


class PolicyRetrievalAgent(BaseAgent):
    """ADK agent wrapping safe rule filtering and rule embedding cache warm-up."""

    async def _run_async_impl(
        self, ctx: InvocationContext
    ) -> AsyncGenerator[Event, None]:
        started = time.perf_counter()
        service: str = ctx.session.state.get("service", "passport")
        answers: dict[str, Any] = ctx.session.state.get("answers", {})
        rules_path_str: str | None = ctx.session.state.get("rules_path")
        rules_path = Path(rules_path_str) if rules_path_str else DEFAULT_RULES_PATH

        # Explicit rules file (tests, scripts) or the officer-approved active versions in the database.
        if rules_path_str:
            all_rules = load_rules(rules_path)
        else:
            from app.db import get_engine
            from tools.rule_store import active_rules

            all_rules = active_rules(get_engine())
        applicable_rules = filter_applicable_rules(all_rules, service=service, answers=answers)

        embed_detail = f"Loaded {len(applicable_rules)} applicable rule(s)"
        embed_model = get_settings().gemini_model_embed
        try:
            load_or_compute_rule_embeddings(applicable_rules)
            embed_detail += " (embeddings cached)"
        except Exception as exc:
            embed_detail += f" (embedding cache skipped: {type(exc).__name__})"

        latency_ms = int((time.perf_counter() - started) * 1000)
        trace = TraceStep(
            agent=self.name,
            model=embed_model,
            latency_ms=latency_ms,
            status="ok",
            detail=embed_detail,
        )
        yield Event(
            author=self.name,
            actions=EventActions(
                state_delta={
                    "applicable_rules": [r.model_dump(mode="json") for r in applicable_rules],
                    "trace_policy_agent": trace.model_dump(mode="json"),
                }
            ),
        )


class ChecksAndJourneyAgent(BaseAgent):
    """ADK agent executing deterministic checks and journey ordering via ADK FunctionTools."""

    async def _run_async_impl(
        self, ctx: InvocationContext
    ) -> AsyncGenerator[Event, None]:
        rules_payload: list[dict[str, Any]] = ctx.session.state.get("applicable_rules", [])
        docs_payload: list[dict[str, Any]] = ctx.session.state.get("extracted_documents", [])
        answers: dict[str, Any] = ctx.session.state.get("answers", {})

        # Optional semantic cross-reference between extracted docs and rules.
        related_rules: dict[str, list[tuple[str, float]]] = {}
        try:
            rules = [Rule.model_validate(r) for r in rules_payload]
            docs = [ExtractedDocument.model_validate(d) for d in docs_payload]
            related_rules = retrieve_related_rules_for_documents(rules, docs, top_k=3)
        except Exception:
            related_rules = {}

        t0 = time.perf_counter()
        checks_payload = CHECKS_FUNCTION_TOOL.func(rules_payload, docs_payload, answers)
        checks_ms = int((time.perf_counter() - t0) * 1000)
        trace_checks = TraceStep(
            agent="deterministic_checks",
            model=None,
            latency_ms=checks_ms,
            status="ok",
            detail=f"Evaluated {len(checks_payload)} rule(s)",
        )

        t1 = time.perf_counter()
        journey_payload = JOURNEY_FUNCTION_TOOL.func(rules_payload, checks_payload)
        journey_ms = int((time.perf_counter() - t1) * 1000)
        journey_error = journey_payload.get("error")
        trace_journey = TraceStep(
            agent="journey_planner",
            model=None,
            latency_ms=journey_ms,
            status="error" if journey_error else "ok",
            detail=(
                journey_error
                if journey_error
                else f"Planned {len(journey_payload.get('steps', []))} step(s), "
                f"{journey_payload.get('trips_needed', 0)} trip(s)"
            ),
        )

        yield Event(
            author=self.name,
            actions=EventActions(
                state_delta={
                    "related_rules": related_rules,
                    "check_results": checks_payload,
                    "journey_plan": journey_payload,
                    "trace_checks_tool": trace_checks.model_dump(mode="json"),
                    "trace_journey_tool": trace_journey.model_dump(mode="json"),
                }
            ),
        )


class ReportWriterAgent(BaseAgent):
    """ADK agent wrapping localized PreflightReport generation."""

    async def _run_async_impl(
        self, ctx: InvocationContext
    ) -> AsyncGenerator[Event, None]:
        started = time.perf_counter()
        case_id: str = ctx.session.state.get("case_id", "unknown-case")
        language: LanguageCode = ctx.session.state.get("language", "en")
        rules = [Rule.model_validate(r) for r in ctx.session.state.get("applicable_rules", [])]
        checks = [
            CheckResult.model_validate(c) for c in ctx.session.state.get("check_results", [])
        ]
        journey_plan = JourneyPlan.model_validate(
            ctx.session.state.get("journey_plan", {"steps": [], "trips_needed": 0})
        )

        report, usage = await write_preflight_report(
            case_id=case_id,
            language=language,
            rules=rules,
            checks=checks,
            journey_plan=journey_plan,
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        trace = TraceStep(
            agent=self.name,
            model=usage.model,
            latency_ms=latency_ms,
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            status="ok",
            detail=f"Generated report in '{language}'",
        )
        yield Event(
            author=self.name,
            actions=EventActions(
                state_delta={
                    "preflight_report": report.model_dump(mode="json"),
                    "trace_report_agent": trace.model_dump(mode="json"),
                }
            ),
        )


def build_coordinator() -> SequentialAgent:
    """Create the ADK SequentialAgent[ParallelAgent(doc, policy) -> checks+journey -> report]."""
    doc_agent = DocumentIntelligenceAgent(name="document_intelligence")
    policy_agent = PolicyRetrievalAgent(name="policy_retrieval")
    parallel_stage = ParallelAgent(
        name="extract_and_retrieve",
        sub_agents=[doc_agent, policy_agent],
    )
    checks_journey_agent = ChecksAndJourneyAgent(name="checks_and_journey")
    report_agent = ReportWriterAgent(name="report_writer")
    return SequentialAgent(
        name="lakcivics_coordinator",
        sub_agents=[parallel_stage, checks_journey_agent, report_agent],
    )


class DocumentReadError(RuntimeError):
    """Gemini couldn't read the documents (quota, outage). The run stops instead of guessing."""


# Which session-state trace keys each ADK agent writes, in pipeline order.
AGENT_TRACE_KEYS: dict[str, list[str]] = {
    "document_intelligence": ["trace_document_agent"],
    "policy_retrieval": ["trace_policy_agent"],
    "checks_and_journey": ["trace_checks_tool", "trace_journey_tool"],
    "report_writer": ["trace_report_agent"],
}
PIPELINE_STAGES = list(AGENT_TRACE_KEYS)


async def stream_preflight_inputs(
    *,
    case_id: str,
    service: str,
    answers: dict[str, Any],
    district: str,
    file_paths: list[Path],
    language: LanguageCode = "en",
    rules_path: Path | None = None,
) -> AsyncGenerator[dict[str, Any], None]:
    """Run the ADK pipeline, yielding a progress event as each agent finishes.

    Yields {"type": "stage", "agent": name, "traces": [...]} per agent, then
    {"type": "result", "report": PreflightReport, "trace": [TraceStep], "rules": [Rule]}.
    """
    session_service = InMemorySessionService()
    session_id = f"preflight-{uuid.uuid4().hex[:12]}"
    user_id = "anonymous-citizen"
    app_name = "lakcivics"

    initial_state: dict[str, Any] = {
        "case_id": case_id,
        "service": service,
        "answers": answers,
        "district": district,
        "language": language,
        "file_paths": [str(p.resolve()) for p in file_paths],
    }
    if rules_path is not None:
        initial_state["rules_path"] = str(rules_path.resolve())

    await session_service.create_session(
        app_name=app_name,
        user_id=user_id,
        session_id=session_id,
        state=initial_state,
    )

    runner = Runner(app_name=app_name, agent=build_coordinator(), session_service=session_service)
    trigger_message = types.Content(
        role="user",
        parts=[types.Part.from_text(text=f"Run {service} preflight check for case {case_id}.")],
    )

    async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=trigger_message):
        keys = AGENT_TRACE_KEYS.get(event.author or "")
        delta = event.actions.state_delta if event.actions else None
        # No documents read means no evidence: stop here rather than report every document as missing.
        doc_trace = (delta or {}).get("trace_document_agent")
        if doc_trace and doc_trace.get("status") == "error":
            raise DocumentReadError(doc_trace.get("detail") or "Document extraction failed")
        if keys and delta:
            yield {
                "type": "stage",
                "agent": event.author,
                "traces": [delta[k] for k in keys if k in delta],
            }

    final_session = await session_service.get_session(app_name=app_name, user_id=user_id, session_id=session_id)
    assert final_session is not None
    state = final_session.state
    traces = [
        TraceStep.model_validate(state[key])
        for keys in AGENT_TRACE_KEYS.values()
        for key in keys
        if key in state
    ]
    yield {
        "type": "result",
        "report": PreflightReport.model_validate(state["preflight_report"]),
        "trace": traces,
        "rules": [Rule.model_validate(r) for r in state.get("applicable_rules", [])],
        "documents": [ExtractedDocument.model_validate(d) for d in state.get("extracted_documents", [])],
    }


async def run_preflight_inputs(
    *,
    case_id: str,
    service: str,
    answers: dict[str, Any],
    district: str,
    file_paths: list[Path],
    language: LanguageCode = "en",
    rules_path: Path | None = None,
) -> tuple[PreflightReport, list[TraceStep]]:
    """Run the full ADK preflight pipeline on structured inputs and local files."""
    async for item in stream_preflight_inputs(
        case_id=case_id,
        service=service,
        answers=answers,
        district=district,
        file_paths=file_paths,
        language=language,
        rules_path=rules_path,
    ):
        if item["type"] == "result":
            return item["report"], item["trace"]
    raise RuntimeError("Preflight pipeline finished without a report")


async def run_preflight(
    case_dir: Path,
    language: LanguageCode = "en",
) -> tuple[PreflightReport, list[TraceStep]]:
    """Load a synthetic case directory and run the full ADK preflight pipeline."""
    resolved_dir = case_dir.resolve()
    case_json_path = resolved_dir / "case.json"
    if not case_json_path.is_file():
        raise FileNotFoundError(f"case.json not found in {resolved_dir}")

    case_data = json.loads(case_json_path.read_text(encoding="utf-8"))
    docs_dir = resolved_dir / "documents"
    file_paths: list[Path] = []
    if docs_dir.is_dir():
        for entry in sorted(docs_dir.iterdir()):
            if entry.is_file() and entry.suffix.lower() in ALLOWED_EXTENSIONS:
                file_paths.append(entry)

    return await run_preflight_inputs(
        case_id=case_data.get("case_id", resolved_dir.name),
        service=case_data.get("service", "passport"),
        answers=case_data.get("answers", {}),
        district=case_data.get("district", "Colombo"),
        file_paths=file_paths,
        language=language,
    )
