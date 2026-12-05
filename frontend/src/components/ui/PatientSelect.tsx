import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MagnifyingGlass, User, X } from '@phosphor-icons/react';
import { patientService } from '@/services/hims';
import { searchPatients } from '@/lib/patientSearch';
import { Patient } from '@/types/hims';
import { calculateAge, fullPatientName } from '@/lib/format';
import { Badge } from './Badge';

interface PatientSelectProps {
  value: string;
  selectedPatient?: Patient | null;
  onChange: (patientId: string, patient: Patient | null) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function PatientSelect({
  value,
  selectedPatient,
  onChange,
  disabled = false,
  placeholder = 'Name, UHID (HIMS-...), or phone...',
}: PatientSelectProps) {
  const [searchText, setSearchText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(searchText.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchText]);

  const { data: fetchedPatients = [], isFetching, isError } = useQuery({
    queryKey: ['patient-picker', debounced],
    queryFn: async () => (await searchPatients({ query: debounced, limit: 15 })).patients,
    enabled: open || (!selectedPatient && Boolean(value)),
  });

  // Resolve patient details if only UUID is passed via URL query/preselection
  const { data: resolvedPatient, isError: resolveError } = useQuery({
    queryKey: ['patient-by-id', value],
    queryFn: async () => (await patientService.getById(value)).data,
    enabled: Boolean(value) && !selectedPatient,
  });

  const activePatient = selectedPatient || resolvedPatient || null;

  if (value && activePatient) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
            <User className="h-3.5 w-3.5" weight="bold" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                {fullPatientName(activePatient)}
              </span>
              <Badge tone="teal" mono>
                {activePatient.uhid}
              </Badge>
            </div>
            <p className="truncate text-xs text-[var(--text-secondary)] tabular-nums">
              {activePatient.phone} · {calculateAge(activePatient.date_of_birth)}
              {activePatient.blood_group ? ` · ${activePatient.blood_group}` : ''}
            </p>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('', null);
              setSearchText('');
              setOpen(true);
            }}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Clear selected patient"
          >
            <X className="h-3.5 w-3.5" weight="bold" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="relative">
        <MagnifyingGlass
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
          weight="bold"
        />
        <input
          type="text"
          disabled={disabled}
          value={searchText}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setSearchText(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute left-0 right-0 top-10 z-30 max-h-64 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm">
            {isFetching ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)]">Searching patients...</div>
            ) : isError ? (
              <div className="px-3 py-3 text-xs text-rose-600 dark:text-rose-400">
                Unable to load patients from backend.
              </div>
            ) : fetchedPatients.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)]">
                No matching active patients found.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {fetchedPatients.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(p.id, p);
                        setOpen(false);
                        setSearchText('');
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {fullPatientName(p)}
                        </p>
                        <p className="truncate text-xs text-[var(--text-secondary)] tabular-nums">
                          {p.phone} · {calculateAge(p.date_of_birth)}
                        </p>
                      </div>
                      <Badge tone="neutral" mono>
                        {p.uhid}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      {resolveError && value && !activePatient && (
        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
          Selected patient record ({value.slice(0, 8)}...) could not be loaded.
        </p>
      )}
    </div>
  );
}
