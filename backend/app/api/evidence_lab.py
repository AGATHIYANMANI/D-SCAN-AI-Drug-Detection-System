import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.core.audit import create_notification, write_audit_log
from app.core.config import get_settings
from app.database.session import get_db
from app.models.case_sample import Sample
from app.models.evidence_lab_audit import EvidenceEvent, EvidenceRecord, LabConfirmation
from app.models.forensic import TestRecord
from app.models.user import User
from app.schemas.all import EvidenceCorrectionRequest, EvidenceVerifyRequest, LabUpdateRequest
from app.security.auth import (
    ROLE_ADMIN,
    ROLE_AUDITOR,
    ROLE_FORENSIC,
    ROLE_LAB,
    ROLE_POLICE,
    get_current_user,
    require_roles,
)
from app.services.evidence_service import compute_canonical_sha256, verify_evidence_record

router = APIRouter(tags=["Evidence & Lab Confirmation"])
settings = get_settings()

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}


def _serialize_evidence(e: EvidenceRecord, include_events: bool = False) -> dict:
    data = {
        "id": e.id,
        "evidence_code": e.evidence_code,
        "sample_uuid": e.sample_id,
        "sample_id": e.sample.sample_id if e.sample else None,
        "case_id": e.case_id,
        "case_number": e.case.case_number if e.case else None,
        "officer_id": e.officer.badge_id if e.officer else None,
        "officer_name": e.officer.full_name if e.officer else None,
        "device_id": e.device.device_code if e.device else None,
        "original_test_timestamp": e.original_test_timestamp,
        "gps_latitude": e.gps_latitude,
        "gps_longitude": e.gps_longitude,
        "sensor_reading_id": e.sensor_reading_id,
        "ai_prediction_id": e.ai_prediction_id,
        "sha256_hash": e.sha256_hash,
        "verification_status": e.verification_status,
        "last_verified_at": e.last_verified_at,
        "canonical_payload": e.canonical_payload,
        "is_demo": e.is_demo,
        "created_at": e.created_at,
    }
    if include_events:
        data["events"] = [
            {
                "id": ev.id,
                "event_type": ev.event_type,
                "description": ev.description,
                "previous_hash": ev.previous_hash,
                "new_hash": ev.new_hash,
                "actor_name": ev.actor.full_name if ev.actor else "System Pipeline",
                "event_metadata": ev.event_metadata,
                "created_at": ev.created_at,
            }
            for ev in e.events
        ]
    return data


def _serialize_lab(l: LabConfirmation) -> dict:
    return {
        "id": l.id,
        "sample_uuid": l.sample_id,
        "sample_id": l.sample.sample_id if l.sample else None,
        "test_record_id": l.test_record_id,
        "case_id": l.case_id,
        "case_number": l.case.case_number if l.case else None,
        "laboratory_reference_id": l.laboratory_reference_id,
        "laboratory_name": l.laboratory_name,
        "dispatch_date": l.dispatch_date,
        "received_date": l.received_date,
        "confirmation_method": l.confirmation_method,
        "laboratory_result": l.laboratory_result,
        "report_filename": l.report_filename,
        "reviewing_officer": l.reviewing_officer.full_name if l.reviewing_officer else None,
        "finalized_by": l.finalized_by.full_name if l.finalized_by else None,
        "finalized_at": l.finalized_at,
        "confirmation_status": l.confirmation_status,
        "notes": l.notes,
        "is_demo": l.is_demo,
        "created_at": l.created_at,
        "updated_at": l.updated_at,
    }


@router.get("/api/evidence")
def list_evidence(
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC, ROLE_AUDITOR, ROLE_POLICE, ROLE_LAB)),
    db: Session = Depends(get_db),
):
    query = db.query(EvidenceRecord).options(
        joinedload(EvidenceRecord.sample),
        joinedload(EvidenceRecord.case),
        joinedload(EvidenceRecord.officer),
        joinedload(EvidenceRecord.device),
    )
    if search:
        term = f"%{search.strip()}%"
        query = query.join(Sample).filter((EvidenceRecord.evidence_code.ilike(term)) | (Sample.sample_id.ilike(term)))
    if status_filter and status_filter != "All":
        query = query.filter(EvidenceRecord.verification_status == status_filter)

    items = query.order_by(EvidenceRecord.created_at.desc()).all()
    return [_serialize_evidence(e) for e in items]


@router.get("/api/evidence/{evidence_id}")
def get_evidence_detail(
    evidence_id: str,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC, ROLE_AUDITOR, ROLE_POLICE, ROLE_LAB)),
    db: Session = Depends(get_db),
):
    ev = (
        db.query(EvidenceRecord)
        .options(
            joinedload(EvidenceRecord.sample),
            joinedload(EvidenceRecord.case),
            joinedload(EvidenceRecord.officer),
            joinedload(EvidenceRecord.device),
            joinedload(EvidenceRecord.events).joinedload(EvidenceEvent.actor),
        )
        .filter((EvidenceRecord.id == evidence_id) | (EvidenceRecord.evidence_code == evidence_id))
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence record not found.")

    write_audit_log(
        db,
        action="EVIDENCE_ACCESSED",
        record_type="EvidenceRecord",
        record_id=ev.evidence_code,
        user=current_user,
        request=request,
    )
    db.commit()
    return _serialize_evidence(ev, include_events=True)


@router.post("/api/evidence/verify")
def verify_evidence(
    payload: EvidenceVerifyRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC, ROLE_AUDITOR)),
    db: Session = Depends(get_db),
):
    ev = (
        db.query(EvidenceRecord)
        .filter((EvidenceRecord.id == payload.evidence_id) | (EvidenceRecord.evidence_code == payload.evidence_id))
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence record not found.")

    result = verify_evidence_record(db, ev, actor=current_user)
    write_audit_log(
        db,
        action="EVIDENCE_VERIFIED",
        record_type="EvidenceRecord",
        record_id=ev.evidence_code,
        user=current_user,
        action_status="SUCCESS" if result["matches"] else "ALERT",
        new_value={"verification_status": result["verification_status"], "matches": result["matches"]},
        request=request,
    )
    db.commit()
    return result


@router.post("/api/evidence/{evidence_id}/correction")
def append_evidence_correction(
    evidence_id: str,
    payload: EvidenceCorrectionRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    """Append an auditable correction event without mutating or deleting the original canonical snapshot."""
    ev = db.query(EvidenceRecord).filter((EvidenceRecord.id == evidence_id) | (EvidenceRecord.evidence_code == evidence_id)).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence record not found.")

    correction_event = EvidenceEvent(
        evidence_record_id=ev.id,
        sample_id=ev.sample_id,
        actor_id=current_user.id,
        event_type="AUDITABLE_CORRECTION_APPENDED",
        description=f"Correction appended by {current_user.full_name}: {payload.reason}",
        previous_hash=ev.sha256_hash,
        new_hash=ev.sha256_hash,  # Original canonical digest preserved!
        event_metadata={"reason": payload.reason, "corrected_notes": payload.corrected_notes},
    )
    db.add(correction_event)
    write_audit_log(
        db,
        action="EVIDENCE_CORRECTION_APPENDED",
        record_type="EvidenceRecord",
        record_id=ev.evidence_code,
        user=current_user,
        new_value={"reason": payload.reason},
        request=request,
    )
    db.commit()
    return {"status": "ok", "message": "Correction appended to immutable evidence event trail."}


@router.get("/api/lab-results")
def list_lab_results(
    status_filter: Optional[str] = None,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC, ROLE_LAB, ROLE_AUDITOR, ROLE_POLICE)),
    db: Session = Depends(get_db),
):
    query = db.query(LabConfirmation).options(
        joinedload(LabConfirmation.sample),
        joinedload(LabConfirmation.case),
        joinedload(LabConfirmation.reviewing_officer),
        joinedload(LabConfirmation.finalized_by),
    )
    if status_filter and status_filter != "All":
        query = query.filter(LabConfirmation.confirmation_status == status_filter)
    items = query.order_by(LabConfirmation.updated_at.desc()).all()
    return [_serialize_lab(l) for l in items]


@router.post("/api/lab-results", status_code=status.HTTP_201_CREATED)
def create_or_update_lab_result(
    payload: LabUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_LAB, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    """Create or update a laboratory confirmation record. Only Laboratory Officers or Admins may finalize."""
    if payload.finalize and current_user.role.name not in (ROLE_ADMIN, ROLE_LAB):
        raise HTTPException(
            status_code=403,
            detail="Only Laboratory Officers or Administrators may finalize laboratory confirmation records.",
        )

    lab_rec = None
    if payload.test_record_id:
        lab_rec = db.query(LabConfirmation).filter(LabConfirmation.test_record_id == payload.test_record_id).first()
    if not lab_rec and payload.sample_id:
        sample = db.query(Sample).filter((Sample.id == payload.sample_id) | (Sample.sample_id == payload.sample_id)).first()
        if not sample:
            raise HTTPException(status_code=404, detail="Sample not found.")
        lab_rec = db.query(LabConfirmation).filter(LabConfirmation.sample_id == sample.id).first()
        if not lab_rec:
            lab_rec = LabConfirmation(
                sample_id=sample.id,
                test_record_id=payload.test_record_id,
                case_id=sample.case_id,
                laboratory_name=payload.laboratory_name or "Central Forensic Science Laboratory (CFSL)",
                is_demo=sample.is_demo,
            )
            db.add(lab_rec)
            db.flush()

    if not lab_rec:
        raise HTTPException(status_code=400, detail="Provide sample_id or test_record_id.")

    if lab_rec.finalized_at and current_user.role.name != ROLE_ADMIN:
        raise HTTPException(status_code=400, detail="This laboratory record is finalized and locked.")

    prev = {"confirmation_status": lab_rec.confirmation_status, "laboratory_result": lab_rec.laboratory_result}

    if payload.laboratory_reference_id is not None:
        lab_rec.laboratory_reference_id = payload.laboratory_reference_id
    if payload.laboratory_name is not None:
        lab_rec.laboratory_name = payload.laboratory_name
    if payload.dispatch_date is not None:
        lab_rec.dispatch_date = payload.dispatch_date
    if payload.received_date is not None:
        lab_rec.received_date = payload.received_date
    if payload.confirmation_method is not None:
        lab_rec.confirmation_method = payload.confirmation_method
    if payload.laboratory_result is not None:
        lab_rec.laboratory_result = payload.laboratory_result
    if payload.notes is not None:
        lab_rec.notes = payload.notes

    lab_rec.confirmation_status = payload.confirmation_status
    lab_rec.reviewing_officer_id = current_user.id

    if payload.finalize or payload.confirmation_status in ("Confirmed", "Inconclusive"):
        if current_user.role.name not in (ROLE_ADMIN, ROLE_LAB):
            raise HTTPException(status_code=403, detail="Only Laboratory Officers or Administrators can set Confirmed/Inconclusive status.")
        lab_rec.finalized_by_id = current_user.id
        lab_rec.finalized_at = datetime.now(timezone.utc)

    # Sync TestRecord and Sample workflow statuses cleanly while keeping AI classification separate
    if lab_rec.test_record_id:
        test_rec = db.query(TestRecord).filter(TestRecord.id == lab_rec.test_record_id).first()
        if test_rec:
            test_rec.lab_confirmation_status = lab_rec.confirmation_status
            if lab_rec.confirmation_status == "Confirmed":
                test_rec.workflow_status = "Lab Confirmed"
            elif lab_rec.confirmation_status in ("Sent to Laboratory", "Received by Laboratory", "Testing in Progress"):
                test_rec.workflow_status = "Lab Pending"
            elif lab_rec.confirmation_status in ("Report Received", "Inconclusive"):
                test_rec.workflow_status = "Under Review"
            if test_rec.sample:
                test_rec.sample.workflow_status = test_rec.workflow_status

    write_audit_log(
        db,
        action="LAB_CONFIRMATION_UPDATED",
        record_type="LabConfirmation",
        record_id=lab_rec.id,
        user=current_user,
        previous_value=prev,
        new_value={"confirmation_status": lab_rec.confirmation_status, "method": lab_rec.confirmation_method},
        request=request,
    )
    create_notification(
        db,
        role_target=ROLE_FORENSIC,
        title=f"Lab Status Updated: {lab_rec.confirmation_status}",
        message=f"Sample record updated to '{lab_rec.confirmation_status}' by {current_user.full_name}.",
        severity="info",
        link="/lab-confirmation",
    )
    db.commit()
    loaded = (
        db.query(LabConfirmation)
        .options(
            joinedload(LabConfirmation.sample),
            joinedload(LabConfirmation.case),
            joinedload(LabConfirmation.reviewing_officer),
            joinedload(LabConfirmation.finalized_by),
        )
        .filter(LabConfirmation.id == lab_rec.id)
        .first()
    )
    return _serialize_lab(loaded)


@router.post("/api/lab-results/{lab_id}/upload-report")
async def upload_lab_report(
    lab_id: str,
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_LAB)),
    db: Session = Depends(get_db),
):
    lab_rec = db.query(LabConfirmation).filter(LabConfirmation.id == lab_id).first()
    if not lab_rec:
        raise HTTPException(status_code=404, detail="Lab confirmation record not found.")

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext}'. Allowed: PDF, PNG, JPG.")

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_UPLOAD_MB} MB limit.")

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{lab_rec.id}{ext}"
    dest = upload_dir / safe_name
    dest.write_bytes(content)

    lab_rec.report_filename = Path(file.filename or safe_name).name
    lab_rec.report_path = str(dest)
    if lab_rec.confirmation_status in ("Awaiting Dispatch", "Sent to Laboratory", "Received by Laboratory", "Testing in Progress"):
        lab_rec.confirmation_status = "Report Received"

    write_audit_log(
        db,
        action="LAB_REPORT_UPLOADED",
        record_type="LabConfirmation",
        record_id=lab_rec.id,
        user=current_user,
        new_value={"filename": lab_rec.report_filename, "size_bytes": len(content)},
        request=request,
    )
    db.commit()
    return {"status": "ok", "report_filename": lab_rec.report_filename}


@router.get("/api/lab-results/{lab_id}/download-report")
def download_lab_report(
    lab_id: str,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_LAB, ROLE_FORENSIC, ROLE_AUDITOR, ROLE_POLICE)),
    db: Session = Depends(get_db),
):
    lab_rec = db.query(LabConfirmation).filter(LabConfirmation.id == lab_id).first()
    if not lab_rec or not lab_rec.report_path or not os.path.exists(lab_rec.report_path):
        raise HTTPException(status_code=404, detail="Laboratory report file not found.")
    return FileResponse(
        path=lab_rec.report_path,
        filename=lab_rec.report_filename or os.path.basename(lab_rec.report_path),
    )
