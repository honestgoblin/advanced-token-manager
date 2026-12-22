/*
 * A pack as a zip: frames, backdrops and tokens in one file, each picture a file of its own beside
 * `atmpack.json`, which names them and carries what ATM knows of each. A maker can open the zip, or
 * build the folder by hand and zip it. No Obsidian and no DOM here.
 *
 *   atmpack.json
 *   frames/1.png  backdrops/1.jpg
 *   tokens/1.source.png   the picture a token was made from, untouched
 *   tokens/1.token.webp   the token as ATM made it
 *
 * A token travels with its recipe, so that whoever adds it can open it in the studio and change it.
 * Its frame and backdrop are named by a key that holds inside the pack only; a frame ATM brings is
 * named by its own id and no picture of it travels.
 *
 * A pack comes from a stranger. Nothing in it is believed: a file's kind is read from its first
 * bytes, every text is cut to a length, a recipe is read as a stored one is, and only files that lie
 * where a pack keeps them are taken.
 */
const { zipSync, unzipSync, strToU8, strFromU8 } = require('fflate');
const { tagsOf: libraryTags, colorOf } = require('./libraryModel.js');
const { clampOpening } = require('./frameMeasure.js');
const { readRecipe } = require('./recipe.js');
const { folderOf } = require('./tokenModel.js');
const atlas = require('./atlasFiles.js');
const packs = require('./packModel.js');

const VERSION = 2;
const MANIFEST = 'atmpack.json';
const EXTENSION = 'atmpack.zip';
const MOST_TOKENS = 500;
/** The most one file of a token may weigh: a moving picture is heavier than a still. */
const MOST_TOKEN_BYTES = 64 * 1024 * 1024;
const MOST_PICTURE_BYTES = 16 * 1024 * 1024;
/** The most a pack may unfold to, whatever its zip claims. */
const MOST_TOTAL = 1024 * 1024 * 1024;
/** Above this a pack is slow to send and to open. */
const HEAVY = 100 * 1024 * 1024;
const PLACE = /^(frames|backdrops|tokens)\/[^/\\]+$/;
const BUILT_IN = /^builtin:[a-z0-9-]+$/;

const starts = (bytes, at, codes) => codes.every((code, index) => bytes[at + index] === code);
const textOf = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');

function isZip(bytes) {
  return bytes.length > 4 && starts(bytes, 0, [0x50, 0x4b, 0x03, 0x04]);
}

/** The extension of a token's file by its first bytes: a still picture, or a GIF, WebM or MP4; else null. */
function mediaKind(bytes) {
  const still = packs.pictureKind(bytes);
  if (still) return still;
  if (bytes.length < 16) return null;
  if (starts(bytes, 0, [0x47, 0x49, 0x46, 0x38])) return 'gif';
  if (starts(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) return 'webm';
  if (starts(bytes, 4, [0x66, 0x74, 0x79, 0x70])) return 'mp4';
  return null;
}

const extensionOf = (path) => String(path).slice(String(path).lastIndexOf('.') + 1).toLowerCase();
const u8 = (data) => (data instanceof Uint8Array ? data : new Uint8Array(data));

/**
 * The bytes of a pack's zip. `items` are `{ kind, entry, data }` as for the older pack; `tokens` are
 * `{ recipe, source, art }`, a kept recipe with the bytes of its source picture and of the finished
 * token. A token's frame or backdrop that is not among the items is left off its recipe.
 */
function buildZip(facts, items, tokens) {
  const files = {};
  const keys = new Map();
  const manifest = { atmPack: VERSION, ...packs.factsOf(facts), frames: [], backdrops: [], tokens: [] };
  for (const { kind, entry, data } of items) {
    const list = kind === 'frame' ? manifest.frames : manifest.backdrops;
    const key = `${kind}-${list.length + 1}`;
    const file = `${kind}s/${list.length + 1}.${extensionOf(entry.file)}`;
    keys.set(`${kind}:${entry.id}`, key);
    files[file] = u8(data);
    const item = { key, file, name: entry.name, tags: entry.tags };
    if (kind === 'frame') Object.assign(item, { tint: entry.tint === true, opening: entry.opening });
    list.push(item);
  }
  (tokens || []).forEach(({ recipe, source, art }, at) => {
    const sourceFile = `tokens/${at + 1}.source.${extensionOf(recipe.source)}`;
    const artFile = `tokens/${at + 1}.token.${extensionOf(recipe.imagePath)}`;
    files[sourceFile] = u8(source);
    files[artFile] = u8(art);
    const look = { removeBackground: recipe.removeBackground, art: recipe.art, cutout: recipe.cutout, frame: null, backdrop: null };
    if (recipe.frame) {
      const key = keys.get(`frame:${recipe.frame.id}`);
      if (key) look.frame = { key };
      else if (BUILT_IN.test(recipe.frame.id)) look.frame = { builtIn: recipe.frame.id };
      if (look.frame && recipe.frame.color) look.frame.color = recipe.frame.color;
    }
    if (recipe.backdrop && recipe.backdrop.kind === 'color') look.backdrop = { color: recipe.backdrop.color };
    else if (recipe.backdrop && keys.has(`backdrop:${recipe.backdrop.id}`)) look.backdrop = { key: keys.get(`backdrop:${recipe.backdrop.id}`) };
    manifest.tokens.push({ name: recipe.name, tags: recipe.tags, size: recipe.size, playerCharacter: recipe.playerCharacter === true, folder: recipe.folder, source: sourceFile, art: artFile, recipe: look });
  });
  files[MANIFEST] = strToU8(JSON.stringify(manifest, null, 2));
  // Pictures are packed already: stored as they are, a pack is made and opened fast
  return zipSync(files, { level: 0 });
}

function readPicture(value, kind, file) {
  if (!value || typeof value !== 'object' || typeof value.key !== 'string' || value.key === '') return null;
  const bytes = file(value.file, MOST_PICTURE_BYTES);
  const extension = bytes ? packs.pictureKind(bytes) : null;
  if (!extension) return null;
  const item = { kind, key: value.key.slice(0, 60), name: textOf(value.name, 80) || 'Untitled', tags: libraryTags(Array.isArray(value.tags) ? value.tags.slice(0, 20).map((tag) => textOf(tag, 30)) : []), bytes, extension };
  if (kind === 'frame') Object.assign(item, { tint: value.tint === true, opening: clampOpening(value.opening) });
  return item;
}

/** A token's look as the pack names it: its frame and backdrop by key, to be given ids where it is added. */
function readLook(value) {
  const from = value && typeof value === 'object' ? value : {};
  const look = { frame: null, backdrop: null };
  if (from.frame && typeof from.frame === 'object') {
    if (typeof from.frame.key === 'string' && from.frame.key !== '') look.frame = { key: from.frame.key };
    else if (typeof from.frame.builtIn === 'string' && BUILT_IN.test(from.frame.builtIn)) look.frame = { builtIn: from.frame.builtIn };
    const color = colorOf(from.frame.color);
    if (look.frame && color) look.frame.color = color;
  }
  if (from.backdrop && typeof from.backdrop === 'object') {
    const color = colorOf(from.backdrop.color);
    if (color) look.backdrop = { color };
    else if (typeof from.backdrop.key === 'string' && from.backdrop.key !== '') look.backdrop = { key: from.backdrop.key };
  }
  return look;
}

function readToken(value, file) {
  if (!value || typeof value !== 'object') return null;
  const source = file(value.source, MOST_TOKEN_BYTES);
  const art = file(value.art, MOST_TOKEN_BYTES);
  const sourceExtension = source ? mediaKind(source) : null;
  const artExtension = art ? mediaKind(art) : null;
  if (!sourceExtension || !artExtension) return null;
  // Read as a stored recipe is, which clamps every measure and drops what is no recipe's
  const from = value.recipe && typeof value.recipe === 'object' ? value.recipe : {};
  const read = readRecipe({ source: 'pack', name: textOf(value.name, 120) || 'Token', tags: Array.isArray(value.tags) ? value.tags.slice(0, 30).map((tag) => textOf(tag, 40)) : [], size: value.size, playerCharacter: value.playerCharacter, folder: textOf(value.folder, 200), removeBackground: from.removeBackground, art: from.art, cutout: from.cutout });
  return {
    name: read.name, tags: read.tags, size: read.size, playerCharacter: read.playerCharacter, folder: folderOf(read.folder),
    removeBackground: read.removeBackground, art: read.art, cutout: read.cutout, look: readLook(from),
    source: { bytes: source, extension: sourceExtension }, finished: { bytes: art, extension: artExtension },
  };
}

/**
 * Reads a pack's zip. Answers `{ pack, left }` or `{ error }` as `packModel.readPack` does; the pack's
 * `items` are frames and backdrops as there, each with its `key`, and `tokens` the tokens.
 */
function readZip(data) {
  let files;
  let total = 0;
  try {
    files = unzipSync(u8(data), { filter: (file) => {
      if (file.name.endsWith('/') || file.name.includes('__MACOSX/') || file.originalSize > MOST_TOKEN_BYTES) return false;
      total += file.originalSize;
      if (total > MOST_TOTAL) throw new Error('too large');
      return true;
    } });
  } catch (error) {
    return { error: error && error.message === 'too large' ? 'This pack is larger than ATM takes.' : 'This is not an ATM pack: the file could not be read.' };
  }
  // A folder zipped by hand lies one level down in its zip
  const at = Object.keys(files).filter((name) => name === MANIFEST || name.endsWith(`/${MANIFEST}`)).sort((a, b) => a.length - b.length)[0];
  if (at === undefined) return { error: 'This zip is not an ATM pack: it holds no atmpack.json.' };
  const root = at.slice(0, at.length - MANIFEST.length);
  let value;
  try {
    value = JSON.parse(strFromU8(files[at]));
  } catch {
    return { error: 'This is not an ATM pack: its atmpack.json could not be read.' };
  }
  if (!value || typeof value !== 'object' || typeof value.atmPack !== 'number') return { error: 'This is not an ATM pack.' };
  if (value.atmPack > VERSION) return { error: 'This pack was made with a newer ATM. Update ATM to open it.' };
  const listed = (key) => (Array.isArray(value[key]) ? value[key] : []);
  if (listed('frames').length + listed('backdrops').length > packs.MOST_ITEMS) return { error: `This pack holds more than ${packs.MOST_ITEMS} pictures, which ATM does not take.` };
  if (listed('tokens').length > MOST_TOKENS) return { error: `This pack holds more than ${MOST_TOKENS} tokens, which ATM does not take.` };
  const file = (name, most) => {
    if (typeof name !== 'string' || !PLACE.test(name)) return null;
    const bytes = files[root + name];
    return bytes && bytes.length <= most ? bytes : null;
  };
  const seen = new Set();
  const once = (item) => {
    if (!item || seen.has(`${item.kind}:${item.key}`)) return false;
    seen.add(`${item.kind}:${item.key}`);
    return true;
  };
  const items = [...listed('frames').map((item) => readPicture(item, 'frame', file)), ...listed('backdrops').map((item) => readPicture(item, 'backdrop', file))].filter(once);
  const tokens = listed('tokens').map((token) => readToken(token, file)).filter(Boolean);
  if (items.length + tokens.length === 0) return { error: 'This pack holds nothing ATM can read.' };
  return { pack: { ...packs.factsOf(value), items, tokens }, left: listed('frames').length + listed('backdrops').length + listed('tokens').length - items.length - tokens.length };
}

function fileName(name) {
  return `${packs.fileName(name).slice(0, -(packs.EXTENSION.length + 1))}.${EXTENSION}`;
}

/**
 * What a token of a pack becomes where it is added: a recipe without its source picture, in the
 * collection chosen, its frame and backdrop named by the ids `ids` gives their keys (a Map of
 * `frame:key` and `backdrop:key`). The pack's name is a tag, as on its frames and backdrops,
 * and so are the tags `extra` the user adds.
 */
function tokenFacts(pack, token, collection, ids, extra) {
  const { look } = token;
  let frame = null;
  if (look.frame) {
    const id = look.frame.builtIn || ids.get(`frame:${look.frame.key}`);
    if (id) frame = look.frame.color ? { id, color: look.frame.color } : { id };
  }
  let backdrop = null;
  if (look.backdrop && look.backdrop.color) backdrop = { kind: 'color', color: look.backdrop.color };
  else if (look.backdrop && ids.has(`backdrop:${look.backdrop.key}`)) backdrop = { kind: 'image', id: ids.get(`backdrop:${look.backdrop.key}`) };
  return {
    name: token.name, tags: atlas.tagsOf([...token.tags, ...atlas.tagsOf(extra), pack.name]), size: token.size, playerCharacter: token.playerCharacter, collection, folder: token.folder,
    removeBackground: token.removeBackground, art: token.art, cutout: token.cutout, frame, backdrop,
    pack: pack.name, credit: [pack.author, pack.licence].filter((part) => part !== '').join(' · '),
  };
}

/** Whether the tokens kept already hold this token of this pack. */
function hasToken(recipes, pack, token) {
  return recipes.some((recipe) => recipe.pack === pack.name && recipe.name === token.name);
}

module.exports = { VERSION, MANIFEST, EXTENSION, MOST_TOKENS, HEAVY, isZip, mediaKind, buildZip, readZip, fileName, tokenFacts, hasToken };
