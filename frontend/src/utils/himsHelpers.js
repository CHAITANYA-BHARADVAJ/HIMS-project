import { getClinicDateKey } from './invoiceHelpers.js';

export const MAX_REPORT_BYTES = 10 * 1024 * 1024; // 10 MB binary limit

export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isNotFutureDate(dateStr, referenceDateStr = null) {
  if (!isValidCalendarDate(dateStr)) return false;
  const todayStr = referenceDateStr || getClinicDateKey(new Date(), 'Asia/Kolkata');
  return dateStr.trim() <= todayStr;
}

export function isValidPhone(phone) {
  if (typeof phone !== 'string') return false;
  return /^\+?[0-9]{10,15}$/.test(phone.trim());
}

export function isValidStaffUsername(username) {
  if (typeof username !== 'string') return false;
  return /^[A-Za-z0-9._-]{3,60}$/.test(username.trim());
}

/**
 * Ensures appointment scheduled_at is always ISO 8601 with explicit timezone offset.
 * Backend Zod rejects offset-less strings like "2026-12-07T10:30".
 */
export function toIsoWithTimezone(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Appointment date and time is required.');
  }
  const trimmed = input.trim();
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid appointment date and time format.');
  }
  return hasOffset ? trimmed : parsed.toISOString();
}

export function formatDateTimeLocalValue(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function formatDisplayDateTime(isoStr) {
  if (!isoStr) return '—';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function parseIcd10Codes(input) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
    ? input.split(/[\s,;]+/)
    : [];
  const seen = new Set();
  const result = [];
  for (const item of rawList) {
    const clean = String(item || '').trim().toUpperCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

export function validateUploadFileSize(byteLength) {
  return Number.isFinite(byteLength) && byteLength > 0 && byteLength <= MAX_REPORT_BYTES;
}

export function readFileAsBase64Report(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Please choose a report file to upload.'));
      return;
    }
    if (!validateUploadFileSize(file.size)) {
      reject(new Error('Report file exceeds the 10 MB maximum upload limit.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve({
        file_name: file.name || 'report.pdf',
        content_type: file.type || 'application/pdf',
        file_base64: dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function nullifyEmptyOptionalKeys(payload, optionalKeys = []) {
  const next = { ...payload };
  for (const key of optionalKeys) {
    if (key in next && typeof next[key] === 'string' && next[key].trim() === '') {
      next[key] = null;
    }
  }
  return next;
}
