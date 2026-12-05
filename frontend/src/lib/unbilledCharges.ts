import { formatDate } from '@/lib/format';
import {
  clinicalService,
  financeService,
  limsService,
  pharmacyService,
} from '@/services/hims';
import { ChargeType } from '@/types/hims';

export interface UnbilledChargeCandidate {
  charge_type: ChargeType;
  description: string;
  source_id: string;
  quantity: number;
  unit_price: number;
}

/**
 * Fetches unbilled consultations, lab orders, and pharmacy dispenses for a patient
 * by excluding source IDs already attached to non-cancelled invoices.
 */
export async function fetchUnbilledPatientCharges(
  patientId: string
): Promise<UnbilledChargeCandidate[]> {
  const [consultationsRes, labOrdersRes, labTestsRes, dispensesRes, existingInvsRes] =
    await Promise.allSettled([
      clinicalService.list({ patientId, limit: 100 }),
      limsService.listOrders({ patientId, limit: 100 }),
      limsService.listTests(),
      pharmacyService.listDispenseOrders({ patientId, limit: 100 }),
      financeService.listInvoices({ patientId, limit: 100 }),
    ]);

  const consultations =
    consultationsRes.status === 'fulfilled' ? consultationsRes.value.data || [] : [];
  const labOrders = labOrdersRes.status === 'fulfilled' ? labOrdersRes.value.data || [] : [];
  const labTests = labTestsRes.status === 'fulfilled' ? labTestsRes.value.data || [] : [];
  const dispenses = dispensesRes.status === 'fulfilled' ? dispensesRes.value.data || [] : [];
  const existingInvs =
    existingInvsRes.status === 'fulfilled' ? existingInvsRes.value.data || [] : [];

  const billed = new Set<string>();
  for (const inv of existingInvs) {
    if (inv.status === 'cancelled') continue;
    for (const li of inv.line_items || []) {
      if (li.source_id) billed.add(li.source_id);
    }
  }

  const testPrices = new Map<string, number>(
    labTests.map((t) => [t.id, Number(t.price || 0)])
  );
  const out: UnbilledChargeCandidate[] = [];

  for (const c of consultations) {
    if (!billed.has(c.id)) {
      out.push({
        charge_type: 'consultation',
        description: `Consultation — ${c.doctor?.full_name || 'OPD'} (${formatDate(
          c.created_at
        )})`,
        source_id: c.id,
        quantity: 1,
        unit_price: 500,
      });
    }
  }

  for (const lo of labOrders) {
    if (!billed.has(lo.id)) {
      const total = (lo.items || []).reduce(
        (s, it) => s + (testPrices.get(it.test_id) ?? 0),
        0
      );
      const names = (lo.items || []).map((i) => i.test_name).filter(Boolean).join(', ');
      out.push({
        charge_type: 'lab',
        description: `Lab: ${names || 'Diagnostic Panel'}`,
        source_id: lo.id,
        quantity: 1,
        unit_price: total,
      });
    }
  }

  for (const d of dispenses) {
    if (!billed.has(d.id)) {
      out.push({
        charge_type: 'pharmacy',
        description: `Pharmacy Dispense (${(d.items || []).length} items)`,
        source_id: d.id,
        quantity: 1,
        unit_price: Number(d.total_amount || 0),
      });
    }
  }

  return out;
}
