/*
 * A folder of pictures on its way into the frame and backdrop libraries: what each file is called
 * there, which library it looks meant for and which tags its folders suggest. No Obsidian and no
 * DOM here.
 */
const { tagsOf } = require('./libraryModel.js');
const atlas = require('./atlasFiles.js');
const { folderOf } = require('./tokenModel.js');

const PICTURE = /\.(png|jpe?g|webp)$/i;
const MOVING = /\.(gif|webm|mp4)$/i;
const FRAME_FOLDER = /^(frames?|rings?|borders?)$/i;
const BACKDROP_FOLDER = /^(backdrops?|backgrounds?)$/i;
/** As many as a pack takes, so that what is added in one go can leave in one pack. */
const MOST = 500;

function isPicture(path) {
  return PICTURE.test(String(path));
}

/** A name for the library from a file's name: no extension, words apart, a capital in front. */
function nameOf(fileName) {
  const base = String(fileName).split('/').pop().replace(/\.[^.]+$/, '');
  const words = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return words === '' ? 'Untitled' : words[0].toUpperCase() + words.slice(1);
}

/** The folders a file lies in below the folder that was chosen, outermost first. */
function foldersOf(path) {
  return String(path).split('/').slice(1, -1);
}

/** 'frame' or 'backdrop' where a folder on the file's way says so, the nearest one first; else null. */
function kindOf(path) {
  for (const folder of String(path).split('/').slice(0, -1).reverse()) {
    if (FRAME_FOLDER.test(folder)) return 'frame';
    if (BACKDROP_FOLDER.test(folder)) return 'backdrop';
  }
  return null;
}

/** The tags a file's folders suggest: their names, without the ones that only say frame or backdrop. */
function folderTags(path) {
  return tagsOf(foldersOf(path).filter((folder) => !FRAME_FOLDER.test(folder) && !BACKDROP_FOLDER.test(folder)).map((folder) => folder.replace(/[_-]+/g, ' ')));
}

/**
 * The rows of the review from the files of a folder, `{ path, name }` each with `path` from the
 * chosen folder down. Answers `{ rows, more }`: the pictures by path, each with the name, kind and
 * tags it starts with, and how many were left out as too many for one go.
 */
function rowsOf(files, kind) {
  const pictures = files.filter((file) => isPicture(file.path)).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const rows = pictures.slice(0, MOST).map((file) => ({ path: file.path, name: nameOf(file.path), kind: kindOf(file.path) || kind, folderTags: folderTags(file.path), tags: '', on: true }));
  return { rows, more: pictures.length - rows.length };
}

/** The tags a row is added with: its own, those for all, and its folders' where asked. */
function tagsFor(row, forAll, useFolders) {
  return tagsOf([...tagsOf(row.tags), ...tagsOf(forAll), ...(useFolders ? row.folderTags : [])]);
}

/**
 * The rows of the review of a folder of pictures that become tokens. Answers `{ rows, more, moving }`:
 * the still pictures by path, each with the name it starts with and the folders it lies in, how many
 * were left out as too many for one go, and how many as moving pictures, which are made one at a time.
 */
function tokenRowsOf(files) {
  const pictures = files.filter((file) => isPicture(file.path)).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const rows = pictures.slice(0, MOST).map((file) => ({ path: file.path, name: nameOf(file.path), folders: foldersOf(file.path).map((folder) => folder.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((folder) => folder !== ''), tags: '', on: true }));
  return { rows, more: pictures.length - rows.length, moving: files.filter((file) => MOVING.test(String(file.path))).length };
}

/** The tags a token's row is saved with, capitals kept as Atlas keeps them: its own, those for all, and its folders' where asked. */
function tokenTags(row, forAll, useFolders) {
  return atlas.tagsOf([...atlas.tagsOf(row.tags), ...atlas.tagsOf(forAll), ...(useFolders ? row.folders : [])]);
}

/** The token folder a row is filed in: the one chosen for all, and below it the row's own folders where asked. */
function tokenFolder(base, row, keepFolders) {
  return folderOf([base, ...(keepFolders ? row.folders : [])].join('/'));
}

module.exports = { MOST, isPicture, nameOf, foldersOf, kindOf, folderTags, rowsOf, tagsFor, tokenRowsOf, tokenTags, tokenFolder };
