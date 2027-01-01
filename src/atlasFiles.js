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
/**
 * A token's statblock: the path of a note in the vault, which Atlas reads when the token is placed
 * on a map. Atlas writes it too, when the user links a statblock there, so it is the studio's only
 * when the studio states one (`linkStated`).
 */
const LINK_FIELD = 'statblockPath';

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

/**
 * A token's tags as Atlas stores them: with their capitals, since Atlas tells "Party Member" from
 * "party member". Takes a list, or what the user typed with commas between. A tag that differs from
 * an earlier one only in its capitals is the same tag and is left out.
 */
function tagsOf(value) {
  const tags = [];
  for (const tag of Array.isArray(value) ? value : String(value || '').split(',')) {
    const text = typeof tag === 'string' ? tag.trim() : '';
    if (text !== '' && !tags.some((other) => sameTag(other, text))) tags.push(text);
  }
  return tags;
}

function sameTag(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}

/** The id Atlas gives a tag of this name; older tokens carry it in place of the name. */
function tagId(name) {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

function collectionFile(collection) {
  return `${collectionFolder(collection)}/collection.json`;
}

/**
 * The names of the tags a collection registers for its tokens, read from its `collection.json`:
 * the tags Atlas' asset manager lists beside the tokens. Tags written before Atlas grouped them
 * name no group and count too. ATM reads this file and never writes it.
 */
function tokenTags(text) {
  let registered = null;
  try {
    const parsed = JSON.parse(text);
    registered = parsed && typeof parsed === 'object' ? parsed.tags : null;
  } catch {
    return [];
  }
  if (!registered || typeof registered !== 'object' || Array.isArray(registered)) return [];
  const names = Object.values(registered)
    .filter((tag) => tag && typeof tag === 'object' && typeof tag.name === 'string' && (tag.group === 'tokens' || tag.group === undefined))
    .map((tag) => tag.name);
  return tagsOf(names).sort((a, b) => a.localeCompare(b));
}

/** Whether `tag`, as a token carries it, is the registered tag of this name: by the name in any capitals, or by Atlas' id for it. */
function isTag(tag, name) {
  return sameTag(tag, name) || tag === tagId(name);
}

/**
 * A token's tags spelled as its collection registers them, so that Atlas counts the token under
 * them: "party member" and "party-member" become "Party Member". A tag the collection does not
 * register stays as it is.
 */
function matchTags(tags, registered) {
  return tagsOf(tagsOf(tags).map((tag) => registered.find((name) => isTag(tag, name)) || tag));
}

/** The tags with one switched: taken out when the token carries it, added when it does not. */
function toggleTag(tags, name) {
  const list = tagsOf(tags);
  return list.some((tag) => isTag(tag, name)) ? list.filter((tag) => !isTag(tag, name)) : [...list, name];
}

/** Whether a token states its statblock link: a note's path, or "" for no statblock. A token that states none leaves the link as Atlas has it. */
function linkStated(token) {
  return typeof token.statblockPath === 'string';
}

/**
 * What Atlas 0.26 and later give the look of a token they make: drawn in 3D, the art standing out of
 * its ring. ATM states the same for a token it makes new, so that it starts as Atlas' own do. A
 * token made before says nothing of it and stays flat, as in Atlas, until it is switched in Atlas'
 * token editor; an older Atlas does not know the field and keeps it as it is.
 */
const NEW_TOKEN_LOOK = Object.freeze({ depth: true });

/**
 * The record of a token the studio made: a whole picture without Atlas' ring. `size` is Atlas' size
 * multiplier and is left out at 1, its default; `playerCharacter` is only ever stored as true, and
 * `statblockPath` only where the token links a statblock.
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
  if (linkStated(token) && token.statblockPath !== '') record[LINK_FIELD] = token.statblockPath;
  // A new token starts as Atlas starts its own; a token made before keeps what it has (`editedRecord`)
  if (isLook(token.look)) record.look = { ...NEW_TOKEN_LOOK, ...token.look };
  return record;
}

/** The folder of a collection's encounters that holds what ATM writes there to place a token. */
const PLACE_FOLDER = 'Advanced Token Manager';

/**
 * Where the one-token encounter of a library token lies. Atlas takes a JSON file below a
 * collection's `encounters` folder in as an encounter, and draws an embedded one in a note as a
 * card with "Place on map": the only way Atlas has to put a library token on the open map that
 * starts from a file.
 */
function placePath(collection, id) {
  return `${collectionFolder(collection)}/encounters/${PLACE_FOLDER}/place-${id}.json`;
}

/** What that encounter says of its token: Atlas looks the token up by its id, and takes the rest where the id finds nothing. */
function placeRef(token) {
  const ref = { id: token.id, name: String(token.name || '').trim() || 'Token', imagePath: token.imagePath };
  if (typeof token.size === 'number' && Number.isFinite(token.size) && token.size > 0 && token.size !== 1) ref.size = token.size;
  return ref;
}

/** The encounter file that holds one library token, as Atlas reads an encounter's JSON. */
function placeEncounter(token, now) {
  return JSON.stringify({ name: placeRef(token).name, tags: [], createdAt: now, modifiedAt: now, tokens: [placeRef(token)] }, null, 2);
}

/** Whether an encounter file ATM wrote earlier still says of the token what it would say now. */
function placesToken(text, token) {
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed.tokens) && parsed.tokens.length === 1 && JSON.stringify(parsed.tokens[0]) === JSON.stringify(placeRef(token)) && parsed.name === placeRef(token).name;
  } catch {
    return false;
  }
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
 * what Atlas added since stays. So does a statblock link, made here or in Atlas, unless the token states
 * its link (`linkStated`): then that one holds, and "" takes the link off. The thumbnail goes, so
 * that Atlas draws a new one. The collection is the one the studio states: the caller moves the
 * record's file there.
 */
function editedRecord(existing, token, now) {
  const fresh = tokenRecord({ ...token, createdAt: existing.createdAt }, now);
  const kept = { ...existing };
  for (const field of [...OWN_FIELDS, 'thumbnailPath']) delete kept[field];
  if (linkStated(token)) delete kept[LINK_FIELD];
  // A token that states a look (`studioLook`) keeps what else Atlas wrote into the old one, such as effects
  if (isLook(token.look)) {
    // So does 3D: what the token had stays, and one that said nothing of it stays flat
    fresh.look = { ...(isLook(kept.look) ? kept.look : {}), ...token.look };
    // A ring color the new look does not state is none: an older one does not stay
    if (!('colour' in token.look)) delete fresh.look.colour;
  }
  else if (isLook(kept.look)) kept.look = bakedLook(kept.look);
  return { ...kept, ...fresh };
}

/**
 * A token's look, as Atlas 0.25 and later keep one in its record (`look`): the ring it wears, the
 * ring's color, a background, the whole art with its place, and what of the art rises over the ring.
 * An older Atlas writes none and reads none.
 */
function isLook(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** What of a look describes the art Atlas drew: the studio's picture replaces all of it. */
const LOOK_OF_THE_ART = ['art', 'over', 'background'];

/**
 * The look of a token whose picture the studio made. The picture holds its own frame, backdrop and
 * cutout, so the look names no ring (`ring: null`: Atlas reads a ring the look names before it reads
 * `showRing`) and nothing of the art Atlas drew before: a look's whole art is drawn in place of the
 * token's picture. What else the look holds stays, also what a newer Atlas added.
 */
function bakedLook(look) {
  const kept = { ...look };
  for (const field of LOOK_OF_THE_ART) delete kept[field];
  return { ...kept, ring: null };
}

/**
 * The look of a still token Atlas draws from its parts (0.25 and later): the frame as one of Atlas'
 * rings, the art as a whole picture, the backdrop as a background, and for a cutout a mask that
 * says what of the art rises over the ring. Atlas then keeps the ring at its full size and lets the
 * art reach past the token's square, where a baked picture has to hold everything inside the square.
 *   ring       the id of the Atlas ring the frame was registered as; null for a token without a frame
 *   color      the ring's color, or none
 *   box        the part of the token the pictures show, in frame widths (token widths without a
 *              frame): `width` and `height`, and its middle `x`, `y` from the token's
 *   art        vault path of the art as placed
 *   mask       vault path of the cutout's area; null without a cutout, and without a ring, where
 *              the art's picture is cut already and nothing rises over anything
 *   backdrop   null, `{ color }` or `{ picture }`, a vault path
 * Atlas measures the art by its longer side in token diameters, and a ring of span 1 is one token
 * diameter wide: the frame's width.
 */
function studioLook(parts) {
  // Four places, and a plain 0 where rounding leaves -0
  const places = (value) => Math.round(value * 10000) / 10000 + 0;
  const look = {
    ring: parts.ring,
    art: { picture: parts.art, scale: places(Math.max(parts.box.width, parts.box.height)), x: places(parts.box.x), y: places(parts.box.y) },
    over: parts.ring && parts.mask ? { mask: parts.mask } : null,
    // Stated, so that a background the ring brings does not show behind art that had none
    background: parts.backdrop && parts.backdrop.color ? { colour: parts.backdrop.color } : parts.backdrop && parts.backdrop.picture ? { picture: parts.backdrop.picture } : null,
  };
  if (parts.color) look.colour = parts.color;
  return look;
}

/** What of a look the studio states, each with the word the studio uses for it. */
const LOOK_PARTS = [['ring', 'ring'], ['colour', 'ring color'], ['background', 'backdrop'], ['art', 'art'], ['over', 'cutout']];

/**
 * What of a token's look differs in Atlas' record from the look ATM wrote last, in the studio's
 * words: the user changed it in Atlas since, and the next save here would put ATM's back. Nothing
 * for a token ATM wrote no look for. A record that has lost its look differs in all of it.
 */
function lookChanges(written, record) {
  if (!isLook(written)) return [];
  const now = record && isLook(record.look) ? record.look : {};
  return LOOK_PARTS.filter(([field]) => inOrder(written[field]) !== inOrder(now[field])).map(([, word]) => word);
}

/** A value as text with its keys in order, so that two looks are told apart by what they say and not by how Atlas wrote them down. */
function inOrder(value) {
  // "None" and nothing said count as the same: Atlas may leave out what ATM wrote as none
  return JSON.stringify(value === undefined ? null : value, (_key, part) => (part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b))) : part));
}

/** The opening of a frame as Atlas states a ring's: a circle in the picture's middle, in shares of its half width. */
function ringOpening(opening) {
  return { x: 0, y: 0, radius: opening };
}

/** What names a frame to Atlas, so that registering it again changes the ring it has and adds no second one. */
function ringSource(frameId) {
  return `advanced-token-manager:${frameId}`;
}

/**
 * The picture a token Atlas made was made from. Atlas 0.25 and later keep the whole art in the
 * token's look and crop it into `imagePath`; an older Atlas keeps the cropped picture alone.
 */
function wholeArtOf(record) {
  const art = record && isLook(record.look) ? record.look.art : null;
  return art && typeof art === 'object' && typeof art.picture === 'string' && art.picture !== '' ? art.picture : record.imagePath;
}

/**
 * Whether Atlas draws a ring of its own around a token. A look that names a ring, or none, decides;
 * else the switch older versions wrote, `showRing`; and a token that chooses neither wears Atlas'
 * default ring, which the user can set to none. `defaultRing` is that default as Atlas' API names it
 * (`rings.defaultId()`): null for none, and undefined where Atlas does not say, which counts as a ring.
 */
function wearsRing(record, defaultRing) {
  const ring = isLook(record.look) ? record.look.ring : undefined;
  if (ring !== undefined) return ring !== null;
  if (record.showRing === false) return false;
  return defaultRing !== null;
}

/**
 * Whether a file inside Atlas' folder bears a name Atlas gives the pictures it writes for a look
 * (`look-<name>_<time>_<random>`). Atlas takes such a file for its own and may put it in the trash,
 * so ATM never writes a file of that name there.
 */
function isAtlasLookPicture(path) {
  const text = String(path || '');
  return text.startsWith('atlas-vtt/') && /^look-\w*_\d{10,}_[a-z0-9]{1,8}(-\d+)?\.[a-z0-9]+$/i.test(fileNameOf(text));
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

module.exports = { ASSETS_FOLDER, COLLECTIONS_FOLDER, RECORD_KEY, newTokenId, artName, artPath, artIn, folderOfArt, collectionOfPath, fileNameOf, withExtension, isTokenRecordPath, collectionFolder, recordPath, collectionName, collectionFile, tagsOf, tokenTags, isTag, matchTags, toggleTag, tokenRecord, placePath, placeEncounter, placesToken, serialize, parse, editedRecord, isTokenRecord, bakedLook, studioLook, lookChanges, ringOpening, ringSource, wholeArtOf, wearsRing, isAtlasLookPicture };
