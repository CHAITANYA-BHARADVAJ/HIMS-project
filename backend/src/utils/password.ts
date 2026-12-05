import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

const KEY_LENGTH = 64;

/**
 * Hash a plaintext password using per-password random salt + Node built-in scrypt.
 * Output format: scrypt:<hex-salt>:<hex-derived-key>
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, KEY_LENGTH);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;

  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;

  try {
    const keyBuf = Buffer.from(hexKey, 'hex');
    const derived = scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derived.length) return false;
    return timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}
