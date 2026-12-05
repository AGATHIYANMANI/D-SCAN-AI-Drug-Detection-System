from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship
from app.database.session import Base
from app.models.base import generate_uuid, utc_now


class Case(Base):
    __tablename__ = "cases"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    case_number = Column(String(64), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=False)
    agency = Column(String(120), nullable=False, default="Chandigarh Police Narcotics Cell")
    jurisdiction = Column(String(120), nullable=False, default="Sector 17 Division")
    status = Column(String(32), nullable=False, default="Open")
    lead_officer_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    samples = relationship("Sample", back_populates="case")


class Device(Base):
    __tablename__ = "devices"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    device_code = Column(String(64), unique=True, nullable=False, index=True)
    device_name = Column(String(120), nullable=False)
    hardware_version = Column(String(64), nullable=False, default="SPE-HW-1.0")
    firmware_version = Column(String(64), nullable=False, default="FW-1.2.0")
    status = Column(String(32), nullable=False, default="Online", index=True)
    connection_type = Column(String(32), nullable=False, default="Wi-Fi / REST")
    connection_address = Column(String(120), nullable=True)
    api_key_hash = Column(String(255), nullable=False)
    assigned_location = Column(String(120), nullable=False, default="Field Unit")
    assigned_officer_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    last_communication_at = Column(DateTime(timezone=True), nullable=True)
    battery_level = Column(Integer, nullable=True)
    sync_status = Column(String(32), nullable=False, default="Synchronized")
    total_tests_performed = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    assigned_officer = relationship("User", back_populates="assigned_devices")
    samples = relationship("Sample", back_populates="device")
    sensor_readings = relationship("SensorReading", back_populates="device")


class Sample(Base):
    __tablename__ = "samples"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sample_id = Column(String(64), unique=True, nullable=False, index=True)
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="RESTRICT"), nullable=False, index=True)
    officer_id = Column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    device_id = Column(String(36), ForeignKey("devices.id", ondelete="SET NULL"), nullable=True, index=True)
    sample_reference_number = Column(String(80), unique=True, nullable=False, index=True)
    collection_datetime = Column(DateTime(timezone=True), nullable=False)
    collection_location = Column(String(255), nullable=False)
    gps_latitude = Column(Float, nullable=True)
    gps_longitude = Column(Float, nullable=True)
    sample_description = Column(Text, nullable=False)
    sensor_strip_id = Column(String(80), nullable=True, index=True)
    notes = Column(Text, nullable=True)
    workflow_status = Column(String(40), nullable=False, default="Registered", index=True)
    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    case = relationship("Case", back_populates="samples")
    officer = relationship("User", back_populates="samples")
    device = relationship("Device", back_populates="samples")
    sensor_readings = relationship("SensorReading", back_populates="sample", cascade="all, delete-orphan")
    ai_predictions = relationship("AIPrediction", back_populates="sample", cascade="all, delete-orphan")
    test_records = relationship("TestRecord", back_populates="sample", cascade="all, delete-orphan")
    evidence_records = relationship("EvidenceRecord", back_populates="sample", cascade="all, delete-orphan")
    lab_confirmations = relationship("LabConfirmation", back_populates="sample", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_samples_case_officer", "case_id", "officer_id"),
    )
