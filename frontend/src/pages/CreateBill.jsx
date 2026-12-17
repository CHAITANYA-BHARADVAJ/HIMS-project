import React, { useState, useEffect, useRef, useId, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  CLINICAL_EASE,
  CLINICAL_EXIT_EASE,
  getRowRevealProps,
} from '../utils/motionTokens';
import {
  createInvoice,
  addInvoiceItems,
  issueInvoice,
  getInvoiceById,
  getPatientById,
  getPatientByUhid,
  searchPatients,
  getErrorMessage,
} from '../api/billApi';
import { useToast } from '../components/common/Toast';
import { PageTransition } from '../components/common/Animations';
import CatalogAutocomplete from '../components/CatalogAutocomplete';
import UnbilledChargesPanel from '../components/UnbilledChargesPanel';
import { fetchLiveCatalog, getPopularQuickItems } from '../data/catalog';
import { dispatchBillViaWhatsApp } from '../utils/whatsappUtils';
import {
  computeInvoiceSummaryPaise,
  getClinicDateKey,
  getPatientName,
  getPatientUhid,
  isValidUuid,
  toPaise,
} from '../utils/invoiceHelpers';
import {
  Plus,
  Minus,
  Trash2,
  ArrowLeft,
  Save,
  CheckCircle2,
  AlertCircle,
  Search,
  User,
  Calendar,
  Check,
  Tag,
  X,
  Zap,
  MessageSquare,
  Receipt,
} from 'lucide-react';

const CHARGE_TYPES = [
  { value: 'consultation', label: 'Consultation', dot: 'bg-teal-600' },
  { value: 'lab', label: 'Lab Test', dot: 'bg-indigo-600' },
  { value: 'pharmacy', label: 'Pharmacy', dot: 'bg-emerald-600' },
  { value: 'procedure', label: 'Procedure', dot: 'bg-amber-600' },
  { value: 'misc', label: 'Miscellaneous', dot: 'bg-slate-500' },
];

const CHIP_DOTS = {
  consultation: 'bg-teal-600',
  lab: 'bg-indigo-600',
  pharmacy: 'bg-emerald-600',
  procedure: 'bg-amber-600',
  misc: 'bg-slate-500',
};

let rowCounter = 1;
function makeRowId() {
  rowCounter += 1;
  return `row-${Date.now()}-${rowCounter}`;
}

export default function CreateBill() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const shouldReduceMotion = useReducedMotion();
  const rowMotion = getRowRevealProps(shouldReduceMotion);
  const preselectedPatientId = searchParams.get('patientId') || '';
  const preselectedPatientUhid = searchParams.get('uhid') || searchParams.get('patientUhid') || '';

  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientSearchQuery, setPatientSearchQuery] = useState('');
  const [quickPatients, setQuickPatients] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [patientSearchError, setPatientSearchError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [patientHighlightIdx, setPatientHighlightIdx] = useState(-1);

  const searchContainerRef = useRef(null);
  const autoSyncedPatientRef = useRef('');
  const itemsCountRef = useRef(0);
  const patientListboxId = useId();

  const [quickItems, setQuickItems] = useState(() => getPopularQuickItems());

  const [visitDate, setVisitDate] = useState(() => getClinicDateKey(new Date(), 'Asia/Kolkata'));
  const [discountAmount, setDiscountAmount] = useState('0');
  const [taxAmount, setTaxAmount] = useState('0');
  const [autoWhatsApp, setAutoWhatsApp] = useState(false);

  const [items, setItems] = useState([]);
  itemsCountRef.current = items.length;
  const [showAdjustments, setShowAdjustments] = useState(false);

  const [createdDraftId, setCreatedDraftId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchLiveCatalog().then(({ items: liveItems, isLive }) => {
      if (!active) return;
      if (liveItems?.length) {
        setQuickItems(getPopularQuickItems(liveItems, isLive));
      }
    });

    if (isValidUuid(preselectedPatientId)) {
      getPatientById(preselectedPatientId)
        .then((patient) => {
          if (active && patient?.id) {
            setSelectedPatient(patient);
          }
        })
        .catch(() => {});
    } else if (preselectedPatientUhid.trim()) {
      getPatientByUhid(preselectedPatientUhid.trim())
        .then((patient) => {
          if (active && patient?.id) {
            setSelectedPatient(patient);
          }
        })
        .catch(() => {});
    }

    searchPatients('', 1, 5)
      .then((res) => {
        if (!active) return;
        const list = res.patients || [];
        setQuickPatients(list.slice(0, 3));
        setSearchResults((prev) => (prev.length === 0 ? list : prev));
      })
      .catch((err) => {
        if (active) {
          setPatientSearchError(getErrorMessage(err));
        }
      });

    return () => {
      active = false;
    };
  }, [preselectedPatientId, preselectedPatientUhid]);

  useEffect(() => {
    const hasCustomContent = Boolean(selectedPatient) || items.length > 0;
    if (!hasCustomContent || createdDraftId) return;

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [selectedPatient, items.length, createdDraftId]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setShowSearchDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = patientSearchQuery.trim();
    if (!trimmed) {
      setSearchResults(quickPatients);
      setPatientSearchError('');
      setPatientHighlightIdx(-1);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        setPatientSearchError('');
        const res = await searchPatients(trimmed, 1, 8);
        if (!cancelled) {
          setSearchResults(res.patients || []);
          setPatientHighlightIdx(-1);
        }
      } catch (e) {
        if (!cancelled) {
          setSearchResults([]);
          setPatientSearchError(getErrorMessage(e));
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [patientSearchQuery, quickPatients]);

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        _key: makeRowId(),
        charge_type: 'lab',
        description: '',
        quantity: 1,
        unit_price: 0,
        source_id: '',
      },
    ]);
  };

  const addCatalogItem = (template) => {
    const desc = String(template.description || template.name || '').trim();
    const price = template.unit_price !== undefined ? Number(template.unit_price) : Number(template.price || 0);
    const qtyToAdd = Math.max(1, parseInt(template.quantity, 10) || 1);
    const tplSourceId = template.source_id || '';

    setItems((prev) => {
      const existingIdx = prev.findIndex((it) => {
        if (tplSourceId && it.source_id && String(it.source_id) === String(tplSourceId)) return true;
        return (
          it.charge_type === template.charge_type &&
          String(it.description || '').trim().toLowerCase() === desc.toLowerCase() &&
          Number(it.unit_price || 0) === price
        );
      });

      if (existingIdx !== -1) {
        return prev.map((it, idx) =>
          idx === existingIdx
            ? { ...it, quantity: (parseInt(it.quantity, 10) || 1) + qtyToAdd }
            : it
        );
      }

      return [
        ...prev,
        {
          _key: makeRowId(),
          charge_type: template.charge_type,
          description: desc,
          quantity: qtyToAdd,
          unit_price: price,
          source_id: tplSourceId,
        },
      ];
    });
    toast.info(`Added ${desc} (×${qtyToAdd}) to invoice.`);
  };

  const addAllSuggestions = useCallback(
    (suggestionsList) => {
      if (!Array.isArray(suggestionsList) || suggestionsList.length === 0) return;
      let addedCount = 0;
      setItems((prev) => {
        const existingSourceIds = new Set(prev.map((it) => it.source_id).filter(Boolean));
        const toAppend = suggestionsList
          .filter((s) => !s.source_id || !existingSourceIds.has(s.source_id))
          .map((template) => ({
            _key: makeRowId(),
            charge_type: template.charge_type,
            description: template.description || template.name,
            quantity: Math.max(1, parseInt(template.quantity, 10) || 1),
            unit_price: template.unit_price !== undefined ? template.unit_price : template.price,
            source_id: template.source_id || '',
          }));
        addedCount = toAppend.length;
        return toAppend.length > 0 ? [...prev, ...toAppend] : prev;
      });
      if (addedCount > 0) {
        toast.success(`Imported ${addedCount} unbilled encounter charge(s).`, 'Charges Imported');
      } else {
        toast.info('All pending encounter charges are already in this invoice.');
      }
    },
    [toast]
  );

  const handleUnbilledLoaded = useCallback(
    (loadedSuggestions, pid) => {
      if (!pid || !Array.isArray(loadedSuggestions) || loadedSuggestions.length === 0) return;
      if (autoSyncedPatientRef.current === pid) return;
      autoSyncedPatientRef.current = pid;

      if (itemsCountRef.current > 0) return;

      setItems((prev) => {
        if (prev.length > 0) return prev;
        return loadedSuggestions.map((template) => ({
          _key: makeRowId(),
          charge_type: template.charge_type,
          description: template.description || template.name,
          quantity: Math.max(1, parseInt(template.quantity, 10) || 1),
          unit_price: template.unit_price !== undefined ? template.unit_price : template.price,
          source_id: template.source_id || '',
        }));
      });
      toast.info(
        `Auto-synced ${loadedSuggestions.length} pending doctor/lab/pharmacy charge(s) into this invoice.`,
        'Synced from Encounter'
      );
    },
    [toast]
  );

  const addedSourceIds = useMemo(
    () => items.map((it) => it.source_id).filter(Boolean),
    [items]
  );

  const removeItem = (keyToRemove) => {
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((it) => it._key !== keyToRemove)));
  };

  const updateItem = (keyToUpdate, field, value) => {
    setItems((prev) =>
      prev.map((it) => (it._key === keyToUpdate ? { ...it, [field]: value } : it))
    );
  };

  const updateItemFields = (keyToUpdate, patch) => {
    setItems((prev) =>
      prev.map((it) => (it._key === keyToUpdate ? { ...it, ...patch } : it))
    );
  };

  const stepQuantity = (keyToUpdate, delta) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it._key !== keyToUpdate) return it;
        const cur = parseInt(it.quantity, 10) || 1;
        return { ...it, quantity: Math.max(1, cur + delta) };
      })
    );
  };

  const {
    subtotal,
    discountAmount: numDiscount,
    taxAmount: numTax,
    netPaise,
    grandTotal,
  } = computeInvoiceSummaryPaise({
    items,
    discountAmount,
    taxAmount,
  });

  const handleSelectPatient = (p) => {
    if (selectedPatient?.id !== p?.id) {
      autoSyncedPatientRef.current = '';
      setItems([]);
    }
    setSelectedPatient(p);
    setShowSearchDropdown(false);
    setPatientSearchQuery('');
    setPatientHighlightIdx(-1);
    setError('');
  };

  const handlePatientKeyDown = (e) => {
    if (e.key === 'Escape') {
      setShowSearchDropdown(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setShowSearchDropdown(true);
      if (searchResults.length > 0) {
        setPatientHighlightIdx((prev) => (prev + 1) % searchResults.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (searchResults.length > 0) {
        setPatientHighlightIdx((prev) => (prev <= 0 ? searchResults.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter' && showSearchDropdown && patientHighlightIdx >= 0 && searchResults[patientHighlightIdx]) {
      e.preventDefault();
      handleSelectPatient(searchResults[patientHighlightIdx]);
    }
  };

  const handleSubmit = async (issueImmediately = false) => {
    setError('');

    const runAutoWhatsApp = (invoiceObj, fallbackItemsList) => {
      if (!autoWhatsApp || !invoiceObj) return;
      const invForWhatsApp = {
        ...invoiceObj,
        visit_date: invoiceObj.visit_date || visitDate,
        total_amount: invoiceObj.total_amount ?? grandTotal,
        paid: invoiceObj.paid ?? 0,
        balance_due: invoiceObj.balance_due ?? invoiceObj.total_amount ?? grandTotal,
        status: invoiceObj.status || 'issued',
        patient: invoiceObj.patient || selectedPatient,
        line_items: invoiceObj.line_items || fallbackItemsList,
      };
      const waResult = dispatchBillViaWhatsApp(invForWhatsApp, true);
      if (!waResult.success) {
        toast.warning('Invoice issued, but patient has no phone number saved for WhatsApp dispatch.');
      } else if (!waResult.popupOpened) {
        toast.info('Invoice issued. Browser blocked WhatsApp pop-up — use "Send via WhatsApp" on the invoice screen.');
      } else {
        toast.info(`WhatsApp invoice dispatched (+${waResult.phone}).`, 'WhatsApp Ready');
      }
    };

    if (createdDraftId && issueImmediately) {
      setLoading(true);
      try {
        const issueRes = await issueInvoice(createdDraftId);
        const issuedInvoice = issueRes?.id
          ? issueRes
          : await getInvoiceById(createdDraftId).catch(() => ({ id: createdDraftId }));
        toast.success('Invoice issued successfully! Ready for cashier payment.', 'Invoice Issued');
        runAutoWhatsApp(issuedInvoice, items);
        navigate(`/bills/${createdDraftId}?collect=1`);
      } catch (err) {
        const msg = getErrorMessage(err);
        setError(msg);
        toast.error(msg, 'Issue Failed');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!selectedPatient?.id) {
      const msg = 'Please select a registered patient (by name or UHID) before creating an invoice.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    if (!visitDate) {
      const msg = 'Please select a valid visit date.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    if (items.length === 0) {
      const msg = 'At least one line item is required.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!it.description.trim()) {
        const msg = `Line item #${i + 1} requires a description.`;
        setError(msg);
        toast.warning(msg);
        return;
      }
      const parsedQty = Number(it.quantity);
      if (!Number.isInteger(parsedQty) || parsedQty < 1) {
        const msg = `Line item #${i + 1} quantity must be a whole number of at least 1.`;
        setError(msg);
        toast.warning(msg);
        return;
      }
      const parsedPrice = parseFloat(it.unit_price);
      if (isNaN(parsedPrice) || parsedPrice < 0) {
        const msg = `Line item #${i + 1} unit price cannot be negative.`;
        setError(msg);
        toast.warning(msg);
        return;
      }
      const rawSource = typeof it.source_id === 'string' ? it.source_id.trim() : '';
      if (rawSource && !isValidUuid(rawSource)) {
        const msg = `Line item #${i + 1} source reference must be a valid UUID or left blank.`;
        setError(msg);
        toast.warning(msg);
        return;
      }
    }

    const rawDiscount = parseFloat(discountAmount || '0');
    const rawTax = parseFloat(taxAmount || '0');
    if (isNaN(rawDiscount) || rawDiscount < 0 || isNaN(rawTax) || rawTax < 0) {
      const msg = 'Discount and tax amounts cannot be negative.';
      setError(msg);
      toast.warning(msg);
      return;
    }

    if (netPaise < 0 || toPaise(numDiscount) > toPaise(subtotal)) {
      const msg = `Discount (₹${numDiscount.toFixed(2)}) cannot exceed the items subtotal (₹${subtotal.toFixed(2)}).`;
      setError(msg);
      toast.warning(msg);
      return;
    }

    setLoading(true);
    let activeInvoiceId = null;

    try {
      const cleanItems = items.map((it) => {
        const src = it.source_id?.trim();
        return {
          charge_type: it.charge_type,
          description: it.description.trim(),
          quantity: parseInt(it.quantity, 10) || 1,
          unit_price: parseFloat(it.unit_price) || 0,
          ...(src ? { source_id: src } : {}),
        };
      });

      const payload = {
        patient_id: selectedPatient.id,
        visit_date: visitDate,
        discount_amount: numDiscount,
        tax_amount: numTax,
        line_items: cleanItems,
      };

      const res = await createInvoice(payload);
      activeInvoiceId = res.id;
      setCreatedDraftId(activeInvoiceId);

      // Only fall back to addInvoiceItems if the DB actually has 0 items persisted
      if (!Array.isArray(res.line_items) && cleanItems.length > 0) {
        const persisted = await getInvoiceById(activeInvoiceId).catch(() => null);
        if (persisted && Array.isArray(persisted.line_items) && persisted.line_items.length === 0) {
          await addInvoiceItems(activeInvoiceId, cleanItems);
        }
      } else if (Array.isArray(res.line_items) && res.line_items.length === 0 && cleanItems.length > 0) {
        await addInvoiceItems(activeInvoiceId, cleanItems);
      }

      if (issueImmediately) {
        const issueRes = await issueInvoice(activeInvoiceId);
        const issuedInvoice = issueRes?.id
          ? issueRes
          : await getInvoiceById(activeInvoiceId).catch(() => res);
        toast.success('Invoice created and issued successfully! Ready for cashier payment.', 'Invoice Issued');
        runAutoWhatsApp(issuedInvoice, cleanItems);
      } else {
        toast.success('Draft invoice saved.', 'Draft Created');
      }

      navigate(`/bills/${activeInvoiceId}${issueImmediately ? '?collect=1' : ''}`);
    } catch (err) {
      const msg = getErrorMessage(err);
      if (activeInvoiceId) {
        setError(`Draft #${activeInvoiceId.slice(0, 8)} was saved, but issuing failed: ${msg}`);
        toast.error(`Draft saved, but issue failed: ${msg}`, 'Issue Error');
      } else {
        setError(msg);
        toast.error(msg, 'Creation Failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Compact Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/bills')}
            aria-label="Back to invoices directory"
            className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Create invoice
            </h1>
            <p className="text-xs text-slate-500">
              Assign a registered patient, add encounter charges, and issue for settlement
            </p>
          </div>
        </div>

        <span className="px-3 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-bold font-mono tabular-nums">
          {items.length} {items.length === 1 ? 'item' : 'items'} • ₹{grandTotal.toFixed(2)}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 text-red-900 text-xs rounded-2xl flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {createdDraftId && (
            <Link
              to={`/bills/${createdDraftId}`}
              className="px-3 py-1.5 bg-red-700 text-white rounded-lg font-bold hover:bg-red-800"
            >
              Open Saved Draft
            </Link>
          )}
        </div>
      )}

      {/* Patient & Visit Context */}
        <section className="card-surface rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <User className="w-4 h-4 text-slate-500" aria-hidden="true" />
            Patient and visit
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-4">
          <div className="relative" ref={searchContainerRef}>
            <label htmlFor="patient-search-input" className="block text-sm font-medium text-slate-800 mb-1.5">
              Patient (UHID, name, or phone) <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="patient-search-input"
                type="text"
                role="combobox"
                aria-expanded={showSearchDropdown}
                aria-controls={patientListboxId}
                aria-activedescendant={
                  showSearchDropdown && patientHighlightIdx >= 0
                    ? `${patientListboxId}-opt-${patientHighlightIdx}`
                    : undefined
                }
                aria-autocomplete="list"
                placeholder={
                  selectedPatient
                    ? `${getPatientName(selectedPatient)} (${getPatientUhid(selectedPatient)}) — search to change`
                    : 'Search registered patient by name, UHID, or phone...'
                }
                value={patientSearchQuery}
                onFocus={() => setShowSearchDropdown(true)}
                onKeyDown={handlePatientKeyDown}
                onChange={(e) => {
                  setPatientSearchQuery(e.target.value);
                  setShowSearchDropdown(true);
                }}
                className="field-control w-full pl-9 pr-9 py-2.5"
              />
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              {patientSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPatientSearchQuery('')}
                  aria-label="Clear patient search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200/70"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <AnimatePresence>
              {showSearchDropdown && (
                <motion.div
                  id={patientListboxId}
                  role="listbox"
                  aria-label="Patient search results"
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0, transition: { duration: 0.08 } }
                      : { opacity: 0, y: -4, transition: { duration: 0.1, ease: CLINICAL_EXIT_EASE } }
                  }
                  transition={{ duration: shouldReduceMotion ? 0.1 : 0.14, ease: CLINICAL_EASE }}
                  className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto max-h-64"
                >
                  <div className="sticky top-0 z-10 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border-b flex justify-between items-center">
                    <span>{patientSearchQuery.trim() ? 'Matching Patients' : 'Recent / Registered Patients'}</span>
                    {isSearching && <span className="text-teal-700 font-semibold normal-case">Searching…</span>}
                  </div>

                  {patientSearchError ? (
                    <div className="p-3 text-xs text-red-700 bg-red-50">{patientSearchError}</div>
                  ) : searchResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-600">
                      No matching patients found for &ldquo;{patientSearchQuery.trim()}&rdquo;.
                    </div>
                  ) : (
                    searchResults.map((p, idx) => (
                      <button
                        key={p.id}
                        id={`${patientListboxId}-opt-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={idx === patientHighlightIdx || selectedPatient?.id === p.id}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setPatientHighlightIdx(idx)}
                        onClick={() => handleSelectPatient(p)}
                        className={`w-full min-h-[44px] text-left p-3 flex items-center justify-between text-xs transition-colors border-b last:border-0 ${
                          idx === patientHighlightIdx ? 'bg-teal-50' : 'hover:bg-teal-50/70'
                        }`}
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            {p.first_name} {p.last_name}
                          </p>
                          <p className="text-[11px] text-slate-600 font-mono">
                            UHID: {p.uhid} {p.phone ? `• Phone: ${p.phone}` : ''}
                          </p>
                        </div>
                        {selectedPatient?.id === p.id && (
                          <Check className="w-4 h-4 text-teal-700" aria-hidden="true" />
                        )}
                      </button>
                    ))
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div>
            <label htmlFor="invoice-visit-date" className="block text-sm font-medium text-slate-800 mb-1.5">
              Visit Date <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="invoice-visit-date"
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="field-control w-full pl-9 pr-4 py-2.5 font-mono"
              />
              <Calendar className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            </div>
          </div>
        </div>

        {selectedPatient ? (
          <div className="p-3.5 bg-teal-50/80 border border-teal-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-teal-950">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                {selectedPatient.first_name?.[0] || 'P'}
                {selectedPatient.last_name?.[0] || ''}
              </div>
              <div>
                <p className="font-bold">
                  {getPatientName(selectedPatient)}
                  <span className="ml-2 font-mono text-[11px] font-semibold text-teal-900 bg-teal-100 px-2 py-0.5 rounded">
                    UHID: {getPatientUhid(selectedPatient)}
                  </span>
                </p>
                <p className="text-[11px] text-teal-800 mt-0.5">
                  Phone: {selectedPatient.phone || 'Not recorded'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="px-2.5 py-1 rounded-lg border border-teal-300 bg-white hover:bg-teal-100 text-teal-900 text-[11px] font-bold transition-colors"
              >
                Change
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0" aria-hidden="true" />
            <span>No patient selected yet. Search above or select a quick-pick patient before issuing this invoice.</span>
          </div>
        )}
      </section>

      {/* Main Sticky 8/4 Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left (8 cols): Unbilled Sync + Quick Chips + Line Items Table */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {selectedPatient?.id && (
            <UnbilledChargesPanel
              patientId={selectedPatient.id}
              alreadyAddedSourceIds={addedSourceIds}
              onAddCharge={addCatalogItem}
              onAddAll={addAllSuggestions}
              onLoaded={handleUnbilledLoaded}
              disabled={loading || Boolean(createdDraftId)}
            />
          )}
          {/* 1-Click Catalog Quick-Add Toolbar */}
          <section className="border-b border-slate-200 pb-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Quick add charges
              </h2>
              <span className="text-[11px] text-slate-600 font-medium">1-click add to ledger</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {quickItems.slice(0, 4).map((item) => (
                <button
                  key={`${item.charge_type}-${item.source_id || item.name}`}
                  type="button"
                  onClick={() => addCatalogItem(item)}
                  className="inline-flex min-h-10 items-center gap-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg text-sm font-medium transition-colors"
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${CHIP_DOTS[item.charge_type] || 'bg-slate-400'}`}
                  />
                  <span>{item.name}</span>
                  <span className="font-mono text-teal-800 font-bold tabular-nums">
                    ₹{(Number(item.price) || 0).toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Line Items Section */}
          <section className="card-surface rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  Charges ({items.length})
                </h2>
                <p className="text-xs text-slate-600">
                Search a common charge above or add a custom charge.
                </p>
              </div>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 rounded-xl text-xs font-bold transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add custom charge
              </button>
            </div>

          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
              <p className="font-semibold text-slate-800">No charges added</p>
              <p className="mt-1 text-sm text-slate-600">Choose a common charge above, or add a custom charge.</p>
            </div>
          ) : <>
          <div className="space-y-3 md:hidden">
            <AnimatePresence initial={false}>
            {items.map((item, idx) => {
              const total = (Math.max(1, parseInt(item.quantity, 10) || 1) * Math.max(0, parseFloat(item.unit_price) || 0));
              return <motion.div key={item._key} {...rowMotion} className="rounded-xl border border-slate-200 p-3 space-y-3">
                <div className="flex justify-between text-sm"><strong>Charge {idx + 1}</strong><strong className="text-teal-800">₹{total.toFixed(2)}</strong></div>
                <select aria-label={`Charge ${idx + 1} type`} value={item.charge_type} onChange={(e) => updateItem(item._key, 'charge_type', e.target.value)} className="w-full min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{CHARGE_TYPES.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}</select>
                <CatalogAutocomplete value={item.description} chargeType={item.charge_type} ariaLabel={`Charge ${idx + 1} description`} onChange={(value) => updateItem(item._key, 'description', value)} onSelect={(cat) => updateItemFields(item._key, { description: cat.name, charge_type: cat.charge_type || item.charge_type, unit_price: cat.unit_price ?? item.unit_price, source_id: cat.source_id || cat.id || item.source_id })} placeholder="Search charges" />
                <div className="grid grid-cols-2 gap-3"><label className="text-sm">Quantity<input type="number" min="1" value={item.quantity} onChange={(e) => updateItem(item._key, 'quantity', e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-slate-300 px-3" /></label><label className="text-sm">Unit price<input type="number" min="0" step="0.5" value={item.unit_price} onChange={(e) => updateItem(item._key, 'unit_price', e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-slate-300 px-3" /></label></div>
                <button type="button" disabled={items.length === 1} onClick={() => removeItem(item._key)} className="min-h-11 w-full rounded-lg border border-red-200 text-red-700 disabled:opacity-40">Remove charge</button>
              </motion.div>;
            })}
            </AnimatePresence>
          </div>
          <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <caption className="sr-only">Invoice line items</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-slate-700 font-semibold text-xs">
                    <th scope="col" className="py-3 px-2 w-32">Charge Type</th>
                    <th scope="col" className="py-3 px-2 min-w-[210px]">Description / Service</th>
                    <th scope="col" className="py-3 px-2 w-24">Qty</th>
                    <th scope="col" className="py-3 px-2 w-24">Unit Price (₹)</th>
                    <th scope="col" className="py-3 px-2 w-24 text-right">Line Total (₹)</th>
                    <th scope="col" className="py-3 px-2 w-10 text-center">
                      <span className="sr-only">Remove row</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <AnimatePresence initial={false}>
                  {items.map((item, idx) => {
                    const lineTotal =
                      Math.max(0, parseInt(item.quantity, 10) || 0) * Math.max(0, parseFloat(item.unit_price) || 0);
                    return (
                      <motion.tr key={item._key} {...rowMotion} className="hover:bg-slate-50/70 align-middle">
                        <td className="py-3 px-2">
                          <select
                            aria-label={`Line item ${idx + 1} charge type`}
                            value={item.charge_type}
                            onChange={(e) => updateItem(item._key, 'charge_type', e.target.value)}
                            className="field-control w-full px-2 text-sm font-medium"
                          >
                            {CHARGE_TYPES.map((ct) => (
                              <option key={ct.value} value={ct.value}>
                                {ct.label}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-2">
                          <CatalogAutocomplete
                            value={item.description}
                            chargeType={item.charge_type}
                            ariaLabel={`Line item ${idx + 1} description`}
                            onChange={(val) => updateItem(item._key, 'description', val)}
                            onSelect={(cat) => {
                              updateItemFields(item._key, {
                                description: cat.name,
                                charge_type: cat.charge_type || item.charge_type,
                                unit_price: cat.unit_price !== undefined ? cat.unit_price : item.unit_price,
                                source_id: cat.source_id || cat.id || item.source_id,
                              });
                            }}
                            placeholder="Search medicines, lab tests, consults..."
                          />
                        </td>

                        <td className="py-3 px-2">
                          <div className="inline-flex items-center border border-slate-200 rounded-xl bg-slate-50 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => stepQuantity(item._key, -1)}
                              aria-label={`Decrease item ${idx + 1} quantity`}
                              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
                            >
                              <Minus className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              aria-label={`Line item ${idx + 1} quantity`}
                              value={item.quantity}
                              onChange={(e) => updateItem(item._key, 'quantity', e.target.value)}
                               className="w-10 py-1.5 text-sm text-center bg-transparent font-mono tabular-nums font-semibold text-slate-900 focus:bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => stepQuantity(item._key, 1)}
                              aria-label={`Increase item ${idx + 1} quantity`}
                              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-2">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            aria-label={`Line item ${idx + 1} unit price`}
                            value={item.unit_price}
                            onChange={(e) => updateItem(item._key, 'unit_price', e.target.value)}
                            className="field-control w-full px-2.5 py-2 text-right font-mono tabular-nums"
                          />
                        </td>

                        <td className="py-3 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                          ₹{lineTotal.toFixed(2)}
                        </td>

                        <td className="py-3 px-2 text-center">
                          <button
                            type="button"
                            disabled={items.length === 1}
                            onClick={() => removeItem(item._key)}
                            aria-label={`Remove line item ${idx + 1}`}
                            className="p-2 text-slate-500 hover:text-red-600 disabled:opacity-30 transition-colors rounded-lg hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </motion.tr>
                    );
                  })}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          </>}
          </section>
        </div>

        {/* Right (4 cols): Sticky Invoice Summary Rail */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6 space-y-4">
          <div className="card-surface rounded-xl overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 p-5">
              <div className="flex items-center justify-between text-sm text-slate-600 mb-1">
                <span className="font-medium flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                  Invoice total
                </span>
                <span className="font-mono text-[11px]">{visitDate}</span>
              </div>
              <p className="text-2xl font-semibold text-slate-950 font-mono tabular-nums mt-2">
                ₹{grandTotal.toFixed(2)}
              </p>
              <p className="text-xs text-slate-600 mt-1 truncate">
                {selectedPatient
                  ? `${getPatientName(selectedPatient)} • ${getPatientUhid(selectedPatient)}`
                  : 'Select a patient to issue'}
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-700">
                  <span>Subtotal ({items.length} {items.length === 1 ? 'item' : 'items'})</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">₹{subtotal.toFixed(2)}</span>
                </div>

                <button type="button" onClick={() => setShowAdjustments((open) => !open)} aria-expanded={showAdjustments} className="text-sm font-semibold text-teal-800 hover:underline">
                  {showAdjustments ? 'Hide discount and tax' : 'Add discount or tax'}
                </button>
                {showAdjustments && <>
                <div className="flex items-center justify-between text-slate-700 gap-2">
                  <label htmlFor="invoice-discount">Discount (₹)</label>
                  <input
                    id="invoice-discount"
                    type="number"
                    min="0"
                    step="5"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-28 px-2.5 py-1.5 text-right text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  />
                </div>

                <div className="flex items-center justify-between text-slate-700 gap-2">
                  <label htmlFor="invoice-tax">Tax / GST (₹)</label>
                  <input
                    id="invoice-tax"
                    type="number"
                    min="0"
                    step="5"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(e.target.value)}
                    className="w-28 px-2.5 py-1.5 text-right text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  />
                </div>
                </>}

                <div className="pt-2.5 border-t border-slate-200 flex justify-between items-center text-sm font-semibold text-slate-900">
                  <span>Amount due</span>
                  <span className="text-slate-950 font-mono tabular-nums text-base">
                    ₹{grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm text-slate-800 font-medium p-3 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                <input
                  type="checkbox"
                  checked={autoWhatsApp}
                  onChange={(e) => setAutoWhatsApp(e.target.checked)}
                  className="rounded text-teal-700 focus:ring-teal-600 w-4 h-4 cursor-pointer"
                />
                <MessageSquare className="w-4 h-4 text-slate-500 flex-shrink-0" aria-hidden="true" />
                <span>Send payment link via WhatsApp upon issue</span>
              </label>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSubmit(true)}
                  className="w-full min-h-11 py-3 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                   <span>Issue and collect payment</span>
                </button>

                <button
                  type="button"
                  disabled={loading || Boolean(createdDraftId)}
                  onClick={() => handleSubmit(false)}
                  className="w-full min-h-11 py-2.5 px-4 border border-slate-300 rounded-lg text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-slate-600" aria-hidden="true" />
                  <span>Save draft</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </PageTransition>
  );
}
