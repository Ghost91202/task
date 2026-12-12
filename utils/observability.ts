// Privacy-Conscious Observability: Crash, Performance & Sanitized Analytics
// Never records journal text, task titles, private messages, credentials, or PII.

export type DiagnosticLevel = 'info' | 'warn' | 'error';

export interface DiagnosticRecord {
  id: string;
  timestamp: string;
  level: DiagnosticLevel;
  scope: string;
  message: string;
}

export interface PerfMetricSample {
  operation: string;
  durationMs: number;
  timestamp: string;
  ok: boolean;
}

export interface AnalyticsEvent {
  name:
    | 'onboarding_completed'
    | 'focus_started'
    | 'focus_completed'
    | 'task_created'
    | 'feature_opened'
    | 'operation_failed'
    | 'navigation_completed';
  feature?: string;
  timestamp: string;
}

const MAX_RECORDS = 60;
const diagnostics: DiagnosticRecord[] = [];
const perfSamples: PerfMetricSample[] = [];
const analyticsBuffer: AnalyticsEvent[] = [];
let analyticsConsentEnabled = true;

function sanitizeMessage( raw: unknown ): string {
  const text = raw instanceof Error ? raw.message : String( raw );
  return text
    .replace( /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]' )
    .replace( /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]' )
    .replace( /sb_(secret|publishable)_[A-Za-z0-9_]+/gi, '[supabase-key]' )
    .slice( 0, 240 );
}

export function setAnalyticsConsent( enabled: boolean ): void {
  analyticsConsentEnabled = enabled;
}

export function recordSanitizedError( scope: string, error: unknown, level: DiagnosticLevel = 'error' ): void {
  const sanitized = sanitizeMessage( error );
  const cleanScope = scope.slice( 0, 48 );
  diagnostics.unshift( {
    id: `${ Date.now() }-${ diagnostics.length }`,
    timestamp: new Date().toISOString(),
    level,
    scope: cleanScope,
    message: sanitized,
  } );
  if ( diagnostics.length > MAX_RECORDS ) diagnostics.length = MAX_RECORDS;

  // Optional external crash reporting transport boundary when explicitly configured
  const endpoint = process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT?.trim();
  if ( analyticsConsentEnabled && endpoint && /^https:\/\//i.test( endpoint ) && level === 'error' ) {
    void fetch( endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify( {
        app: '7ask',
        scope: cleanScope,
        level,
        message: sanitized,
        timestamp: new Date().toISOString(),
      } ),
    } ).catch( () => {} );
  }
}

export async function measureOperation<T>(
  operation: string,
  task: () => Promise<T>
): Promise<T> {
  const startedAt = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  let ok = true;
  try {
    return await task();
  } catch ( error ) {
    ok = false;
    recordSanitizedError( operation, error );
    throw error;
  } finally {
    const endedAt = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    perfSamples.unshift( {
      operation: operation.slice( 0, 48 ),
      durationMs: Math.max( 0, Math.round( endedAt - startedAt ) ),
      timestamp: new Date().toISOString(),
      ok,
    } );
    if ( perfSamples.length > MAX_RECORDS ) perfSamples.length = MAX_RECORDS;
  }
}

export function trackQualityEvent( name: AnalyticsEvent['name'], feature?: string ): void {
  if ( !analyticsConsentEnabled ) return;
  analyticsBuffer.unshift( {
    name,
    feature: feature?.slice( 0, 40 ),
    timestamp: new Date().toISOString(),
  } );
  if ( analyticsBuffer.length > MAX_RECORDS ) analyticsBuffer.length = MAX_RECORDS;
}

export function getObservabilitySummary() {
  const byOp = new Map<string, number[]>();
  for ( const sample of perfSamples ) {
    const list = byOp.get( sample.operation ) ?? [];
    list.push( sample.durationMs );
    byOp.set( sample.operation, list );
  }
  const operationStats = Array.from( byOp.entries() ).map( ( [ operation, values ] ) => {
    const sorted = [ ...values ].sort( ( a, b ) => a - b );
    const median = sorted[ Math.floor( sorted.length / 2 ) ] ?? 0;
    const p95 = sorted[ Math.min( sorted.length - 1, Math.floor( sorted.length * 0.95 ) ) ] ?? 0;
    return { operation, count: sorted.length, medianMs: median, p95Ms: p95 };
  } );

  return {
    diagnostics: [ ...diagnostics ],
    operationStats,
    recentEventsCount: analyticsBuffer.length,
  };
}
