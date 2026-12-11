/*
 * The brush that corrects background removal: strokes the user paints over the picture to say
 * "keep this" or "remove this", for a background that fades into the figure where removal alone
 * takes too much or too little. The strokes are part of the token's recipe, so they are there again
 * when the token is edited.
 *
 * A stroke is `{ mode, size, points }`: `mode` is 'keep' or 'remove'; `size` is the brush's width
 * as a share of the picture's shorter side; `points` are x and y in turn, as shares of the
 * picture's width and height. Shares, not pixels: the picture is worked on at one size in the
 * studio and at another in the brush's window. No Obsidian and no DOM here.
 */
const KEEP = 1;
const REMOVE = 2;
const MIN_SIZE = 0.01;
const MAX_SIZE = 0.3;
/** A recipe holds no more strokes than this, and a stroke no more points: recipes lie in the plugin's one data file. */
const MAX_STROKES = 120;
const MAX_POINTS = 300;

const share = (value) => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;

function sizeOf(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, value)) : 0.05;
}

/** One stroke from a stored value; null when it is none. */
function readStroke(value) {
  if (!value || typeof value !== 'object' || (value.mode !== 'keep' && value.mode !== 'remove') || !Array.isArray(value.points)) return null;
  const points = [];
  for (let at = 0; at + 1 < value.points.length && points.length < MAX_POINTS * 2; at += 2) {
    const x = value.points[at];
    const y = value.points[at + 1];
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    points.push(share(x), share(y));
  }
  return points.length >= 2 ? { mode: value.mode, size: sizeOf(value.size), points } : null;
}

/** The strokes of a stored value, in the order they were painted; what is no stroke is left out. */
function readStrokes(value) {
  return (Array.isArray(value) ? value : []).map(readStroke).filter(Boolean).slice(0, MAX_STROKES);
}

/**
 * A stroke as it is kept, from the points a pointer gave: points that lie closer to the one before
 * than a quarter of the brush add nothing and are left out, and a stroke longer than `MAX_POINTS`
 * is thinned evenly. The first and the last point always stay.
 */
function strokeOf(mode, size, points) {
  const width = sizeOf(size);
  const near = (width / 4) ** 2;
  const kept = [];
  for (let at = 0; at + 1 < points.length; at += 2) {
    const last = kept.length - 2;
    const isEnd = at + 2 >= points.length;
    if (kept.length > 0 && !isEnd && (points[at] - kept[last]) ** 2 + (points[at + 1] - kept[last + 1]) ** 2 < near) continue;
    kept.push(points[at], points[at + 1]);
  }
  let thinned = kept;
  const count = kept.length / 2;
  if (count > MAX_POINTS) {
    thinned = [];
    for (let at = 0; at < MAX_POINTS; at++) {
      const from = Math.round(at * (count - 1) / (MAX_POINTS - 1)) * 2;
      thinned.push(kept[from], kept[from + 1]);
    }
  }
  return readStroke({ mode, size: width, points: thinned });
}

/**
 * Fills what the keep strokes close in. The parts of the mask that are not `KEEP` fall into areas
 * the keep strokes part from each other. An area that touches no side of the picture, or one side
 * only, is closed in: by an outline that comes round to itself, or by one that starts and ends on
 * the same side, as around a figure the picture cuts off at the waist. Whatever in it was not
 * painted becomes `KEEP`; a remove stroke inside it stays. An area that touches two sides or more
 * is the outside, and is left.
 */
function fillClosed(mask, width, height) {
  const size = width * height;
  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  for (let start = 0; start < size; start++) {
    if (seen[start] || mask[start] === KEEP) continue;
    let head = 0;
    let tail = 0;
    let sides = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const at = queue[head++];
      const x = at % width;
      const y = (at - x) / width;
      if (x === 0) sides |= 1;
      if (x === width - 1) sides |= 2;
      if (y === 0) sides |= 4;
      if (y === height - 1) sides |= 8;
      if (x > 0 && !seen[at - 1] && mask[at - 1] !== KEEP) { seen[at - 1] = 1; queue[tail++] = at - 1; }
      if (x < width - 1 && !seen[at + 1] && mask[at + 1] !== KEEP) { seen[at + 1] = 1; queue[tail++] = at + 1; }
      if (y > 0 && !seen[at - width] && mask[at - width] !== KEEP) { seen[at - width] = 1; queue[tail++] = at - width; }
      if (y < height - 1 && !seen[at + width] && mask[at + width] !== KEEP) { seen[at + width] = 1; queue[tail++] = at + width; }
    }
    if ((sides & (sides - 1)) !== 0) continue;
    for (let at = 0; at < tail; at++) if (mask[queue[at]] === 0) mask[queue[at]] = KEEP;
  }
  return mask;
}

/**
 * The strokes as a mask for a picture of `width` by `height` pixels: one byte a pixel, 0 where
 * nothing was painted, `KEEP` or `REMOVE` where a stroke lies. A later stroke paints over an
 * earlier one, as on paper. With `fill`, what the keep strokes close in is kept too, see
 * `fillClosed`. Null when there is no stroke.
 */
function maskOf(strokes, width, height, fill) {
  if (!strokes || strokes.length === 0) return null;
  const mask = new Uint8Array(width * height);
  const stamp = (cx, cy, radius, value) => {
    const top = Math.max(0, Math.ceil(cy - radius));
    const bottom = Math.min(height - 1, Math.floor(cy + radius));
    for (let y = top; y <= bottom; y++) {
      const reach = Math.sqrt(radius * radius - (y - cy) * (y - cy));
      const left = Math.max(0, Math.ceil(cx - reach));
      const right = Math.min(width - 1, Math.floor(cx + reach));
      if (right >= left) mask.fill(value, y * width + left, y * width + right + 1);
    }
  };
  for (const stroke of strokes) {
    const value = stroke.mode === 'keep' ? KEEP : REMOVE;
    const radius = Math.max(0.5, stroke.size * Math.min(width, height) / 2);
    const step = Math.max(1, radius / 2);
    const { points } = stroke;
    let fromX = points[0] * (width - 1);
    let fromY = points[1] * (height - 1);
    stamp(fromX, fromY, radius, value);
    for (let at = 2; at + 1 < points.length; at += 2) {
      const toX = points[at] * (width - 1);
      const toY = points[at + 1] * (height - 1);
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / step));
      for (let part = 1; part <= steps; part++) stamp(fromX + (toX - fromX) * part / steps, fromY + (toY - fromY) * part / steps, radius, value);
      fromX = toX;
      fromY = toY;
    }
  }
  return fill && strokes.some((stroke) => stroke.mode === 'keep') ? fillClosed(mask, width, height) : mask;
}

module.exports = { fillClosed, KEEP, REMOVE, MIN_SIZE, MAX_SIZE, MAX_STROKES, MAX_POINTS, readStrokes, strokeOf, maskOf };
