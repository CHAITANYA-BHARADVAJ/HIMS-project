import React, { createContext, useContext, useMemo, useState } from 'react';
import { isUuid } from '@/lib/format';

export type StaffRole =
  | 'admin'
  | 'receptionist'
  | 'nurse'
  | 'doctor'
  | 'lab_tech'
  | 'pharmacist'
  | 'billing';

export type ModuleKey =
  | 'overview'
  | 'patients'
  | 'opd'
  | 'clinical'
  | 'lims'
  | 'pharmacy'
  | 'finance';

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
    allowedModules: ['overview', 'patients', 'opd', 'clinical', 'lims', 'pharmacy', 'finance'],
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

interface RoleContextValue {
  role: StaffRole;
  setRole: (role: StaffRole) => void;
  permissions: RolePermissions;
  activeDoctorId: string;
  setActiveDoctorId: (id: string) => void;
  staffUserId: string;
  setStaffUserId: (id: string) => void;
  hasModuleAccess: (module: ModuleKey) => boolean;
}

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [role, setRoleState] = useState<StaffRole>(() => {
    try {
      const saved = window.localStorage.getItem(ROLE_KEY) as StaffRole | null;
      if (saved && saved in ROLE_MATRIX) return saved;
    } catch {
      // ignore
    }
    return 'admin';
  });

  const [activeDoctorId, setActiveDoctorIdState] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(DOCTOR_KEY);
      if (saved && isUuid(saved)) return saved;
    } catch {
      // ignore
    }
    return DEFAULT_DOCTOR_UUID;
  });

  const [staffUserId, setStaffUserIdState] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(STAFF_KEY);
      if (saved && isUuid(saved)) return saved;
    } catch {
      // ignore
    }
    return DEFAULT_STAFF_UUID;
  });

  const setRole = (next: StaffRole) => {
    setRoleState(next);
    try {
      window.localStorage.setItem(ROLE_KEY, next);
    } catch {
      // ignore
    }
  };

  const setActiveDoctorId = (id: string) => {
    setActiveDoctorIdState(id);
    try {
      window.localStorage.setItem(DOCTOR_KEY, id);
    } catch {
      // ignore
    }
  };

  const setStaffUserId = (id: string) => {
    setStaffUserIdState(id);
    try {
      window.localStorage.setItem(STAFF_KEY, id);
    } catch {
      // ignore
    }
  };

  const permissions = useMemo(() => ROLE_MATRIX[role], [role]);

  const hasModuleAccess = (module: ModuleKey) =>
    permissions.allowedModules.includes(module);

  return (
    <RoleContext.Provider
      value={{
        role,
        setRole,
        permissions,
        activeDoctorId,
        setActiveDoctorId,
        staffUserId,
        setStaffUserId,
        hasModuleAccess,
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
