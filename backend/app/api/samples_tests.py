from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.audit import create_notification, write_audit_log
from app.database.session import get_db
from app.models.case_sample import Case, Device, Sample
from app.models.forensic import TestRecord
from app.models.user import User
from app.schemas.all import (
    CaseCreateRequest,
    SampleCreateRequest,
    SampleUpdateRequest,
    TestCreateRequest,
    TestStatusUpdateRequest,
)
from app.security.auth import (
    ROLE_ADMIN,
    ROLE_FORENSIC,
    ROLE_POLICE,
    get_current_user,
    require_roles,
)

router = APIRouter(tags=["Cases, Samples & Tests"])


def _generate_sample_code(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    count = db.query(Sample).count() + 1
    code = f"DS-{year}-{count:04d}"
    while db.query(Sample).filter(Sample.sample_id == code).first():
        count += 1
        code = f"DS-{year}-{count:04d}"
    return code


def _serialize_sample(s: Sample) -> dict:
    return {
        "id": s.id,
        "sample_id": s.sample_id,
        "case_id": s.case_id,
        "case_number": s.case.case_number if s.case else None,
        "case_title": s.case.title if s.case else None,
        "officer_id": s.officer_id,
        "officer_name": s.officer.full_name if s.officer else None,
        "officer_badge": s.officer.badge_id if s.officer else None,
        "device_id": s.device_id,
        "device_code": s.device.device_code if s.device else None,
        "sample_reference_number": s.sample_reference_number,
        "collection_datetime": s.collection_datetime,
        "collection_location": s.collection_location,
        "gps_latitude": s.gps_latitude,
        "gps_longitude": s.gps_longitude,
        "sample_description": s.sample_description,
        "sensor_strip_id": s.sensor_strip_id,
        "notes": s.notes,
        "workflow_status": s.workflow_status,
        "is_demo": s.is_demo,
        "created_at": s.created_at,
        "updated_at": s.updated_at,
    }


def _serialize_test(t: TestRecord) -> dict:
    return {
        "id": t.id,
        "sample_uuid": t.sample_id,
        "sample_id": t.sample.sample_id if t.sample else None,
        "case_id": t.sample.case_id if t.sample else None,
        "case_number": t.sample.case.case_number if (t.sample and t.sample.case) else None,
        "device_uuid": t.device_id,
        "device_id": t.device.device_code if t.device else "Unassigned",
        "officer_uuid": t.officer_id,
        "officer_id": t.officer.badge_id if t.officer else None,
        "officer_name": t.officer.full_name if t.officer else None,
        "sensor_reading_id": t.sensor_reading_id,
        "ai_prediction_id": t.ai_prediction_id,
        "test_date": t.test_date,
        "screening_result": t.screening_result,
        "confidence_score": t.confidence_score,
        "workflow_status": t.workflow_status,
        "evidence_status": t.evidence_status,
        "lab_confirmation_status": t.lab_confirmation_status,
        "failure_reason": t.failure_reason,
        "retest_of_id": t.retest_of_id,
        "is_demo": t.is_demo,
        "created_at": t.created_at,
    }


@router.get("/api/cases")
def list_cases(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cases = db.query(Case).order_by(Case.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "case_number": c.case_number,
            "title": c.title,
            "agency": c.agency,
            "jurisdiction": c.jurisdiction,
            "status": c.status,
            "is_demo": c.is_demo,
            "created_at": c.created_at,
        }
        for c in cases
    ]


@router.post("/api/cases", status_code=status.HTTP_201_CREATED)
def create_case(
    payload: CaseCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    if db.query(Case).filter(Case.case_number == payload.case_number.strip()).first():
        raise HTTPException(status_code=400, detail="Case number already exists.")
    case = Case(
        case_number=payload.case_number.strip(),
        title=payload.title.strip(),
        agency=payload.agency.strip(),
        jurisdiction=payload.jurisdiction.strip(),
        lead_officer_id=current_user.id,
        is_demo=False,
    )
    db.add(case)
    db.flush()
    write_audit_log(
        db,
        action="CASE_CREATED",
        record_type="Case",
        record_id=case.id,
        user=current_user,
        new_value={"case_number": case.case_number, "title": case.title},
        request=request,
    )
    db.commit()
    return {"id": case.id, "case_number": case.case_number, "title": case.title}


@router.post("/api/samples", status_code=status.HTTP_201_CREATED)
def register_sample(
    payload: SampleCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    # Prevent duplicate sample registration via sample_reference_number
    existing = db.query(Sample).filter(Sample.sample_reference_number == payload.sample_reference_number.strip()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate sample reference number '{payload.sample_reference_number}' already registered as {existing.sample_id}.",
        )

    # Resolve or create case
    case = None
    if payload.case_id:
        case = db.query(Case).filter((Case.id == payload.case_id) | (Case.case_number == payload.case_id)).first()
    elif payload.case_number:
        case = db.query(Case).filter(Case.case_number == payload.case_number.strip()).first()
        if not case:
            case = Case(
                case_number=payload.case_number.strip(),
                title=payload.case_title or f"Field Screening Case {payload.case_number.strip()}",
                lead_officer_id=current_user.id,
                is_demo=payload.is_demo,
            )
            db.add(case)
            db.flush()
    if not case:
        raise HTTPException(status_code=400, detail="Valid case_id or case_number is required.")

    officer_id = payload.officer_id or current_user.id
    officer = db.query(User).filter((User.id == officer_id) | (User.badge_id == officer_id)).first()
    if not officer:
        raise HTTPException(status_code=400, detail="Assigned officer not found.")

    device = None
    if payload.device_id:
        device = db.query(Device).filter((Device.id == payload.device_id) | (Device.device_code == payload.device_id)).first()
        if not device:
            raise HTTPException(status_code=400, detail="Selected device not found.")

    sample_code = _generate_sample_code(db)
    sample = Sample(
        sample_id=sample_code,
        case_id=case.id,
        officer_id=officer.id,
        device_id=device.id if device else None,
        sample_reference_number=payload.sample_reference_number.strip(),
        collection_datetime=payload.collection_datetime,
        collection_location=payload.collection_location.strip(),
        gps_latitude=payload.gps_latitude,
        gps_longitude=payload.gps_longitude,
        sample_description=payload.sample_description.strip(),
        sensor_strip_id=payload.sensor_strip_id.strip() if payload.sensor_strip_id else None,
        notes=payload.notes,
        workflow_status="Registered",
        is_demo=payload.is_demo,
    )
    db.add(sample)
    db.flush()

    # Create initial linked TestRecord in Registered state
    test_rec = TestRecord(
        sample_id=sample.id,
        device_id=device.id if device else None,
        officer_id=officer.id,
        test_date=datetime.now(timezone.utc),
        screening_result="Pending",
        workflow_status="Registered",
        evidence_status="Pending",
        lab_confirmation_status="Not Required",
        is_demo=payload.is_demo,
    )
    db.add(test_rec)
    db.flush()

    write_audit_log(
        db,
        action="SAMPLE_REGISTERED",
        record_type="Sample",
        record_id=sample.sample_id,
        user=current_user,
        new_value={"sample_id": sample.sample_id, "reference": sample.sample_reference_number, "case": case.case_number},
        request=request,
    )
    create_notification(
        db,
        role_target=ROLE_FORENSIC,
        title=f"New Sample Registered: {sample.sample_id}",
        message=f"Officer {officer.full_name} registered {sample.sample_id} at {sample.collection_location}.",
        severity="info",
        link=f"/tests/{test_rec.id}",
    )
    db.commit()

    sample_full = (
        db.query(Sample)
        .options(joinedload(Sample.case), joinedload(Sample.officer), joinedload(Sample.device))
        .filter(Sample.id == sample.id)
        .first()
    )
    data = _serialize_sample(sample_full)
    data["initial_test_id"] = test_rec.id
    return data


@router.get("/api/samples")
def list_samples(
    search: Optional[str] = None,
    workflow_status: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Sample).options(
        joinedload(Sample.case),
        joinedload(Sample.officer),
        joinedload(Sample.device),
    )
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (Sample.sample_id.ilike(term))
            | (Sample.sample_reference_number.ilike(term))
            | (Sample.collection_location.ilike(term))
        )
    if workflow_status:
        query = query.filter(Sample.workflow_status == workflow_status)

    total = query.count()
    items = query.order_by(Sample.created_at.desc()).offset(offset).limit(limit).all()
    return {"total": total, "items": [_serialize_sample(s) for s in items]}


@router.get("/api/samples/{sample_identifier}")
def get_sample(
    sample_identifier: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sample = (
        db.query(Sample)
        .options(joinedload(Sample.case), joinedload(Sample.officer), joinedload(Sample.device))
        .filter((Sample.id == sample_identifier) | (Sample.sample_id == sample_identifier))
        .first()
    )
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")
    return _serialize_sample(sample)


@router.patch("/api/samples/{sample_identifier}")
def update_sample(
    sample_identifier: str,
    payload: SampleUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    sample = db.query(Sample).filter((Sample.id == sample_identifier) | (Sample.sample_id == sample_identifier)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")

    prev = {"collection_location": sample.collection_location, "workflow_status": sample.workflow_status}
    if payload.collection_location is not None:
        sample.collection_location = payload.collection_location
    if payload.sample_description is not None:
        sample.sample_description = payload.sample_description
    if payload.sensor_strip_id is not None:
        sample.sensor_strip_id = payload.sensor_strip_id
    if payload.notes is not None:
        sample.notes = payload.notes
    if payload.workflow_status is not None:
        sample.workflow_status = payload.workflow_status

    write_audit_log(
        db,
        action="SAMPLE_UPDATED",
        record_type="Sample",
        record_id=sample.sample_id,
        user=current_user,
        previous_value=prev,
        new_value={"collection_location": sample.collection_location, "workflow_status": sample.workflow_status},
        request=request,
    )
    db.commit()
    return get_sample(sample.id, current_user, db)


@router.post("/api/tests", status_code=status.HTTP_201_CREATED)
def create_test(
    payload: TestCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    sample = db.query(Sample).filter((Sample.id == payload.sample_id) | (Sample.sample_id == payload.sample_id)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")

    device_id = sample.device_id
    if payload.device_id:
        dev = db.query(Device).filter((Device.id == payload.device_id) | (Device.device_code == payload.device_id)).first()
        if not dev:
            raise HTTPException(status_code=404, detail="Device not found.")
        device_id = dev.id

    test_rec = TestRecord(
        sample_id=sample.id,
        device_id=device_id,
        officer_id=current_user.id,
        test_date=datetime.now(timezone.utc),
        screening_result="Pending",
        workflow_status=payload.workflow_status,
        evidence_status="Pending",
        lab_confirmation_status="Not Required",
        failure_reason=payload.failure_reason,
        retest_of_id=payload.retest_of_id,
        is_demo=payload.is_demo or sample.is_demo,
    )
    db.add(test_rec)
    sample.workflow_status = payload.workflow_status
    db.flush()

    write_audit_log(
        db,
        action="TEST_CREATED",
        record_type="TestRecord",
        record_id=test_rec.id,
        user=current_user,
        new_value={"sample_id": sample.sample_id, "workflow_status": test_rec.workflow_status},
        request=request,
    )
    db.commit()

    loaded = (
        db.query(TestRecord)
        .options(joinedload(TestRecord.sample).joinedload(Sample.case), joinedload(TestRecord.device), joinedload(TestRecord.officer))
        .filter(TestRecord.id == test_rec.id)
        .first()
    )
    return _serialize_test(loaded)


@router.get("/api/tests")
def list_tests(
    search: Optional[str] = None,
    result: Optional[str] = None,
    officer_id: Optional[str] = None,
    device_id: Optional[str] = None,
    workflow_status: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    sort_by: str = Query(default="test_date"),
    sort_dir: str = Query(default="desc"),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TestRecord).options(
        joinedload(TestRecord.sample).joinedload(Sample.case),
        joinedload(TestRecord.device),
        joinedload(TestRecord.officer),
    )

    if search:
        term = f"%{search.strip()}%"
        query = query.join(Sample).filter(
            (Sample.sample_id.ilike(term)) | (Sample.sample_reference_number.ilike(term))
        )
    if result and result != "All":
        query = query.filter(TestRecord.screening_result == result)
    if officer_id and officer_id != "All":
        query = query.filter(TestRecord.officer_id == officer_id)
    if device_id and device_id != "All":
        query = query.filter(TestRecord.device_id == device_id)
    if workflow_status and workflow_status != "All":
        query = query.filter(TestRecord.workflow_status == workflow_status)
    if date_from:
        query = query.filter(TestRecord.test_date >= date_from)
    if date_to:
        query = query.filter(TestRecord.test_date <= date_to)

    sort_col_map = {
        "test_date": TestRecord.test_date,
        "screening_result": TestRecord.screening_result,
        "confidence_score": TestRecord.confidence_score,
        "workflow_status": TestRecord.workflow_status,
    }
    col = sort_col_map.get(sort_by, TestRecord.test_date)
    order_expr = col.asc() if sort_dir.lower() == "asc" else col.desc()

    total = query.count()
    items = query.order_by(order_expr).offset(offset).limit(limit).all()
    return {"total": total, "items": [_serialize_test(t) for t in items]}


@router.get("/api/tests/{test_id}")
def get_test_detail(
    test_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = (
        db.query(TestRecord)
        .options(
            joinedload(TestRecord.sample).joinedload(Sample.case),
            joinedload(TestRecord.device),
            joinedload(TestRecord.officer),
            joinedload(TestRecord.sensor_reading),
            joinedload(TestRecord.ai_prediction),
        )
        .filter(TestRecord.id == test_id)
        .first()
    )
    if not t:
        raise HTTPException(status_code=404, detail="Test record not found.")

    data = _serialize_test(t)
    data["sample_details"] = _serialize_sample(t.sample) if t.sample else None
    if t.sensor_reading:
        sr = t.sensor_reading
        data["sensor_reading"] = {
            "id": sr.id,
            "peak_current": sr.peak_current,
            "peak_position": sr.peak_position,
            "signal_area": sr.signal_area,
            "peak_shape": sr.peak_shape,
            "signal_noise": sr.signal_noise,
            "optical_reading": sr.optical_reading,
            "data_quality_score": sr.data_quality_score,
            "data_quality_status": sr.data_quality_status,
            "measurement_timestamp": sr.measurement_timestamp,
            "is_demo": sr.is_demo,
        }
    if t.ai_prediction:
        ap = t.ai_prediction
        data["ai_prediction"] = {
            "id": ap.id,
            "model_name": ap.model_name,
            "model_version": ap.model_version,
            "screening_classification": ap.screening_classification,
            "confidence_score": ap.confidence_score,
            "confidence_is_calibrated": ap.confidence_is_calibrated,
            "processing_status": ap.processing_status,
            "human_review_status": ap.human_review_status,
            "human_review_notes": ap.human_review_notes,
            "prediction_timestamp": ap.prediction_timestamp,
            "is_demo": ap.is_demo,
        }
    return data


@router.patch("/api/tests/{test_id}/status")
def update_test_status(
    test_id: str,
    payload: TestStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC, ROLE_POLICE)),
    db: Session = Depends(get_db),
):
    t = db.query(TestRecord).filter(TestRecord.id == test_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Test record not found.")

    prev = {"workflow_status": t.workflow_status, "failure_reason": t.failure_reason}
    t.workflow_status = payload.workflow_status
    if payload.failure_reason is not None:
        t.failure_reason = payload.failure_reason
    if t.sample:
        t.sample.workflow_status = payload.workflow_status

    write_audit_log(
        db,
        action="TEST_WORKFLOW_UPDATED",
        record_type="TestRecord",
        record_id=t.id,
        user=current_user,
        previous_value=prev,
        new_value={"workflow_status": t.workflow_status, "failure_reason": t.failure_reason},
        request=request,
    )
    db.commit()
    return {"id": t.id, "workflow_status": t.workflow_status, "failure_reason": t.failure_reason}
