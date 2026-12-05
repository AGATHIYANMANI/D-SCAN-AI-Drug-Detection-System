import os
import tempfile
import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(tempfile.gettempdir(), 'dscan_test.db')}"
os.environ["DEMO_MODE_ENABLED"] = "true"

from app.main import app  # noqa: E402
from app.database.session import Base, engine  # noqa: E402


@pytest.fixture(scope="module")
def client():
    if os.path.exists(os.path.join(tempfile.gettempdir(), "dscan_test.db")):
        os.remove(os.path.join(tempfile.gettempdir(), "dscan_test.db"))
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, username: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_health_and_seeded_overview(client: TestClient):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"

    token = _login(client, "admin", "Admin@1234")
    ov = client.get("/api/analytics/overview", headers={"Authorization": f"Bearer {token}"})
    assert ov.status_code == 200
    kpis = ov.json()["kpis"]
    assert kpis["total_tests"] >= 26
    assert kpis["registered_samples"] >= 26
    assert kpis["connected_devices"] >= 3


def test_rbac_enforcement(client: TestClient):
    officer_token = _login(client, "officer.sharma", "Officer@1234")
    # Officer cannot create users or view audit logs
    r1 = client.get("/api/audit-logs", headers={"Authorization": f"Bearer {officer_token}"})
    assert r1.status_code == 403

    # Auditor cannot register samples
    auditor_token = _login(client, "auditor.singh", "Auditor@1234")
    r2 = client.post(
        "/api/samples",
        headers={"Authorization": f"Bearer {auditor_token}"},
        json={
            "case_number": "CASE-TEST-99",
            "sample_reference_number": "REF-FAIL-1",
            "collection_datetime": "2026-12-01T10:00:00Z",
            "collection_location": "Test",
            "sample_description": "Test",
        },
    )
    assert r2.status_code == 403


def test_full_sample_sensor_ai_evidence_lab_workflow(client: TestClient):
    officer_token = _login(client, "officer.sharma", "Officer@1234")
    forensic_token = _login(client, "forensic.mehta", "Forensic@1234")
    lab_token = _login(client, "lab.kapoor", "Lab@1234")

    # 1. Register sample
    reg = client.post(
        "/api/samples",
        headers={"Authorization": f"Bearer {officer_token}"},
        json={
            "case_number": "CASE-LIVE-2026-001",
            "case_title": "Pilot Verification Case",
            "sample_reference_number": "REF-LIVE-9001",
            "collection_datetime": "2026-12-05T10:15:00Z",
            "collection_location": "Sector 17 Field Checkpoint",
            "gps_latitude": 30.741,
            "gps_longitude": 76.782,
            "sample_description": "White crystalline substance in vial",
            "device_id": "DSCAN-UNIT-01",
            "sensor_strip_id": "SPE-9001",
            "is_demo": False,
        },
    )
    assert reg.status_code == 201, reg.text
    sample_id = reg.json()["sample_id"]
    assert sample_id.startswith("DS-")

    # Duplicate reference protection
    dup = client.post(
        "/api/samples",
        headers={"Authorization": f"Bearer {officer_token}"},
        json={
            "case_number": "CASE-LIVE-2026-001",
            "sample_reference_number": "REF-LIVE-9001",
            "collection_datetime": "2026-12-05T10:15:00Z",
            "collection_location": "Sector 17",
            "sample_description": "Duplicate",
        },
    )
    assert dup.status_code == 409

    # 2. Portable device uploads sensor readings using device credentials
    voltages = [-0.2 + i * 0.05 for i in range(25)]
    currents = [1.0 + (18.0 if i == 16 else 0.5) for i in range(25)]
    upload = client.post(
        "/api/readings",
        headers={"X-Device-ID": "DSCAN-UNIT-01", "X-Device-Secret": "demo-secret-DSCAN-UNIT-01"},
        json={
            "sample_id": sample_id,
            "dpv_raw_signal": currents,
            "dpv_voltages": voltages,
            "peak_current": 19.2,
            "peak_position": 0.61,
            "signal_area": 14.8,
            "peak_shape": "Sharp Symmetric",
            "signal_noise": 0.16,
            "optical_reading": 0.81,
            "optical_spectrum": [0.1, 0.4, 0.81, 0.3],
            "optical_wavelengths": [450, 500, 525, 600],
            "data_quality_score": 0.93,
            "measurement_timestamp": "2026-12-05T10:20:00Z",
            "idempotency_key": "live-scan-9001",
            "run_ai_pipeline": True,
            "is_demo": False,
        },
    )
    assert upload.status_code == 201, upload.text
    body = upload.json()
    assert body["duplicate"] is False
    assert body["screening_classification"] in ("Positive", "Negative", "Uncertain", "Unknown")
    evidence_code = body["evidence_code"]

    # Idempotency check
    replay = client.post(
        "/api/readings",
        headers={"X-Device-ID": "DSCAN-UNIT-01", "X-Device-Secret": "demo-secret-DSCAN-UNIT-01"},
        json={
            "sample_id": sample_id,
            "dpv_raw_signal": currents,
            "dpv_voltages": voltages,
            "peak_current": 19.2,
            "peak_position": 0.61,
            "signal_area": 14.8,
            "peak_shape": "Sharp Symmetric",
            "signal_noise": 0.16,
            "optical_reading": 0.81,
            "optical_spectrum": [0.1, 0.4, 0.81, 0.3],
            "optical_wavelengths": [450, 500, 525, 600],
            "data_quality_score": 0.93,
            "measurement_timestamp": "2026-12-05T10:20:00Z",
            "idempotency_key": "live-scan-9001",
        },
    )
    assert replay.status_code == 201
    assert replay.json()["duplicate"] is True

    # 3. Verify Evidence SHA-256 hash
    verify = client.post(
        "/api/evidence/verify",
        headers={"Authorization": f"Bearer {forensic_token}"},
        json={"evidence_id": evidence_code},
    )
    assert verify.status_code == 200
    assert verify.json()["matches"] is True

    # 4. Lab officer updates and finalizes confirmatory result
    lab_upd = client.post(
        "/api/lab-results",
        headers={"Authorization": f"Bearer {lab_token}"},
        json={
            "sample_id": sample_id,
            "laboratory_reference_id": "CFSL-LIVE-9001",
            "confirmation_method": "GC-MS",
            "laboratory_result": "Confirmed synthetic stimulant via GC-MS.",
            "confirmation_status": "Confirmed",
            "finalize": True,
        },
    )
    assert lab_upd.status_code == 201, lab_upd.text
    assert lab_upd.json()["confirmation_status"] == "Confirmed"


def test_reports_devices_users_audit_and_demo_reset(client: TestClient):
    admin_token = _login(client, "admin", "Admin@1234")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # CSV & PDF report exports
    csv_resp = client.get("/api/reports/export?report_type=result_distribution&export_format=csv", headers=headers)
    assert csv_resp.status_code == 200
    assert "Sample ID" in csv_resp.text

    pdf_resp = client.get("/api/reports/export?report_type=evidence_integrity&export_format=pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")

    # Device registration
    dev_resp = client.post(
        "/api/devices",
        headers=headers,
        json={
            "device_code": "DSCAN-UNIT-99",
            "device_name": "Test Provisioned Unit",
            "assigned_location": "Sector 17 Lab",
            "device_secret": "SuperSecretDevice99",
        },
    )
    assert dev_resp.status_code == 201, dev_resp.text
    assert dev_resp.json()["device_code"] == "DSCAN-UNIT-99"

    # USB Serial and Bluetooth LE transport status updates
    usb_conn = client.post(
        "/api/devices/DSCAN-UNIT-99/connection",
        headers=headers,
        json={
            "connection_type": "USB Serial",
            "connection_address": "USB VID:10c4 PID:ea60 @ 115200 baud",
            "status": "Online",
            "sync_status": "USB Connected",
            "battery_level": 91,
        },
    )
    assert usb_conn.status_code == 200, usb_conn.text
    assert usb_conn.json()["connection_type"] == "USB Serial"

    ble_conn = client.post(
        "/api/devices/DSCAN-UNIT-99/connection",
        headers=headers,
        json={
            "connection_type": "Bluetooth LE",
            "connection_address": "BLE: DSCAN-UNIT-99",
            "status": "Online",
            "sync_status": "BLE Connected",
            "battery_level": 89,
        },
    )
    assert ble_conn.status_code == 200, ble_conn.text
    assert ble_conn.json()["connection_type"] == "Bluetooth LE"

    # Audit logs accessible to admin
    audit_resp = client.get("/api/audit-logs", headers=headers)
    assert audit_resp.status_code == 200
    assert audit_resp.json()["total"] >= 1

    # Demo reset preserves non-demo data while restoring demo data
    reset_resp = client.post("/api/system/demo-reset", headers=headers)
    assert reset_resp.status_code == 200
    assert reset_resp.json()["details"]["samples"] == 26

