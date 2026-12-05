# D-SCAN Hardware Integration API Contract

## Overview
D-SCAN portable SPE (Screen-Printed Electrode) devices communicate with the FastAPI backend over HTTPS using a **protocol-agnostic REST contract** (supporting Wi-Fi, LTE, or gateway-tethered upload without assuming a specific microcontroller or radio stack).

## 1. Device Authentication
Provisioned devices authenticate using HTTP headers:
- `X-Device-ID`: Unique device code (e.g., `DSCAN-UNIT-01`)
- `X-Device-Secret`: Device API secret (verified against bcrypt hash stored in `devices.api_key_hash`)

## 2. Sensor Data Upload (`POST /api/readings`)
### Request Body
```json
{
  "sample_id": "DS-2026-0001",
  "dpv_voltages": [-0.2, -0.15, "..."],
  "dpv_raw_signal": [0.71, 0.73, "..."],
  "peak_current": 18.4,
  "peak_position": 0.61,
  "signal_area": 14.1,
  "peak_shape": "Sharp Symmetric",
  "signal_noise": 0.17,
  "optical_wavelengths": [400, 420, "..."],
  "optical_spectrum": [0.08, 0.14, "..."],
  "optical_reading": 0.79,
  "data_quality_score": 0.92,
  "measurement_timestamp": "2026-12-05T14:30:00Z",
  "idempotency_key": "DSCAN-UNIT-01-DS-2026-0001-1733409000",
  "run_ai_pipeline": true,
  "is_demo": false
}
```

### Offline Sync & Duplicate Protection
- Devices operating offline queue JSON payloads locally and assign a deterministic `idempotency_key`.
- On reconnect, the backend deduplicates via `sensor_readings.idempotency_key` (returning `"duplicate": true` without creating duplicate AI predictions or evidence records).
- Array lengths of `dpv_raw_signal` == `dpv_voltages` and `optical_spectrum` == `optical_wavelengths` are strictly validated.

## 3. Direct USB Serial & Bluetooth Low Energy (BLE) Bridge
The D-SCAN web console supports direct browser-to-hardware connections in **Device Management** and **Sensor Monitoring** (using Chromium Web Serial & Web Bluetooth APIs over HTTPS or `localhost`):

### A. USB Serial Port (Web Serial API)
- Connect portable SPE units over USB-C / USB-UART (CP210x, CH340, FTDI, ESP32, STM32).
- Configurable baud rates: `9600` to `921600` (default `115200`, 8N1).

### B. Bluetooth Low Energy (Web Bluetooth GATT)
- Default Service: Nordic UART Service (`6e400001-b5a3-f393-e0a9-e50e24dcca9e`)
- RX Write Characteristic: `6e400002-b5a3-f393-e0a9-e50e24dcca9e`
- TX Notify Characteristic: `6e400003-b5a3-f393-e0a9-e50e24dcca9e`
- Custom GATT Service & Characteristic UUIDs can be entered directly in the UI.

### C. Expected Newline-Delimited JSON Frame (`\n` terminated)
```json
{"sample_id":"DS-2026-0001","peak_current":18.7,"peak_position":0.62,"signal_area":14.1,"peak_shape":"Sharp Symmetric","signal_noise":0.16,"optical_reading":0.82,"data_quality_score":0.94,"battery_level":88}
```
Full `dpv_voltages`, `dpv_raw_signal`, `optical_wavelengths`, and `optical_spectrum` arrays are accepted directly when emitted by the device firmware.

### D. Transport Status Sync Endpoint
- `POST /api/devices/{device_code}/connection` updates `connection_type` (`USB Serial`, `Bluetooth LE`, `Wi-Fi / REST`, `Offline`), `connection_address`, `status`, and `battery_level` in the database and logs an audit entry.

## 4. Live Device Monitoring (`WS /ws/devices`)
Connect via WebSocket (`wss://host/ws/devices`) for device connection snapshots and heartbeat pings (`"ping"` -> `{"type": "pong"}`).
