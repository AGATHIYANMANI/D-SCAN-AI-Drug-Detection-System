from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, JSON, String, Text
from sqlalchemy.orm import relationship
from app.database.session import Base
from app.models.base import generate_uuid, utc_now


class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    device_id = Column(String(36), ForeignKey("devices.id", ondelete="SET NULL"), nullable=True, index=True)
    dpv_raw_signal = Column(JSON, nullable=False)
    dpv_voltages = Column(JSON, nullable=False)
    peak_current = Column(Float, nullable=False)
    peak_position = Column(Float, nullable=False)
    signal_area = Column(Float, nullable=False)
    peak_shape = Column(String(64), nullable=False)
    signal_noise = Column(Float, nullable=False)
    optical_reading = Column(Float, nullable=False)
    optical_spectrum = Column(JSON, nullable=False)
    optical_wavelengths = Column(JSON, nullable=False)
    data_quality_score = Column(Float, nullable=False)
    data_quality_status = Column(String(32), nullable=False, default="Good")
    measurement_timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    idempotency_key = Column(String(128), unique=True, nullable=True, index=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    sample = relationship("Sample", back_populates="sensor_readings")
    device = relationship("Device", back_populates="sensor_readings")


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    model_name = Column(String(120), nullable=False, index=True)
    version = Column(String(64), nullable=False)
    algorithm = Column(String(120), nullable=False)
    validation_status = Column(String(64), nullable=False, default="Demonstration Only - Unvalidated")
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    is_demo_model = Column(Boolean, nullable=False, default=True)
    calibration_note = Column(Text, nullable=False)
    feature_schema = Column(JSON, nullable=False, default=list)
    metrics = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class AIPrediction(Base):
    __tablename__ = "ai_predictions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    sensor_reading_id = Column(String(36), ForeignKey("sensor_readings.id", ondelete="SET NULL"), nullable=True, index=True)
    model_version_id = Column(String(36), ForeignKey("model_versions.id", ondelete="SET NULL"), nullable=True)
    model_name = Column(String(120), nullable=False)
    model_version = Column(String(64), nullable=False)
    screening_classification = Column(String(32), nullable=False, index=True)
    confidence_score = Column(Float, nullable=True)
    confidence_is_calibrated = Column(Boolean, nullable=False, default=False)
    processing_status = Column(String(32), nullable=False, default="Completed")
    input_data_quality = Column(String(32), nullable=False, default="Good")
    electrochemical_features = Column(JSON, nullable=False, default=dict)
    optical_features = Column(JSON, nullable=False, default=dict)
    human_review_status = Column(String(32), nullable=False, default="Pending Review", index=True)
    human_reviewed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    human_review_notes = Column(Text, nullable=True)
    human_reviewed_at = Column(DateTime(timezone=True), nullable=True)
    prediction_timestamp = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    sample = relationship("Sample", back_populates="ai_predictions")
    sensor_reading = relationship("SensorReading")
    model_version_rel = relationship("ModelVersion")
    reviewer = relationship("User", foreign_keys=[human_reviewed_by])


class TestRecord(Base):
    __tablename__ = "test_records"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sample_id = Column(String(36), ForeignKey("samples.id", ondelete="CASCADE"), nullable=False, index=True)
    device_id = Column(String(36), ForeignKey("devices.id", ondelete="SET NULL"), nullable=True, index=True)
    officer_id = Column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    sensor_reading_id = Column(String(36), ForeignKey("sensor_readings.id", ondelete="SET NULL"), nullable=True)
    ai_prediction_id = Column(String(36), ForeignKey("ai_predictions.id", ondelete="SET NULL"), nullable=True)
    test_date = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)
    screening_result = Column(String(32), nullable=False, default="Pending", index=True)
    confidence_score = Column(Float, nullable=True)
    workflow_status = Column(String(40), nullable=False, default="Registered", index=True)
    evidence_status = Column(String(32), nullable=False, default="Pending", index=True)
    lab_confirmation_status = Column(String(40), nullable=False, default="Not Required", index=True)
    failure_reason = Column(Text, nullable=True)
    retest_of_id = Column(String(36), ForeignKey("test_records.id", ondelete="SET NULL"), nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    sample = relationship("Sample", back_populates="test_records")
    device = relationship("Device")
    officer = relationship("User")
    sensor_reading = relationship("SensorReading")
    ai_prediction = relationship("AIPrediction")

    __table_args__ = (
        Index("ix_tests_result_date", "screening_result", "test_date"),
    )
