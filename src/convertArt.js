/*
 * Turning still token art into WebP to make it smaller, as Atlas does with what it imports: which
 * pictures of a collection can be converted, and the conversion. Atlas writes token stills as WebP
 * at quality 0.85, and that quality is used here. Atlas also holds them to 400 pixels; ATM holds
 * them to 1024, its own limit for a token (`compose.js`), because a token of ATM's carries its frame
 * and whatever rises over it in the same picture. A picture is never made larger.
 *
 * `plan` and `fit` need no DOM, so the unit tests load this file as it is; `toWebp` needs a canvas.
 */
const compose = require('./compose.js');

const QUALITY = 0.85;
const MAX_SIDE = compose.MAX_SIDE;
/** Stills that are not WebP yet. A GIF with one frame is a still; one with more is left alone (`animated.js`). */
const CONVERTIBLE = /\.(png|jpe?g|gif)$/i;
const ATLAS = 'atlas-vtt/';

/** A picture's size held to `max` on its longer side, never enlarged. */
function fit(width, height, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * What converting a collection would touch. `tokens` are Atlas' tokens (`store.atlasTokens`).
 * `pictures` are the files to convert, each once however many tokens show it, with those tokens'
 * names; `outside` are stills that lie outside Atlas' folders, among the user's own notes, which
 * ATM leaves as they are.
 */
function plan(tokens, collection) {
  const pictures = new Map();
  const outside = new Set();
  for (const token of tokens) {
    if (token.collection !== collection || !CONVERTIBLE.test(token.imagePath)) continue;
    if (!token.imagePath.startsWith(ATLAS)) { outside.add(token.imagePath); continue; }
    if (!pictures.has(token.imagePath)) pictures.set(token.imagePath, { path: token.imagePath, names: [] });
    pictures.get(token.imagePath).names.push(token.name);
  }
  return { pictures: [...pictures.values()], outside: [...outside] };
}

/** The picture as WebP bytes, held to `MAX_SIDE`. Throws where this Obsidian cannot write WebP. */
async function toWebp(bytes) {
  const picture = await createImageBitmap(new Blob([bytes]));
  try {
    const size = fit(picture.width, picture.height);
    const { canvas, context } = compose.canvasOf(size.width, size.height);
    context.drawImage(picture, 0, 0, size.width, size.height);
    const blob = await compose.blobOf(canvas, 'image/webp', QUALITY);
    if (blob.type !== 'image/webp') throw new Error('WebP cannot be written here');
    return blob.arrayBuffer();
  } finally {
    if (picture.close) picture.close();
  }
}

module.exports = { QUALITY, MAX_SIDE, CONVERTIBLE, fit, plan, toWebp };
