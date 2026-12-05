import { Request, Response, NextFunction } from 'express';

/**
 * Global error handler — catches thrown errors and Supabase errors.
 */
export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  console.error('❌ Error:', err?.message || err);

  // Malformed JSON request body from express.json()
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON request body' });
    return;
  }

  // Supabase / PostgREST / PostgreSQL error shape (even when details is null)
  if (err && typeof err === 'object' && err.code && err.message) {
    let status = 400;
    if (err.code === 'PGRST116') status = 404;
    else if (err.code === '23505') status = 409;

    res.status(status).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  const status = err?.status || err?.statusCode || 500;
  res.status(status).json({
    error: err?.message || 'Internal server error',
  });
}
