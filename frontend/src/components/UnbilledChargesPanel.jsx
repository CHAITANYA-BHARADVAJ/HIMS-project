import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Stethoscope,
  FlaskConical,
  Pill,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertTriangle,
  ClipboardList,
} from 'lucide-react';
import { fetchUnbilledChargesForPatient, getErrorMessage } from '../api/billApi';
import { useAuth } from '../context/AuthContext';
import { isValidUuid } from '../utils/invoiceHelpers';

const MODULE_META = {
  clinical: {
    label: 'Clinical',
    icon: Stethoscope,
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  lims: {
    label: 'Lab (LIMS)',
    icon: FlaskConical,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  pharmacy: {
    label: 'Pharmacy',
    icon: Pill,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

export default function UnbilledChargesPanel({
  patientId,
  alreadyAddedSourceIds = [],
  onAddCharge,
  onAddAll,
  onLoaded,
  disabled = false,
  title = 'Unbilled Clinical, Lab & Pharmacy Charges',
}) {
  const { role } = useAuth();
  const [suggestions, setSuggestions] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSuggestions = useCallback(async () => {
    if (!isValidUuid(patientId)) {
      setSuggestions([]);
      setWarnings([]);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetchUnbilledChargesForPatient(patientId, { role });
      const loaded = res.suggestions || [];
      setSuggestions(loaded);
      setWarnings(res.warnings || []);
      onLoaded?.(loaded, patientId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [patientId, role, onLoaded]);

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'hims_synced_rx_billing_v1') {
        loadSuggestions();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadSuggestions]);

  const addedSet = useMemo(() => {
    const s = new Set();
    for (const id of alreadyAddedSourceIds || []) {
      if (id) s.add(String(id).trim().toLowerCase());
    }
    return s;
  }, [alreadyAddedSourceIds]);

  const availableSuggestions = useMemo(
    () =>
      suggestions.filter(
        (item) => !item.source_id || !addedSet.has(String(item.source_id).trim().toLowerCase())
      ),
    [suggestions, addedSet]
  );

  if (!isValidUuid(patientId)) return null;

  return (
    <section
      aria-label="Unbilled encounter charges"
      className="card-surface rounded-xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <ClipboardList className="w-4 h-4 text-teal-700" aria-hidden="true" />
            {title}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Synced from Clinical EMR, LIMS lab orders, and pharmacy dispenses (excluding already-billed items)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {availableSuggestions.length > 1 && onAddAll && (
            <button
              type="button"
              disabled={disabled || loading}
              onClick={() => onAddAll(availableSuggestions)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Import All ({availableSuggestions.length})
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={loadSuggestions}
            aria-label="Refresh unbilled encounter charges"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-700 flex-shrink-0" aria-hidden="true" />
          <span>Could not load {warnings.join(', ')}. Showing remaining modules.</span>
        </div>
      )}

      {error ? (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg">
          {error}
        </div>
      ) : loading ? (
        <div role="status" aria-busy="true" className="space-y-2 py-2">
          <div className="h-11 rounded-lg animate-shimmer" />
          <div className="h-11 rounded-lg animate-shimmer" />
        </div>
      ) : availableSuggestions.length === 0 ? (
        <div className="flex items-center gap-2 p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" aria-hidden="true" />
          <span>No unbilled Clinical, Lab, or Pharmacy encounters pending for this patient.</span>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {availableSuggestions.map((item, idx) => {
            const meta = MODULE_META[item.module] || MODULE_META.clinical;
            const Icon = meta.icon;
            return (
              <li
                key={`${item.module}-${item.source_id || idx}-${idx}`}
                className="p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3" aria-hidden="true" />
                      {meta.label}
                    </span>
                    {item.date && (
                      <span className="font-mono text-[11px] text-slate-500">{item.date}</span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-slate-900 truncate">{item.description}</p>
                  {item.subtitle && <p className="text-[11px] text-slate-600 truncate">{item.subtitle}</p>}
                </div>

                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                    ₹{(Number(item.unit_price || 0) * Math.max(1, parseInt(item.quantity, 10) || 1)).toFixed(2)}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAddCharge(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
