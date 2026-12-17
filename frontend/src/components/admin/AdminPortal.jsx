import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { PortalLayout } from '../common/PortalLayout';
import { StatCard } from '../common/StatCard';
import { StatusBadge } from '../common/StatusBadge';
import { PortalLoadingSkeleton } from '../common/Animations';
import { useToast } from '../common/Toast';
import { ConfirmModal } from '../Modal';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { generateUUID, ROLES, STAFF_ROLES } from '../../types';

export function AdminPortal({ navigate }) {
  const toast = useToast();
  const { user: adminUser, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState('all');
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [loading, setLoading] = useState(true);

  const [staffList, setStaffList] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [showInactiveDoctors, setShowInactiveDoctors] = useState(false);
  const [patientsCount, setPatientsCount] = useState(0);
  const [appointmentsCount, setAppointmentsCount] = useState(0);

  const [staffForm, setStaffForm] = useState({
    role: ROLES.DOCTOR,
    username: '',
    full_name: '',
    email: '',
    password: '',
    department_id: '',
    specialization: '',
  });
  const [creatingStaff, setCreatingStaff] = useState(false);

  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [creatingDept, setCreatingDept] = useState(false);

  const navGroups = [
    {
      label: 'Administration',
      items: [
        { key: 'dashboard', label: 'Overview', icon: 'dashboard' },
        { key: 'staff', label: 'Staff & admins', icon: 'shield' },
        { key: 'departments', label: 'Departments & roster', icon: 'building' },
      ],
    },
    {
      label: 'Finance & billing',
      items: [
        {
          key: 'billing',
          label: 'Billing & finance desk',
          icon: 'receipt',
          hideInMobileBar: true,
          onClick: () => navigate('/billing'),
        },
      ],
    },
  ];

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [staff, depts, docs, pts, appts] = await Promise.all([
        api.getStaff(),
        api.getDepartments(),
        api.getDoctors({ includeInactive: 'true' }),
        api.getPatients('', 100),
        api.getAppointments(),
      ]);
      setStaffList(staff || []);
      setDepartments(depts || []);
      setDoctors(docs || []);
      setPatientsCount(pts.length);
      setAppointmentsCount(appts.length);
      if (depts.length > 0) {
        setStaffForm((prev) => (prev.department_id ? prev : { ...prev, department_id: depts[0].id }));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  async function handleCreateStaff(e) {
    e.preventDefault();
    if (!/^[A-Za-z0-9._-]{3,60}$/.test(staffForm.username.trim())) {
      return toast.error('Username must be 3–60 characters (letters, numbers, ., _, -).');
    }
    if (!staffForm.full_name.trim() || staffForm.password.length < 6) {
      return toast.error('Full name and password (minimum 6 characters) are required.');
    }

    try {
      setCreatingStaff(true);
      let doctorId = null;

      if (staffForm.role === ROLES.DOCTOR) {
        if (!staffForm.department_id) {
          return toast.error('Select a department for the doctor.');
        }
        const createdDoc = await api.createDoctor({
          user_id: generateUUID(),
          full_name: staffForm.full_name,
          specialization: staffForm.specialization,
          department_id: staffForm.department_id,
          is_available: true,
        });
        doctorId = createdDoc.id;
      }

      const createdStaff = await api.createStaff({
        username: staffForm.username,
        email: staffForm.email,
        full_name: staffForm.full_name,
        role: staffForm.role,
        password: staffForm.password,
        doctor_id: doctorId,
        department_id: staffForm.role === ROLES.DOCTOR ? staffForm.department_id : null,
      });

      toast.success(
        `Created ${createdStaff.role} "${createdStaff.full_name}" (${createdStaff.username}).`
      );
      setStaffForm((prev) => ({
        ...prev,
        username: '',
        full_name: '',
        email: '',
        password: '',
        specialization: '',
      }));
      loadAdminData();
    } catch (err) {
      toast.error(err.message || 'Failed to create staff account.');
    } finally {
      setCreatingStaff(false);
    }
  }

  async function handleDeleteStaff(acc) {
    try {
      await api.deleteStaff(acc.id);
      if (acc.role === ROLES.DOCTOR && acc.doctor_id) {
        try {
          await api.deleteDoctor(acc.doctor_id);
        } catch {
          /* ignore if already deactivated */
        }
      }
      toast.success(`Deactivated ${acc.role} "${acc.full_name}".`);
      loadAdminData();
    } catch (err) {
      toast.error(err.message || 'Could not deactivate account.');
    }
  }

  async function handleDeleteBackendDoctor(doc) {
    try {
      await api.deleteDoctor(doc.id);
      const matchingStaff = staffList.find(
        (s) => String(s.doctor_id) === String(doc.id)
      );
      if (matchingStaff) {
        try {
          await api.deleteStaff(matchingStaff.id);
        } catch {
          /* ignore */
        }
      }
      toast.success(`Deactivated doctor "${doc.full_name}".`);
      loadAdminData();
    } catch (err) {
      toast.error(err.message || 'Failed to deactivate doctor.');
    }
  }

  async function handleCreateDepartment(e) {
    e.preventDefault();
    if (!deptForm.name.trim() || !deptForm.code.trim()) {
      return toast.error('Department name and code are required.');
    }
    try {
      setCreatingDept(true);
      const created = await api.createDepartment(deptForm);
      setDepartments((prev) => [...prev, created]);
      setDeptForm({ name: '', code: '' });
      toast.success(`Department ${created.name} (${created.code}) added.`);
    } catch (err) {
      toast.error(err.message || 'Failed to add department.');
    } finally {
      setCreatingDept(false);
    }
  }

  async function handleToggleDoctorAvailability(doc) {
    try {
      const updated = await api.updateDoctor(doc.id, {
        is_available: !doc.is_available,
        is_active: true,
      });
      if (updated) {
        setDoctors((prev) =>
          prev.map((d) => (String(d.id) === String(doc.id) ? { ...d, ...updated } : d))
        );
        toast.success(`${doc.full_name} marked ${!doc.is_available ? 'Available' : 'On Leave'}.`);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update doctor.');
    }
  }

  const doctorAccountsCount = staffList.filter((s) => s.role === ROLES.DOCTOR).length;
  const receptionistAccountsCount = staffList.filter(
    (s) => s.role === ROLES.RECEPTIONIST
  ).length;

  const filteredStaff = staffList.filter((acc) => {
    if (staffRoleFilter !== 'all' && acc.role !== staffRoleFilter) return false;
    const q = staffSearch.trim().toLowerCase();
    if (!q) return true;
    return `${acc.full_name} ${acc.username} ${acc.role} ${acc.email || ''}`
      .toLowerCase()
      .includes(q);
  });

  const visibleDoctors = doctors.filter(
    (d) => showInactiveDoctors || (d.is_active !== false && d.is_available)
  );

  return (
    <PortalLayout
      portalName="Admin portal"
      roleLabel="Admin"
      navGroups={navGroups}
      activeKey={activeTab}
      onSelectNav={setActiveTab}
      user={adminUser}
      onLogout={() => {
        logout();
        navigate('/staff-login');
      }}
      title="Hospital administration"
      subtitle="Staff directory, departments, and OPD roster"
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
        <PortalLoadingSkeleton label="Loading administration panel" />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <>
              <div className="metric-strip">
                <StatCard
                  label="Active doctors"
                  value={doctors.filter((d) => d.is_active !== false).length}
                  note={`${doctorAccountsCount} doctor login accounts`}
                />
                <StatCard
                  label="Receptionists"
                  value={receptionistAccountsCount}
                  note={`${staffList.length} total staff users`}
                />
                <StatCard
                  label="Departments"
                  value={departments.length}
                  note="Active clinical departments"
                />
                <StatCard
                  label="Patients & visits"
                  value={patientsCount}
                  note={`${appointmentsCount} total appointments`}
                />
              </div>

              <div className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]">
                  <h2 className="text-[15px] font-semibold text-slate-900">Administrative controls</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Direct access to staff provisioning, OPD departments, and billing</p>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setActiveTab('staff')}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Staff &amp; admin accounts</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Provision doctors, receptionists, billing clerks, and administrators
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('departments')}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Departments &amp; duty roster</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Add clinical specialties and toggle doctor availability
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/billing')}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Billing &amp; finance desk</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Inspect revenue collections, invoices, and pending dues
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'staff' && (
            <div className="grid-3-1">
              <section className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900">
                      Staff &amp; admin accounts <span className="font-mono text-xs text-slate-500 ml-1">({filteredStaff.length})</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Manage active hospital logins
                    </p>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <select
                      aria-label="Filter by role"
                      className="search-input"
                      value={staffRoleFilter}
                      onChange={(e) => setStaffRoleFilter(e.target.value)}
                    >
                      <option value="all">All roles</option>
                      {STAFF_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <input
                      type="search"
                      aria-label="Search staff accounts"
                      className="search-input flex-1 sm:w-52"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Name, username…"
                    />
                  </div>
                </div>

                <div className="table-wrapper desktop-table-only">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Name &amp; username</th>
                        <th>Role</th>
                        <th>Email</th>
                        <th>Department</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStaff.map((acc) => {
                        const isSelf = acc.id === adminUser?.id;
                        return (
                          <tr key={acc.id}>
                            <td>
                              <div className="font-semibold text-slate-900">{acc.full_name}</div>
                              <div className="sub-detail font-mono">
                                {acc.username} {isSelf ? '· (You)' : ''}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`role-badge ${
                                  acc.role === ROLES.RECEPTIONIST || acc.role === ROLES.BILLING
                                    ? 'is-teal'
                                    : ''
                                }`}
                              >
                                {acc.role.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="text-slate-600">{acc.email || '—'}</td>
                            <td className="text-slate-600">{acc.department?.name || acc.doctor?.specialization || '—'}</td>
                            <td className="text-right">
                              <button
                                type="button"
                                className="btn btn-xs btn-danger-outline"
                                disabled={isSelf}
                                title={
                                  isSelf
                                    ? 'Cannot deactivate your own active Admin session'
                                    : `Deactivate ${acc.role}`
                                }
                                onClick={() => setConfirmTarget({ type: 'staff', record: acc })}
                              >
                                Deactivate
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mobile-card-list p-4">
                  {filteredStaff.map((acc) => {
                    const isSelf = acc.id === adminUser?.id;
                    return (
                      <div key={acc.id} className="mobile-data-card">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900">{acc.full_name}</span>
                          <span className="role-badge">{acc.role.replace(/_/g, ' ')}</span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono">{acc.username} {acc.email ? `· ${acc.email}` : ''}</p>
                        <button
                          type="button"
                          className="btn btn-xs btn-danger-outline w-full"
                          disabled={isSelf}
                          onClick={() => setConfirmTarget({ type: 'staff', record: acc })}
                        >
                          {isSelf ? 'Current session' : 'Deactivate'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-header">
                  <div>
                    <h2>Add staff / admin</h2>
                    <p className="panel-sub">Provision a new hospital account</p>
                  </div>
                </div>

                <form onSubmit={handleCreateStaff} className="space-y-3.5">
                  <div className="field-group">
                    <label htmlFor="adm-role" className="field-label">Role</label>
                    <select
                      id="adm-role"
                      value={staffForm.role}
                      onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                    >
                      {STAFF_ROLES.map((r) => (
                        <option key={r} value={r} style={{ textTransform: 'capitalize' }}>
                          {r.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label htmlFor="adm-user" className="field-label">
                      Username <span className="req">*</span>
                    </label>
                    <input
                      id="adm-user"
                      required
                      value={staffForm.username}
                      onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
                      placeholder={
                        staffForm.role === ROLES.DOCTOR
                          ? 'DOC-OPD-104'
                          : staffForm.role === ROLES.ADMIN
                          ? 'EMP-ADM-002'
                          : staffForm.role === ROLES.BILLING
                          ? 'FIN-REV-502'
                          : 'REC-FDK-103'
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="adm-name" className="field-label">
                      Full name <span className="req">*</span>
                    </label>
                    <input
                      id="adm-name"
                      required
                      value={staffForm.full_name}
                      onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                      placeholder={staffForm.role === ROLES.DOCTOR ? 'Dr. Rohan Mehta' : 'Riya Kapoor'}
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="adm-email" className="field-label">Email</label>
                    <input
                      id="adm-email"
                      type="email"
                      value={staffForm.email}
                      onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                      placeholder="staff@hims.hospital"
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="adm-pass" className="field-label">
                      Password <span className="req">*</span>
                    </label>
                    <input
                      id="adm-pass"
                      type="password"
                      required
                      minLength={6}
                      value={staffForm.password}
                      onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                      placeholder="Minimum 6 characters"
                    />
                  </div>

                  {staffForm.role === ROLES.DOCTOR && (
                    <>
                      <div className="field-group">
                        <label htmlFor="adm-dept" className="field-label">
                          Department <span className="req">*</span>
                        </label>
                        <select
                          id="adm-dept"
                          value={staffForm.department_id}
                          onChange={(e) =>
                            setStaffForm({ ...staffForm, department_id: e.target.value })
                          }
                        >
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field-group">
                        <label htmlFor="adm-spec" className="field-label">Specialization</label>
                        <input
                          id="adm-spec"
                          value={staffForm.specialization}
                          onChange={(e) =>
                            setStaffForm({ ...staffForm, specialization: e.target.value })
                          }
                          placeholder="e.g. Cardiology"
                        />
                      </div>
                    </>
                  )}

                  <button type="submit" className="btn btn-primary w-full" disabled={creatingStaff}>
                    {creatingStaff ? 'Creating…' : `Add ${staffForm.role.replace('_', ' ')}`}
                  </button>
                </form>
              </section>
            </div>
          )}

          {activeTab === 'departments' && (
            <div className="grid-3-1">
              <section className="panel-card p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900">Doctors &amp; departments</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Manage doctor availability and active roster</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showInactiveDoctors}
                      onChange={(e) => setShowInactiveDoctors(e.target.checked)}
                    />
                    <span>Show inactive / on-leave</span>
                  </label>
                </div>

                <div className="table-wrapper desktop-table-only">
                  <table className="hims-table">
                    <thead>
                      <tr>
                        <th>Doctor</th>
                        <th>Department</th>
                        <th>Specialization</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleDoctors.map((d) => (
                        <tr key={d.id}>
                          <td className="font-semibold text-slate-900">{d.full_name}</td>
                          <td>{d.department_name}</td>
                          <td className="text-slate-600">{d.specialization || '—'}</td>
                          <td>
                            <StatusBadge
                              status={d.is_active === false ? 'cancelled' : d.is_available ? 'available' : 'on_leave'}
                              label={d.is_active === false ? 'Deactivated' : d.is_available ? 'Available' : 'On leave'}
                            />
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                className="btn btn-xs btn-outline"
                                onClick={() => handleToggleDoctorAvailability(d)}
                              >
                                {d.is_available ? 'Set on leave' : 'Set available'}
                              </button>
                              {d.is_active !== false && (
                                <button
                                  type="button"
                                  className="btn btn-xs btn-danger-outline"
                                  onClick={() => setConfirmTarget({ type: 'doctor', record: d })}
                                >
                                  Deactivate
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mobile-card-list p-4">
                  {visibleDoctors.map((d) => (
                    <div key={d.id} className="mobile-data-card">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900">{d.full_name}</span>
                        <StatusBadge
                          status={d.is_active === false ? 'cancelled' : d.is_available ? 'available' : 'on_leave'}
                          label={d.is_active === false ? 'Deactivated' : d.is_available ? 'Available' : 'On leave'}
                        />
                      </div>
                      <p className="text-xs text-slate-600">{d.department_name} {d.specialization ? `· ${d.specialization}` : ''}</p>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          className="btn btn-xs btn-outline flex-1"
                          onClick={() => handleToggleDoctorAvailability(d)}
                        >
                          {d.is_available ? 'Set on leave' : 'Set available'}
                        </button>
                        {d.is_active !== false && (
                          <button
                            type="button"
                            className="btn btn-xs btn-danger-outline"
                            onClick={() => setConfirmTarget({ type: 'doctor', record: d })}
                          >
                            Deactivate
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-header">
                  <div>
                    <h2>Add department</h2>
                    <p className="panel-sub">Create a new clinical OPD department</p>
                  </div>
                </div>
                <form onSubmit={handleCreateDepartment} className="space-y-3.5">
                  <div className="field-group">
                    <label htmlFor="adm-dept-name" className="field-label">Department name</label>
                    <input
                      id="adm-dept-name"
                      required
                      value={deptForm.name}
                      onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                      placeholder="e.g. Neurology"
                    />
                  </div>
                  <div className="field-group">
                    <label htmlFor="adm-dept-code" className="field-label">Code (auto-uppercased)</label>
                    <input
                      id="adm-dept-code"
                      required
                      value={deptForm.code}
                      onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                      placeholder="e.g. NEUR"
                    />
                  </div>
                  <button type="submit" className="btn btn-primary w-full" disabled={creatingDept}>
                    {creatingDept ? 'Saving…' : 'Create department'}
                  </button>
                </form>
              </section>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => {
          const target = confirmTarget;
          setConfirmTarget(null);
          if (!target) return;
          if (target.type === 'staff') handleDeleteStaff(target.record);
          if (target.type === 'doctor') handleDeleteBackendDoctor(target.record);
        }}
        title={confirmTarget?.type === 'doctor' ? 'Deactivate doctor' : 'Deactivate staff account'}
        message={`Are you sure you want to deactivate ${confirmTarget?.record?.full_name || 'this account'}?`}
        confirmLabel="Yes, deactivate"
        variant="danger"
      />
    </PortalLayout>
  );
}
