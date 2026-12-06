import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

export type StaffRole =
  | 'admin'
  | 'doctor'
  | 'nurse'
  | 'receptionist'
  | 'lab_tech'
  | 'pharmacist'
  | 'billing';

export type AuthRole = StaffRole | 'patient';

export interface AuthTokenPayload {
  sub: string;
  role: AuthRole;
  username?: string;
  full_name: string;
  doctor_id?: string | null;
  patient_id?: string | null;
  uhid?: string | null;
  department_id?: string | null;
  iat: number;
  exp: number;
}

const DEFAULT_EXPIRES_SECONDS = 12 * 60 * 60; // 12 hours
const PLACEHOLDER_SECRETS = new Set(['replace-with-a-long-random-secret-key']);
let fallbackDevSecret: string | null = null;

function getJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (configured.length >= 16 && !PLACEHOLDER_SECRETS.has(configured)) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Missing strong JWT_SECRET environment variable in production');
  }
  if (!fallbackDevSecret) {
    fallbackDevSecret = randomBytes(32).toString('hex');
    console.warn('⚠️  JWT_SECRET not set — using an ephemeral process secret for development.');
  }
  return fallbackDevSecret;
}

export function assertJwtConfigured(): void {
  getJwtSecret();
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signAuthToken(
  claims: Omit<AuthTokenPayload, 'iat' | 'exp'>,
  expiresInSeconds = DEFAULT_EXPIRES_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: AuthTokenPayload = {
    ...claims,
    iat: now,
    exp: now + expiresInSeconds,
  };

  const headerEncoded = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerEncoded}.${payloadEncoded}`;

  const signature = createHmac('sha256', getJwtSecret()).update(signingInput).digest();
  const signatureEncoded = base64UrlEncode(signature);

  return `${signingInput}.${signatureEncoded}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [headerEncoded, payloadEncoded, signatureEncoded] = parts;
  const headerJson = JSON.parse(base64UrlDecode(headerEncoded)) as { alg?: string };
  if (headerJson.alg !== 'HS256') {
    throw new Error('Unsupported token algorithm');
  }

  const signingInput = `${headerEncoded}.${payloadEncoded}`;
  const expectedSig = base64UrlEncode(
    createHmac('sha256', getJwtSecret()).update(signingInput).digest()
  );

  const actualBuf = Buffer.from(signatureEncoded, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(base64UrlDecode(payloadEncoded)) as AuthTokenPayload;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new Error('Token expired');
  }

  return payload;
}

/**
 * Derive a deterministic, unforgeable HMAC portal token for an invoice payment link
 * without requiring any database schema column.
 */
export function signInvoicePortalToken(invoiceId: string, patientId: string): string {
  const payload = `hims-invoice-portal-v1:${invoiceId}:${patientId}`;
  return base64UrlEncode(createHmac('sha256', getJwtSecret()).update(payload).digest());
}

/**
 * Constant-time verification of an invoice X-Portal-Token header.
 */
export function verifyInvoicePortalToken(
  invoiceId: string,
  patientId: string,
  token: string
): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  const expected = signInvoicePortalToken(invoiceId, patientId);
  const actualBuf = Buffer.from(trimmed, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}
