import { useCallback, useEffect, useMemo, useState } from 'react';
import { PortalLayout } from '../common/PortalLayout';
import { StatCard } from '../common/StatCard';
import { StatusBadge } from '../common/StatusBadge';
import { PortalLoadingSkeleton } from '../common/Animations';
import { useToast } from '../common/Toast';
import { ConfirmModal } from '../Modal';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { aggregatePatientAccountSummary, getInvoiceAmounts } from '../../utils/invoiceHelpers';
import { appendPortalToken } from '../../utils/authSession';
import { toDateString, toTimestamptz } from '../../types';

const NAV_GROUPS = [
  {
    label: 'Patient menu',
    items: [
      { key: 'dashboard', label: 'Overview', icon: 'dashboard' },
      { key: 'appointments', label: 'Appointments', icon: 'calendar' },
      { key: 'history', label: 'Medical history', icon: 'clipboard' },
      { key: 'prescriptions', label: 'Prescriptions', icon: 'prescription' },
      { key: 'lab-reports', label: 'Lab reports', icon: 'flask' },
      { key: 'billing', label: 'Bills & payments', icon: 'receipt' },
      { key: 'profile', label: 'Profile', icon: 'user' },
    ],
  },
];

const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30', '16:00'];

export function PatientPortal({ navigate }) {
  const toast = useToast();
  const { user: patient, logout, updatePatientSession } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);

  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [consultations, setConsultations] = useState([]);
  const [labOrders, setLabOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [billingSummary, setBillingSummary] = useState(null);

  const [bookForm, setBookForm] = useState({
    department_id: '',
    doctor_id: '',
    date: toDateString(new Date()),
    slot: '10:00',
    notes: '',
  });
  const [booking, setBooking] = useState(false);

  const [profileForm, setProfileForm] = useState({
    phone: patient?.phone || '',
    email: patient?.email || '',
    address: patient?.address || '',
    blood_group: patient?.blood_group || '',
    gender: patient?.gender || 'other',
    emergency_contact_name: patient?.emergency_contact_name || '',
    emergency_contact_phone: patient?.emergency_contact_phone || '',
  });

  const loadPatientData = useCallback(async () => {
    if (!patient?.id) return;
    setLoading(true);
    try {
      const [fullPt, appts, docs, depts, cons, labs, invs, summary] = await Promise.all([
        api.getPatientById(patient.id).catch(() => null),
        api.getAppointments({ patientId: patient.id }),
        api.getDoctors(),
        api.getDepartments(),
        api.getConsultations({ patientId: patient.id }),
        api.getLabOrders({ patientId: patient.id }),
        api.getInvoices({ patientId: patient.id }),
        api.getPatientBillingSummary(patient.id),
      ]);
      if (fullPt) {
        updatePatientSession(fullPt);
        setProfileForm({
          phone: fullPt.phone || '',
          email: fullPt.email || '',
          address: fullPt.address || '',
          blood_group: fullPt.blood_group || '',
          gender: fullPt.gender || 'other',
          emergency_contact_name: fullPt.emergency_contact_name || '',
          emergency_contact_phone: fullPt.emergency_contact_phone || '',
        });
      }
      setAppointments(appts);
      setDoctors(docs);
      setDepartments(depts);
      setConsultations(cons);
      setLabOrders(labs);
      setInvoices(invs);
      setBillingSummary(summary);
      if (depts.length > 0) {
        setBookForm((prev) => (prev.department_id ? prev : { ...prev, department_id: depts[0].id }));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load patient records.');
    } finally {
      setLoading(false);
    }
  }, [patient?.id, updatePatientSession, toast]);

  useEffect(() => {
    loadPatientData();
  }, [loadPatientData]);

  const doctorMap = useMemo(
    () => new Map(doctors.map((d) => [String(d.id), d])),
    [doctors]
  );
  const deptMap = useMemo(
    () => new Map(departments.map((d) => [String(d.id), d])),
    [departments]
  );

  const upcomingAppointments = useMemo(() => {
    return appointments
      .filter((a) => a.status === 'scheduled' || a.status === 'checked_in' || a.status === 'in_progress')
      .slice()
      .sort((a, b) => `${a.date || ''} ${a.slot || ''}`.localeCompare(`${b.date || ''} ${b.slot || ''}`));
  }, [appointments]);
  const nextVisit = upcomingAppointments[0] || null;
  const [cancelApptId, setCancelApptId] = useState(null);

  const allPrescriptions = useMemo(() => {
    const rows = [];
    for (const c of consultations) {
      const items = c.prescriptions || c.prescription_items || [];
      for (const item of items) {
        rows.push({ ...item, consultation: c });
      }
    }
    return rows;
  }, [consultations]);

  const pendingBalance = useMemo(() => {
    if (Array.isArray(billingSummary)) {
      return aggregatePatientAccountSummary(billingSummary).totalBalanceDue;
    }
    if (billingSummary?.balance_due != null) {
      return Number(billingSummary.balance_due);
    }
    return invoices
      .filter((i) => i.status !== 'cancelled' && i.status !== 'paid')
      .reduce((acc, i) => acc + getInvoiceAmounts(i).balanceDue, 0);
  }, [billingSummary, invoices]);

  async function handleBookAppointment(e) {
    e.preventDefault();
    if (booking) return;
    if (!bookForm.department_id) return toast.error('Select a department.');

    const conflict = appointments.find(
      (a) =>
        a.date === bookForm.date &&
        a.slot === bookForm.slot &&
        (a.status === 'scheduled' || a.status === 'checked_in' || a.status === 'in_progress')
    );
    if (conflict) {
      return toast.warning(
        `You already have an active appointment on ${bookForm.date} at ${bookForm.slot}. Please choose another slot.`
      );
    }

    try {
      setBooking(true);
      const created = await api.createAppointment({
        patient_id: patient.id,
        department_id: bookForm.department_id,
        doctor_id: bookForm.doctor_id || null,
        scheduled_at: toTimestamptz(bookForm.date, bookForm.slot),
        notes: bookForm.notes,
      });
      setAppointments((prev) => [created, ...prev]);
      setBookForm((prev) => ({ ...prev, notes: '' }));
      toast.success(`Appointment booked (Token #${created.token_number || 'Assigned'}).`);
    } catch (err) {
      toast.error(err.message || 'Failed to book appointment.');
    } finally {
      setBooking(false);
    }
  }

  async function handleCancelAppointment(id) {
    try {
      await api.cancelAppointment(id);
      setAppointments((prev) =>
        prev.map((a) => (String(a.id) === String(id) ? { ...a, status: 'cancelled' } : a))
      );
      toast.success('Appointment cancelled.');
    } catch (err) {
      toast.error(err.message || 'Could not cancel appointment.');
    }
  }

  async function handleDownloadLabReport(orderId) {
    try {
      const res = await api.getLabReportDownloadUrl(orderId);
      if (res?.signedUrl) {
        window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        toast.info('Report PDF is not uploaded yet.');
      }
    } catch (err) {
      toast.error(err.message || 'Report not available for download yet.');
    }
  }

  const filteredDoctorsForBook = doctors.filter(
    (d) =>
      d.is_available &&
      (!bookForm.department_id || String(d.department_id) === String(bookForm.department_id))
  );

  const todayStr = toDateString(new Date());

  return (
    <PortalLayout
      portalName="Patient portal"
      roleLabel={`UHID: ${patient?.uhid || 'Patient'}`}
      accentTeal
      navGroups={NAV_GROUPS}
      activeKey={activeTab}
      onSelectNav={setActiveTab}
      user={patient}
      onLogout={() => {
        logout();
        navigate('/');
      }}
      title="Patient health record"
      subtitle={`${patient?.full_name || 'Patient'} · Outpatient portal`}
      topbarActions={
        <button type="button" className="btn btn-xs btn-outline" onClick={() => navigate('/')}>
          Hospital home
        </button>
      }
    >
      {loading ? (
        <PortalLoadingSkeleton label="Loading your health records" />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <>
              <div className="metric-strip">
                <StatCard
                  label="Upcoming visits"
                  value={upcomingAppointments.length}
                  note={nextVisit ? `Next: ${nextVisit.date} at ${nextVisit.slot}` : 'No upcoming visits'}
                />
                <StatCard
                  label="Lab orders"
                  value={labOrders.length}
                  note={`${labOrders.filter((l) => l.status === 'delivered' || l.status === 'resulted').length} reports ready`}
                />
                <StatCard
                  label="Prescriptions"
                  value={allPrescriptions.length}
                  note={`Across ${consultations.length} consultation(s)`}
                />
                <StatCard
                  label="Balance due"
                  value={`₹${pendingBalance.toFixed(2)}`}
                  note={`${invoices.length} invoice(s)`}
                />
              </div>

              <div className="grid-2">
                <section className="panel-card">
                  <div className="panel-header">
                    <div>
                      <h2>Next appointment</h2>
                      <p className="panel-sub">Your upcoming outpatient visit</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      onClick={() => setActiveTab('appointments')}
                    >
                      Manage
                    </button>
                  </div>

                  {nextVisit ? (
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {doctorMap.get(String(nextVisit.doctor_id))?.full_name || 'Assigned doctor'}
                          </p>
                          <p className="sub-detail">
                            {deptMap.get(String(nextVisit.department_id))?.name || 'Outpatient'} · Token{' '}
                            <span className="font-mono text-teal-800">#{nextVisit.token_number || '—'}</span>
                          </p>
                        </div>
                        <StatusBadge status={nextVisit.status} />
                      </div>
                      <div className="flex items-center gap-6 pt-3 border-t border-slate-100 text-xs text-slate-600">
                        <span>
                          Date <strong className="ml-1 font-mono text-slate-900">{nextVisit.date}</strong>
                        </span>
                        <span>
                          Slot <strong className="ml-1 font-mono text-slate-900">{nextVisit.slot}</strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="empty-state space-y-3 py-6">
                      <p>No upcoming appointments scheduled.</p>
                      <button
                        type="button"
                        className="btn btn-xs btn-primary"
                        onClick={() => setActiveTab('appointments')}
                      >
                        Book appointment
                      </button>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-header">
                    <div>
                      <h2>Recent consultations</h2>
                      <p className="panel-sub">Latest clinical summaries</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      onClick={() => setActiveTab('history')}
                    >
                      View all
                    </button>
                  </div>
                  {consultations.length === 0 ? (
                    <div className="empty-state py-6">No consultations recorded yet.</div>
                  ) : (
                    <div>
                      {consultations.slice(0, 3).map((c) => (
                        <div key={c.id} className="doc-row">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {c.diagnosis || c.chief_complaint || 'OPD Consultation'}
                            </p>
                            <p className="sub-detail">
                              {new Date(c.created_at).toLocaleDateString()} ·{' '}
                              {doctorMap.get(String(c.doctor_id))?.full_name || 'Doctor'}
                            </p>
                          </div>
                          <StatusBadge status={c.status || 'completed'} />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {activeTab === 'appointments' && (
            <div className="grid-3-1">
              <section className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]">
                  <h2 className="text-[15px] font-semibold text-slate-900">My appointments</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Scheduled, completed, and cancelled visits</p>
                </div>
                {appointments.length === 0 ? (
                  <div className="empty-state">You have no appointments yet.</div>
                ) : (
                  <>
                    <div className="table-wrapper desktop-table-only">
                      <table className="hims-table">
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Date &amp; time</th>
                            <th>Department / Doctor</th>
                            <th>Status</th>
                            <th className="text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {appointments.map((a) => (
                            <tr key={a.id}>
                              <td><span className="token-pill">#{a.token_number || '—'}</span></td>
                              <td>
                                <span className="font-mono font-medium text-slate-900">{a.date}</span>
                                <div className="sub-detail font-mono">{a.slot}</div>
                              </td>
                              <td>
                                <span className="font-semibold text-slate-900">{deptMap.get(String(a.department_id))?.name || 'Department'}</span>
                                <div className="sub-detail">
                                  {doctorMap.get(String(a.doctor_id))?.full_name || 'Any available'}
                                </div>
                              </td>
                              <td><StatusBadge status={a.status} /></td>
                              <td className="text-right">
                                {a.status === 'scheduled' && (
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-danger-outline"
                                    onClick={() => setCancelApptId(a.id)}
                                  >
                                    Cancel
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mobile-card-list p-4">
                      {appointments.map((a) => (
                        <div key={a.id} className="mobile-data-card">
                          <div className="flex items-center justify-between gap-2">
                            <span className="token-pill">#{a.token_number || '—'}</span>
                            <StatusBadge status={a.status} />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-slate-900">
                              {deptMap.get(String(a.department_id))?.name || 'Department'}
                            </p>
                            <p className="text-xs text-slate-600">
                              {doctorMap.get(String(a.doctor_id))?.full_name || 'Any available'} · <span className="font-mono">{a.date} {a.slot}</span>
                            </p>
                          </div>
                          {a.status === 'scheduled' && (
                            <button
                              type="button"
                              className="btn btn-xs btn-danger-outline w-full"
                              onClick={() => setCancelApptId(a.id)}
                            >
                              Cancel appointment
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>

              <section className="panel-card">
                <div className="panel-header">
                  <div>
                    <h2>Book appointment</h2>
                    <p className="panel-sub">Select a specialty, date, and open slot</p>
                  </div>
                </div>
                <form onSubmit={handleBookAppointment} className="space-y-3.5">
                  <div className="field-group">
                    <label htmlFor="pt-dept" className="field-label">Department</label>
                    <select
                      id="pt-dept"
                      value={bookForm.department_id}
                      onChange={(e) =>
                        setBookForm({ ...bookForm, department_id: e.target.value, doctor_id: '' })
                      }
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label htmlFor="pt-doc" className="field-label">Doctor (optional)</label>
                    <select
                      id="pt-doc"
                      value={bookForm.doctor_id}
                      onChange={(e) => setBookForm({ ...bookForm, doctor_id: e.target.value })}
                    >
                      <option value="">Any available doctor</option>
                      {filteredDoctorsForBook.map((d) => (
                        <option key={d.id} value={d.id} disabled={d.is_available === false}>
                          {d.full_name} {d.is_available === false ? '(Off duty)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label htmlFor="pt-date" className="field-label">Date</label>
                    <input
                      id="pt-date"
                      type="date"
                      min={todayStr}
                      value={bookForm.date}
                      onChange={(e) => setBookForm({ ...bookForm, date: e.target.value })}
                    />
                  </div>
                  <div className="field-group">
                    <span className="field-label">Time slot</span>
                    <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                      {TIME_SLOTS.map((s) => {
                        const isBooked = appointments.some(
                          (a) =>
                            a.date === bookForm.date &&
                            a.slot === s &&
                            (a.status === 'scheduled' ||
                              a.status === 'checked_in' ||
                              a.status === 'in_progress')
                        );
                        const now = new Date();
                        const [hh, mm] = s.split(':').map(Number);
                        const isPast = bookForm.date === todayStr && hh * 60 + mm <= now.getHours() * 60 + now.getMinutes();
                        const disabled = isBooked || isPast;
                        const active = bookForm.slot === s;
                        return (
                          <button
                            key={s}
                            type="button"
                            disabled={disabled}
                            onClick={() => setBookForm({ ...bookForm, slot: s })}
                            className={`min-h-[36px] rounded-md text-xs font-mono font-medium border transition-colors ${
                              active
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
                  <div className="field-group">
                    <label htmlFor="pt-notes" className="field-label">Reason / notes</label>
                    <textarea
                      id="pt-notes"
                      rows={2}
                      value={bookForm.notes}
                      onChange={(e) => setBookForm({ ...bookForm, notes: e.target.value })}
                      placeholder="Brief symptoms or visit reason"
                    />
                  </div>
                  <button type="submit" className="btn btn-primary w-full" disabled={booking}>
                    {booking ? 'Booking…' : 'Confirm appointment'}
                  </button>
                </form>
              </section>
            </div>
          )}

          {activeTab === 'history' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h2 className="text-[15px] font-semibold text-slate-900">Medical history &amp; consultations</h2>
                <p className="text-xs text-slate-500 mt-0.5">Clinical notes and diagnoses recorded by your doctors</p>
              </div>
              {consultations.length === 0 ? (
                <div className="empty-state">No consultations found for your UHID.</div>
              ) : (
                <div className="table-wrapper">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Doctor</th>
                        <th>Chief complaint</th>
                        <th>Diagnosis</th>
                        <th>Follow-up</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consultations.map((c) => (
                        <tr key={c.id}>
                          <td className="font-mono text-xs">{new Date(c.created_at).toLocaleDateString()}</td>
                          <td>{doctorMap.get(String(c.doctor_id))?.full_name || 'Doctor'}</td>
                          <td>{c.chief_complaint || '—'}</td>
                          <td className="font-semibold text-slate-900">{c.diagnosis || '—'}</td>
                          <td className="font-mono text-xs">{c.follow_up_date || '—'}</td>
                          <td><StatusBadge status={c.status || 'completed'} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'prescriptions' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h2 className="text-[15px] font-semibold text-slate-900">Prescriptions</h2>
                <p className="text-xs text-slate-500 mt-0.5">Medications prescribed during consultations</p>
              </div>
              {allPrescriptions.length === 0 ? (
                <div className="empty-state">No prescriptions recorded yet.</div>
              ) : (
                <div className="table-wrapper">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Medicine</th>
                        <th>Dosage</th>
                        <th>Frequency</th>
                        <th>Duration</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allPrescriptions.map((p, idx) => (
                        <tr key={p.id || idx}>
                          <td className="font-semibold text-slate-900">{p.drug_name}</td>
                          <td className="font-mono text-xs">{p.dosage || '—'}</td>
                          <td className="font-mono text-xs">{p.frequency || '—'}</td>
                          <td className="font-mono text-xs">{p.duration_days ? `${p.duration_days} days` : '—'}</td>
                          <td>
                            <StatusBadge
                              status={p.dispensed ? 'completed' : 'pending'}
                              label={p.dispensed ? 'Dispensed' : 'Pending'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'lab-reports' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h2 className="text-[15px] font-semibold text-slate-900">Laboratory orders &amp; reports</h2>
                <p className="text-xs text-slate-500 mt-0.5">Track sample status and download published PDF reports</p>
              </div>
              {labOrders.length === 0 ? (
                <div className="empty-state">No laboratory orders found.</div>
              ) : (
                <div className="table-wrapper">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Ordered date</th>
                        <th className="text-right">Report PDF</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labOrders.map((order) => (
                        <tr key={order.id}>
                          <td><span className="uhid-badge">{String(order.id).slice(0, 8)}</span></td>
                          <td><StatusBadge status={order.priority || 'routine'} /></td>
                          <td><StatusBadge status={order.status || 'pending'} /></td>
                          <td className="font-mono text-xs">{new Date(order.created_at).toLocaleDateString()}</td>
                          <td className="text-right">
                            {order.status === 'delivered' || order.report_path ? (
                              <button
                                type="button"
                                className="btn btn-xs btn-primary"
                                onClick={() => handleDownloadLabReport(order.id)}
                              >
                                Download PDF
                              </button>
                            ) : (
                              <span className="sub-detail">In progress</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'billing' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">Bills &amp; payments</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Outstanding balance: <span className="font-mono font-medium text-slate-900">₹{pendingBalance.toFixed(2)}</span>
                  </p>
                </div>
              </div>
              {invoices.length === 0 ? (
                <div className="empty-state">No invoices generated yet.</div>
              ) : (
                <>
                  <div className="table-wrapper desktop-table-only">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Visit date</th>
                          <th className="text-right">Net total</th>
                          <th className="text-right">Paid</th>
                          <th className="text-right">Balance</th>
                          <th>Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((inv) => {
                          const { totalAmount, paidAmount, balanceDue } = getInvoiceAmounts(inv);
                          const canPay =
                            (inv.status === 'issued' || inv.status === 'partially_paid') && balanceDue > 0.01;
                          const portalToken = inv.portal_token || inv.portalToken || '';
                          const payTarget = appendPortalToken(`/pay/${inv.id}`, portalToken);
                          const detailTarget = `/bills/${inv.id}`;
                          const receiptTarget = appendPortalToken(`/bills/${inv.id}/receipt`, portalToken);

                          return (
                            <tr key={inv.id}>
                              <td>
                                <span className="uhid-badge">
                                  {inv.invoice_number || String(inv.id).slice(0, 8)}
                                </span>
                              </td>
                              <td className="font-mono text-xs">{inv.visit_date || '—'}</td>
                              <td className="text-right font-mono">₹{totalAmount.toFixed(2)}</td>
                              <td className="text-right font-mono">₹{paidAmount.toFixed(2)}</td>
                              <td className="text-right font-mono font-semibold">₹{balanceDue.toFixed(2)}</td>
                              <td><StatusBadge status={inv.status || 'draft'} /></td>
                              <td>
                                <div className="flex items-center justify-end gap-1.5">
                                  {canPay && (
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-primary"
                                      onClick={() => navigate(payTarget)}
                                    >
                                      Pay now
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-outline"
                                    onClick={() => navigate(detailTarget)}
                                  >
                                    Details
                                  </button>
                                  {inv.status !== 'draft' && (
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline"
                                      onClick={() => navigate(receiptTarget)}
                                    >
                                      Receipt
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

                  <div className="mobile-card-list p-4">
                    {invoices.map((inv) => {
                      const { totalAmount, balanceDue } = getInvoiceAmounts(inv);
                      const canPay =
                        (inv.status === 'issued' || inv.status === 'partially_paid') && balanceDue > 0.01;
                      const portalToken = inv.portal_token || inv.portalToken || '';
                      return (
                        <div key={inv.id} className="mobile-data-card">
                          <div className="flex items-center justify-between gap-2">
                            <span className="uhid-badge">{inv.invoice_number || String(inv.id).slice(0, 8)}</span>
                            <StatusBadge status={inv.status || 'draft'} />
                          </div>
                          <div className="flex justify-between text-xs font-mono">
                            <span className="text-slate-600">Total ₹{totalAmount.toFixed(2)}</span>
                            <span className="font-semibold text-slate-900">Due ₹{balanceDue.toFixed(2)}</span>
                          </div>
                          <div className="flex gap-2 pt-1">
                            {canPay && (
                              <button
                                type="button"
                                className="btn btn-xs btn-primary flex-1"
                                onClick={() => navigate(appendPortalToken(`/pay/${inv.id}`, portalToken))}
                              >
                                Pay now
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-xs btn-outline flex-1"
                              onClick={() => navigate(`/bills/${inv.id}`)}
                            >
                              Details
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'profile' && (
            <section className="panel-card">
              <div className="panel-header">
                <div>
                  <h2>My profile</h2>
                  <p className="panel-sub">
                    UHID: <span className="font-mono">{patient?.uhid}</span> · Contact reception to update demographics
                  </p>
                </div>
              </div>
              <div className="form-grid">
                <div className="field-group">
                  <label className="field-label">Full name</label>
                  <input value={patient?.full_name || ''} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Date of birth</label>
                  <input value={patient?.date_of_birth || ''} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Phone</label>
                  <input value={profileForm.phone} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Email</label>
                  <input value={profileForm.email || '—'} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Gender</label>
                  <input value={profileForm.gender || '—'} disabled style={{ textTransform: 'capitalize' }} />
                </div>
                <div className="field-group">
                  <label className="field-label">Blood group</label>
                  <input value={profileForm.blood_group || '—'} disabled />
                </div>
                <div className="field-group full-span">
                  <label className="field-label">Address</label>
                  <input value={profileForm.address || '—'} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Emergency contact name</label>
                  <input value={profileForm.emergency_contact_name || '—'} disabled />
                </div>
                <div className="field-group">
                  <label className="field-label">Emergency contact phone</label>
                  <input value={profileForm.emergency_contact_phone || '—'} disabled />
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(cancelApptId)}
        onClose={() => setCancelApptId(null)}
        onConfirm={() => {
          const id = cancelApptId;
          setCancelApptId(null);
          if (id) handleCancelAppointment(id);
        }}
        title="Cancel appointment"
        message="Are you sure you want to cancel this upcoming appointment?"
        confirmLabel="Yes, cancel"
        variant="danger"
      />
    </PortalLayout>
  );
}
