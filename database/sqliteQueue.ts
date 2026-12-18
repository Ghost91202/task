export type DataErrorKind =
  | 'remote_auth'
  | 'remote_timeout'
  | 'remote_network'
  | 'remote_schema'
  | 'remote_validation'
  | 'remote_api'
  | 'sqlite_busy'
  | 'local_read'
  | 'local_write'
  | 'sync_conflict';

export interface ClassifiedDataError {
  kind: DataErrorKind;
  retryable: boolean;
  message: string;
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string') return msg;
  }
  return String(error ?? 'Unknown error');
}

function extractCode(error: unknown): string | number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate = error as { code?: unknown; errCode?: unknown; status?: unknown };
  if (typeof candidate.code === 'string' || typeof candidate.code === 'number') {
    return candidate.code;
  }
  if (typeof candidate.errCode === 'string' || typeof candidate.errCode === 'number') {
    return candidate.errCode;
  }
  if (typeof candidate.status === 'number') {
    return candidate.status;
  }
  return undefined;
}

/**
 * Detects transient SQLite lock contention (SQLITE_BUSY / SQLITE_LOCKED / Error code 5).
 */
export function isSqliteBusyError(error: unknown): boolean {
  const code = extractCode(error);
  if (code === 5 || code === 6 || code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED') {
    return true;
  }
  const msg = extractMessage(error).toLowerCase();
  return (
    msg.includes('database is locked') ||
    msg.includes('database table is locked') ||
    msg.includes('sqlite_busy') ||
    msg.includes('sqlite_locked') ||
    /\berror code 5\b/.test(msg) ||
    /\berror code 6\b/.test(msg)
  );
}

/**
 * Classifies remote vs. local persistence errors so local SQLite contention
 * is never misreported as a cloud request failure.
 */
export function classifyDataError(
  stage: 'remote' | 'local_read' | 'local_write',
  error: unknown
): ClassifiedDataError {
  const message = extractMessage(error);
  const lower = message.toLowerCase();
  const code = extractCode(error);

  if (isSqliteBusyError(error)) {
    return { kind: 'sqlite_busy', retryable: true, message };
  }

  if (stage === 'local_read') {
    return { kind: 'local_read', retryable: false, message };
  }

  if (stage === 'local_write') {
    if (lower.includes('unique constraint') || lower.includes('conflict')) {
      return { kind: 'sync_conflict', retryable: false, message };
    }
    return { kind: 'local_write', retryable: false, message };
  }

  if (
    code === 401 ||
    code === 403 ||
    code === 'PGRST301' ||
    lower.includes('jwt expired') ||
    lower.includes('not authenticated') ||
    lower.includes('invalid token')
  ) {
    return { kind: 'remote_auth', retryable: false, message };
  }

  if (
    code === 'ETIMEDOUT' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted')
  ) {
    return { kind: 'remote_timeout', retryable: true, message };
  }

  if (code === 'PGRST204' || code === 'PGRST205') {
    return { kind: 'remote_schema', retryable: false, message };
  }

  if (lower.includes('validation') || lower.includes('invalid queued') || lower.includes('schema mismatch')) {
    return { kind: 'remote_validation', retryable: false, message };
  }

  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('offline') ||
    lower.includes('econnreset')
  ) {
    return { kind: 'remote_network', retryable: true, message };
  }

  return { kind: 'remote_api', retryable: true, message };
}

/**
 * Retries idempotent SQLite operations on SQLITE_BUSY/SQLITE_LOCKED using
 * bounded exponential backoff with jitter.
 */
export async function runWithSqliteRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 4);
  const baseDelayMs = Math.max(1, options.baseDelayMs ?? 35);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 500);
  const jitterRatio = Math.min(1, Math.max(0, options.jitterRatio ?? 0.35));
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isSqliteBusyError(error)) {
        throw error;
      }
      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = expDelay * jitterRatio * random();
      const delayMs = Math.round(expDelay + jitter);
      options.onRetry?.(attempt, delayMs, error);
      await sleep(delayMs);
    }
  }
  throw lastError;
}

export interface SerializedWriteQueue {
  enqueue<T>(work: () => Promise<T>): Promise<T>;
  getPendingCount(): number;
}

/**
 * FIFO async mutex that guarantees only one SQLite write/transaction executes at a time
 * and never stalls if an earlier operation throws.
 */
export function createSerializedWriteQueue(): SerializedWriteQueue {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;

  return {
    enqueue<T>(work: () => Promise<T>): Promise<T> {
      pending++;
      const run = tail
        .catch(() => {})
        .then(async () => {
          try {
            return await work();
          } finally {
            pending = Math.max(0, pending - 1);
          }
        });
      tail = run.then(
        () => {},
        () => {}
      );
      return run;
    },
    getPendingCount(): number {
      return pending;
    },
  };
}
