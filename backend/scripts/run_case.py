"""Run a synthetic case through the LakCivics ADK preflight pipeline.

Usage:
    uv run python -m scripts.run_case ../data/synthetic/case_02 --lang si
"""

import argparse
import asyncio
import json
from pathlib import Path
import sys

from agents.coordinator import run_preflight
from schemas.models import LanguageCode, PreflightReport, TraceStep


def _print_trace(traces: list[TraceStep]) -> None:
    print("\n=== AGENT TRACE ===")
    header = f"{'Agent':24} {'Model':24} {'Latency':>9} {'Tokens(in/out)':>16} {'Status':>8}  Detail"
    print(header)
    print("-" * len(header))
    for step in traces:
        model_str = step.model or "-"
        tokens_str = f"{step.input_tokens}/{step.output_tokens}"
        print(
            f"{step.agent:24} {model_str:24} {step.latency_ms:>7}ms {tokens_str:>16} "
            f"{step.status:>8}  {step.detail or ''}"
        )


def _print_report(report: PreflightReport) -> None:
    print("\n=== PREFLIGHT REPORT ===")
    print(f"Case ID   : {report.case_id}")
    print(f"Language  : {report.language}")
    print(
        f"Readiness : {report.readiness * 100:.1f}% ({report.readiness_label})"
    )
    print(f"\nSummary:\n{report.summary}")

    print("\nChecks:")
    for chk in report.checks:
        print(f"  - [{chk.result.upper():7}] {chk.rule_id}: {chk.reason}")
        for ev in chk.evidence:
            print(f"      evidence: {ev}")

    print(f"\nJourney (trips needed: {report.trips_needed}):")
    if not report.journey:
        print("  - No remedial office visits needed.")
    else:
        for step in report.journey:
            rules_str = ", ".join(step.rule_ids)
            print(
                f"  {step.order}. [{step.office_type}] ({rules_str}) {step.action}"
            )

    if report.unknowns:
        print("\nUnknowns:")
        for item in report.unknowns:
            print(f"  - {item}")

    print(f"\nDisclaimer:\n{report.disclaimer}\n")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run a LakCivics passport preflight case."
    )
    parser.add_argument(
        "case_dir",
        type=Path,
        help="Path to the synthetic case folder containing case.json and documents/",
    )
    parser.add_argument(
        "--lang",
        choices=("en", "si", "ta"),
        default="en",
        help="Output report language (en, si, or ta).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        dest="as_json",
        help="Output raw JSON instead of formatted text.",
    )
    args = parser.parse_args()

    language: LanguageCode = args.lang
    report, traces = asyncio.run(run_preflight(args.case_dir, language=language))

    if args.as_json:
        payload = {
            "report": report.model_dump(mode="json"),
            "trace": [t.model_dump(mode="json") for t in traces],
        }
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        _print_trace(traces)
        _print_report(report)

    return 0


if __name__ == "__main__":
    sys.exit(main())
