import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Buildings,
  CheckCircle,
  Heartbeat,
  Hospital,
  Moon,
  Pulse,
  ShieldCheck,
  Sun,
  UsersThree,
} from '@phosphor-icons/react';
import { ENTITY_PORTALS, EntityRole, useRole } from '@/context/RoleContext';
import { useTheme } from '@/context/ThemeContext';
import { navigateWithTransition } from '@/lib/viewTransition';
import { WebGLAmbientCanvas } from '@/components/ui/WebGLAmbientCanvas';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { KineticText } from '@/components/ui/KineticText';
import { StatusMarquee, MarqueeItem } from '@/components/ui/StatusMarquee';
import {
  ENTITY_ICONS,
  ENTITY_ORDER,
  EntityLoginCard,
} from '@/modules/auth/EntityLoginCard';

const MARQUEE_ITEMS: MarqueeItem[] = [
  { id: 'opd', label: 'OPD Queue Telemetry', meta: 'LIVE TOKEN BOARD', icon: <Pulse size={13} weight="bold" /> },
  { id: 'emr', label: 'Clinical SOAP & Rx', meta: 'PHYSICIAN DESK', icon: <Heartbeat size={13} weight="bold" /> },
  { id: 'lims', label: 'LIMS Specimen Diagnostics', meta: 'PDF REPORTS', icon: <ShieldCheck size={13} weight="bold" /> },
  { id: 'rx', label: 'FEFO Pharmacy Control', meta: 'ATOMIC DISPENSE', icon: <CheckCircle size={13} weight="fill" /> },
  { id: 'fin', label: 'GST Revenue & Ledger', meta: 'A4 RECEIPTS', icon: <Buildings size={13} weight="bold" /> },
  { id: 'pt', label: 'Patient UHID 360°', meta: 'SELF-SERVICE', icon: <UsersThree size={13} weight="bold" /> },
];

function isValidEntity(value: string | undefined): value is EntityRole {
  return Boolean(value && value in ENTITY_PORTALS);
}

export default function LoginPage() {
  const { entity: routeEntity } = useParams<{ entity?: string }>();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, sessionUser, entityRole } = useRole();

  const activeEntity: EntityRole = isValidEntity(routeEntity) ? routeEntity : 'admin';

  useEffect(() => {
    if (routeEntity && !isValidEntity(routeEntity)) {
      navigate('/login', { replace: true });
    }
  }, [routeEntity, navigate]);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:grid lg:grid-cols-12">
      {/* Left Split-Screen Spatial Showcase (WebGL + Obsidian Bento + Kinetic Display + Marquee) */}
      <aside className="relative flex flex-col justify-between overflow-hidden bg-[#0a0a0d] px-6 py-7 text-white sm:px-10 sm:py-9 lg:col-span-5 lg:min-h-screen">
        <WebGLAmbientCanvas />

        {/* Subtle geometric hairline lattice overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.14] [background-image:linear-gradient(to_right,rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:48px_48px]"
        />

        {/* Top Identity Row */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-500/15 text-teal-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
              <Hospital className="h-5 w-5" weight="fill" />
            </div>
            <div>
              <KineticText
                text="HIMS CLINICAL OS"
                scrambleOnHover
                className="block font-mono text-xs font-semibold tracking-[0.18em] text-white"
              />
              <span className="text-[11px] text-zinc-400">Multi-Entity Hospital Command</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            24×7 Clinical Operations
          </div>
        </div>

        {/* Hero Typography + Spatial Bento */}
        <div className="relative z-10 my-8 space-y-6 lg:my-0">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-teal-300">
              Verified Multi-Role Auth
            </span>
            <h1 className="fluid-display font-semibold text-white">
              Precision portals for{' '}
              <span className="bg-gradient-to-r from-teal-300 via-emerald-200 to-cyan-300 bg-clip-text text-transparent">
                every hospital entity
              </span>
              .
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-zinc-300">
              Dedicated sign-in workspaces tailored to administrators, physicians, nurses, front desk,
              laboratory diagnostics, FEFO pharmacy, billing, and patient UHID records.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SpotlightCard
              surface="obsidian"
              className="col-span-2 p-4 bg-white/[0.03] backdrop-blur-md"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  Selected Portal Target
                </span>
                <span className="rounded-md border border-teal-400/25 bg-teal-500/15 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                  {ENTITY_PORTALS[activeEntity].shortTitle}
                </span>
              </div>
              <p className="mt-2 text-base font-semibold text-white">
                {ENTITY_PORTALS[activeEntity].title}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Lands cleanly on{' '}
                <span className="font-mono text-teal-300">
                  {ENTITY_PORTALS[activeEntity].landingRoute}
                </span>
              </p>
            </SpotlightCard>

            <SpotlightCard surface="obsidian" className="p-3.5 bg-white/[0.03] backdrop-blur-md">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                Staff Roles
              </p>
              <p className="mt-1.5 fluid-kpi font-semibold tabular-nums text-white">7</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">Role-guarded desks</p>
            </SpotlightCard>

            <SpotlightCard surface="obsidian" className="p-3.5 bg-white/[0.03] backdrop-blur-md">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                Patient Access
              </p>
              <p className="mt-1.5 fluid-kpi font-semibold tabular-nums text-white">UHID</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">Booking & online pay</p>
            </SpotlightCard>
          </div>
        </div>

        {/* Bottom Single Interactive Marquee */}
        <div className="relative z-10 space-y-2.5">
          <StatusMarquee items={MARQUEE_ITEMS} />
          <p className="text-[11px] text-zinc-500">
            Unified Clinical Platform · Hover marquee to pause
          </p>
        </div>
      </aside>

      {/* Right Split-Screen Frosted Glass Login Console */}
      <main className="relative flex flex-col justify-between px-5 py-6 sm:px-10 sm:py-8 lg:col-span-7 lg:px-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="aurora-blob-a absolute -top-20 right-10 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl dark:bg-teal-400/10" />
          <div className="aurora-blob-b absolute bottom-10 left-6 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl dark:bg-cyan-400/10" />
        </div>

        {/* Top Utility Bar */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Entity Hub
            </span>
            <span>/</span>
            <span className="font-medium text-[var(--text-primary)]">
              {ENTITY_PORTALS[activeEntity].shortTitle} Portal
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isAuthenticated && sessionUser && (
              <Link
                to={entityRole === 'patient' ? '/my-portal' : ENTITY_PORTALS[entityRole].landingRoute}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
              >
                <span>Resume {sessionUser.displayName}</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[var(--accent)]" />
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" weight="bold" />
                  <span className="hidden sm:inline">Daylight</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" weight="bold" />
                  <span className="hidden sm:inline">Obsidian</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Entity Selector Bento Grid + Active Credential Card */}
        <div className="relative z-10 mx-auto my-6 w-full max-w-2xl space-y-5">
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Select Portal ({ENTITY_ORDER.length})
              </p>
              <span className="text-[11px] text-[var(--text-muted)]">
                Choose your role or patient account
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ENTITY_ORDER.map((ent) => {
                const meta = ENTITY_PORTALS[ent];
                const Icon = ENTITY_ICONS[ent];
                const selected = ent === activeEntity;

                return (
                  <button
                    key={ent}
                    type="button"
                    onClick={() => navigateWithTransition(navigate, `/login/${ent}`)}
                    className={`group relative flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all duration-200 active:scale-[0.98] ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[0_0_0_1px_var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                          selected
                            ? 'border-[var(--accent)]/30 bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon className="h-4 w-4" weight={selected ? 'fill' : 'duotone'} />
                      </span>
                      {selected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)] leading-tight">
                        {meta.shortTitle}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[10px] text-[var(--text-muted)]">
                        {meta.department.split('&')[0].trim()}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <EntityLoginCard entity={activeEntity} />
        </div>

        {/* Footer */}
        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-muted)]">
          <span>Klinik Hospital Information Management Suite</span>
          <span className="font-mono">Ctrl+K Quick Search Inside Portal</span>
        </footer>
      </main>
    </div>
  );
}
