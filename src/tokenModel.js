/*
 * The list of tokens made in the studio, as the panel shows it: folders the user files tokens in
 * ("Monsters/Goblins"), a search by name, tag or folder, and the tokens used last. A token's folder
 * is also its folder in Atlas' asset manager (`atlasFiles.js` `artIn`). No Obsidian and no DOM here.
 */
const DEFAULT_FOLDERS = ['Monsters', 'NPCs', 'Player Characters'];
const RECENT = 10;

/** Characters a vault folder's name cannot carry; the folders are folders of Atlas' library too. */
const NOT_IN_A_NAME = /[\\:*?"<>|#^[\]]/g;

/** A folder's path as it is kept: its parts trimmed, joined by "/"; "" is no folder. */
function folderOf(value) {
  return String(typeof value === 'string' ? value : '').split('/').map((part) => part.replace(NOT_IN_A_NAME, '').trim().replace(/^\.+|\.+$/g, '')).filter((part) => part !== '').join('/');
}

/** A folder and every folder above it. */
function withParents(path) {
  const parts = folderOf(path).split('/').filter((part) => part !== '');
  return parts.map((_part, index) => parts.slice(0, index + 1).join('/'));
}

/** The kept folders from a stored value; the ones ATM starts with when nothing is stored. */
function readFolders(value) {
  const folders = new Set();
  for (const item of Array.isArray(value) ? value : DEFAULT_FOLDERS) for (const path of withParents(item)) folders.add(path);
  return [...folders].sort((a, b) => a.localeCompare(b));
}

function withFolder(folders, path) {
  return readFolders([...folders, path]);
}

function isWithin(folder, parent) {
  return parent === '' || folder === parent || folder.startsWith(`${parent}/`);
}

/** The folders directly inside `parent` ("" for the top), each with the number of tokens in it and below it. */
function childFolders(folders, recipes, parent) {
  const paths = new Set();
  for (const path of [...folders, ...recipes.flatMap((recipe) => withParents(recipe.folder))]) {
    if (path !== parent && isWithin(path, parent) && !path.slice(parent === '' ? 0 : parent.length + 1).includes('/')) paths.add(path);
  }
  return [...paths].sort((a, b) => a.localeCompare(b)).map((path) => ({
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    count: recipes.filter((recipe) => isWithin(recipe.folder, path)).length,
  }));
}

/** The tokens used last, newest first. */
function recent(recipes, count = RECENT) {
  const usedAt = (recipe) => recipe.usedAt || recipe.createdAt || 0;
  return [...recipes].sort((a, b) => usedAt(b) - usedAt(a) || a.name.localeCompare(b.name)).slice(0, count);
}

/**
 * The tokens a folder shows. Without a search these are the ones filed in the folder itself; a search
 * or a chosen tag also looks through the folders below it, by name, tag and folder name.
 */
function tokensIn(recipes, filter) {
  const text = String((filter && filter.text) || '').trim().toLowerCase();
  const tags = (filter && filter.tags) || [];
  const folder = folderOf(filter && filter.folder);
  const searching = text !== '' || tags.length > 0;
  return recipes
    .filter((recipe) => (searching ? isWithin(recipe.folder, folder) : recipe.folder === folder)
      && tags.every((tag) => recipe.tags.some((own) => own.toLowerCase() === String(tag).toLowerCase()))
      && (text === '' || recipe.name.toLowerCase().includes(text) || recipe.folder.toLowerCase().includes(text) || recipe.tags.some((tag) => tag.toLowerCase().includes(text))))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The tags the tokens carry, to filter by: each once whatever its capitals ("elf" and "Elf" are one
 * tag, spelled as most tokens spell it and with the capital where they are even), by how many tokens carry it, most used first.
 */
function filterTags(recipes) {
  const found = new Map();
  for (const recipe of recipes) {
    for (const key of new Set(recipe.tags.map((tag) => tag.toLowerCase()))) {
      const entry = found.get(key) || { count: 0, spellings: new Map() };
      entry.count += 1;
      for (const tag of recipe.tags) if (tag.toLowerCase() === key) entry.spellings.set(tag, (entry.spellings.get(tag) || 0) + 1);
      found.set(key, entry);
    }
  }
  return [...found.values()]
    .map((entry) => ({ name: [...entry.spellings.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0], count: entry.count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

module.exports = { filterTags, DEFAULT_FOLDERS, RECENT, folderOf, withParents, readFolders, withFolder, isWithin, childFolders, recent, tokensIn };
