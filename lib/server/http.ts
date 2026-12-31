/** Small server-side helpers: typed API errors + input validation (no schema lib needed). */

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'api_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (m: string) => new ApiError(400, m, 'bad_request');
export const forbidden = (m = 'Forbidden') => new ApiError(403, m, 'forbidden');
export const notFound = (m = 'Not found') => new ApiError(404, m, 'not_found');
export const conflict = (m: string) => new ApiError(409, m, 'conflict');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}
export function reqUuid(v: unknown, field: string): string {
  if (!isUuid(v)) throw badRequest(`${field} must be a uuid`);
  return v;
}
export function optUuid(v: unknown): string | null {
  return isUuid(v) ? v : null;
}

export function reqString(v: unknown, field: string, max = 2000): string {
  if (typeof v !== 'string' || v.trim().length === 0) throw badRequest(`${field} is required`);
  if (v.length > max) throw badRequest(`${field} is too long`);
  return v;
}
export function optString(v: unknown, max = 5000): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length === 0 ? null : t.slice(0, max);
}

export function reqNumber(v: unknown, field: string): number {
  const n = typeof v === 'string' ? Number(v) : (v as number);
  if (typeof n !== 'number' || !Number.isFinite(n)) throw badRequest(`${field} must be a number`);
  return n;
}
export function money(v: unknown, field: string, opts: { min?: number; max?: number } = {}): number {
  const n = reqNumber(v, field);
  const min = opts.min ?? 0;
  const max = opts.max ?? 1_000_000_000;
  if (n < min || n > max) throw badRequest(`${field} out of range`);
  return Math.round(n * 100) / 100;
}
export function reqInt(v: unknown, field: string, min = 0, max = 1_000_000): number {
  const n = reqNumber(v, field);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be an integer in range`);
  return n;
}
export function reqEnum<T extends string>(v: unknown, allowed: readonly T[], field: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw badRequest(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}
export function optBool(v: unknown, dflt = false): boolean {
  return typeof v === 'boolean' ? v : dflt;
}

/** Map a PostgREST/RPC error to an ApiError without leaking internals to the client. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = err as { code?: string; message?: string; status?: number } | null;
  const msg = e?.message ?? 'Unexpected server error';
  if (e?.code === '42501') return forbidden(msg);
  if (e?.code === '23505') return conflict(msg);
  if (e?.code === '22023' || e?.code === '23514') return badRequest(msg);
  if (e?.status === 403) return forbidden(msg);
  if (e?.status === 404) return notFound('Not found');
  if (e?.status && e.status >= 400 && e.status < 500) return badRequest(msg);
  return new ApiError(500, 'Unexpected server error', 'internal');
}
