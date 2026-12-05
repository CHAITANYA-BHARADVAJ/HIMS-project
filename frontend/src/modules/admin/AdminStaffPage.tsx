import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle,
  Plus,
  ShieldCheck,
  Trash,
  UserPlus,
  UsersFour,
} from '@phosphor-icons/react';
import { adminService, opdService } from '@/services/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { formatDateTime } from '@/lib/format';
import { StaffAccount } from '@/types/hims';
import { Badge, formatStatusLabel } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/DataState';
import { Field, Input, Select } from '@/components/ui/FormControls';
import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { SpotlightCard } from '@/components/ui/SpotlightCard';

const STAFF_ROLES: StaffAccount['role'][] = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'billing',
];

export function AdminStaffPage() {
  const queryClient = useQueryClient();
  const { staffUserId } = useRole();
  const { pushToast } = useToast();

  const [roleFilter, setRoleFilter] = useState<string>('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deletingStaff, setDeletingStaff] = useState<StaffAccount | null>(null);

  const [form, setForm] = useState<{
    username: string;
    full_name: string;
    email: string;
    role: StaffAccount['role'];
    password: string;
    doctor_id: string;
    department_id: string;
  }>({
    username: '',
    full_name: '',
    email: '',
    role: 'receptionist',
    password: '',
    doctor_id: '',
    department_id: '',
  });

  const staffQuery = useQuery({
    queryKey: ['admin-staff', { roleFilter, includeInactive }],
    queryFn: async () =>
      (await adminService.listStaff({ role: roleFilter || undefined, includeInactive })).data || [],
  });

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', 'all'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
  });

  const deptsQuery = useQuery({
    queryKey: ['opd-departments'],
    queryFn: async () => (await opdService.listDepartments()).data || [],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!form.username.trim()) throw new Error('Username / employee ID is required');
      if (!form.full_name.trim()) throw new Error('Full name is required');
      if (form.password.length < 6) throw new Error('Password must be at least 6 characters');

      return (
        await adminService.createStaff({
          username: form.username.trim(),
          full_name: form.full_name.trim(),
          email: form.email.trim() || undefined,
          role: form.role,
          password: form.password,
          doctor_id: form.role === 'doctor' && form.doctor_id ? form.doctor_id : null,
          department_id: form.department_id || null,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      pushToast({
        type: 'success',
        title: `Created account for ${created.full_name}`,
        description: `Role: ${formatStatusLabel(created.role)} · Username: ${created.username}`,
      });
      setCreateOpen(false);
      setForm({
        username: '',
        full_name: '',
        email: '',
        role: 'receptionist',
        password: '',
        doctor_id: '',
        department_id: '',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to create staff account',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteStaff(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      pushToast({
        type: 'info',
        title: `${res.data.full_name} deactivated`,
      });
      setDeletingStaff(null);
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not deactivate staff account',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => adminService.updateStaff(id, { is_active: true }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-staff'] });
      pushToast({ type: 'success', title: `Reactivated ${res.data.full_name}` });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to reactivate account',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const staffList = staffQuery.data || [];
  const doctors = doctorsQuery.data || [];
  const departments = deptsQuery.data || [];

  return (
    <div className="space-y-5">
      <ModuleHeader
        badge="Access Administration"
        title="Staff Accounts & Role Directory"
        description="Provision and manage server-authenticated staff logins across Admin, Physician, Nursing, Front Desk, LIMS, Pharmacy, and Finance desks."
        icon={UsersFour}
        stats={[
          { label: 'Accounts', value: staffList.length, tone: 'accent' },
          {
            label: 'Active',
            value: staffList.filter((s) => s.is_active).length,
          },
        ]}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" weight="bold" />
            Add Staff Account
          </Button>
        }
      />

      <SpotlightCard surface="glass" className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-48">
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">All Roles</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {formatStatusLabel(r)}
                </option>
              ))}
            </Select>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="rounded accent-[var(--accent)]"
            />
            Show deactivated accounts
          </label>
        </div>
      </SpotlightCard>

      {staffQuery.isLoading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : staffQuery.isError ? (
        <ErrorBanner
          title="Unable to load staff accounts"
          error={staffQuery.error}
          onRetry={() => staffQuery.refetch()}
        />
      ) : staffList.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No staff accounts found"
          description="Create a staff login for administrators, doctors, receptionists, or department teams."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" weight="bold" />
              Add Staff Account
            </Button>
          }
        />
      ) : (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-4 py-2.5">Username</th>
                  <th className="px-4 py-2.5">Name & Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Linked Profile / Dept</th>
                  <th className="px-4 py-2.5">Last Login</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {staffList.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[var(--accent)]">
                      {s.username}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">{s.full_name}</div>
                      {s.email && (
                        <div className="text-xs text-[var(--text-muted)]">{s.email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={s.role === 'admin' ? 'teal' : 'blue'}>
                          {formatStatusLabel(s.role)}
                        </Badge>
                        {!s.is_active && <Badge tone="red">Inactive</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {s.doctor?.full_name || s.department?.name || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] tabular-nums">
                      {s.last_login_at ? formatDateTime(s.last_login_at) : 'Never'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {s.is_active ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={s.id === staffUserId}
                          onClick={() => setDeletingStaff(s)}
                          className="text-rose-600 dark:text-rose-400"
                          title={
                            s.id === staffUserId
                              ? 'Cannot deactivate your current active admin account'
                              : 'Deactivate account'
                          }
                        >
                          <Trash className="h-3.5 w-3.5" />
                          Deactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={reactivateMutation.isPending}
                          onClick={() => reactivateMutation.mutate(s.id)}
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          Reactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision New Staff Account"
        subtitle="Creates a server-verified login stored persistently."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
              Create Account
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Username / Employee ID" required>
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="REC-FDK-109"
                className="font-mono"
              />
            </Field>
            <Field label="Role" required>
              <Select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as StaffAccount['role'] })
                }
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {formatStatusLabel(r)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Full Name" required>
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Vikram Rao"
            />
          </Field>

          <Field label="Email Address">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="vikram.rao@hims.hospital"
            />
          </Field>

          <Field label="Initial Password" required hint="Minimum 6 characters.">
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
            />
          </Field>

          {form.role === 'doctor' && (
            <Field label="Link Physician Profile">
              <Select
                value={form.doctor_id}
                onChange={(e) => setForm({ ...form, doctor_id: e.target.value })}
              >
                <option value="">No physician profile linked</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name} {d.department?.code ? `(${d.department.code})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label="Primary Department">
            <Select
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value })}
            >
              <option value="">Hospital-wide / None</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deletingStaff)}
        onClose={() => setDeletingStaff(null)}
        onConfirm={() => deletingStaff && deactivateMutation.mutate(deletingStaff.id)}
        loading={deactivateMutation.isPending}
        danger
        title="Deactivate staff account?"
        description={
          deletingStaff
            ? `${deletingStaff.full_name} (${deletingStaff.username}) will no longer be able to sign in.`
            : ''
        }
        confirmLabel="Deactivate Account"
      />
    </div>
  );
}
