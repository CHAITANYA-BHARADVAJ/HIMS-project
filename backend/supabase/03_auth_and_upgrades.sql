-- ============================================================
-- HIMS — Auth, Staff Directory, Doctor Soft Delete & Reschedule
-- Safe, idempotent migration patch (run in Supabase SQL Editor)
-- ============================================================

-- 1. Staff Role Enum & staff_users table
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'staff_role_enum') THEN
    CREATE TYPE staff_role_enum AS ENUM (
      'admin',
      'doctor',
      'nurse',
      'receptionist',
      'lab_tech',
      'pharmacist',
      'billing'
    );
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS staff_users (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  username       TEXT UNIQUE NOT NULL,
  email          TEXT UNIQUE,
  full_name      TEXT NOT NULL,
  role           staff_role_enum NOT NULL,
  password_hash  TEXT NOT NULL,
  doctor_id      UUID REFERENCES doctors(id),
  department_id  UUID REFERENCES departments(id),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_users_role   ON staff_users (role);
CREATE INDEX IF NOT EXISTS idx_staff_users_active ON staff_users (is_active);

DROP TRIGGER IF EXISTS trg_staff_users_updated ON staff_users;
CREATE TRIGGER trg_staff_users_updated
  BEFORE UPDATE ON staff_users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE staff_users ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE tablename = 'staff_users' AND policyname = 'allow_authenticated_staff_users'
  ) THEN
    CREATE POLICY allow_authenticated_staff_users ON staff_users
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END;
$$;

-- 2. Add soft-delete support (is_active) to doctors
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_doctors_active ON doctors (is_active);

-- 3. Enable atomic token re-assignment when rescheduling appointments to a new UTC date or department
DROP TRIGGER IF EXISTS trg_appointments_token ON appointments;
CREATE TRIGGER trg_appointments_token
  BEFORE INSERT OR UPDATE OF department_id, scheduled_at, token_number ON appointments
  FOR EACH ROW EXECUTE FUNCTION assign_token_number();

-- 4. Seed staff accounts across all 7 hospital roles
-- Test passwords:
--   EMP-ADM-001 (admin@hims.hospital)      -> HIMS-ADM-2026
--   DOC-OPD-101 / 102 / 103                -> CLINIC-MD-2026
--   NRS-OPD-204 (nurse@hims.hospital)      -> TRIAGE-RN-2026
--   REC-FDK-102 (reception@hims.hospital)  -> DESK-OPD-2026
--   LAB-DIAG-301 (lab@hims.hospital)       -> PATH-LIMS-2026
--   PHM-RX-401 (pharmacy@hims.hospital)    -> FEFO-RX-2026
--   FIN-REV-501 (billing@hims.hospital)    -> LEDGER-FIN-2026
INSERT INTO staff_users (id, username, email, full_name, role, password_hash, doctor_id, department_id) VALUES
  ('b0000000-0000-0000-0000-000000000001',
   'EMP-ADM-001', 'admin@hims.hospital', 'Arvind Mehta (Hospital Admin)', 'admin',
   'scrypt:a7147bc88a62e624c130ddecec1b4230:2aa292dd7040b4860ce621c9a3cf1eec7531ee8433b8650c6c3f9a36799f84f03527b6572e8a8a30a74866f9f3a857f401dabec5817b384a3f7137278a9c5894',
   NULL, NULL),

  ('b0000000-0000-0000-0000-000000000002',
   'DOC-OPD-101', 'priya.sharma@hims.hospital', 'Dr. Priya Sharma', 'doctor',
   'scrypt:a8999b9c55892ddb4b0f161e4f5ff9ae:bc7dffbf2f78134d8c204b8b833b8bac9cf7e20a8dda5c929df11192aa4e311eb00d6b80315a4952a05d4aa03a57baac657d0d82c9ac5fd59b907a63f7d51c2e',
   'a0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001'),

  ('b0000000-0000-0000-0000-000000000003',
   'DOC-OPD-102', 'rajesh.patel@hims.hospital', 'Dr. Rajesh Patel', 'doctor',
   'scrypt:a66a4dfd3a5ab0559801da8f6560652a:0b21db8902515a2135abf4cf8edcd7f0c18d3fa946f45a50f0f305b3bdd081879aae21eaa9ae48277d624e2f9f8b06209bd79bdf2c9da00b3414146b76e56eff',
   'a0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002'),

  ('b0000000-0000-0000-0000-000000000004',
   'DOC-OPD-103', 'ananya.iyer@hims.hospital', 'Dr. Ananya Iyer', 'doctor',
   'scrypt:cdd74256433525cf5d8da19280b70ea6:a73bfdb3d06b3c493e6f6493a527e4a32a408c5a811bccc4483bab8ee8a125d3e726074a06d8c895bb28e2b27b54e0c1e7147c0e79b34096566ba692c98fc5d5',
   'a0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003'),

  ('b0000000-0000-0000-0000-000000000005',
   'NRS-OPD-204', 'nurse@hims.hospital', 'Meera Nair (OPD Nurse)', 'nurse',
   'scrypt:9e3b471636012d622f3c06d00a504228:e895c1fb982f82b4761dd6b3fcc446a9312c1eddc56d19f1df7fe8f46a28d961d99be56a327e89f6afb67681ffe72b83917c2c7fedd2332de9651d023cc673e2',
   NULL, 'd0000000-0000-0000-0000-000000000003'),

  ('b0000000-0000-0000-0000-000000000006',
   'REC-FDK-102', 'reception@hims.hospital', 'Kiran Deshmukh (Front Desk)', 'receptionist',
   'scrypt:92808c05edc900de8362ab89d73982c1:ee7705731cad34e89951b72bfdfbd7c5a7a1fe6f1940e3efd0db01ec1eb4dc401b14120966326dd85f3e8df7f19e396b496f9a306d7ded7704078af23c94a77c',
   NULL, NULL),

  ('b0000000-0000-0000-0000-000000000007',
   'LAB-DIAG-301', 'lab@hims.hospital', 'Rohan Kulkarni (LIMS Tech)', 'lab_tech',
   'scrypt:04bd16155ec143b574661d0355ccb681:14351d2ec0db315fefa1df8524f9eb2e2d71ef3138198fc582aa73f4e2b251b88994b7ef902927a00c036329526d5ebe7e06a5646bfd6dad1db3f831aadb9dc1',
   NULL, NULL),

  ('b0000000-0000-0000-0000-000000000008',
   'PHM-RX-401', 'pharmacy@hims.hospital', 'Siddharth Joshi (Pharmacist)', 'pharmacist',
   'scrypt:317955c919dd173668edab42bafd05c2:d00572f278f8dae9cdffa674c8341180e07b1d9f83cede067fda3d1c5eb6b0a06f45a298783892d3af8c17c17bcb2a4d16e79b565d9a0948435fe843b718dbfe',
   NULL, NULL),

  ('b0000000-0000-0000-0000-000000000009',
   'FIN-REV-501', 'billing@hims.hospital', 'Neha Kapoor (Billing Desk)', 'billing',
   'scrypt:1bd2b2a29c7c849045f570d3e72c93b5:b221db9ed00de6bf0074bbd3c318fc690a02bc87a0a79f350a251e1fcff0bd160cab84f0b9a1a14a8dc1563f98b73f2afd956e57135a5911c1cbbd12143fa64c',
   NULL, NULL)
ON CONFLICT (id) DO NOTHING;
