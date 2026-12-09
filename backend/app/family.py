"""Family members a citizen runs checks for. Only a first name and the relation are kept."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_engine
from app.users import require_role
from schemas.checks import FamilyMember, FamilyMemberIn, PreflightCheck
from schemas.users import UserProfile

router = APIRouter(prefix="/family", tags=["family"])
citizen = require_role("citizen")
MAX_MEMBERS = 8


@router.get("", response_model=list[FamilyMember])
def list_members(profile: UserProfile = Depends(citizen)) -> list[FamilyMember]:
    with Session(get_engine()) as session:
        return list(session.exec(select(FamilyMember).where(FamilyMember.uid == profile.uid).order_by(FamilyMember.created_at)).all())


@router.post("", response_model=FamilyMember, status_code=status.HTTP_201_CREATED)
def add_member(body: FamilyMemberIn, profile: UserProfile = Depends(citizen)) -> FamilyMember:
    with Session(get_engine()) as session:
        count = len(session.exec(select(FamilyMember).where(FamilyMember.uid == profile.uid)).all())
        if count >= MAX_MEMBERS:
            raise HTTPException(400, f"You can add up to {MAX_MEMBERS} family members.")
        member = FamilyMember(id=uuid.uuid4().hex[:12], uid=profile.uid, name=body.name.strip(), relation=body.relation)
        session.add(member)
        session.commit()
        session.refresh(member)
        return member


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(member_id: str, profile: UserProfile = Depends(citizen)) -> None:
    """Remove a family member and delete every check run for them."""
    with Session(get_engine()) as session:
        member = session.get(FamilyMember, member_id)
        if member is None or member.uid != profile.uid:
            raise HTTPException(404, "We couldn't find that family member.")
        for row in session.exec(select(PreflightCheck).where(PreflightCheck.member_id == member_id)).all():
            session.delete(row)
        session.delete(member)
        session.commit()
