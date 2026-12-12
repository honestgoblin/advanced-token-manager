/*
 * The visible area of a cutout token: the outline, drawn by the user over the token's art, of the part
 * that shows over the ring. Everything outside it stays behind the ring.
 *
 * A shape is a list of corners, each `[x, y]` as a share of the art's width and height from its top left.
 * A cutout is such a shape, or an area painted with the brush: `{ kind: 'brush', strokes }`, the
 * strokes as `brushMask.js` describes them, over the same square. A 'keep' stroke adds to the area,
 * a 'remove' stroke takes from what was painted before it.
 * No Obsidian and no DOM here, so that the unit tests can load this file as it is.
 */
const { readStrokes } = require('./brushMask.js');

const MIN_POINTS = 3;
const MAX_POINTS = 24;
const PLACES = 10000;

function share(value) {
  return Math.round(Math.min(1, Math.max(0, value)) * PLACES) / PLACES;
}

/**
 * The shape a token starts with: the art's whole width from its top down to `reach`, which is what the
 * token shows without a shape. Corners and the middle of each side, so that there is a handle wherever
 * a first pull is likely.
 */
function defaultShape(reach) {
  const bottom = share(typeof reach === 'number' && Number.isFinite(reach) ? reach : 0.5) || 0.5;
  const middle = share(bottom / 2);
  return [[0, 0], [0.5, 0], [1, 0], [1, middle], [1, bottom], [0.5, bottom], [0, bottom], [0, middle]];
}

/** A shape from a value of any kind, its corners held inside the art; null when it is none. */
function readShape(value) {
  if (!Array.isArray(value) || value.length < MIN_POINTS || value.length > MAX_POINTS) return null;
  const points = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
    points.push([share(point[0]), share(point[1])]);
  }
  return points;
}

function sameShape(a, b) {
  if (!a || !b) return !a && !b;
  return a.length === b.length && a.every((point, at) => point[0] === b[at][0] && point[1] === b[at][1]);
}

function movePoint(points, index, x, y) {
  return points.map((point, at) => (at === index ? [share(x), share(y)] : point));
}

/** The whole shape moved, as far as it can go without a corner leaving the art. */
function moveShape(points, dx, dy) {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const byX = Math.min(1 - Math.max(...xs), Math.max(-Math.min(...xs), dx));
  const byY = Math.min(1 - Math.max(...ys), Math.max(-Math.min(...ys), dy));
  return points.map((point) => [share(point[0] + byX), share(point[1] + byY)]);
}

/** The side of the shape nearest to a place: the corner it starts at, and how far away it is. */
function nearestSide(points, x, y) {
  let nearest = { index: 0, distance: Infinity };
  points.forEach((from, index) => {
    const to = points[(index + 1) % points.length];
    const sideX = to[0] - from[0];
    const sideY = to[1] - from[1];
    const length = sideX * sideX + sideY * sideY;
    const along = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - from[0]) * sideX + (y - from[1]) * sideY) / length));
    const distance = Math.hypot(x - (from[0] + along * sideX), y - (from[1] + along * sideY));
    if (distance < nearest.distance) nearest = { index, distance };
  });
  return nearest;
}

/** A new corner at a place, on the side nearest to it; `index` is where it went, -1 when the shape is full. */
function insertPoint(points, x, y) {
  if (points.length >= MAX_POINTS) return { points, index: -1 };
  const index = nearestSide(points, x, y).index + 1;
  return { points: [...points.slice(0, index), [share(x), share(y)], ...points.slice(index)], index };
}

/** The shape without a corner; unchanged when it would no longer enclose anything. */
function removePoint(points, index) {
  if (points.length <= MIN_POINTS || index < 0 || index >= points.length) return points;
  return points.filter((_, at) => at !== index);
}

/** Whether a place lies inside the shape (even-odd, as the canvas clips it). */
function contains(points, x, y) {
  let inside = false;
  for (let at = 0, last = points.length - 1; at < points.length; last = at++) {
    const [ax, ay] = points[at];
    const [bx, by] = points[last];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The shape as a path on a canvas, over art `width` by `height` whose top left is at `left`, `top`. */
function tracePath(context, points, left, top, width, height) {
  context.beginPath();
  points.forEach(([x, y], at) => {
    if (at === 0) context.moveTo(left + x * width, top + y * height);
    else context.lineTo(left + x * width, top + y * height);
  });
  context.closePath();
}

function isBrush(cutout) {
  return Boolean(cutout) && !Array.isArray(cutout) && cutout.kind === 'brush';
}

/** A cutout from a value of any kind: a shape's corners or a painted area; null when it is neither, or an area with nothing painted in. */
function readCutout(value) {
  if (Array.isArray(value)) return readShape(value);
  if (!value || typeof value !== 'object' || value.kind !== 'brush') return null;
  const strokes = readStrokes(value.strokes);
  // What comes before the first stroke that adds has nothing to take from
  const first = strokes.findIndex((stroke) => stroke.mode === 'keep');
  return first < 0 ? null : { kind: 'brush', strokes: strokes.slice(first) };
}

/**
 * A painted area on a canvas `width` by `height`, in one colour: every stroke as a line with round
 * ends, as wide as the brush was. A stroke that takes away clears what lies under it.
 */
function paintStrokes(context, strokes, width, height, color) {
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = color || '#000';
  for (const stroke of strokes) {
    const { points } = stroke;
    context.globalCompositeOperation = stroke.mode === 'keep' ? 'source-over' : 'destination-out';
    context.lineWidth = Math.max(1, stroke.size * Math.min(width, height));
    context.beginPath();
    context.moveTo(points[0] * width, points[1] * height);
    // A dab is a stroke of one point: a line to itself draws its round end
    for (let at = points.length > 2 ? 2 : 0; at + 1 < points.length; at += 2) context.lineTo(points[at] * width, points[at + 1] * height);
    context.stroke();
  }
  context.restore();
}

module.exports = { isBrush, readCutout, paintStrokes, MIN_POINTS, MAX_POINTS, defaultShape, readShape, sameShape, movePoint, moveShape, nearestSide, insertPoint, removePoint, contains, tracePath };
