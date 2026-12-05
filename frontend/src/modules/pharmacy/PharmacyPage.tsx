import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle,
  MagnifyingGlass,
  Package,
  Pill,
  Plus,
  Receipt,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import { clinicalService, pharmacyService } from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { DispenseOrder, Drug, DrugUnit, Patient, PrescriptionItem } from '@/types/hims';
import {
  daysUntilDate,
  formatDate,
  formatDateTime,
  formatINR,
  fullPatientName,
  isUuid,
  todayUTCYYYYMMDD,
} from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { Pagination } from '@/components/ui/Pagination';
import { PatientSelect } from '@/components/ui/PatientSelect';
import { ModuleHeader } from '@/components/layout/ModuleHeader';

type PharmacyTab = 'formulary' | 'dispense' | 'history';

const DRUG_UNITS: DrugUnit[] = [
  'tablet',
  'capsule',
  'vial',
  'ml',
  'mg',
  'sachet',
  'tube',
  'strip',
];

interface DispenseCartLine {
  drug_id: string;
  drug_name: string;
  quantity: number;
}

export function PharmacyPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { permissions, staffUserId } = useRole();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<PharmacyTab>('formulary');

  // Formulary filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add/Edit Drug & Add Stock drawers
  const [drugDrawerOpen, setDrugDrawerOpen] = useState(false);
  const [drugForm, setDrugForm] = useState({
    name: '',
    generic_name: '',
    category: '',
    unit: 'tablet' as DrugUnit,
    price_per_unit: '',
    reorder_level: '10',
  });
  const [selectedDrugId, setSelectedDrugId] = useState<string | null>(null);
  const [editDrugForm, setEditDrugForm] = useState({
    name: '',
    generic_name: '',
    category: '',
    unit: 'tablet' as DrugUnit,
    price_per_unit: '',
    reorder_level: '',
  });
  const [stockForm, setStockForm] = useState({
    drug_id: '',
    batch_number: '',
    expiry_date: '',
    quantity: '',
  });
  const [stockDrawerOpen, setStockDrawerOpen] = useState(false);

  // Dispense Desk state
  const [dispensePatientId, setDispensePatientId] = useState('');
  const [dispensePatient, setDispensePatient] = useState<Patient | null>(null);
  const [linkedPrescriptionIds, setLinkedPrescriptionIds] = useState<string[]>([]);
  const [dispensedBy, setDispensedBy] = useState(staffUserId);
  const [cart, setCart] = useState<DispenseCartLine[]>([]);
  const [lastDispenseOrder, setLastDispenseOrder] = useState<DispenseOrder | null>(null);

  // History state
  const [histPatientId, setHistPatientId] = useState('');
  const [histPatient, setHistPatient] = useState<Patient | null>(null);
  const [histPage, setHistPage] = useState(1);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<DispenseOrder | null>(null);

  useEffect(() => {
    setDispensedBy(staffUserId);
  }, [staffUserId]);

  useEffect(() => {
    const pid = searchParams.get('dispensePatientId');
    if (pid) {
      setTab('dispense');
      setDispensePatientId(pid);
      setDispensePatient(null);
      searchParams.delete('dispensePatientId');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const drugsQuery = useQuery({
    queryKey: ['pharmacy-drugs', { debouncedSearch, categoryFilter }],
    queryFn: async () =>
      (
        await pharmacyService.listDrugs({
          search: debouncedSearch || undefined,
          category: categoryFilter || undefined,
        })
      ).data || [],
  });

  const allDrugsQuery = useQuery({
    queryKey: ['pharmacy-drugs-all'],
    queryFn: async () => (await pharmacyService.listDrugs()).data || [],
  });

  const lowStockQuery = useQuery({
    queryKey: ['pharmacy-low-stock'],
    queryFn: async () => (await pharmacyService.getLowStockAlerts()).data || [],
  });

  const drugDetailQuery = useQuery({
    queryKey: ['pharmacy-drug-detail', selectedDrugId],
    queryFn: async () => (await pharmacyService.getDrugById(selectedDrugId!)).data,
    enabled: Boolean(selectedDrugId),
  });

  const pendingRxConsultationsQuery = useQuery({
    queryKey: ['pharmacy-pending-rx'],
    queryFn: async () => (await clinicalService.list({ limit: 30 })).data || [],
    enabled: tab === 'dispense',
  });

  const historyQuery = useQuery({
    queryKey: ['pharmacy-dispense-orders', { histPatientId, histPage }],
    queryFn: () =>
      pharmacyService.listDispenseOrders({
        patientId: histPatientId || undefined,
        page: histPage,
        limit: 20,
      }),
    enabled: tab === 'history',
  });

  useEffect(() => {
    const d = drugDetailQuery.data;
    if (!d) return;
    setEditDrugForm({
      name: d.name,
      generic_name: d.generic_name || '',
      category: d.category || '',
      unit: (d.unit || 'tablet') as DrugUnit,
      price_per_unit: String(d.price_per_unit),
      reorder_level: String(d.reorder_level),
    });
  }, [drugDetailQuery.data]);

  const createDrugMutation = useMutation({
    mutationFn: async () => {
      if (!drugForm.name.trim()) throw new Error('Drug name is required');
      const price = Number(drugForm.price_per_unit);
      const reorder = Number(drugForm.reorder_level);
      if (Number.isNaN(price) || price < 0) throw new Error('Price must be 0 or greater');
      if (Number.isNaN(reorder) || reorder < 0) throw new Error('Reorder level must be >= 0');

      return (
        await pharmacyService.createDrug({
          name: drugForm.name.trim(),
          generic_name: drugForm.generic_name.trim() || undefined,
          category: drugForm.category.trim() || undefined,
          unit: drugForm.unit,
          price_per_unit: price,
          reorder_level: Math.floor(reorder),
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs-all'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['overview-low-stock'] });
      pushToast({ type: 'success', title: `Added ${created.name} to formulary` });
      setDrugDrawerOpen(false);
      setDrugForm({
        name: '',
        generic_name: '',
        category: '',
        unit: 'tablet',
        price_per_unit: '',
        reorder_level: '10',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to add drug',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const updateDrugMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDrugId) throw new Error('No drug selected');
      const trimmedName = editDrugForm.name.trim();
      if (!trimmedName) throw new Error('Brand name is required');
      const price = Number(editDrugForm.price_per_unit);
      const reorder = Number(editDrugForm.reorder_level);
      if (Number.isNaN(price) || price < 0) throw new Error('Price must be 0 or greater');
      if (Number.isNaN(reorder) || reorder < 0 || !Number.isInteger(reorder)) {
        throw new Error('Reorder level must be a non-negative integer');
      }
      return (
        await pharmacyService.updateDrug(selectedDrugId, {
          name: trimmedName,
          generic_name: editDrugForm.generic_name.trim() || null,
          category: editDrugForm.category.trim() || null,
          unit: editDrugForm.unit,
          price_per_unit: price,
          reorder_level: reorder,
        })
      ).data;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs-all'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['overview-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drug-detail', updated.id] });
      pushToast({ type: 'success', title: `Updated ${updated.name}` });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to update drug',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const addStockMutation = useMutation({
    mutationFn: async () => {
      if (!stockForm.drug_id) throw new Error('Select a drug');
      if (!stockForm.batch_number.trim()) throw new Error('Batch number is required');
      if (!stockForm.expiry_date) throw new Error('Expiry date is required');
      if (stockForm.expiry_date <= todayUTCYYYYMMDD()) {
        throw new Error('Expiry date must be after today (non-expired)');
      }
      const qty = Number(stockForm.quantity);
      if (!Number.isInteger(qty) || qty <= 0) throw new Error('Quantity must be a positive integer');

      return (
        await pharmacyService.addStock({
          drug_id: stockForm.drug_id,
          batch_number: stockForm.batch_number.trim(),
          expiry_date: stockForm.expiry_date,
          quantity: qty,
        })
      ).data;
    },
    onSuccess: (batch) => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs-all'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['overview-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drug-detail', batch.drug_id] });
      pushToast({
        type: 'success',
        title: `Received batch ${batch.batch_number}`,
        description: `+${batch.quantity} units added to stock.`,
      });
      setStockDrawerOpen(false);
      setStockForm({ drug_id: '', batch_number: '', expiry_date: '', quantity: '' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to add stock batch',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const dispenseMutation = useMutation({
    mutationFn: async () => {
      if (!dispensePatientId) throw new Error('Select a patient');
      if (!isUuid(dispensedBy)) throw new Error('Dispensed By must be a valid staff UUID');
      if (cart.length === 0) throw new Error('Add at least one drug to dispense');

      const qtyTotals = new Map<string, number>();
      for (const line of cart) {
        if (!line.drug_id) throw new Error('Select a formulary drug for every line');
        if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
          throw new Error(`Invalid quantity for ${line.drug_name}`);
        }
        qtyTotals.set(line.drug_id, (qtyTotals.get(line.drug_id) ?? 0) + line.quantity);
      }

      for (const [drugId, totalQty] of qtyTotals.entries()) {
        const drug = allDrugs.find((d) => d.id === drugId);
        if (drug && totalQty > (drug.current_stock ?? 0)) {
          throw new Error(
            `Insufficient stock for ${drug.name}: requested ${totalQty}, available ${drug.current_stock ?? 0}.`
          );
        }
      }

      const order = (
        await pharmacyService.dispense({
          patient_id: dispensePatientId,
          prescription_id: linkedPrescriptionIds[0] || null,
          dispensed_by: dispensedBy.trim(),
          items: cart,
        })
      ).data;

      for (const rxId of linkedPrescriptionIds) {
        try {
          await clinicalService.updatePrescriptionDispensed(rxId, true);
        } catch {
          // Non-fatal if already marked
        }
      }

      return order;
    },
    onSuccess: (order) => {
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drugs-all'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['overview-low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-drug-detail'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-dispense-orders'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy-pending-rx'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-consultations'] });
      queryClient.invalidateQueries({ queryKey: ['patient-pharmacy', order.patient_id] });
      setLastDispenseOrder(order);
      setCart([]);
      setLinkedPrescriptionIds([]);
      pushToast({
        type: 'success',
        title: 'Medications dispensed (FIFO)',
        description: `Total charged: ${formatINR(order.total_amount)}`,
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Dispense failed',
        description: err instanceof Error ? err.message : 'Insufficient stock or invalid input',
      });
    },
  });

  const drugs = drugsQuery.data || [];
  const allDrugs = allDrugsQuery.data || [];
  const lowStockAlerts = lowStockQuery.data || [];
  const categories = Array.from(new Set(allDrugs.map((d) => d.category).filter(Boolean))) as string[];
  const displayedDrugs = lowStockOnly ? drugs.filter((d) => d.is_low_stock) : drugs;

  const openStockDrawerFor = (drugId: string) => {
    setStockForm({
      drug_id: drugId,
      batch_number: '',
      expiry_date: '',
      quantity: '',
    });
    setStockDrawerOpen(true);
  };

  // Pending Rx items across recent consultations
  const pendingRxEntries: Array<{
    consultationId: string;
    patientId: string;
    patientName: string;
    patientUhid?: string;
    doctorName?: string;
    rx: PrescriptionItem;
  }> = [];
  for (const c of pendingRxConsultationsQuery.data || []) {
    for (const rx of c.prescriptions || []) {
      if (!rx.dispensed) {
        pendingRxEntries.push({
          consultationId: c.id,
          patientId: c.patient_id,
          patientName: fullPatientName(c.patient),
          patientUhid: c.patient?.uhid,
          doctorName: c.doctor?.full_name,
          rx,
        });
      }
    }
  }

  const loadPendingRxIntoCart = (entry: (typeof pendingRxEntries)[number]) => {
    const q = entry.rx.drug_name.toLowerCase();
    const matched =
      allDrugs.find((d) => d.name.toLowerCase() === q) ||
      allDrugs.find(
        (d) =>
          q.includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(q) ||
          (d.generic_name &&
            (q.includes(d.generic_name.toLowerCase()) ||
              d.generic_name.toLowerCase().includes(q)))
      ) ||
      null;

    const isDifferentPatient = Boolean(dispensePatientId && dispensePatientId !== entry.patientId);
    const qty = Math.max(1, entry.rx.duration_days || 1);

    setDispensePatientId(entry.patientId);
    setDispensePatient(null);

    if (isDifferentPatient) {
      setLinkedPrescriptionIds([entry.rx.id]);
      setCart([
        {
          drug_id: matched?.id || '',
          drug_name: matched?.name || entry.rx.drug_name,
          quantity: qty,
        },
      ]);
    } else {
      setLinkedPrescriptionIds((prev) =>
        prev.includes(entry.rx.id) ? prev : [...prev, entry.rx.id]
      );
      setCart((prev) => {
        if (matched) {
          const existing = prev.find((l) => l.drug_id === matched.id);
          if (existing) {
            return prev.map((l) =>
              l.drug_id === matched.id ? { ...l, quantity: l.quantity + qty } : l
            );
          }
          return [...prev, { drug_id: matched.id, drug_name: matched.name, quantity: qty }];
        }
        return [...prev, { drug_id: '', drug_name: entry.rx.drug_name, quantity: qty }];
      });
    }

    pushToast({
      type: matched ? 'info' : 'warning',
      title: `Loaded Rx: ${entry.rx.drug_name}`,
      description: matched
        ? `Matched formulary SKU "${matched.name}". Verify quantity before dispensing.`
        : 'No matching formulary drug found — manually select the exact formulary SKU before dispensing.',
    });
  };

  const addCartLine = (drug?: Drug) => {
    const target = drug || allDrugs[0];
    if (!target) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.drug_id === target.id);
      if (existing) {
        return prev.map((l) =>
          l.drug_id === target.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { drug_id: target.id, drug_name: target.name, quantity: 1 }];
    });
  };

  const estimatedDispenseTotal = cart.reduce((sum, line) => {
    const drug = allDrugs.find((d) => d.id === line.drug_id);
    return sum + (drug ? Number(drug.price_per_unit) * line.quantity : 0);
  }, 0);

  const cartQtyTotals = new Map<string, number>();
  for (const line of cart) {
    if (line.drug_id) {
      cartQtyTotals.set(line.drug_id, (cartQtyTotals.get(line.drug_id) ?? 0) + line.quantity);
    }
  }

  const hasStockConflict = cart.some((line) => {
    if (!line.drug_id) return true;
    const drug = allDrugs.find((d) => d.id === line.drug_id);
    const totalRequested = cartQtyTotals.get(line.drug_id) ?? line.quantity;
    return !drug || totalRequested > (drug.current_stock ?? 0);
  });

  return (
    <div className="space-y-5">
      <ModuleHeader
        badge="Apothecary & FEFO"
        title="Pharmacy & Inventory Control"
        description="Manage formulary pricing, earliest-expiry FEFO batch allocation, low-stock alerts, and dispensing."
        icon={Pill}
        stats={[
          { label: 'Formulary', value: allDrugs.length },
          {
            label: 'Low Stock',
            value: lowStockAlerts.length,
            tone: lowStockAlerts.length > 0 ? 'warn' : 'accent',
          },
        ]}
        actions={
          permissions.canManageDrugsAndStock && (
            <>
              <Button variant="secondary" onClick={() => openStockDrawerFor(allDrugs[0]?.id || '')}>
                <Package className="h-4 w-4" weight="bold" />
                Receive Stock
              </Button>
              <Button onClick={() => setDrugDrawerOpen(true)}>
                <Plus className="h-4 w-4" weight="bold" />
                Add Drug
              </Button>
            </>
          )
        }
      />

      {/* Low Stock Alert Strip */}
      {lowStockAlerts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Warning className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" weight="fill" />
            <span>
              <strong>{lowStockAlerts.length} formulary item(s)</strong> are at or below reorder threshold:{' '}
              {lowStockAlerts
                .slice(0, 4)
                .map((d) => `${d.name} (${d.current_stock ?? 0})`)
                .join(', ')}
              {lowStockAlerts.length > 4 ? '...' : ''}
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setTab('formulary');
              setLowStockOnly((v) => !v);
            }}
          >
            {lowStockOnly ? 'Show All Drugs' : 'Filter Low Stock'}
          </Button>
        </div>
      )}

      {/* Pill Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
        <div className="flex gap-1">
          {(
            [
              { key: 'formulary', label: 'Formulary & Stock' },
              {
                key: 'dispense',
                label: 'Dispense Desk',
                visible: permissions.canDispensePharmacy,
              },
              { key: 'history', label: 'Dispense History' },
            ] as Array<{ key: PharmacyTab; label: string; visible?: boolean }>
          )
            .filter((t) => t.visible !== false)
            .map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  tab === t.key
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      </div>

      {/* TAB 1: FORMULARY */}
      {tab === 'formulary' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-72">
                <MagnifyingGlass
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  weight="bold"
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search brand or generic name..."
                  className="pl-9"
                />
              </div>

              <div className="w-48">
                <Select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Low-stock alerts only
            </label>
          </div>

          {drugsQuery.isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : drugsQuery.isError ? (
            <ErrorBanner error={drugsQuery.error} onRetry={() => drugsQuery.refetch()} />
          ) : displayedDrugs.length === 0 ? (
            <EmptyState
              icon={Pill}
              title="No formulary medications found"
              description="Adjust your search filter or add a new drug to the pharmacy catalog."
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5">Drug / Generic</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5">Unit</th>
                      <th className="px-4 py-2.5 text-right">Price / Unit</th>
                      <th className="px-4 py-2.5 text-right">Available (Non-Expired)</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {displayedDrugs.map((drug) => {
                      const stock = drug.current_stock ?? 0;
                      return (
                        <tr key={drug.id} className="hover:bg-[var(--bg-hover)]">
                          <td className="px-4 py-3">
                            <div className="font-medium text-[var(--text-primary)]">{drug.name}</div>
                            {drug.generic_name && (
                              <div className="text-xs text-[var(--text-muted)]">
                                {drug.generic_name}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {drug.category || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs capitalize text-[var(--text-secondary)]">
                            {drug.unit || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatINR(drug.price_per_unit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {stock}{' '}
                            <span className="font-normal text-[var(--text-muted)]">
                              (min {drug.reorder_level})
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {stock === 0 ? (
                              <Badge tone="red">Out of Stock</Badge>
                            ) : drug.is_low_stock ? (
                              <Badge tone="amber">Low Stock</Badge>
                            ) : (
                              <Badge tone="green">In Stock</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setSelectedDrugId(drug.id)}
                              >
                                Batches
                              </Button>
                              {permissions.canManageDrugsAndStock && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openStockDrawerFor(drug.id)}
                                >
                                  + Stock
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ATOMIC DISPENSE DESK */}
      {tab === 'dispense' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Dispense Checkout Builder */}
          <div className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  FEFO Dispense Order
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Automatically allocates from the earliest non-expired batch and updates live inventory.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => addCartLine()}>
                <Plus className="h-3.5 w-3.5" weight="bold" />
                Add Item
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Patient" required>
                <PatientSelect
                  value={dispensePatientId}
                  selectedPatient={dispensePatient}
                  onChange={(id, p) => {
                    setDispensePatientId(id);
                    setDispensePatient(p);
                  }}
                />
              </Field>
              <Field label="Pharmacist Staff Reference" required>
                <Input
                  value={dispensedBy}
                  onChange={(e) => setDispensedBy(e.target.value)}
                  className="font-mono text-xs"
                />
              </Field>
            </div>

            {linkedPrescriptionIds.length > 0 && (
              <div className="flex items-center justify-between rounded-md border border-teal-200 bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-soft-text)] dark:border-teal-800/60">
                <span>
                  Linked Clinical Prescription(s):{' '}
                  <code className="font-mono">
                    {linkedPrescriptionIds.length === 1
                      ? linkedPrescriptionIds[0]
                      : `${linkedPrescriptionIds.length} items`}
                  </code>
                </span>
                <button
                  type="button"
                  onClick={() => setLinkedPrescriptionIds([])}
                  className="underline cursor-pointer"
                >
                  Unlink
                </button>
              </div>
            )}

            {/* Cart Items */}
            <div className="space-y-2.5">
              {cart.length === 0 ? (
                <div className="rounded-md border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                  Add drugs manually or load a pending prescription from the right panel.
                </div>
              ) : (
                cart.map((line, idx) => {
                  const drug = allDrugs.find((d) => d.id === line.drug_id);
                  const avail = drug?.current_stock ?? 0;
                  const totalRequested = line.drug_id
                    ? cartQtyTotals.get(line.drug_id) ?? line.quantity
                    : line.quantity;
                  const insufficient = !line.drug_id || totalRequested > avail;
                  return (
                    <div
                      key={`${line.drug_id || 'unmatched'}_${idx}`}
                      className={`grid grid-cols-1 gap-2 rounded-md border p-3 sm:grid-cols-12 sm:items-center ${
                        insufficient
                          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-800 dark:bg-rose-950/20'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <div className="sm:col-span-6">
                        <Select
                          value={line.drug_id}
                          onChange={(e) => {
                            const nextDrug = allDrugs.find((d) => d.id === e.target.value);
                            setCart((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      drug_id: e.target.value,
                                      drug_name: nextDrug?.name || item.drug_name,
                                    }
                                  : item
                              )
                            );
                          }}
                        >
                          <option value="">Select formulary drug...</option>
                          {allDrugs.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.current_stock ?? 0} {d.unit || ''} · {formatINR(d.price_per_unit)})
                            </option>
                          ))}
                        </Select>
                        {!line.drug_id ? (
                          <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            Unmatched Rx "{line.drug_name}" — pick exact SKU above.
                          </p>
                        ) : (
                          totalRequested > avail && (
                            <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                              Requested {totalRequested}, only {avail} non-expired units available.
                            </p>
                          )
                        )}
                      </div>
                      <div className="sm:col-span-3">
                        <Input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, quantity: Math.max(1, Number(e.target.value) || 1) }
                                  : item
                              )
                            )
                          }
                          className="font-mono text-xs"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {formatINR((drug ? Number(drug.price_per_unit) : 0) * line.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash className="h-3.5 w-3.5" weight="regular" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <span className="text-xs text-[var(--text-muted)]">Estimated Total</span>
                <p className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {formatINR(estimatedDispenseTotal)}
                </p>
              </div>
              <Button
                disabled={cart.length === 0 || !dispensePatientId || hasStockConflict}
                loading={dispenseMutation.isPending}
                onClick={() => dispenseMutation.mutate()}
              >
                <CheckCircle className="h-4 w-4" weight="bold" />
                Dispense Medications
              </Button>
            </div>

            {lastDispenseOrder && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-emerald-900 dark:text-emerald-200">
                    Dispense Complete · {formatINR(lastDispenseOrder.total_amount)}
                  </strong>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      navigate(`/finance?newInvoicePatientId=${lastDispenseOrder.patient_id}`)
                    }
                  >
                    <Receipt className="h-3.5 w-3.5" weight="bold" />
                    Bill in Finance
                  </Button>
                </div>
                <ul className="mt-2 space-y-1 text-emerald-800 dark:text-emerald-300">
                  {(lastDispenseOrder.items || []).map((it) => (
                    <li key={it.id} className="font-mono">
                      • {it.drug_name} × {it.quantity} @ {formatINR(it.unit_price)} (Batch{' '}
                      {it.batch_id?.slice(0, 8)}...)
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Pending Clinical Prescriptions Queue */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Pending Clinical Prescriptions ({pendingRxEntries.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Un-dispensed items from EMR consultations. Loading auto-links and marks dispensed after checkout.
            </p>

            <div className="mt-4 max-h-[520px] space-y-2.5 overflow-y-auto">
              {pendingRxConsultationsQuery.isLoading ? (
                <div className="h-32 animate-pulse rounded bg-[var(--bg-subtle)]" />
              ) : pendingRxEntries.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  All recent clinical prescriptions have been dispensed.
                </p>
              ) : (
                pendingRxEntries.map((entry) => (
                  <div
                    key={entry.rx.id}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {entry.rx.drug_name}{' '}
                          {entry.rx.dosage && (
                            <span className="font-mono text-xs text-[var(--text-secondary)]">
                              {entry.rx.dosage}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {entry.patientName}{' '}
                          {entry.patientUhid ? `(${entry.patientUhid})` : ''}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {[
                            entry.rx.frequency,
                            entry.rx.duration_days ? `${entry.rx.duration_days} days` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => loadPendingRxIntoCart(entry)}
                      >
                        Load Rx
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DISPENSE HISTORY */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <Field label="Filter by Patient">
              <PatientSelect
                value={histPatientId}
                selectedPatient={histPatient}
                onChange={(id, p) => {
                  setHistPatientId(id);
                  setHistPatient(p);
                  setHistPage(1);
                }}
              />
            </Field>
          </div>

          {historyQuery.isLoading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : historyQuery.isError ? (
            <ErrorBanner error={historyQuery.error} onRetry={() => historyQuery.refetch()} />
          ) : (historyQuery.data?.data || []).length === 0 ? (
            <EmptyState
              title="No dispense orders found"
              description="Completed pharmacy dispenses appear here with batch traceability."
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                    <th className="px-4 py-2.5">Patient</th>
                    <th className="px-4 py-2.5">Items</th>
                    <th className="px-4 py-2.5">Dispensed At</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {(historyQuery.data?.data || []).map((order) => (
                    <tr key={order.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3">
                        <div className="font-medium">{fullPatientName(order.patient)}</div>
                        <div className="font-mono text-xs text-[var(--text-muted)]">
                          {order.patient?.uhid}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {(order.items || [])
                          .map((i) => `${i.drug_name || 'Drug'} × ${i.quantity}`)
                          .join(', ')}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatDateTime(order.dispensed_at)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatINR(order.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedOrderDetail(order)}
                        >
                          Receipt
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                pagination={historyQuery.data?.pagination}
                onPageChange={setHistPage}
              />
            </div>
          )}
        </div>
      )}

      {/* Drug Detail, Batches & Edit Drawer */}
      <Drawer
        open={Boolean(selectedDrugId)}
        onClose={() => setSelectedDrugId(null)}
        title={drugDetailQuery.data?.name || 'Drug Inventory & Batches'}
        subtitle="FIFO deducts non-expired batches (expiry > today) in earliest expiry order."
      >
        {drugDetailQuery.isLoading ? (
          <div className="h-40 animate-pulse rounded bg-[var(--bg-subtle)]" />
        ) : drugDetailQuery.isError || !drugDetailQuery.data ? (
          <ErrorBanner
            title="Unable to load drug details"
            error={drugDetailQuery.error || 'Drug not found'}
            onRetry={() => drugDetailQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Stock Batches</h3>
                {permissions.canManageDrugsAndStock && (
                  <Button size="sm" onClick={() => openStockDrawerFor(drugDetailQuery.data.id)}>
                    <Plus className="h-3.5 w-3.5" weight="bold" />
                    Receive Batch
                  </Button>
                )}
              </div>

              {(drugDetailQuery.data.stock || []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No batches recorded for this drug.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                  {[...(drugDetailQuery.data.stock || [])]
                    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
                    .map((batch) => {
                      const days = daysUntilDate(batch.expiry_date);
                      const isExpired = days <= 0;
                      const expiringSoon = !isExpired && days <= 30;
                      return (
                        <div
                          key={batch.id}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[var(--text-primary)]">
                              {batch.batch_number}
                            </span>
                            <span className="ml-2 text-[var(--text-secondary)]">
                              Exp: {formatDate(batch.expiry_date)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold tabular-nums">
                              Qty: {batch.quantity}
                            </span>
                            {isExpired ? (
                              <Badge tone="red">Expired</Badge>
                            ) : batch.quantity === 0 ? (
                              <Badge tone="neutral">Depleted</Badge>
                            ) : expiringSoon ? (
                              <Badge tone="amber">{days}d left</Badge>
                            ) : (
                              <Badge tone="green">Active</Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {permissions.canManageDrugsAndStock && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <h3 className="text-sm font-semibold">Edit Formulary Info</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Brand Name">
                    <Input
                      value={editDrugForm.name}
                      onChange={(e) => setEditDrugForm({ ...editDrugForm, name: e.target.value })}
                    />
                  </Field>
                  <Field label="Generic Name">
                    <Input
                      value={editDrugForm.generic_name}
                      onChange={(e) =>
                        setEditDrugForm({ ...editDrugForm, generic_name: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Category">
                    <Input
                      value={editDrugForm.category}
                      onChange={(e) =>
                        setEditDrugForm({ ...editDrugForm, category: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Unit">
                    <Select
                      value={editDrugForm.unit}
                      onChange={(e) =>
                        setEditDrugForm({ ...editDrugForm, unit: e.target.value as DrugUnit })
                      }
                    >
                      {DRUG_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Price / Unit (INR)">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editDrugForm.price_per_unit}
                      onChange={(e) =>
                        setEditDrugForm({ ...editDrugForm, price_per_unit: e.target.value })
                      }
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Reorder Level">
                    <Input
                      type="number"
                      min={0}
                      value={editDrugForm.reorder_level}
                      onChange={(e) =>
                        setEditDrugForm({ ...editDrugForm, reorder_level: e.target.value })
                      }
                      className="font-mono"
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    loading={updateDrugMutation.isPending}
                    onClick={() => updateDrugMutation.mutate()}
                  >
                    Update Drug
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Add Drug Drawer */}
      <Drawer
        open={drugDrawerOpen}
        onClose={() => setDrugDrawerOpen(false)}
        title="Add Drug to Formulary"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrugDrawerOpen(false)}>
              Cancel
            </Button>
            <Button loading={createDrugMutation.isPending} onClick={() => createDrugMutation.mutate()}>
              Save Drug
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Drug / Brand Name" required>
            <Input
              value={drugForm.name}
              onChange={(e) => setDrugForm({ ...drugForm, name: e.target.value })}
              placeholder="Azithromycin 500mg"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Generic Name">
              <Input
                value={drugForm.generic_name}
                onChange={(e) => setDrugForm({ ...drugForm, generic_name: e.target.value })}
                placeholder="Azithromycin"
              />
            </Field>
            <Field label="Category">
              <Input
                value={drugForm.category}
                onChange={(e) => setDrugForm({ ...drugForm, category: e.target.value })}
                placeholder="Antibiotic"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Unit" required>
              <Select
                value={drugForm.unit}
                onChange={(e) => setDrugForm({ ...drugForm, unit: e.target.value as DrugUnit })}
              >
                {DRUG_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Price / Unit (INR)" required>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={drugForm.price_per_unit}
                onChange={(e) => setDrugForm({ ...drugForm, price_per_unit: e.target.value })}
                className="font-mono"
              />
            </Field>
            <Field label="Reorder Level">
              <Input
                type="number"
                min={0}
                value={drugForm.reorder_level}
                onChange={(e) => setDrugForm({ ...drugForm, reorder_level: e.target.value })}
                className="font-mono"
              />
            </Field>
          </div>
        </div>
      </Drawer>

      {/* Receive Stock Batch Drawer */}
      <Drawer
        open={stockDrawerOpen}
        onClose={() => setStockDrawerOpen(false)}
        title="Receive Inventory Stock Batch"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStockDrawerOpen(false)}>
              Cancel
            </Button>
            <Button loading={addStockMutation.isPending} onClick={() => addStockMutation.mutate()}>
              Add Stock Batch
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Formulary Drug" required>
            <Select
              value={stockForm.drug_id}
              onChange={(e) => setStockForm({ ...stockForm, drug_id: e.target.value })}
            >
              <option value="">Select Drug</option>
              {allDrugs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.unit || 'unit'})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Batch Number" required>
            <Input
              value={stockForm.batch_number}
              onChange={(e) => setStockForm({ ...stockForm, batch_number: e.target.value })}
              placeholder="BAT-2026-999"
              className="font-mono"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Expiry Date" required hint="Must be strictly after today">
              <Input
                type="date"
                value={stockForm.expiry_date}
                onChange={(e) => setStockForm({ ...stockForm, expiry_date: e.target.value })}
              />
            </Field>
            <Field label="Quantity Received" required>
              <Input
                type="number"
                min={1}
                value={stockForm.quantity}
                onChange={(e) => setStockForm({ ...stockForm, quantity: e.target.value })}
                placeholder="500"
                className="font-mono"
              />
            </Field>
          </div>
        </div>
      </Drawer>

      {/* Dispense Receipt Detail Drawer */}
      <Drawer
        open={Boolean(selectedOrderDetail)}
        onClose={() => setSelectedOrderDetail(null)}
        title="Dispense Order Receipt"
        subtitle={
          selectedOrderDetail
            ? `${fullPatientName(selectedOrderDetail.patient)} (${
                selectedOrderDetail.patient?.uhid || ''
              })`
            : undefined
        }
      >
        {selectedOrderDetail && (
          <div className="space-y-4 text-xs">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1">
              <p>
                <strong>Dispensed At:</strong> {formatDateTime(selectedOrderDetail.dispensed_at)}
              </p>
              <p className="font-mono">
                <strong>Dispensed By:</strong> {selectedOrderDetail.dispensed_by}
              </p>
            </div>
            <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
              {(selectedOrderDetail.items || []).map((it) => (
                <div key={it.id} className="flex items-center justify-between px-3 py-2.5">
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{it.drug_name}</p>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      Batch: {it.batch_id || '—'} · Qty: {it.quantity} × {formatINR(it.unit_price)}
                    </p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatINR(it.quantity * Number(it.unit_price))}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-sm font-semibold">
              <span>Total Dispense Amount</span>
              <span className="font-mono tabular-nums">
                {formatINR(selectedOrderDetail.total_amount)}
              </span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
