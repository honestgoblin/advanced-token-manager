/*
 * Takes a plain background off a picture: white, one colour, or a smooth gradient. The background is
 * read from the picture's border as a colour that changes evenly across it, and everything that
 * matches it and is reached from the border is made transparent. A figure's own white (an eye, a
 * shield) stays, since the border does not reach it. A busy background is beyond this.
 *
 * Pixels are RGBA bytes, row by row, as a canvas gives them. No Obsidian and no DOM here.
 */
const { KEEP, REMOVE } = require('./brushMask.js');

const SAMPLE_STEP = 2;
/** How far, in colour steps of 0..255 per channel, most of the border may lie from the fitted background to count as plain. */
const PLAIN_SPREAD = 14;
/** An enclosed patch of background smaller than this share of the picture stays: it is more likely the figure's. */
const ENCLOSED_SHARE = 0.0008;
/** The share of the border that has to be background: a portrait is often cut off by its lower edge. */
const PLAIN_SHARE = 0.55;

function borderPixels(width, height, step) {
  const places = [];
  for (let x = 0; x < width; x += step) places.push([x, 0], [x, height - 1]);
  for (let y = step; y < height - 1; y += step) places.push([0, y], [width - 1, y]);
  return places;
}

/** The border's pixels in order, once round the picture. */
function perimeter(width, height, step) {
  const places = [];
  for (let x = 0; x < width; x += step) places.push([x, 0]);
  for (let y = 0; y < height; y += step) places.push([width - 1, y]);
  for (let x = width - 1; x >= 0; x -= step) places.push([x, height - 1]);
  for (let y = height - 1; y >= 0; y -= step) places.push([0, y]);
  return places;
}

/** Solves a 3 by 3 system; null where it has no single answer. */
function solve3(m, v) {
  const a = m.map((row, at) => [...row, v[at]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < 4; k++) a[row][k] -= factor * a[col][k];
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]];
}

/** How near the fitted background a border pixel has to lie to shape the next, closer fit. */
const FIT_ROUNDS = [60, 32, 20];

function middleValue(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** The even gradient that lies closest to the border pixels at `places`; null when they give none. */
function fitPlane(data, width, height, places) {
  const sums = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const right = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const [x, y] of places) {
    const terms = [1, x / width, y / height];
    const at = (y * width + x) * 4;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) sums[i][j] += terms[i] * terms[j];
      for (let channel = 0; channel < 3; channel++) right[channel][i] += terms[i] * data[at + channel];
    }
  }
  const fit = right.map((column) => solve3(sums, column));
  return fit.some((channel) => !channel) ? null : fit;
}

/**
 * The background as the border shows it: per channel `base + acrossX * x + acrossY * y`, x and y as
 * shares of the picture. A figure that is cut off by the border must not bend it, so the fit starts
 * from the border's middle colour and is made again, each time from the border pixels near the last
 * fit only. Where the figure covers most of the border there is no background to read.
 */
function fitBackground(data, width, height) {
  const border = borderPixels(width, height, SAMPLE_STEP);
  let fit = [0, 1, 2].map((channel) => [middleValue(border.map(([x, y]) => data[(y * width + x) * 4 + channel])), 0, 0]);
  for (const near of FIT_ROUNDS) {
    const places = border.filter(([x, y]) => distance(data, width, height, fit, x, y) <= near);
    if (places.length < border.length * 0.2) return null;
    const next = fitPlane(data, width, height, places);
    if (!next) break;
    fit = next;
  }
  return fit;
}

/** How far a pixel lies from the fitted background: the largest difference of its three channels. */
function distance(data, width, height, fit, x, y) {
  const at = (y * width + x) * 4;
  let most = 0;
  for (let channel = 0; channel < 3; channel++) {
    const [base, acrossX, acrossY] = fit[channel];
    most = Math.max(most, Math.abs(data[at + channel] - (base + acrossX * (x / width) + acrossY * (y / height))));
  }
  return most;
}

/**
 * Whether the picture has a background this can take off: no transparency of its own, and a border
 * that is one colour or an even gradient nearly all the way round.
 */
function looksPlain(data, width, height) {
  if (width < 8 || height < 8) return false;
  const places = borderPixels(width, height, SAMPLE_STEP);
  if (places.some(([x, y]) => data[(y * width + x) * 4 + 3] < 250)) return false;
  const fit = fitBackground(data, width, height);
  if (!fit) return false;
  const near = places.filter(([x, y]) => distance(data, width, height, fit, x, y) <= PLAIN_SPREAD).length;
  if (near / places.length < PLAIN_SHARE) return false;
  // A background lies along the border in a few long stretches; a pattern that happens to hold its colour does not
  const round = perimeter(width, height, SAMPLE_STEP).map(([x, y]) => distance(data, width, height, fit, x, y) <= PLAIN_SPREAD);
  const changes = round.filter((is, at) => is !== round[(at + 1) % round.length]).length;
  return changes <= Math.max(8, round.length * 0.05);
}

/**
 * The picture without its background, as new pixels. `tolerance` (4 to 80) is how far from the
 * background a pixel may be and still go. Pixels just past it, next to what went, turn half
 * transparent and lose the background's share of their colour, so that no pale rim stays.
 * With `enclosed`, patches of background the figure closes in (between an arm and the body) go too,
 * where they are larger than a speck; that also takes a larger part of the figure in the
 * background's colour, which is why it is asked for and not assumed.
 *
 * `mask` is what the user painted over the picture (`brushMask.js`), a byte a pixel, or nothing.
 * What is painted "keep" never goes and is a wall the removal does not cross, which is what stops
 * it where a background fades into the figure. What is painted "remove" always goes, and the
 * removal spreads on from there as it does from the border, so one dab clears a closed-in patch.
 *
 * With `byHand` no background is read from the border: the brush alone says what goes. That is for
 * a picture with no plain background to read, a see-through one or one with a busy background,
 * where a colour read from the border would take parts of the figure. What is painted "remove"
 * goes. And once anything is painted "keep", all that is not kept goes: the user paints the figure,
 * or draws round it and has the outline filled, and whatever the background is, it comes off.
 */
function removeBackground(data, width, height, tolerance, enclosed, mask, byHand) {
  const out = new Uint8ClampedArray(data);
  const fit = byHand ? null : fitBackground(data, width, height);
  const painted = mask && mask.length === width * height ? mask : null;
  if (!fit && !painted) return out;
  const limit = Math.min(80, Math.max(4, tolerance));
  const soft = limit * 2;
  const gone = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const take = (x, y) => {
    const index = y * width + x;
    if (gone[index] || !fit || (painted && painted[index] === KEEP) || distance(data, width, height, fit, x, y) > limit) return;
    gone[index] = 1;
    queue[tail++] = index;
  };
  if (painted) {
    const allElse = Boolean(byHand) && painted.includes(KEEP);
    for (let index = 0; index < painted.length; index++) {
      if (painted[index] !== REMOVE && !(allElse && painted[index] !== KEEP)) continue;
      gone[index] = 1;
      queue[tail++] = index;
    }
  }
  for (let x = 0; x < width; x++) { take(x, 0); take(x, height - 1); }
  for (let y = 0; y < height; y++) { take(0, y); take(width - 1, y); }
  const spread = () => {
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = (index - x) / width;
      if (x > 0) take(x - 1, y);
      if (x < width - 1) take(x + 1, y);
      if (y > 0) take(x, y - 1);
      if (y < height - 1) take(x, y + 1);
    }
  };
  spread();
  if (enclosed && fit) {
    const speck = Math.max(12, width * height * ENCLOSED_SHARE);
    for (let index = 0; index < width * height; index++) {
      if (gone[index]) continue;
      const from = tail;
      take(index % width, Math.floor(index / width));
      spread();
      // A patch too small to be background is the figure's own: an eye, a tooth
      if (tail - from < speck) for (let at = from; at < tail; at++) gone[queue[at]] = 2;
    }
    for (let index = 0; index < gone.length; index++) if (gone[index] === 2) gone[index] = 0;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const at = index * 4;
      if (gone[index]) { out[at + 3] = 0; continue; }
      const beside = (x > 0 && gone[index - 1]) || (x < width - 1 && gone[index + 1]) || (y > 0 && gone[index - width]) || (y < height - 1 && gone[index + width]);
      // A painted "keep" stays whole, and without a background to read there is no rim to soften
      if (!beside || !fit || (painted && painted[index] === KEEP)) continue;
      const far = distance(data, width, height, fit, x, y);
      if (far >= soft) continue;
      const alpha = Math.max(0.15, (far - limit) / (soft - limit) * 0.85 + 0.15);
      for (let channel = 0; channel < 3; channel++) {
        const [base, acrossX, acrossY] = fit[channel];
        const ground = base + acrossX * (x / width) + acrossY * (y / height);
        out[at + channel] = (data[at + channel] - (1 - alpha) * ground) / alpha;
      }
      out[at + 3] = Math.round(data[at + 3] * alpha);
    }
  }
  return out;
}

/** Whether any pixel of the picture is see-through. */
function hasTransparency(data) {
  for (let at = 3; at < data.length; at += 4) if (data[at] < 250) return true;
  return false;
}

module.exports = { fitBackground, looksPlain, removeBackground, hasTransparency };
