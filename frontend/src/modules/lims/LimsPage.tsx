import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flask, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { clinicalService, limsService, opdService } from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { LabOrderStatus, LabPriority, Patient } from '@/types/hims';
import { formatDateTime, formatINR, fullPatientName } from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { Pagination } from '@/components/ui/Pagination';
import { PatientSelect } from '@/components/ui/PatientSelect';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { LabOrderDetailDrawer } from './LabOrderDetailDrawer';

type LimsTab = 'orders' | 'catalog';

export function LimsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { permissions, activeDoctorId } = useRole();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<LimsTab>('orders');
  const [filterPatientId, setFilterPatientId] = useState('');
  const [filterPatient, setFilterPatient] = useState<Patient | null>(null);
  const [filterStatus, setFilterStatus] = useState<LabOrderStatus | ''>('');
  const [filterPriority, setFilterPriority] = useState<LabPriority | ''>('');
  const [page, setPage] = useState(1);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);

  // Create order form
  const [orderPatientId, setOrderPatientId] = useState('');
  const [orderPatient, setOrderPatient] = useState<Patient | null>(null);
  const [orderDoctorId, setOrderDoctorId] = useState(activeDoctorId);
  const [orderConsultationId, setOrderConsultationId] = useState('');
  const [orderPriority, setOrderPriority] = useState<LabPriority>('routine');
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [testSearch, setTestSearch] = useState('');

  // Catalog form
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('');
  const [newTestOpen, setNewTestOpen] = useState(false);
  const [testForm, setTestForm] = useState({
    test_name: '',
    test_code: '',
    category: '',
    default_unit: '',
    reference_range: '',
    price: '0',
  });

  useEffect(() => {
    const newPid = searchParams.get('newOrderPatientId');
    const cId = searchParams.get('consultationId');
    const docId = searchParams.get('doctorId');
    const oId = searchParams.get('orderId');

    if (oId) {
      setSelectedOrderId(oId);
      searchParams.delete('orderId');
      setSearchParams(searchParams, { replace: true });
    } else if (newPid && permissions.canOrderLab) {
      setOrderPatientId(newPid);
      setOrderPatient(null);
      setOrderConsultationId(cId || '');
      setOrderDoctorId(docId || activeDoctorId);
      setSelectedTestIds([]);
      setNewOrderOpen(true);
      searchParams.delete('newOrderPatientId');
      searchParams.delete('consultationId');
      searchParams.delete('doctorId');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, permissions.canOrderLab, activeDoctorId]);

  const testsQuery = useQuery({
    queryKey: ['lims-tests'],
    queryFn: async () => (await limsService.listTests()).data || [],
  });

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', 'all'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
  });

  const patientConsultationsQuery = useQuery({
    queryKey: ['lims-patient-consultations', orderPatientId],
    queryFn: async () =>
      (await clinicalService.list({ patientId: orderPatientId, limit: 20 })).data || [],
    enabled: newOrderOpen && Boolean(orderPatientId),
  });

  const ordersQuery = useQuery({
    queryKey: ['lims-orders', { filterPatientId, filterStatus, filterPriority, page }],
    queryFn: () =>
      limsService.listOrders({
        patientId: filterPatientId || undefined,
        status: filterStatus || undefined,
        priority: filterPriority || undefined,
        page,
        limit: 20,
      }),
    enabled: tab === 'orders',
  });

  const createOrderMutation = useMutation({
    mutationFn: async () => {
      if (!orderPatientId) throw new Error('Select a patient');
      if (!orderDoctorId) throw new Error('Select an ordering doctor');
      if (selectedTestIds.length === 0) throw new Error('Select at least one test');

      const items = selectedTestIds.map((tid) => {
        const t = tests.find((x) => x.id === tid);
        return { test_id: tid, test_name: t?.test_name };
      });

      return (
        await limsService.createOrder({
          patient_id: orderPatientId,
          consultation_id: orderConsultationId || null,
          ordered_by: orderDoctorId,
          priority: orderPriority,
          items,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['lims-orders'] });
      queryClient.invalidateQueries({ queryKey: ['overview-labs'] });
      queryClient.invalidateQueries({ queryKey: ['patient-labs', created.patient_id] });
      pushToast({
        type: 'success',
        title: 'Lab order created',
        description: `${selectedTestIds.length} test(s) queued (${created.priority.toUpperCase()})`,
      });
      setNewOrderOpen(false);
      setSelectedOrderId(created.id);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not create lab order',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const createTestMutation = useMutation({
    mutationFn: async () => {
      if (!testForm.test_name.trim()) throw new Error('Test name is required');
      if (!testForm.test_code.trim()) throw new Error('Test code is required');
      const price = Number(testForm.price);
      if (Number.isNaN(price) || price < 0) throw new Error('Price must be 0 or greater');

      return (
        await limsService.createTest({
          test_name: testForm.test_name.trim(),
          test_code: testForm.test_code.trim().toUpperCase(),
          category: testForm.category.trim() || undefined,
          default_unit: testForm.default_unit.trim() || undefined,
          reference_range: testForm.reference_range.trim() || undefined,
          price,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['lims-tests'] });
      pushToast({ type: 'success', title: `Added ${created.test_name} (${created.test_code})` });
      setNewTestOpen(false);
      setTestForm({
        test_name: '',
        test_code: '',
        category: '',
        default_unit: '',
        reference_range: '',
        price: '0',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to create lab test',
        description: err instanceof Error ? err.message : 'Duplicate code or invalid input',
      });
    },
  });

  const tests = testsQuery.data || [];
  const doctors = doctorsQuery.data || [];
  const orders = ordersQuery.data?.data || [];
  const categories = Array.from(new Set(tests.map((t) => t.category).filter(Boolean))) as string[];

  const toggleTestId = (id: string) => {
    setSelectedTestIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const estimatedOrderTotal = selectedTestIds.reduce((sum, id) => {
    const t = tests.find((x) => x.id === id);
    return sum + Number(t?.price || 0);
  }, 0);

  return (
    <div className="space-y-5">
      <ModuleHeader
        badge="Diagnostics & LIMS"
        title="Laboratory Information System"
        description="Manage diagnostic orders, specimen processing stages, clinical reference results, and PDF lab reports."
        icon={Flask}
        stats={[
          { label: 'Active Orders', value: orders.length, tone: 'accent' },
          { label: 'Catalog Tests', value: tests.length },
        ]}
        actions={
          <>
            {permissions.canManageLabCatalog && tab === 'catalog' && (
              <Button variant="secondary" onClick={() => setNewTestOpen(true)}>
                <Plus className="h-4 w-4" weight="bold" />
                Add Catalog Test
              </Button>
            )}
            {permissions.canOrderLab && (
              <Button
                onClick={() => {
                  setOrderPatientId('');
                  setOrderPatient(null);
                  setOrderConsultationId('');
                  setOrderDoctorId(activeDoctorId);
                  setOrderPriority('routine');
                  setSelectedTestIds([]);
                  setNewOrderOpen(true);
                }}
              >
                <Plus className="h-4 w-4" weight="bold" />
                New Lab Order
              </Button>
            )}
          </>
        }
      />

      {/* Pill Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
        <div className="flex gap-1">
          {(
            [
              { key: 'orders', label: 'Lab Orders Queue' },
              { key: 'catalog', label: 'Lab Tests Catalog' },
            ] as Array<{ key: LimsTab; label: string }>
          ).map((t) => (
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

      {/* TAB 1: ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <SpotlightCard surface="glass" className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
            <Field label="Patient">
              <PatientSelect
                value={filterPatientId}
                selectedPatient={filterPatient}
                onChange={(id, p) => {
                  setFilterPatientId(id);
                  setFilterPatient(p);
                  setPage(1);
                }}
              />
            </Field>
            <Field label="Status">
              <Select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value as LabOrderStatus | '');
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="sample_collected">Sample Collected</option>
                <option value="processing">Processing</option>
                <option value="resulted">Resulted</option>
                <option value="delivered">Delivered</option>
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={filterPriority}
                onChange={(e) => {
                  setFilterPriority(e.target.value as LabPriority | '');
                  setPage(1);
                }}
              >
                <option value="">All Priorities</option>
                <option value="stat">STAT</option>
                <option value="urgent">Urgent</option>
                <option value="routine">Routine</option>
              </Select>
            </Field>
          </SpotlightCard>

          {ordersQuery.isLoading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : ordersQuery.isError ? (
            <ErrorBanner error={ordersQuery.error} onRetry={() => ordersQuery.refetch()} />
          ) : orders.length === 0 ? (
            <EmptyState
              icon={Flask}
              title="No lab orders found"
              description="Create a lab order from a consultation or directly for walk-in diagnostics."
            />
          ) : (
            <SpotlightCard className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 text-xs font-medium text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5">Patient</th>
                      <th className="px-4 py-2.5">Tests</th>
                      <th className="px-4 py-2.5">Priority</th>
                      <th className="px-4 py-2.5">Ordered By</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {orders.map((order) => {
                      const items = order.items || [];
                      const abnormalCount = items.filter((i) => i.is_abnormal).length;
                      const resultedCount = items.filter((i) => Boolean(i.result_value)).length;
                      return (
                        <tr key={order.id} className="hover:bg-[var(--bg-hover)]">
                          <td className="px-4 py-3">
                            <div className="font-medium text-[var(--text-primary)]">
                              {fullPatientName(order.patient)}
                            </div>
                            <div className="font-mono text-xs text-[var(--text-muted)]">
                              {order.patient?.uhid}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-xs font-medium text-[var(--text-primary)]">
                              {items.map((i) => i.test_name).filter(Boolean).join(', ') ||
                                `${items.length} Test(s)`}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                              <span>
                                {resultedCount}/{items.length} resulted
                              </span>
                              {abnormalCount > 0 && (
                                <span className="font-semibold text-rose-600 dark:text-rose-400">
                                  · {abnormalCount} abnormal
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={statusTone(order.priority)}>
                              {order.priority.toUpperCase()}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div className="font-medium">{order.doctor?.full_name || '—'}</div>
                            <div className="text-[var(--text-muted)] tabular-nums">
                              {formatDateTime(order.created_at)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={statusTone(order.status)}>
                              {formatStatusLabel(order.status)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setSelectedOrderId(order.id)}
                            >
                              Open Order
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={ordersQuery.data?.pagination} onPageChange={setPage} />
            </SpotlightCard>
          )}
        </div>
      )}

      {/* TAB 2: CATALOG */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <MagnifyingGlass
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                weight="bold"
              />
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter by test name or code..."
                className="pl-9"
              />
            </div>

            <div className="w-48">
              <Select
                value={catalogCategory}
                onChange={(e) => setCatalogCategory(e.target.value)}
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

          {testsQuery.isLoading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : testsQuery.isError ? (
            <ErrorBanner error={testsQuery.error} onRetry={() => testsQuery.refetch()} />
          ) : (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Test Name</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Default Unit</th>
                    <th className="px-4 py-2.5">Reference Range</th>
                    <th className="px-4 py-2.5 text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {tests
                    .filter((t) => {
                      if (catalogCategory && t.category !== catalogCategory) return false;
                      if (!catalogSearch.trim()) return true;
                      const q = catalogSearch.toLowerCase();
                      return (
                        t.test_name.toLowerCase().includes(q) ||
                        t.test_code.toLowerCase().includes(q)
                      );
                    })
                    .map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3">
                          <Badge tone="neutral" mono>
                            {t.test_code}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                          {t.test_name}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {t.category || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                          {t.default_unit || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                          {t.reference_range || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatINR(t.price)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Order Detail / Result Entry Drawer */}
      <LabOrderDetailDrawer
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId(null)}
        orderId={selectedOrderId}
      />

      {/* Create Lab Order Drawer */}
      <Drawer
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        title="Create Lab Order"
        subtitle="Select patient, priority, and tests from the LIMS catalog."
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
              {selectedTestIds.length} selected · Est. {formatINR(estimatedOrderTotal)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setNewOrderOpen(false)}>
                Cancel
              </Button>
              <Button
                loading={createOrderMutation.isPending}
                onClick={() => createOrderMutation.mutate()}
              >
                Place Lab Order
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Patient" required>
            <PatientSelect
              value={orderPatientId}
              selectedPatient={orderPatient}
              onChange={(id, p) => {
                setOrderPatientId(id);
                setOrderPatient(p);
                setOrderConsultationId('');
              }}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Ordering Doctor" required>
              <Select
                value={orderDoctorId}
                onChange={(e) => setOrderDoctorId(e.target.value)}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={orderPriority}
                onChange={(e) => setOrderPriority(e.target.value as LabPriority)}
              >
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
                <option value="stat">STAT (Immediate)</option>
              </Select>
            </Field>
          </div>

          {orderPatientId && (
            <Field label="Link Consultation (Optional for Walk-In)">
              <Select
                value={orderConsultationId}
                onChange={(e) => setOrderConsultationId(e.target.value)}
              >
                <option value="">Walk-in / Standalone Order</option>
                {(patientConsultationsQuery.data || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.diagnosis || c.chief_complaint || 'Consultation'} ·{' '}
                    {formatDateTime(c.created_at)}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label="Select Lab Tests" required>
            <Input
              value={testSearch}
              onChange={(e) => setTestSearch(e.target.value)}
              placeholder="Search catalog tests..."
              className="mb-2"
            />
            <div className="max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-md border border-[var(--border-subtle)]">
              {tests
                .filter((t) => {
                  if (!testSearch.trim()) return true;
                  const q = testSearch.toLowerCase();
                  return (
                    t.test_name.toLowerCase().includes(q) ||
                    t.test_code.toLowerCase().includes(q)
                  );
                })
                .map((t) => {
                  const checked = selectedTestIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs cursor-pointer ${
                        checked ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTestId(t.id)}
                          className="accent-[var(--accent)]"
                        />
                        <div>
                          <span className="font-medium text-[var(--text-primary)]">
                            {t.test_name}
                          </span>
                          <span className="ml-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                            ({t.test_code})
                          </span>
                          {t.category && (
                            <span className="block text-[11px] text-[var(--text-secondary)]">
                              {t.category}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatINR(t.price)}
                      </span>
                    </label>
                  );
                })}
            </div>
          </Field>
        </div>
      </Drawer>

      {/* Add Catalog Test Drawer */}
      <Drawer
        open={newTestOpen}
        onClose={() => setNewTestOpen(false)}
        title="Add Lab Test to Catalog"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewTestOpen(false)}>
              Cancel
            </Button>
            <Button loading={createTestMutation.isPending} onClick={() => createTestMutation.mutate()}>
              Save Test
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Test Name" required>
              <Input
                value={testForm.test_name}
                onChange={(e) => setTestForm({ ...testForm, test_name: e.target.value })}
                placeholder="HbA1c"
              />
            </Field>
            <Field label="Test Code" required>
              <Input
                value={testForm.test_code}
                onChange={(e) =>
                  setTestForm({ ...testForm, test_code: e.target.value.toUpperCase() })
                }
                placeholder="HBA1C"
                className="font-mono uppercase"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Category">
              <Input
                value={testForm.category}
                onChange={(e) => setTestForm({ ...testForm, category: e.target.value })}
                placeholder="Biochemistry"
              />
            </Field>
            <Field label="Fee (INR)" required>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={testForm.price}
                onChange={(e) => setTestForm({ ...testForm, price: e.target.value })}
                className="font-mono"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Default Unit">
              <Input
                value={testForm.default_unit}
                onChange={(e) => setTestForm({ ...testForm, default_unit: e.target.value })}
                placeholder="%"
              />
            </Field>
            <Field label="Reference Range">
              <Input
                value={testForm.reference_range}
                onChange={(e) => setTestForm({ ...testForm, reference_range: e.target.value })}
                placeholder="4.0-5.6"
                className="font-mono"
              />
            </Field>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
