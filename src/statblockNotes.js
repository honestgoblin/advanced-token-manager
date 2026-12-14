/*
 * Which notes Atlas VTT takes for a statblock, as the released Atlas reads them. A token's record
 * links a statblock by the note's path in the vault (`statblockPath`), and a statblock is always a
 * Markdown note: one whose properties say `statblock: true` (Atlas' own statblocks, which also name
 * an `atlas-template`, and those Fantasy Statblocks reads from properties), one whose properties say
 * `statblock: inline`, or one that holds a ```statblock code block. This is a file format, not an
 * API: when it changes, this file follows.
 *
 * No Obsidian and no DOM here, so that the unit tests can load this file as it is.
 */

/** A ```statblock code block, as Atlas and Fantasy Statblocks find one. */
const FENCE = /^[ \t]*(?:```+|~~~+)\s*statblock\s*$[\s\S]*?^[ \t]*(?:```+|~~~+)\s*$/m;

/** Whether a note's properties alone make it a statblock. `statblock: <layout name>` only picks a layout and does not. */
function marksStatblock(frontmatter) {
  const marker = frontmatter && typeof frontmatter === 'object' ? frontmatter.statblock : undefined;
  return marker === true || marker === 'true' || marker === 'inline';
}

/** Whether a note's text holds a statblock code block. */
function hasStatblockFence(text) {
  return FENCE.test(String(text || ''));
}

/** Whether `path` can be a statblock at all: a Markdown note. */
function isNotePath(path) {
  return typeof path === 'string' && /[^/]\.md$/i.test(path);
}

/** A note's file name without its folder and extension. */
function noteName(path) {
  return String(path || '').slice(String(path || '').lastIndexOf('/') + 1).replace(/\.md$/i, '');
}

/** The folder a note lies in; "" at the vault's top. */
function noteFolder(path) {
  const slash = String(path || '').lastIndexOf('/');
  return slash > 0 ? path.slice(0, slash) : '';
}

/** What a statblock goes by: the name its properties give it, else its note's. */
function statblockName(path, frontmatter) {
  const name = frontmatter && typeof frontmatter === 'object' ? frontmatter.name : undefined;
  if (typeof name === 'number') return String(name);
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : noteName(path);
}

/** A statblock as the studio offers it: its note's path, its name, and the folder that tells two of a name apart. */
function statblockEntry(path, frontmatter) {
  return { path, name: statblockName(path, frontmatter), folder: noteFolder(path) };
}

function byName(entries) {
  return [...entries].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

/** The link a record or a recipe states: a note's path, or "" for none. */
function linkOf(value) {
  return isNotePath(value) ? value : '';
}

module.exports = { marksStatblock, hasStatblockFence, isNotePath, noteName, noteFolder, statblockName, statblockEntry, byName, linkOf };
