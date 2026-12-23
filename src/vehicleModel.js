/*
 * Vehicles (experimental): a ship, a boat, a raft, a cart. A vehicle is a token that lies on the
 * map's floor, under the other tokens, and takes along the tokens that stand on it when it is moved
 * or turned. This file is the reckoning: where a vehicle's deck lies, who stands on it, and where
 * they go when it moves. It needs no DOM and nothing of Atlas; `vehicles.js` feeds it what Atlas'
 * API tells of the tokens on the open map (`tokens.list`), and hands its moves back (`tokens.place`).
 *
 * A token here is what Atlas' API lists: `{ id, x, y, rotation, size, assetId }`, x and y in world
 * pixels at the token's middle, rotation in degrees clockwise, size Atlas' multiplier. A vehicle's
 * `shape` is what ATM keeps of its picture: `{ aspect }`, the picture's width over its height, and
 * where the user highlighted one a `deck`: the marks over the picture that say where riders can
 * stand, in the order they were made. A mark is a brush stroke (`brushMask.js`) or a rectangle,
 * `{ mode, rect }` with `rect` its left, top, right and bottom as shares of the picture; `mode` is
 * 'keep' for surface and 'remove' for what is taken away again. Without a deck the whole box of
 * the picture carries.
 */
const brush = require('./brushMask.js');

/** Moves smaller than this, in world pixels or degrees, are no move: a token Atlas already took along is where it should be. */
const NEAR = 0.01;
/** The longer side of a painted deck once it is laid out to ask points of it, in cells of that mask. */
const DECK_SIDE = 256;
/** The longest side a vehicle may have, in squares. */
const MAX_SQUARES = 99;

/** Atlas' size multiplier for a token that spans `squares` cells: a size `n` spans `2n - 1`. */
function sizeOf(squares) {
  const whole = Math.max(1, Math.min(MAX_SQUARES, Math.round(Number(squares) || 1)));
  return (whole + 1) / 2;
}

/** The cells a token of Atlas' size spans along its longer side. */
function squaresOf(size) {
  return Math.max(1, Math.round(2 * (Number(size) || 1) - 1));
}

/** A whole number of squares for a picture's longer side, at so many pixels a square. */
function squaresIn(width, height, pixelsPerSquare) {
  const per = Number(pixelsPerSquare) > 0 ? Number(pixelsPerSquare) : 70;
  return Math.max(1, Math.min(MAX_SQUARES, Math.round(Math.max(width, height) / per)));
}

/**
 * The box around a picture's visible pixels, in pixels: what is left of a ship cut out of its sea
 * once the empty margins are gone. `data` is RGBA, as a canvas gives it. Null for a picture that
 * shows nothing.
 */
function visibleRect(data, width, height) {
  let [left, right, top, bottom] = [width, -1, height, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

const share = (value) => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;

/** One mark of a deck from a stored value: a rectangle or a brush stroke; null when it is neither. */
function readMark(value) {
  if (!value || typeof value !== 'object') return null;
  if (!Array.isArray(value.rect)) return brush.readStrokes([value])[0] || null;
  if ((value.mode !== 'keep' && value.mode !== 'remove') || value.rect.length !== 4 || !value.rect.every((part) => typeof part === 'number' && Number.isFinite(part))) return null;
  const [x1, y1, x2, y2] = value.rect.map(share);
  const rect = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  return rect[2] > rect[0] && rect[3] > rect[1] ? { mode: value.mode, rect } : null;
}

/** The marks of a stored deck, in the order they were made; what is no mark is left out. */
function readDeck(value) {
  return (Array.isArray(value) ? value : []).map(readMark).filter(Boolean).slice(0, brush.MAX_STROKES);
}

/**
 * A deck's marks laid over a picture of `width` by `height` cells: a byte a cell, `brush.KEEP` where
 * riders stand, `brush.REMOVE` where surface was taken away, 0 where nothing was marked. A later
 * mark lies over an earlier one. What brush strokes close in is surface too, so that going round a
 * hull once is enough.
 */
function deckMaskOf(marks, width, height) {
  const mask = new Uint8Array(width * height);
  let strokes = [];
  const lay = () => {
    if (strokes.length === 0) return;
    const part = brush.maskOf(strokes, width, height, false);
    for (let at = 0; at < part.length; at++) if (part[at] !== 0) mask[at] = part[at];
    strokes = [];
  };
  for (const mark of marks) {
    if (!mark.rect) { strokes.push(mark); continue; }
    lay();
    const [left, top, right, bottom] = [Math.round(mark.rect[0] * (width - 1)), Math.round(mark.rect[1] * (height - 1)), Math.round(mark.rect[2] * (width - 1)), Math.round(mark.rect[3] * (height - 1))];
    for (let y = top; y <= bottom; y++) mask.fill(mark.mode === 'keep' ? brush.KEEP : brush.REMOVE, y * width + left, y * width + right + 1);
  }
  lay();
  return marks.some((mark) => !mark.rect && mark.mode === 'keep') ? brush.fillClosed(mask, width, height) : mask;
}

/**
 * A stored shape; null where it states no usable aspect. A deck counts only when something of it
 * is marked to stand on: marks that only take away leave the whole picture, as none do.
 */
function readShape(value) {
  const aspect = value && typeof value === 'object' ? Number(value.aspect) : NaN;
  if (!Number.isFinite(aspect) || aspect <= 0) return null;
  const deck = readDeck(value.deck);
  return deck.some((mark) => mark.mode === 'keep') ? { aspect, deck } : { aspect };
}

/** A deck laid out once for each shape: `{ width, height, data }`, a byte a cell, `brush.KEEP` where riders stand. */
const laidOut = new WeakMap();

/**
 * Where a shape's deck lies, over its picture (`deckMaskOf`); null for a shape with none.
 */
function deckMask(shape) {
  if (!shape || !shape.deck) return null;
  let mask = laidOut.get(shape);
  if (!mask) {
    const wide = shape.aspect >= 1;
    const width = wide ? DECK_SIDE : Math.max(1, Math.round(DECK_SIDE * shape.aspect));
    const height = wide ? Math.max(1, Math.round(DECK_SIDE / shape.aspect)) : DECK_SIDE;
    mask = { width, height, data: deckMaskOf(shape.deck, width, height) };
    laidOut.set(shape, mask);
  }
  return mask;
}

/**
 * Where a vehicle's picture lies on the map: its middle, its width and height in world pixels before
 * it is turned, and its turn. Atlas fits the longer side of a picture shown whole to the token's span.
 */
function deckOf(token, shape, cell) {
  const span = cell * (2 * token.size - 1);
  const wide = shape.aspect >= 1;
  return { x: token.x, y: token.y, width: wide ? span : span * shape.aspect, height: wide ? span / shape.aspect : span, rotation: token.rotation, mask: deckMask(shape) };
}

function radians(degrees) {
  return (degrees * Math.PI) / 180;
}

/** Whether a point of the map lies on a deck. */
function onDeck(deck, point) {
  const [dx, dy] = [point.x - deck.x, point.y - deck.y];
  const [cos, sin] = [Math.cos(radians(deck.rotation)), Math.sin(radians(deck.rotation))];
  const along = dx * cos + dy * sin;
  const across = dy * cos - dx * sin;
  if (Math.abs(along) > deck.width / 2 || Math.abs(across) > deck.height / 2) return false;
  if (!deck.mask) return true;
  // The point in the picture as it lies unturned, then in the cell of the painted deck it falls in
  const { width, height, data } = deck.mask;
  const column = Math.min(width - 1, Math.floor((along / deck.width + 0.5) * width));
  const row = Math.min(height - 1, Math.floor((across / deck.height + 0.5) * height));
  return data[row * width + column] === brush.KEEP;
}

/** A turn in degrees from 0 below 360. */
function turnOf(degrees) {
  return ((degrees % 360) + 360) % 360;
}

/** The shorter way round from one facing to another, in degrees from -180 to 180. */
function turned(from, to) {
  const way = turnOf(to - from);
  return way > 180 ? way - 360 : way;
}

/** Which of the tokens are vehicles: those placed from a library token ATM keeps a shape for. `shapes` maps a library token's id to its shape. */
function vehiclesAmong(tokens, shapes) {
  return tokens.filter((token) => typeof token.assetId === 'string' && shapes.has(token.assetId));
}

/** Whether a token lies or faces differently in two readings of the map. */
function posedApart(a, b) {
  return Math.abs(a.x - b.x) > NEAR || Math.abs(a.y - b.y) > NEAR || Math.abs(turned(a.rotation, b.rotation)) > NEAR;
}

/** The vehicles that moved or turned from `before` to `after`, the larger first: each as it is `now` and as it was `then`. */
function movedVehicles(before, after, shapes) {
  const was = new Map(before.map((token) => [token.id, token]));
  return vehiclesAmong(after, shapes)
    .map((now) => ({ now, then: was.get(now.id) }))
    .filter(({ now, then }) => then && posedApart(now, then))
    .sort((a, b) => b.then.size - a.then.size);
}

/** Whether the tokens of two readings differ at all: one came, one went, one moved, turned or changed size. */
function stirred(before, after) {
  if (before.length !== after.length) return true;
  const was = new Map(before.map((token) => [token.id, token]));
  return after.some((token) => {
    const then = was.get(token.id);
    return !then || then.size !== token.size || posedApart(token, then);
  });
}

/**
 * Who stands on a vehicle: the ids of the tokens whose middle lies on its deck. Only a token smaller
 * than the vehicle stands on it: a boat on a ship's deck does not carry the ship, whose middle may
 * lie over the boat.
 */
function crewOf(vehicle, tokens, shape, cell) {
  const deck = deckOf(vehicle, shape, cell);
  return new Set(tokens.filter((token) => token.id !== vehicle.id && token.size < vehicle.size && onDeck(deck, token)).map((token) => token.id));
}

/**
 * What to move after the map changed from `before` to `after`, so that every token that stood on a
 * vehicle which moved or turned still stands on the same plank: each move is `{ id, x, y }`. A
 * creature keeps the way it faces when the vehicle under it turns: its portrait stays upright to the
 * map, as every other token's on it. A vehicle on the deck, a boat on a ship, is turned with it (a
 * `rotation` in its move), as part of the ship.
 *
 * Who stands on a vehicle is asked of `before` (`crewOf`), unless `crews` names the vehicle's crew:
 * a map from a vehicle's id to the ids aboard. The carrier names it while a vehicle is under way, so
 * that a ship dragged under a swimmer does not take the swimmer along. A token that is already where
 * it should be is left out, which is the case when Atlas moved it along itself (ship and crew dragged
 * as one selection) and when a step is undone. A vehicle on a vehicle, a boat on a ship's deck, is
 * carried like any token, and what stands in the boat is carried with it by the ship; the larger
 * vehicle is asked first, and no token is moved twice.
 */
function carry(before, after, shapes, cell, crews) {
  if (!(cell > 0)) return [];
  const was = new Map(before.map((token) => [token.id, token]));
  const moved = movedVehicles(before, after, shapes);
  const moves = new Map();
  for (const { now, then } of moved) {
    const crew = (crews && crews.get(now.id)) || crewOf(then, before, shapes.get(then.assetId), cell);
    const turn = turned(then.rotation, now.rotation);
    const [cos, sin] = [Math.cos(radians(turn)), Math.sin(radians(turn))];
    for (const rider of after) {
      const stood = was.get(rider.id);
      if (!stood || rider.id === now.id || moves.has(rider.id) || !crew.has(rider.id)) continue;
      const [dx, dy] = [stood.x - then.x, stood.y - then.y];
      const x = now.x + dx * cos - dy * sin;
      const y = now.y + dx * sin + dy * cos;
      // Only a vehicle on the deck turns with it; a creature goes round the middle and faces as it did
      const turns = Math.abs(turn) > NEAR && typeof rider.assetId === 'string' && shapes.has(rider.assetId);
      const rotation = turnOf(stood.rotation + turn);
      const there = Math.abs(rider.x - x) <= NEAR && Math.abs(rider.y - y) <= NEAR;
      const facing = !turns || Math.abs(turned(rider.rotation, rotation)) <= NEAR;
      if (there && facing) continue;
      moves.set(rider.id, turns ? { id: rider.id, x, y, rotation } : { id: rider.id, x, y });
    }
  }
  // A vehicle the user moved keeps the place the user gave it, also where a larger one under it moved too
  for (const { now } of moved) moves.delete(now.id);
  return [...moves.values()];
}

module.exports = { MAX_SQUARES, sizeOf, squaresOf, squaresIn, visibleRect, readMark, readDeck, deckMaskOf, readShape, deckMask, deckOf, onDeck, turned, vehiclesAmong, posedApart, movedVehicles, stirred, crewOf, carry };
