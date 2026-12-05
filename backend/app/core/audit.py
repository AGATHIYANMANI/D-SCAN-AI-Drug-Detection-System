from typing import Any, Dict, Optional
from fastapi import Request
from sqlalchemy.orm import Session
from app.models.evidence_lab_audit import AuditLog, Notification
from app.models.user import User


def write_audit_log(
    db: Session,
    *,
    action: str,
    record_type: str,
    record_id: Optional[str] = None,
    user: Optional[User] = None,
    username: Optional[str] = None,
    action_status: str = "SUCCESS",
    previous_value: Optional[Dict[str, Any]] = None,
    new_value: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
    extra_metadata: Optional[Dict[str, Any]] = None,
) -> AuditLog:
    """Append an immutable audit log entry."""
    metadata: Dict[str, Any] = {}
    if request is not None:
        metadata["ip"] = request.client.host if request.client else None
        metadata["method"] = request.method
        metadata["path"] = str(request.url.path)
        metadata["user_agent"] = request.headers.get("user-agent", "")[:200]
    if extra_metadata:
        metadata.update(extra_metadata)

    entry = AuditLog(
        user_id=user.id if user else None,
        username=user.username if user else username,
        action=action,
        record_type=record_type,
        record_id=record_id,
        action_status=action_status,
        previous_value=previous_value,
        new_value=new_value,
        request_metadata=metadata,
    )
    db.add(entry)
    return entry


def create_notification(
    db: Session,
    *,
    title: str,
    message: str,
    severity: str = "info",
    link: Optional[str] = None,
    user_id: Optional[str] = None,
    role_target: Optional[str] = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        role_target=role_target,
        title=title,
        message=message,
        severity=severity,
        link=link,
    )
    db.add(notif)
    return notif
