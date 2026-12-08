/*
 * Reads a frame picture: how wide its see-through middle is, and whether it is greyscale and so
 * can take a colour. Pixels are RGBA bytes, row by row. No Obsidian and no DOM here.
 */
const RAYS = 72;
const SOLID = 128;
const MIN_OPENING = 0.4;
const MAX_OPENING = 0.97;
const DEFAULT_OPENING = 0.84;
const HEX = /^#[0-9a-f]{6}$/i;

function clampOpening(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_OPENING, Math.max(MIN_OPENING, value)) : DEFAULT_OPENING;
}

/**
 * The frame's opening as a share of its width: along rays from the middle, how far out the frame's
 * inner edge lies. An ornament that reaches inward on a few rays does not narrow it, and a gap in
 * the frame does not widen it: the middle of the three quarters nearest the centre is taken.
 * A picture without a see-through middle has no opening to read and gets the default.
 */
function measureOpening(data, width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const reach = Math.min(width, height) / 2;
  if (data[(Math.floor(cy) * width + Math.floor(cx)) * 4 + 3] >= SOLID) return DEFAULT_OPENING;
  const edges = [];
  for (let ray = 0; ray < RAYS; ray++) {
    const angle = (ray / RAYS) * Math.PI * 2;
    let hit = reach;
    for (let r = 1; r < reach; r++) {
      const x = Math.floor(cx + Math.cos(angle) * r);
      const y = Math.floor(cy + Math.sin(angle) * r);
      if (data[(y * width + x) * 4 + 3] >= SOLID) { hit = r; break; }
    }
    edges.push(hit);
  }
  edges.sort((a, b) => a - b);
  const typical = edges[Math.floor(RAYS * 0.375)];
  return clampOpening(typical / reach);
}

/** Whether the frame's own pixels are greys: then a colour laid over it shows as that colour. */
function isGreyscale(data) {
  let seen = 0;
  let coloured = 0;
  for (let at = 0; at < data.length; at += 16) {
    if (data[at + 3] < SOLID) continue;
    seen++;
    if (Math.max(data[at], data[at + 1], data[at + 2]) - Math.min(data[at], data[at + 1], data[at + 2]) > 18) coloured++;
  }
  return seen > 0 && coloured / seen < 0.03;
}

/** Lays a colour over a greyscale frame as Atlas tints its ring: each channel multiplied by the colour's. */
function tint(data, color) {
  if (typeof color !== 'string' || !HEX.test(color)) return data;
  const by = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
  for (let at = 0; at < data.length; at += 4) {
    data[at] *= by[0];
    data[at + 1] *= by[1];
    data[at + 2] *= by[2];
  }
  return data;
}

module.exports = { DEFAULT_OPENING, HEX, clampOpening, measureOpening, isGreyscale, tint };
