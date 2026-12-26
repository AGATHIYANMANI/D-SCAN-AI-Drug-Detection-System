from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.audit import write_audit_log
from app.core.config import get_settings
from app.database.session import get_db
from app.models.evidence_lab_audit import Notification
from app.models.user import Role, User
from app.schemas.all import LoginRequest, UserCreateRequest, UserSummary, UserUpdateRequest
from app.security.auth import (
    ROLE_ADMIN,
    create_access_token,
    get_current_user,
    require_roles,
)
from app.security.password import hash_password, verify_password

router = APIRouter(tags=["Authentication & Users"])
settings = get_settings()


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "full_name": user.full_name,
        "badge_id": user.badge_id,
        "department": user.department,
        "role_name": user.role.name if user.role else "Unknown",
        "is_active": user.is_active,
        "timezone": user.timezone,
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
    }


@router.post("/api/auth/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.username == payload.username.strip())
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        write_audit_log(
            db,
            action="USER_LOGIN",
            record_type="Auth",
            username=payload.username,
            action_status="FAILED",
            new_value={"reason": "Invalid credentials"},
            request=request,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    if not user.is_active:
        write_audit_log(
            db,
            action="USER_LOGIN",
            record_type="Auth",
            user=user,
            record_id=user.id,
            action_status="DENIED",
            new_value={"reason": "Account deactivated"},
            request=request,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    token = create_access_token(
        {
            "sub": user.id,
            "username": user.username,
            "role": user.role.name if user.role else "",
        }
    )
    write_audit_log(
        db,
        action="USER_LOGIN",
        record_type="Auth",
        user=user,
        record_id=user.id,
        action_status="SUCCESS",
        request=request,
    )
    db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        "user": _serialize_user(user),
    }


@router.post("/api/auth/demo-start")
def demo_start(request: Request, db: Session = Depends(get_db)):
    if not settings.DEMO_MODE_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Quick start without credentials is disabled.",
        )

    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.username == "admin", User.is_active.is_(True))
        .first()
    )
    if not user:
        user = (
            db.query(User)
            .options(joinedload(User.role))
            .filter(User.is_active.is_(True))
            .first()
        )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active demo account available.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    token = create_access_token(
        {
            "sub": user.id,
            "username": user.username,
            "role": user.role.name if user.role else "",
        }
    )
    write_audit_log(
        db,
        action="USER_LOGIN",
        record_type="Auth",
        user=user,
        record_id=user.id,
        action_status="SUCCESS",
        new_value={"mode": "demo_start"},
        request=request,
    )
    db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        "user": _serialize_user(user),
    }


@router.post("/api/auth/logout")
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    write_audit_log(
        db,
        action="USER_LOGOUT",
        record_type="Auth",
        user=current_user,
        record_id=current_user.id,
        action_status="SUCCESS",
        request=request,
    )
    db.commit()
    return {"message": "Logged out successfully."}


@router.get("/api/auth/me")
def get_me(current_user: User = Depends(get_current_user)):
    return _serialize_user(current_user)


@router.get("/api/users")
def list_users(
    role: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(User).options(joinedload(User.role))
    if current_user.role.name != ROLE_ADMIN:
        # Non-admins only receive minimal officer directory for filters/dropdowns
        users = query.filter(User.is_active.is_(True)).order_by(User.full_name.asc()).all()
        return [
            {
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "badge_id": u.badge_id,
                "department": u.department,
                "role_name": u.role.name if u.role else "",
                "is_active": u.is_active,
            }
            for u in users
            if not role or (u.role and u.role.name == role)
        ]

    users = query.order_by(User.created_at.desc()).all()
    if role:
        users = [u for u in users if u.role and u.role.name == role]
    return [_serialize_user(u) for u in users]


@router.post("/api/users", status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    request: Request,
    admin_user: User = Depends(require_roles(ROLE_ADMIN)),
    db: Session = Depends(get_db),
):
    if db.query(User).filter((User.username == payload.username) | (User.email == payload.email) | (User.badge_id == payload.badge_id)).first():
        raise HTTPException(status_code=400, detail="Username, email, or badge ID already exists.")
    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=400, detail=f"Unknown role '{payload.role_name}'.")

    new_user = User(
        username=payload.username.strip(),
        email=payload.email.strip(),
        full_name=payload.full_name.strip(),
        badge_id=payload.badge_id.strip(),
        department=payload.department.strip(),
        password_hash=hash_password(payload.password),
        role_id=role.id,
        is_active=True,
        timezone=payload.timezone,
    )
    db.add(new_user)
    db.flush()
    write_audit_log(
        db,
        action="USER_CREATED",
        record_type="User",
        record_id=new_user.id,
        user=admin_user,
        new_value={"username": new_user.username, "role": role.name, "badge_id": new_user.badge_id},
        request=request,
    )
    db.commit()
    db.refresh(new_user)
    return _serialize_user(new_user)


@router.patch("/api/users/{user_id}")
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_admin = current_user.role.name == ROLE_ADMIN
    if not is_admin and current_user.id != user_id:
        raise HTTPException(status_code=403, detail="Only Administrators can modify other accounts.")

    target = db.query(User).options(joinedload(User.role)).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    prev = {"full_name": target.full_name, "role": target.role.name if target.role else None, "is_active": target.is_active, "timezone": target.timezone}

    if payload.full_name is not None:
        target.full_name = payload.full_name
    if payload.timezone is not None:
        target.timezone = payload.timezone
    if payload.password is not None:
        target.password_hash = hash_password(payload.password)

    if is_admin:
        if payload.department is not None:
            target.department = payload.department
        if payload.is_active is not None:
            if target.id == current_user.id and payload.is_active is False:
                raise HTTPException(status_code=400, detail="Cannot deactivate your own active admin account.")
            target.is_active = payload.is_active
        if payload.role_name is not None:
            role = db.query(Role).filter(Role.name == payload.role_name).first()
            if not role:
                raise HTTPException(status_code=400, detail=f"Invalid role '{payload.role_name}'.")
            target.role_id = role.id

    db.flush()
    db.refresh(target)
    write_audit_log(
        db,
        action="USER_UPDATED",
        record_type="User",
        record_id=target.id,
        user=current_user,
        previous_value=prev,
        new_value={"full_name": target.full_name, "is_active": target.is_active, "timezone": target.timezone},
        request=request,
    )
    db.commit()
    return _serialize_user(target)


@router.get("/api/roles")
def list_roles(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    roles = db.query(Role).order_by(Role.name.asc()).all()
    return [{"id": r.id, "name": r.name, "description": r.description, "permissions": r.permissions} for r in roles]


@router.get("/api/notifications")
def list_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    role_name = current_user.role.name if current_user.role else ""
    notifs = (
        db.query(Notification)
        .filter((Notification.user_id == current_user.id) | (Notification.role_target == role_name) | ((Notification.user_id.is_(None)) & (Notification.role_target.is_(None))))
        .order_by(Notification.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "severity": n.severity,
            "link": n.link,
            "is_read": n.is_read,
            "created_at": n.created_at,
        }
        for n in notifs
    ]


@router.post("/api/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(Notification.id == notif_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"status": "ok"}
