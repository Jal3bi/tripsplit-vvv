export type RepoErrorCode =
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UNAUTHORIZED'
  | 'VALIDATION'
  | 'NETWORK'
  | 'UNKNOWN';

export class RepoError extends Error {
  readonly code: RepoErrorCode;
  readonly cause?: unknown;

  constructor(code: RepoErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'RepoError';
    this.code = code;
    this.cause = cause;
  }
}

export function toErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof RepoError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function logNonFatalError(context: string, err: unknown): void {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(`[tripsplit:${context}]`, err);
  }
}
