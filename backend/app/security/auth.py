from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Iterable, Optional
import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.database.session import get_db
from app.models.case_sample import Device
from app.models.user import User
from app.security.password import verify_password

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)


ROLE_ADMIN = "Administrator"
ROLE_POLICE = "Police Officer"
ROLE_FORENSIC = "Forensic Officer"
ROLE_LAB = "Laboratory Officer"
ROLE_AUDITOR = "Auditor"

ALL_ROLES = [ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC, ROLE_LAB, ROLE_AUDITOR]


def create_access_token(data: Dict[str, Any], expires_minutes: Optional[int] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    to_encode.update({"exp": expire, "iat": datetime.now(timezone.utc)})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials.",
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token missing.",
        )
    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject.",
        )
    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact an Administrator.",
        )
    return user


def require_roles(*allowed_roles: str) -> Callable:
    """Dependency enforcing that the current user belongs to one of allowed_roles."""
    allowed_set = set(allowed_roles)

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        role_name = current_user.role.name if current_user.role else ""
        if role_name not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{role_name}' is not authorized for this operation.",
            )
        return current_user

    return _checker


def authenticate_device_headers(
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-ID"),
    x_device_secret: Optional[str] = Header(default=None, alias="X-Device-Secret"),
    db: Session = Depends(get_db),
) -> Optional[Device]:
    """Authenticate an IoT portable device using X-Device-ID and X-Device-Secret."""
    if not x_device_id or not x_device_secret:
        return None
    device = db.query(Device).filter(Device.device_code == x_device_id).first()
    if not device or not device.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unregistered or inactive portable device.",
        )
    if not verify_password(x_device_secret, device.api_key_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid device credentials.",
        )
    return device


def get_request_actor_or_device(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-ID"),
    x_device_secret: Optional[str] = Header(default=None, alias="X-Device-Secret"),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Allow either an authenticated user (JWT) or an authenticated portable device."""
    if x_device_id and x_device_secret:
        device = authenticate_device_headers(x_device_id, x_device_secret, db)
        return {"user": None, "device": device}
    if credentials and credentials.credentials:
        user = get_current_user(credentials, db)
        return {"user": user, "device": None}
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Provide either user Bearer token or X-Device-ID / X-Device-Secret headers.",
    )
