// Keep the original row ID. Remove a guest duplicate only when the destination
// already owns the same logical event. All statements run in the import transaction.
const progressKeys = [
  ['local_habit_completions', ['habit_id', 'completed_date']],
  ['local_xp_events', ['source_key']],
  ['local_user_achievements', ['achievement_id']],
] as const;

export async function transferGuestProgress(
  tx: { runAsync: ( sql: string, userId: string ) => Promise<unknown> },
  userId: string,
) {
  if ( !userId || userId === 'guest_user' ) throw new Error( 'A destination account is required.' );
  for ( const [ table, keys ] of progressKeys ) {
    const sameEvent = keys.map( key => `destination.${ key } = ${ table }.${ key }` ).join( ' AND ' );
    await tx.runAsync(
      `DELETE FROM ${ table } WHERE user_id = 'guest_user' AND EXISTS (
        SELECT 1 FROM ${ table } AS destination WHERE destination.user_id = ? AND ${ sameEvent }
      )`, userId,
    );
    await tx.runAsync( `UPDATE ${ table } SET user_id = ? WHERE user_id = 'guest_user'`, userId );
  }
}
