import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, LogOut, TabletSmartphone } from 'lucide-react';
import { api } from '../../services/api';
import { isValidPhone, isValidCalendarDate, isNotFutureDate, toIsoWithTimezone } from '../../utils/himsHelpers';

const SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
];

export default function WalkInKioskView({
  doctors = [],
  departments = [],
  appointments = [],
  todayStr,
  onBooked,
  onExit,
}) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    date_of_birth: '',
    gender: 'male',
    notes: '',
  });
  const [deptId, setDeptId] = useState(departments[0]?.id || '');
  const [doctorId, setDoctorId] = useState(
    doctors.find((d) => d.is_available !== false)?.id || doctors[0]?.id || ''
  );
  const [slot, setSlot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  const availableDoctors = useMemo(() => {
    const list = doctors.filter((d) => d.is_available !== false);
    if (!deptId) return list;
    const byDept = list.filter((d) => String(d.department_id) === String(deptId));
    return byDept.length > 0 ? byDept : list;
  }, [doctors, deptId]);

  const takenSlots = useMemo(() => {
    return new Set(
      appointments
        .filter(
          (a) =>
            String(a.doctor_id) === String(doctorId) &&
            a.date === todayStr &&
            a.status !== 'cancelled'
        )
        .map((a) => a.slot)
    );
  }, [appointments, doctorId, todayStr]);

  useEffect(() => {
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const next = SLOTS.find((s) => {
      const [hh, mm] = s.split(':').map(Number);
      return hh * 60 + mm > nowMins && !takenSlots.has(s);
    });
    setSlot(next || '');
  }, [doctorId, takenSlots]);

  function resetKiosk() {
    setForm({
      first_name: '',
      last_name: '',
      phone: '',
      date_of_birth: '',
      gender: 'male',
      notes: '',
    });
    setError('');
    setReceipt(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanPhone = form.phone.trim().replace(/[\s-]/g, '');
    if (!form.first_name.trim() || !form.last_name.trim()) {
      return setError('Please enter your first and last name.');
    }
    if (!isValidPhone(cleanPhone)) {
      return setError('Please enter a valid 10-digit mobile number.');
    }
    if (!isValidCalendarDate(form.date_of_birth) || !isNotFutureDate(form.date_of_birth, todayStr)) {
      return setError('Please enter a valid date of birth.');
    }
    if (!doctorId || !slot) {
      return setError('Please select a doctor and available time slot.');
    }

    try {
      setSubmitting(true);
      let patient;
      try {
        patient = await api.createPatient({ ...form, phone: cleanPhone });
      } catch (err) {
        if (err.message?.toLowerCase().includes('already registered')) {
          const matches = await api.getPatients(cleanPhone, 5);
          if (matches.length > 0) {
            patient = matches[0];
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      const chosenDoc = doctors.find((d) => String(d.id) === String(doctorId));
      const createdAppt = await api.createAppointment({
        patient_id: patient.id,
        department_id: deptId || chosenDoc?.department_id,
        doctor_id: doctorId,
        scheduled_at: toIsoWithTimezone(`${todayStr}T${slot}:00`),
        status: 'scheduled',
        notes: form.notes.trim() || 'Self-registered at reception kiosk',
      });

      onBooked?.({ patient, appointment: createdAppt });
      setReceipt({
        patient,
        appointment: createdAppt,
        doctorName: chosenDoc?.full_name || 'Assigned Doctor',
        slot,
      });
    } catch (err) {
      setError(err.message || 'Could not complete self-registration.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-[var(--border)] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
            <TabletSmartphone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 leading-tight">PCT-HIMS Self Check-In</h1>
            <p className="text-xs text-slate-500">Register and book your OPD token ({todayStr})</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="btn btn-outline btn-xs"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Exit kiosk
        </button>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6">
        {receipt ? (
          <div className="panel-card p-6 sm:p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Appointment confirmed</h2>
              <p className="text-sm text-slate-600 mt-1">Please take a seat in the waiting area.</p>
            </div>
            <div className="grid grid-cols-2 border border-teal-200 bg-teal-50/70 rounded-xl overflow-hidden">
              <div className="p-4 border-r border-teal-200">
                <p className="text-xs font-medium text-teal-800">Token number</p>
                <p className="text-2xl font-semibold font-mono text-teal-950 mt-1">
                  #{receipt.appointment?.token_number || '—'}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-teal-800">Time slot</p>
                <p className="text-2xl font-semibold font-mono text-teal-950 mt-1">{receipt.slot}</p>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm text-left space-y-1.5">
              <p><strong className="font-medium text-slate-600">Patient:</strong> {receipt.patient?.full_name}</p>
              <p><strong className="font-medium text-slate-600">UHID:</strong> <span className="font-mono">{receipt.patient?.uhid}</span></p>
              <p><strong className="font-medium text-slate-600">Doctor:</strong> {receipt.doctorName}</p>
            </div>
            <button
              type="button"
              onClick={resetKiosk}
              className="btn btn-primary btn-lg w-full"
            >
              Done — Next patient
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="panel-card space-y-4">
            {error && (
              <div role="alert" className="alert-banner is-err mb-0">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="kiosk-fn" className="block text-xs font-medium text-slate-700 mb-1">
                  First name <span className="text-red-600">*</span>
                </label>
                <input
                  id="kiosk-fn"
                  type="text"
                  required
                  value={form.first_name}
                  onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                  className="w-full field-control px-3"
                />
              </div>
              <div>
                <label htmlFor="kiosk-ln" className="block text-xs font-medium text-slate-700 mb-1">
                  Last name <span className="text-red-600">*</span>
                </label>
                <input
                  id="kiosk-ln"
                  type="text"
                  required
                  value={form.last_name}
                  onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                  className="w-full field-control px-3"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="kiosk-ph" className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile number <span className="text-red-600">*</span>
                </label>
                <input
                  id="kiosk-ph"
                  type="tel"
                  inputMode="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="10-digit mobile"
                  className="w-full field-control px-3"
                />
              </div>
              <div>
                <label htmlFor="kiosk-dob" className="block text-xs font-medium text-slate-700 mb-1">
                  Date of birth <span className="text-red-600">*</span>
                </label>
                <input
                  id="kiosk-dob"
                  type="date"
                  required
                  max={todayStr}
                  value={form.date_of_birth}
                  onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                  className="w-full field-control px-3"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label htmlFor="kiosk-gender" className="block text-xs font-medium text-slate-700 mb-1">
                  Gender
                </label>
                <select
                  id="kiosk-gender"
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="w-full field-control px-3"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="kiosk-dept" className="block text-xs font-medium text-slate-700 mb-1">
                  Department
                </label>
                <select
                  id="kiosk-dept"
                  value={deptId}
                  onChange={(e) => setDeptId(e.target.value)}
                  className="w-full field-control px-3"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="kiosk-doc" className="block text-xs font-medium text-slate-700 mb-1">
                Doctor
              </label>
              <select
                id="kiosk-doc"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full field-control px-3"
              >
                {availableDoctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.full_name}</option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Available slots today</span>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {SLOTS.map((s) => {
                  const now = new Date();
                  const [hh, mm] = s.split(':').map(Number);
                  const past = hh * 60 + mm <= now.getHours() * 60 + now.getMinutes();
                  const disabled = takenSlots.has(s) || past;
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSlot(s)}
                      className={`min-h-[40px] rounded-lg text-xs font-mono font-medium border flex items-center justify-center gap-1 transition-colors ${
                        slot === s
                          ? 'bg-teal-700 text-white border-teal-700'
                          : disabled
                          ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-teal-50'
                      }`}
                    >
                      <Clock className="w-3 h-3 hidden sm:inline" aria-hidden="true" />
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !slot}
              className="btn btn-primary btn-lg w-full"
            >
              {submitting ? 'Booking your token…' : 'Confirm registration & book token'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
