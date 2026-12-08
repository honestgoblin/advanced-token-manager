/*
 * The user's frames and backdrops as lists: each a picture file with a name, tags the user made up
 * and a star for favourites. No Obsidian and no DOM here.
 */
const { clampOpening, HEX } = require('./frameMeasure.js');

function tagsOf(value) {
  const tags = [];
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  for (const tag of list) {
    const text = typeof tag === 'string' ? tag.trim().toLowerCase() : '';
    if (text !== '' && !tags.includes(text)) tags.push(text);
  }
  return tags;
}

/** One entry of a library from a stored value; null when it names no picture. A frame also has an opening and may take colour; one from a pack names the pack and its maker. */
function readEntry(value, kind) {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || value.id === '' || typeof value.file !== 'string' || value.file === '') return null;
  const entry = {
    id: value.id,
    name: typeof value.name === 'string' && value.name.trim() !== '' ? value.name.trim() : 'Untitled',
    file: value.file,
    tags: tagsOf(value.tags),
    star: value.star === true,
  };
  if (value.builtIn === true) entry.builtIn = true;
  if (typeof value.pack === 'string' && value.pack !== '') Object.assign(entry, { pack: value.pack, credit: typeof value.credit === 'string' ? value.credit : '' });
  if (kind === 'frame') {
    entry.opening = clampOpening(value.opening);
    entry.tint = value.tint === true;
  }
  return entry;
}

function readLibrary(value, kind) {
  const entries = [];
  for (const item of Array.isArray(value) ? value : []) {
    const entry = readEntry(item, kind);
    if (entry && !entries.some((other) => other.id === entry.id)) entries.push(entry);
  }
  return entries;
}

/** Every tag in use, by how many entries carry it, most used first. */
function allTags(entries) {
  const counts = new Map();
  for (const entry of entries) for (const tag of entry.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}

/**
 * The entries a search shows: those whose name or a tag holds the text, that carry every chosen tag,
 * and only starred ones where asked. Favourites first, then by name.
 */
function visible(entries, filter) {
  const text = String((filter && filter.text) || '').trim().toLowerCase();
  const tags = (filter && filter.tags) || [];
  const starred = Boolean(filter && filter.starred);
  return entries
    .filter((entry) => (!starred || entry.star)
      && tags.every((tag) => entry.tags.includes(tag))
      && (text === '' || entry.name.toLowerCase().includes(text) || entry.tags.some((tag) => tag.includes(text))))
    .sort((a, b) => Number(b.star) - Number(a.star) || a.name.localeCompare(b.name));
}

function change(entries, id, changes) {
  return entries.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry));
}

function without(entries, id) {
  return entries.filter((entry) => entry.id !== id);
}

function colorOf(value) {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null;
}

module.exports = { tagsOf, readEntry, readLibrary, allTags, visible, change, without, colorOf };
