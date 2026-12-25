export type ErrorCode =
  | 'encrypted' | 'bad-password' | 'invalid' | 'empty' | 'unsupported' | 'too-large' | 'cancelled' | 'failed';

/** An error whose message is written for the person using the app. */
export class AppError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const any = e as { name?: string; message?: string; code?: string } | undefined;
  if (any?.name === 'AbortError') return new AppError('cancelled', 'Cancelled.');
  const msg = any?.message ?? String(e);
  if (/encrypted/i.test(msg)) return new AppError('encrypted', 'This PDF is password protected. Unlock it first, then try again.');
  if (/out of memory|allocation failed|Invalid array length/i.test(msg))
    return new AppError('too-large', 'This file needs more memory than your browser allows. Try fewer pages at a time.');
  return new AppError('failed', `That did not work: ${msg}`);
}
