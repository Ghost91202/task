let publicSchemaMissing = false;
let schemaErrorLogged = false;

function isPostgrestMissingRelation( error: unknown ): boolean {
  if ( typeof error !== 'object' || error === null ) return false;
  const details = error as { code?: unknown; message?: unknown };
  return details.code === 'PGRST205' ||
    ( typeof details.message === 'string' &&
      /could not find the table .* in the schema cache/i.test( details.message ) );
}

export function isPublicSchemaMissing(): boolean {
  return publicSchemaMissing;
}

export function reportPublicSchemaError( error: unknown ): boolean {
  if ( !isPostgrestMissingRelation( error ) ) return false;
  publicSchemaMissing = true;
  if ( !schemaErrorLogged ) {
    schemaErrorLogged = true;
    console.error(
      '[Supabase] App tables are unavailable to the Data API. Confirm the configured project and apply every SQL migration in supabase/migrations/ in filename order, then retry. Local data will be retained.'
    );
  }
  return true;
}

export function markPublicSchemaAvailable(): void {
  publicSchemaMissing = false;
  schemaErrorLogged = false;
}
