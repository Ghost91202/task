// Opening OPFS can fail briefly while a previous tab is releasing its handle.
export async function openPersistentWebDatabase<T>( open: () => Promise<T> ): Promise<T> {
  try {
    return await open();
  } catch {
    await new Promise( resolve => setTimeout( resolve, 120 ) );
    try {
      return await open();
    } catch ( cause ) {
      throw new Error( 'Study storage is unavailable. Close other 7ask tabs and try again.', { cause } );
    }
  }
}
