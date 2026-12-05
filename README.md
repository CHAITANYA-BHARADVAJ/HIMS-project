# HIMS — Hospital Information Management System

Full-stack Hospital Information Management System covering **Patient Management**, **OPD & Queue**, **Clinical / EMR**, **LIMS (Laboratory)**, **Pharmacy**, and **Finance & Billing**, built with **Express + TypeScript**, **React + Vite + Tailwind CSS v4**, and **Supabase (PostgreSQL + Storage)**.

---

## Repository Structure

```text
HIMS-project/
├── backend/              # Express + TypeScript REST API, Dockerfile & EC2 Caddy deployment
│   ├── src/
│   │   ├── config/       # Supabase client configuration
│   │   ├── middleware/   # Validation (Zod), async wrapper & centralized error handler
│   │   ├── modules/      # patient, opd, clinical, lims, pharmacy, finance
│   │   └── utils/        # Shared UUID, calendar date, and PostgREST helpers
│   ├── docs/             # API integration & catalog PDFs
│   ├── supabase/         # SQL scripts mirrored for standalone backend deployments
│   ├── deploy-ec2.sh     # One-command EC2 Docker + Caddy HTTPS deployment
│   └── docker-compose.yml
├── frontend/             # React 19 + TypeScript + Vite + Tailwind CSS v4 workspace
│   └── src/
│       ├── components/   # Layout shell, command palette, reusable UI & drawers
│       ├── context/      # Role-based access preview, theme & toast notifications
│       ├── lib/          # API client, formatting, unbilled charges & search helpers
│       ├── modules/      # Overview, Patients, OPD, Clinical, LIMS, Pharmacy, Finance
│       └── services/     # Typed REST API service layer
├── supabase/             # Canonical PostgreSQL schema, seed data & incremental patches
│   ├── 00_migration.sql  # Full schema, triggers, dispense_drugs() RPC, views & RLS
│   ├── 01_seed.sql       # Initial reference departments, doctors, drugs, tests & sample data
│   └── 02_fixes.sql      # Idempotent patch script for existing live Supabase instances
├── deploy-ec2.sh         # Root wrapper delegating to backend/deploy-ec2.sh
└── README.md
```

---

## Quick Start (Local Development)

### 1. Database (Supabase)
For a fresh Supabase project, run in **Supabase Dashboard → SQL Editor**:
1. [`supabase/00_migration.sql`](supabase/00_migration.sql)
2. [`supabase/01_seed.sql`](supabase/01_seed.sql)

For an already-provisioned live database, run the idempotent patch [`supabase/02_fixes.sql`](supabase/02_fixes.sql).

### 2. Backend API (`:3000`)
```bash
cd backend
cp .env.example .env      # Fill SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev
```

### 3. Frontend Web App (`:5173`)
```bash
cd frontend
cp .env.example .env.local  # Set VITE_API_URL (e.g. http://localhost:3000 or EC2 HTTPS URL)
npm install
npm run dev
```

---

## EC2 Production Deployment (Backend + Caddy HTTPS)

From either the repository root or `backend/`:

```bash
# Option A: from repository root
chmod +x deploy-ec2.sh backend/deploy-ec2.sh
./deploy-ec2.sh

# Option B: directly inside backend/
cd backend
chmod +x deploy-ec2.sh
./deploy-ec2.sh
```

> On first run, if `backend/.env` is missing, the script creates it from `backend/.env.example` with your EC2 `nip.io` domain. Fill your Supabase credentials in `backend/.env` and re-run `./deploy-ec2.sh`.

---

## Git Branching Workflow

This repository follows a clean **Gitflow** convention:
- `main` — Production-ready release branch
- `develop` — Integration branch aggregating verified features and fixes
- `chore/*`, `feat/*`, `fix/*` — Scoped topic branches merged via `--no-ff`
