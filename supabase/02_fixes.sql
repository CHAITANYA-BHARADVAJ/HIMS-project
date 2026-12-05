-- ============================================================
-- HIMS — Incremental Database Fixes for Existing Live Supabase
-- Safe, idempotent migration patch (run in Supabase SQL Editor)
-- ============================================================

-- 1. Concurrency-safe UTC token number assignment
CREATE OR REPLACE FUNCTION assign_token_number()
RETURNS TRIGGER AS $$
DECLARE
  v_utc_date DATE;
BEGIN
  IF NEW.token_number IS NULL THEN
    v_utc_date := (NEW.scheduled_at AT TIME ZONE 'UTC')::DATE;
    PERFORM pg_advisory_xact_lock(hashtext(NEW.department_id::TEXT || ':' || v_utc_date::TEXT));

    SELECT COALESCE(MAX(token_number), 0) + 1
      INTO NEW.token_number
      FROM appointments
     WHERE department_id = NEW.department_id
       AND (scheduled_at AT TIME ZONE 'UTC')::DATE = v_utc_date;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Harden dispense_drugs() RPC (active drug check, non-empty validation, prescription sync)
CREATE OR REPLACE FUNCTION dispense_drugs(
  p_patient_id       UUID,
  p_prescription_id  UUID,
  p_dispensed_by     UUID,
  p_items            JSONB
)
RETURNS UUID AS $$
DECLARE
  v_order_id      UUID;
  v_item          JSONB;
  v_batch         RECORD;
  v_total         NUMERIC := 0;
  v_unit_price    NUMERIC;
  v_drug_name     TEXT;
  v_resolved_name TEXT;
  v_remaining     INT;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one item is required to dispense';
  END IF;

  INSERT INTO dispense_orders (patient_id, prescription_id, dispensed_by, total_amount)
  VALUES (p_patient_id, p_prescription_id, p_dispensed_by, 0)
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_remaining := COALESCE((v_item->>'quantity')::INT, 0);
    IF v_remaining <= 0 THEN
      RAISE EXCEPTION 'Dispense quantity must be greater than 0';
    END IF;

    SELECT price_per_unit, name INTO v_unit_price, v_drug_name
      FROM drugs
     WHERE id = (v_item->>'drug_id')::UUID
       AND is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Drug % not found or inactive', COALESCE(NULLIF(v_item->>'drug_name', ''), v_item->>'drug_id');
    END IF;

    v_resolved_name := COALESCE(NULLIF(v_item->>'drug_name', ''), v_drug_name);

    FOR v_batch IN
      SELECT id, quantity FROM drug_stock
       WHERE drug_id = (v_item->>'drug_id')::UUID
         AND expiry_date > CURRENT_DATE
         AND quantity > 0
       ORDER BY expiry_date ASC
       FOR UPDATE
    LOOP
      IF v_remaining <= 0 THEN EXIT; END IF;

      IF v_batch.quantity >= v_remaining THEN
        UPDATE drug_stock SET quantity = quantity - v_remaining WHERE id = v_batch.id;

        INSERT INTO dispense_order_items
          (dispense_order_id, drug_id, drug_name, batch_id, quantity, unit_price)
        VALUES
          (v_order_id, (v_item->>'drug_id')::UUID, v_resolved_name,
           v_batch.id, v_remaining, v_unit_price);

        v_total := v_total + (v_remaining * v_unit_price);
        v_remaining := 0;
      ELSE
        UPDATE drug_stock SET quantity = 0 WHERE id = v_batch.id;

        INSERT INTO dispense_order_items
          (dispense_order_id, drug_id, drug_name, batch_id, quantity, unit_price)
        VALUES
          (v_order_id, (v_item->>'drug_id')::UUID, v_resolved_name,
           v_batch.id, v_batch.quantity, v_unit_price);

        v_total := v_total + (v_batch.quantity * v_unit_price);
        v_remaining := v_remaining - v_batch.quantity;
      END IF;
    END LOOP;

    IF v_remaining > 0 THEN
      RAISE EXCEPTION 'Insufficient stock for drug %', v_resolved_name;
    END IF;
  END LOOP;

  UPDATE dispense_orders SET total_amount = v_total WHERE id = v_order_id;

  IF p_prescription_id IS NOT NULL THEN
    UPDATE prescription_items SET dispensed = TRUE WHERE id = p_prescription_id;
  END IF;

  RETURN v_order_id;
END;
$$ LANGUAGE plpgsql;

-- 3. Update invoice_summary view so cancelled invoices have balance_due = 0
CREATE OR REPLACE VIEW invoice_summary AS
SELECT
  i.id,
  i.patient_id,
  i.visit_date,
  i.status,
  COALESCE(li.subtotal, 0)                                   AS subtotal,
  i.discount_amount,
  i.tax_amount,
  COALESCE(li.subtotal, 0) - i.discount_amount + i.tax_amount AS total,
  COALESCE(py.amount_paid, 0)                                 AS amount_paid,
  CASE
    WHEN i.status = 'cancelled' THEN 0
    ELSE COALESCE(li.subtotal, 0) - i.discount_amount + i.tax_amount
      - COALESCE(py.amount_paid, 0)
  END                                                         AS balance_due
FROM invoices i
LEFT JOIN (
  SELECT invoice_id, SUM(line_total) AS subtotal
    FROM invoice_line_items GROUP BY invoice_id
) li ON li.invoice_id = i.id
LEFT JOIN (
  SELECT invoice_id, SUM(amount) AS amount_paid
    FROM invoice_payments GROUP BY invoice_id
) py ON py.invoice_id = i.id;

-- 4. Add missing non-negative check constraints safely
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_lab_tests_price_nonneg') THEN
    ALTER TABLE lab_tests_catalog ADD CONSTRAINT chk_lab_tests_price_nonneg CHECK (price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_drugs_reorder_nonneg') THEN
    ALTER TABLE drugs ADD CONSTRAINT chk_drugs_reorder_nonneg CHECK (reorder_level >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_invoices_discount_nonneg') THEN
    ALTER TABLE invoices ADD CONSTRAINT chk_invoices_discount_nonneg CHECK (discount_amount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_invoices_tax_nonneg') THEN
    ALTER TABLE invoices ADD CONSTRAINT chk_invoices_tax_nonneg CHECK (tax_amount >= 0);
  END IF;
END;
$$;

-- 5. Fix seeded invoice status if still 'issued' despite partial payment
UPDATE invoices i
   SET status = 'partially_paid'
  FROM invoice_summary s
 WHERE i.id = s.id
   AND i.id = 'ff000000-0000-0000-0000-000000000001'
   AND i.status = 'issued'
   AND s.amount_paid > 0
   AND s.balance_due > 0;

-- 6. Populate missing default_unit/reference_range on seeded CBC catalog item if still NULL
UPDATE lab_tests_catalog
   SET default_unit = COALESCE(default_unit, 'cells/μL'),
       reference_range = COALESCE(reference_range, '4500-11000')
 WHERE id = 'aa000000-0000-0000-0000-000000000001';

-- 7. Ensure lab-reports storage bucket exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('lab-reports', 'lab-reports', false)
ON CONFLICT (id) DO NOTHING;

-- Optional future migration (only run once UI is switched away from doctor-only report_uploaded_by):
-- ALTER TABLE lab_orders DROP CONSTRAINT IF EXISTS lab_orders_report_uploaded_by_fkey;
