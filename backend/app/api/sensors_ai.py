from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.ai.inference import CALIBRATION_NOTE, MODEL_VERSION, inference_service
from app.core.audit import create_notification, write_audit_log
from app.database.session import get_db
from app.models.case_sample import Device, Sample
from app.models.evidence_lab_audit import LabConfirmation
from app.models.forensic import AIPrediction, ModelVersion, SensorReading, TestRecord
from app.models.user import User
from app.schemas.all import AIPredictRequest, AIReviewRequest, SensorReadingCreateRequest
from app.security.auth import (
    ROLE_ADMIN,
    ROLE_FORENSIC,
    ROLE_POLICE,
    get_current_user,
    get_request_actor_or_device,
    require_roles,
)
from app.services.evidence_service import create_evidence_record

router = APIRouter(tags=["Sensor Readings & AI Analysis"])


def _serialize_reading(r: SensorReading) -> dict:
    return {
        "id": r.id,
        "sample_uuid": r.sample_id,
        "sample_id": r.sample.sample_id if r.sample else None,
        "device_uuid": r.device_id,
        "device_code": r.device.device_code if r.device else None,
        "dpv_raw_signal": r.dpv_raw_signal,
        "dpv_voltages": r.dpv_voltages,
        "peak_current": r.peak_current,
        "peak_position": r.peak_position,
        "signal_area": r.signal_area,
        "peak_shape": r.peak_shape,
        "signal_noise": r.signal_noise,
        "optical_reading": r.optical_reading,
        "optical_spectrum": r.optical_spectrum,
        "optical_wavelengths": r.optical_wavelengths,
        "data_quality_score": r.data_quality_score,
        "data_quality_status": r.data_quality_status,
        "measurement_timestamp": r.measurement_timestamp,
        "is_demo": r.is_demo,
        "created_at": r.created_at,
    }


def _serialize_prediction(p: AIPrediction) -> dict:
    return {
        "id": p.id,
        "sample_uuid": p.sample_id,
        "sample_id": p.sample.sample_id if p.sample else None,
        "sensor_reading_id": p.sensor_reading_id,
        "model_name": p.model_name,
        "model_version": p.model_version,
        "screening_classification": p.screening_classification,
        "confidence_score": p.confidence_score,
        "confidence_is_calibrated": p.confidence_is_calibrated,
        "processing_status": p.processing_status,
        "input_data_quality": p.input_data_quality,
        "electrochemical_features": p.electrochemical_features,
        "optical_features": p.optical_features,
        "human_review_status": p.human_review_status,
        "human_reviewed_by": p.reviewer.full_name if p.reviewer else None,
        "human_review_notes": p.human_review_notes,
        "human_reviewed_at": p.human_reviewed_at,
        "prediction_timestamp": p.prediction_timestamp,
        "disclaimer": CALIBRATION_NOTE,
        "is_demo": p.is_demo,
    }


def _run_ai_and_evidence_pipeline(
    db: Session,
    *,
    sample: Sample,
    reading: SensorReading,
    actor: Optional[User],
    device: Optional[Device],
) -> dict:
    """Execute AI inference, update or create TestRecord, generate hashed EvidenceRecord, and queue lab if needed."""
    model_ver = db.query(ModelVersion).filter(ModelVersion.is_active.is_(True)).first()
    pred_res = inference_service.predict_from_reading(
        peak_current=reading.peak_current,
        peak_position=reading.peak_position,
        signal_area=reading.signal_area,
        peak_shape=reading.peak_shape,
        signal_noise=reading.signal_noise,
        optical_reading=reading.optical_reading,
        data_quality_score=reading.data_quality_score,
        dpv_raw_signal=reading.dpv_raw_signal,
        optical_spectrum=reading.optical_spectrum,
    )

    ai_pred = AIPrediction(
        sample_id=sample.id,
        sensor_reading_id=reading.id,
        model_version_id=model_ver.id if model_ver else None,
        model_name=pred_res.model_name,
        model_version=pred_res.model_version,
        screening_classification=pred_res.screening_classification,
        confidence_score=pred_res.confidence_score,
        confidence_is_calibrated=False,
        processing_status=pred_res.processing_status,
        input_data_quality=pred_res.input_data_quality,
        electrochemical_features=pred_res.electrochemical_features,
        optical_features=pred_res.optical_features,
        human_review_status="Pending Review",
        prediction_timestamp=datetime.now(timezone.utc),
        is_demo=reading.is_demo,
    )
    db.add(ai_pred)
    db.flush()

    # Reuse pending Registered/Testing test record or create a new one
    test_rec = (
        db.query(TestRecord)
        .filter(TestRecord.sample_id == sample.id, TestRecord.sensor_reading_id.is_(None))
        .order_by(TestRecord.created_at.desc())
        .first()
    )
    if not test_rec:
        test_rec = TestRecord(
            sample_id=sample.id,
            device_id=device.id if device else sample.device_id,
            officer_id=actor.id if actor else sample.officer_id,
            test_date=reading.measurement_timestamp,
            is_demo=reading.is_demo,
        )
        db.add(test_rec)
        db.flush()

    needs_lab = pred_res.screening_classification in ("Positive", "Uncertain", "Unknown")
    test_rec.sensor_reading_id = reading.id
    test_rec.ai_prediction_id = ai_pred.id
    test_rec.device_id = device.id if device else test_rec.device_id
    test_rec.test_date = reading.measurement_timestamp
    test_rec.screening_result = pred_res.screening_classification
    test_rec.confidence_score = pred_res.confidence_score
    test_rec.workflow_status = "Screened"
    test_rec.lab_confirmation_status = "Awaiting Dispatch" if needs_lab else "Not Required"
    sample.workflow_status = "Screened"

    if device:
        device.total_tests_performed = (device.total_tests_performed or 0) + 1
        device.last_communication_at = datetime.now(timezone.utc)
        device.status = "Online"
        device.sync_status = "Synchronized"

    evidence = create_evidence_record(
        db,
        sample=sample,
        test_record=test_rec,
        sensor_reading=reading,
        ai_prediction=ai_pred,
        actor=actor,
        is_demo=reading.is_demo,
    )

    if needs_lab and not db.query(LabConfirmation).filter(LabConfirmation.test_record_id == test_rec.id).first():
        lab_rec = LabConfirmation(
            sample_id=sample.id,
            test_record_id=test_rec.id,
            case_id=sample.case_id,
            laboratory_name="Central Forensic Science Laboratory (CFSL), Chandigarh",
            confirmation_status="Awaiting Dispatch",
            is_demo=reading.is_demo,
        )
        db.add(lab_rec)
        create_notification(
            db,
            role_target=ROLE_FORENSIC,
            title=f"{pred_res.screening_classification} Screening: {sample.sample_id}",
            message=f"Preliminary screening returned {pred_res.screening_classification}. Queued for review & lab dispatch.",
            severity="warning" if pred_res.screening_classification == "Positive" else "info",
            link=f"/tests/{test_rec.id}",
        )

    return {"ai_prediction": ai_pred, "test_record": test_rec, "evidence": evidence}


@router.post("/api/readings", status_code=status.HTTP_201_CREATED)
def upload_sensor_reading(
    payload: SensorReadingCreateRequest,
    request: Request,
    actor_ctx: dict = Depends(get_request_actor_or_device),
    db: Session = Depends(get_db),
):
    """Accept DPV and optical sensor data from an authenticated user or portable SPE device."""
    user: Optional[User] = actor_ctx.get("user")
    auth_device: Optional[Device] = actor_ctx.get("device")

    if user and user.role.name not in (ROLE_ADMIN, ROLE_POLICE, ROLE_FORENSIC):
        raise HTTPException(status_code=403, detail="Role not authorized to upload sensor readings.")

    if len(payload.dpv_raw_signal) != len(payload.dpv_voltages):
        raise HTTPException(status_code=400, detail="dpv_raw_signal and dpv_voltages must have equal length.")
    if len(payload.optical_spectrum) != len(payload.optical_wavelengths):
        raise HTTPException(status_code=400, detail="optical_spectrum and optical_wavelengths must have equal length.")

    # Duplicate request protection via idempotency_key
    if payload.idempotency_key:
        existing = db.query(SensorReading).filter(SensorReading.idempotency_key == payload.idempotency_key).first()
        if existing:
            return {
                "duplicate": True,
                "message": "Idempotent replay detected; returning stored reading.",
                "reading": _serialize_reading(existing),
            }

    sample = db.query(Sample).filter((Sample.id == payload.sample_id) | (Sample.sample_id == payload.sample_id)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Target sample not found.")

    device = auth_device
    if not device and payload.device_id:
        device = db.query(Device).filter((Device.id == payload.device_id) | (Device.device_code == payload.device_id)).first()

    quality_status = (
        "Good" if payload.data_quality_score >= 0.8 else ("Fair" if payload.data_quality_score >= 0.55 else "Poor")
    )

    reading = SensorReading(
        sample_id=sample.id,
        device_id=device.id if device else sample.device_id,
        dpv_raw_signal=payload.dpv_raw_signal,
        dpv_voltages=payload.dpv_voltages,
        peak_current=payload.peak_current,
        peak_position=payload.peak_position,
        signal_area=payload.signal_area,
        peak_shape=payload.peak_shape,
        signal_noise=payload.signal_noise,
        optical_reading=payload.optical_reading,
        optical_spectrum=payload.optical_spectrum,
        optical_wavelengths=payload.optical_wavelengths,
        data_quality_score=payload.data_quality_score,
        data_quality_status=quality_status,
        measurement_timestamp=payload.measurement_timestamp,
        idempotency_key=payload.idempotency_key,
        is_demo=payload.is_demo or sample.is_demo,
    )
    db.add(reading)
    db.flush()

    pipeline_res = None
    if payload.run_ai_pipeline:
        pipeline_res = _run_ai_and_evidence_pipeline(
            db, sample=sample, reading=reading, actor=user, device=device
        )

    write_audit_log(
        db,
        action="SENSOR_READING_UPLOADED",
        record_type="SensorReading",
        record_id=reading.id,
        user=user,
        username=device.device_code if device else (user.username if user else None),
        new_value={"sample_id": sample.sample_id, "peak_current": reading.peak_current, "quality": quality_status},
        request=request,
    )
    db.commit()

    loaded = (
        db.query(SensorReading)
        .options(joinedload(SensorReading.sample), joinedload(SensorReading.device))
        .filter(SensorReading.id == reading.id)
        .first()
    )
    resp = {"duplicate": False, "reading": _serialize_reading(loaded)}
    if pipeline_res:
        resp["prediction_id"] = pipeline_res["ai_prediction"].id
        resp["screening_classification"] = pipeline_res["ai_prediction"].screening_classification
        resp["evidence_code"] = pipeline_res["evidence"].evidence_code
        resp["test_record_id"] = pipeline_res["test_record"].id
    return resp


@router.get("/api/readings/{sample_identifier}")
def get_readings_for_sample(
    sample_identifier: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sample = db.query(Sample).filter((Sample.id == sample_identifier) | (Sample.sample_id == sample_identifier)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")
    readings = (
        db.query(SensorReading)
        .options(joinedload(SensorReading.sample), joinedload(SensorReading.device))
        .filter(SensorReading.sample_id == sample.id)
        .order_by(SensorReading.measurement_timestamp.desc())
        .all()
    )
    return [_serialize_reading(r) for r in readings]


@router.post("/api/ai/predict", status_code=status.HTTP_201_CREATED)
def run_ai_prediction(
    payload: AIPredictRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    sample = db.query(Sample).filter((Sample.id == payload.sample_id) | (Sample.sample_id == payload.sample_id)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")

    reading_query = db.query(SensorReading).filter(SensorReading.sample_id == sample.id)
    if payload.sensor_reading_id:
        reading_query = reading_query.filter(SensorReading.id == payload.sensor_reading_id)
    reading = reading_query.order_by(SensorReading.measurement_timestamp.desc()).first()

    if not reading:
        raise HTTPException(
            status_code=400,
            detail="No validated sensor readings exist for this sample. Cannot generate AI prediction without sensor data.",
        )

    device = db.query(Device).filter(Device.id == reading.device_id).first() if reading.device_id else None
    pipeline_res = _run_ai_and_evidence_pipeline(
        db, sample=sample, reading=reading, actor=current_user, device=device
    )
    ai_pred = pipeline_res["ai_prediction"]

    write_audit_log(
        db,
        action="AI_PREDICTION_EXECUTED",
        record_type="AIPrediction",
        record_id=ai_pred.id,
        user=current_user,
        new_value={"sample_id": sample.sample_id, "classification": ai_pred.screening_classification, "model_version": ai_pred.model_version},
        request=request,
    )
    db.commit()

    loaded = (
        db.query(AIPrediction)
        .options(joinedload(AIPrediction.sample), joinedload(AIPrediction.reviewer))
        .filter(AIPrediction.id == ai_pred.id)
        .first()
    )
    return _serialize_prediction(loaded)


@router.get("/api/ai/predictions/{sample_identifier}")
def get_predictions_for_sample(
    sample_identifier: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sample = db.query(Sample).filter((Sample.id == sample_identifier) | (Sample.sample_id == sample_identifier)).first()
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found.")
    preds = (
        db.query(AIPrediction)
        .options(joinedload(AIPrediction.sample), joinedload(AIPrediction.reviewer))
        .filter(AIPrediction.sample_id == sample.id)
        .order_by(AIPrediction.prediction_timestamp.desc())
        .all()
    )
    return [_serialize_prediction(p) for p in preds]


@router.get("/api/ai/predictions")
def list_recent_predictions(
    limit: int = 30,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preds = (
        db.query(AIPrediction)
        .options(joinedload(AIPrediction.sample), joinedload(AIPrediction.reviewer))
        .order_by(AIPrediction.prediction_timestamp.desc())
        .limit(limit)
        .all()
    )
    return [_serialize_prediction(p) for p in preds]


@router.post("/api/ai/predictions/{prediction_id}/review")
def review_ai_prediction(
    prediction_id: str,
    payload: AIReviewRequest,
    request: Request,
    current_user: User = Depends(require_roles(ROLE_ADMIN, ROLE_FORENSIC)),
    db: Session = Depends(get_db),
):
    pred = db.query(AIPrediction).filter(AIPrediction.id == prediction_id).first()
    if not pred:
        raise HTTPException(status_code=404, detail="AI prediction record not found.")

    prev = {"human_review_status": pred.human_review_status}
    pred.human_review_status = payload.human_review_status
    pred.human_reviewed_by = current_user.id
    pred.human_review_notes = payload.human_review_notes
    pred.human_reviewed_at = datetime.now(timezone.utc)

    test_rec = db.query(TestRecord).filter(TestRecord.ai_prediction_id == pred.id).first()
    if test_rec:
        if payload.human_review_status == "Flagged for Retest":
            test_rec.workflow_status = "Retest Required"
        elif payload.human_review_status == "Escalated to Lab":
            test_rec.workflow_status = "Lab Pending"
        elif test_rec.lab_confirmation_status == "Not Required":
            test_rec.workflow_status = "Closed"
        else:
            test_rec.workflow_status = "Under Review"
        if test_rec.sample:
            test_rec.sample.workflow_status = test_rec.workflow_status

    write_audit_log(
        db,
        action="AI_PREDICTION_REVIEWED",
        record_type="AIPrediction",
        record_id=pred.id,
        user=current_user,
        previous_value=prev,
        new_value={"human_review_status": pred.human_review_status, "notes": pred.human_review_notes},
        request=request,
    )
    db.commit()
    return {"status": "ok", "human_review_status": pred.human_review_status}


@router.get("/api/ai/models")
def list_model_versions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    models = db.query(ModelVersion).order_by(ModelVersion.created_at.desc()).all()
    return [
        {
            "id": m.id,
            "model_name": m.model_name,
            "version": m.version,
            "algorithm": m.algorithm,
            "validation_status": m.validation_status,
            "is_active": m.is_active,
            "is_demo_model": m.is_demo_model,
            "calibration_note": m.calibration_note,
            "feature_schema": m.feature_schema,
            "metrics": m.metrics,
            "created_at": m.created_at,
        }
        for m in models
    ]
