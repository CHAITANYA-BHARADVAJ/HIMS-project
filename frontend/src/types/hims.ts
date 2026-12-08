// Shared API Envelope & Pagination
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  pagination?: PaginationMeta;
  message?: string;
  meta?: Record<string, unknown>;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

// 1. Patient Management
export type Gender = 'male' | 'female' | 'other';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface Patient {
  id: string;
  uhid: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender?: Gender | null;
  blood_group?: BloodGroup | null;
  phone: string;
  email?: string | null;
  address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreatePatientPayload {
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender?: Gender;
  blood_group?: BloodGroup;
  phone: string;
  email?: string;
  address?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
}

export type UpdatePatientPayload = {
  first_name?: string;
  last_name?: string;
  date_of_birth?: string;
  gender?: Gender | null;
  blood_group?: BloodGroup | null;
  phone?: string;
  email?: string | null;
  address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  is_active?: boolean;
};

// 2. OPD & Appointments
export type AppointmentStatus =
  | 'scheduled'
  | 'checked_in'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface Department {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Doctor {
  id: string;
  user_id: string;
  full_name: string;
  specialization?: string | null;
  department_id: string;
  is_available: boolean;
  is_active?: boolean;
  created_at: string;
  updated_at: string;
  department?: Pick<Department, 'id' | 'name' | 'code'> | null;
}

export interface RescheduleAppointmentPayload {
  scheduled_at?: string;
  doctor_id?: string | null;
  department_id?: string;
  notes?: string | null;
}

export interface StaffAccount {
  id: string;
  username: string;
  email?: string | null;
  full_name: string;
  role: 'admin' | 'doctor' | 'nurse' | 'receptionist' | 'lab_tech' | 'pharmacist' | 'billing';
  doctor_id?: string | null;
  department_id?: string | null;
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
  doctor?: Pick<Doctor, 'id' | 'full_name' | 'specialization'> | null;
  department?: Pick<Department, 'id' | 'name' | 'code'> | null;
}

export interface AuthUserProfile {
  id: string;
  role: StaffAccount['role'] | 'patient';
  full_name: string;
  username?: string;
  email?: string | null;
  doctor_id?: string | null;
  patient_id?: string | null;
  uhid?: string | null;
  phone?: string | null;
  department_id?: string | null;
  doctor?: Pick<Doctor, 'id' | 'full_name' | 'specialization' | 'department_id'> | null;
  department?: Pick<Department, 'id' | 'name' | 'code'> | null;
}

export interface AuthLoginResponse {
  token: string;
  user: AuthUserProfile;
}

export interface Appointment {
  id: string;
  patient_id: string;
  doctor_id?: string | null;
  department_id: string;
  scheduled_at: string;
  status: AppointmentStatus;
  token_number?: number | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  patient?: Pick<Patient, 'id' | 'uhid' | 'first_name' | 'last_name' | 'phone'> | null;
  doctor?: Pick<Doctor, 'id' | 'full_name'> | null;
  department?: Pick<Department, 'id' | 'name' | 'code'> | null;
}

export interface QueueItem {
  id: string;
  token_number: number | null;
  status: AppointmentStatus;
  scheduled_at: string;
  patient?: Pick<Patient, 'id' | 'uhid' | 'first_name' | 'last_name'> | null;
  doctor?: Pick<Doctor, 'id' | 'full_name'> | null;
}

// 3. Clinical / EMR
export type ConsultationStatus = 'open' | 'completed' | 'referred';
export type ReferralPriority = 'routine' | 'urgent' | 'emergency';

export interface PrescriptionItem {
  id: string;
  consultation_id: string;
  drug_name: string;
  dosage?: string | null;
  frequency?: string | null;
  duration_days?: number | null;
  instructions?: string | null;
  dispensed: boolean;
  created_at: string;
}

export interface PrescriptionItemInput {
  drug_name: string;
  dosage?: string;
  frequency?: string;
  duration_days?: number;
  instructions?: string;
}

export interface Referral {
  id: string;
  consultation_id: string;
  referred_to_dept?: string | null;
  referred_to_doctor?: string | null;
  reason: string;
  priority: ReferralPriority;
  created_at: string;
  updated_at: string;
}

export interface ReferralInput {
  referred_to_dept?: string;
  referred_to_doctor?: string | null;
  reason: string;
  priority?: ReferralPriority;
}

export interface Consultation {
  id: string;
  patient_id: string;
  appointment_id: string;
  doctor_id: string;
  chief_complaint?: string | null;
  history_of_illness?: string | null;
  examination_notes?: string | null;
  diagnosis?: string | null;
  icd10_codes?: string[] | null;
  follow_up_date?: string | null;
  status: ConsultationStatus;
  created_at: string;
  updated_at: string;
  patient?: Patient | null;
  doctor?: Pick<Doctor, 'id' | 'full_name' | 'specialization'> | null;
  appointment?: Appointment | null;
  prescriptions?: PrescriptionItem[];
  referrals?: Referral[];
}

// 4. LIMS (Laboratory Information System)
export type LabOrderStatus =
  | 'pending'
  | 'sample_collected'
  | 'processing'
  | 'resulted'
  | 'delivered';
export type LabPriority = 'routine' | 'urgent' | 'stat';

export interface LabTestCatalogItem {
  id: string;
  test_name: string;
  test_code: string;
  category?: string | null;
  default_unit?: string | null;
  reference_range?: string | null;
  price: number;
  is_active: boolean;
  created_at: string;
}

export interface LabOrderItem {
  id: string;
  lab_order_id: string;
  test_id: string;
  test_name?: string | null;
  result_value?: string | null;
  result_unit?: string | null;
  reference_range?: string | null;
  is_abnormal: boolean;
  resulted_at?: string | null;
}

export interface LabOrder {
  id: string;
  patient_id: string;
  consultation_id?: string | null;
  ordered_by: string;
  status: LabOrderStatus;
  priority: LabPriority;
  report_path?: string | null;
  report_file_name?: string | null;
  report_uploaded_at?: string | null;
  report_uploaded_by?: string | null;
  created_at: string;
  updated_at: string;
  patient?: Pick<Patient, 'id' | 'uhid' | 'first_name' | 'last_name' | 'phone'> | null;
  doctor?: Pick<Doctor, 'id' | 'full_name'> | null;
  items?: LabOrderItem[];
}

// 5. Pharmacy
export type DrugUnit =
  | 'tablet'
  | 'capsule'
  | 'vial'
  | 'ml'
  | 'mg'
  | 'sachet'
  | 'tube'
  | 'strip';

export interface DrugStockBatch {
  id: string;
  drug_id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  received_at: string;
  drug?: Pick<Drug, 'id' | 'name' | 'unit'>;
}

export interface Drug {
  id: string;
  name: string;
  generic_name?: string | null;
  category?: string | null;
  unit?: DrugUnit | null;
  price_per_unit: number;
  reorder_level: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  current_stock?: number;
  is_low_stock?: boolean;
  stock?: DrugStockBatch[];
}

export interface DispenseOrderItem {
  id: string;
  dispense_order_id: string;
  drug_id: string;
  drug_name?: string | null;
  batch_id?: string | null;
  quantity: number;
  unit_price: number;
}

export interface DispenseOrder {
  id: string;
  patient_id: string;
  prescription_id?: string | null;
  dispensed_by: string;
  dispensed_at: string;
  total_amount?: number | null;
  created_at: string;
  patient?: Pick<Patient, 'id' | 'uhid' | 'first_name' | 'last_name'> | null;
  items?: DispenseOrderItem[];
}

// 6. Finance & Billing
export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'cancelled';
export type ChargeType = 'consultation' | 'lab' | 'pharmacy' | 'procedure' | 'misc';
export type PaymentMethod = 'cash' | 'card' | 'upi' | 'insurance' | 'waiver';

export interface InvoiceLineItem {
  id: string;
  invoice_id: string;
  charge_type?: ChargeType | null;
  description: string;
  source_id?: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface InvoicePayment {
  id: string;
  invoice_id: string;
  amount: number;
  method?: PaymentMethod | null;
  reference_no?: string | null;
  paid_at: string;
  collected_by: string;
}

export interface InvoiceSummary {
  id: string;
  patient_id: string;
  visit_date: string;
  status: InvoiceStatus;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total: number;
  amount_paid: number;
  balance_due: number;
}

export interface Invoice {
  id: string;
  patient_id: string;
  visit_date: string;
  status: InvoiceStatus;
  discount_amount: number;
  tax_amount: number;
  total_amount?: number | null;
  created_at: string;
  updated_at: string;
  patient?: Patient | null;
  line_items?: InvoiceLineItem[];
  payments?: InvoicePayment[];
  summary?: InvoiceSummary | null;
}
