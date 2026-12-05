from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session, joinedload

from app.core.audit import write_audit_log
from app.database.session import get_db
from app.models.case_sample import Device
from app.models.evidence_lab_audit import AuditLog
from app.models.user import User
from app.schemas.all import DeviceConnectionEventRequest, DeviceCreateRequest, DeviceUpdateRequest
from app.security.auth import ROLE_ADMIN, ROLE_AUDITOR, ROLE_FORENSIC, ROLE_POLICE, get_current_user, require_roles
from app.security.password import hash_password
from app.services.seed_service import reset_demo_data

router = APIRouter(tags=["Devices, Hardware Sync, Audit & System"])


def _serialize_device(d: Device) -> dict:
    return {
        "id": d.id,
        "device_code": d.device_code,
        "device_name": d.device_name,
        "hardware_version": d.hardware_version,
        "firmware_version": d.firmware_version,
        "status": d.status,
        "connection_type": d.connection_type,
        "connection_address": d.connection_address,
        "assigned_location": d.assigned_location,
        "assigned_officer_id": d.assigned_officer_id,
        "assigned_officer_name": d.assigned_officer.full_name if d.assigned_officer else None,
        "last_communication_at": d.last_communication_at,
        "battery_level": d.battery_level,
        "sync_status": d.sync_status,
        "total_tests_performed": d.total_tests_performed,
        "is_active": d.is_active,
        "is_demo": d.is_demo,
        "created_at": d.created_at,
    }


@router.get("/api/devices")
def list_devices(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    devices = db.query(Device).options(joinedload(Device.assigned_officer)).order_by(Device.device_code.asc()).all()
    return [_serialize_device(d) for d in devices]


@router.get("/api/devices/{device_identifier}")
def get_device(
    device_identifier: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    d = (
        db.query(Device)
        .options(joinedload(Device.assigned_officer))
        .filter((Device.id == device_identifier) | (Device.device_code == device_identifier))
        .first()
    )
    if not d:
        raise HTTPException(status_code=404, detail="Device not found.")
    return _serialize_device(d)


@router.post("/api/devices", status_code=status.HTTP_201_CREATED)
def register_device(
    payload: DeviceCreateRequest,
    request: Request,
    admin_user: User = Depends(require_roles(ROLE_ADMIN)),
    db: Session = Depends(get_db),
):
    if db.query(Device).filter(Device.device_code == payload.device_code.strip()).first():
        raise HTTPException(status_code=400, detail="Device code already registered.")

    device = Device(
        device_code=payload.device_code.strip(),
        device_name=payload.device_name.strip(),
        hardware_version=payload.hardware_version.strip(),
        firmware_version=payload.firmware_version.strip(),
        status=payload.status,
        connection_type=payload.connection_type,
        connection_address=payload.connection_address,
        api_key_hash=hash_password(payload.device_secret),
        assigned_location=payload.assigned_location.strip(),
        assigned_officer_id=payload.assigned_officer_id or None,
        last_communication_at=datetime.now(timezone.utc),
        battery_level=100,
        sync_status="Provisioned",
        total_tests_performed=0,
        is_active=True,
        is_demo=False,
    )
    db.add(device)
    db.flush()
    write_audit_log(
        db,
        action="DEVICE_REGISTERED",
        record_type="Device",
        record_id=device.device_code,
        user=admin_user,
        new_value={"device_name": device.device_name, "location": device.assigned_location},
        request=request,
    )
    db.commit()
    return get_device(device.id, admin_user, db)


@router.patch("/api/devices/{device_identifier}")
def update_device(
    device_identifier: str,
    payload: DeviceUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_roles(ROLE_ADMIN)),
    db: Session = Depends(get_db),
):
    d = db.query(Device).filter((Device.id == device_identifier) | (Device.device_code == device_identifier)).first()
    if not d:
        raise HTTPException(status_code=404, detail="Device not found.")

    prev = {"status": d.status, "is_active": d.is_active, "location": d.assigned_location}
    if payload.device_name is not None:
        d.device_name = payload.device_name
    if payload.firmware_version is not None:
        d.firmware_version = payload.firmware_version
    if payload.status is not None:
        d.status = payload.status
    if payload.connection_type is not None:
        d.connection_type = payload.connection_type
    if payload.connection_address is not None:
        d.connection_address = payload.connection_address
    if payload.assigned_location is not None:
        d.assigned_location = payload.assigned_location
    if payload.assigned_officer_id is not None:
        d.assigned_officer_id = payload.assigned_officer_id or None
    if payload.battery_level is not None:
        d.battery_level = payload.battery_level
    if payload.sync_status is not None:
        d.sync_status = payload.sync_status
    if payload.is_active is not None:
        d.is_active = payload.is_active
        if not payload.is_active:
            d.status = "Offline"

    write_audit_log(
        db,
        action="DEVICE_UPDATED",
        record_type="Device",
        record_id=d.device_code,
        user=admin_user,
        previous_value=prev,
        new_value={"status": d.status, "is_active": d.is_active, "location": d.assigned_location},
        request=request,
    )
    db.commit()
    return get_device(d.id, admin_user, db)


@router.post("/api/devices/{device_identifier}/connection")
def update_device_connection_transport(
    device_identifier: str,
    payload: DeviceConnectionEventRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    """Record live USB Serial or Bluetooth LE hardware bridge connection state."""
    d = db.query(Device).filter((Device.id == device_identifier) | (Device.device_code == device_identifier)).first()
    if not d:
        raise HTTPException(status_code=404, detail="Device not found.")
    if not d.is_active:
        raise HTTPException(status_code=403, detail="Device is deactivated and cannot accept connections.")

    prev = {"status": d.status, "connection_type": d.connection_type, "connection_address": d.connection_address}
    d.connection_type = payload.connection_type
    d.connection_address = payload.connection_address
    d.status = payload.status
    d.sync_status = payload.sync_status
    d.last_communication_at = datetime.now(timezone.utc)
    if payload.battery_level is not None:
        d.battery_level = payload.battery_level

    write_audit_log(
        db,
        action="DEVICE_TRANSPORT_UPDATED",
        record_type="Device",
        record_id=d.device_code,
        user=current_user,
        previous_value=prev,
        new_value={
            "connection_type": d.connection_type,
            "connection_address": d.connection_address,
            "status": d.status,
        },
        request=request,
    )
    db.commit()
    return get_device(d.id, current_user, db)


@router.get("/api/audit-logs")
def list_audit_logs(
    action: Optional[str] = None,
    record_type: Optional[str] = None,
    username: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_AUDITOR)),
    db: Session = Depends(get_db),
):
    query = db.query(AuditLog)
    if action and action != "All":
        query = query.filter(AuditLog.action.ilike(f"%{action.strip()}%"))
    if record_type and record_type != "All":
        query = query.filter(AuditLog.record_type == record_type)
    if username:
        query = query.filter(AuditLog.username.ilike(f"%{username.strip()}%"))

    total = query.count()
    items = query.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": a.id,
                "user_id": a.user_id,
                "username": a.username,
                "action": a.action,
                "record_type": a.record_type,
                "record_id": a.record_id,
                "action_status": a.action_status,
                "previous_value": a.previous_value,
                "new_value": a.new_value,
                "request_metadata": a.request_metadata,
                "created_at": a.created_at,
            }
            for a in items
        ],
    }


@router.post("/api/system/demo-reset")
def trigger_demo_reset(
    admin_user: User = Depends(require_roles(ROLE_ADMIN)),
    db: Session = Depends(get_db),
):
    """Reset all demonstration records without altering live records."""
    res = reset_demo_data(db, admin_user)
    return {"status": "ok", "message": "Demonstration dataset reset successfully.", "details": res}


@router.websocket("/ws/devices")
async def device_telemetry_ws(websocket: WebSocket, db: Session = Depends(get_db)):
    """Optional WebSocket feed broadcasting current device connection snapshots."""
    await websocket.accept()
    try:
        devices = db.query(Device).order_by(Device.device_code.asc()).all()
        await websocket.send_json(
            {
                "type": "DEVICE_SNAPSHOT",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "devices": [
                    {
                        "device_code": d.device_code,
                        "status": d.status,
                        "battery_level": d.battery_level,
                        "sync_status": d.sync_status,
                        "total_tests_performed": d.total_tests_performed,
                    }
                    for d in devices
                ],
            }
        )
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong", "timestamp": datetime.now(timezone.utc).isoformat()})
    except WebSocketDisconnect:
        pass
