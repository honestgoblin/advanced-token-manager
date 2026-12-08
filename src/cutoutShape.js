/*
 * The visible area of a cutout token: the outline, drawn by the user over the token's art, of the part
 * that shows over the ring. Everything outside it stays behind the ring.
 *
 * A shape is a list of corners, each `[x, y]` as a share of the art's width and height from its top left.
 * No Obsidian and no DOM here, so that the unit tests can load this file as it is.
 */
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

module.exports = { MIN_POINTS, MAX_POINTS, defaultShape, readShape, sameShape, movePoint, moveShape, nearestSide, insertPoint, removePoint, contains, tracePath };
