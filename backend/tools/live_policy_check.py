"""Live Policy Mirror check with real Gemini, on a throwaway database.

Runs the officer loop end to end: compare sources -> approve the PP-DOC-05 proposal
-> re-run sample case_03 -> report whether the blocker cleared. The dev database is
not touched. A side effect is a warm extraction cache in backend/.cache/extractions,
which lets later re-runs of case_03 skip Gemini.

    uv run python -m tools.live_policy_check
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine

import app.officer as officer_module
import app.users as users_module
from app import auth as auth_module
from app.auth import AuthUser
from app.main import app
from schemas.users import UserProfile
from tools.rule_store import seed_rules

RULE = "PP-DOC-05"
CASE = "case_03"


def main() -> int:
    tmp = Path(tempfile.mkdtemp()) / "live.db"
    engine = create_engine(f"sqlite:///{tmp}")
    SQLModel.metadata.create_all(engine)
    seed_rules(engine)
    for mod in (users_module, officer_module):
        mod.get_engine = lambda: engine  # type: ignore[attr-defined]
    with Session(engine) as s:
        s.add(UserProfile(uid="live", role="officer", language="en", display_name="Live check"))
        s.commit()
    auth_module.verify_token = lambda t: AuthUser(uid="live", email=None, name=None, provider="google.com")  # type: ignore[assignment]
    h = {"Authorization": "Bearer live"}
    c = TestClient(app)

    r = c.post("/officer/conflicts/scan", headers=h)
    print("scan:", r.status_code, r.json())
    if r.status_code != 200:
        return 1

    conflicts = c.get("/officer/conflicts", headers=h).json()
    for x in conflicts:
        print(f"  {x['rule_id']}: status={x['status']} headline={x.get('headline')!r}")
    target = next((x for x in conflicts if x["rule_id"] == RULE and x["status"] == "open"), None)
    if not target:
        print(f"FAIL: Gemini did not flag {RULE} as a conflict")
        return 1

    detail = c.get(f"/officer/conflicts/{target['id']}", headers=h).json()
    proposed = (detail.get("analysis") or {}).get("proposed_change")
    print("Gemini proposal:", json.dumps(proposed, indent=2))

    r = c.post(f"/officer/conflicts/{target['id']}/review", headers=h,
               json={"decision": "approve", "note": "Live check"})
    print("approve (Gemini's proposal):", r.status_code)
    if r.status_code != 200:
        print("  ", r.json())
        return 1

    r = c.post("/officer/replay", headers=h, json={"case_id": CASE})
    print("replay:", r.status_code)
    if r.status_code != 200:
        print("  ", r.json())
        return 1
    body = r.json()
    before = next(x for x in body["before"] if x["rule_id"] == RULE)
    after = next(x for x in body["after"] if x["rule_id"] == RULE)
    print(f"  {RULE}: before={before['result']} after={after['result']} (v{after['version']})")
    if before["result"] == "blocker" and after["result"] == "ready":
        print("PASS: approval cleared the citizen blocker")
        return 0
    print("CHECK: blocker not cleared with Gemini's proposal as-is; the officer would need to edit it")
    return 2


if __name__ == "__main__":
    sys.exit(main())
