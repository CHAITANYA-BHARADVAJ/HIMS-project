import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { todayYYYYMMDD } from '@/lib/format';
import { patientService } from '@/services/hims';
import { BloodGroup, Gender, Patient } from '@/types/hims';
import { useToast } from '@/context/ToastContext';
import { Drawer } from '@/components/ui/Drawer';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormControls';

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS: Array<{ value: Gender; label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

interface PatientFormState {
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: Gender | '';
  blood_group: BloodGroup | '';
  phone: string;
  email: string;
  address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
}

function patientToForm(p?: Patient | null): PatientFormState {
  return {
    first_name: p?.first_name || '',
    last_name: p?.last_name || '',
    date_of_birth: p?.date_of_birth ? p.date_of_birth.slice(0, 10) : '',
    gender: p?.gender || '',
    blood_group: p?.blood_group || '',
    phone: p?.phone || '',
    email: p?.email || '',
    address: p?.address || '',
    emergency_contact_name: p?.emergency_contact_name || '',
    emergency_contact_phone: p?.emergency_contact_phone || '',
  };
}

export function PatientFormDrawer({
  open,
  onClose,
  patient,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  patient?: Patient | null;
  onSuccess?: (saved: Patient) => void;
}) {
  const isEdit = Boolean(patient);
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [form, setForm] = useState<PatientFormState>(() => patientToForm(patient));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(patientToForm(patient));
      setErrors({});
      setFormError('');
    }
  }, [open, patient]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isEdit && patient) {
        const diff: Record<string, unknown> = {};
        const initial = patientToForm(patient);
        const nullableKeys = new Set<keyof PatientFormState>([
          'gender',
          'blood_group',
          'email',
          'address',
          'emergency_contact_name',
          'emergency_contact_phone',
        ]);
        (Object.keys(form) as Array<keyof PatientFormState>).forEach((k) => {
          const nextVal = form[k].trim();
          const prevVal = initial[k].trim();
          if (nextVal !== prevVal) {
            if (nullableKeys.has(k)) {
              diff[k] = nextVal === '' ? null : nextVal;
            } else if (nextVal !== '') {
              diff[k] = nextVal;
            }
          }
        });
        if (Object.keys(diff).length === 0) {
          throw new Error('No changes detected to update.');
        }
        const res = await patientService.update(patient.id, diff);
        return res.data;
      }

      const res = await patientService.create({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        date_of_birth: form.date_of_birth,
        gender: form.gender || undefined,
        blood_group: form.blood_group || undefined,
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        address: form.address.trim() || undefined,
        emergency_contact_name: form.emergency_contact_name.trim() || undefined,
        emergency_contact_phone: form.emergency_contact_phone.trim() || undefined,
      });
      return res.data;
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['overview-patients'] });
      if (isEdit && patient) {
        queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      }
      pushToast({
        type: 'success',
        title: isEdit ? 'Patient profile updated' : `Registered ${saved.first_name} ${saved.last_name}`,
        description: `UHID: ${saved.uhid}`,
      });
      onSuccess?.(saved);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        const lower = err.message.toLowerCase();
        if (lower.includes('phone') || lower.includes('patients_phone_key')) {
          setErrors((prev) => ({
            ...prev,
            phone: 'This phone number is already registered to another patient.',
          }));
        }
        setFormError(err.message);
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to save patient');
      }
    },
  });

  const validateClient = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.first_name.trim()) next.first_name = 'First name is required';
    if (!form.last_name.trim()) next.last_name = 'Last name is required';
    if (!form.date_of_birth) {
      next.date_of_birth = 'Date of birth is required';
    } else if (form.date_of_birth > todayYYYYMMDD()) {
      next.date_of_birth = 'Date of birth cannot be in the future';
    }
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.trim())) {
      next.phone = 'Use 10-15 digits, optionally prefixed with + (e.g. +919876543210)';
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter a valid email address';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!validateClient()) return;
    mutation.mutate();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Patient · ${patient?.uhid}` : 'Register New Patient'}
      subtitle={
        isEdit
          ? 'UHID is system-assigned and immutable.'
          : 'UHID (HIMS-YYYY-NNNNN) is generated automatically on save.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="patient-form" loading={mutation.isPending}>
            {isEdit ? 'Save Changes' : 'Register Patient'}
          </Button>
        </>
      }
    >
      <form id="patient-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="First Name" required error={errors.first_name}>
            <Input
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              maxLength={100}
              placeholder="Rohan"
              hasError={Boolean(errors.first_name)}
            />
          </Field>

          <Field label="Last Name" required error={errors.last_name}>
            <Input
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              maxLength={100}
              placeholder="Sharma"
              hasError={Boolean(errors.last_name)}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Date of Birth" required error={errors.date_of_birth}>
            <Input
              type="date"
              max={todayYYYYMMDD()}
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
              hasError={Boolean(errors.date_of_birth)}
            />
          </Field>

          <Field label="Gender" error={errors.gender}>
            <Select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value as Gender | '' })}
            >
              <option value="">Select</option>
              {GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Blood Group" error={errors.blood_group}>
            <Select
              value={form.blood_group}
              onChange={(e) => setForm({ ...form, blood_group: e.target.value as BloodGroup | '' })}
            >
              <option value="">Select</option>
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Phone Number"
            required
            error={errors.phone}
            hint="Must be unique (10–15 digits)"
          >
            <Input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+919876543210"
              hasError={Boolean(errors.phone)}
            />
          </Field>

          <Field label="Email Address" error={errors.email}>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="patient@example.com"
              hasError={Boolean(errors.email)}
            />
          </Field>
        </div>

        <Field label="Residential Address" error={errors.address}>
          <Textarea
            rows={2}
            maxLength={500}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Street, area, city"
          />
        </Field>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
            Emergency Contact
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Contact Name" error={errors.emergency_contact_name}>
              <Input
                maxLength={100}
                value={form.emergency_contact_name}
                onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                placeholder="Next of kin name"
              />
            </Field>
            <Field label="Contact Phone" error={errors.emergency_contact_phone}>
              <Input
                maxLength={20}
                value={form.emergency_contact_phone}
                onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                placeholder="+919876500002"
              />
            </Field>
          </div>
        </div>
      </form>
    </Drawer>
  );
}
