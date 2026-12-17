import { Fragment, useState, useMemo, useEffect, useCallback } from 'react';
import {
  UserPlus,
  Receipt,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
  Search,
} from 'lucide-react';
import { api } from '../../services/api';
import { PortalLayout } from '../common/PortalLayout';
import { StatCard } from '../common/StatCard';
import { StatusBadge } from '../common/StatusBadge';
import { PortalLoadingSkeleton } from '../common/Animations';
import Modal, { ConfirmModal } from '../Modal';
import { useToast } from '../common/Toast';
import QuickWalkInModal from './QuickWalkInModal';
import WalkInKioskView from './WalkInKioskView';
import { toIsoWithTimezone } from '../../utils/himsHelpers';
import './ReceptionistDashboard.css';

const SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
];

const QUEUE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'checked_in', label: 'Checked in' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'completed', label: 'Completed' },
];

function toDateString(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function mondayOf(dateObj) {
  const d = new Date(dateObj);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(dateObj, n) {
  const d = new Date(dateObj);
  d.setDate(d.getDate() + n);
  return d;
}

function formatDayHeader(d) {
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function isSlotPast(dateStr, slot, todayStr) {
  if (!dateStr || dateStr < todayStr) return true;
  if (dateStr > todayStr) return false;
  const now = new Date();
  const [hh, mm] = slot.split(':').map(Number);
  return hh * 60 + mm <= now.getHours() * 60 + now.getMinutes();
}

function RescheduleModal({ isOpen, onClose, appointment, doctors, appointments, todayStr, onSave }) {
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [slot, setSlot] = useState('09:00');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !appointment) return;
    setDoctorId(appointment.doctor_id || doctors[0]?.id || '');
    setDate(appointment.date || todayStr);
    setSlot(appointment.slot || '09:00');
    setError('');
  }, [isOpen, appointment, doctors, todayStr]);

  const takenSlots = useMemo(() => {
    return new Set(
      appointments
        .filter(
          (a) =>
            String(a.id) !== String(appointment?.id) &&
            String(a.doctor_id) === String(doctorId) &&
            a.date === date &&
            a.status !== 'cancelled'
        )
        .map((a) => a.slot)
    );
  }, [appointments, appointment?.id, doctorId, date]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!doctorId) return setError('Please select a doctor.');
    if (isSlotPast(date, slot, todayStr)) {
      return setError('Selected slot has already passed. Pick an upcoming slot.');
    }
    try {
      setSaving(true);
      const scheduled_at = toIsoWithTimezone(`${date}T${slot}:00`);
      const updated = await api.rescheduleAppointment(appointment, scheduled_at, doctorId);
      onSave({ ...appointment, ...updated, date, slot, doctor_id: doctorId });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not reschedule appointment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Reschedule appointment" maxWidth="max-w-lg" closeDisabled={saving}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rs-doc" className="block text-xs font-medium text-slate-700 mb-1">
              Doctor
            </label>
            <select
              id="rs-doc"
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="w-full field-control px-3"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id} disabled={d.is_available === false}>
                  {d.full_name} {d.is_available === false ? '(Off duty)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rs-date" className="block text-xs font-medium text-slate-700 mb-1">
              New date
            </label>
            <input
              id="rs-date"
              type="date"
              min={todayStr}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full field-control px-3"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">New time slot</span>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
            {SLOTS.map((s) => {
              const disabled = takenSlots.has(s) || isSlotPast(date, s, todayStr);
              return (
                <button
                  key={s}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSlot(s)}
                  className={`min-h-[38px] rounded-lg text-xs font-mono font-medium border transition-colors ${
                    slot === s
                      ? 'bg-teal-700 text-white border-teal-700'
                      : disabled
                      ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-teal-50'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn btn-outline"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary"
          >
            {saving ? 'Saving…' : 'Confirm reschedule'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function ReceptionistDashboard({ onLogout, userName, navigate } = {}) {
  const toast = useToast();
  const todayStr = toDateString(new Date());

  const [kioskMode, setKioskMode] = useState(
    () => typeof window !== 'undefined' && window.location.pathname.endsWith('/kiosk')
  );
  const [activeTab, setActiveTab] = useState(
    () => localStorage.getItem('hims_active_tab') || 'queue'
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState(
    () => localStorage.getItem('hims_selected_doc_id') || 'all'
  );

  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyApptId, setBusyApptId] = useState(null);
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [mobileCalDate, setMobileCalDate] = useState(todayStr);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatusFilter, setQueueStatusFilter] = useState('all');
  const [directorySearching, setDirectorySearching] = useState(false);

  // Modals
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickPrefill, setQuickPrefill] = useState({});
  const [selectedCalAppt, setSelectedCalAppt] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [dragOverCell, setDragOverCell] = useState(null);

  const handleDoctorChange = (docId) => {
    setSelectedDoctorId(docId);
    localStorage.setItem('hims_selected_doc_id', docId);
  };

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const [pts, appts, docs, depts] = await Promise.all([
        api.getPatients('', 100),
        api.getAllAppointments(),
        api.getDoctors(),
        api.getDepartments(),
      ]);
      setPatients(pts);
      setAppointments(appts);
      setDoctors(docs);
      setDepartments(depts);

      if (docs.length > 0) {
        const savedDocId = localStorage.getItem('hims_selected_doc_id');
        setSelectedDoctorId((prev) => {
          if (prev === 'all' || (prev && docs.some((d) => String(d.id) === String(prev)))) return prev;
          if (savedDocId === 'all' || (savedDocId && docs.some((d) => String(d.id) === String(savedDocId)))) {
            return savedDocId;
          }
          return 'all';
        });
      }
    } catch (err) {
      if (!silent) {
        setLoadError(err.message || 'Failed to load clinic data.');
        toast.error(err.message || 'Failed to load clinic data.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    localStorage.setItem('hims_active_tab', tab);
    if (tab === 'calendar' || tab === 'queue') {
      loadData({ silent: true });
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live server search in Patient Directory tab
  useEffect(() => {
    if (activeTab !== 'patients') return;
    const q = searchQuery.trim();
    if (!q) return;
    let active = true;
    setDirectorySearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.getPatients(q, 50);
        if (active) {
          setPatients((prev) => {
            const byId = new Map(prev.map((p) => [String(p.id), p]));
            res.forEach((p) => byId.set(String(p.id), p));
            return Array.from(byId.values());
          });
        }
      } catch {
        /* fallback to local filter */
      } finally {
        if (active) setDirectorySearching(false);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, activeTab]);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const todayAppointments = useMemo(() => {
    return appointments
      .filter((a) => a.date === todayStr)
      .sort((a, b) => (a.slot || '').localeCompare(b.slot || ''));
  }, [appointments, todayStr]);

  const filteredTodayAppointments = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return todayAppointments.filter((a) => {
      if (queueStatusFilter !== 'all' && a.status !== queueStatusFilter) return false;
      if (!q) return true;
      const pat = patients.find((p) => String(p.id) === String(a.patient_id));
      const doc = doctors.find((d) => String(d.id) === String(a.doctor_id));
      return `${a.token_number || ''} ${a.slot || ''} ${pat?.full_name || a.patient_name || ''} ${pat?.phone || ''} ${pat?.uhid || ''} ${doc?.full_name || a.doctor_name || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [todayAppointments, queueStatusFilter, queueSearch, patients, doctors]);

  const stats = useMemo(() => {
    return {
      totalPatients: patients.length,
      todayTotal: todayAppointments.filter((a) => a.status !== 'cancelled').length,
      waitingCount: todayAppointments.filter(
        (a) => a.status === 'checked_in' || a.status === 'scheduled'
      ).length,
      completedCount: todayAppointments.filter((a) => a.status === 'completed').length,
    };
  }, [patients, todayAppointments]);

  const filteredPatients = useMemo(() => {
    if (!searchQuery.trim()) return patients;
    const q = searchQuery.toLowerCase();
    return patients.filter((p) =>
      `${p.full_name} ${p.uhid} ${p.phone} ${p.email || ''}`.toLowerCase().includes(q)
    );
  }, [patients, searchQuery]);

  const getPatient = (id, appt = null) => {
    const found = patients.find((p) => String(p.id) === String(id));
    if (found) return found;
    if (appt?.patient) {
      const first = appt.patient.first_name || '';
      const last = appt.patient.last_name || '';
      return {
        ...appt.patient,
        id: String(appt.patient.id || id || ''),
        full_name: appt.patient.full_name || `${first} ${last}`.trim() || appt.patient_name || 'Patient',
      };
    }
    return null;
  };
  const getDoctor = (id, appt = null) => {
    const found = doctors.find((d) => String(d.id) === String(id));
    if (found) return found;
    if (appt?.doctor) {
      return {
        ...appt.doctor,
        id: String(appt.doctor.id || id || ''),
        full_name: appt.doctor.full_name || appt.doctor_name || 'Doctor',
      };
    }
    return null;
  };

  const bucketSlot = (rawSlot) => {
    if (!rawSlot || typeof rawSlot !== 'string') return '';
    if (SLOTS.includes(rawSlot)) return rawSlot;
    const [hhStr, mmStr] = rawSlot.split(':');
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return rawSlot;
    if (hh < 9) return '09:00';
    if (hh === 13) return '12:30';
    if (hh > 16 || (hh === 16 && mm >= 30)) return '16:30';
    const snapped = `${String(hh).padStart(2, '0')}:${mm >= 30 ? '30' : '00'}`;
    return SLOTS.includes(snapped) ? snapped : '09:00';
  };

  const getApptsAt = (date, slot) =>
    appointments.filter(
      (a) =>
        (selectedDoctorId === 'all' || String(a.doctor_id) === String(selectedDoctorId)) &&
        a.date === date &&
        bucketSlot(a.slot) === slot &&
        a.status !== 'cancelled'
    );

  const handleStatusChange = async (appointmentId, newStatus) => {
    setBusyApptId(appointmentId);
    try {
      const updated = await api.updateAppointmentStatus(appointmentId, newStatus);
      setAppointments((prev) =>
        prev.map((a) => (String(a.id) === String(appointmentId) ? { ...a, ...updated } : a))
      );
      loadData({ silent: true });
      toast.success(`Status updated to ${newStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      toast.error(err.message || 'Status update failed.');
    } finally {
      setBusyApptId(null);
    }
  };

  const confirmCancelAppointment = async () => {
    if (!cancelTarget) return;
    const id = cancelTarget.id;
    setBusyApptId(id);
    try {
      await api.cancelAppointment(id);
      setAppointments((prev) =>
        prev.map((a) => (String(a.id) === String(id) ? { ...a, status: 'cancelled' } : a))
      );
      loadData({ silent: true });
      toast.success('Appointment cancelled.');
      setCancelTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to cancel appointment.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleQuickSuccess = ({ patient, appointment }) => {
    if (patient) {
      setPatients((prev) =>
        prev.some((p) => String(p.id) === String(patient.id)) ? prev : [patient, ...prev]
      );
    }
    if (appointment) {
      setAppointments((prev) => {
        const rest = prev.filter((a) => String(a.id) !== String(appointment.id));
        return [appointment, ...rest];
      });
      if (
        selectedDoctorId !== 'all' &&
        appointment.doctor_id &&
        String(selectedDoctorId) !== String(appointment.doctor_id)
      ) {
        handleDoctorChange('all');
      }
      if (appointment.date) {
        const isInVisibleWeek = weekDays.some((d) => toDateString(d) === appointment.date);
        if (!isInVisibleWeek) {
          const bookedDate = new Date(`${appointment.date}T00:00:00`);
          if (!Number.isNaN(bookedDate.getTime())) {
            setWeekStart(mondayOf(bookedDate));
          }
        }
        setMobileCalDate(appointment.date);
      }
    }
    loadData({ silent: true });
    toast.success(
      `Booked ${patient?.full_name || 'patient'} (Token #${appointment?.token_number || '—'})`
    );
  };

  const openQuickModal = (prefill = {}) => {
    setQuickPrefill(prefill);
    setQuickOpen(true);
  };

  const onDrop = async (e, date, slot) => {
    e.preventDefault();
    setDragOverCell(null);
    if (isSlotPast(date, slot, todayStr)) return;
    let payload;
    try {
      payload = JSON.parse(e.dataTransfer.getData('application/json'));
    } catch {
      return;
    }
    if (payload.type === 'appointment') {
      const apptToMove = appointments.find((a) => a.id === payload.id);
      if (!apptToMove) return;
      try {
        const scheduled_at = toIsoWithTimezone(`${date}T${slot}:00`);
        const targetDoctorId =
          selectedDoctorId === 'all' ? apptToMove.doctor_id : selectedDoctorId;
        const updated = await api.rescheduleAppointment(apptToMove, scheduled_at, targetDoctorId);
        setAppointments((prev) =>
          prev.map((a) =>
            String(a.id) === String(payload.id)
              ? { ...a, ...updated, date, slot, doctor_id: targetDoctorId }
              : a
          )
        );
        loadData({ silent: true });
        toast.success(`Moved to ${date} at ${slot}`);
      } catch (err) {
        toast.error(err.message || 'Could not reschedule.');
      }
    }
  };

  if (kioskMode) {
    return (
      <WalkInKioskView
        doctors={doctors}
        departments={departments}
        appointments={appointments}
        todayStr={todayStr}
        onBooked={({ patient, appointment }) => {
          setPatients((prev) => (prev.some((p) => p.id === patient.id) ? prev : [patient, ...prev]));
          setAppointments((prev) => [appointment, ...prev]);
        }}
        onExit={() => setKioskMode(false)}
      />
    );
  }

  const navGroups = [
    {
      label: 'Front desk',
      items: [
        { key: 'queue', label: "Today's queue", mobileLabel: 'Queue', icon: 'clipboard' },
        { key: 'calendar', label: 'OPD calendar', mobileLabel: 'Calendar', icon: 'calendar' },
        { key: 'patients', label: 'Patient directory', mobileLabel: 'Patients', icon: 'users' },
        { key: 'doctors', label: 'Doctor roster', mobileLabel: 'Doctors', icon: 'stethoscope' },
      ],
    },
    {
      label: 'Shortcuts',
      items: [
        {
          key: 'billing-desk',
          label: 'Billing desk',
          icon: 'receipt',
          hideInMobileBar: true,
          onClick: () => navigate?.('/billing'),
        },
      ],
    },
  ];

  const tabMeta = {
    queue: { title: "Today's OPD queue", subtitle: `Arrivals, check-ins, and tokens (${todayStr})` },
    calendar: { title: 'OPD schedule', subtitle: 'Select an open slot to register and book' },
    patients: { title: 'Patient directory', subtitle: 'Search by phone, UHID, or name' },
    doctors: { title: 'Doctor roster', subtitle: 'Current duty status and department availability' },
  }[activeTab] || { title: 'Reception desk', subtitle: '' };

  return (
    <PortalLayout
      portalName="Reception desk"
      roleLabel="Receptionist"
      navGroups={navGroups}
      activeKey={activeTab}
      onSelectNav={handleTabChange}
      user={{ full_name: userName || 'Reception desk' }}
      onLogout={onLogout}
      title={tabMeta.title}
      subtitle={tabMeta.subtitle}
      topbarActions={
        <button
          type="button"
          onClick={() =>
            openQuickModal({
              doctorId: selectedDoctorId !== 'all' ? selectedDoctorId : '',
            })
          }
          className="btn btn-primary btn-xs"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Quick walk-in</span>
        </button>
      }
    >
      {loading && appointments.length === 0 ? (
        <PortalLoadingSkeleton label="Loading clinic schedule" />
      ) : (
        <>
          {/* Unified Hairline Metric Strip */}
          <div className="metric-strip">
            <StatCard label="Registered patients" value={stats.totalPatients} />
            <StatCard label="Today's bookings" value={stats.todayTotal} />
            <StatCard label="Waiting / scheduled" value={stats.waitingCount} />
            <StatCard label="Completed today" value={stats.completedCount} />
          </div>

          {loadError && (
            <div role="alert" className="alert-banner is-err flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button type="button" onClick={loadData} className="btn btn-xs btn-outline">
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
              </button>
            </div>
          )}

          {/* TAB 1: TODAY'S QUEUE */}
          {activeTab === 'queue' && (
            <div className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    Live queue <span className="font-mono text-xs text-slate-500 ml-1">({filteredTodayAppointments.length})</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Check in arrivals, reschedule slots, or open billing.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="Filter today's queue"
                      value={queueSearch}
                      onChange={(e) => setQueueSearch(e.target.value)}
                      placeholder="Token, patient, phone…"
                      className="search-input w-full pl-8 pr-3"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={loadData}
                    className="btn btn-outline btn-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Status filter strip */}
              <div className="px-5 py-2.5 bg-slate-50/70 border-b border-[var(--border)] flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
                <div className="segmented-bar" role="tablist" aria-label="Filter queue by status">
                  {QUEUE_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={queueStatusFilter === f.id}
                      onClick={() => setQueueStatusFilter(f.id)}
                      className={`segmented-tab ${queueStatusFilter === f.id ? 'active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTodayAppointments.length === 0 ? (
                <div className="empty-state space-y-3">
                  <p>
                    {queueSearch || queueStatusFilter !== 'all'
                      ? 'No appointments match your current filter.'
                      : 'No appointments scheduled for today yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (queueSearch || queueStatusFilter !== 'all') {
                        setQueueSearch('');
                        setQueueStatusFilter('all');
                      } else {
                        openQuickModal({});
                      }
                    }}
                    className="btn btn-primary btn-xs"
                  >
                    {queueSearch || queueStatusFilter !== 'all' ? 'Clear filters' : 'Book walk-in'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="table-wrapper desktop-table-only">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>Token</th>
                          <th>Time</th>
                          <th>Patient</th>
                          <th>Doctor</th>
                          <th>Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTodayAppointments.map((appt) => {
                          const pat = getPatient(appt.patient_id, appt);
                          const doc = getDoctor(appt.doctor_id, appt);
                          const isBusy = busyApptId === appt.id;
                          const isDone = appt.status === 'completed' || appt.status === 'cancelled';
                          return (
                            <tr key={appt.id}>
                              <td>
                                <span className="token-pill">#{appt.token_number || '—'}</span>
                              </td>
                              <td className="font-mono font-medium text-slate-800">{appt.slot || '—'}</td>
                              <td>
                                <div className="font-semibold text-slate-900">{pat?.full_name || appt.patient_name || 'Patient'}</div>
                                <div className="text-xs text-slate-500 font-mono">
                                  {pat?.uhid || '—'} {pat?.phone ? `· ${pat.phone}` : ''}
                                </div>
                              </td>
                              <td>
                                <div className="font-medium text-slate-800">{doc?.full_name || appt.doctor_name || 'Doctor'}</div>
                              </td>
                              <td>
                                <StatusBadge status={appt.status} />
                              </td>
                              <td>
                                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                  {appt.status === 'scheduled' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleStatusChange(appt.id, 'checked_in')}
                                      className="btn btn-xs btn-primary"
                                    >
                                      Check in
                                    </button>
                                  )}
                                  {appt.status === 'checked_in' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleStatusChange(appt.id, 'in_progress')}
                                      className="btn btn-xs btn-primary"
                                    >
                                      Start
                                    </button>
                                  )}
                                  {appt.status === 'in_progress' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleStatusChange(appt.id, 'completed')}
                                      className="btn btn-xs btn-primary"
                                    >
                                      Complete
                                    </button>
                                  )}
                                  {!isDone && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setRescheduleTarget(appt)}
                                        className="btn btn-xs btn-outline"
                                      >
                                        Reschedule
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setCancelTarget(appt)}
                                        className="btn btn-xs btn-danger-outline"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  )}
                                  {appt.patient_id && (
                                    <button
                                      type="button"
                                      onClick={() => navigate?.(`/bills/new?patientId=${appt.patient_id}`)}
                                      className="btn btn-xs btn-outline"
                                      title="Create or collect bill for this patient"
                                    >
                                      <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                                      Bill
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card View */}
                  <div className="mobile-card-list p-4">
                    {filteredTodayAppointments.map((appt) => {
                      const pat = getPatient(appt.patient_id, appt);
                      const doc = getDoctor(appt.doctor_id, appt);
                      const isBusy = busyApptId === appt.id;
                      const isDone = appt.status === 'completed' || appt.status === 'cancelled';
                      return (
                        <div key={appt.id} className="mobile-data-card">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="token-pill">#{appt.token_number || '—'}</span>
                              <span className="font-mono text-xs font-semibold text-slate-700">{appt.slot || '—'}</span>
                            </div>
                            <StatusBadge status={appt.status} />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-slate-900">{pat?.full_name || appt.patient_name || 'Patient'}</p>
                            <p className="text-xs text-slate-600">
                              {doc?.full_name || appt.doctor_name || 'Doctor'} · {pat?.phone || pat?.uhid || '—'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap pt-1">
                            {appt.status === 'scheduled' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStatusChange(appt.id, 'checked_in')}
                                className="btn btn-xs btn-primary flex-1"
                              >
                                Check in
                              </button>
                            )}
                            {appt.status === 'checked_in' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStatusChange(appt.id, 'in_progress')}
                                className="btn btn-xs btn-primary flex-1"
                              >
                                Start
                              </button>
                            )}
                            {appt.status === 'in_progress' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStatusChange(appt.id, 'completed')}
                                className="btn btn-xs btn-primary flex-1"
                              >
                                Complete
                              </button>
                            )}
                            {!isDone && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setRescheduleTarget(appt)}
                                className="btn btn-xs btn-outline"
                              >
                                Reschedule
                              </button>
                            )}
                            {appt.patient_id && (
                              <button
                                type="button"
                                onClick={() => navigate?.(`/bills/new?patientId=${appt.patient_id}`)}
                                className="btn btn-xs btn-outline"
                              >
                                <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                                Bill
                              </button>
                            )}
                            {!isDone && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setCancelTarget(appt)}
                                className="btn btn-xs btn-danger-outline"
                                aria-label="Cancel appointment"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: OPD CALENDAR */}
          {activeTab === 'calendar' && (
            <div className="panel-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="cal-doc-select" className="text-xs font-medium text-slate-600">
                    Doctor
                  </label>
                  <select
                    id="cal-doc-select"
                    value={selectedDoctorId}
                    onChange={(e) => handleDoctorChange(e.target.value)}
                    className="field-control px-3 text-sm font-medium"
                  >
                    <option value="all">All doctors</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name} {d.is_available === false ? '(Off duty)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hidden md:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeekStart((w) => addDays(w, -7))}
                    className="btn btn-xs btn-outline"
                    aria-label="Previous week"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekStart(mondayOf(new Date()))}
                    className="btn btn-xs btn-outline"
                  >
                    This week
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekStart((w) => addDays(w, 7))}
                    className="btn btn-xs btn-outline"
                    aria-label="Next week"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-medium text-slate-600 ml-2 font-mono tabular-nums">
                    {formatDayHeader(weekDays[0])} – {formatDayHeader(weekDays[6])}
                  </span>
                </div>
              </div>

              {/* Mobile Day-View Picker (< 768px) */}
              <div className="md:hidden space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileCalDate((d) => toDateString(addDays(new Date(`${d}T00:00:00`), -1)))}
                    className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700"
                    aria-label="Previous day"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    id="mobile-cal-date"
                    aria-label="Calendar day"
                    type="date"
                    value={mobileCalDate}
                    onChange={(e) => setMobileCalDate(e.target.value)}
                    className="flex-1 field-control px-3"
                  />
                  <button
                    type="button"
                    onClick={() => setMobileCalDate((d) => toDateString(addDays(new Date(`${d}T00:00:00`), 1)))}
                    className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700"
                    aria-label="Next day"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileCalDate(todayStr)}
                    className="btn btn-xs btn-outline"
                  >
                    Today
                  </button>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {SLOTS.map((slot) => {
                    const slotAppts = getApptsAt(mobileCalDate, slot);
                    const past = isSlotPast(mobileCalDate, slot, todayStr);
                    return (
                      <div
                        key={slot}
                        className="p-3 bg-white flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="font-mono text-xs font-semibold text-slate-700 w-12 flex-shrink-0">
                            {slot}
                          </span>
                          {slotAppts.length > 0 ? (
                            <div className="min-w-0 flex-1 space-y-1">
                              {slotAppts.map((a) => {
                                const pat = getPatient(a.patient_id, a);
                                return (
                                  <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => setSelectedCalAppt(a)}
                                    className="w-full text-left px-2.5 py-1.5 rounded-md bg-teal-50 border border-teal-200 text-xs font-semibold text-teal-900 truncate"
                                  >
                                    #{a.token_number || '—'} {pat?.full_name || a.patient_name || 'Booked'}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">{past ? 'Past' : 'Open slot'}</span>
                          )}
                        </div>
                        {!past && (
                          <button
                            type="button"
                            onClick={() =>
                              openQuickModal({
                                date: mobileCalDate,
                                slot,
                                doctorId: selectedDoctorId === 'all' ? '' : selectedDoctorId,
                              })
                            }
                            className="btn btn-xs btn-primary flex-shrink-0"
                          >
                            Book
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Desktop 7-Day Grid (>= 768px) */}
              <div className="hidden md:block calendar-grid-container">
                <div className="calendar-grid">
                  <div className="grid-corner">Slot</div>
                  {weekDays.map((d) => {
                    const ds = toDateString(d);
                    return (
                      <div key={ds} className={`grid-day-head ${ds === todayStr ? 'is-today' : ''}`}>
                        <span className="day-name">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                        <span className="day-date">{d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                      </div>
                    );
                  })}

                  {SLOTS.map((slot) => (
                    <Fragment key={slot}>
                      {slot === '14:00' && (
                        <div className="lunch-row">
                          <div className="slot-time">13:00</div>
                          <div className="lunch-banner">Midday break (13:00 – 14:00)</div>
                        </div>
                      )}
                      <div className="time-row">
                        <div className="slot-time">{slot}</div>
                        {weekDays.map((d) => {
                          const ds = toDateString(d);
                          const cellKey = `${ds}|${slot}`;
                          const slotAppts = getApptsAt(ds, slot);
                          const past = isSlotPast(ds, slot, todayStr);
                          return (
                            <div
                              key={cellKey}
                              role="button"
                              tabIndex={past ? -1 : 0}
                              aria-label={`${ds} at ${slot}`}
                              className={`slot-cell ${past ? 'is-past' : 'is-free'} ${
                                dragOverCell === cellKey ? 'is-dragover' : ''
                              }`}
                              onClick={() => {
                                if (!past) {
                                  openQuickModal({
                                    date: ds,
                                    slot,
                                    doctorId: selectedDoctorId === 'all' ? '' : selectedDoctorId,
                                  });
                                }
                              }}
                              onKeyDown={(e) => {
                                if (!past && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  openQuickModal({
                                    date: ds,
                                    slot,
                                    doctorId: selectedDoctorId === 'all' ? '' : selectedDoctorId,
                                  });
                                }
                              }}
                              onDragOver={(e) => {
                                if (!past) {
                                  e.preventDefault();
                                  setDragOverCell(cellKey);
                                }
                              }}
                              onDragLeave={() => setDragOverCell(null)}
                              onDrop={(e) => onDrop(e, ds, slot)}
                            >
                              {slotAppts.length > 0 ? (
                                <div className="slot-appts-stack">
                                  {slotAppts.map((a) => {
                                    const pat = getPatient(a.patient_id, a);
                                    const doc = getDoctor(a.doctor_id, a);
                                    return (
                                      <button
                                        key={a.id}
                                        type="button"
                                        draggable
                                        onDragStart={(e) => {
                                          e.stopPropagation();
                                          e.dataTransfer.setData(
                                            'application/json',
                                            JSON.stringify({ type: 'appointment', id: a.id })
                                          );
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedCalAppt(a);
                                        }}
                                        className={`appt-pill appt-status-${a.status}`}
                                      >
                                        <div className="appt-pill-top">
                                          <span className="appt-pill-token">#{a.token_number || '—'}</span>
                                          <span className="appt-pill-name">
                                            {pat?.full_name || a.patient_name || 'Patient'}
                                          </span>
                                        </div>
                                        <div className="appt-pill-sub">
                                          {a.slot || slot}
                                          {selectedDoctorId === 'all' && doc ? ` · ${doc.full_name}` : ''}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                !past && <span className="free-label">+ Book</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PATIENT DIRECTORY */}
          {activeTab === 'patients' && (
            <div className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    Patient directory <span className="font-mono text-xs text-slate-500 ml-1">({filteredPatients.length})</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Search across registered patients by phone, UHID, or name.
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <label htmlFor="dir-search" className="sr-only">
                    Search patients
                  </label>
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="dir-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Phone, UHID, or name…"
                    className="search-input w-full pl-8 pr-3"
                  />
                </div>
              </div>

              {directorySearching && (
                <p className="px-5 py-2 text-xs text-slate-500 border-b border-[var(--border)] bg-slate-50">
                  Searching patient records…
                </p>
              )}

              {filteredPatients.length === 0 ? (
                <div className="empty-state space-y-3">
                  <p>No patients matched your search.</p>
                  <button
                    type="button"
                    onClick={() => openQuickModal({ startNew: true })}
                    className="btn btn-primary btn-xs"
                  >
                    Register new walk-in
                  </button>
                </div>
              ) : (
                <>
                  <div className="table-wrapper desktop-table-only">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>UHID</th>
                          <th>Name</th>
                          <th>Phone</th>
                          <th>Gender / Blood</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPatients.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <span className="uhid-pill">{p.uhid}</span>
                            </td>
                            <td className="font-semibold text-slate-900">{p.full_name}</td>
                            <td className="font-mono text-slate-700">{p.phone}</td>
                            <td className="capitalize text-slate-600">
                              {p.gender || '—'} {p.blood_group ? `· ${p.blood_group}` : ''}
                            </td>
                            <td>
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => openQuickModal({ patient: p })}
                                  className="btn btn-xs btn-primary"
                                >
                                  Book OPD
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate?.(`/bills?search=${encodeURIComponent(p.uhid || p.full_name)}`)}
                                  className="btn btn-xs btn-outline"
                                >
                                  Bills
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mobile-card-list p-4">
                    {filteredPatients.map((p) => (
                      <div key={p.id} className="mobile-data-card">
                        <div className="flex items-center justify-between gap-2">
                          <span className="uhid-pill">{p.uhid}</span>
                          <span className="text-xs font-mono text-slate-600">{p.phone}</span>
                        </div>
                        <p className="font-semibold text-sm text-slate-900">{p.full_name}</p>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openQuickModal({ patient: p })}
                            className="btn btn-xs btn-primary flex-1"
                          >
                            Book OPD
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate?.(`/bills?search=${encodeURIComponent(p.uhid || p.full_name)}`)}
                            className="btn btn-xs btn-outline"
                          >
                            Bills
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: DOCTORS (Clean 2-column hairline directory, no stock 3-col cards) */}
          {activeTab === 'doctors' && (
            <div className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    Doctors &amp; availability <span className="font-mono text-xs text-slate-500 ml-1">({doctors.length})</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select an available consultant to book an OPD token.
                  </p>
                </div>
              </div>

              {doctors.length === 0 ? (
                <div className="empty-state border-t border-[var(--border)]">No doctors found in roster.</div>
              ) : (
                <div className="directory-grid">
                  {doctors.map((d) => {
                    const dept = departments.find((dp) => String(dp.id) === String(d.department_id));
                    const available = d.is_available !== false;
                    return (
                      <div key={d.id} className="directory-item">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 truncate">{d.full_name}</p>
                            <p className="text-xs text-slate-600 truncate mt-0.5">
                              {dept?.name || 'OPD'} · {d.specialization || 'Consultant'}
                            </p>
                          </div>
                          <StatusBadge
                            status={available ? 'available' : 'off_duty'}
                            label={available ? 'Available' : 'Off duty'}
                          />
                        </div>
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            disabled={!available}
                            onClick={() => openQuickModal({ doctorId: d.id })}
                            className="btn btn-xs btn-outline"
                          >
                            {available ? 'Book with doctor' : 'Currently off duty'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <QuickWalkInModal
        isOpen={quickOpen}
        onClose={() => setQuickOpen(false)}
        patients={patients}
        doctors={doctors}
        departments={departments}
        appointments={appointments}
        todayStr={todayStr}
        prefill={quickPrefill}
        onSuccess={handleQuickSuccess}
      />

      <Modal
        isOpen={Boolean(selectedCalAppt)}
        onClose={() => setSelectedCalAppt(null)}
        title={`Appointment #${selectedCalAppt?.token_number || '—'}`}
        maxWidth="max-w-md"
      >
        {selectedCalAppt && (() => {
          const pat = getPatient(selectedCalAppt.patient_id, selectedCalAppt);
          const doc = getDoctor(selectedCalAppt.doctor_id, selectedCalAppt);
          const isDone = selectedCalAppt.status === 'completed' || selectedCalAppt.status === 'cancelled';
          return (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-900">
                    {pat?.full_name || selectedCalAppt.patient_name || 'Patient'}
                  </span>
                  <StatusBadge status={selectedCalAppt.status} />
                </div>
                <p className="text-slate-600 font-mono">
                  {pat?.uhid || '—'} {pat?.phone ? `· ${pat.phone}` : ''}
                </p>
                <p className="text-slate-700">
                  <strong className="font-medium">Doctor:</strong> {doc?.full_name || selectedCalAppt.doctor_name || 'Assigned'}
                </p>
                <p className="text-slate-700 font-mono">
                  <strong className="font-sans font-medium">Slot:</strong> {selectedCalAppt.date} at {selectedCalAppt.slot}
                </p>
                {selectedCalAppt.notes && (
                  <p className="text-slate-600">
                    <strong className="font-medium">Notes:</strong> {selectedCalAppt.notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedCalAppt.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedCalAppt.id, 'checked_in');
                      setSelectedCalAppt(null);
                    }}
                    className="btn btn-primary flex-1"
                  >
                    Check in
                  </button>
                )}
                {selectedCalAppt.status === 'checked_in' && (
                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedCalAppt.id, 'in_progress');
                      setSelectedCalAppt(null);
                    }}
                    className="btn btn-primary flex-1"
                  >
                    Start consult
                  </button>
                )}
                {selectedCalAppt.status === 'in_progress' && (
                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedCalAppt.id, 'completed');
                      setSelectedCalAppt(null);
                    }}
                    className="btn btn-primary flex-1"
                  >
                    Complete
                  </button>
                )}
                {!isDone && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedCalAppt;
                      setSelectedCalAppt(null);
                      setRescheduleTarget(target);
                    }}
                    className="btn btn-outline flex-1"
                  >
                    Reschedule
                  </button>
                )}
                {selectedCalAppt.patient_id && (
                  <button
                    type="button"
                    onClick={() => {
                      const pid = selectedCalAppt.patient_id;
                      setSelectedCalAppt(null);
                      navigate?.(`/bills/new?patientId=${pid}`);
                    }}
                    className="btn btn-outline"
                  >
                    <Receipt className="w-4 h-4" aria-hidden="true" />
                    Bill
                  </button>
                )}
                {!isDone && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedCalAppt;
                      setSelectedCalAppt(null);
                      setCancelTarget(target);
                    }}
                    className="btn btn-danger-outline"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      <RescheduleModal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        appointment={rescheduleTarget}
        doctors={doctors}
        appointments={appointments}
        todayStr={todayStr}
        onSave={(updated) => {
          setAppointments((prev) =>
            prev.map((a) => (String(a.id) === String(updated.id) ? updated : a))
          );
          loadData({ silent: true });
          toast.success('Appointment rescheduled.');
        }}
      />

      <ConfirmModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancelAppointment}
        title="Cancel appointment"
        message={`Cancel appointment #${cancelTarget?.token_number || ''} at ${cancelTarget?.slot || ''}?`}
        confirmLabel="Yes, cancel appointment"
        variant="danger"
        loading={Boolean(busyApptId)}
      />
    </PortalLayout>
  );
}
