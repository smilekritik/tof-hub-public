/** Public failure categories; backend messages and diagnostics never become UI copy. */
export type ApiFailure = 'maintenance' | 'preparing' | 'unavailable' | 'rate-limit' | 'unknown';

export class ApiRequestError extends Error {
  constructor(readonly failure: ApiFailure, readonly status?: number) {
    super('Data request failed');
    this.name = 'ApiRequestError';
  }
}

export function apiFailure(error: unknown): ApiFailure {
  return error instanceof ApiRequestError ? error.failure : 'unknown';
}

function failureFor(status: number, code: unknown, maintenance = false): ApiFailure {
  return maintenance || code === 'MAINTENANCE' ? 'maintenance' : code === 'RANKING_PREPARING' ? 'preparing'
    : status === 429 ? 'rate-limit' : status >= 500 && status < 600 ? 'unavailable' : 'unknown';
}

/** Read once, including proxy HTML failures; maintenance requires an explicit signal. */
export async function readApiResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let code: unknown;
    if (response.headers.get('content-type')?.includes('json')) {
      const body = await response.json().catch(() => null) as {code?: unknown; error?: {code?: unknown}} | null;
      code = body?.code ?? body?.error?.code;
    }
    throw new ApiRequestError(failureFor(response.status, code, response.headers.get('x-tof-maintenance') === '1'), response.status);
  }
  const data = await response.json() as T & {success?: boolean; code?: unknown; error?: {code?: unknown}};
  if (data?.success === false) throw new ApiRequestError(failureFor(response.status, data.code ?? data.error?.code), response.status);
  return data;
}
