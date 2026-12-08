-- ============================================================
-- HIMS — Family-Shared Patient Phones & Doctor Lifecycle Sync
-- Safe, idempotent migration patch (run in Supabase SQL Editor)
-- ============================================================

-- 1. Allow multiple family members to share the same phone number
DO $$
DECLARE
  v_con RECORD;
  v_idx RECORD;
BEGIN
  -- Drop any single-column UNIQUE constraint on public.patients(phone) (e.g. patients_phone_key)
  FOR v_con IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'patients'
       AND c.contype = 'u'
       AND array_length(c.conkey, 1) = 1
       AND EXISTS (
         SELECT 1
           FROM pg_attribute a
          WHERE a.attrelid = t.oid
            AND a.attname = 'phone'
            AND a.attnum = c.conkey[1]
       )
  LOOP
    EXECUTE format('ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  -- Drop any standalone single-column UNIQUE index on public.patients(phone)
  FOR v_idx IN
    SELECT i.relname AS index_name
      FROM pg_index ix
      JOIN pg_class t ON t.oid = ix.indrelid
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'patients'
       AND ix.indisunique = TRUE
       AND ix.indnatts = 1
       AND NOT EXISTS (
         SELECT 1 FROM pg_constraint c WHERE c.conindid = i.oid
       )
       AND EXISTS (
         SELECT 1
           FROM pg_attribute a
          WHERE a.attrelid = t.oid
            AND a.attname = 'phone'
            AND a.attnum = ix.indkey[0]
       )
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', v_idx.index_name);
  END LOOP;
END;
$$;

-- Non-unique phone index for fast reception / portal lookups
CREATE INDEX IF NOT EXISTS idx_patients_phone ON public.patients (phone);

-- Guard against accidental duplicate registration of the exact same active person
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_active_identity
  ON public.patients (phone, LOWER(TRIM(first_name)), LOWER(TRIM(last_name)), date_of_birth)
  WHERE is_active = TRUE;

-- 2. Sync staff_users.is_active for any already-archived doctors
UPDATE public.staff_users su
   SET is_active = FALSE
  FROM public.doctors d
 WHERE su.doctor_id = d.id
   AND d.is_active = FALSE
   AND su.is_active = TRUE;
