# HIMS — Hospital Information Management System

Full-stack Hospital Information Management System covering **Multi-Entity Auth & RBAC**, **Patient Management**, **OPD & Queue**, **Clinical / EMR**, **LIMS (Laboratory)**, **Pharmacy**, **Finance & Billing**, **Admin Staff Directory**, and a **Patient Self-Service Portal** (appointment booking, atomic rescheduling, and Razorpay demo checkout), built with **Express + TypeScript**, **React + Vite + Tailwind CSS v4**, and **Supabase (PostgreSQL + Storage)**.

---

## Repository Structure

```text
HIMS-project/
├── backend/                     # Express + TypeScript REST API, Dockerfile & EC2 Caddy deployment
│   ├── src/
│   │   ├── config/              # Supabase client configuration
│   │   ├── middleware/          # Auth & RBAC (requireAuth, requireRole), Zod validation & error handler
│   │   ├── modules/             # auth, admin, patient, opd, clinical, lims, pharmacy, finance
│   │   └── utils/               # scrypt password hashing, HS256 JWT helpers, calendar/PostgREST helpers
│   ├── docs/                    # API integration & catalog PDFs
│   ├── supabase/                # Mirrored SQL scripts for standalone backend deployments
│   ├── deploy-ec2.sh            # One-command EC2 Docker + Caddy HTTPS deployment
│   └── docker-compose.yml
├── frontend/                    # React 19 + TypeScript + Vite + Tailwind CSS v4 SPA
│   ├── public/_redirects        # Netlify / Cloudflare Pages SPA rewrite rule
│   ├── vercel.json              # Vercel SPA fallback rewrite rule
│   ├── Dockerfile & nginx.conf  # Containerized production nginx build
│   └── src/
│       ├── components/          # Shell, FloatingDock, CommandPalette, DynamicIsland, Razorpay demo modal
│       ├── context/             # JWT session & role access control, theme & toast stack
│       ├── lib/                 # API client (Bearer token injection), formatting, search helpers
│       ├── modules/             # Auth portals, Overview, Patients, OPD, Clinical, LIMS, Pharmacy, Finance, Admin Staff, My Portal
│       └── services/            # Typed REST API service layer
├── supabase/                    # Canonical PostgreSQL schema, seed data & incremental upgrades
│   ├── 00_migration.sql         # Full schema, triggers, dispense_drugs() RPC, views, staff_users & RLS
│   ├── 01_seed.sql              # Seeded departments, doctors, staff accounts, drugs, tests & sample data
│   ├── 02_fixes.sql             # Earlier idempotent live DB patch
│   ├── 03_auth_and_upgrades.sql # Idempotent auth/RBAC upgrade (staff_users, doctors.is_active, token trigger)
│   └── 04_family_phone_and_doctor_lifecycle.sql # Drop unique patients.phone, add active identity index, sync archived doctor staff_users
├── deploy-ec2.sh                # Root wrapper delegating to backend/deploy-ec2.sh
└── README.md
```

---

## Quick Start (Local Development)

### 1. Database (Supabase)
- **Fresh Supabase project**: Run in **Supabase Dashboard → SQL Editor**:
  1. [`supabase/00_migration.sql`](supabase/00_migration.sql)
  2. [`supabase/01_seed.sql`](supabase/01_seed.sql)
- **Existing live Supabase database**: Run the idempotent upgrade scripts in order:
  1. [`supabase/02_fixes.sql`](supabase/02_fixes.sql) (if not already applied)
  2. [`supabase/03_auth_and_upgrades.sql`](supabase/03_auth_and_upgrades.sql)
  3. [`supabase/04_family_phone_and_doctor_lifecycle.sql`](supabase/04_family_phone_and_doctor_lifecycle.sql)

### 2. Backend API (`:3000`)
```bash
cd backend
cp .env.example .env      # Fill SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET
npm install
npm run dev
```

### 3. Frontend Web App (`:5173`)
```bash
cd frontend
cp .env.example .env.local  # Set VITE_API_URL (e.g. http://localhost:3000 or https://<EC2_IP>.nip.io)
npm install
npm run dev
```

---

## Production Deployment

### Backend on AWS EC2 (Docker + Caddy Automatic HTTPS)
From either the repository root or `backend/`:
```bash
chmod +x deploy-ec2.sh backend/deploy-ec2.sh
./deploy-ec2.sh
```
- On first run, `deploy-ec2.sh` copies `backend/.env.example` to `backend/.env`, sets `DOMAIN=<EC2_IP>.nip.io`, and generates a random 64-char `JWT_SECRET`; fill in your Supabase credentials in `backend/.env` and re-run `./deploy-ec2.sh`.
- When upgrading an existing EC2 `backend/.env` that predates `JWT_SECRET`, `deploy-ec2.sh` automatically generates and appends a strong `JWT_SECRET` before building and starting the containers.

### Frontend Hosting (Vercel / Netlify / Docker Nginx)
- **Vercel / Netlify / Cloudflare Pages**: Connect `CHAITANYA-BHARADVAJ/HIMS-project` with root directory `frontend`, build command `npm run build`, output directory `dist`, and environment variable `VITE_API_URL=https://<EC2_IP>.nip.io`. [`frontend/vercel.json`](frontend/vercel.json) and [`frontend/public/_redirects`](frontend/public/_redirects) handle SPA routing automatically.
- **Docker**:
  ```bash
  cd frontend
  docker build --build-arg VITE_API_URL=https://<EC2_IP>.nip.io -t hims-frontend:latest .
  docker run -d -p 8080:80 --name hims-frontend hims-frontend:latest
  ```

---

## Seeded Demo Logins

| Role | Identifier / Email | Password / Verification |
| :--- | :--- | :--- |
| `admin` | `EMP-ADM-001` / `admin@hims.hospital` | `HIMS-ADM-2026` |
| `doctor` | `DOC-OPD-101` / `priya.sharma@hims.hospital` | `CLINIC-MD-2026` |
| `nurse` | `NRS-OPD-204` / `nurse@hims.hospital` | `TRIAGE-RN-2026` |
| `receptionist` | `REC-FDK-102` / `reception@hims.hospital` | `DESK-OPD-2026` |
| `lab_tech` | `LAB-DIAG-301` / `lab@hims.hospital` | `PATH-LIMS-2026` |
| `pharmacist` | `PHM-RX-401` / `pharmacy@hims.hospital` | `FEFO-RX-2026` |
| `billing` | `FIN-REV-501` / `billing@hims.hospital` | `LEDGER-FIN-2026` |
| `patient` | `HIMS-2026-00001` (or `+919876543210`) | DOB `1990-05-15` (or `+919876543210`) |

---

## Git Branching Workflow

This repository follows **Gitflow**:
- `main` — Production-ready release branch
- `develop` — Integration branch aggregating verified features and fixes
- `chore/*`, `feat/*`, `fix/*` — Scoped branches merged via `--no-ff`
