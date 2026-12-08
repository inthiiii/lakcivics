"""Firebase ID-token verification for FastAPI routes."""

from dataclasses import dataclass
from functools import lru_cache

import google.auth.transport.requests
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.oauth2 import id_token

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
def _request() -> google.auth.transport.requests.Request:
    # Caches Google's public signing keys between calls.
    return google.auth.transport.requests.Request()


def verify_token(token: str) -> AuthUser:
    """Check a Firebase ID token against Google's public keys. No service account is needed."""
    project_id = get_settings().firebase_project_id
    if not project_id:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "FIREBASE_PROJECT_ID is missing from backend/.env")
    try:
        claims = id_token.verify_firebase_token(token, _request(), audience=project_id, clock_skew_in_seconds=10)
        if claims.get("iss") != f"https://securetoken.google.com/{project_id}" or not claims.get("sub"):
            raise ValueError("token was not issued for this project")
    except Exception as exc:  # invalid, expired or foreign token
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session expired. Sign in again.") from exc
    firebase_claims = claims.get("firebase", {})
    return AuthUser(
        uid=claims["sub"],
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
