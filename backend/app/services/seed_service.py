"""
Seed and reset service for D-SCAN demonstration data and RBAC roles.
All seeded operational records are strictly tagged with is_demo=True.
"""

from datetime import datetime, timedelta, timezone
import math
import random
from typing import Dict, List
from sqlalchemy.orm import Session

from app.ai.inference import (
    CALIBRATION_NOTE,
    MODEL_ALGORITHM,
    MODEL_NAME,
    MODEL_VERSION,
    inference_service,
)
from app.models.case_sample import Case, Device, Sample
from app.models.evidence_lab_audit import (
    AuditLog,
    EvidenceEvent,
    EvidenceRecord,
    LabConfirmation,
    Notification,
)
from app.models.forensic import AIPrediction, ModelVersion, SensorReading, TestRecord
from app.models.user import Role, User
from app.security.auth import (
    ROLE_ADMIN,
    ROLE_AUDITOR,
    ROLE_FORENSIC,
    ROLE_LAB,
    ROLE_POLICE,
)
from app.security.password import hash_password
from app.services.evidence_service import create_evidence_record


ROLE_DEFINITIONS = [
    (
        ROLE_ADMIN,
        "Full system administration, user management, device provisioning, and configuration.",
        ["*"],
    ),
    (
        ROLE_POLICE,
        "Register field samples, view assigned cases, and inspect authorized test records.",
        ["samples:create", "samples:read", "tests:read", "readings:read", "devices:read"],
    ),
    (
        ROLE_FORENSIC,
        "Review sensor readings, inspect AI screening results, and manage digital evidence.",
        ["samples:read", "tests:read", "tests:review", "readings:read", "ai:read", "ai:predict", "evidence:read", "evidence:verify", "reports:export"],
    ),
    (
        ROLE_LAB,
        "Access assigned laboratory samples, upload confirmation reports, and finalize lab records.",
        ["samples:read", "tests:read", "lab:read", "lab:update", "lab:finalize", "reports:export"],
    ),
    (
        ROLE_AUDITOR,
        "Read-only oversight of audit logs, evidence integrity history, and compliance reports.",
        ["audit:read", "evidence:read", "evidence:verify", "tests:read", "lab:read", "reports:read"],
    ),
]


def _simulate_dpv_curve(peak_pos: float, peak_amp: float, noise_lvl: float, seed: int) -> Dict[str, List[float]]:
    rng = random.Random(seed)
    voltages = [round(-0.2 + i * 0.025, 4) for i in range(49)]  # -0.20V to +1.00V
    currents: List[float] = []
    for v in voltages:
        baseline = 0.6 + 0.35 * max(0.0, v + 0.2)
        gaussian = peak_amp * math.exp(-((v - peak_pos) ** 2) / (2 * (0.075 ** 2)))
        jitter = rng.uniform(-noise_lvl, noise_lvl)
        currents.append(round(max(0.05, baseline + gaussian + jitter), 4))
    return {"voltages": voltages, "currents": currents}


def _simulate_optical_spectrum(opt_reading: float, seed: int) -> Dict[str, List[float]]:
    rng = random.Random(seed + 1000)
    wavelengths = [380 + i * 15 for i in range(24)]  # 380nm to 725nm
    spectrum: List[float] = []
    for wl in wavelengths:
        band = opt_reading * math.exp(-((wl - 525) ** 2) / (2 * (48.0 ** 2)))
        base = 0.06 + rng.uniform(-0.012, 0.012)
        spectrum.append(round(max(0.01, base + band), 4))
    return {"wavelengths": wavelengths, "intensities": spectrum}


def ensure_roles_and_users(db: Session) -> Dict[str, User]:
    role_map: Dict[str, Role] = {}
    for name, desc, perms in ROLE_DEFINITIONS:
        role = db.query(Role).filter(Role.name == name).first()
        if not role:
            role = Role(name=name, description=desc, permissions=perms)
            db.add(role)
            db.flush()
        role_map[name] = role

    demo_users_spec = [
        ("admin", "admin@dscan.forensic.gov.in", "Insp. Rajeshwar Verma", "CHD-ADM-001", "Digital Forensics HQ", ROLE_ADMIN, "Admin@1234"),
        ("officer.sharma", "sharma.nc@dscan.forensic.gov.in", "SI Vikram Sharma", "CHD-POL-104", "Narcotics Field Squad A", ROLE_POLICE, "Officer@1234"),
        ("officer.kaur", "kaur.nc@dscan.forensic.gov.in", "ASI Harpreet Kaur", "CHD-POL-118", "Narcotics Field Squad B", ROLE_POLICE, "Officer@1234"),
        ("forensic.mehta", "mehta.fsl@dscan.forensic.gov.in", "Dr. Ananya Mehta", "CHD-FSL-202", "Electrochemical Screening Unit", ROLE_FORENSIC, "Forensic@1234"),
        ("lab.kapoor", "kapoor.cfsl@dscan.forensic.gov.in", "Dr. Arjun Kapoor", "CHD-LAB-301", "CFSL Toxicology Division", ROLE_LAB, "Lab@1234"),
        ("auditor.singh", "singh.audit@dscan.forensic.gov.in", "Manpreet Singh (Audit)", "CHD-AUD-401", "Internal Vigilance & Audit", ROLE_AUDITOR, "Auditor@1234"),
    ]

    users_by_username: Dict[str, User] = {}
    for uname, email, full_name, badge, dept, role_name, raw_pw in demo_users_spec:
        user = db.query(User).filter(User.username == uname).first()
        if not user:
            user = User(
                username=uname,
                email=email,
                full_name=full_name,
                badge_id=badge,
                department=dept,
                password_hash=hash_password(raw_pw),
                role_id=role_map[role_name].id,
                is_active=True,
                timezone="Asia/Kolkata",
            )
            db.add(user)
            db.flush()
        users_by_username[uname] = user

    if not db.query(ModelVersion).filter(ModelVersion.version == MODEL_VERSION).first():
        mv = ModelVersion(
            model_name=MODEL_NAME,
            version=MODEL_VERSION,
            algorithm=MODEL_ALGORITHM,
            validation_status="Demonstration Only - Unvalidated",
            is_active=True,
            is_demo_model=True,
            calibration_note=CALIBRATION_NOTE,
            feature_schema=[
                "peak_current_uA",
                "peak_position_V",
                "signal_area",
                "signal_noise",
                "optical_reading_au",
                "data_quality_score",
            ],
            metrics={"note": "Trained on synthetic demonstration distributions only"},
        )
        db.add(mv)
        db.flush()

    return users_by_username


def seed_demo_dataset(db: Session) -> Dict[str, int]:
    """Populate 26 clearly labelled demonstration test records if none exist."""
    users = ensure_roles_and_users(db)

    existing_demo = db.query(Sample).filter(Sample.is_demo.is_(True)).count()
    if existing_demo > 0:
        return {"samples": existing_demo, "skipped": 1}

    now = datetime.now(timezone.utc)
    police_users = [users["officer.sharma"], users["officer.kaur"]]
    forensic_user = users["forensic.mehta"]
    lab_user = users["lab.kapoor"]
    admin_user = users["admin"]

    # Seed devices
    devices_spec = [
        ("DSCAN-UNIT-01", "D-SCAN Portable Unit Alpha", "SPE-HW-1.2", "FW-1.4.2", "Online", "USB Serial", "COM3 @ 115200 baud", "Sector 17 Checkpost", police_users[0], 89, "Synchronized", 1),
        ("DSCAN-UNIT-02", "D-SCAN Portable Unit Bravo", "SPE-HW-1.2", "FW-1.4.2", "Online", "Bluetooth LE", "BLE GATT (Nordic UART)", "ISBT Sector 43", police_users[1], 76, "Synchronized", 2),
        ("DSCAN-UNIT-03", "D-SCAN Portable Unit Charlie", "SPE-HW-1.1", "FW-1.3.8", "Online", "Wi-Fi / REST", "HTTPS Gateway", "Railway Station Unit", police_users[0], 64, "Synchronized", 45),
        ("DSCAN-UNIT-04", "D-SCAN Portable Unit Delta", "SPE-HW-1.1", "FW-1.3.5", "Maintenance", "USB Serial", "COM5 @ 115200 baud", "FSL Calibration Bench", forensic_user, 42, "Pending Calibration", 360),
        ("DSCAN-UNIT-05", "D-SCAN Portable Unit Echo", "SPE-HW-1.0", "FW-1.2.9", "Offline", "Offline", None, "Industrial Area Phase II", police_users[1], 18, "Offline Queue (0)", 1440),
    ]
    devices: List[Device] = []
    for code, name, hw, fw, status_val, conn_type, conn_addr, loc, officer, batt, sync_st, mins_ago in devices_spec:
        dev = db.query(Device).filter(Device.device_code == code).first()
        if not dev:
            dev = Device(
                device_code=code,
                device_name=name,
                hardware_version=hw,
                firmware_version=fw,
                status=status_val,
                connection_type=conn_type,
                connection_address=conn_addr,
                api_key_hash=hash_password(f"demo-secret-{code}"),
                assigned_location=loc,
                assigned_officer_id=officer.id,
                last_communication_at=now - timedelta(minutes=mins_ago),
                battery_level=batt,
                sync_status=sync_st,
                total_tests_performed=0,
                is_active=True,
                is_demo=True,
            )
            db.add(dev)
            db.flush()
        devices.append(dev)

    # Seed cases
    cases_spec = [
        ("CASE-CHD-2026-0101", "Sector 17 Transit Seizure Screening", "Chandigarh Police Narcotics Cell", "Sector 17 Division"),
        ("CASE-CHD-2026-0102", "ISBT-43 Inter-State Parcel Inspection", "Chandigarh Police Narcotics Cell", "Sector 43 Division"),
        ("CASE-CHD-2026-0103", "Railway Junction Routine Field Check", "GRP & Narcotics Joint Unit", "Railway Division"),
        ("CASE-CHD-2026-0104", "Manimajra Night Patrol Seizure", "Chandigarh Police Crime Branch", "Manimajra Division"),
        ("CASE-CHD-2026-0105", "Industrial Area Warehouse Inspection", "NCB Joint Task Force", "East Division"),
        ("CASE-CHD-2026-0106", "University Perimeter Screening Drive", "Special Task Force", "Sector 14 Division"),
    ]
    cases: List[Case] = []
    for cnum, ctitle, agency, juris in cases_spec:
        c = db.query(Case).filter(Case.case_number == cnum).first()
        if not c:
            c = Case(
                case_number=cnum,
                title=ctitle,
                agency=agency,
                jurisdiction=juris,
                status="Open",
                lead_officer_id=police_users[0].id,
                is_demo=True,
            )
            db.add(c)
            db.flush()
        cases.append(c)

    model_ver = db.query(ModelVersion).filter(ModelVersion.version == MODEL_VERSION).first()

    # 26 diverse demo scenarios: (profile, lab_status, workflow_override, days_ago, location, desc)
    # profiles: pos, neg, unc, unk, fail
    scenarios = [
        ("pos", "Confirmed", "Lab Confirmed", 28, "Sector 17 Bus Stand", "Off-white crystalline powder packet (DEMO)"),
        ("neg", "Not Required", "Closed", 27, "ISBT Sector 43 Bay 4", "Control pharmaceutical tablet (DEMO)"),
        ("pos", "Report Received", "Under Review", 25, "Railway Station Platform 1", "Sealed foil pouch residue (DEMO)"),
        ("unc", "Testing in Progress", "Lab Pending", 23, "Manimajra Checkpoint", "Mixed pale powder sample (DEMO)"),
        ("neg", "Not Required", "Closed", 22, "Sector 22 Market Checkpost", "Unlabelled herbal sachet (DEMO)"),
        ("pos", "Received by Laboratory", "Lab Pending", 20, "Industrial Area Phase I", "Crystalline granules in vial (DEMO)"),
        ("unk", "Sent to Laboratory", "Lab Pending", 18, "Sector 14 Gate 2", "Unknown viscous liquid residue (DEMO)"),
        ("pos", "Confirmed", "Lab Confirmed", 17, "Dhanas Naka Checkpoint", "Pressed blue synthetic tablets (DEMO)"),
        ("neg", "Not Required", "Closed", 16, "Sector 35 Parking Lot", "White excipient powder (DEMO)"),
        ("unc", "Awaiting Dispatch", "Under Review", 14, "Kajheri Checkpost", "Fine beige crystalline trace (DEMO)"),
        ("pos", "Testing in Progress", "Lab Pending", 13, "ISBT Sector 43 Parcel Desk", "Plastic zip-lock powder trace (DEMO)"),
        ("neg", "Not Required", "Closed", 12, "Sector 11 Checkpoint", "Saline swab control (DEMO)"),
        ("fail", "Not Required", "Retest Required", 11, "Sector 45 Night Patrol", "Damaged SPE strip contact during scan (DEMO)"),
        ("pos", "Sent to Laboratory", "Lab Pending", 10, "Hallomajra Chowk", "White micro-crystalline substance (DEMO)"),
        ("neg", "Not Required", "Closed", 9, "Attawa Market Naka", "Starch-like adulterant sample (DEMO)"),
        ("unc", "Inconclusive", "Under Review", 8, "Sector 26 Grain Market", "Impure blended powder (DEMO)"),
        ("pos", "Confirmed", "Lab Confirmed", 7, "Zirakpur Barrier Checkpost", "Translucent shard specimen (DEMO)"),
        ("neg", "Not Required", "Closed", 6, "Panchkula Border Naka", "Over-the-counter analgesic crush (DEMO)"),
        ("unk", "Awaiting Dispatch", "Under Review", 5, "IT Park Road Checkpost", "Uncharacterized botanical extract (DEMO)"),
        ("pos", "Received by Laboratory", "Lab Pending", 4, "Sector 38 West Checkpoint", "High-purity white powder trace (DEMO)"),
        ("neg", "Not Required", "Closed", 3, "Sector 17 Plaza Patrol", "Glucose control matrix (DEMO)"),
        ("unc", "Sent to Laboratory", "Lab Pending", 2, "Mauli Jagran Barrier", "Humid clumped powder swab (DEMO)"),
        ("pos", "Awaiting Dispatch", "Screened", 2, "Bapu Dham Colony Naka", "Small foil-wrapped sample (DEMO)"),
        ("neg", "Not Required", "Screened", 1, "Sector 15 Checkpost", "Buffer blank calibration check (DEMO)"),
        ("pos", "Awaiting Dispatch", "Screened", 1, "ISBT-43 Arrival Gate", "Suspected synthetic stimulant trace (DEMO)"),
        ("unc", "Awaiting Dispatch", "Screened", 0, "Railway Station Parcel Office", "Mixed crystalline residue (DEMO)"),
    ]

    lab_methods = ["GC-MS", "LC-MS/MS", "FTIR Spectroscopy", "HPLC-DAD"]
    rng = random.Random(2026)

    for idx, (profile, lab_st, wf_override, days_ago, loc, desc) in enumerate(scenarios, start=1):
        officer = police_users[idx % len(police_users)]
        device = devices[idx % 3]  # Active field units 01..03
        case = cases[idx % len(cases)]
        ts = now - timedelta(days=days_ago, hours=(idx * 3) % 12, minutes=(idx * 11) % 55)
        sample_code = f"DS-2026-{idx:04d}"

        sample = Sample(
            sample_id=sample_code,
            case_id=case.id,
            officer_id=officer.id,
            device_id=device.id,
            sample_reference_number=f"REF-CHD-26-{1000 + idx}",
            collection_datetime=ts - timedelta(minutes=25),
            collection_location=loc,
            gps_latitude=round(30.70 + rng.uniform(0.01, 0.06), 6),
            gps_longitude=round(76.74 + rng.uniform(0.01, 0.08), 6),
            sample_description=desc,
            sensor_strip_id=f"SPE-APT-26-{500 + idx}",
            notes="DEMO DATA: Simulated field screening entry for pilot demonstration.",
            workflow_status=wf_override,
            is_demo=True,
        )
        db.add(sample)
        db.flush()

        # Sensor profile generation
        if profile == "pos":
            peak_current = round(rng.uniform(16.0, 22.5), 3)
            peak_pos = round(rng.uniform(0.58, 0.66), 3)
            signal_area = round(peak_current * 0.76, 3)
            peak_shape = "Sharp Symmetric"
            noise = round(rng.uniform(0.12, 0.25), 3)
            optical = round(rng.uniform(0.70, 0.90), 3)
            quality = round(rng.uniform(0.86, 0.96), 3)
        elif profile == "neg":
            peak_current = round(rng.uniform(1.5, 3.2), 3)
            peak_pos = round(rng.uniform(0.18, 0.28), 3)
            signal_area = round(peak_current * 0.72, 3)
            peak_shape = "Baseline Flat"
            noise = round(rng.uniform(0.08, 0.18), 3)
            optical = round(rng.uniform(0.12, 0.24), 3)
            quality = round(rng.uniform(0.88, 0.97), 3)
        elif profile == "unc":
            peak_current = round(rng.uniform(8.0, 10.5), 3)
            peak_pos = round(rng.uniform(0.39, 0.49), 3)
            signal_area = round(peak_current * 0.70, 3)
            peak_shape = "Broad / Shouldered"
            noise = round(rng.uniform(0.35, 0.55), 3)
            optical = round(rng.uniform(0.42, 0.54), 3)
            quality = round(rng.uniform(0.65, 0.78), 3)
        elif profile == "unk":
            peak_current = round(rng.uniform(5.0, 14.0), 3)
            peak_pos = round(rng.uniform(0.30, 0.75), 3)
            signal_area = round(peak_current * 0.65, 3)
            peak_shape = "Irregular"
            noise = round(rng.uniform(1.25, 1.60), 3)
            optical = round(rng.uniform(0.30, 0.65), 3)
            quality = round(rng.uniform(0.28, 0.40), 3)
        else:  # fail
            peak_current = 0.42
            peak_pos = 0.05
            signal_area = 0.18
            peak_shape = "Electrode Open Circuit"
            noise = 1.85
            optical = 0.04
            quality = 0.18

        dpv = _simulate_dpv_curve(peak_pos, peak_current, noise, idx)
        opt = _simulate_optical_spectrum(optical, idx)

        reading = SensorReading(
            sample_id=sample.id,
            device_id=device.id,
            dpv_raw_signal=dpv["currents"],
            dpv_voltages=dpv["voltages"],
            peak_current=peak_current,
            peak_position=peak_pos,
            signal_area=signal_area,
            peak_shape=peak_shape,
            signal_noise=noise,
            optical_reading=optical,
            optical_spectrum=opt["intensities"],
            optical_wavelengths=opt["wavelengths"],
            data_quality_score=quality,
            data_quality_status="Good" if quality >= 0.8 else ("Fair" if quality >= 0.55 else "Poor"),
            measurement_timestamp=ts,
            idempotency_key=f"demo-reading-{sample_code}",
            is_demo=True,
        )
        db.add(reading)
        db.flush()

        pred_out = inference_service.predict_from_reading(
            peak_current=peak_current,
            peak_position=peak_pos,
            signal_area=signal_area,
            peak_shape=peak_shape,
            signal_noise=noise,
            optical_reading=optical,
            data_quality_score=quality,
            dpv_raw_signal=dpv["currents"],
            optical_spectrum=opt["intensities"],
        )

        reviewed = wf_override in ("Closed", "Lab Confirmed", "Lab Pending", "Under Review")
        ai_pred = AIPrediction(
            sample_id=sample.id,
            sensor_reading_id=reading.id,
            model_version_id=model_ver.id if model_ver else None,
            model_name=pred_out.model_name,
            model_version=pred_out.model_version,
            screening_classification=pred_out.screening_classification if profile != "fail" else "Unknown",
            confidence_score=pred_out.confidence_score if profile != "fail" else None,
            confidence_is_calibrated=False,
            processing_status="Failed - Signal Fault" if profile == "fail" else pred_out.processing_status,
            input_data_quality=pred_out.input_data_quality,
            electrochemical_features=pred_out.electrochemical_features,
            optical_features=pred_out.optical_features,
            human_review_status="Reviewed" if reviewed else "Pending Review",
            human_reviewed_by=forensic_user.id if reviewed else None,
            human_review_notes="DEMO DATA: Preliminary screening reviewed by forensic analyst." if reviewed else None,
            human_reviewed_at=ts + timedelta(hours=1) if reviewed else None,
            prediction_timestamp=ts + timedelta(seconds=8),
            is_demo=True,
        )
        db.add(ai_pred)
        db.flush()

        test_rec = TestRecord(
            sample_id=sample.id,
            device_id=device.id,
            officer_id=officer.id,
            sensor_reading_id=reading.id,
            ai_prediction_id=ai_pred.id,
            test_date=ts,
            screening_result=ai_pred.screening_classification,
            confidence_score=ai_pred.confidence_score,
            workflow_status=wf_override,
            evidence_status="Hashed & Verified",
            lab_confirmation_status=lab_st,
            failure_reason="Electrochemical contact fault detected; retest ordered." if profile == "fail" else None,
            is_demo=True,
        )
        db.add(test_rec)
        db.flush()

        device.total_tests_performed = (device.total_tests_performed or 0) + 1

        create_evidence_record(
            db,
            sample=sample,
            test_record=test_rec,
            sensor_reading=reading,
            ai_prediction=ai_pred,
            actor=officer,
            is_demo=True,
        )

        # Lab confirmation record for Positive, Uncertain, Unknown, or explicitly tracked
        if lab_st != "Not Required":
            dispatch_dt = ts + timedelta(hours=4) if lab_st != "Awaiting Dispatch" else None
            recv_dt = ts + timedelta(hours=18) if lab_st in ("Received by Laboratory", "Testing in Progress", "Report Received", "Confirmed", "Inconclusive") else None
            lab_res = None
            finalized_by = None
            finalized_at = None
            method = lab_methods[idx % len(lab_methods)] if recv_dt else None
            if lab_st == "Confirmed":
                lab_res = "DEMO LAB FINDING: Synthetic cathinone analogue confirmed via GC-MS reference library."
                finalized_by = lab_user.id
                finalized_at = ts + timedelta(days=2)
            elif lab_st == "Report Received":
                lab_res = "DEMO LAB FINDING: Preliminary GC-MS trace consistent with synthetic stimulant; awaiting final sign-off."
            elif lab_st == "Inconclusive":
                lab_res = "DEMO LAB FINDING: Insufficient analyte concentration for definitive spectral match."

            lab_rec = LabConfirmation(
                sample_id=sample.id,
                test_record_id=test_rec.id,
                case_id=case.id,
                laboratory_reference_id=f"CFSL-2026-{4000 + idx}",
                laboratory_name="Central Forensic Science Laboratory (CFSL), Chandigarh",
                dispatch_date=dispatch_dt,
                received_date=recv_dt,
                confirmation_method=method,
                laboratory_result=lab_res,
                reviewing_officer_id=forensic_user.id,
                finalized_by_id=finalized_by,
                finalized_at=finalized_at,
                confirmation_status=lab_st,
                notes="DEMO DATA: Simulated laboratory tracking workflow.",
                is_demo=True,
            )
            db.add(lab_rec)

    # Seed notifications and audit logs
    db.add(
        Notification(
            role_target=ROLE_FORENSIC,
            title="DEMO: Positive Screening Flagged",
            message="Sample DS-2026-0025 returned a Positive preliminary screening result and awaits forensic review.",
            severity="warning",
            link="/tests",
        )
    )
    db.add(
        Notification(
            role_target=ROLE_LAB,
            title="DEMO: Samples Pending Lab Confirmation",
            message="Multiple demonstration samples are awaiting dispatch or testing at CFSL.",
            severity="info",
            link="/lab-confirmation",
        )
    )
    db.add(
        AuditLog(
            user_id=admin_user.id,
            username=admin_user.username,
            action="DEMO_SEED_INITIALIZED",
            record_type="System",
            record_id="demo-seed-v1",
            action_status="SUCCESS",
            new_value={"seeded_samples": len(scenarios), "is_demo": True},
            request_metadata={"source": "seed_service"},
        )
    )

    db.commit()
    return {"samples": len(scenarios), "devices": len(devices), "cases": len(cases)}


def reset_demo_data(db: Session, actor: User) -> Dict[str, int]:
    """Delete all is_demo=True records and re-seed fresh demonstration dataset."""
    db.query(LabConfirmation).filter(LabConfirmation.is_demo.is_(True)).delete(synchronize_session=False)
    demo_ev_ids = [r[0] for r in db.query(EvidenceRecord.id).filter(EvidenceRecord.is_demo.is_(True)).all()]
    if demo_ev_ids:
        db.query(EvidenceEvent).filter(EvidenceEvent.evidence_record_id.in_(demo_ev_ids)).delete(synchronize_session=False)
    db.query(EvidenceRecord).filter(EvidenceRecord.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(TestRecord).filter(TestRecord.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(AIPrediction).filter(AIPrediction.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(SensorReading).filter(SensorReading.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(Sample).filter(Sample.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(Case).filter(Case.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(Device).filter(Device.is_demo.is_(True)).delete(synchronize_session=False)
    db.flush()

    db.add(
        AuditLog(
            user_id=actor.id,
            username=actor.username,
            action="DEMO_DATA_RESET",
            record_type="System",
            record_id="demo-reset",
            action_status="SUCCESS",
            new_value={"reset_by": actor.username},
            request_metadata={"source": "admin_action"},
        )
    )
    db.commit()
    return seed_demo_dataset(db)
