/*
 * A pack: frames and backdrops in one file that a user hands to another, who adds them to their own
 * library. The file is text (JSON) with the pictures inside as base64, so that it needs nothing to
 * make or read and passes through a chat as one attachment. No Obsidian and no DOM here.
 *
 * A pack comes from a stranger. Nothing in it is believed: a picture's kind is read from its first
 * bytes, never from what the pack says, and every text is cut to a length.
 */
const { tagsOf } = require('./libraryModel.js');
const { clampOpening } = require('./frameMeasure.js');

const VERSION = 1;
const EXTENSION = 'atmpack';
const KINDS = ['frame', 'backdrop'];
const MOST_ITEMS = 500;
const MOST_BYTES = 16 * 1024 * 1024;
/** Many chats refuse a larger attachment. */
const EASY_TO_SEND = 10 * 1024 * 1024;
/** A multiple of three, so that the pieces' base64 joins without padding in between. */
const PIECE = 3 * 8192;

function textOf(value, most) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '';
}

function toBase64(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let text = '';
  for (let at = 0; at < bytes.length; at += PIECE) text += btoa(String.fromCharCode.apply(null, bytes.subarray(at, at + PIECE)));
  return text;
}

/** The bytes of a base64 text; null when it is none. */
function fromBase64(text) {
  if (typeof text !== 'string' || text === '' || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  try {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let at = 0; at < raw.length; at += 1) bytes[at] = raw.charCodeAt(at);
    return bytes;
  } catch {
    return null;
  }
}

const starts = (bytes, at, codes) => codes.every((code, index) => bytes[at + index] === code);

/** The file extension of a picture by its first bytes: PNG, JPEG or WebP, else null. */
function pictureKind(bytes) {
  if (bytes.length < 16) return null;
  if (starts(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts(bytes, 0, [0xff, 0xd8, 0xff])) return 'jpg';
  if (starts(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && starts(bytes, 8, [0x57, 0x45, 0x42, 0x50])) return 'webp';
  return null;
}

function factsOf(value) {
  return { name: textOf(value && value.name, 80) || 'Untitled pack', author: textOf(value && value.author, 120), licence: textOf(value && value.licence, 200), notes: textOf(value && value.notes, 1000) };
}

/**
 * The text of a pack file. `items` are `{ kind, entry, data }`: a library's entry and its picture's
 * bytes. A star is the user's own and stays behind.
 */
function buildPack(facts, items) {
  return JSON.stringify({
    atmPack: VERSION,
    ...factsOf(facts),
    items: items.map(({ kind, entry, data }) => {
      const item = { kind, name: entry.name, tags: entry.tags };
      if (kind === 'frame') Object.assign(item, { tint: entry.tint === true, opening: entry.opening });
      return { ...item, data: toBase64(data) };
    }),
  });
}

function readItem(value) {
  if (!value || typeof value !== 'object' || !KINDS.includes(value.kind)) return null;
  const bytes = fromBase64(value.data);
  const extension = bytes && bytes.length <= MOST_BYTES ? pictureKind(bytes) : null;
  if (!extension) return null;
  const item = { kind: value.kind, name: textOf(value.name, 80) || 'Untitled', tags: tagsOf(Array.isArray(value.tags) ? value.tags.slice(0, 20).map((tag) => textOf(tag, 30)) : []), bytes, extension };
  if (item.kind === 'frame') Object.assign(item, { tint: value.tint === true, opening: clampOpening(value.opening) });
  return item;
}

/**
 * Reads a pack file's text. Answers `{ pack, left }`, the pack and how many of its items were left
 * out as no picture, or `{ error }` in words for the user.
 */
function readPack(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: 'This is not an ATM pack: the file could not be read.' };
  }
  if (!value || typeof value !== 'object' || typeof value.atmPack !== 'number' || !Array.isArray(value.items)) return { error: 'This is not an ATM pack.' };
  if (value.atmPack > VERSION) return { error: 'This pack was made with a newer ATM. Update ATM to open it.' };
  if (value.items.length > MOST_ITEMS) return { error: `This pack holds more than ${MOST_ITEMS} pictures, which ATM does not take.` };
  const items = value.items.map(readItem).filter(Boolean);
  if (items.length === 0) return { error: 'This pack holds no picture ATM can read.' };
  return { pack: { ...factsOf(value), items }, left: value.items.length - items.length };
}

function fileName(name) {
  const safe = textOf(name, 60).replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/^\.+|\.+$/g, '').trim();
  return `${safe || 'pack'}.${EXTENSION}`;
}

/** What an item of a pack becomes in a library: its facts, the tags `extra` the user adds, the pack's name as a tag and where it came from. */
function entryFacts(pack, item, extra) {
  const facts = { name: item.name, tags: tagsOf([...item.tags, ...tagsOf(extra), pack.name]), pack: pack.name, credit: [pack.author, pack.licence].filter((part) => part !== '').join(' · ') };
  if (item.kind === 'frame') Object.assign(facts, { tint: item.tint, opening: item.opening });
  return facts;
}

/** Whether a library already holds this item of this pack. */
function has(entries, pack, item) {
  return entries.some((entry) => entry.pack === pack.name && entry.name === item.name);
}

function sizeText(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

module.exports = { VERSION, EXTENSION, MOST_ITEMS, EASY_TO_SEND, factsOf, toBase64, fromBase64, pictureKind, buildPack, readPack, fileName, entryFacts, has, sizeText };
