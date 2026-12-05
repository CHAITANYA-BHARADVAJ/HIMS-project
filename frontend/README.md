# HIMS Frontend (React + TypeScript + Vite + Tailwind CSS v4)

Role-aware frontend workspace covering all 6 HIMS backend domains (`patient`, `opd`, `clinical`, `lims`, `pharmacy`, `finance`).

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
4. Build for production:
   ```bash
   npm run build
   ```

## Modules & Features

- **Overview (`/`)**: Role-scoped operational snapshot and cross-module quick actions.
- **Patients (`/patients`, `/patients/:id`)**: Registration with auto-UHID (`HIMS-YYYY-NNNNN`), unified Name/UHID/Phone search, edit/soft-delete, and Patient 360° history tabs.
- **OPD & Queue (`/opd`)**: Live department queue with UTC date selection, 15s auto-refresh, Waiting Room Display mode, token booking, doctor availability toggles, and department setup.
- **Clinical EMR (`/clinical`)**: 1:1 consultation workbench per appointment, vitals template, ICD-10 tag chips, formulary-assisted prescriptions, referrals, and shortcuts to LIMS / Finance.
- **LIMS (`/lims`)**: Routine/Urgent/STAT lab order queue, specimen lifecycle progression, result entry with automatic reference-range abnormal hints, Supabase Storage upload/signed PDF download, printable lab reports, and test catalog.
- **Pharmacy (`/pharmacy`)**: Formulary stock with non-expired inventory totals, low-stock alerts, FIFO batch expiry breakdown, pending clinical Rx fulfillment, and atomic `dispense_drugs` checkout.
- **Finance (`/finance`)**: Draft/Issued/Partially Paid/Paid/Cancelled invoice lifecycle, cross-module unbilled service importer, multi-method payment recording, SQL `invoice_summary` ledger, and printable receipts.
