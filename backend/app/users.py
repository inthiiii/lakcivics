"""User profile routes: who you are in LakCivics (role, language, district)."""

import hmac
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session

from app.auth import AuthUser, current_user
from app.config import get_settings
from app.db import get_engine
from schemas.users import DISTRICTS, DemoIn, ProfileIn, ProfileOut, UserProfile

router = APIRouter(prefix="/me", tags=["users"])


def _out(profile: UserProfile) -> ProfileOut:
    return ProfileOut.model_validate(profile, from_attributes=True)


def get_profile(user: AuthUser = Depends(current_user)) -> UserProfile:
    with Session(get_engine()) as session:
        profile = session.get(UserProfile, user.uid)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Finish creating your account.")
    return profile


def require_role(role: str):
    def checker(profile: UserProfile = Depends(get_profile)) -> UserProfile:
        if profile.role != role:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You don't have access to this area.")
        return profile

    return checker


@router.get("", response_model=ProfileOut)
def read_me(profile: UserProfile = Depends(get_profile)) -> ProfileOut:
    return _out(profile)


@router.post("", response_model=ProfileOut)
def upsert_me(body: ProfileIn, user: AuthUser = Depends(current_user)) -> ProfileOut:
    """Create or update the signed-in user's profile (Google accounts only)."""
    if user.is_anonymous:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Demo sessions can't create an account.")
    if body.district is not None and body.district not in DISTRICTS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose a district from the list.")

    with Session(get_engine()) as session:
        profile = session.get(UserProfile, user.uid)
        role = body.role
        # Becoming an officer needs the invite code. An existing officer keeps the role.
        if role == "officer" and not (profile and profile.role == "officer"):
            expected = get_settings().officer_invite_code
            given = body.invite_code or ""
            if not expected or not hmac.compare_digest(given.encode(), expected.encode()):
                raise HTTPException(status.HTTP_403_FORBIDDEN, "That invite code isn't valid.")

        if profile is None:
            profile = UserProfile(uid=user.uid)
        profile.role = role
        profile.language = body.language
        profile.district = body.district
        profile.display_name = user.name
        profile.is_demo = False
        profile.updated_at = datetime.now(timezone.utc)
        session.add(profile)
        session.commit()
        session.refresh(profile)
        return _out(profile)


@router.post("/demo", response_model=ProfileOut)
def start_demo(body: DemoIn, user: AuthUser = Depends(current_user)) -> ProfileOut:
    """Judges' one-click demo: an anonymous Firebase session gets a demo profile."""
    if not user.is_anonymous:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Demo access is for guest sessions only.")
    with Session(get_engine()) as session:
        profile = session.get(UserProfile, user.uid) or UserProfile(uid=user.uid)
        profile.role = body.role
        profile.language = body.language
        profile.district = "Colombo"
        profile.display_name = "Demo officer" if body.role == "officer" else "Demo citizen"
        profile.is_demo = True
        profile.updated_at = datetime.now(timezone.utc)
        session.add(profile)
        session.commit()
        session.refresh(profile)
        return _out(profile)


@router.get("/districts", response_model=list[str], tags=["users"])
def list_districts() -> list[str]:
    return list(DISTRICTS)
