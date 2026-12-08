// How Atlas reads one of its record files, as far as these tests need it: the record inside the
// file, and the collection the file lies in, which is the collection Atlas files the record under.
// Atlas' own reader is not at hand here; this follows its file format.

export interface ReadRecord { record: Record<string, unknown>; writtenFor: string }

export function parseRecordFile(text: string, path: string): ReadRecord | null {
  const value = JSON.parse(text) as { atlasRecord?: Record<string, unknown> };
  const place = /^atlas-vtt\/collections\/([^/]+)\//.exec(path);
  const record = value.atlasRecord;
  if (!record || !place || typeof record.id !== 'string' || typeof record.type !== 'string') return null;
  return { record: { ...record, collection: place[1] }, writtenFor: typeof record.collection === 'string' ? record.collection : place[1]! };
}
