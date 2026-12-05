const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Create an Error with an HTTP status code for the global error handler.
 */
export function httpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

/**
 * Validate a UUID string and throw a 400 error if malformed.
 */
export function assertValidUuid(value: string, label = 'ID'): void {
  if (!UUID_REGEX.test(value.trim())) {
    throw httpError(400, `Invalid ${label} format (expected UUID)`);
  }
}

/**
 * Validate that a YYYY-MM-DD string represents an actual calendar date.
 */
export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Strip PostgREST filter syntax metacharacters from free-text search terms.
 */
export function sanitizePostgrestSearch(raw: string): string {
  return raw.replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Unwrap a Supabase .single() result, mapping PGRST116 (0 rows) to 404.
 */
export function requireSingle<T>(
  data: T | null,
  error: { code?: string; message?: string } | null,
  notFoundMessage: string
): T {
  if (error) {
    if (error.code === 'PGRST116') {
      throw httpError(404, notFoundMessage);
    }
    throw error;
  }
  if (!data) {
    throw httpError(404, notFoundMessage);
  }
  return data;
}
