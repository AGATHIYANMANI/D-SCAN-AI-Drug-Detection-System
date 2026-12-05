import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.models.case_sample import Sample
from app.models.evidence_lab_audit import EvidenceEvent, EvidenceRecord
from app.models.forensic import AIPrediction, SensorReading, TestRecord
from app.models.user import User


def build_canonical_evidence_payload(
    *,
    evidence_code: str,
    sample: Sample,
    test_record: Optional[TestRecord],
    sensor_reading: Optional[SensorReading],
    ai_prediction: Optional[AIPrediction],
    original_timestamp: datetime,
) -> Dict[str, Any]:
    """Construct a deterministic canonical dictionary for SHA-256 integrity hashing."""
    return {
        "evidence_code": evidence_code,
        "sample_id": sample.sample_id,
        "sample_uuid": sample.id,
        "case_id": sample.case_id,
        "officer_id": sample.officer_id,
        "device_id": sample.device_id,
        "sample_reference_number": sample.sample_reference_number,
        "collection_location": sample.collection_location,
        "gps_latitude": sample.gps_latitude,
        "gps_longitude": sample.gps_longitude,
        "original_test_timestamp": original_timestamp.astimezone(timezone.utc).isoformat(),
        "sensor_reading_id": sensor_reading.id if sensor_reading else None,
        "sensor_peak_current": sensor_reading.peak_current if sensor_reading else None,
        "sensor_peak_position": sensor_reading.peak_position if sensor_reading else None,
        "sensor_optical_reading": sensor_reading.optical_reading if sensor_reading else None,
        "ai_prediction_id": ai_prediction.id if ai_prediction else None,
        "ai_classification": ai_prediction.screening_classification if ai_prediction else None,
        "ai_model_version": ai_prediction.model_version if ai_prediction else None,
        "test_record_id": test_record.id if test_record else None,
    }


def compute_canonical_sha256(payload: Dict[str, Any]) -> str:
    """Compute SHA-256 over deterministic sorted-key JSON encoding."""
    canonical_bytes = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(canonical_bytes).hexdigest()


def generate_evidence_code(db: Session) -> str:
    count = db.query(EvidenceRecord).count() + 1
    year = datetime.now(timezone.utc).year
    candidate = f"EV-{year}-{count:04d}"
    while db.query(EvidenceRecord).filter(EvidenceRecord.evidence_code == candidate).first():
        count += 1
        candidate = f"EV-{year}-{count:04d}"
    return candidate


def create_evidence_record(
    db: Session,
    *,
    sample: Sample,
    test_record: Optional[TestRecord],
    sensor_reading: Optional[SensorReading],
    ai_prediction: Optional[AIPrediction],
    actor: Optional[User] = None,
    is_demo: bool = False,
) -> EvidenceRecord:
    """Create a canonical evidence record with SHA-256 hash and initial append-only event."""
    now = datetime.now(timezone.utc)
    original_ts = (
        sensor_reading.measurement_timestamp
        if sensor_reading and sensor_reading.measurement_timestamp
        else (test_record.test_date if test_record else now)
    )
    evidence_code = generate_evidence_code(db)
    payload = build_canonical_evidence_payload(
        evidence_code=evidence_code,
        sample=sample,
        test_record=test_record,
        sensor_reading=sensor_reading,
        ai_prediction=ai_prediction,
        original_timestamp=original_ts,
    )
    sha256_hash = compute_canonical_sha256(payload)

    evidence = EvidenceRecord(
        evidence_code=evidence_code,
        sample_id=sample.id,
        test_record_id=test_record.id if test_record else None,
        case_id=sample.case_id,
        officer_id=sample.officer_id,
        device_id=sample.device_id,
        original_test_timestamp=original_ts,
        gps_latitude=sample.gps_latitude,
        gps_longitude=sample.gps_longitude,
        sensor_reading_id=sensor_reading.id if sensor_reading else None,
        ai_prediction_id=ai_prediction.id if ai_prediction else None,
        canonical_payload=payload,
        sha256_hash=sha256_hash,
        verification_status="Verified",
        last_verified_at=now,
        is_demo=is_demo,
    )
    db.add(evidence)
    db.flush()

    event = EvidenceEvent(
        evidence_record_id=evidence.id,
        sample_id=sample.id,
        actor_id=actor.id if actor else None,
        event_type="EVIDENCE_CREATED",
        description=(
            "Initial canonical evidence record created and SHA-256 digest computed. "
            "Note: SHA-256 verifies payload integrity against tampering; access control, "
            "append-only event logs, and backups protect retention."
        ),
        previous_hash=None,
        new_hash=sha256_hash,
        event_metadata={"source": "dscan_pipeline", "is_demo": is_demo},
    )
    db.add(event)
    if test_record:
        test_record.evidence_status = "Hashed & Verified"
    return evidence


def verify_evidence_record(
    db: Session,
    evidence: EvidenceRecord,
    actor: Optional[User] = None,
) -> Dict[str, Any]:
    """Recompute canonical SHA-256 hash and detect payload or linked-record discrepancies."""
    recomputed = compute_canonical_sha256(evidence.canonical_payload)
    matches_stored = recomputed == evidence.sha256_hash

    # Cross-check live sample/sensor/prediction identifiers against canonical snapshot
    sample = db.query(Sample).filter(Sample.id == evidence.sample_id).first()
    discrepancies = []
    if not sample:
        discrepancies.append("Linked sample record missing.")
    else:
        if evidence.canonical_payload.get("sample_id") != sample.sample_id:
            discrepancies.append("Sample ID differs from canonical snapshot.")
        if evidence.canonical_payload.get("sample_reference_number") != sample.sample_reference_number:
            discrepancies.append("Sample reference number differs from canonical snapshot.")

    integrity_ok = matches_stored and len(discrepancies) == 0
    new_status = "Verified" if integrity_ok else "Tamper Detected"
    now = datetime.now(timezone.utc)
    evidence.verification_status = new_status
    evidence.last_verified_at = now

    event = EvidenceEvent(
        evidence_record_id=evidence.id,
        sample_id=evidence.sample_id,
        actor_id=actor.id if actor else None,
        event_type="HASH_VERIFIED" if integrity_ok else "INTEGRITY_ALERT",
        description=(
            "SHA-256 canonical digest verified with no discrepancies."
            if integrity_ok
            else f"Integrity discrepancy detected: {'; '.join(discrepancies) or 'Stored hash mismatch'}"
        ),
        previous_hash=evidence.sha256_hash,
        new_hash=recomputed,
        event_metadata={"matches_stored": matches_stored, "discrepancies": discrepancies},
    )
    db.add(event)
    return {
        "evidence_id": evidence.id,
        "evidence_code": evidence.evidence_code,
        "stored_hash": evidence.sha256_hash,
        "recomputed_hash": recomputed,
        "matches": integrity_ok,
        "discrepancies": discrepancies,
        "verification_status": new_status,
        "verified_at": now.isoformat(),
    }
