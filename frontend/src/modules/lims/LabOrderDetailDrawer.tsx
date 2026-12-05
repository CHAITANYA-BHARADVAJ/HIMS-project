import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle,
  DownloadSimple,
  Printer,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import { ApiError } from '@/lib/api';
import { isSupabaseStorageConfigured } from '@/lib/env';
import { uploadLabReportToStorage } from '@/lib/supabase';
import { formatDateTime, fullPatientName } from '@/lib/format';
import { limsService, opdService } from '@/services/hims';
import { ApiResponse, LabOrder, LabOrderItem, LabOrderStatus, LabTestCatalogItem } from '@/types/hims';
import { useRole } from '@/context/RoleContext';
import { useToast } from '@/context/ToastContext';
import { Badge, formatStatusLabel, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/DataState';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/FormControls';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read file contents'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

const ORDER_STEPS: LabOrderStatus[] = [
  'pending',
  'sample_collected',
  'processing',
  'resulted',
  'delivered',
];

function checkOutOfRange(value: string, range?: string | null): boolean | null {
  if (!value.trim() || !range) return null;
  const num = Number(value.trim());
  if (Number.isNaN(num)) return null;
  const m = range.match(/(-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const low = Number(m[1]);
  const high = Number(m[2]);
  if (Number.isNaN(low) || Number.isNaN(high)) return null;
  return num < low || num > high;
}

interface ItemDraft {
  result_value: string;
  result_unit: string;
  reference_range: string;
  is_abnormal: boolean;
}

export function LabOrderDetailDrawer({
  open,
  onClose,
  orderId,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string | null;
}) {
  const queryClient = useQueryClient();
  const { permissions, activeDoctorId } = useRole();
  const { pushToast } = useToast();

  const orderQuery = useQuery({
    queryKey: ['lims-order-detail', orderId],
    queryFn: async () => (await limsService.getOrderById(orderId!)).data,
    enabled: open && Boolean(orderId),
  });

  const catalogQuery = useQuery({
    queryKey: ['lims-tests'],
    queryFn: async () => (await limsService.listTests()).data || [],
    enabled: open,
  });

  const doctorsQuery = useQuery({
    queryKey: ['opd-doctors', 'all'],
    queryFn: async () => (await opdService.listDoctors()).data || [],
    enabled: open,
  });

  const [itemDrafts, setItemDrafts] = useState<Record<string, ItemDraft>>({});
  const [reportPath, setReportPath] = useState('');
  const [reportFileName, setReportFileName] = useState('');
  const [reportUploaderId, setReportUploaderId] = useState(activeDoctorId);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [showPrintView, setShowPrintView] = useState(false);
  const initializedOrderIdRef = useRef<string | null>(null);

  const order = orderQuery.data;
  const catalog = catalogQuery.data || [];
  const doctors = doctorsQuery.data || [];

  const catalogById = new Map<string, LabTestCatalogItem>(catalog.map((t) => [t.id, t]));

  useEffect(() => {
    if (!open) {
      initializedOrderIdRef.current = null;
      return;
    }
    if (!order) return;

    const isNewOrder = initializedOrderIdRef.current !== order.id;
    if (isNewOrder) {
      initializedOrderIdRef.current = order.id;
      const nextDrafts: Record<string, ItemDraft> = {};
      for (const item of order.items || []) {
        const cat = catalogById.get(item.test_id);
        nextDrafts[item.id] = {
          result_value: item.result_value || '',
          result_unit: item.result_unit || cat?.default_unit || '',
          reference_range: item.reference_range || cat?.reference_range || '',
          is_abnormal: Boolean(item.is_abnormal),
        };
      }
      setItemDrafts(nextDrafts);
      setReportPath(order.report_path || '');
      setReportFileName(order.report_file_name || '');
      setReportUploaderId(order.report_uploaded_by || order.ordered_by || activeDoctorId);
      setShowPrintView(false);
    } else {
      // Preserve unsaved drafts on other test items when catalog loads or one item saves
      setItemDrafts((prev) => {
        const updated = { ...prev };
        let changed = false;
        for (const item of order.items || []) {
          const cat = catalogById.get(item.test_id);
          if (!updated[item.id]) {
            updated[item.id] = {
              result_value: item.result_value || '',
              result_unit: item.result_unit || cat?.default_unit || '',
              reference_range: item.reference_range || cat?.reference_range || '',
              is_abnormal: Boolean(item.is_abnormal),
            };
            changed = true;
          } else if (cat) {
            const cur = updated[item.id];
            if (!cur.result_unit && cat.default_unit) {
              updated[item.id] = { ...cur, result_unit: cat.default_unit };
              changed = true;
            }
            if (!updated[item.id].reference_range && cat.reference_range) {
              updated[item.id] = { ...updated[item.id], reference_range: cat.reference_range };
              changed = true;
            }
          }
        }
        return changed ? updated : prev;
      });
    }
  }, [open, order, catalog.length, activeDoctorId]);

  const statusMutation = useMutation({
    mutationFn: (status: LabOrderStatus) => limsService.updateOrderStatus(order!.id, status),
    onMutate: async (status) => {
      const id = order!.id;
      await queryClient.cancelQueries({ queryKey: ['lims-order-detail', id] });
      await queryClient.cancelQueries({ queryKey: ['lims-orders'] });

      const prevDetail = queryClient.getQueryData<LabOrder>(['lims-order-detail', id]);
      const prevLists = queryClient.getQueriesData<ApiResponse<LabOrder[]>>({
        queryKey: ['lims-orders'],
      });

      queryClient.setQueryData<LabOrder>(['lims-order-detail', id], (old) =>
        old ? { ...old, status } : old
      );
      queryClient.setQueriesData<ApiResponse<LabOrder[]>>({ queryKey: ['lims-orders'] }, (old) =>
        old
          ? {
              ...old,
              data: old.data.map((o) => (o.id === id ? { ...o, status } : o)),
            }
          : old
      );

      return { id, prevDetail, prevLists };
    },
    onSuccess: (_res, status) => {
      pushToast({
        type: 'success',
        title: `Lab order status: ${formatStatusLabel(status)}`,
      });
    },
    onError: (err, _vars, ctx) => {
      if (ctx) {
        queryClient.setQueryData(['lims-order-detail', ctx.id], ctx.prevDetail);
        ctx.prevLists?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      }
      pushToast({
        type: 'error',
        title: 'Status update failed — reverted',
        description: err instanceof Error ? err.message : 'Unable to update status',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['lims-order-detail', order!.id] });
      queryClient.invalidateQueries({ queryKey: ['lims-orders'] });
      queryClient.invalidateQueries({ queryKey: ['overview-labs'] });
      queryClient.invalidateQueries({ queryKey: ['patient-labs', order!.patient_id] });
    },
  });

  const saveItemMutation = useMutation({
    mutationFn: ({ itemId, draft }: { itemId: string; draft: ItemDraft }) => {
      if (!draft.result_value.trim()) {
        throw new Error('Result value is required.');
      }
      return limsService.updateItemResult(itemId, {
        result_value: draft.result_value.trim(),
        result_unit: draft.result_unit.trim() || undefined,
        reference_range: draft.reference_range.trim() || undefined,
        is_abnormal: draft.is_abnormal,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lims-order-detail', order!.id] });
      queryClient.invalidateQueries({ queryKey: ['lims-orders'] });
      queryClient.invalidateQueries({ queryKey: ['overview-labs'] });
      queryClient.invalidateQueries({ queryKey: ['patient-labs', order!.patient_id] });
      pushToast({ type: 'success', title: 'Test result saved' });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Failed to save test result',
        description: err instanceof Error ? err.message : 'Validation failed',
      });
    },
  });

  const attachReportMutation = useMutation({
    mutationFn: (payload: {
      report_path: string;
      report_file_name: string;
      report_uploaded_by: string;
    }) => limsService.attachReport(order!.id, payload),
    onSuccess: (res) => {
      setReportPath(res.data.report_path || '');
      setReportFileName(res.data.report_file_name || '');
      queryClient.invalidateQueries({ queryKey: ['lims-order-detail', order!.id] });
      queryClient.invalidateQueries({ queryKey: ['lims-orders'] });
      queryClient.invalidateQueries({ queryKey: ['overview-labs'] });
      queryClient.invalidateQueries({ queryKey: ['patient-labs', order!.patient_id] });
      pushToast({
        type: 'success',
        title: 'Lab report attached & marked delivered',
      });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not attach report',
        description: err instanceof Error ? err.message : 'Ensure uploader is a valid doctor UUID.',
      });
    },
  });

  const downloadMutation = useMutation({
    mutationFn: () => limsService.getReportDownloadUrl(order!.id),
    onSuccess: (res) => {
      window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: 'Could not generate signed URL',
        description: err instanceof Error ? err.message : 'Storage file may not exist in bucket.',
      });
    },
  });

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !order) return;
    if (!reportUploaderId) {
      pushToast({ type: 'error', title: 'Select an uploader doctor first' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      pushToast({ type: 'error', title: 'PDF exceeds 10 MB limit' });
      e.target.value = '';
      return;
    }

    setUploadingPdf(true);
    try {
      const base64 = await readFileAsBase64(file);
      try {
        const res = await limsService.uploadReport(order.id, {
          file_name: file.name,
          content_type: file.type || 'application/pdf',
          file_base64: base64,
          report_uploaded_by: reportUploaderId,
        });
        setReportPath(res.data.report_path || '');
        setReportFileName(res.data.report_file_name || file.name);
        queryClient.invalidateQueries({ queryKey: ['lims-order-detail', order.id] });
        queryClient.invalidateQueries({ queryKey: ['lims-orders'] });
        queryClient.invalidateQueries({ queryKey: ['overview-labs'] });
        queryClient.invalidateQueries({ queryKey: ['patient-labs', order.patient_id] });
        pushToast({ type: 'success', title: 'Lab report uploaded & marked delivered' });
      } catch (backendErr) {
        // Fallback to direct Supabase upload if backend doesn't have /report/upload yet
        if (backendErr instanceof ApiError && backendErr.status === 404 && isSupabaseStorageConfigured) {
          const uploaded = await uploadLabReportToStorage(order.id, file);
          setReportPath(uploaded.reportPath);
          setReportFileName(uploaded.fileName);
          await attachReportMutation.mutateAsync({
            report_path: uploaded.reportPath,
            report_file_name: uploaded.fileName,
            report_uploaded_by: reportUploaderId,
          });
        } else {
          throw backendErr;
        }
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Report upload failed',
        description:
          err instanceof Error
            ? `${err.message} You can still attach a storage path manually below.`
            : 'Upload failed',
      });
    } finally {
      setUploadingPdf(false);
      e.target.value = '';
    }
  };

  const handleManualAttach = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportPath.trim() || !reportFileName.trim() || !reportUploaderId) {
      pushToast({
        type: 'error',
        title: 'Missing report fields',
        description: 'Storage path, file name, and doctor uploader ID are required.',
      });
      return;
    }
    attachReportMutation.mutate({
      report_path: reportPath.trim(),
      report_file_name: reportFileName.trim(),
      report_uploaded_by: reportUploaderId,
    });
  };

  const currentStepIdx = order ? ORDER_STEPS.indexOf(order.status) : 0;
  const nextStatus =
    order && currentStepIdx >= 0 && currentStepIdx < ORDER_STEPS.length - 1
      ? ORDER_STEPS[currentStepIdx + 1]
      : null;
  const allItemsResulted =
    Boolean(order?.items?.length) && order!.items!.every((i) => Boolean(i.result_value));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      widthClass="max-w-3xl"
      printable={showPrintView}
      title={order ? `Lab Order · ${fullPatientName(order.patient)}` : 'Lab Order Details'}
      subtitle={
        order
          ? `${order.patient?.uhid || ''} · Ordered by ${order.doctor?.full_name || 'Doctor'} on ${formatDateTime(
              order.created_at
            )}`
          : undefined
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={!order}
            onClick={() => setShowPrintView((v) => !v)}
          >
            <Printer className="h-3.5 w-3.5" weight="bold" />
            {showPrintView ? 'Back to Workflow' : 'Printable Lab Report'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {orderQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
          <div className="h-44 animate-pulse rounded-md bg-[var(--bg-subtle)]" />
        </div>
      ) : orderQuery.isError || !order ? (
        <ErrorBanner
          title="Unable to load lab order"
          error={orderQuery.error || 'Lab order record not found'}
          onRetry={() => orderQuery.refetch()}
        />
      ) : showPrintView ? (
        <div className="print-sheet space-y-5 rounded-lg border border-[var(--border-subtle)] bg-white p-6 text-zinc-900">
          <div className="flex items-start justify-between border-b border-zinc-200 pb-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight">HIMS Clinical Laboratory Report</h2>
              <p className="text-xs text-zinc-500">Order ID: {order.id}</p>
            </div>
            <Button
              size="sm"
              className="no-print"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" weight="bold" />
              Print / Save PDF
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-md bg-zinc-50 p-3 text-xs">
            <div>
              <span className="text-zinc-500">Patient:</span>{' '}
              <strong>{fullPatientName(order.patient)}</strong>
            </div>
            <div>
              <span className="text-zinc-500">UHID:</span>{' '}
              <strong className="font-mono">{order.patient?.uhid}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Ordering Physician:</span>{' '}
              <strong>{order.doctor?.full_name || '—'}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Priority / Status:</span>{' '}
              <strong className="uppercase">{order.priority}</strong> · {formatStatusLabel(order.status)}
            </div>
          </div>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-300 text-zinc-600">
                <th className="py-2 pr-3">Investigation</th>
                <th className="py-2 pr-3">Result</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2 pr-3">Reference Range</th>
                <th className="py-2 text-right">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {(order.items || []).map((item: LabOrderItem) => (
                <tr key={item.id}>
                  <td className="py-2.5 pr-3 font-medium">{item.test_name || 'Test'}</td>
                  <td
                    className={`py-2.5 pr-3 font-mono ${
                      item.is_abnormal ? 'font-bold text-rose-700' : ''
                    }`}
                  >
                    {item.result_value || 'Pending'}
                  </td>
                  <td className="py-2.5 pr-3">{item.result_unit || '—'}</td>
                  <td className="py-2.5 pr-3 font-mono">{item.reference_range || '—'}</td>
                  <td className="py-2.5 text-right">
                    {item.result_value ? (item.is_abnormal ? 'ABNORMAL' : 'Normal') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="pt-4 text-[11px] text-zinc-500">
            Generated electronically via HIMS LIMS · {formatDateTime(new Date().toISOString())}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status Workflow Bar */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge tone={statusTone(order.priority)}>{order.priority.toUpperCase()}</Badge>
                <Badge tone={statusTone(order.status)}>{formatStatusLabel(order.status)}</Badge>
              </div>

              {permissions.canEnterLabResults && (
                <div className="flex items-center gap-2">
                  {nextStatus && (
                    <Button
                      size="sm"
                      loading={statusMutation.isPending}
                      onClick={() => statusMutation.mutate(nextStatus)}
                    >
                      Advance to {formatStatusLabel(nextStatus)}
                    </Button>
                  )}
                  <Select
                    value={order.status}
                    onChange={(e) => statusMutation.mutate(e.target.value as LabOrderStatus)}
                    className="h-8 w-40 text-xs"
                    aria-label="Override lab order status"
                  >
                    {ORDER_STEPS.map((s) => (
                      <option key={s} value={s}>
                        {formatStatusLabel(s)}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-5 gap-1.5">
              {ORDER_STEPS.map((step, idx) => {
                const done = idx <= currentStepIdx;
                return (
                  <div key={step} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full ${
                        done ? 'bg-[var(--accent)]' : 'bg-[var(--border-subtle)]'
                      }`}
                    />
                    <span
                      className={`block truncate text-[10px] font-medium ${
                        done ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {formatStatusLabel(step)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* All items resulted banner */}
          {permissions.canEnterLabResults &&
            allItemsResulted &&
            ['pending', 'sample_collected', 'processing'].includes(order.status) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <span>All test items now have recorded results.</span>
                <Button
                  size="sm"
                  onClick={() => statusMutation.mutate('resulted')}
                  loading={statusMutation.isPending}
                >
                  <CheckCircle className="h-3.5 w-3.5" weight="bold" />
                  Mark Order Resulted
                </Button>
              </div>
            )}

          {/* Test Items & Result Entry */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Ordered Investigations ({(order.items || []).length})
            </h3>

            {(order.items || []).map((item) => {
              const draft = itemDrafts[item.id] || {
                result_value: item.result_value || '',
                result_unit: item.result_unit || '',
                reference_range: item.reference_range || '',
                is_abnormal: item.is_abnormal,
              };

              const updateDraft = (patch: Partial<ItemDraft>) => {
                setItemDrafts((prev) => {
                  const merged = { ...draft, ...patch };
                  if ('result_value' in patch || 'reference_range' in patch) {
                    const out = checkOutOfRange(merged.result_value, merged.reference_range);
                    if (out !== null) {
                      merged.is_abnormal = out;
                    }
                  }
                  return { ...prev, [item.id]: merged };
                });
              };

              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.test_name || 'Lab Test'}
                      </span>
                      {item.resulted_at && (
                        <span className="ml-2 text-xs text-[var(--text-muted)] tabular-nums">
                          Resulted {formatDateTime(item.resulted_at)}
                        </span>
                      )}
                    </div>
                    {item.result_value ? (
                      <Badge tone={item.is_abnormal ? 'red' : 'green'}>
                        {item.is_abnormal ? 'Abnormal' : 'Normal'}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Awaiting Result</Badge>
                    )}
                  </div>

                  {permissions.canEnterLabResults ? (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
                      <Field label="Result Value" className="sm:col-span-3">
                        <Input
                          value={draft.result_value}
                          onChange={(e) => updateDraft({ result_value: e.target.value })}
                          placeholder="14.2"
                          className="font-mono text-xs"
                        />
                      </Field>
                      <Field label="Unit" className="sm:col-span-2">
                        <Input
                          value={draft.result_unit}
                          onChange={(e) => updateDraft({ result_unit: e.target.value })}
                          placeholder="g/dL"
                        />
                      </Field>
                      <Field label="Reference Range" className="sm:col-span-3">
                        <Input
                          value={draft.reference_range}
                          onChange={(e) => updateDraft({ reference_range: e.target.value })}
                          placeholder="13.5-17.5"
                          className="font-mono text-xs"
                        />
                      </Field>
                      <div className="flex items-center gap-2 sm:col-span-2 sm:pb-2">
                        <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.is_abnormal}
                            onChange={(e) => updateDraft({ is_abnormal: e.target.checked })}
                            className="accent-rose-600"
                          />
                          Abnormal
                        </label>
                      </div>
                      <div className="sm:col-span-2 sm:text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={
                            saveItemMutation.isPending &&
                            saveItemMutation.variables?.itemId === item.id
                          }
                          onClick={() => saveItemMutation.mutate({ itemId: item.id, draft })}
                          className="w-full sm:w-auto"
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                      <span>
                        Result:{' '}
                        <strong
                          className={`font-mono ${
                            item.is_abnormal
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {item.result_value || 'Pending'} {item.result_unit || ''}
                        </strong>
                      </span>
                      {item.reference_range && (
                        <span>
                          Ref: <code className="font-mono">{item.reference_range}</code>
                        </span>
                      )}
                      {item.is_abnormal && (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                          <Warning className="h-3.5 w-3.5" weight="fill" />
                          Out of range
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* PDF Report Storage Section */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Verified PDF Lab Report
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Encrypted digital report attachment with secure temporary download access.
                </p>
              </div>
              {order.report_path && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={downloadMutation.isPending}
                  onClick={() => downloadMutation.mutate()}
                >
                  <DownloadSimple className="h-3.5 w-3.5" weight="bold" />
                  Download Report PDF
                </Button>
              )}
            </div>

            {order.report_path && (
              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                <p className="font-medium text-[var(--text-primary)]">
                  Attached: {order.report_file_name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  {order.report_path}
                </p>
              </div>
            )}

            {permissions.canUploadLabReport && (
              <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
                <Field
                  label="Signing Pathologist / Physician"
                  hint="Recorded as the verifying medical officer for this report."
                >
                  <Select
                    value={reportUploaderId}
                    onChange={(e) => setReportUploaderId(e.target.value)}
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]">
                    <UploadSimple className="h-3.5 w-3.5 text-[var(--accent)]" weight="bold" />
                    {uploadingPdf ? 'Uploading PDF...' : 'Upload PDF Report'}
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={uploadingPdf}
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  </label>
                  <span className="text-xs text-[var(--text-muted)]">
                    Attach verified PDF document (max 10 MB).
                  </span>
                </div>

                <form onSubmit={handleManualAttach} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
                  <Field label="Storage Object Path" className="sm:col-span-6">
                    <Input
                      value={reportPath}
                      onChange={(e) => setReportPath(e.target.value)}
                      placeholder="2026/11/order-id.pdf"
                      className="font-mono text-xs"
                    />
                  </Field>
                  <Field label="File Name" className="sm:col-span-4">
                    <Input
                      value={reportFileName}
                      onChange={(e) => setReportFileName(e.target.value)}
                      placeholder="cbc-report.pdf"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      size="sm"
                      loading={attachReportMutation.isPending}
                      className="w-full"
                    >
                      Attach
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}
