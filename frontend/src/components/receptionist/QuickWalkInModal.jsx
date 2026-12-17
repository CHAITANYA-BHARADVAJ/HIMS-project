import { useEffect, useMemo, useState } from 'react';
import { Search, UserPlus, UserCheck, ChevronDown, ChevronUp, AlertTriangle, Clock } from 'lucide-react';
import Modal from '../Modal';
import { api } from '../../services/api';
import { isValidPhone, isValidCalendarDate, isNotFutureDate, toIsoWithTimezone } from '../../utils/himsHelpers';

const SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
];

function isSlotPast(dateStr, slot, todayStr) {
  if (!dateStr || dateStr < todayStr) return true;
  if (dateStr > todayStr) return false;
  const now = new Date();
  const [hh, mm] = slot.split(':').map(Number);
  const slotMinutes = hh * 60 + mm;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return slotMinutes <= nowMinutes;
}

export default function QuickWalkInModal({
  isOpen,
  onClose,
  patients = [],
  doctors = [],
  departments = [],
  appointments = [],
  todayStr,
  prefill = {},
  onSuccess,
}) {
  const [patientMode, setPatientMode] = useState('search');
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [serverResults, setServerResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [showOptional, setShowOptional] = useState(false);

  const [patientForm, setPatientForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    date_of_birth: '',
    gender: 'male',
    blood_group: '',
    email: '',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
  });

  const [deptId, setDeptId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [slot, setSlot] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [duplicatePhone, setDuplicatePhone] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setDuplicatePhone('');
    setShowOptional(false);
    setSearchTerm('');
    setServerResults([]);
    setDropdownOpen(false);
    setHighlightIdx(-1);

    if (prefill.patient) {
      setSelectedPatient(prefill.patient);
      setPatientMode('search');
    } else {
      setSelectedPatient(null);
      setPatientMode(prefill.startNew ? 'new' : 'search');
      setPatientForm({
        first_name: '',
        last_name: '',
        phone: '',
        date_of_birth: '',
        gender: 'male',
        blood_group: '',
        email: '',
        address: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
      });
      setNotes('');
    }

    const initialDoc =
      doctors.find((d) => String(d.id) === String(prefill.doctorId)) ||
      doctors.find((d) => d.is_available !== false) ||
      doctors[0];

    setDeptId(initialDoc?.department_id || departments[0]?.id || '');
    setDoctorId(initialDoc?.id || '');
    setDate(prefill.date || todayStr);
    setSlot(prefill.slot || '');
  }, [isOpen, prefill, doctors, departments, todayStr]);

  useEffect(() => {
    if (!isOpen || patientMode !== 'search' || selectedPatient) return;
    const q = searchTerm.trim();
    if (q.length < 2) {
      setServerResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.getPatients(q, 15);
        if (active) setServerResults(res || []);
      } catch {
        if (active) setServerResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchTerm, isOpen, patientMode, selectedPatient]);

  const suggestedPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const localMatches = q
      ? patients.filter((p) =>
          `${p.full_name || ''} ${p.phone || ''} ${p.uhid || ''}`.toLowerCase().includes(q)
        )
      : patients.slice(0, 8);

    const byId = new Map();
    for (const p of localMatches) byId.set(String(p.id), p);
    for (const p of serverResults) byId.set(String(p.id), p);
    return Array.from(byId.values()).slice(0, 12);
  }, [patients, serverResults, searchTerm]);

  useEffect(() => {
    setHighlightIdx(-1);
  }, [searchTerm, dropdownOpen]);

  const filteredDoctors = useMemo(() => {
    if (!deptId) return doctors;
    const matches = doctors.filter((d) => String(d.department_id) === String(deptId));
    return matches.length > 0 ? matches : doctors;
  }, [doctors, deptId]);

  const takenSlots = useMemo(() => {
    return new Set(
      appointments
        .filter(
          (a) =>
            String(a.doctor_id) === String(doctorId) &&
            a.date === date &&
            a.status !== 'cancelled'
        )
        .map((a) => a.slot)
    );
  }, [appointments, doctorId, date]);

  useEffect(() => {
    if (!isOpen) return;
    if (prefill.slot && !takenSlots.has(prefill.slot) && !isSlotPast(date, prefill.slot, todayStr)) {
      setSlot(prefill.slot);
      return;
    }
    const nextOpen = SLOTS.find((s) => !takenSlots.has(s) && !isSlotPast(date, s, todayStr));
    setSlot(nextOpen || '');
  }, [doctorId, date, takenSlots, todayStr, isOpen, prefill.slot]);

  async function handleUseExistingByPhone() {
    if (!duplicatePhone) return;
    try {
      const matches = await api.getPatients(duplicatePhone, 5);
      if (matches.length > 0) {
        setSelectedPatient(matches[0]);
        setPatientMode('search');
        setError('');
        setDuplicatePhone('');
      } else {
        setError('Could not locate the existing patient record. Please search by name.');
      }
    } catch (err) {
      setError(err.message || 'Failed to look up existing patient.');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setDuplicatePhone('');

    if (!doctorId) return setError('Please select a doctor.');
    const chosenDoc = doctors.find((d) => String(d.id) === String(doctorId));
    if (chosenDoc && chosenDoc.is_available === false) {
      return setError('Selected doctor is currently off duty. Please choose an available doctor.');
    }
    if (!date) return setError('Please select an appointment date.');
    if (!slot) return setError('No available slot selected for this date.');
    if (isSlotPast(date, slot, todayStr)) {
      return setError('Selected time slot has already passed. Please pick an upcoming slot.');
    }

    let activePatient = selectedPatient;

    try {
      setSubmitting(true);

      if (!activePatient) {
        if (patientMode === 'search') {
          return setError('Select an existing patient or switch to "New walk-in".');
        }
        const cleanPhone = patientForm.phone.trim().replace(/[\s-]/g, '');
        if (!patientForm.first_name.trim() || !patientForm.last_name.trim()) {
          return setError('First name and last name are required.');
        }
        if (!isValidPhone(cleanPhone)) {
          return setError('Enter a valid 10–15 digit mobile number.');
        }
        if (!isValidCalendarDate(patientForm.date_of_birth) || !isNotFutureDate(patientForm.date_of_birth, todayStr)) {
          return setError('Enter a valid date of birth.');
        }
        if (patientForm.emergency_contact_phone.trim()) {
          const cleanEmg = patientForm.emergency_contact_phone.trim().replace(/[\s-]/g, '');
          if (!isValidPhone(cleanEmg)) {
            return setError('Emergency contact phone must be a valid 10–15 digit number.');
          }
        }

        try {
          activePatient = await api.createPatient({
            ...patientForm,
            phone: cleanPhone,
          });
        } catch (err) {
          if (err.message?.toLowerCase().includes('already registered')) {
            setDuplicatePhone(cleanPhone);
          }
          throw err;
        }
      }

      const scheduled_at = toIsoWithTimezone(`${date}T${slot}:00`);
      const createdAppt = await api.createAppointment({
        patient_id: activePatient.id,
        department_id: deptId || chosenDoc?.department_id,
        doctor_id: doctorId,
        scheduled_at,
        status: 'scheduled',
        notes: notes.trim() || undefined,
      });

      onSuccess?.({
        patient: activePatient,
        isNewPatient: !selectedPatient,
        appointment: {
          ...createdAppt,
          patient_id: createdAppt?.patient_id || String(activePatient.id),
          doctor_id: createdAppt?.doctor_id || String(doctorId),
          date: createdAppt?.date || date,
          slot: createdAppt?.slot || slot,
        },
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not complete booking.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick walk-in & appointment"
      maxWidth="max-w-2xl"
      closeDisabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {duplicatePhone && (
              <button
                type="button"
                onClick={handleUseExistingByPhone}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
              >
                Load existing patient ({duplicatePhone}) &amp; book
              </button>
            )}
          </div>
        )}

        {/* Section 1: Patient */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Patient details
            </h3>
            {!selectedPatient && (
              <div className="segmented-bar">
                <button
                  type="button"
                  onClick={() => setPatientMode('search')}
                  className={`segmented-tab inline-flex items-center gap-1.5 ${
                    patientMode === 'search' ? 'active' : ''
                  }`}
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Find existing</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPatientMode('new')}
                  className={`segmented-tab inline-flex items-center gap-1.5 ${
                    patientMode === 'new' ? 'active' : ''
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New walk-in</span>
                </button>
              </div>
            )}
          </div>

          {selectedPatient ? (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-teal-50/70 border border-teal-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck className="w-4 h-4 text-teal-700 flex-shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{selectedPatient.full_name}</p>
                  <p className="text-xs text-slate-600 font-mono truncate">
                    {selectedPatient.uhid} · {selectedPatient.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="min-h-[34px] px-3 rounded-lg border border-teal-300 bg-white text-xs font-medium text-teal-800 hover:bg-teal-50"
              >
                Change
              </button>
            </div>
          ) : patientMode === 'search' ? (
            <div className="relative">
              <label htmlFor="qw-patient-search" className="sr-only">
                Search patient by phone number, name, or UHID
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="qw-patient-search"
                  type="search"
                  role="combobox"
                  aria-expanded={dropdownOpen}
                  aria-controls="qw-patient-listbox"
                  aria-autocomplete="list"
                  autoFocus
                  value={searchTerm}
                  onFocus={() => setDropdownOpen(true)}
                  onBlur={() => {
                    setTimeout(() => setDropdownOpen(false), 160);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setDropdownOpen(true);
                      if (suggestedPatients.length > 0) {
                        setHighlightIdx((i) => (i + 1) % suggestedPatients.length);
                      }
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (suggestedPatients.length > 0) {
                        setHighlightIdx((i) => (i <= 0 ? suggestedPatients.length - 1 : i - 1));
                      }
                    } else if (e.key === 'Enter' && dropdownOpen && highlightIdx >= 0 && suggestedPatients[highlightIdx]) {
                      e.preventDefault();
                      setSelectedPatient(suggestedPatients[highlightIdx]);
                      setDropdownOpen(false);
                    } else if (e.key === 'Escape' && dropdownOpen) {
                      e.preventDefault();
                      e.stopPropagation();
                      setDropdownOpen(false);
                    }
                  }}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setDropdownOpen(true);
                  }}
                  placeholder="Type mobile number, name, or UHID…"
                  className="w-full field-control pl-9 pr-3"
                />
              </div>

              {dropdownOpen && (
                <div
                  id="qw-patient-listbox"
                  role="listbox"
                  aria-label="Patient suggestions"
                  className="absolute left-0 right-0 z-30 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-60 overflow-y-auto"
                >
                  <div className="px-3 py-1.5 bg-slate-50 text-xs font-medium text-slate-600 flex items-center justify-between">
                    <span>{searchTerm.trim() ? 'Matching patients' : 'Recent patients'}</span>
                    {searching && <span className="text-teal-700">Searching…</span>}
                  </div>

                  {suggestedPatients.length > 0 ? (
                    suggestedPatients.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        role="option"
                        aria-selected={idx === highlightIdx}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => {
                          setSelectedPatient(p);
                          setDropdownOpen(false);
                        }}
                        className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                          idx === highlightIdx ? 'bg-teal-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{p.full_name}</p>
                          <p className="text-xs text-slate-500 font-mono truncate">
                            {p.phone} · {p.uhid}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-teal-700 flex-shrink-0">Select</span>
                      </button>
                    ))
                  ) : (
                    <div className="p-3 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-600">
                        {searchTerm.trim()
                          ? `No match for “${searchTerm.trim()}”.`
                          : 'No patients loaded yet.'}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          const digits = searchTerm.replace(/\D/g, '');
                          setPatientForm((prev) => ({
                            ...prev,
                            phone: digits.length >= 7 ? digits : prev.phone,
                            first_name: digits.length < 3 ? searchTerm.trim() : prev.first_name,
                          }));
                          setDropdownOpen(false);
                          setPatientMode('new');
                        }}
                        className="btn btn-xs btn-primary flex-shrink-0"
                      >
                        Register as new
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qw-fn" className="block text-xs font-medium text-slate-700 mb-1">
                    First name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="qw-fn"
                    type="text"
                    required
                    value={patientForm.first_name}
                    onChange={(e) => setPatientForm({ ...patientForm, first_name: e.target.value })}
                    placeholder="First name"
                    className="w-full field-control px-3"
                  />
                </div>
                <div>
                  <label htmlFor="qw-ln" className="block text-xs font-medium text-slate-700 mb-1">
                    Last name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="qw-ln"
                    type="text"
                    required
                    value={patientForm.last_name}
                    onChange={(e) => setPatientForm({ ...patientForm, last_name: e.target.value })}
                    placeholder="Last name"
                    className="w-full field-control px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qw-ph" className="block text-xs font-medium text-slate-700 mb-1">
                    Mobile <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="qw-ph"
                    type="tel"
                    inputMode="tel"
                    required
                    value={patientForm.phone}
                    onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                    placeholder="10-digit mobile"
                    className="w-full field-control px-3"
                  />
                </div>
                <div>
                  <label htmlFor="qw-dob" className="block text-xs font-medium text-slate-700 mb-1">
                    Date of birth <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="qw-dob"
                    type="date"
                    required
                    max={todayStr}
                    value={patientForm.date_of_birth}
                    onChange={(e) => setPatientForm({ ...patientForm, date_of_birth: e.target.value })}
                    className="w-full field-control px-3"
                  />
                </div>
                <div>
                  <label htmlFor="qw-gender" className="block text-xs font-medium text-slate-700 mb-1">
                    Gender <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="qw-gender"
                    value={patientForm.gender}
                    onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value })}
                    className="w-full field-control px-3"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="qw-bg" className="block text-xs font-medium text-slate-700 mb-1">
                    Blood group
                  </label>
                  <select
                    id="qw-bg"
                    value={patientForm.blood_group}
                    onChange={(e) => setPatientForm({ ...patientForm, blood_group: e.target.value })}
                    className="w-full field-control px-3"
                  >
                    <option value="">Select…</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowOptional((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 py-1"
              >
                {showOptional ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {showOptional ? 'Hide optional details' : 'Add optional details (Email, Address, Emergency)'}
              </button>

              {showOptional && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="sm:col-span-2">
                    <label htmlFor="qw-email" className="block text-xs font-medium text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      id="qw-email"
                      type="email"
                      value={patientForm.email}
                      onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                      placeholder="Optional"
                      className="w-full field-control px-3"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="qw-addr" className="block text-xs font-medium text-slate-700 mb-1">
                      Address
                    </label>
                    <input
                      id="qw-addr"
                      type="text"
                      value={patientForm.address}
                      onChange={(e) => setPatientForm({ ...patientForm, address: e.target.value })}
                      placeholder="Street, City"
                      className="w-full field-control px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="qw-emg-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Emergency contact name
                    </label>
                    <input
                      id="qw-emg-name"
                      type="text"
                      value={patientForm.emergency_contact_name}
                      onChange={(e) => setPatientForm({ ...patientForm, emergency_contact_name: e.target.value })}
                      placeholder="Name"
                      className="w-full field-control px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="qw-emg-ph" className="block text-xs font-medium text-slate-700 mb-1">
                      Emergency contact phone
                    </label>
                    <input
                      id="qw-emg-ph"
                      type="tel"
                      value={patientForm.emergency_contact_phone}
                      onChange={(e) => setPatientForm({ ...patientForm, emergency_contact_phone: e.target.value })}
                      placeholder="10-digit mobile"
                      className="w-full field-control px-3"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 2: Appointment */}
        <section className="space-y-3 pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Appointment slot
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="qw-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <select
                id="qw-dept"
                value={deptId}
                onChange={(e) => {
                  const nextDept = e.target.value;
                  setDeptId(nextDept);
                  const firstDoc = doctors.find(
                    (d) => String(d.department_id) === String(nextDept) && d.is_available !== false
                  );
                  if (firstDoc) setDoctorId(firstDoc.id);
                }}
                className="w-full field-control px-3"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qw-doc" className="block text-xs font-medium text-slate-700 mb-1">
                Doctor <span className="text-red-600">*</span>
              </label>
              <select
                id="qw-doc"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full field-control px-3"
              >
                {filteredDoctors.map((d) => (
                  <option key={d.id} value={d.id} disabled={d.is_available === false}>
                    {d.full_name} {d.is_available === false ? '(Off duty)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qw-date" className="block text-xs font-medium text-slate-700 mb-1">
                Date <span className="text-red-600">*</span>
              </label>
              <input
                id="qw-date"
                type="date"
                min={todayStr}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full field-control px-3"
              />
            </div>

            <div>
              <label htmlFor="qw-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Visit notes (optional)
              </label>
              <input
                id="qw-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Walk-in fever, follow-up"
                className="w-full field-control px-3"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Time slot <span className="text-red-600">*</span>
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {SLOTS.map((s) => {
                const taken = takenSlots.has(s);
                const past = isSlotPast(date, s, todayStr);
                const disabled = taken || past;
                const active = slot === s;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSlot(s)}
                    className={`min-h-[38px] rounded-lg text-xs font-mono font-medium border transition-colors flex items-center justify-center gap-1 ${
                      active
                        ? 'bg-teal-700 text-white border-teal-700'
                        : disabled
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                        : 'bg-white text-slate-800 border-slate-300 hover:border-teal-600 hover:bg-teal-50'
                    }`}
                  >
                    <Clock className="w-3 h-3 hidden sm:inline" aria-hidden="true" />
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="sticky bottom-0 bg-white pt-3 pb-1 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="btn btn-outline"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !slot}
            className="btn btn-primary"
          >
            {submitting
              ? 'Booking…'
              : selectedPatient
              ? 'Book appointment'
              : 'Register & book appointment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
