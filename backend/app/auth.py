"""Firebase ID-token verification for FastAPI routes."""

from dataclasses import dataclass
from functools import lru_cache

import firebase_admin
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as fb_auth

from app.config import get_settings

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthUser:
    uid: str
    email: str | None
    name: str | None
    provider: str  # "google.com" or "anonymous"

    @property
    def is_anonymous(self) -> bool:
        return self.provider == "anonymous"


@lru_cache
def _firebase_app() -> firebase_admin.App:
    project_id = get_settings().firebase_project_id
    if not project_id:
        raise RuntimeError("FIREBASE_PROJECT_ID is missing from backend/.env")
    # No credentials needed: verify_id_token only checks signatures with Google's public keys.
    return firebase_admin.initialize_app(options={"projectId": project_id}, name="lakcivics")


def verify_token(token: str) -> AuthUser:
    try:
        claims = fb_auth.verify_id_token(token, app=_firebase_app(), clock_skew_seconds=10)
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc
    except Exception as exc:  # invalid, expired or revoked token
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session expired. Sign in again.") from exc
    firebase_claims = claims.get("firebase", {})
    return AuthUser(
        uid=claims["uid"],
        email=claims.get("email"),
        name=claims.get("name"),
        provider=firebase_claims.get("sign_in_provider", "unknown"),
    )


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> AuthUser:
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    return verify_token(creds.credentials)
