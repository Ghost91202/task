// Opening OPFS can fail briefly while a previous tab or reload worker is releasing its handle.
const RETRY_DELAYS_MS = [ 150, 300, 600 ];
const DATABASE_LOCK_NAME = '7ask:focus_minimalist.db';
export const STUDY_STORAGE_TAB_CONFLICT_MESSAGE =
  'Study storage is already open in another 7ask tab. Close the other tab and reload this page.';

type WebDatabaseLockManager = Pick<LockManager, 'request'>;
type StorageConflictListener = () => void;

const storageConflictListeners = new Set<StorageConflictListener>();
let storageConflictPending = false;

export class StudyStorageTabConflictError extends Error {
  constructor() {
    super( STUDY_STORAGE_TAB_CONFLICT_MESSAGE );
    this.name = 'StudyStorageTabConflictError';
  }
}

export function isStudyStorageTabConflictError( error: unknown ): error is StudyStorageTabConflictError {
  return error instanceof StudyStorageTabConflictError ||
    ( error instanceof Error && error.name === 'StudyStorageTabConflictError' );
}

export function subscribeToStudyStorageTabConflict( listener: StorageConflictListener ): () => void {
  storageConflictListeners.add( listener );
  if ( storageConflictPending ) {
    storageConflictPending = false;
    listener();
  }
  return () => storageConflictListeners.delete( listener );
}

function notifyStorageTabConflict(): void {
  if ( storageConflictListeners.size === 0 ) storageConflictPending = true;
  for ( const listener of storageConflictListeners ) listener();
}

function getWebDatabaseLockManager(): WebDatabaseLockManager | null {
  if ( typeof navigator === 'undefined' ) return null;
  return navigator.locks ?? null;
}

function releaseOnPageHide<T>(
  database: T,
  close: ( database: T ) => Promise<void>,
  releaseLock: () => void
): void {
  if ( typeof window === 'undefined' ) {
    releaseLock();
    return;
  }

  window.addEventListener( 'pagehide', () => {
    void close( database )
      .catch( ( cause: unknown ) => {
        console.error( '[StudyStorage] Could not close the web database:', cause );
      } )
      .finally( releaseLock );
  }, { once: true } );
}

export async function openPersistentWebDatabase<T>(
  open: () => Promise<T>,
  initialize: ( database: T ) => Promise<void>,
  close: ( database: T ) => Promise<void>,
  locks: WebDatabaseLockManager | null = getWebDatabaseLockManager()
): Promise<T> {
  const openWithRetry = async (): Promise<T> => {
    let lastCause: unknown;
    try {
      return await open();
    } catch ( cause ) {
      lastCause = cause;
    }

    for ( const delayMs of RETRY_DELAYS_MS ) {
      await new Promise( resolve => setTimeout( resolve, delayMs ) );
      try {
        return await open();
      } catch ( cause ) {
        lastCause = cause;
      }
    }

    throw new Error( 'Study storage is unavailable. Close other 7ask tabs and try again.', { cause: lastCause } );
  };

  const openAndInitialize = async (): Promise<T> => {
    const database = await openWithRetry();
    try {
      await initialize( database );
      return database;
    } catch ( cause ) {
      try {
        await close( database );
      } catch ( closeCause ) {
        console.error( '[StudyStorage] Could not close the web database after initialization failed:', closeCause );
      }
      throw cause;
    }
  };

  if ( !locks ) {
    const database = await openAndInitialize();
    releaseOnPageHide( database, close, () => {} );
    return database;
  }

  let resolveDatabase!: ( database: T ) => void;
  let rejectDatabase!: ( cause: unknown ) => void;
  const databasePromise = new Promise<T>( ( resolve, reject ) => {
    resolveDatabase = resolve;
    rejectDatabase = reject;
  } );
  let releaseLock!: () => void;
  const lockLifetime = new Promise<void>( resolve => {
    releaseLock = resolve;
  } );

  const useDefaultLocks = locks === getWebDatabaseLockManager();
  let lockAttempts = 0;

  const tryAcquireLock = (): void => {
    void locks.request( DATABASE_LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async lock => {
      if ( !lock ) {
        if ( useDefaultLocks && lockAttempts < RETRY_DELAYS_MS.length ) {
          const delayMs = RETRY_DELAYS_MS[ lockAttempts++ ];
          await new Promise( resolve => setTimeout( resolve, delayMs ) );
          tryAcquireLock();
          return;
        }
        notifyStorageTabConflict();
        rejectDatabase( new StudyStorageTabConflictError() );
        return;
      }

      try {
        const database = await openAndInitialize();
        releaseOnPageHide( database, close, releaseLock );
        resolveDatabase( database );
        await lockLifetime;
      } catch ( cause ) {
        rejectDatabase( cause );
      }
    } ).catch( rejectDatabase );
  };

  tryAcquireLock();

  return databasePromise;
}
