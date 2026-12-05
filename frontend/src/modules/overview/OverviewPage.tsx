import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarCheck,
  CalendarPlus,
  Flask,
  Pill,
  Pulse,
  Receipt,
  Stethoscope,
  UserPlus,
  Users,
  Warning,
} from '@phosphor-icons/react';
import {
  financeService,
  limsService,
  opdService,
  patientService,
  pharmacyService,
} from '@/services/hims';
import { ENTITY_PORTALS, useRole } from '@/context/RoleContext';
import { formatDateTime, formatINR, fullPatientName } from '@/lib/format';
import { navigateWithTransition } from '@/lib/viewTransition';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { ErrorBanner } from '@/components/ui/DataState';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { MagneticButton } from '@/components/ui/MagneticButton';
import { KineticText } from '@/components/ui/KineticText';

export function OverviewPage() {
  const navigate = useNavigate();
  const { permissions, hasModuleAccess, entityRole, sessionUser } = useRole();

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
  const checkedInCount = recentAppointments.filter((a) => a.status === 'checked_in').length;

  const recentLabOrders = labOrdersQuery.data?.data || [];
  const pendingLabsCount = recentLabOrders.filter((o) =>
    ['pending', 'sample_collected', 'processing'].includes(o.status)
  ).length;

  const lowStockDrugs = lowStockQuery.data?.data || [];
  const recentInvoices = invoicesQuery.data?.data || [];
  const openInvoices = recentInvoices.filter((i) =>
    ['draft', 'issued', 'partially_paid'].includes(i.status)
  );

  const portalMeta = ENTITY_PORTALS[entityRole];

  return (
    <div className="space-y-6">
      {/* Asymmetric Hero Command Banner & Quick Action Strip */}
      <SpotlightCard surface="glass" className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--accent-soft-text)]">
                <Pulse className="h-3 w-3" weight="bold" />
                {portalMeta.department}
              </span>
              {sessionUser?.identifier && (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  ID: {sessionUser.identifier}
                </span>
              )}
            </div>
            <KineticText
              as="h2"
              text={`${permissions.label} Workspace`}
              className="fluid-title block font-semibold text-[var(--text-primary)]"
            />
            <p className="max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
              {permissions.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canRegisterPatient && (
              <MagneticButton
                size="sm"
                onClick={() => navigateWithTransition(navigate, '/patients?action=new')}
                secondaryLabel="New UHID"
              >
                <UserPlus className="h-3.5 w-3.5" weight="bold" />
                Register Patient
              </MagneticButton>
            )}
            {permissions.canBookAppointment && (
              <MagneticButton
                size="sm"
                variant="secondary"
                onClick={() => navigateWithTransition(navigate, '/opd')}
              >
                <CalendarPlus className="h-3.5 w-3.5" weight="bold" />
                OPD Queue
              </MagneticButton>
            )}
            {permissions.canWriteConsultation && (
              <MagneticButton
                size="sm"
                variant={permissions.canRegisterPatient ? 'secondary' : 'primary'}
                onClick={() => navigateWithTransition(navigate, '/clinical')}
              >
                <Stethoscope className="h-3.5 w-3.5" weight="bold" />
                Clinical EMR
              </MagneticButton>
            )}
            {permissions.canEnterLabResults && (
              <MagneticButton
                size="sm"
                variant={
                  permissions.canRegisterPatient || permissions.canWriteConsultation
                    ? 'secondary'
                    : 'primary'
                }
                onClick={() => navigateWithTransition(navigate, '/lims')}
              >
                <Flask className="h-3.5 w-3.5" weight="bold" />
                Labs
              </MagneticButton>
            )}
            {permissions.canDispensePharmacy && (
              <MagneticButton
                size="sm"
                variant={
                  permissions.canRegisterPatient ||
                  permissions.canWriteConsultation ||
                  permissions.canEnterLabResults
                    ? 'secondary'
                    : 'primary'
                }
                onClick={() => navigateWithTransition(navigate, '/pharmacy')}
              >
                <Pill className="h-3.5 w-3.5" weight="bold" />
                Dispense
              </MagneticButton>
            )}
            {permissions.canCreateInvoice && (
              <MagneticButton
                size="sm"
                variant={
                  permissions.canRegisterPatient ||
                  permissions.canWriteConsultation ||
                  permissions.canEnterLabResults ||
                  permissions.canDispensePharmacy
                    ? 'secondary'
                    : 'primary'
                }
                onClick={() => navigateWithTransition(navigate, '/finance')}
              >
                <Receipt className="h-3.5 w-3.5" weight="bold" />
                Billing
              </MagneticButton>
            )}
          </div>
        </div>
      </SpotlightCard>

      {/* Asymmetric Bento KPI Grid with @container queries & Spotlight tracking */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-12">
        {/* Highlight Hero Tile (Patients Directory) */}
        <Link
          to="/patients"
          onClick={(e) => {
            e.preventDefault();
            navigateWithTransition(navigate, '/patients');
          }}
          className="block lg:col-span-4"
        >
          <SpotlightCard interactive surface="obsidian" className="h-full p-5 flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                Patient Registry
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-teal-300">
                <Users className="h-4 w-4" weight="duotone" />
              </span>
            </div>

            <div className="my-4 bento-metric-row">
              <div>
                <p className="fluid-kpi font-semibold tabular-nums text-white">
                  {patientsQuery.isLoading ? '—' : totalPatients ?? 0}
                </p>
                <p className="mt-1 text-xs text-zinc-400">Active registered UHID records</p>
              </div>
              {hasModuleAccess('opd') && (
                <div className="mt-3 sm:mt-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
                  <p className="font-mono text-[10px] uppercase text-zinc-400">Checked-In Waiting</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold text-teal-300 tabular-nums">
                    {appointmentsQuery.isLoading ? '—' : checkedInCount}
                  </p>
                </div>
              )}
            </div>

            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-300">
              Open Patient Directory <ArrowRight className="h-3.5 w-3.5" weight="bold" />
            </span>
          </SpotlightCard>
        </Link>

        {/* Secondary Asymmetric Tiles */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-8">
          {hasModuleAccess('opd') && (
            <Link
              to="/opd"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/opd');
              }}
              className="block"
            >
              <SpotlightCard interactive className="h-full p-4.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Active OPD Visits
                  </span>
                  <CalendarCheck className="h-4 w-4 text-[var(--accent)]" weight="duotone" />
                </div>
                <p className="mt-2.5 font-mono fluid-kpi font-semibold tabular-nums text-[var(--text-primary)]">
                  {appointmentsQuery.isLoading ? '—' : activeOpdCount}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                  Live Token Queue <ArrowRight className="h-3 w-3" weight="bold" />
                </span>
              </SpotlightCard>
            </Link>
          )}

          {hasModuleAccess('lims') && (
            <Link
              to="/lims"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/lims');
              }}
              className="block"
            >
              <SpotlightCard interactive className="h-full p-4.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Open Lab Orders
                  </span>
                  <Flask className="h-4 w-4 text-[var(--accent)]" weight="duotone" />
                </div>
                <p className="mt-2.5 font-mono fluid-kpi font-semibold tabular-nums text-[var(--text-primary)]">
                  {labOrdersQuery.isLoading || labOrdersQuery.isError ? '—' : pendingLabsCount}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                  Diagnostics & Reporting <ArrowRight className="h-3 w-3" weight="bold" />
                </span>
              </SpotlightCard>
            </Link>
          )}

          {hasModuleAccess('pharmacy') && (
            <Link
              to="/pharmacy"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/pharmacy');
              }}
              className="block"
            >
              <SpotlightCard interactive className="h-full p-4.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Low-Stock Alerts
                  </span>
                  <Pill
                    className={`h-4 w-4 ${
                      lowStockDrugs.length > 0 ? 'text-amber-500' : 'text-[var(--accent)]'
                    }`}
                    weight="duotone"
                  />
                </div>
                <p
                  className={`mt-2.5 font-mono fluid-kpi font-semibold tabular-nums ${
                    lowStockDrugs.length > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {lowStockQuery.isLoading ? '—' : lowStockDrugs.length}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                  FEFO Inventory <ArrowRight className="h-3 w-3" weight="bold" />
                </span>
              </SpotlightCard>
            </Link>
          )}

          {hasModuleAccess('finance') && (
            <Link
              to="/finance"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/finance');
              }}
              className="block"
            >
              <SpotlightCard interactive className="h-full p-4.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Open Invoices
                  </span>
                  <Receipt className="h-4 w-4 text-[var(--accent)]" weight="duotone" />
                </div>
                <p className="mt-2.5 font-mono fluid-kpi font-semibold tabular-nums text-[var(--text-primary)]">
                  {invoicesQuery.isLoading ? '—' : openInvoices.length}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                  Revenue & Ledger <ArrowRight className="h-3 w-3" weight="bold" />
                </span>
              </SpotlightCard>
            </Link>
          )}
        </div>
      </section>

      {/* Live Operational Bento Feed Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {hasModuleAccess('opd') && (
          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent OPD Appointments
              </h3>
              <Link
                to="/opd"
                onClick={(e) => {
                  e.preventDefault();
                  navigateWithTransition(navigate, '/opd');
                }}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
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
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-[var(--bg-hover)]/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-soft-text)]">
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
          </SpotlightCard>
        )}

        {hasModuleAccess('lims') && (
          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Laboratory Orders
              </h3>
              <Link
                to="/lims"
                onClick={(e) => {
                  e.preventDefault();
                  navigateWithTransition(navigate, '/lims');
                }}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open LIMS
              </Link>
            </div>
            {labOrdersQuery.isError ? (
              <div className="p-4">
                <ErrorBanner
                  title="Unable to load laboratory orders"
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
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-[var(--bg-hover)]/60"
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
          </SpotlightCard>
        )}

        {hasModuleAccess('pharmacy') && (
          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Pharmacy Reorder Watch
              </h3>
              <Link
                to="/pharmacy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateWithTransition(navigate, '/pharmacy');
                }}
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
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-[var(--bg-hover)]/60"
                  >
                    <div className="flex items-center gap-2">
                      <Warning className="h-3.5 w-3.5 text-amber-500" weight="fill" />
                      <span className="font-medium text-[var(--text-primary)]">{d.name}</span>
                    </div>
                    <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                      {d.current_stock ?? 0} / min {d.reorder_level}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SpotlightCard>
        )}

        {hasModuleAccess('finance') && (
          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Recent Patient Invoices
              </h3>
              <Link
                to="/finance"
                onClick={(e) => {
                  e.preventDefault();
                  navigateWithTransition(navigate, '/finance');
                }}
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
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-[var(--bg-hover)]/60"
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
          </SpotlightCard>
        )}
      </div>
    </div>
  );
}
