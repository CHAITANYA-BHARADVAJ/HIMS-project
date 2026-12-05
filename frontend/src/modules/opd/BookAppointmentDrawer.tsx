import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { toLocalDateTimeInputValue } from '@/lib/format';
import { opdService } from '@/services/hims';
import { Appointment, Patient } from '@/types/hims';
import { useToast } from '@/context/ToastContext';
import { Drawer } from '@/components/ui/Drawer';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormControls';
import { PatientSelect } from '@/components/ui/PatientSelect';

export function BookAppointmentDrawer({
  open,
  onClose,
  initialPatientId = '',
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  initialPatientId?: string;
  onSuccess?: (apt: Appointment) => void;
}) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [patientId, setPatientId] = useState(initialPatientId);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [scheduledLocal, setScheduledLocal] = useState(() => toLocalDateTimeInputValue());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (open) {
      setPatientId(initialPatientId || '');
      setSelectedPatient(null);
      setDoctorId('');
      setScheduledLocal(toLocalDateTimeInputValue());
      setNotes('');
      setFormError('');
    }
  }, [open, initialPatientId]);

  const deptsQuery = useQuery({
    queryKey: ['opd-departments'],
    queryFn: async () => (await opdService.listDepartments()).data || [],
    enabled: open,
  });

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', departmentId],
    queryFn: async () =>
      (await opdService.listDoctors({ departmentId: departmentId || undefined })).data || [],
    enabled: open,
  });

  const departments = deptsQuery.data || [];
  const doctors = doctorsQuery.data || [];

  useEffect(() => {
    if (open && !departmentId && departments.length > 0) {
      setDepartmentId(departments[0].id);
    }
  }, [open, departmentId, departments]);

  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!patientId) throw new Error('Please select a patient.');
      if (!departmentId) throw new Error('Please select a department.');
      if (!scheduledLocal) throw new Error('Please pick appointment date and time.');

      const scheduledDate = new Date(scheduledLocal);
      if (Number.isNaN(scheduledDate.getTime())) {
        throw new Error('Invalid date/time.');
      }

      const res = await opdService.createAppointment({
        patient_id: patientId,
        department_id: departmentId,
        doctor_id: doctorId || null,
        scheduled_at: scheduledDate.toISOString(),
        notes: notes.trim() || undefined,
      });
      return res.data;
    },
    onSuccess: (apt) => {
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      queryClient.invalidateQueries({ queryKey: ['overview-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-ready-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['patient-appointments', apt.patient_id] });
      pushToast({
        type: 'success',
        title: `Appointment booked · Token #${apt.token_number ?? '—'}`,
        description: `${apt.department?.name || 'OPD'} token automatically assigned.`,
      });
      onSuccess?.(apt);
      onClose();
    },
    onError: (err) => {
      setFormError(err instanceof ApiError || err instanceof Error ? err.message : 'Booking failed');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    mutation.mutate();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Book OPD Appointment"
      subtitle="Department queue token number is assigned automatically per day."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="book-apt-form" loading={mutation.isPending}>
            Confirm Booking
          </Button>
        </>
      }
    >
      <form id="book-apt-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {formError}
          </div>
        )}

        <Field label="Patient" required>
          <PatientSelect
            value={patientId}
            selectedPatient={selectedPatient}
            onChange={(id, p) => {
              setPatientId(id);
              setSelectedPatient(p);
            }}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Department" required>
            <Select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setDoctorId('');
              }}
            >
              <option value="">Select department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Doctor (Optional)">
            <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Any Available Doctor</option>
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.full_name} {!doc.is_available ? '(Unavailable)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {selectedDoctor && !selectedDoctor.is_available && (
          <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            {selectedDoctor.full_name} is currently marked unavailable. You can still book or leave doctor unassigned.
          </div>
        )}

        <Field
          label="Scheduled Date & Time"
          required
          hint="Automatically assigns the next available OPD token for your visit date."
        >
          <Input
            type="datetime-local"
            value={scheduledLocal}
            onChange={(e) => setScheduledLocal(e.target.value)}
          />
        </Field>

        <Field label="Visit Notes">
          <Textarea
            rows={3}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Reason for visit, symptoms, or follow-up note..."
          />
        </Field>
      </form>
    </Drawer>
  );
}
