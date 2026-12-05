import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getAuthToken, setAuthToken } from '@/lib/api';
import { isUuid } from '@/lib/format';

export type StaffRole =
  | 'admin'
  | 'receptionist'
  | 'nurse'
  | 'doctor'
  | 'lab_tech'
  | 'pharmacist'
  | 'billing';

export type EntityRole = StaffRole | 'patient';

export type ModuleKey =
  | 'overview'
  | 'patients'
  | 'opd'
  | 'clinical'
  | 'lims'
  | 'pharmacy'
  | 'finance'
  | 'admin_staff';

export interface RolePermissions {
  label: string;
  shortLabel: string;
  description: string;
  allowedModules: ModuleKey[];
  canRegisterPatient: boolean;
  canEditPatient: boolean;
  canDeletePatient: boolean;
  canManageOpdSetup: boolean;
  canBookAppointment: boolean;
  canCallQueue: boolean;
  canWriteConsultation: boolean;
  canViewClinical: boolean;
  canOrderLab: boolean;
  canEnterLabResults: boolean;
  canManageLabCatalog: boolean;
  canUploadLabReport: boolean;
  canManageDrugsAndStock: boolean;
  canDispensePharmacy: boolean;
  canCreateInvoice: boolean;
  canRecordPayment: boolean;
  canViewBilling: boolean;
}

export const ROLE_MATRIX: Record<StaffRole, RolePermissions> = {
  admin: {
    label: 'Hospital Admin',
    shortLabel: 'Admin',
    description: 'Full administrative and operational access across all 6 HIMS domains.',
    allowedModules: ['overview', 'patients', 'opd', 'clinical', 'lims', 'pharmacy', 'finance', 'admin_staff'],
    canRegisterPatient: true,
    canEditPatient: true,
    canDeletePatient: true,
    canManageOpdSetup: true,
    canBookAppointment: true,
    canCallQueue: true,
    canWriteConsultation: true,
    canViewClinical: true,
    canOrderLab: true,
    canEnterLabResults: true,
    canManageLabCatalog: true,
    canUploadLabReport: true,
    canManageDrugsAndStock: true,
    canDispensePharmacy: true,
    canCreateInvoice: true,
    canRecordPayment: true,
    canViewBilling: true,
  },
  receptionist: {
    label: 'Receptionist',
    shortLabel: 'Reception',
    description: 'Patient registration, demographic updates, OPD scheduling, and bill lookup.',
    allowedModules: ['overview', 'patients', 'opd', 'finance'],
    canRegisterPatient: true,
    canEditPatient: true,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: true,
    canCallQueue: true,
    canWriteConsultation: false,
    canViewClinical: false,
    canOrderLab: false,
    canEnterLabResults: false,
    canManageLabCatalog: false,
    canUploadLabReport: false,
    canManageDrugsAndStock: false,
    canDispensePharmacy: false,
    canCreateInvoice: false,
    canRecordPayment: false,
    canViewBilling: true,
  },
  nurse: {
    label: 'OPD Nurse',
    shortLabel: 'Nurse',
    description: 'Queue monitoring, patient check-in/calling, vitals prep, and clinical history read access.',
    allowedModules: ['overview', 'patients', 'opd', 'clinical'],
    canRegisterPatient: false,
    canEditPatient: false,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: true,
    canCallQueue: true,
    canWriteConsultation: false,
    canViewClinical: true,
    canOrderLab: false,
    canEnterLabResults: false,
    canManageLabCatalog: false,
    canUploadLabReport: false,
    canManageDrugsAndStock: false,
    canDispensePharmacy: false,
    canCreateInvoice: false,
    canRecordPayment: false,
    canViewBilling: false,
  },
  doctor: {
    label: 'Doctor',
    shortLabel: 'Doctor',
    description: 'OPD queue calls, EMR consultations, prescriptions, referrals, lab orders, and reports.',
    allowedModules: ['overview', 'patients', 'opd', 'clinical', 'lims', 'finance'],
    canRegisterPatient: false,
    canEditPatient: false,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: false,
    canCallQueue: true,
    canWriteConsultation: true,
    canViewClinical: true,
    canOrderLab: true,
    canEnterLabResults: false,
    canManageLabCatalog: false,
    canUploadLabReport: false,
    canManageDrugsAndStock: false,
    canDispensePharmacy: false,
    canCreateInvoice: false,
    canRecordPayment: false,
    canViewBilling: true,
  },
  lab_tech: {
    label: 'Lab Technician',
    shortLabel: 'Lab Tech',
    description: 'Specimen lifecycle tracking, test result entry, abnormal flagging, and PDF reports.',
    allowedModules: ['overview', 'patients', 'lims'],
    canRegisterPatient: false,
    canEditPatient: false,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: false,
    canCallQueue: false,
    canWriteConsultation: false,
    canViewClinical: false,
    canOrderLab: false,
    canEnterLabResults: true,
    canManageLabCatalog: true,
    canUploadLabReport: true,
    canManageDrugsAndStock: false,
    canDispensePharmacy: false,
    canCreateInvoice: false,
    canRecordPayment: false,
    canViewBilling: false,
  },
  pharmacist: {
    label: 'Pharmacist',
    shortLabel: 'Pharmacist',
    description: 'Formulary stock batches, expiry monitoring, reorder alerts, and FIFO drug dispensing.',
    allowedModules: ['overview', 'patients', 'pharmacy'],
    canRegisterPatient: false,
    canEditPatient: false,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: false,
    canCallQueue: false,
    canWriteConsultation: false,
    canViewClinical: false,
    canOrderLab: false,
    canEnterLabResults: false,
    canManageLabCatalog: false,
    canUploadLabReport: false,
    canManageDrugsAndStock: true,
    canDispensePharmacy: true,
    canCreateInvoice: false,
    canRecordPayment: false,
    canViewBilling: false,
  },
  billing: {
    label: 'Billing Staff',
    shortLabel: 'Billing',
    description: 'Invoice creation, department charge aggregation, issuing bills, and payment collection.',
    allowedModules: ['overview', 'patients', 'finance'],
    canRegisterPatient: false,
    canEditPatient: false,
    canDeletePatient: false,
    canManageOpdSetup: false,
    canBookAppointment: false,
    canCallQueue: false,
    canWriteConsultation: false,
    canViewClinical: false,
    canOrderLab: false,
    canEnterLabResults: false,
    canManageLabCatalog: false,
    canUploadLabReport: false,
    canManageDrugsAndStock: false,
    canDispensePharmacy: false,
    canCreateInvoice: true,
    canRecordPayment: true,
    canViewBilling: true,
  },
};

export const DEFAULT_STAFF_UUID = 'b0000000-0000-0000-0000-000000000001';
export const DEFAULT_DOCTOR_UUID = 'a0000000-0000-0000-0000-000000000001';

const ROLE_KEY = 'hims_active_role';
const DOCTOR_KEY = 'hims_active_doctor_id';
const STAFF_KEY = 'hims_active_staff_id';
const AUTH_SESSION_KEY = 'hims_auth_session';

export interface EntityPortalMeta {
  entity: EntityRole;
  title: string;
  shortTitle: string;
  subtitle: string;
  department: string;
  landingRoute: string;
  identifierLabel: string;
  identifierPlaceholder: string;
  demoIdentifier: string;
  demoPasscode: string;
  accentHue: 'teal' | 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'indigo' | 'cyan';
  capabilities: string[];
}

export const ENTITY_PORTALS: Record<EntityRole, EntityPortalMeta> = {
  admin: {
    entity: 'admin',
    title: 'Hospital Administrator',
    shortTitle: 'Admin',
    subtitle: 'Full executive command over departments, census, diagnostics, pharmacy & finance.',
    department: 'Command & Operations',
    landingRoute: '/',
    identifierLabel: 'Administrator ID / Email',
    identifierPlaceholder: 'EMP-ADM-001 or admin@hims.hospital',
    demoIdentifier: 'EMP-ADM-001',
    demoPasscode: 'HIMS-ADM-2026',
    accentHue: 'teal',
    capabilities: ['Executive Census & KPIs', 'OPD / Doctor Directory', 'Full EMR & Revenue Audit'],
  },
  doctor: {
    entity: 'doctor',
    title: 'Attending Physician',
    shortTitle: 'Doctor',
    subtitle: 'Consultations, SOAP EMR charting, e-prescribing & diagnostic lab requisitions.',
    department: 'Clinical Practice & OPD',
    landingRoute: '/clinical',
    identifierLabel: 'Physician Registration / ID',
    identifierPlaceholder: 'DOC-OPD-101 or MCI-REG-4421',
    demoIdentifier: 'DOC-OPD-101',
    demoPasscode: 'CLINIC-MD-2026',
    accentHue: 'sky',
    capabilities: ['Patient SOAP Charting', 'E-Prescriptions & Refills', 'Lab Test Ordering'],
  },
  nurse: {
    entity: 'nurse',
    title: 'OPD & Triage Nurse',
    shortTitle: 'Nurse',
    subtitle: 'Waiting-room queue orchestration, vitals intake & outpatient preparation.',
    department: 'Nursing & Triage Desk',
    landingRoute: '/opd',
    identifierLabel: 'Nurse Station ID',
    identifierPlaceholder: 'NRS-OPD-204',
    demoIdentifier: 'NRS-OPD-204',
    demoPasscode: 'TRIAGE-RN-2026',
    accentHue: 'emerald',
    capabilities: ['Live Token Queue Board', 'Check-in & Vitals Readiness', 'Doctor Slot Visibility'],
  },
  receptionist: {
    entity: 'receptionist',
    title: 'Front Desk Receptionist',
    shortTitle: 'Reception',
    subtitle: 'Patient UHID registration, demographic updates & token scheduling.',
    department: 'Patient Registration & Desk',
    landingRoute: '/patients',
    identifierLabel: 'Front Desk Terminal ID',
    identifierPlaceholder: 'REC-FDK-102',
    demoIdentifier: 'REC-FDK-102',
    demoPasscode: 'DESK-OPD-2026',
    accentHue: 'amber',
    capabilities: ['UHID Issuance & Search', 'Appointment Booking', 'Patient Intake Registry'],
  },
  lab_tech: {
    entity: 'lab_tech',
    title: 'Laboratory Technician',
    shortTitle: 'Lab Tech',
    subtitle: 'Specimen processing, analyzer result entry, catalog pricing & PDF reports.',
    department: 'Pathology & LIMS',
    landingRoute: '/lims',
    identifierLabel: 'LIMS Technologist ID',
    identifierPlaceholder: 'LAB-DIAG-301',
    demoIdentifier: 'LAB-DIAG-301',
    demoPasscode: 'PATH-LIMS-2026',
    accentHue: 'violet',
    capabilities: ['Sample Collection & Verification', 'Reference Range Entry', 'PDF Report Upload'],
  },
  pharmacist: {
    entity: 'pharmacist',
    title: 'Clinical Pharmacist',
    shortTitle: 'Pharmacist',
    subtitle: 'FEFO batch allocation, atomic prescription dispensing & formulary inventory.',
    department: 'Central Pharmacy',
    landingRoute: '/pharmacy',
    identifierLabel: 'Pharmacist License ID',
    identifierPlaceholder: 'PHM-RX-401',
    demoIdentifier: 'PHM-RX-401',
    demoPasscode: 'FEFO-RX-2026',
    accentHue: 'cyan',
    capabilities: ['Atomic Rx Dispensing', 'FEFO Batch Expiry Control', 'Formulary & Restock'],
  },
  billing: {
    entity: 'billing',
    title: 'Billing & Finance Staff',
    shortTitle: 'Billing',
    subtitle: 'Unbilled service import, GST/discount invoicing, A4 receipts & ledger settlement.',
    department: 'Revenue Cycle & Cash Desk',
    landingRoute: '/finance',
    identifierLabel: 'Cashier / Finance ID',
    identifierPlaceholder: 'FIN-REV-501',
    demoIdentifier: 'FIN-REV-501',
    demoPasscode: 'LEDGER-FIN-2026',
    accentHue: 'indigo',
    capabilities: ['Unbilled Charge Capture', 'Invoice Issue & Void', 'Multi-Mode Payment Ledger'],
  },
  patient: {
    entity: 'patient',
    title: 'Patient Health Portal',
    shortTitle: 'Patient',
    subtitle: 'Personal UHID gateway for visits, clinical summaries, lab PDFs & billing receipts.',
    department: 'Self-Service Health Gateway',
    landingRoute: '/my-portal',
    identifierLabel: 'UHID or Registered Phone',
    identifierPlaceholder: 'HIMS-2026-00001 or +919876543210',
    demoIdentifier: 'HIMS-2026-00001',
    demoPasscode: '1990-05-15',
    accentHue: 'rose',
    capabilities: ['Book & Reschedule OPD', 'Lab PDF Downloads', 'Pay Bills Online'],
  },
};

export const PATIENT_PERMISSIONS: RolePermissions = {
  label: 'Patient Self-Service',
  shortLabel: 'Patient',
  description: 'Read-only access to own appointments, clinical summaries, lab reports & invoices.',
  allowedModules: [],
  canRegisterPatient: false,
  canEditPatient: false,
  canDeletePatient: false,
  canManageOpdSetup: false,
  canBookAppointment: false,
  canCallQueue: false,
  canWriteConsultation: false,
  canViewClinical: true,
  canOrderLab: false,
  canEnterLabResults: false,
  canManageLabCatalog: false,
  canUploadLabReport: false,
  canManageDrugsAndStock: false,
  canDispensePharmacy: false,
  canCreateInvoice: false,
  canRecordPayment: false,
  canViewBilling: true,
};

export interface AuthSession {
  entityRole: EntityRole;
  displayName: string;
  identifier: string;
  department: string;
  doctorId?: string;
  staffUserId: string;
  patientId?: string;
  patientUhid?: string;
  signedInAt: string;
}

export interface LoginInput {
  entityRole: EntityRole;
  displayName: string;
  identifier: string;
  department?: string;
  doctorId?: string;
  staffUserId?: string;
  patientId?: string;
  patientUhid?: string;
  token?: string;
}

interface RoleContextValue {
  role: StaffRole;
  entityRole: EntityRole;
  setRole: (role: StaffRole) => void;
  permissions: RolePermissions;
  activeDoctorId: string;
  setActiveDoctorId: (id: string) => void;
  staffUserId: string;
  setStaffUserId: (id: string) => void;
  hasModuleAccess: (module: ModuleKey) => boolean;
  isAuthenticated: boolean;
  sessionUser: AuthSession | null;
  login: (input: LoginInput) => AuthSession;
  logout: () => void;
}

const RoleContext = createContext<RoleContextValue | null>(null);

function loadSavedSession(): AuthSession | null {
  try {
    const token = getAuthToken();
    if (!token) return null;
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed || !(parsed.entityRole in ENTITY_PORTALS)) return null;
    if (parsed.entityRole === 'patient' && !parsed.patientId) return null;
    return {
      ...parsed,
      staffUserId: parsed.staffUserId && isUuid(parsed.staffUserId) ? parsed.staffUserId : DEFAULT_STAFF_UUID,
      doctorId: parsed.doctorId && isUuid(parsed.doctorId) ? parsed.doctorId : undefined,
    };
  } catch {
    return null;
  }
}

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<AuthSession | null>(() => loadSavedSession());

  const [role, setRoleState] = useState<StaffRole>(() => {
    const savedSession = loadSavedSession();
    if (savedSession && savedSession.entityRole !== 'patient') {
      return savedSession.entityRole;
    }
    try {
      const saved = window.localStorage.getItem(ROLE_KEY) as StaffRole | null;
      if (saved && saved in ROLE_MATRIX) return saved;
    } catch {
      // ignore
    }
    return 'admin';
  });

  const [activeDoctorId, setActiveDoctorIdState] = useState<string>(() => {
    const savedSession = loadSavedSession();
    if (savedSession?.doctorId && isUuid(savedSession.doctorId)) {
      return savedSession.doctorId;
    }
    try {
      const saved = window.localStorage.getItem(DOCTOR_KEY);
      if (saved && isUuid(saved)) return saved;
    } catch {
      // ignore
    }
    return DEFAULT_DOCTOR_UUID;
  });

  const [staffUserId, setStaffUserIdState] = useState<string>(() => {
    const savedSession = loadSavedSession();
    if (savedSession?.staffUserId && isUuid(savedSession.staffUserId)) {
      return savedSession.staffUserId;
    }
    try {
      const saved = window.localStorage.getItem(STAFF_KEY);
      if (saved && isUuid(saved)) return saved;
    } catch {
      // ignore
    }
    return DEFAULT_STAFF_UUID;
  });

  const persistSession = (next: AuthSession | null) => {
    setSessionUser(next);
    try {
      if (next) {
        window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(AUTH_SESSION_KEY);
      }
    } catch {
      // ignore
    }
  };

  const setRole = (next: StaffRole) => {
    setRoleState(next);
    try {
      window.localStorage.setItem(ROLE_KEY, next);
    } catch {
      // ignore
    }
    if (sessionUser) {
      const portal = ENTITY_PORTALS[next];
      persistSession({
        ...sessionUser,
        entityRole: next,
        displayName: portal.title,
        department: portal.department,
        patientId: undefined,
        patientUhid: undefined,
      });
    }
  };

  const setActiveDoctorId = (id: string) => {
    setActiveDoctorIdState(id);
    try {
      window.localStorage.setItem(DOCTOR_KEY, id);
    } catch {
      // ignore
    }
    if (sessionUser) {
      persistSession({ ...sessionUser, doctorId: id });
    }
  };

  const setStaffUserId = (id: string) => {
    setStaffUserIdState(id);
    try {
      window.localStorage.setItem(STAFF_KEY, id);
    } catch {
      // ignore
    }
    if (sessionUser) {
      persistSession({ ...sessionUser, staffUserId: id });
    }
  };

  const login = (input: LoginInput): AuthSession => {
    const portal = ENTITY_PORTALS[input.entityRole];
    const resolvedStaffId =
      input.staffUserId && isUuid(input.staffUserId) ? input.staffUserId : DEFAULT_STAFF_UUID;
    const resolvedDoctorId =
      input.doctorId && isUuid(input.doctorId) ? input.doctorId : activeDoctorId || DEFAULT_DOCTOR_UUID;

    if (input.token) {
      setAuthToken(input.token);
    }

    if (input.entityRole !== 'patient') {
      setRoleState(input.entityRole);
      try {
        window.localStorage.setItem(ROLE_KEY, input.entityRole);
      } catch {
        // ignore
      }
    }

    if (input.doctorId && isUuid(input.doctorId)) {
      setActiveDoctorIdState(resolvedDoctorId);
      try {
        window.localStorage.setItem(DOCTOR_KEY, resolvedDoctorId);
      } catch {
        // ignore
      }
    }

    setStaffUserIdState(resolvedStaffId);
    try {
      window.localStorage.setItem(STAFF_KEY, resolvedStaffId);
    } catch {
      // ignore
    }

    const nextSession: AuthSession = {
      entityRole: input.entityRole,
      displayName: input.displayName.trim() || portal.title,
      identifier: input.identifier.trim() || portal.demoIdentifier,
      department: input.department?.trim() || portal.department,
      doctorId: input.entityRole === 'doctor' ? resolvedDoctorId : undefined,
      staffUserId: resolvedStaffId,
      patientId: input.entityRole === 'patient' ? input.patientId : undefined,
      patientUhid: input.entityRole === 'patient' ? input.patientUhid : undefined,
      signedInAt: new Date().toISOString(),
    };
    persistSession(nextSession);
    return nextSession;
  };

  const logout = () => {
    setAuthToken(null);
    persistSession(null);
  };

  useEffect(() => {
    const handleUnauthorized = () => {
      setAuthToken(null);
      persistSession(null);
    };
    window.addEventListener('hims:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('hims:unauthorized', handleUnauthorized);
  }, []);

  const entityRole: EntityRole = sessionUser?.entityRole ?? role;

  const permissions = useMemo(
    () => (entityRole === 'patient' ? PATIENT_PERMISSIONS : ROLE_MATRIX[role]),
    [entityRole, role]
  );

  const hasModuleAccess = (module: ModuleKey) =>
    entityRole !== 'patient' && permissions.allowedModules.includes(module);

  return (
    <RoleContext.Provider
      value={{
        role,
        entityRole,
        setRole,
        permissions,
        activeDoctorId,
        setActiveDoctorId,
        staffUserId,
        setStaffUserId,
        hasModuleAccess,
        isAuthenticated: sessionUser !== null,
        sessionUser,
        login,
        logout,
      }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) throw new Error('useRole must be used inside RoleProvider');
  return ctx;
}
