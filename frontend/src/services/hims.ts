import { apiDelete, apiGet, apiPatch, apiPost, buildQuery, requestJson } from '@/lib/api';
import { stripEmptyStrings } from '@/lib/format';
import {
  Appointment,
  AppointmentStatus,
  AuthLoginResponse,
  AuthUserProfile,
  Consultation,
  ConsultationStatus,
  CreatePatientPayload,
  Department,
  DispenseOrder,
  Doctor,
  Drug,
  DrugStockBatch,
  DrugUnit,
  Invoice,
  InvoiceLineItem,
  InvoicePayment,
  InvoiceSummary,
  LabOrder,
  LabOrderItem,
  LabOrderStatus,
  LabPriority,
  LabTestCatalogItem,
  Patient,
  PaymentMethod,
  PrescriptionItem,
  PrescriptionItemInput,
  QueueItem,
  Referral,
  ReferralInput,
  RescheduleAppointmentPayload,
  StaffAccount,
  UpdatePatientPayload,
  ChargeType,
} from '@/types/hims';

// ── Auth & Admin ─────────────────────────────────────────────────────────────
export const authService = {
  loginStaff: (payload: { identifier: string; password: string }) =>
    apiPost<AuthLoginResponse>('/api/auth/login', payload),

  loginPatient: (payload: { identifier: string; verification: string }) =>
    apiPost<AuthLoginResponse>('/api/auth/patient-login', payload),

  me: () => apiGet<AuthUserProfile>('/api/auth/me'),
};

export const adminService = {
  listStaff: (params: { role?: string; includeInactive?: boolean } = {}) =>
    apiGet<StaffAccount[]>(`/api/admin/staff${buildQuery(params)}`),

  createStaff: (payload: {
    username: string;
    email?: string;
    full_name: string;
    role: StaffAccount['role'];
    password: string;
    doctor_id?: string | null;
    department_id?: string | null;
  }) => apiPost<StaffAccount>('/api/admin/staff', stripEmptyStrings(payload)),

  updateStaff: (
    id: string,
    payload: {
      email?: string | null;
      full_name?: string;
      role?: StaffAccount['role'];
      password?: string;
      doctor_id?: string | null;
      department_id?: string | null;
      is_active?: boolean;
    }
  ) => apiPatch<StaffAccount>(`/api/admin/staff/${id}`, payload),

  deleteStaff: (id: string) => apiDelete<StaffAccount>(`/api/admin/staff/${id}`),
};

// ── Health ───────────────────────────────────────────────────────────────────
export interface HealthResponse {
  status: string;
  timestamp: string;
  service: string;
}

export const healthService = {
  check: () => requestJson<HealthResponse>('/health'),
};

// ── 1. Patient Management ────────────────────────────────────────────────────
export const patientService = {
  list: (params: { search?: string; page?: number; limit?: number } = {}) =>
    apiGet<Patient[]>(`/api/patients${buildQuery(params)}`),

  getById: (id: string) => apiGet<Patient>(`/api/patients/${id}`),

  getByUhid: (uhid: string) =>
    apiGet<Patient>(`/api/patients/uhid/${encodeURIComponent(uhid.trim())}`),

  create: (payload: CreatePatientPayload) =>
    apiPost<Patient>('/api/patients', stripEmptyStrings(payload as unknown as Record<string, unknown>)),

  update: (id: string, payload: UpdatePatientPayload) =>
    apiPatch<Patient>(`/api/patients/${id}`, payload),

  softDelete: (id: string) => apiDelete<Patient>(`/api/patients/${id}`),
};

// ── 2. OPD & Appointments ────────────────────────────────────────────────────
export const opdService = {
  listDepartments: () => apiGet<Department[]>('/api/opd/departments'),

  createDepartment: (payload: { name: string; code: string; is_active?: boolean }) =>
    apiPost<Department>('/api/opd/departments', payload),

  listDoctors: (params: { departmentId?: string; available?: boolean; includeInactive?: boolean } = {}) =>
    apiGet<Doctor[]>(`/api/opd/doctors${buildQuery(params)}`),

  getDoctorById: (id: string) => apiGet<Doctor>(`/api/opd/doctors/${id}`),

  createDoctor: (payload: {
    user_id: string;
    full_name: string;
    specialization?: string;
    department_id: string;
    is_available?: boolean;
  }) => apiPost<Doctor>('/api/opd/doctors', stripEmptyStrings(payload)),

  updateDoctor: (
    id: string,
    payload: {
      full_name?: string;
      specialization?: string;
      department_id?: string;
      is_available?: boolean;
      is_active?: boolean;
    }
  ) => apiPatch<Doctor>(`/api/opd/doctors/${id}`, stripEmptyStrings(payload)),

  deleteDoctor: (id: string) => apiDelete<Doctor>(`/api/opd/doctors/${id}`),

  listAppointments: (
    params: {
      patientId?: string;
      doctorId?: string;
      departmentId?: string;
      date?: string;
      status?: AppointmentStatus | '';
      page?: number;
      limit?: number;
    } = {}
  ) => apiGet<Appointment[]>(`/api/opd/appointments${buildQuery(params)}`),

  getAppointmentById: (id: string) => apiGet<Appointment>(`/api/opd/appointments/${id}`),

  createAppointment: (payload: {
    patient_id: string;
    doctor_id?: string | null;
    department_id: string;
    scheduled_at: string;
    status?: AppointmentStatus;
    notes?: string;
  }) => apiPost<Appointment>('/api/opd/appointments', stripEmptyStrings(payload)),

  rescheduleAppointment: (id: string, payload: RescheduleAppointmentPayload) =>
    apiPatch<Appointment>(`/api/opd/appointments/${id}`, payload),

  updateAppointmentStatus: (id: string, status: AppointmentStatus) =>
    apiPatch<Appointment>(`/api/opd/appointments/${id}/status`, { status }),

  getDepartmentQueue: (departmentId: string, date: string) =>
    apiGet<QueueItem[]>(`/api/opd/appointments/queue/${departmentId}/${date}`),
};

// ── 3. Clinical / EMR ────────────────────────────────────────────────────────
export const clinicalService = {
  list: (
    params: {
      patientId?: string;
      doctorId?: string;
      status?: ConsultationStatus | '';
      page?: number;
      limit?: number;
    } = {}
  ) => apiGet<Consultation[]>(`/api/clinical${buildQuery(params)}`),

  getById: (id: string) => apiGet<Consultation>(`/api/clinical/${id}`),

  getByAppointmentId: (appointmentId: string) =>
    apiGet<Consultation>(`/api/clinical/appointment/${appointmentId}`),

  create: (payload: {
    patient_id: string;
    appointment_id: string;
    doctor_id: string;
    chief_complaint?: string;
    history_of_illness?: string;
    examination_notes?: string;
    diagnosis?: string;
    icd10_codes?: string[];
    follow_up_date?: string | null;
    status?: ConsultationStatus;
    prescriptions?: PrescriptionItemInput[];
    referrals?: ReferralInput[];
  }) => apiPost<Consultation>('/api/clinical', payload),

  update: (
    id: string,
    payload: {
      chief_complaint?: string | null;
      history_of_illness?: string | null;
      examination_notes?: string | null;
      diagnosis?: string | null;
      icd10_codes?: string[];
      follow_up_date?: string | null;
      status?: ConsultationStatus;
    }
  ) => apiPatch<Consultation>(`/api/clinical/${id}`, payload),

  addPrescriptions: (consultationId: string, items: PrescriptionItemInput[]) =>
    apiPost<PrescriptionItem[]>(`/api/clinical/${consultationId}/prescriptions`, { items }),

  updatePrescriptionDispensed: (itemId: string, dispensed: boolean) =>
    apiPatch<PrescriptionItem>(`/api/clinical/prescriptions/${itemId}/dispensed`, { dispensed }),

  addReferral: (consultationId: string, item: ReferralInput) =>
    apiPost<Referral>(`/api/clinical/${consultationId}/referrals`, item),
};

// ── 4. LIMS (Laboratory Information System) ──────────────────────────────────
export const limsService = {
  listTests: () => apiGet<LabTestCatalogItem[]>('/api/lims/tests'),

  createTest: (payload: {
    test_name: string;
    test_code: string;
    category?: string;
    default_unit?: string;
    reference_range?: string;
    price: number;
  }) => apiPost<LabTestCatalogItem>('/api/lims/tests', stripEmptyStrings(payload)),

  listOrders: (
    params: {
      patientId?: string;
      status?: LabOrderStatus | '';
      priority?: LabPriority | '';
      page?: number;
      limit?: number;
    } = {}
  ) => apiGet<LabOrder[]>(`/api/lims/orders${buildQuery(params)}`),

  getOrderById: (id: string) => apiGet<LabOrder>(`/api/lims/orders/${id}`),

  createOrder: (payload: {
    patient_id: string;
    consultation_id?: string | null;
    ordered_by: string;
    priority?: LabPriority;
    items: Array<{ test_id: string; test_name?: string }>;
  }) => apiPost<LabOrder>('/api/lims/orders', payload),

  updateOrderStatus: (id: string, status: LabOrderStatus) =>
    apiPatch<LabOrder>(`/api/lims/orders/${id}/status`, { status }),

  updateItemResult: (
    itemId: string,
    payload: {
      result_value: string;
      result_unit?: string;
      reference_range?: string;
      is_abnormal: boolean;
    }
  ) => apiPatch<LabOrderItem>(`/api/lims/orders/items/${itemId}/result`, stripEmptyStrings(payload)),

  attachReport: (
    orderId: string,
    payload: {
      report_path: string;
      report_file_name: string;
      report_uploaded_by: string;
    }
  ) => apiPost<LabOrder>(`/api/lims/orders/${orderId}/report`, payload),

  uploadReport: (
    orderId: string,
    payload: {
      file_name: string;
      content_type?: string;
      file_base64: string;
      report_uploaded_by: string;
    }
  ) => apiPost<LabOrder>(`/api/lims/orders/${orderId}/report/upload`, payload),

  getReportDownloadUrl: (orderId: string) =>
    apiGet<{ signedUrl: string; fileName: string }>(`/api/lims/orders/${orderId}/report/download`),
};

// ── 5. Pharmacy ──────────────────────────────────────────────────────────────
export const pharmacyService = {
  listDrugs: (params: { search?: string; category?: string } = {}) =>
    apiGet<Drug[]>(`/api/pharmacy/drugs${buildQuery(params)}`),

  getLowStockAlerts: () => apiGet<Drug[]>('/api/pharmacy/drugs/alerts/low-stock'),

  getDrugById: (id: string) => apiGet<Drug>(`/api/pharmacy/drugs/${id}`),

  createDrug: (payload: {
    name: string;
    generic_name?: string;
    category?: string;
    unit: DrugUnit;
    price_per_unit: number;
    reorder_level: number;
  }) => apiPost<Drug>('/api/pharmacy/drugs', stripEmptyStrings(payload)),

  updateDrug: (
    id: string,
    payload: {
      name?: string;
      generic_name?: string | null;
      category?: string | null;
      unit?: DrugUnit;
      price_per_unit?: number;
      reorder_level?: number;
      is_active?: boolean;
    }
  ) => apiPatch<Drug>(`/api/pharmacy/drugs/${id}`, payload),

  addStock: (payload: {
    drug_id: string;
    batch_number: string;
    expiry_date: string;
    quantity: number;
  }) => apiPost<DrugStockBatch>('/api/pharmacy/stock', payload),

  dispense: (payload: {
    patient_id: string;
    prescription_id?: string | null;
    dispensed_by: string;
    items: Array<{ drug_id: string; drug_name: string; quantity: number }>;
  }) => apiPost<DispenseOrder>('/api/pharmacy/dispense', payload),

  listDispenseOrders: (params: { patientId?: string; page?: number; limit?: number } = {}) =>
    apiGet<DispenseOrder[]>(`/api/pharmacy/dispense${buildQuery(params)}`),

  getDispenseOrderById: (id: string) => apiGet<DispenseOrder>(`/api/pharmacy/dispense/${id}`),
};

// ── 6. Finance & Billing ─────────────────────────────────────────────────────
export const financeService = {
  listInvoices: (
    params: {
      patientId?: string;
      status?: string;
      page?: number;
      limit?: number;
    } = {}
  ) => apiGet<Invoice[]>(`/api/finance${buildQuery(params)}`),

  getInvoiceById: (id: string) => apiGet<Invoice>(`/api/finance/${id}`),

  getPatientSummaries: (patientId: string) =>
    apiGet<InvoiceSummary[]>(`/api/finance/summary/patient/${patientId}`),

  createInvoice: (payload: {
    patient_id: string;
    visit_date: string;
    discount_amount?: number;
    tax_amount?: number;
    line_items?: Array<{
      charge_type: ChargeType;
      description: string;
      source_id?: string | null;
      quantity: number;
      unit_price: number;
    }>;
  }) => apiPost<Invoice>('/api/finance', payload),

  addLineItems: (
    invoiceId: string,
    items: Array<{
      charge_type: ChargeType;
      description: string;
      source_id?: string | null;
      quantity: number;
      unit_price: number;
    }>
  ) => apiPost<InvoiceLineItem[]>(`/api/finance/${invoiceId}/items`, { items }),

  addPayment: (
    invoiceId: string,
    payload: {
      amount: number;
      method: PaymentMethod;
      reference_no?: string | null;
      collected_by: string;
    }
  ) => apiPost<InvoicePayment>(`/api/finance/${invoiceId}/payments`, payload),

  issueInvoice: (invoiceId: string) => apiPatch<Invoice>(`/api/finance/${invoiceId}/issue`),

  cancelInvoice: (invoiceId: string) => apiPatch<Invoice>(`/api/finance/${invoiceId}/cancel`),
};
