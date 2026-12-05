# D-SCAN – AI-Powered Portable Synthetic Drug Detection System

A full-stack forensic screening, digital evidence tracking, and laboratory confirmation platform built for police personnel, forensic investigators, drug-control agencies, and accredited laboratory teams.

> **Forensic Screening Notice:** D-SCAN is a **preliminary screening tool**. AI/ML screening outputs (`Positive`, `Negative`, `Uncertain`, `Unknown`) are uncalibrated demonstration indicators only and never replace accredited confirmatory laboratory testing (e.g., GC-MS, LC-MS/MS, FTIR).

---

## Architecture & Tech Stack

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, Recharts, React Router, Axios, React Hook Form + Zod.
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0 ORM, Alembic migrations, JWT (`PyJWT`), `bcrypt` password hashing, `reportlab` (PDF) & CSV export, WebSocket telemetry.
- **AI/ML:** Modular Scikit-learn (`RandomForestClassifier` + `StandardScaler`) demonstration inference service with versioned model registry (`model_versions`).
- **Database:** PostgreSQL 16 (production / Docker) with full Alembic migrations (`backend/migrations/`), plus zero-config SQLite fallback for local development.

---

## Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── ai/              # Demonstration ML inference pipeline
│   │   ├── api/             # FastAPI REST & WebSocket routers
│   │   ├── core/            # Config, audit logger, notifications
│   │   ├── database/        # SQLAlchemy engine & session
│   │   ├── models/          # 13 relational tables (users, roles, cases, samples, devices, ...)
│   │   ├── schemas/         # Pydantic v2 validation schemas
│   │   ├── security/        # JWT, RBAC, bcrypt, rate limiting
│   │   └── services/        # Evidence SHA-256 hashing, PDF/CSV reports, demo seed
│   ├── migrations/          # Alembic configuration & schema versions
│   ├── tests/               # Pytest integration suite
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── components/      # UI primitives & forensic status badges
│       ├── context/         # AuthContext & ToastContext
│       ├── layouts/         # Persistent dark navy sidebar & topbar
│       ├── pages/           # All 12 functional modules + test detail view
│       ├── services/        # Axios API client with JWT interceptor
│       ├── types/           # TypeScript interfaces
│       └── utils/           # Timezone-aware date & hash formatters
├── docs/
│   └── HARDWARE_API_CONTRACT.md
├── docker-compose.yml
└── .env.example
```

---

## Quick Start (Local Development)

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
OpenAPI/Swagger interactive docs: `http://127.0.0.1:8000/docs`

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open dashboard at `http://localhost:5173`.

---

## PostgreSQL & Docker Deployment

To run with PostgreSQL 16 + FastAPI container:
```bash
cp .env.example .env
# Edit SECRET_KEY and DATABASE_URL in .env
docker compose up --build -d
```

---

## Demonstration Mode & Pilot Accounts

On startup with `DEMO_MODE_ENABLED=true`, the backend seeds **26 clearly labelled `DEMO DATA` screening records** (`DS-2026-0001` .. `DS-2026-0026`), 5 portable devices, 6 cases, simulated DPV voltammograms & optical spectra, SHA-256 hashed evidence records, and CFSL laboratory confirmation workflows.

| Role | Username | Password |
|---|---|---|
| Administrator | `admin` | `Admin@1234` |
| Police Officer | `officer.sharma` | `Officer@1234` |
| Forensic Officer | `forensic.mehta` | `Forensic@1234` |
| Laboratory Officer | `lab.kapoor` | `Lab@1234` |
| Auditor | `auditor.singh` | `Auditor@1234` |

Administrators can reset all `DEMO DATA` entries at any time from **Settings → Reset Demonstration Data** without affecting live records.

---

## Running Tests

```powershell
# Backend API & workflow integration tests
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript & Vite production build
cd frontend
npm run build
```

---

## Security & Integrity Notes

- **Evidence Integrity:** Every completed test creates a canonical snapshot hashed with SHA-256 (`evidence_records`) plus an append-only `evidence_events` trail. Hashing detects modifications; access control (RBAC), append-only audit logs, and automated PostgreSQL backups protect custody and retention.
- **Passwords & Tokens:** Stored strictly as salted `bcrypt` hashes; JWT bearer sessions expire automatically.
- **Rate Limiting:** Sliding-window per-IP rate limiting middleware protects API endpoints.
