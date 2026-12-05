import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarPlus,
  Flask,
  Pill,
  Receipt,
  Stethoscope,
  UserPlus,
  Warning,
} from '@phosphor-icons/react';
import {
  financeService,
  limsService,
  opdService,
  patientService,
  pharmacyService,
} from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { formatDateTime, formatINR, fullPatientName } from '@/lib/format';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/DataState';

export function OverviewPage() {
  const navigate = useNavigate();
  const { permissions, hasModuleAccess } = useRole();

  const patientsQuery = useQuery({
    queryKey: ['overview-patients'],
    queryFn: () => patientService.list({ limit: 5, page: 1 }),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['overview-appointments'],
    queryFn: () => opdService.listAppointments({ limit: 50, page: 1 }),
    enabled: hasModuleAccess('opd'),
  });

  const labOrdersQuery = useQuery({
    queryKey: ['overview-labs'],
    queryFn: () => limsService.listOrders({ limit: 50, page: 1 }),
    enabled: hasModuleAccess('lims'),
  });

  const lowStockQuery = useQuery({
    queryKey: ['overview-low-stock'],
    queryFn: () => pharmacyService.getLowStockAlerts(),
    enabled: hasModuleAccess('pharmacy'),
  });

  const invoicesQuery = useQuery({
    queryKey: ['overview-invoices'],
    queryFn: () => financeService.listInvoices({ limit: 50, page: 1 }),
    enabled: hasModuleAccess('finance'),
  });

  const totalPatients = patientsQuery.data?.pagination?.total;
  const recentAppointments = appointmentsQuery.data?.data || [];
  const activeOpdCount = recentAppointments.filter((a) =>
    ['scheduled', 'checked_in', 'in_progress'].includes(a.status)
  ).length;
  const recentLabOrders = labOrdersQuery.data?.data || [];
  const pendingLabsCount = recentLabOrders.filter((o) =>
    ['pending', 'sample_collected', 'processing'].includes(o.status)
  ).length;
  const lowStockDrugs = lowStockQuery.data?.data || [];
  const recentInvoices = invoicesQuery.data?.data || [];
  const openInvoicesCount = recentInvoices.filter((i) =>
    ['draft', 'issued', 'partially_paid'].includes(i.status)
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Role Quick Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {permissions.label} Workspace
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">{permissions.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.canRegisterPatient && (
            <Button size="sm" onClick={() => navigate('/patients?action=new')}>
              <UserPlus className="h-3.5 w-3.5" weight="bold" />
              Register Patient
            </Button>
          )}
          {permissions.canBookAppointment && (
            <Button size="sm" variant="secondary" onClick={() => navigate('/opd')}>
              <CalendarPlus className="h-3.5 w-3.5" weight="bold" />
              OPD
            </Button>
          )}
          {permissions.canWriteConsultation && (
            <Button
              size="sm"
              variant={permissions.canRegisterPatient ? 'secondary' : 'primary'}
              onClick={() => navigate('/clinical')}
            >
              <Stethoscope className="h-3.5 w-3.5" weight="bold" />
              EMR
            </Button>
          )}
          {permissions.canEnterLabResults && (
            <Button
              size="sm"
              variant={
                permissions.canRegisterPatient || permissions.canWriteConsultation
                  ? 'secondary'
                  : 'primary'
              }
              onClick={() => navigate('/lims')}
            >
              <Flask className="h-3.5 w-3.5" weight="bold" />
              Labs
            </Button>
          )}
          {permissions.canDispensePharmacy && (
            <Button
              size="sm"
              variant={
                permissions.canRegisterPatient ||
                permissions.canWriteConsultation ||
                permissions.canEnterLabResults
                  ? 'secondary'
                  : 'primary'
              }
              onClick={() => navigate('/pharmacy')}
            >
              <Pill className="h-3.5 w-3.5" weight="bold" />
              Dispense
            </Button>
          )}
          {permissions.canCreateInvoice && (
            <Button
              size="sm"
              variant={
                permissions.canRegisterPatient ||
                permissions.canWriteConsultation ||
                permissions.canEnterLabResults ||
                permissions.canDispensePharmacy
                  ? 'secondary'
                  : 'primary'
              }
              onClick={() => navigate('/finance')}
            >
              <Receipt className="h-3.5 w-3.5" weight="bold" />
              Billing
            </Button>
          )}
        </div>
      </div>

      {/* Live Operational Counters */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          to="/patients"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
        >
          <span className="text-xs text-[var(--text-muted)]">Active Patients</span>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
            {patientsQuery.isLoading ? '—' : totalPatients ?? 0}
          </p>
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
            Directory <ArrowRight className="h-3 w-3" weight="bold" />
          </span>
        </Link>

        {hasModuleAccess('opd') && (
          <Link
            to="/opd"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
          >
            <span className="text-xs text-[var(--text-muted)]">Active OPD Visits</span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
              {appointmentsQuery.isLoading ? '—' : activeOpdCount}
            </p>
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
              Token Queue <ArrowRight className="h-3 w-3" weight="bold" />
            </span>
          </Link>
        )}

        {hasModuleAccess('lims') && (
          <Link
            to="/lims"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
          >
            <span className="text-xs text-[var(--text-muted)]">Open Lab Orders</span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
              {labOrdersQuery.isLoading || labOrdersQuery.isError ? '—' : pendingLabsCount}
            </p>
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
              LIMS Queue <ArrowRight className="h-3 w-3" weight="bold" />
            </span>
          </Link>
        )}

        {hasModuleAccess('pharmacy') && (
          <Link
            to="/pharmacy"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
          >
            <span className="text-xs text-[var(--text-muted)]">Low-Stock Alerts</span>
            <p
              className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                lowStockDrugs.length > 0 ? 'text-amber-700 dark:text-amber-400' : ''
              }`}
            >
              {lowStockQuery.isLoading ? '—' : lowStockDrugs.length}
            </p>
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
              Inventory <ArrowRight className="h-3 w-3" weight="bold" />
            </span>
          </Link>
        )}

        {hasModuleAccess('finance') && (
          <Link
            to="/finance"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
          >
            <span className="text-xs text-[var(--text-muted)]">Open Invoices</span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
              {invoicesQuery.isLoading ? '—' : openInvoicesCount}
            </p>
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
              Finance <ArrowRight className="h-3 w-3" weight="bold" />
            </span>
          </Link>
        )}
      </section>

      {/* Live Operational Lists */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {hasModuleAccess('opd') && (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold">Recent OPD Appointments</h3>
              <Link to="/opd" className="text-xs font-medium text-[var(--accent)] hover:underline">
                View Queue
              </Link>
            </div>
            {recentAppointments.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No appointments found.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentAppointments.slice(0, 5).map((apt) => (
                  <div
                    key={apt.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[var(--accent)]">
                          #{apt.token_number ?? '—'}
                        </span>
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {fullPatientName(apt.patient)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[var(--text-secondary)]">
                        {apt.department?.name || 'OPD'} · {apt.doctor?.full_name || 'Unassigned'} ·{' '}
                        {formatDateTime(apt.scheduled_at)}
                      </p>
                    </div>
                    <Badge tone={statusTone(apt.status)}>{formatStatusLabel(apt.status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hasModuleAccess('lims') && (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold">Recent Laboratory Orders</h3>
              <Link to="/lims" className="text-xs font-medium text-[var(--accent)] hover:underline">
                Open LIMS
              </Link>
            </div>
            {labOrdersQuery.isError ? (
              <div className="p-4">
                <ErrorBanner
                  title="Lab orders endpoint error"
                  error={labOrdersQuery.error}
                  onRetry={() => labOrdersQuery.refetch()}
                />
              </div>
            ) : recentLabOrders.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No lab orders placed yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentLabOrders.slice(0, 5).map((order) => (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--text-primary)]">
                        {fullPatientName(order.patient)} ·{' '}
                        {(order.items || []).map((i) => i.test_name).filter(Boolean).join(', ')}
                      </p>
                      <p className="mt-0.5 text-[var(--text-secondary)]">
                        {order.doctor?.full_name || 'Doctor'} · {formatDateTime(order.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={statusTone(order.priority)}>{order.priority.toUpperCase()}</Badge>
                      <Badge tone={statusTone(order.status)}>
                        {formatStatusLabel(order.status)}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hasModuleAccess('pharmacy') && (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold">Pharmacy Reorder Watch</h3>
              <Link
                to="/pharmacy"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open Pharmacy
              </Link>
            </div>
            {lowStockDrugs.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                All formulary stock levels are above reorder thresholds.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {lowStockDrugs.slice(0, 5).map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Warning className="h-3.5 w-3.5 text-amber-600" weight="fill" />
                      <span className="font-medium text-[var(--text-primary)]">{d.name}</span>
                    </div>
                    <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                      {d.current_stock ?? 0} / min {d.reorder_level}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hasModuleAccess('finance') && (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold">Recent Patient Invoices</h3>
              <Link
                to="/finance"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open Finance
              </Link>
            </div>
            {recentInvoices.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No invoices recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentInvoices.slice(0, 5).map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">
                        {fullPatientName(inv.patient)}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                        {inv.patient?.uhid} · {inv.visit_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatINR(inv.total_amount)}
                      </span>
                      <Badge tone={statusTone(inv.status)}>{formatStatusLabel(inv.status)}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
