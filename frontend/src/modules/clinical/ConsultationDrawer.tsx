import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle,
  Flask,
  Plus,
  Receipt,
  Trash,
} from '@phosphor-icons/react';
import { ApiError } from '@/lib/api';
import { calculateAge, formatDateTime, fullPatientName } from '@/lib/format';
import {
  clinicalService,
  opdService,
  pharmacyService,
} from '@/services/hims';
import {
  Consultation,
  ConsultationStatus,
  PrescriptionItemInput,
  ReferralInput,
  ReferralPriority,
} from '@/types/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/DataState';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select, Textarea } from '@/components/ui/FormControls';

const COMMON_ICD10 = [
  { code: 'J06.9', label: 'Acute URI' },
  { code: 'R07.9', label: 'Chest pain' },
  { code: 'I10', label: 'Hypertension' },
  { code: 'E11.9', label: 'Type 2 diabetes' },
  { code: 'R50.9', label: 'Fever' },
  { code: 'M54.5', label: 'Low back pain' },
  { code: 'S80.01', label: 'Knee contusion' },
];

const FREQUENCY_PRESETS = [
  'Once daily after breakfast',
  'Once daily before breakfast',
  'Once daily at night',
  'Twice daily after meals',
  'Thrice daily after meals',
  'Every 8 hours',
  'SOS (As needed)',
];

const EMPTY_RX: PrescriptionItemInput = {
  drug_name: '',
  dosage: '',
  frequency: '',
  duration_days: undefined,
  instructions: '',
};

const EMPTY_REFERRAL: ReferralInput = {
  referred_to_dept: '',
  referred_to_doctor: null,
  reason: '',
  priority: 'routine',
};

export function ConsultationDrawer({
  open,
  onClose,
  appointmentId,
  consultationId,
}: {
  open: boolean;
  onClose: () => void;
  appointmentId?: string;
  consultationId?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeDoctorId, permissions } = useRole();
  const { pushToast } = useToast();

  // Fetch existing consultation by ID or by Appointment ID (1:1 uniqueness guard)
  const existingByIdQuery = useQuery({
    queryKey: ['clinical-detail', consultationId],
    queryFn: async () => (await clinicalService.getById(consultationId!)).data,
    enabled: open && Boolean(consultationId),
  });

  const existingByAptQuery = useQuery({
    queryKey: ['clinical-by-appointment', appointmentId],
    queryFn: async () => {
      try {
        return (await clinicalService.getByAppointmentId(appointmentId!)).data;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
    enabled: open && Boolean(appointmentId) && !consultationId,
  });

  const appointmentQuery = useQuery({
    queryKey: ['opd-appointment-detail', appointmentId],
    queryFn: async () => (await opdService.getAppointmentById(appointmentId!)).data,
    enabled: open && Boolean(appointmentId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', 'all'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
    enabled: open,
  });

  const departmentsQuery = useQuery({
    queryKey: ['opd-departments'],
    queryFn: async () => (await opdService.listDepartments()).data || [],
    enabled: open,
  });

  const drugsQuery = useQuery({
    queryKey: ['pharmacy-drugs-autocomplete'],
    queryFn: async () => (await pharmacyService.listDrugs()).data || [],
    enabled: open,
  });

  const existingConsultation: Consultation | null =
    existingByIdQuery.data || existingByAptQuery.data || null;
  const appointment = existingConsultation?.appointment || appointmentQuery.data || null;
  const isEdit = Boolean(existingConsultation);

  const [doctorId, setDoctorId] = useState(activeDoctorId);
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [historyOfIllness, setHistoryOfIllness] = useState('');
  const [examinationNotes, setExaminationNotes] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [icd10Codes, setIcd10Codes] = useState<string[]>([]);
  const [icdInput, setIcdInput] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [status, setStatus] = useState<ConsultationStatus>('open');

  // Pending new items to add (on create: embedded; on edit: added via sub-endpoints)
  const [newPrescriptions, setNewPrescriptions] = useState<PrescriptionItemInput[]>([]);
  const [rxDraft, setRxDraft] = useState<PrescriptionItemInput>(EMPTY_RX);
  const [newReferrals, setNewReferrals] = useState<ReferralInput[]>([]);
  const [refDraft, setRefDraft] = useState<ReferralInput>(EMPTY_REFERRAL);
  const [formError, setFormError] = useState('');
  const initializedKeyRef = useRef<string | null>(null);

  const loadingContext =
    existingByIdQuery.isLoading || existingByAptQuery.isLoading || appointmentQuery.isLoading;
  const contextError =
    existingByIdQuery.error || existingByAptQuery.error || appointmentQuery.error;

  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = null;
      return;
    }
    if (loadingContext) return;

    const targetKey = existingConsultation
      ? `c:${existingConsultation.id}`
      : appointmentQuery.data
      ? `a:${appointmentQuery.data.id}`
      : null;

    if (!targetKey || initializedKeyRef.current === targetKey) return;
    initializedKeyRef.current = targetKey;

    setFormError('');
    setNewPrescriptions([]);
    setNewReferrals([]);
    setRxDraft(EMPTY_RX);
    setRefDraft(EMPTY_REFERRAL);
    setIcdInput('');

    if (existingConsultation) {
      setDoctorId(existingConsultation.doctor_id);
      setChiefComplaint(existingConsultation.chief_complaint || '');
      setHistoryOfIllness(existingConsultation.history_of_illness || '');
      setExaminationNotes(existingConsultation.examination_notes || '');
      setDiagnosis(existingConsultation.diagnosis || '');
      setIcd10Codes(existingConsultation.icd10_codes || []);
      setFollowUpDate(existingConsultation.follow_up_date || '');
      setStatus(existingConsultation.status);
    } else {
      setDoctorId(appointmentQuery.data?.doctor_id || activeDoctorId);
      setChiefComplaint(appointmentQuery.data?.notes || '');
      setHistoryOfIllness('');
      setExaminationNotes('');
      setDiagnosis('');
      setIcd10Codes([]);
      setFollowUpDate('');
      setStatus('open');
    }
  }, [open, loadingContext, existingConsultation, appointmentQuery.data, activeDoctorId]);

  const addIcdCode = (raw: string) => {
    const cleaned = raw.trim().toUpperCase();
    if (!cleaned) return;
    if (!icd10Codes.includes(cleaned)) {
      setIcd10Codes((prev) => [...prev, cleaned]);
    }
    setIcdInput('');
  };

  const handleAddRxDraft = () => {
    if (!rxDraft.drug_name.trim()) return;
    const item: PrescriptionItemInput = {
      drug_name: rxDraft.drug_name.trim(),
      dosage: rxDraft.dosage?.trim() || undefined,
      frequency: rxDraft.frequency?.trim() || undefined,
      duration_days:
        rxDraft.duration_days && rxDraft.duration_days > 0
          ? Number(rxDraft.duration_days)
          : undefined,
      instructions: rxDraft.instructions?.trim() || undefined,
    };

    if (isEdit && existingConsultation) {
      addRxMutation.mutate({ consultationId: existingConsultation.id, items: [item] });
    } else {
      setNewPrescriptions((prev) => [...prev, item]);
      setRxDraft(EMPTY_RX);
    }
  };

  const handleAddReferralDraft = () => {
    if (!refDraft.reason.trim()) return;
    const item: ReferralInput = {
      referred_to_dept: refDraft.referred_to_dept?.trim() || undefined,
      referred_to_doctor: refDraft.referred_to_doctor || null,
      reason: refDraft.reason.trim(),
      priority: refDraft.priority || 'routine',
    };

    if (isEdit && existingConsultation) {
      addReferralMutation.mutate({ consultationId: existingConsultation.id, item });
    } else {
      setNewReferrals((prev) => [...prev, item]);
      setRefDraft(EMPTY_REFERRAL);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isEdit && existingConsultation) {
        return (
          await clinicalService.update(existingConsultation.id, {
            chief_complaint: chiefComplaint.trim() || null,
            history_of_illness: historyOfIllness.trim() || null,
            examination_notes: examinationNotes.trim() || null,
            diagnosis: diagnosis.trim() || null,
            icd10_codes: icd10Codes,
            follow_up_date: followUpDate || null,
            status,
          })
        ).data;
      }

      if (!appointment) throw new Error('Appointment context is required to create consultation.');
      if (!doctorId) throw new Error('Consulting doctor is required.');

      return (
        await clinicalService.create({
          patient_id: appointment.patient_id,
          appointment_id: appointment.id,
          doctor_id: doctorId,
          chief_complaint: chiefComplaint.trim() || undefined,
          history_of_illness: historyOfIllness.trim() || undefined,
          examination_notes: examinationNotes.trim() || undefined,
          diagnosis: diagnosis.trim() || undefined,
          icd10_codes: icd10Codes.length > 0 ? icd10Codes : undefined,
          follow_up_date: followUpDate || null,
          status,
          prescriptions: newPrescriptions.length > 0 ? newPrescriptions : undefined,
          referrals: newReferrals.length > 0 ? newReferrals : undefined,
        })
      ).data;
    },
    onSuccess: (saved) => {
      initializedKeyRef.current = `c:${saved.id}`;
      queryClient.invalidateQueries({ queryKey: ['clinical-consultations'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-detail', saved.id] });
      queryClient.invalidateQueries({
        queryKey: ['clinical-by-appointment', saved.appointment_id],
      });
      queryClient.invalidateQueries({ queryKey: ['clinical-ready-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['patient-clinical', saved.patient_id] });
      pushToast({
        type: 'success',
        title: isEdit ? 'Consultation updated' : 'Consultation saved',
        description: saved.diagnosis || 'Clinical record stored successfully.',
      });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save consultation');
    },
  });

  const addRxMutation = useMutation({
    mutationFn: ({
      consultationId: cid,
      items,
    }: {
      consultationId: string;
      items: PrescriptionItemInput[];
    }) => clinicalService.addPrescriptions(cid, items),
    onSuccess: () => {
      setRxDraft(EMPTY_RX);
      queryClient.invalidateQueries({ queryKey: ['clinical-detail'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-by-appointment'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-consultations'] });
      pushToast({ type: 'success', title: 'Prescription item added' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to add prescription',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const toggleDispensedMutation = useMutation({
    mutationFn: ({ itemId, dispensed }: { itemId: string; dispensed: boolean }) =>
      clinicalService.updatePrescriptionDispensed(itemId, dispensed),
    onMutate: async ({ itemId, dispensed }) => {
      await queryClient.cancelQueries({ queryKey: ['clinical-detail'] });
      await queryClient.cancelQueries({ queryKey: ['clinical-by-appointment'] });

      const prevDetail = queryClient.getQueriesData<Consultation>({
        queryKey: ['clinical-detail'],
      });
      const prevByApt = queryClient.getQueriesData<Consultation | null>({
        queryKey: ['clinical-by-appointment'],
      });

      const patchConsultation = <T extends Consultation | null | undefined>(c: T): T =>
        (c
          ? {
              ...c,
              prescriptions: (c.prescriptions || []).map((rx) =>
                rx.id === itemId ? { ...rx, dispensed } : rx
              ),
            }
          : c) as T;

      queryClient.setQueriesData<Consultation>({ queryKey: ['clinical-detail'] }, (old) =>
        patchConsultation(old)
      );
      queryClient.setQueriesData<Consultation | null>(
        { queryKey: ['clinical-by-appointment'] },
        (old) => patchConsultation(old)
      );

      return { prevDetail, prevByApt };
    },
    onError: (err, _vars, ctx) => {
      ctx?.prevDetail?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      ctx?.prevByApt?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      pushToast({
        type: 'error',
        title: 'Could not update prescription status',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['clinical-detail'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-by-appointment'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-consultations'] });
    },
  });

  const addReferralMutation = useMutation({
    mutationFn: ({ consultationId: cid, item }: { consultationId: string; item: ReferralInput }) =>
      clinicalService.addReferral(cid, item),
    onSuccess: () => {
      setRefDraft(EMPTY_REFERRAL);
      queryClient.invalidateQueries({ queryKey: ['clinical-detail'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-by-appointment'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-consultations'] });
      pushToast({ type: 'success', title: 'Referral attached' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to add referral',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const completeAptMutation = useMutation({
    mutationFn: (aptId: string) => opdService.updateAppointmentStatus(aptId, 'completed'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opd-queue'] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['opd-appointment-detail'] });
      queryClient.invalidateQueries({ queryKey: ['clinical-ready-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['overview-appointments'] });
      pushToast({ type: 'success', title: 'OPD appointment marked completed' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to complete OPD appointment',
        description: err instanceof Error ? err.message : 'Request failed',
      });
    },
  });

  const patient = existingConsultation?.patient || appointment?.patient;
  const readOnly = !permissions.canWriteConsultation;
  const doctors = doctorsQuery.data || [];
  const departments = departmentsQuery.data || [];
  const formularyDrugs = drugsQuery.data || [];

  const insertVitalsTemplate = () => {
    const template = 'BP: ___/___ mmHg | Pulse: ___ bpm | Temp: ___ °F | SpO2: ___% | ';
    setExaminationNotes((prev) => (prev.trim() ? `${template}\n${prev}` : template));
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      widthClass="max-w-3xl"
      title={isEdit ? 'Clinical Consultation Record' : 'New Clinical Consultation'}
      subtitle={
        appointment
          ? `Token #${appointment.token_number ?? '—'} · ${formatDateTime(appointment.scheduled_at)}`
          : 'Electronic Medical Record (1:1 per OPD appointment)'
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {existingConsultation && permissions.canOrderLab && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  navigate(
                    `/lims?newOrderPatientId=${existingConsultation.patient_id}&consultationId=${existingConsultation.id}&doctorId=${existingConsultation.doctor_id}`
                  );
                }}
              >
                <Flask className="h-3.5 w-3.5" weight="bold" />
                Order Lab Tests
              </Button>
            )}
            {existingConsultation && permissions.canViewBilling && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  const param = permissions.canCreateInvoice
                    ? `newInvoicePatientId=${existingConsultation.patient_id}`
                    : `patientId=${existingConsultation.patient_id}`;
                  navigate(`/finance?${param}`);
                }}
              >
                <Receipt className="h-3.5 w-3.5" weight="bold" />
                Billing
              </Button>
            )}
            {appointment &&
              appointment.status !== 'completed' &&
              permissions.canCallQueue && (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={completeAptMutation.isPending}
                  onClick={() => completeAptMutation.mutate(appointment.id)}
                >
                  <CheckCircle className="h-3.5 w-3.5" weight="bold" />
                  Mark OPD Completed
                </Button>
              )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            {!readOnly && (
              <Button loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                {isEdit ? 'Update Consultation' : 'Save Consultation'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {loadingContext ? (
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
          <div className="h-40 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
        </div>
      ) : contextError ? (
        <ErrorBanner
          title="Unable to load consultation context"
          error={contextError}
          onRetry={() => {
            existingByIdQuery.refetch();
            existingByAptQuery.refetch();
            appointmentQuery.refetch();
          }}
        />
      ) : (
        <div className="space-y-6">
          {formError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {formError}
            </div>
          )}

          {readOnly && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              Read-only EMR mode for current role. Switch to Doctor or Admin to edit clinical notes.
            </div>
          )}

          {/* Patient Context Strip */}
          {patient && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {fullPatientName(patient)}
                  </span>
                  <Badge tone="teal" mono>
                    {patient.uhid}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {patient.phone}
                  {'date_of_birth' in patient && typeof patient.date_of_birth === 'string'
                    ? ` · ${calculateAge(patient.date_of_birth)}`
                    : ''}
                  {'blood_group' in patient && typeof patient.blood_group === 'string'
                    ? ` · ${patient.blood_group}`
                    : ''}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const pid = existingConsultation?.patient_id || appointment?.patient_id;
                  if (pid) {
                    onClose();
                    navigate(`/patients/${pid}`);
                  }
                }}
              >
                Patient 360°
              </Button>
            </div>
          )}

          {/* Doctor & Status */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Consulting Doctor" required>
              <Select
                disabled={isEdit || readOnly}
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Consultation Status">
              <Select
                disabled={readOnly}
                value={status}
                onChange={(e) => setStatus(e.target.value as ConsultationStatus)}
              >
                <option value="open">Open</option>
                <option value="completed">Completed</option>
                <option value="referred">Referred</option>
              </Select>
            </Field>
            <Field label="Follow-Up Date">
              <Input
                type="date"
                disabled={readOnly}
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
              />
            </Field>
          </div>

          {/* Clinical Notes */}
          <div className="space-y-4">
            <Field label="Chief Complaint">
              <Textarea
                rows={2}
                disabled={readOnly}
                value={chiefComplaint}
                onChange={(e) => setChiefComplaint(e.target.value)}
                placeholder="Primary symptoms and duration..."
              />
            </Field>
            <Field label="History of Present Illness">
              <Textarea
                rows={2}
                disabled={readOnly}
                value={historyOfIllness}
                onChange={(e) => setHistoryOfIllness(e.target.value)}
                placeholder="Onset, progression, relevant medical history..."
              />
            </Field>
            <Field
              label="Examination Notes & Vitals"
              hint={
                !readOnly ? (
                  <button
                    type="button"
                    onClick={insertVitalsTemplate}
                    className="text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    + Insert vitals template
                  </button>
                ) : undefined
              }
            >
              <Textarea
                rows={3}
                disabled={readOnly}
                value={examinationNotes}
                onChange={(e) => setExaminationNotes(e.target.value)}
                placeholder="BP, pulse, auscultation, physical findings..."
              />
            </Field>
            <Field label="Clinical Diagnosis">
              <Input
                disabled={readOnly}
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="Primary assessment / diagnosis"
              />
            </Field>

            {/* ICD-10 Chips */}
            <Field label="ICD-10 Diagnostic Codes">
              <div className="space-y-2">
                {icd10Codes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {icd10Codes.map((code) => (
                      <span
                        key={code}
                        className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-xs text-violet-900 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200"
                      >
                        {code}
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setIcd10Codes((prev) => prev.filter((c) => c !== code))
                            }
                            className="ml-0.5 text-xs opacity-70 hover:opacity-100 cursor-pointer"
                            aria-label={`Remove ${code}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {!readOnly && (
                  <>
                    <div className="flex gap-2">
                      <Input
                        value={icdInput}
                        onChange={(e) => setIcdInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            addIcdCode(icdInput);
                          }
                        }}
                        placeholder="Type ICD-10 code (e.g. J06.9) and press Enter"
                        className="font-mono text-xs"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => addIcdCode(icdInput)}
                      >
                        Add Code
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {COMMON_ICD10.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => addIcdCode(item.code)}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                        >
                          <span className="font-mono font-medium">{item.code}</span> · {item.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </Field>
          </div>

          {/* Prescriptions */}
          <div className="border-t border-[var(--border-subtle)] pt-5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Prescriptions</h3>

            {/* Existing saved prescriptions */}
            {existingConsultation && (existingConsultation.prescriptions || []).length > 0 && (
              <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                {existingConsultation.prescriptions!.map((rx) => (
                  <div key={rx.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {rx.drug_name}{' '}
                        {rx.dosage && (
                          <span className="font-mono text-xs text-[var(--text-secondary)]">
                            {rx.dosage}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {[
                          rx.frequency,
                          rx.duration_days ? `${rx.duration_days} days` : null,
                          rx.instructions,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No instructions'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={rx.dispensed ? 'green' : 'neutral'}>
                        {rx.dispensed ? 'Dispensed' : 'Pending'}
                      </Badge>
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            toggleDispensedMutation.mutate({
                              itemId: rx.id,
                              dispensed: !rx.dispensed,
                            })
                          }
                        >
                          {rx.dispensed ? 'Mark Pending' : 'Mark Dispensed'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Staged prescriptions (create mode) */}
            {!isEdit && newPrescriptions.length > 0 && (
              <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                {newPrescriptions.map((rx, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <p className="text-sm font-medium">
                        {rx.drug_name} {rx.dosage ? `(${rx.dosage})` : ''}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {[rx.frequency, rx.duration_days ? `${rx.duration_days}d` : null, rx.instructions]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewPrescriptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash className="h-3.5 w-3.5" weight="regular" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && (
              <div className="mt-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Input
                      list="formulary-drug-suggestions"
                      value={rxDraft.drug_name}
                      onChange={(e) => setRxDraft({ ...rxDraft, drug_name: e.target.value })}
                      placeholder="Drug name (e.g. Dolo 650)"
                    />
                    <datalist id="formulary-drug-suggestions">
                      {formularyDrugs.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.generic_name ? `${d.generic_name} · ` : ''}
                          Stock: {d.current_stock ?? 0} {d.unit || ''}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <Input
                    value={rxDraft.dosage || ''}
                    onChange={(e) => setRxDraft({ ...rxDraft, dosage: e.target.value })}
                    placeholder="Dosage (500mg)"
                  />
                  <Input
                    type="number"
                    min={1}
                    value={rxDraft.duration_days ?? ''}
                    onChange={(e) =>
                      setRxDraft({
                        ...rxDraft,
                        duration_days: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="Days (e.g. 5)"
                  />
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <Input
                      list="rx-freq-presets"
                      value={rxDraft.frequency || ''}
                      onChange={(e) => setRxDraft({ ...rxDraft, frequency: e.target.value })}
                      placeholder="Frequency (e.g. Twice daily after meals)"
                    />
                    <datalist id="rx-freq-presets">
                      {FREQUENCY_PRESETS.map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={rxDraft.instructions || ''}
                      onChange={(e) => setRxDraft({ ...rxDraft, instructions: e.target.value })}
                      placeholder="Special instructions"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={addRxMutation.isPending}
                      onClick={handleAddRxDraft}
                    >
                      <Plus className="h-3.5 w-3.5" weight="bold" />
                      Add
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Referrals */}
          <div className="border-t border-[var(--border-subtle)] pt-5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Department & Specialist Referrals
            </h3>

            {existingConsultation && (existingConsultation.referrals || []).length > 0 && (
              <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                {existingConsultation.referrals!.map((ref) => (
                  <div key={ref.id} className="flex items-center justify-between px-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {ref.referred_to_dept || 'Specialist'} — {ref.reason}
                      </p>
                    </div>
                    <Badge tone={statusTone(ref.priority)}>
                      {formatStatusLabel(ref.priority)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {!isEdit && newReferrals.length > 0 && (
              <div className="mt-3 divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)]">
                {newReferrals.map((ref, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3 py-2">
                    <span className="text-xs">
                      <strong>{ref.referred_to_dept || 'Specialist'}</strong> · {ref.reason} (
                      {ref.priority})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewReferrals((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash className="h-3.5 w-3.5" weight="regular" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && (
              <div className="mt-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <Input
                      list="referral-dept-list"
                      value={refDraft.referred_to_dept || ''}
                      onChange={(e) =>
                        setRefDraft({ ...refDraft, referred_to_dept: e.target.value })
                      }
                      placeholder="Department (e.g. Radiology)"
                    />
                    <datalist id="referral-dept-list">
                      {departments.map((d) => (
                        <option key={d.id} value={d.name} />
                      ))}
                      <option value="Radiology" />
                    </datalist>
                  </div>
                  <Select
                    value={refDraft.referred_to_doctor || ''}
                    onChange={(e) =>
                      setRefDraft({
                        ...refDraft,
                        referred_to_doctor: e.target.value || null,
                      })
                    }
                  >
                    <option value="">Optional Target Doctor</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={refDraft.priority || 'routine'}
                    onChange={(e) =>
                      setRefDraft({
                        ...refDraft,
                        priority: e.target.value as ReferralPriority,
                      })
                    }
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="emergency">Emergency</option>
                  </Select>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <Input
                    value={refDraft.reason}
                    onChange={(e) => setRefDraft({ ...refDraft, reason: e.target.value })}
                    placeholder="Reason for referral (required to attach)"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={addReferralMutation.isPending}
                    onClick={handleAddReferralDraft}
                  >
                    <Plus className="h-3.5 w-3.5" weight="bold" />
                    Add
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
