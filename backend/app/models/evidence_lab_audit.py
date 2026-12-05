from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, JSON, String, Text
from sqlalchemy.orm import relationship
from app.database.session import Base
from app.models.base import generate_uuid, utc_now


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    evidence_code = Column(String(64), unique=True, nullable=False, index=True)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    test_record_id = Column(String(36), ForeignKey("test_records.id", ondelete="SET NULL"), nullable=True, index=True)
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="RESTRICT"), nullable=False, index=True)
    officer_id = Column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    device_id = Column(String(36), ForeignKey("devices.id", ondelete="SET NULL"), nullable=True)
    original_test_timestamp = Column(DateTime(timezone=True), nullable=False)
    gps_latitude = Column(Float, nullable=True)
    gps_longitude = Column(Float, nullable=True)
    sensor_reading_id = Column(String(36), ForeignKey("sensor_readings.id", ondelete="SET NULL"), nullable=True)
    ai_prediction_id = Column(String(36), ForeignKey("ai_predictions.id", ondelete="SET NULL"), nullable=True)
    canonical_payload = Column(JSON, nullable=False)
    sha256_hash = Column(String(64), nullable=False, index=True)
    verification_status = Column(String(32), nullable=False, default="Verified", index=True)
    last_verified_at = Column(DateTime(timezone=True), nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    sample = relationship("Sample", back_populates="evidence_records")
    test_record = relationship("TestRecord")
    case = relationship("Case")
    officer = relationship("User")
    device = relationship("Device")
    events = relationship("EvidenceEvent", back_populates="evidence_record", cascade="all, delete-orphan", order_by="EvidenceEvent.created_at")


class EvidenceEvent(Base):
    __tablename__ = "evidence_events"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    evidence_record_id = Column(String(36), ForeignKey("evidence_records.id", ondelete="CASCADE"), nullable=False, index=True)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    event_type = Column(String(48), nullable=False, index=True)
    description = Column(Text, nullable=False)
    previous_hash = Column(String(64), nullable=True)
    new_hash = Column(String(64), nullable=True)
    event_metadata = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    evidence_record = relationship("EvidenceRecord", back_populates="events")
    actor = relationship("User")


class LabConfirmation(Base):
    __tablename__ = "lab_confirmations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    test_record_id = Column(String(36), ForeignKey("test_records.id", ondelete="SET NULL"), nullable=True, index=True)
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="RESTRICT"), nullable=False, index=True)
    laboratory_reference_id = Column(String(80), unique=True, nullable=True, index=True)
    laboratory_name = Column(String(160), nullable=False, default="Central Forensic Science Laboratory (CFSL)")
    dispatch_date = Column(DateTime(timezone=True), nullable=True)
    received_date = Column(DateTime(timezone=True), nullable=True)
    confirmation_method = Column(String(120), nullable=True)
    laboratory_result = Column(Text, nullable=True)
    report_filename = Column(String(255), nullable=True)
    report_path = Column(String(500), nullable=True)
    reviewing_officer_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    finalized_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    finalized_at = Column(DateTime(timezone=True), nullable=True)
    confirmation_status = Column(String(40), nullable=False, default="Awaiting Dispatch", index=True)
    notes = Column(Text, nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    sample = relationship("Sample", back_populates="lab_confirmations")
    case = relationship("Case")
    reviewing_officer = relationship("User", foreign_keys=[reviewing_officer_id])
    finalized_by = relationship("User", foreign_keys=[finalized_by_id])


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    username = Column(String(64), nullable=True, index=True)
    action = Column(String(80), nullable=False, index=True)
    record_type = Column(String(64), nullable=False, index=True)
    record_id = Column(String(80), nullable=True, index=True)
    action_status = Column(String(32), nullable=False, default="SUCCESS")
    previous_value = Column(JSON, nullable=True)
    new_value = Column(JSON, nullable=True)
    request_metadata = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    user = relationship("User")

    __table_args__ = (
        Index("ix_audit_record_time", "record_type", "created_at"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    role_target = Column(String(64), nullable=True, index=True)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(24), nullable=False, default="info")
    link = Column(String(255), nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)
