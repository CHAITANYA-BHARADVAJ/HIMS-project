import { useCallback, useEffect, useMemo, useState } from 'react';
import { PortalLayout } from '../common/PortalLayout';
import { StatCard } from '../common/StatCard';
import { StatusBadge } from '../common/StatusBadge';
import { PortalLoadingSkeleton } from '../common/Animations';
import { useToast } from '../common/Toast';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { LIVE_DATABASE_ITEMS } from '../../data/catalog';
import DrugAutocomplete from './DrugAutocomplete';
import {
  computeSuggestionsTotalRupees,
  estimatePrescriptionQuantity,
  getSyncedBillingChargesForPatient,
  matchDrugFromCatalog,
  saveSyncedConsultationForBilling,
} from '../../utils/prescriptionBillingSync';
import { LAB_PRIORITY_ENUM } from '../../types';

const APPT_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'checked_in', label: 'Checked in' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'completed', label: 'Completed' },
];

export function DoctorPortal({ navigate }) {
  const toast = useToast();
  const { user: doctorUser, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);

  const [appointments, setAppointments] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [consultations, setConsultations] = useState([]);
  const [labTests, setLabTests] = useState([]);
  const [labOrders, setLabOrders] = useState([]);
  const [drugs, setDrugs] = useState([]);

  const [patientSearch, setPatientSearch] = useState('');
  const [apptStatusFilter, setApptStatusFilter] = useState('all');

  // Consultation form state
  const [selectedApptId, setSelectedApptId] = useState('');
  const [existingConsultId, setExistingConsultId] = useState(null);
  const [consultForm, setConsultForm] = useState({
    chief_complaint: '',
    examination_notes: '',
    diagnosis: '',
    follow_up_date: '',
    status: 'completed',
  });
  const [meds, setMeds] = useState([
    { drug_name: '', dosage: '', frequency: '', duration_days: '', quantity: '', drug_id: '', unit_price: null, unit: '' },
  ]);
  const [savingConsult, setSavingConsult] = useState(false);
  const [lastSyncedBilling, setLastSyncedBilling] = useState(null);

  // Lab order form state
  const [labForm, setLabForm] = useState({
    patient_id: '',
    test_id: '',
    priority: 'routine',
  });
  const [orderingLab, setOrderingLab] = useState(false);

  const navGroups = [
    {
      label: 'Clinical',
      items: [
        { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
        { key: 'appointments', label: 'OPD queue', icon: 'calendar' },
        { key: 'patients', label: 'Patients', icon: 'users' },
        { key: 'consultation', label: 'Consultation', icon: 'stethoscope' },
      ],
    },
    {
      label: 'Diagnostics',
      items: [
        { key: 'lab-orders', label: 'Lab orders', icon: 'flask' },
        { key: 'prescriptions', label: 'Prescriptions', icon: 'prescription' },
      ],
    },
    {
      label: 'Finance',
      items: [
        {
          key: 'billing',
          label: 'Billing & invoices',
          icon: 'receipt',
          hideInMobileBar: true,
          onClick: () => navigate('/billing'),
        },
      ],
    },
  ];

  const loadDoctorData = useCallback(async () => {
    setLoading(true);
    try {
      const [appts, pts, docs, cons, tests, orders, inventoryDrugs] = await Promise.all([
        api.getAppointments({ limit: 100 }),
        api.getPatients('', 100),
        doctorUser?.doctor_id ? Promise.resolve([]) : api.getDoctors(),
        api.getConsultations(doctorUser?.doctor_id ? { doctorId: doctorUser.doctor_id } : {}),
        api.getLabTests(),
        api.getLabOrders(),
        api.getDrugs(),
      ]);
      setAppointments(appts);
      setPatients(pts);
      setDoctors(docs);
      setConsultations(cons);
      setLabTests(tests);
      setLabOrders(orders);

      const fallbackDrugs = LIVE_DATABASE_ITEMS.filter((i) => i.charge_type === 'pharmacy').map((i) => ({
        id: i.id,
        name: i.name,
        generic_name: i.genericName,
        category: i.category,
        unit: i.unit,
        price_per_unit: i.unit_price,
      }));
      setDrugs(inventoryDrugs && inventoryDrugs.length > 0 ? inventoryDrugs : fallbackDrugs);

      if (pts.length > 0) {
        setLabForm((p) => (p.patient_id ? p : { ...p, patient_id: pts[0].id }));
      }
      if (tests.length > 0) {
        setLabForm((p) => (p.test_id ? p : { ...p, test_id: tests[0].id }));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load doctor workspace.');
    } finally {
      setLoading(false);
    }
  }, [doctorUser?.doctor_id, toast]);

  useEffect(() => {
    loadDoctorData();
  }, [loadDoctorData]);

  const patientMap = useMemo(
    () => new Map(patients.map((p) => [String(p.id), p])),
    [patients]
  );

  const myAppointments = useMemo(() => {
    if (!doctorUser?.doctor_id) return appointments;
    return appointments.filter(
      (a) => String(a.doctor_id) === String(doctorUser.doctor_id)
    );
  }, [appointments, doctorUser?.doctor_id]);

  const activeQueue = myAppointments.filter(
    (a) => a.status !== 'cancelled' && a.status !== 'no_show' && a.status !== 'completed'
  );

  const filteredAppointments = useMemo(() => {
    if (apptStatusFilter === 'all') return myAppointments;
    return myAppointments.filter((a) => a.status === apptStatusFilter);
  }, [myAppointments, apptStatusFilter]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.full_name?.toLowerCase().includes(q) ||
        p.uhid?.toLowerCase().includes(q) ||
        p.phone?.includes(q)
    );
  }, [patients, patientSearch]);

  const allPrescriptions = useMemo(() => {
    const rows = [];
    for (const c of consultations) {
      const items = c.prescriptions || c.prescription_items || [];
      for (const item of items) {
        rows.push({ ...item, patient_id: c.patient_id, created_at: c.created_at });
      }
    }
    return rows;
  }, [consultations]);

  // Strict 1:1 Consultation check: GET /api/clinical/appointment/:appointmentId first
  async function openConsultationForAppointment(appt) {
    setSelectedApptId(appt.id);
    setActiveTab('consultation');
    setExistingConsultId(null);
    setLastSyncedBilling(null);
    if (appt.patient_id) {
      setLabForm((p) => ({ ...p, patient_id: appt.patient_id }));
    }
    if (appt.status === 'checked_in') {
      api.updateAppointmentStatus(appt.id, 'in_progress').catch(() => {});
    }
    setConsultForm({
      chief_complaint: appt.notes || '',
      examination_notes: '',
      diagnosis: '',
      follow_up_date: '',
      status: 'completed',
    });
    setMeds([
      { drug_name: '', dosage: '', frequency: '', duration_days: '', quantity: '', drug_id: '', unit_price: null, unit: '' },
    ]);

    try {
      const existing = await api.getConsultationByAppointment(appt.id);
      if (existing) {
        setExistingConsultId(existing.id);
        setConsultForm({
          chief_complaint: existing.chief_complaint || '',
          examination_notes: existing.examination_notes || '',
          diagnosis: existing.diagnosis || '',
          follow_up_date: existing.follow_up_date || '',
          status: existing.status || 'completed',
        });
        const existingMeds = existing.prescriptions || existing.prescription_items || [];
        const syncedCharges = getSyncedBillingChargesForPatient(appt.patient_id, { includeBilled: true });
        if (existingMeds.length > 0) {
          setMeds(
            existingMeds.map((m) => {
              const matched = matchDrugFromCatalog(m.drug_name, drugs);
              const matchedSynced = syncedCharges.find(
                (s) =>
                  (m.id && String(s.rx_id) === String(m.id)) ||
                  String(s.drug_name || '').toLowerCase() === String(m.drug_name || '').toLowerCase()
              );
              return {
                id: m.id || '',
                drug_name: m.drug_name || '',
                dosage: m.dosage || '',
                frequency: m.frequency || '',
                duration_days: m.duration_days ? String(m.duration_days) : '',
                quantity: matchedSynced?.quantity ? String(matchedSynced.quantity) : '',
                drug_id: matched?.id || '',
                unit_price: matched ? Number(matched.price_per_unit ?? 0) : null,
                unit: matched?.unit || '',
              };
            })
          );
        }
      }
    } catch {
      /* treat as new */
    }
  }

  async function handleSaveConsultation(e) {
    e.preventDefault();
    const appt = appointments.find((a) => String(a.id) === String(selectedApptId));
    if (!appt) return toast.error('Select an appointment first.');

    const doctorId = doctorUser?.doctor_id || doctors[0]?.id;
    if (!doctorId) return toast.error('Missing doctor ID.');

    const activeMeds = meds.filter((m) => m.drug_name.trim());
    const toApiPrescription = (m) => ({
      drug_name: m.drug_name.trim(),
      dosage: m.dosage.trim() || undefined,
      frequency: m.frequency.trim() || undefined,
      duration_days: m.duration_days ? Number(m.duration_days) : undefined,
    });
    const validMeds = activeMeds.map(toApiPrescription);

    try {
      setSavingConsult(true);
      let saved;
      let syncedPrescriptions = [];

      if (existingConsultId) {
        saved = await api.updateConsultation(existingConsultId, consultForm);
        const unsavedMeds = activeMeds.filter((m) => !m.id);
        const addedItems = unsavedMeds.length > 0
          ? await api.addPrescriptions(existingConsultId, unsavedMeds.map(toApiPrescription))
          : [];
        const serverRx = Array.isArray(addedItems) ? addedItems : [];
        let addedIdx = 0;
        syncedPrescriptions = activeMeds.map((m) => {
          const assignedId = m.id || serverRx[addedIdx++]?.id || '';
          return {
            ...m,
            id: assignedId,
            duration_days: m.duration_days ? Number(m.duration_days) : undefined,
            quantity: m.quantity ? Number(m.quantity) : undefined,
          };
        });
        setMeds((prev) => {
          let nextAddedIdx = 0;
          return prev.map((m) => {
            if (!m.drug_name.trim() || m.id) return m;
            return { ...m, id: serverRx[nextAddedIdx++]?.id || m.id || '' };
          });
        });
        toast.success('Consultation updated & synced to Billing.');
      } else {
        saved = await api.createConsultation({
          patient_id: appt.patient_id,
          appointment_id: appt.id,
          doctor_id: doctorId,
          ...consultForm,
          prescriptions: validMeds.length > 0 ? validMeds : undefined,
        });
        setExistingConsultId(saved.id);
        await api.updateAppointmentStatus(appt.id, 'completed');
        const serverRx = saved?.prescriptions || saved?.prescription_items || [];
        syncedPrescriptions = activeMeds.map((m, idx) => ({
          ...m,
          id: serverRx[idx]?.id || '',
          duration_days: m.duration_days ? Number(m.duration_days) : undefined,
          quantity: m.quantity ? Number(m.quantity) : undefined,
        }));
        setMeds((prev) => {
          let savedIdx = 0;
          return prev.map((m) => {
            if (!m.drug_name.trim()) return m;
            return { ...m, id: serverRx[savedIdx++]?.id || m.id || '' };
          });
        });
        toast.success('Consultation & prescription saved and synced to Billing.');
      }

      const pt = patientMap.get(String(appt.patient_id));
      const consultId = saved?.id || existingConsultId;
      const syncedRows = saveSyncedConsultationForBilling({
        patient_id: appt.patient_id,
        patient_name: pt?.full_name || '',
        patient_uhid: pt?.uhid || '',
        patient_phone: pt?.phone || '',
        consultation_id: consultId,
        doctor_name: doctorUser?.full_name || '',
        chief_complaint: consultForm.chief_complaint,
        diagnosis: consultForm.diagnosis,
        prescriptions: syncedPrescriptions,
        drugsCatalog: drugs,
      });

      setLastSyncedBilling({
        patientName: pt?.full_name || 'Patient',
        patientUhid: pt?.uhid || '',
        itemCount: syncedRows.length,
        estimatedTotal: computeSuggestionsTotalRupees(syncedRows),
      });

      loadDoctorData();
    } catch (err) {
      toast.error(err.message || 'Failed to save consultation.');
    } finally {
      setSavingConsult(false);
    }
  }

  async function handleOrderLab(e) {
    e.preventDefault();
    const doctorId = doctorUser?.doctor_id || doctors[0]?.id;
    const testObj = labTests.find((t) => String(t.id) === String(labForm.test_id));
    if (!labForm.patient_id || !labForm.test_id || !doctorId) {
      return toast.error('Select patient and lab test.');
    }

    try {
      setOrderingLab(true);
      const created = await api.createLabOrder({
        patient_id: labForm.patient_id,
        ordered_by: doctorId,
        priority: labForm.priority,
        items: [{ test_id: labForm.test_id, test_name: testObj?.test_name }],
      });
      setLabOrders((prev) => [created, ...prev]);
      toast.success('Lab order submitted to LIMS.');
    } catch (err) {
      toast.error(err.message || 'Failed to submit lab order.');
    } finally {
      setOrderingLab(false);
    }
  }

  async function handleStatusChange(apptId, status) {
    try {
      await api.updateAppointmentStatus(apptId, status);
      setAppointments((prev) =>
        prev.map((a) => (String(a.id) === String(apptId) ? { ...a, status } : a))
      );
      toast.success(`Status updated to ${status.replace(/_/g, ' ')}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to update status.');
    }
  }

  return (
    <PortalLayout
      portalName="Doctor portal"
      roleLabel="Doctor"
      navGroups={navGroups}
      activeKey={activeTab}
      onSelectNav={setActiveTab}
      user={doctorUser}
      onLogout={() => {
        logout();
        navigate('/staff-login');
      }}
      title="Clinical workspace"
      subtitle={`${doctorUser?.full_name || 'Doctor'} · ${doctorUser?.specialization || 'OPD'}`}
      topbarActions={
        <button
          type="button"
          className="btn btn-xs btn-outline"
          onClick={() => navigate('/billing')}
        >
          Billing desk
        </button>
      }
    >
      {loading ? (
        <PortalLoadingSkeleton label="Loading clinical workspace" />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <>
              <div className="metric-strip">
                <StatCard
                  label="My OPD queue"
                  value={activeQueue.length}
                  note="Active & scheduled patients"
                />
                <StatCard
                  label="Consultations"
                  value={consultations.length}
                  note="Recorded EMR encounters"
                />
                <StatCard
                  label="Lab orders"
                  value={labOrders.length}
                  note={`${labOrders.filter((l) => l.status === 'pending').length} pending`}
                />
                <StatCard
                  label="Registered patients"
                  value={patients.length}
                  note="Hospital patient directory"
                />
              </div>

              <section className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900">Active queue</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Open a patient encounter to record EMR &amp; prescription</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    onClick={() => setActiveTab('appointments')}
                  >
                    All visits
                  </button>
                </div>

                {activeQueue.length === 0 ? (
                  <div className="empty-state">No active appointments in your queue.</div>
                ) : (
                  <>
                    <div className="table-wrapper desktop-table-only">
                      <table className="hims-table">
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Patient</th>
                            <th>Date / Slot</th>
                            <th>Status</th>
                            <th className="text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeQueue.slice(0, 8).map((a) => {
                            const pt = patientMap.get(String(a.patient_id));
                            return (
                              <tr key={a.id}>
                                <td><span className="token-pill">#{a.token_number || '—'}</span></td>
                                <td>
                                  <div className="font-semibold text-slate-900">{pt?.full_name || 'Patient'}</div>
                                  <div className="sub-detail font-mono">{pt?.uhid || a.patient_id}</div>
                                </td>
                                <td className="font-mono text-xs text-slate-700">
                                  {a.date} · {a.slot}
                                </td>
                                <td><StatusBadge status={a.status} /></td>
                                <td className="text-right">
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-primary"
                                    onClick={() => openConsultationForAppointment(a)}
                                  >
                                    Consult
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="mobile-card-list p-4">
                      {activeQueue.slice(0, 8).map((a) => {
                        const pt = patientMap.get(String(a.patient_id));
                        return (
                          <div key={a.id} className="mobile-data-card">
                            <div className="flex items-center justify-between gap-2">
                              <span className="token-pill">#{a.token_number || '—'}</span>
                              <StatusBadge status={a.status} />
                            </div>
                            <div>
                              <p className="font-semibold text-sm text-slate-900">{pt?.full_name || 'Patient'}</p>
                              <p className="text-xs text-slate-500 font-mono">{a.date} · {a.slot}</p>
                            </div>
                            <button
                              type="button"
                              className="btn btn-xs btn-primary w-full"
                              onClick={() => openConsultationForAppointment(a)}
                            >
                              Open consultation
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            </>
          )}

          {activeTab === 'appointments' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">OPD appointments</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Manage patient check-ins and launch EMR consultations</p>
                </div>
                <div className="segmented-bar" role="tablist" aria-label="Filter appointments by status">
                  {APPT_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={apptStatusFilter === f.id}
                      onClick={() => setApptStatusFilter(f.id)}
                      className={`segmented-tab ${apptStatusFilter === f.id ? 'active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAppointments.length === 0 ? (
                <div className="empty-state">No appointments match the selected filter.</div>
              ) : (
                <>
                  <div className="table-wrapper desktop-table-only">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>Token</th>
                          <th>Patient</th>
                          <th>Date / Slot</th>
                          <th>Notes</th>
                          <th>Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAppointments.map((a) => {
                          const pt = patientMap.get(String(a.patient_id));
                          return (
                            <tr key={a.id}>
                              <td><span className="token-pill">#{a.token_number || '—'}</span></td>
                              <td>
                                <div className="font-semibold text-slate-900">{pt?.full_name || 'Patient'}</div>
                                <div className="sub-detail font-mono">{pt?.uhid}</div>
                              </td>
                              <td className="font-mono text-xs text-slate-700">{a.date} · {a.slot}</td>
                              <td className="text-slate-600">{a.notes || '—'}</td>
                              <td><StatusBadge status={a.status} /></td>
                              <td>
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-primary"
                                    onClick={() => openConsultationForAppointment(a)}
                                  >
                                    Consult
                                  </button>
                                  {a.status === 'checked_in' && (
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline"
                                      onClick={() => handleStatusChange(a.id, 'in_progress')}
                                    >
                                      Start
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
                    {filteredAppointments.map((a) => {
                      const pt = patientMap.get(String(a.patient_id));
                      return (
                        <div key={a.id} className="mobile-data-card">
                          <div className="flex items-center justify-between gap-2">
                            <span className="token-pill">#{a.token_number || '—'}</span>
                            <StatusBadge status={a.status} />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-slate-900">{pt?.full_name || 'Patient'}</p>
                            <p className="text-xs text-slate-500 font-mono">{a.date} · {a.slot}</p>
                            {a.notes && <p className="text-xs text-slate-600 mt-1">{a.notes}</p>}
                          </div>
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              className="btn btn-xs btn-primary flex-1"
                              onClick={() => openConsultationForAppointment(a)}
                            >
                              Consult
                            </button>
                            {a.status === 'checked_in' && (
                              <button
                                type="button"
                                className="btn btn-xs btn-outline"
                                onClick={() => handleStatusChange(a.id, 'in_progress')}
                              >
                                Start
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'patients' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-slate-900">Patients directory</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Search by name, UHID, or phone</p>
                </div>
                <input
                  type="search"
                  aria-label="Search patients"
                  className="search-input w-full sm:w-64"
                  placeholder="Search patient…"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                />
              </div>

              {filteredPatients.length === 0 ? (
                <div className="empty-state">No patients match your search.</div>
              ) : (
                <>
                  <div className="table-wrapper desktop-table-only">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>UHID</th>
                          <th>Name</th>
                          <th>Age / Gender</th>
                          <th>Blood group</th>
                          <th>Phone</th>
                          <th className="text-right">Billing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPatients.map((p) => (
                          <tr key={p.id}>
                            <td><span className="uhid-badge">{p.uhid}</span></td>
                            <td className="font-semibold text-slate-900">{p.full_name}</td>
                            <td className="capitalize text-slate-700">{p.age} yrs · {p.gender}</td>
                            <td>{p.blood_group ? <span className="blood-badge">{p.blood_group}</span> : '—'}</td>
                            <td className="font-mono text-slate-700">{p.phone}</td>
                            <td className="text-right">
                              <button
                                type="button"
                                className="btn btn-xs btn-outline"
                                onClick={() => navigate(`/bills?search=${encodeURIComponent(p.uhid || p.full_name)}`)}
                              >
                                View bills
                              </button>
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
                          <span className="uhid-badge">{p.uhid}</span>
                          {p.blood_group && <span className="blood-badge">{p.blood_group}</span>}
                        </div>
                        <p className="font-semibold text-sm text-slate-900">{p.full_name}</p>
                        <p className="text-xs text-slate-600 capitalize">{p.age} yrs · {p.gender} · <span className="font-mono">{p.phone}</span></p>
                        <button
                          type="button"
                          className="btn btn-xs btn-outline w-full mt-1"
                          onClick={() => navigate(`/bills?search=${encodeURIComponent(p.uhid || p.full_name)}`)}
                        >
                          View bills
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'consultation' && (
            <section className="panel-card">
              <div className="panel-header">
                <div>
                  <h2>EMR consultation &amp; prescription</h2>
                  <p className="panel-sub">
                    {existingConsultId
                      ? 'Editing existing consultation record'
                      : 'Create new clinical consultation'}
                  </p>
                </div>
                <select
                  aria-label="Select active appointment"
                  className="search-input w-full sm:w-auto"
                  value={selectedApptId}
                  onChange={(e) => {
                    const found = appointments.find((a) => String(a.id) === e.target.value);
                    if (found) openConsultationForAppointment(found);
                  }}
                >
                  <option value="">Select appointment…</option>
                  {activeQueue.map((a) => {
                    const pt = patientMap.get(String(a.patient_id));
                    return (
                      <option key={a.id} value={a.id}>
                        #{a.token_number || 'T'} · {pt?.full_name || 'Patient'} ({a.date})
                      </option>
                    );
                  })}
                </select>
              </div>

              <form onSubmit={handleSaveConsultation} className="form-grid">
                <div className="field-group full-span">
                  <label htmlFor="doc-chief-complaint" className="field-label">Chief complaint</label>
                  <input
                    id="doc-chief-complaint"
                    value={consultForm.chief_complaint}
                    onChange={(e) =>
                      setConsultForm({ ...consultForm, chief_complaint: e.target.value })
                    }
                    placeholder="e.g. Fever and cough for 3 days"
                  />
                </div>
                <div className="field-group full-span">
                  <label htmlFor="doc-exam-notes" className="field-label">Examination notes</label>
                  <textarea
                    id="doc-exam-notes"
                    rows={3}
                    value={consultForm.examination_notes}
                    onChange={(e) =>
                      setConsultForm({ ...consultForm, examination_notes: e.target.value })
                    }
                    placeholder="Vitals, clinical findings, observations…"
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="doc-diagnosis" className="field-label">Diagnosis</label>
                  <input
                    id="doc-diagnosis"
                    value={consultForm.diagnosis}
                    onChange={(e) => setConsultForm({ ...consultForm, diagnosis: e.target.value })}
                    placeholder="e.g. Viral upper respiratory infection"
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="doc-followup" className="field-label">Follow-up date</label>
                  <input
                    id="doc-followup"
                    type="date"
                    value={consultForm.follow_up_date}
                    onChange={(e) =>
                      setConsultForm({ ...consultForm, follow_up_date: e.target.value })
                    }
                  />
                </div>

                <div className="field-group full-span pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <span className="field-label">Prescription items</span>
                      <p className="text-[11px] text-slate-500">
                        Suggested from Pharmacy Inventory and automatically synced to Billing
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      onClick={() =>
                        setMeds([
                          ...meds,
                          { drug_name: '', dosage: '', frequency: '', duration_days: '', quantity: '', drug_id: '', unit_price: null, unit: '' },
                        ])
                      }
                    >
                      Add medicine
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    <div
                      className="prescription-grid-row hidden md:grid gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-0.5"
                      style={{ gridTemplateColumns: '2.1fr 1fr 1fr 0.7fr 0.7fr auto' }}
                    >
                      <span>Medicine (Inventory)</span>
                      <span>Dosage</span>
                      <span>Frequency</span>
                      <span>Days</span>
                      <span>Qty</span>
                      <span className="w-6" aria-hidden="true" />
                    </div>
                    {meds.map((m, idx) => {
                      const matchedDrug =
                        (m.drug_id && drugs.find((d) => String(d.id) === String(m.drug_id))) ||
                        matchDrugFromCatalog(m.drug_name, drugs);
                      const unitPrice = m.unit_price ?? (matchedDrug ? Number(matchedDrug.price_per_unit ?? 0) : null);
                      const estQty = estimatePrescriptionQuantity({
                        frequency: m.frequency,
                        duration_days: m.duration_days,
                        quantity: m.quantity,
                      });
                      const unitLabel = m.unit || matchedDrug?.unit || 'unit';

                      return (
                        <div key={idx} className="space-y-1">
                          <div
                            className="prescription-grid-row grid gap-2 items-center"
                            style={{ gridTemplateColumns: '2.1fr 1fr 1fr 0.7fr 0.7fr auto' }}
                          >
                            <DrugAutocomplete
                              value={m.drug_name}
                              drugs={drugs}
                              ariaLabel={`Medicine ${idx + 1} drug name`}
                              placeholder="Search drug inventory…"
                              onChange={(val) => {
                                const next = [...meds];
                                next[idx] = {
                                  ...next[idx],
                                  drug_name: val,
                                  drug_id: '',
                                  unit_price: null,
                                  unit: '',
                                };
                                setMeds(next);
                              }}
                              onSelect={(drug) => {
                                const next = [...meds];
                                next[idx] = {
                                  ...next[idx],
                                  drug_name: drug.name,
                                  drug_id: drug.id || '',
                                  unit_price: Number(drug.price_per_unit ?? 0),
                                  unit: drug.unit || 'unit',
                                };
                                setMeds(next);
                              }}
                            />
                            <input
                              className="hims-input"
                              aria-label={`Medicine ${idx + 1} dosage`}
                              placeholder="Dosage (500mg)"
                              value={m.dosage}
                              onChange={(e) => {
                                const next = [...meds];
                                next[idx].dosage = e.target.value;
                                setMeds(next);
                              }}
                            />
                            <input
                              className="hims-input"
                              aria-label={`Medicine ${idx + 1} frequency`}
                              placeholder="Freq (1-0-1)"
                              value={m.frequency}
                              onChange={(e) => {
                                const next = [...meds];
                                next[idx].frequency = e.target.value;
                                setMeds(next);
                              }}
                            />
                            <input
                              className="hims-input"
                              aria-label={`Medicine ${idx + 1} duration days`}
                              type="number"
                              min="1"
                              placeholder="Days"
                              value={m.duration_days}
                              onChange={(e) => {
                                const next = [...meds];
                                next[idx].duration_days = e.target.value;
                                setMeds(next);
                              }}
                            />
                            <input
                              className="hims-input"
                              aria-label={`Medicine ${idx + 1} billing quantity`}
                              type="number"
                              min="1"
                              placeholder={`Qty (${estQty})`}
                              value={m.quantity}
                              onChange={(e) => {
                                const next = [...meds];
                                next[idx].quantity = e.target.value;
                                setMeds(next);
                              }}
                            />
                            <button
                              type="button"
                              aria-label={`Remove medicine row ${idx + 1}`}
                              className="btn btn-xs btn-danger-outline"
                              onClick={() => setMeds(meds.filter((_, i) => i !== idx))}
                            >
                              ×
                            </button>
                          </div>
                          {m.drug_name.trim() && unitPrice !== null && (
                            <p className="text-[11px] text-teal-800 font-mono pl-1">
                              Inventory rate: ₹{Number(unitPrice).toFixed(2)}/{unitLabel} · Billing qty: {estQty} (₹{(Number(unitPrice) * estQty).toFixed(2)})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {lastSyncedBilling && (
                  <div
                    role="status"
                    className="field-group full-span p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950"
                  >
                    <div>
                      <p className="font-semibold">
                        Synced to Billing Desk for {lastSyncedBilling.patientName}
                      </p>
                      <p className="text-emerald-800 mt-0.5">
                        {lastSyncedBilling.itemCount} billable item(s) ready (Est. ₹{lastSyncedBilling.estimatedTotal.toFixed(2)}) — auto-loads when Billing opens a new invoice.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      onClick={() =>
                        navigate(`/bills?search=${encodeURIComponent(lastSyncedBilling.patientUhid || lastSyncedBilling.patientName)}`)
                      }
                    >
                      View patient bills
                    </button>
                  </div>
                )}

                <div className="field-group full-span flex-row justify-end pt-2 border-t border-slate-200">
                  <button type="submit" className="btn btn-primary" disabled={savingConsult}>
                    {savingConsult ? 'Saving…' : 'Save & sync to billing'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {activeTab === 'lab-orders' && (
            <div className="grid-3-1">
              <section className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]">
                  <h2 className="text-[15px] font-semibold text-slate-900">Laboratory orders</h2>
                  <p className="text-xs text-slate-500 mt-0.5">LIMS diagnostic requests</p>
                </div>
                {labOrders.length === 0 ? (
                  <div className="empty-state">No laboratory orders submitted yet.</div>
                ) : (
                  <div className="table-wrapper">
                    <table className="hims-table">
                      <thead>
                        <tr>
                          <th>Order ID</th>
                          <th>Patient</th>
                          <th>Priority</th>
                          <th>Status</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {labOrders.map((o) => (
                          <tr key={o.id}>
                            <td><span className="uhid-badge">{String(o.id).slice(0, 8)}</span></td>
                            <td className="font-medium text-slate-900">{patientMap.get(String(o.patient_id))?.full_name || 'Patient'}</td>
                            <td><StatusBadge status={o.priority || 'routine'} /></td>
                            <td><StatusBadge status={o.status || 'pending'} /></td>
                            <td className="font-mono text-xs text-slate-600">{new Date(o.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="panel-card">
                <div className="panel-header">
                  <div>
                    <h2>Order lab test</h2>
                    <p className="panel-sub">Submit directly to LIMS</p>
                  </div>
                </div>
                <form onSubmit={handleOrderLab} className="space-y-3.5">
                  <div className="field-group">
                    <label htmlFor="lab-patient" className="field-label">Patient</label>
                    <select
                      id="lab-patient"
                      value={labForm.patient_id}
                      onChange={(e) => setLabForm({ ...labForm, patient_id: e.target.value })}
                    >
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>{p.full_name} ({p.uhid})</option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label htmlFor="lab-test" className="field-label">Lab test</label>
                    <select
                      id="lab-test"
                      value={labForm.test_id}
                      onChange={(e) => setLabForm({ ...labForm, test_id: e.target.value })}
                    >
                      {labTests.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.test_name} ({t.test_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label htmlFor="lab-priority" className="field-label">Priority</label>
                    <select
                      id="lab-priority"
                      value={labForm.priority}
                      onChange={(e) => setLabForm({ ...labForm, priority: e.target.value })}
                    >
                      {LAB_PRIORITY_ENUM.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="btn btn-primary w-full" disabled={orderingLab}>
                    {orderingLab ? 'Submitting…' : 'Submit lab order'}
                  </button>
                </form>
              </section>
            </div>
          )}

          {activeTab === 'prescriptions' && (
            <section className="panel-card p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h2 className="text-[15px] font-semibold text-slate-900">Issued prescriptions</h2>
                <p className="text-xs text-slate-500 mt-0.5">Medications prescribed across consultations</p>
              </div>
              {allPrescriptions.length === 0 ? (
                <div className="empty-state">No prescriptions issued yet.</div>
              ) : (
                <div className="table-wrapper">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Drug</th>
                        <th>Dosage</th>
                        <th>Frequency</th>
                        <th>Duration</th>
                        <th>Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allPrescriptions.map((p, idx) => {
                        const synced = getSyncedBillingChargesForPatient(p.patient_id, { includeBilled: true }).find(
                          (s) =>
                            (p.id && String(s.rx_id) === String(p.id)) ||
                            String(s.drug_name || '').toLowerCase() === String(p.drug_name || '').toLowerCase()
                        );
                        const displayQty = synced?.quantity || estimatePrescriptionQuantity(p);
                        return (
                          <tr key={p.id || idx}>
                            <td className="text-slate-700">{patientMap.get(String(p.patient_id))?.full_name || 'Patient'}</td>
                            <td className="font-semibold text-slate-900">{p.drug_name}</td>
                            <td className="font-mono text-xs">{p.dosage || '—'}</td>
                            <td className="font-mono text-xs">{p.frequency || '—'}</td>
                            <td className="font-mono text-xs">{p.duration_days ? `${p.duration_days} days` : '—'}</td>
                            <td className="font-mono text-xs font-semibold text-slate-900">{displayQty}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </PortalLayout>
  );
}
