/*
 * The files Atlas VTT keeps a library token in, as the released Atlas reads them: art in its shared
 * assets folder and one record file per token in the collection's `tokens` folder. Atlas watches the
 * vault and takes in a record another plugin wrote. This is Atlas' file format, not an API: when the
 * format changes, this file follows.
 *
 * No Obsidian and no DOM here, so that the unit tests can load this file as it is.
 */
const ASSETS_FOLDER = 'atlas-vtt/assets';
const COLLECTIONS_FOLDER = 'atlas-vtt/collections';
const RECORD_KEY = 'atlasRecord';
const RECORD_FORMAT = 1;
/** Characters Atlas refuses in a collection's name, which is its folder's. */
const INVALID_NAME = /[\\/:*?"<>|#^[\]]/;
/** What a studio token's record states itself; every other field of a record Atlas wrote is kept. */
const OWN_FIELDS = ['name', 'tags', 'imagePath', 'showRing', 'size', 'playerCharacter'];

function newTokenId(now, random) {
  return `token-${now}-${random.toString(36).slice(2, 8).padEnd(6, '0')}`;
}

/** A unique file name for token art, as Atlas names what it stores. */
function artName(name, extension, now, random) {
  const safe = String(name).replace(/[^a-zA-Z0-9]/g, '_') || 'token';
  return `${safe}_${now}_${random.toString(36).slice(2, 8).padEnd(6, '0')}.${extension}`;
}

function artPath(name, extension, now, random) {
  return `${ASSETS_FOLDER}/${artName(name, extension, now, random)}`;
}

/**
 * Where a token's art lies. Atlas shows a token in the folder of its collection's `tokens` folder
 * that holds its art, and at the collection's top when the art lies anywhere else: a token in no
 * folder keeps its art among Atlas' assets.
 */
function artIn(collection, folder, fileName) {
  return folder === '' ? `${ASSETS_FOLDER}/${fileName}` : `${collectionFolder(collection)}/tokens/${folder}/${fileName}`;
}

/** The folder Atlas shows a token in, read from its art's path; "" at the collection's top. */
function folderOfArt(imagePath) {
  const match = /^atlas-vtt\/collections\/[^/]+\/tokens\/(.+)\/[^/]+$/.exec(String(imagePath || ''));
  return match ? match[1] : '';
}

/** The collection a file in Atlas' library belongs to, by the folder it lies in; null outside the collections. */
function collectionOfPath(path) {
  const match = /^atlas-vtt\/collections\/([^/]+)\//.exec(String(path || ''));
  return match ? match[1] : null;
}

function fileNameOf(path) {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** The same path with another extension: a token's art keeps its place and name when its kind changes. */
function withExtension(path, extension) {
  const dot = path.lastIndexOf('.');
  return `${dot > path.lastIndexOf('/') ? path.slice(0, dot) : path}.${extension}`;
}

/** Whether `path` may hold a token's record: a JSON file in or below a collection's `tokens` folder. */
function isTokenRecordPath(path) {
  return /^atlas-vtt\/collections\/[^/]+\/tokens\/.+\.json$/.test(String(path || ''));
}

function collectionFolder(collection) {
  return `${COLLECTIONS_FOLDER}/${collection}`;
}

function recordPath(collection, id) {
  return `${collectionFolder(collection)}/tokens/${id}.json`;
}

/** A collection's name as its folder can carry it; null when nothing is left of it. */
function collectionName(value) {
  const name = String(value || '').replace(new RegExp(INVALID_NAME.source, 'g'), ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return name === '' ? null : name;
}

function tagsOf(value) {
  const tags = [];
  for (const tag of Array.isArray(value) ? value : []) {
    const text = typeof tag === 'string' ? tag.trim() : '';
    if (text !== '' && !tags.includes(text)) tags.push(text);
  }
  return tags;
}

/**
 * The record of a token the studio made: a whole picture without Atlas' ring. `size` is Atlas' size
 * multiplier and is left out at 1, its default; `playerCharacter` is only ever stored as true.
 */
function tokenRecord(token, now) {
  const record = {
    format: RECORD_FORMAT,
    id: token.id,
    type: 'token',
    name: String(token.name || '').trim() || 'Token',
    tags: tagsOf(token.tags),
    collection: token.collection,
    createdAt: typeof token.createdAt === 'number' ? token.createdAt : now,
    modifiedAt: now,
    imagePath: token.imagePath,
    showRing: false,
  };
  if (typeof token.size === 'number' && Number.isFinite(token.size) && token.size > 0 && token.size !== 1) record.size = token.size;
  if (token.playerCharacter === true) record.playerCharacter = true;
  return record;
}

function serialize(record) {
  return JSON.stringify({ [RECORD_KEY]: record }, null, 2);
}

/** The record a file holds; null when it holds none. */
function parse(text) {
  try {
    const parsed = JSON.parse(text);
    const record = parsed && typeof parsed === 'object' ? parsed[RECORD_KEY] : null;
    return record && typeof record === 'object' && !Array.isArray(record) ? record : null;
  } catch {
    return null;
  }
}

/**
 * A token's record after the studio changed the token: what the studio states replaces the old value,
 * what Atlas added since (a statblock link, say) stays. The thumbnail goes, so that Atlas draws a new one.
 * The collection is the one the studio states: the caller moves the record's file there.
 */
function editedRecord(existing, token, now) {
  const fresh = tokenRecord({ ...token, createdAt: existing.createdAt }, now);
  const kept = { ...existing };
  for (const field of [...OWN_FIELDS, 'thumbnailPath']) delete kept[field];
  return { ...kept, ...fresh };
}

/** Whether Atlas would take a record file's content in as a token: the conditions its reader sets. */
function isTokenRecord(record) {
  return Boolean(record)
    && typeof record.id === 'string' && record.id !== ''
    && record.type === 'token'
    && typeof record.name === 'string'
    && typeof record.collection === 'string' && record.collection !== ''
    && Array.isArray(record.tags) && record.tags.every((tag) => typeof tag === 'string')
    && typeof record.createdAt === 'number'
    && typeof record.modifiedAt === 'number'
    && typeof record.imagePath === 'string';
}

module.exports = { ASSETS_FOLDER, COLLECTIONS_FOLDER, RECORD_KEY, newTokenId, artName, artPath, artIn, folderOfArt, collectionOfPath, fileNameOf, withExtension, isTokenRecordPath, collectionFolder, recordPath, collectionName, tagsOf, tokenRecord, serialize, parse, editedRecord, isTokenRecord };
