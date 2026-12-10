export type ApiErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'conflict'
  | 'rate_limited';

export class ApiError extends Error {
  constructor(
    message: string,
    public code: ApiErrorCode,
    public fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  return 'Algo salió mal. Probá de nuevo.';
}
