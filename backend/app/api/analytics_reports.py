from collections import defaultdict
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload

from app.core.audit import write_audit_log
from app.database.session import get_db
from app.models.case_sample import Device, Sample
from app.models.evidence_lab_audit import AuditLog, EvidenceRecord, LabConfirmation
from app.models.forensic import AIPrediction, TestRecord
from app.models.user import User
from app.security.auth import ROLE_ADMIN, ROLE_AUDITOR, ROLE_FORENSIC, ROLE_LAB, get_current_user, require_roles
from app.services.report_service import generate_csv_bytes, generate_pdf_bytes

router = APIRouter(tags=["Analytics & Reports"])


def _apply_test_filters(
    query,
    *,
    date_from: Optional[datetime],
    date_to: Optional[datetime],
    result: Optional[str],
    officer_id: Optional[str],
    device_id: Optional[str],
):
    if date_from:
        query = query.filter(TestRecord.test_date >= date_from)
    if date_to:
        query = query.filter(TestRecord.test_date <= date_to)
    if result and result != "All":
        query = query.filter(TestRecord.screening_result == result)
    if officer_id and officer_id != "All":
        query = query.filter(TestRecord.officer_id == officer_id)
    if device_id and device_id != "All":
        query = query.filter(TestRecord.device_id == device_id)
    return query


@router.get("/api/analytics/overview")
def analytics_overview(
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    result: Optional[str] = None,
    officer_id: Optional[str] = None,
    device_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tests_q = _apply_test_filters(
        db.query(TestRecord),
        date_from=date_from,
        date_to=date_to,
        result=result,
        officer_id=officer_id,
        device_id=device_id,
    )
    tests = tests_q.all()

    total_tests = len(tests)
    positive_count = sum(1 for t in tests if t.screening_result == "Positive")
    negative_count = sum(1 for t in tests if t.screening_result == "Negative")
    uncertain_count = sum(1 for t in tests if t.screening_result == "Uncertain")
    unknown_count = sum(1 for t in tests if t.screening_result == "Unknown")

    pending_lab = (
        db.query(LabConfirmation)
        .filter(LabConfirmation.confirmation_status.notin_(["Confirmed", "Inconclusive"]))
        .count()
    )
    registered_samples = db.query(Sample).count()
    connected_devices = db.query(Device).filter(Device.status == "Online", Device.is_active.is_(True)).count()
    total_devices = db.query(Device).filter(Device.is_active.is_(True)).count()

    recent_tests = (
        _apply_test_filters(
            db.query(TestRecord).options(
                joinedload(TestRecord.sample).joinedload(Sample.case),
                joinedload(TestRecord.device),
                joinedload(TestRecord.officer),
            ),
            date_from=date_from,
            date_to=date_to,
            result=result,
            officer_id=officer_id,
            device_id=device_id,
        )
        .order_by(TestRecord.test_date.desc())
        .limit(6)
        .all()
    )

    latest_predictions = (
        db.query(AIPrediction)
        .options(joinedload(AIPrediction.sample))
        .order_by(AIPrediction.prediction_timestamp.desc())
        .limit(5)
        .all()
    )

    pending_labs = (
        db.query(LabConfirmation)
        .options(joinedload(LabConfirmation.sample), joinedload(LabConfirmation.case))
        .filter(LabConfirmation.confirmation_status.notin_(["Confirmed", "Inconclusive"]))
        .order_by(LabConfirmation.updated_at.desc())
        .limit(5)
        .all()
    )

    recent_evidence = (
        db.query(EvidenceRecord)
        .options(joinedload(EvidenceRecord.sample))
        .order_by(EvidenceRecord.created_at.desc())
        .limit(5)
        .all()
    )

    devices = db.query(Device).order_by(Device.device_code.asc()).all()
    recent_activities = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(6).all()

    return {
        "kpis": {
            "total_tests": total_tests,
            "positive_results": positive_count,
            "negative_results": negative_count,
            "uncertain_results": uncertain_count,
            "unknown_results": unknown_count,
            "pending_lab_confirmations": pending_lab,
            "registered_samples": registered_samples,
            "connected_devices": connected_devices,
            "total_devices": total_devices,
        },
        "recent_tests": [
            {
                "id": t.id,
                "sample_id": t.sample.sample_id if t.sample else None,
                "case_number": t.sample.case.case_number if (t.sample and t.sample.case) else None,
                "officer_name": t.officer.full_name if t.officer else None,
                "device_code": t.device.device_code if t.device else "Unassigned",
                "screening_result": t.screening_result,
                "confidence_score": t.confidence_score,
                "workflow_status": t.workflow_status,
                "test_date": t.test_date,
                "is_demo": t.is_demo,
            }
            for t in recent_tests
        ],
        "latest_predictions": [
            {
                "id": p.id,
                "sample_id": p.sample.sample_id if p.sample else None,
                "model_version": p.model_version,
                "screening_classification": p.screening_classification,
                "confidence_score": p.confidence_score,
                "human_review_status": p.human_review_status,
                "prediction_timestamp": p.prediction_timestamp,
                "is_demo": p.is_demo,
            }
            for p in latest_predictions
        ],
        "pending_lab_list": [
            {
                "id": l.id,
                "sample_id": l.sample.sample_id if l.sample else None,
                "laboratory_reference_id": l.laboratory_reference_id,
                "confirmation_status": l.confirmation_status,
                "laboratory_name": l.laboratory_name,
                "is_demo": l.is_demo,
            }
            for l in pending_labs
        ],
        "recent_evidence": [
            {
                "id": e.id,
                "evidence_code": e.evidence_code,
                "sample_id": e.sample.sample_id if e.sample else None,
                "sha256_hash": e.sha256_hash,
                "verification_status": e.verification_status,
                "created_at": e.created_at,
                "is_demo": e.is_demo,
            }
            for e in recent_evidence
        ],
        "device_statuses": [
            {
                "id": d.id,
                "device_code": d.device_code,
                "device_name": d.device_name,
                "status": d.status,
                "battery_level": d.battery_level,
                "assigned_location": d.assigned_location,
                "total_tests_performed": d.total_tests_performed,
                "last_communication_at": d.last_communication_at,
                "is_demo": d.is_demo,
            }
            for d in devices
        ],
        "recent_activities": [
            {
                "id": a.id,
                "username": a.username or "system",
                "action": a.action,
                "record_type": a.record_type,
                "record_id": a.record_id,
                "action_status": a.action_status,
                "created_at": a.created_at,
            }
            for a in recent_activities
        ],
    }


@router.get("/api/analytics/trends")
def analytics_trends(
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    result: Optional[str] = None,
    officer_id: Optional[str] = None,
    device_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tests = _apply_test_filters(
        db.query(TestRecord),
        date_from=date_from,
        date_to=date_to,
        result=result,
        officer_id=officer_id,
        device_id=device_id,
    ).order_by(TestRecord.test_date.asc()).all()

    daily_map = defaultdict(lambda: {"total": 0, "Positive": 0, "Negative": 0, "Uncertain": 0, "Unknown": 0})
    monthly_map = defaultdict(lambda: {"total": 0, "Positive": 0, "Negative": 0, "Uncertain": 0, "Unknown": 0})

    for t in tests:
        dt = t.test_date or t.created_at
        day_key = dt.strftime("%Y-%m-%d")
        month_key = dt.strftime("%Y-%m")
        cat = t.screening_result if t.screening_result in ("Positive", "Negative", "Uncertain", "Unknown") else "Unknown"
        daily_map[day_key]["total"] += 1
        daily_map[day_key][cat] += 1
        monthly_map[month_key]["total"] += 1
        monthly_map[month_key][cat] += 1

    daily_trends = [{"date": k, **v} for k, v in sorted(daily_map.items())]
    monthly_activity = [{"month": k, **v} for k, v in sorted(monthly_map.items())]
    return {"daily_trends": daily_trends, "monthly_activity": monthly_activity}


@router.get("/api/analytics/distribution")
def analytics_distribution(
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    result: Optional[str] = None,
    officer_id: Optional[str] = None,
    device_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tests = _apply_test_filters(
        db.query(TestRecord).options(joinedload(TestRecord.device)),
        date_from=date_from,
        date_to=date_to,
        result=result,
        officer_id=officer_id,
        device_id=device_id,
    ).all()

    res_counts = defaultdict(int)
    device_counts = defaultdict(int)
    for t in tests:
        res_counts[t.screening_result] += 1
        dev_label = t.device.device_code if t.device else "Unassigned"
        device_counts[dev_label] += 1

    labs = db.query(LabConfirmation).all()
    lab_counts = defaultdict(int)
    for l in labs:
        lab_counts[l.confirmation_status] += 1

    devices = db.query(Device).all()
    device_status_counts = defaultdict(int)
    for d in devices:
        device_status_counts[d.status] += 1

    return {
        "result_distribution": [{"name": k, "value": v} for k, v in res_counts.items()],
        "lab_status_distribution": [{"name": k, "value": v} for k, v in lab_counts.items()],
        "device_activity": [
            {
                "device_code": d.device_code,
                "status": d.status,
                "tests_performed": d.total_tests_performed,
                "filtered_tests": device_counts.get(d.device_code, 0),
            }
            for d in devices
        ],
        "device_status_summary": [{"name": k, "value": v} for k, v in device_status_counts.items()],
    }


@router.get("/api/reports/export")
def export_report(
    report_type: str = Query(default="result_distribution"),
    export_format: str = Query(default="csv", pattern="^(csv|pdf)$"),
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    search: Optional[str] = None,
    request: Request = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    role = current_user.role.name if current_user.role else ""
    allowed_report_roles = {ROLE_ADMIN, ROLE_FORENSIC, ROLE_LAB, ROLE_AUDITOR}
    if role not in allowed_report_roles and report_type in ("evidence_integrity", "officer_activity"):
        raise HTTPException(status_code=403, detail="Insufficient permissions for this restricted report.")

    title = report_type.replace("_", " ").title()
    headers = []
    rows = []

    if report_type in ("daily_summary", "weekly_summary", "monthly_summary", "result_distribution"):
        q = db.query(TestRecord).options(joinedload(TestRecord.sample).joinedload(Sample.case), joinedload(TestRecord.officer), joinedload(TestRecord.device))
        if date_from:
            q = q.filter(TestRecord.test_date >= date_from)
        if date_to:
            q = q.filter(TestRecord.test_date <= date_to)
        if search:
            term = f"%{search.strip()}%"
            q = q.join(Sample).filter(Sample.sample_id.ilike(term))
        records = q.order_by(TestRecord.test_date.desc()).all()
        headers = ["Sample ID", "Case #", "Test Date (UTC)", "Officer", "Device", "Screening Result", "Score", "Workflow Status", "Lab Status", "Demo"]
        for t in records:
            rows.append([
                t.sample.sample_id if t.sample else "-",
                t.sample.case.case_number if (t.sample and t.sample.case) else "-",
                t.test_date.strftime("%Y-%m-%d %H:%M") if t.test_date else "-",
                t.officer.full_name if t.officer else "-",
                t.device.device_code if t.device else "-",
                t.screening_result,
                f"{t.confidence_score:.1f}%" if t.confidence_score is not None else "-",
                t.workflow_status,
                t.lab_confirmation_status,
                "DEMO" if t.is_demo else "LIVE",
            ])
    elif report_type == "officer_activity":
        officers = db.query(User).options(joinedload(User.role)).all()
        headers = ["Badge ID", "Officer Name", "Role", "Department", "Tests Conducted", "Active"]
        for u in officers:
            cnt = db.query(TestRecord).filter(TestRecord.officer_id == u.id).count()
            rows.append([u.badge_id, u.full_name, u.role.name if u.role else "-", u.department, cnt, "Yes" if u.is_active else "No"])
    elif report_type == "device_performance":
        devices = db.query(Device).all()
        headers = ["Device ID", "Name", "Hardware", "Firmware", "Status", "Location", "Total Tests", "Sync Status"]
        for d in devices:
            rows.append([d.device_code, d.device_name, d.hardware_version, d.firmware_version, d.status, d.assigned_location, d.total_tests_performed, d.sync_status])
    elif report_type == "lab_confirmation":
        labs = db.query(LabConfirmation).options(joinedload(LabConfirmation.sample), joinedload(LabConfirmation.case)).all()
        headers = ["Sample ID", "Case #", "Lab Ref", "Laboratory", "Method", "Status", "Lab Result", "Demo"]
        for l in labs:
            rows.append([
                l.sample.sample_id if l.sample else "-",
                l.case.case_number if l.case else "-",
                l.laboratory_reference_id or "-",
                l.laboratory_name,
                l.confirmation_method or "-",
                l.confirmation_status,
                (l.laboratory_result or "-")[:80],
                "DEMO" if l.is_demo else "LIVE",
            ])
    elif report_type == "evidence_integrity":
        evs = db.query(EvidenceRecord).options(joinedload(EvidenceRecord.sample), joinedload(EvidenceRecord.case)).all()
        headers = ["Evidence ID", "Sample ID", "Case #", "Verification", "SHA-256 Digest", "Created (UTC)", "Demo"]
        for e in evs:
            rows.append([
                e.evidence_code,
                e.sample.sample_id if e.sample else "-",
                e.case.case_number if e.case else "-",
                e.verification_status,
                e.sha256_hash[:24] + "...",
                e.created_at.strftime("%Y-%m-%d %H:%M"),
                "DEMO" if e.is_demo else "LIVE",
            ])
    else:
        raise HTTPException(status_code=400, detail=f"Unknown report_type '{report_type}'.")

    write_audit_log(
        db,
        action="REPORT_EXPORTED",
        record_type="Report",
        record_id=report_type,
        user=current_user,
        new_value={"format": export_format, "row_count": len(rows)},
        request=request,
    )
    db.commit()

    filename = f"dscan_{report_type}_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M')}.{export_format}"
    if export_format == "csv":
        content = generate_csv_bytes(headers, rows)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    content = generate_pdf_bytes(
        title=title,
        subtitle=f"Authorized Export | Scope: {len(rows)} record(s)",
        generated_by=f"{current_user.full_name} ({current_user.badge_id})",
        headers=headers,
        rows=rows,
    )
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
