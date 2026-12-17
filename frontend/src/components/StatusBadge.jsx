import React from 'react';
import {
  FileEdit,
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Calendar,
  UserCheck,
  Activity,
  AlertTriangle,
  FlaskConical,
  FileCheck2,
  Share2,
} from 'lucide-react';

const BADGE_STYLES = {
  // Finance / Invoice statuses
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  issued: 'bg-blue-50 text-blue-800 border-blue-200',
  finalized: 'bg-blue-50 text-blue-800 border-blue-200',
  partially_paid: 'bg-amber-50 text-amber-800 border-amber-200',
  paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-red-50 text-red-800 border-red-200',
  refunded: 'bg-slate-100 text-slate-800 border-slate-300',
  // OPD Appointment statuses
  scheduled: 'bg-blue-50 text-blue-800 border-blue-200',
  checked_in: 'bg-teal-50 text-teal-800 border-teal-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  no_show: 'bg-slate-100 text-slate-700 border-slate-200',
  // Clinical consultation statuses
  open: 'bg-teal-50 text-teal-800 border-teal-200',
  referred: 'bg-blue-50 text-blue-800 border-blue-200',
  // LIMS Lab order statuses
  pending: 'bg-slate-100 text-slate-700 border-slate-200',
  sample_collected: 'bg-blue-50 text-blue-800 border-blue-200',
  processing: 'bg-amber-50 text-amber-800 border-amber-200',
  resulted: 'bg-teal-50 text-teal-800 border-teal-200',
  delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  // Priorities & account state
  routine: 'bg-slate-100 text-slate-700 border-slate-200',
  urgent: 'bg-amber-50 text-amber-800 border-amber-200',
  stat: 'bg-red-50 text-red-800 border-red-200',
  emergency: 'bg-red-50 text-red-800 border-red-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  available: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  on_leave: 'bg-amber-50 text-amber-800 border-amber-200',
  off_duty: 'bg-slate-100 text-slate-600 border-slate-200',
};

const LABELS = {
  draft: 'Draft',
  issued: 'Awaiting payment',
  finalized: 'Awaiting payment',
  partially_paid: 'Payment remaining',
  paid: 'Paid in full',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  scheduled: 'Scheduled',
  checked_in: 'Checked in',
  in_progress: 'In progress',
  completed: 'Completed',
  no_show: 'No show',
  open: 'Open',
  referred: 'Referred',
  pending: 'Pending',
  sample_collected: 'Sample collected',
  processing: 'Processing',
  resulted: 'Resulted',
  delivered: 'Delivered',
  routine: 'Routine',
  urgent: 'Urgent',
  stat: 'STAT',
  emergency: 'Emergency',
  active: 'Active',
  inactive: 'Inactive',
  available: 'Available',
  on_leave: 'On leave',
  off_duty: 'Off duty',
};

const STATUS_ICONS = {
  draft: FileEdit,
  issued: Send,
  finalized: Send,
  partially_paid: Clock,
  paid: CheckCircle2,
  cancelled: XCircle,
  refunded: RotateCcw,
  scheduled: Calendar,
  checked_in: UserCheck,
  in_progress: Activity,
  completed: CheckCircle2,
  no_show: XCircle,
  open: Activity,
  referred: Share2,
  pending: Clock,
  sample_collected: FlaskConical,
  processing: FlaskConical,
  resulted: FileCheck2,
  delivered: CheckCircle2,
  routine: Clock,
  urgent: AlertTriangle,
  stat: AlertTriangle,
  emergency: AlertTriangle,
  active: CheckCircle2,
  inactive: XCircle,
  available: CheckCircle2,
  on_leave: Clock,
  off_duty: Clock,
};

export default function StatusBadge({ status, label: customLabel }) {
  const key = String(status || 'draft').toLowerCase();
  const style = BADGE_STYLES[key] || BADGE_STYLES.draft;
  const label = customLabel || LABELS[key] || status;
  const Icon = STATUS_ICONS[key] || FileEdit;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap ${style}`}
    >
      <Icon className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} aria-hidden="true" />
      {label}
    </span>
  );
}
