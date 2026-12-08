# HIMS Backend Service (Express + TypeScript + Supabase)

Modular Express + TypeScript REST API for the Hospital Information Management System (HIMS), secured with HS256 JWT authentication and server-side role/patient scoping, backed by Supabase PostgreSQL + Storage.

---

## Architecture

```text
Client (React SPA / Portal)
               │ HTTP REST + Authorization: Bearer <JWT>
               ▼
   Express.js API (:3000) + requireAuth / requireRole
┌────────────────────────────────────────────────────────┐
│  /api/auth      ───► Staff & Patient JWT Login         │
│  /api/admin     ───► Admin Staff Directory Management  │
│  /api/patients  ───► Patient Management                │
│  /api/opd       ───► OPD, Doctors, Appointments, Queue │
│  /api/clinical  ───► Clinical / EMR (Consultations)    │
│  /api/lims      ───► Laboratory Information System     │
│  /api/pharmacy  ───► Pharmacy & Stock & Dispensing     │
│  /api/finance   ───► Billing, Invoicing & Payments     │
└────────────────────────────────────────────────────────┘
               │
               ▼
   Supabase (PostgreSQL 15+ & Storage)
```

---

## Quick Start

### 1. Prerequisites
- Node.js 18+ (Docker image uses Node 22 Alpine)
- Supabase project with [`supabase/00_migration.sql`](../supabase/00_migration.sql) and [`supabase/01_seed.sql`](../supabase/01_seed.sql) executed (or [`supabase/03_auth_and_upgrades.sql`](../supabase/03_auth_and_upgrades.sql) and [`supabase/04_family_phone_and_doctor_lifecycle.sql`](../supabase/04_family_phone_and_doctor_lifecycle.sql) applied in order to an existing live DB).

### 2. Install & Configure
```bash
cd backend
cp .env.example .env
npm install
```
Set your environment variables in `.env`:
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
PORT=3000
NODE_ENV=production
JWT_SECRET=<strong-random-32+-char-secret>
DOMAIN=<ec2-public-ip>.nip.io
```

### 3. Run Locally
```bash
npm run dev     # http://localhost:3000
npm run build   # Compile TypeScript -> dist/
npm start       # Run production build (requires JWT_SECRET in production)
```

---

## Auth & API Overview

### Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | Staff login (`username` or `email` + `password`) -> returns HS256 JWT |
| `POST` | `/api/auth/patient-login` | Public | Patient login (`identifier`: UHID or phone + `verification`: DOB `YYYY-MM-DD`, or phone for UHID on non-shared numbers) |
| `GET` | `/api/auth/me` | Authenticated | Return current decoded JWT profile |

### Admin Staff Management (`/api/admin`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/admin/staff` | `admin` | List staff accounts (excluding `password_hash`) |
| `POST` | `/api/admin/staff` | `admin` | Create staff account (`scrypt` password hash stored in `staff_users`) |
| `PATCH` | `/api/admin/staff/:id` | `admin` | Update staff role, status, department, or password |
| `DELETE` | `/api/admin/staff/:id` | `admin` | Deactivate staff account (`is_active = false`, blocks self-deactivation) |

### Core Clinical & Operations Domains (JWT + RBAC Protected)
- `/api/patients` — Patient CRUD, UHID lookup (`HIMS-YYYY-NNNNN`), soft-delete (`is_active = false`), patient self-access scoping.
- `/api/opd` — Departments, doctors (active filter by default + `DELETE /api/opd/doctors/:id` hybrid delete/archive with staff sync), appointment booking, atomic rescheduling (`PATCH /api/opd/appointments/:id`), status transitions, department queue.
- `/api/clinical` — 1:1 consultations per appointment, prescriptions, referrals.
- `/api/lims` — Test catalog, lab orders, item results, report bucket upload & 5-minute signed download URLs.
- `/api/pharmacy` — Formulary stock, low-stock alerts, FIFO batch management, atomic `dispense_drugs` RPC.
- `/api/finance` — Invoices, line items, payments, `invoice_summary` SQL view, issue/cancel lifecycle.
