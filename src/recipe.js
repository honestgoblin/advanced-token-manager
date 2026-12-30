/*
 * A token's recipe: everything the studio needs to make the token's picture again, which is what
 * lets a token be edited after it was made. And the measures of that picture.
 *
 * All lengths are in disc diameters: the disc is the round area the art shows in, inside the frame.
 * The stage is the square around the disc that a cutout is drawn on; a cutout's corners, or the
 * strokes of a painted one, are shares of it. No Obsidian and no DOM here.
 */
const { readCutout } = require('./cutoutShape.js');
const { colorOf } = require('./libraryModel.js');
const { folderOf } = require('./tokenModel.js');
const { folderOfArt, tagsOf } = require('./atlasFiles.js');
const { readStrokes } = require('./brushMask.js');
const { linkOf } = require('./statblockNotes.js');
const { readShape } = require('./vehicleModel.js');

/** The stage's width. Art can show over the frame up to half a disc past the disc on every side. */
const STAGE = 2;
/** The art reaches this far under a frame's inner edge. */
const ART_UNDERLAP = 1.03;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function clamp(value, low, high, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
}

function placementOf(value) {
  const from = value && typeof value === 'object' ? value : {};
  return { zoom: clamp(from.zoom, MIN_ZOOM, MAX_ZOOM, 1), x: clamp(from.x, -1, 1, 0), y: clamp(from.y, -1, 1, 0) };
}

function backdropOf(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.kind === 'color') {
    const color = colorOf(value.color);
    return color ? { kind: 'color', color } : null;
  }
  return value.kind === 'image' && typeof value.id === 'string' && value.id !== '' ? { kind: 'image', id: value.id } : null;
}

function frameOf(value) {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || value.id === '') return null;
  const color = colorOf(value.color);
  return color ? { id: value.id, color } : { id: value.id };
}

/** The largest size a vehicle may have, as Atlas' multiplier: 99 squares (`vehicleModel.js`). Any other token stops at 8. */
const VEHICLE_MAX_SIZE = 50;

/** How much removal takes until the user says otherwise. */
const DEFAULT_TOLERANCE = 24;

function newRecipe() {
  return { name: '', tags: [], size: 1, playerCharacter: false, collection: '', folder: '', source: '', removeBackground: null, art: placementOf(null), backdrop: null, frame: null, cutout: null, template: '' };
}

/** A recipe from a stored value; null when it names no source picture. */
function readRecipe(value) {
  if (!value || typeof value !== 'object' || typeof value.source !== 'string' || value.source === '') return null;
  const recipe = {
    ...newRecipe(),
    name: typeof value.name === 'string' ? value.name : '',
    tags: tagsOf(value.tags),
    size: clamp(value.size, 0.25, readShape(value.vehicle) ? VEHICLE_MAX_SIZE : 8, 1),
    playerCharacter: value.playerCharacter === true,
    collection: typeof value.collection === 'string' ? value.collection : '',
    folder: folderOf(value.folder),
    source: value.source,
    removeBackground: value.removeBackground && typeof value.removeBackground === 'object' ? { tolerance: clamp(value.removeBackground.tolerance, 4, 80, DEFAULT_TOLERANCE), enclosed: value.removeBackground.enclosed === true, fill: value.removeBackground.fill === true, byHand: value.removeBackground.byHand === true, strokes: readStrokes(value.removeBackground.strokes) } : null,
    art: placementOf(value.art),
    backdrop: backdropOf(value.backdrop),
    frame: frameOf(value.frame),
    cutout: readCutout(value.cutout),
    // The template the token's look came from, by its id; '' for none
    template: typeof value.template === 'string' ? value.template : '',
  };
  for (const key of ['tokenId', 'imagePath']) if (typeof value[key] === 'string' && value[key] !== '') recipe[key] = value[key];
  for (const key of ['createdAt', 'usedAt']) if (typeof value[key] === 'number') recipe[key] = value[key];
  if (value.adopted === true) recipe.adopted = true;
  // The look ATM wrote into Atlas' record when the token was saved last, by which the studio tells what was changed in Atlas since
  if (value.atlasLook && typeof value.atlasLook === 'object' && !Array.isArray(value.atlasLook)) recipe.atlasLook = value.atlasLook;
  // The statblock note the token links in Atlas, as it was when the token was last saved here: Atlas' record is what counts
  if (linkOf(value.statblock) !== '') recipe.statblock = value.statblock;
  // A vehicle (`vehicleModel.js`) keeps the shape of its picture, which says where its deck lies
  if (readShape(value.vehicle)) recipe.vehicle = readShape(value.vehicle);
  // A token that came in a pack names the pack and its maker
  if (typeof value.pack === 'string' && value.pack !== '') Object.assign(recipe, { pack: value.pack, credit: typeof value.credit === 'string' ? value.credit : '' });
  return recipe;
}

/**
 * The start of a recipe for a token Atlas holds and ATM did not make: what its record states, in the
 * collection its record file lies in. It names no source picture yet, so it is no recipe `readRecipe`
 * would take: the studio gives it one, Atlas' stored art or a picture the user chooses. `adopted`
 * marks the token as one that came from Atlas, whose placed tokens may still carry Atlas' ring.
 */
function recipeFromRecord(record, collection) {
  const recipe = {
    ...newRecipe(),
    name: typeof record.name === 'string' ? record.name : '',
    tags: tagsOf(record.tags),
    size: clamp(record.size, 0.25, 8, 1),
    playerCharacter: record.playerCharacter === true,
    collection,
    folder: folderOfArt(record.imagePath),
    tokenId: record.id,
    imagePath: record.imagePath,
    adopted: true,
  };
  if (typeof record.createdAt === 'number') recipe.createdAt = record.createdAt;
  if (linkOf(record.statblockPath) !== '') recipe.statblock = record.statblockPath;
  return recipe;
}

/**
 * Whether the token is its source picture as it is: nothing is laid around, behind or over it.
 * A moving or animated one is then kept byte for byte and keeps playing; a still is stored as WebP.
 */
function isPlain(recipe) {
  return !recipe.frame && !recipe.backdrop && !recipe.cutout && !recipe.removeBackground;
}

/** The art's box on the stage: its shorter side `zoom` discs long, its middle moved off the disc's by x and y. */
function artBox(placement, artWidth, artHeight) {
  const aspect = artWidth / artHeight;
  const width = aspect >= 1 ? placement.zoom * aspect : placement.zoom;
  const height = aspect >= 1 ? placement.zoom : placement.zoom / aspect;
  return { left: placement.x - width / 2, top: placement.y - height / 2, width, height };
}

/** A frame's outer width when its opening holds the disc. */
function frameWidth(opening) {
  return 1 / Math.min(1, opening * ART_UNDERLAP);
}

/**
 * The finished picture's measures. Atlas draws a ring-less token's picture into the token's square
 * and no further, so the picture has to hold everything: the frame, and whatever of a cutout shows
 * past it. `over` is the box around what shows over the frame, measured from the disc's middle;
 * null where nothing does. The frame stays in the middle, so the token sits in the middle of its
 * square, and it is drawn smaller by `frameShare` when a cutout reaches past it.
 */
function layout(opening, over) {
  const frame = opening === null ? 1 : frameWidth(opening);
  let half = frame / 2;
  if (over) half = Math.max(half, Math.abs(over.left), Math.abs(over.right), Math.abs(over.top), Math.abs(over.bottom));
  half = Math.min(half, STAGE / 2);
  return { side: half * 2, frame, frameShare: frame / (half * 2) };
}

module.exports = { frameOf, backdropOf, DEFAULT_TOLERANCE, STAGE, ART_UNDERLAP, MIN_ZOOM, MAX_ZOOM, newRecipe, readRecipe, recipeFromRecord, placementOf, isPlain, artBox, frameWidth, layout };
