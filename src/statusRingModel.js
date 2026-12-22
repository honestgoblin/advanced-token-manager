/*
 * Status rings (experimental), the reckoning: which token on a map wears a ring of which color, what
 * is kept of that in the plugin's data, and the shape of the ring's picture. Nothing here needs
 * Obsidian or Atlas; `statusRings.js` draws the picture and talks to Atlas' plugin API.
 */

/** The colors offered: far apart from each other, and bright enough to stand out on a dark map and a light one. */
const COLORS = [
  { name: 'Red', color: '#e5484d' },
  { name: 'Orange', color: '#f76b15' },
  { name: 'Yellow', color: '#ffd60a' },
  { name: 'Green', color: '#30a46c' },
  { name: 'Cyan', color: '#00c2d7' },
  { name: 'Blue', color: '#3e63dd' },
  { name: 'Purple', color: '#8e4ec6' },
  { name: 'Pink', color: '#e93d82' },
  { name: 'White', color: '#ffffff' },
  { name: 'Black', color: '#111111' },
];

/** The rings remembered at most. A token deleted from its map is never told to ATM, so the oldest give way. */
const MAX_KEPT = 2000;

/**
 * The ring's picture, in parts of its own width. Atlas sizes a look's picture by the token's ring:
 * at `SPAN` the picture reaches past it, and the band lies around Atlas' ring from its outer edge
 * outward, some five pixels wide on a token of 70. `EDGE` is the dark line on both sides of the band,
 * which keeps a yellow ring readable on sand and a black one on stone.
 */
const SPAN = 1.16;
const BAND = (1 - 1 / SPAN) / 2;
const EDGE = BAND / 6;

/** A color as `#rrggbb` in small letters, or null for anything else. `#rgb` is spelled out. */
function readColor(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(text)) return text;
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`;
  return null;
}

/** The rings as kept in the plugin's data: a token's id on its map to its color, the one set last last. */
function readRings(value) {
  const rings = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return rings;
  const entries = Object.entries(value).flatMap(([id, color]) => (id && readColor(color) ? [[id, readColor(color)]] : []));
  for (const [id, color] of entries.slice(-MAX_KEPT)) rings[id] = color;
  return rings;
}

/** `rings` with the tokens of `ids` given `color`, or with their rings taken off where it is no color. A new object; `rings` stays as it is. */
function withRing(rings, ids, color) {
  const next = { ...rings };
  const set = readColor(color);
  for (const id of ids) {
    if (typeof id !== 'string' || id === '') continue;
    delete next[id];
    if (set) next[id] = set;
  }
  return readRings(next);
}

/** The color of the ring the token `id` wears, or null. Asked by Atlas for every token it draws. */
function ringOf(rings, id) {
  return typeof id === 'string' && Object.hasOwn(rings, id) ? rings[id] : null;
}

/** The color they all wear, or null where one wears another or none. */
function sharedRing(rings, ids) {
  const colors = new Set(ids.map((id) => ringOf(rings, id)));
  return colors.size === 1 ? [...colors][0] : null;
}

module.exports = { COLORS, MAX_KEPT, SPAN, BAND, EDGE, readColor, readRings, withRing, ringOf, sharedRing };
