import { getDb } from './localDb';
import { getCurrentLocalDate } from '../utils/dateUtils';

// total_changes covers the shared handle. data_version covers commits through
// another connection (including Expo's native exclusive transactions).
export async function localRevision( owner: string ): Promise<string> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ changes: number; version: number }>(
    'SELECT total_changes() AS changes, data_version AS version FROM pragma_data_version'
  );
  if ( !row ) throw new Error( 'Cannot read local revision.' );
  return [ owner, row.changes, row.version, getCurrentLocalDate(), new Date().getTimezoneOffset() ].join( ':' );
}
