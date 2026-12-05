# HIMS Frontend (React + TypeScript + Vite + Tailwind CSS v4)

Role-aware multi-entity web application covering **Multi-Entity Authentication**, **Staff Clinical & Hospital Operations**, **Admin Staff Directory**, and **Patient Self-Service Portal**.

## Quick Start

1. Copy environment config:
   ```bash
   cp .env.example .env.local
   ```
2. Set `VITE_API_URL` in `.env.local` to your deployed EC2/Caddy or local backend URL:
   ```env
   VITE_API_URL=https://<EC2_PUBLIC_IP>.nip.io
   ```
   Optional: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to enable direct PDF upload to the `lab-reports` Storage bucket from LIMS.
3. Install dependencies and start dev server:
   ```bash
   npm install
   npm run dev
   ```
4. Build & typecheck for production:
   ```bash
   npm run lint
   npm run build
   ```

## Deployment

### Vercel / Netlify / Cloudflare Pages
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable**: `VITE_API_URL=https://<EC2_PUBLIC_IP>.nip.io`
- **SPA Routing**: Handled automatically by [`vercel.json`](vercel.json) and [`public/_redirects`](public/_redirects).

### Docker + Nginx
```bash
docker build --build-arg VITE_API_URL=https://<EC2_PUBLIC_IP>.nip.io -t hims-frontend:latest .
docker run -d -p 8080:80 --name hims-frontend hims-frontend:latest
```

## Routes & Modules

- **Multi-Entity Login (`/login`, `/login/:entity`)**: Dedicated sign-in portals backed by `/api/auth/login` and `/api/auth/patient-login` with JWT Bearer session persistence.
- **Overview (`/`)**: Role-scoped operations dashboard and quick launchers (`Cmd/Ctrl + K` command palette, floating dock).
- **Patient Portal (`/my-portal`)**: Patient self-service booking, atomic appointment rescheduling (`PATCH /api/opd/appointments/:id`), prescriptions, lab downloads, and demo Razorpay invoice settlement.
- **Patients (`/patients`, `/patients/:id`)**: Registration with auto-UHID, unified search, edit/soft-delete, and Patient 360° tabs.
- **OPD & Queue (`/opd`)**: Live department queue, waiting room display mode, booking & atomic rescheduling drawer, doctor directory with Admin soft-delete.
- **Clinical EMR (`/clinical`)**: Consultation workbench, vitals, ICD-10 chips, prescriptions, and referrals.
- **LIMS (`/lims`)**: Routine/Urgent/STAT orders, specimen progression, result entry, printable PDF & Storage reports.
- **Pharmacy (`/pharmacy`)**: Non-expired batch stock, low-stock alerts, FIFO dispense fulfillment.
- **Finance (`/finance`)**: Invoices, unbilled charge importer, multi-method payment recording, and receipts.
- **Admin Staff (`/admin/staff`)**: Staff account directory, role assignment, password reset, and deactivation (`admin` role).
