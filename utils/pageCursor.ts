type Row = { created_at: string; id: string };

export function cursorFor(row: Row) {
  return row.created_at + '|' + row.id;
}

// Keep PostgreSQL microseconds and support date-only cursors from older clients.
// Only validated literals may enter PostgREST's compound filter syntax.
export function pageBoundary(cursor?: string | null) {
  if (!cursor) return { time: null, id: null };
  const [time, id, extra] = cursor.split('|');
  if (extra !== undefined || !/^[0-9T.:+Z-]+$/.test(time) || !Number.isFinite(Date.parse(time)) ||
      (id !== undefined && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))) {
    throw new Error('Invalid page cursor');
  }
  return { time, id: id ?? null };
}
