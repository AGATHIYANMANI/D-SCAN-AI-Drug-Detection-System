from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class UserSummary(BaseModel):
    id: str
    username: str
    email: str
    full_name: str
    badge_id: str
    department: str
    role_name: str
    is_active: bool
    timezone: str
    last_login_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserSummary


class UserCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    email: str = Field(..., min_length=5, max_length=120)
    full_name: str = Field(..., min_length=2, max_length=120)
    badge_id: str = Field(..., min_length=2, max_length=64)
    department: str = Field(default="Narcotics Control Unit", max_length=120)
    role_name: str
    password: str = Field(..., min_length=8, max_length=128)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    department: Optional[str] = Field(default=None, max_length=120)
    role_name: Optional[str] = None
    is_active: Optional[bool] = None
    timezone: Optional[str] = Field(default=None, max_length=64)
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)


class CaseCreateRequest(BaseModel):
    case_number: str = Field(..., min_length=3, max_length=64)
    title: str = Field(..., min_length=3, max_length=255)
    agency: str = Field(default="Chandigarh Police Narcotics Cell", max_length=120)
    jurisdiction: str = Field(default="Chandigarh UT", max_length=120)


class SampleCreateRequest(BaseModel):
    case_id: Optional[str] = None
    case_number: Optional[str] = None
    case_title: Optional[str] = None
    officer_id: Optional[str] = None
    sample_reference_number: str = Field(..., min_length=3, max_length=80)
    collection_datetime: datetime
    collection_location: str = Field(..., min_length=2, max_length=255)
    gps_latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    gps_longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    sample_description: str = Field(..., min_length=3, max_length=2000)
    device_id: Optional[str] = None
    sensor_strip_id: Optional[str] = Field(default=None, max_length=80)
    notes: Optional[str] = Field(default=None, max_length=2000)
    is_demo: bool = False


class SampleUpdateRequest(BaseModel):
    collection_location: Optional[str] = Field(default=None, max_length=255)
    sample_description: Optional[str] = Field(default=None, max_length=2000)
    sensor_strip_id: Optional[str] = Field(default=None, max_length=80)
    notes: Optional[str] = Field(default=None, max_length=2000)
    workflow_status: Optional[str] = Field(default=None, max_length=40)


class TestCreateRequest(BaseModel):
    sample_id: str
    device_id: Optional[str] = None
    workflow_status: str = "Testing"
    retest_of_id: Optional[str] = None
    failure_reason: Optional[str] = None
    is_demo: bool = False


class TestStatusUpdateRequest(BaseModel):
    workflow_status: str
    failure_reason: Optional[str] = None


class SensorReadingCreateRequest(BaseModel):
    sample_id: str  # accepts either Sample UUID or DS-YYYY-XXXX code
    device_id: Optional[str] = None  # accepts Device UUID or device_code
    dpv_raw_signal: List[float] = Field(..., min_length=5)
    dpv_voltages: List[float] = Field(..., min_length=5)
    peak_current: float
    peak_position: float
    signal_area: float
    peak_shape: str = Field(..., min_length=2, max_length=64)
    signal_noise: float = Field(..., ge=0)
    optical_reading: float
    optical_spectrum: List[float] = Field(..., min_length=3)
    optical_wavelengths: List[float] = Field(..., min_length=3)
    data_quality_score: float = Field(..., ge=0.0, le=1.0)
    measurement_timestamp: datetime
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    run_ai_pipeline: bool = True
    is_demo: bool = False


class AIPredictRequest(BaseModel):
    sample_id: str
    sensor_reading_id: Optional[str] = None


class AIReviewRequest(BaseModel):
    human_review_status: str = Field(..., pattern="^(Reviewed|Flagged for Retest|Escalated to Lab)$")
    human_review_notes: Optional[str] = Field(default=None, max_length=2000)


class EvidenceVerifyRequest(BaseModel):
    evidence_id: str


class EvidenceCorrectionRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)
    corrected_notes: Optional[str] = Field(default=None, max_length=2000)


class LabUpdateRequest(BaseModel):
    sample_id: Optional[str] = None
    test_record_id: Optional[str] = None
    laboratory_reference_id: Optional[str] = Field(default=None, max_length=80)
    laboratory_name: Optional[str] = Field(default=None, max_length=160)
    dispatch_date: Optional[datetime] = None
    received_date: Optional[datetime] = None
    confirmation_method: Optional[str] = Field(default=None, max_length=120)
    laboratory_result: Optional[str] = Field(default=None, max_length=2000)
    confirmation_status: str
    notes: Optional[str] = Field(default=None, max_length=2000)
    finalize: bool = False


class DeviceCreateRequest(BaseModel):
    device_code: str = Field(..., min_length=3, max_length=64)
    device_name: str = Field(..., min_length=3, max_length=120)
    hardware_version: str = Field(default="SPE-HW-1.2", max_length=64)
    firmware_version: str = Field(default="FW-1.4.2", max_length=64)
    assigned_location: str = Field(default="Field Unit", max_length=120)
    assigned_officer_id: Optional[str] = None
    device_secret: str = Field(..., min_length=8, max_length=128)
    status: str = Field(default="Online")
    connection_type: str = Field(default="USB Serial", max_length=32)
    connection_address: Optional[str] = Field(default=None, max_length=120)


class DeviceUpdateRequest(BaseModel):
    device_name: Optional[str] = Field(default=None, max_length=120)
    firmware_version: Optional[str] = Field(default=None, max_length=64)
    status: Optional[str] = None
    connection_type: Optional[str] = Field(default=None, max_length=32)
    connection_address: Optional[str] = Field(default=None, max_length=120)
    assigned_location: Optional[str] = Field(default=None, max_length=120)
    assigned_officer_id: Optional[str] = None
    battery_level: Optional[int] = Field(default=None, ge=0, le=100)
    sync_status: Optional[str] = Field(default=None, max_length=32)
    is_active: Optional[bool] = None


class DeviceConnectionEventRequest(BaseModel):
    connection_type: str = Field(..., pattern="^(USB Serial|Bluetooth LE|Wi-Fi / REST|Offline)$")
    connection_address: Optional[str] = Field(default=None, max_length=120)
    status: str = Field(default="Online", pattern="^(Online|Offline|Maintenance|Unregistered)$")
    sync_status: str = Field(default="Connected", max_length=32)
    battery_level: Optional[int] = Field(default=None, ge=0, le=100)
