/*
 * Draws a token's picture from its parts: backdrop and art in the disc, the frame around it, and
 * the part of the art a cutout lets show over the frame. Needs a canvas, so it runs in Obsidian and
 * in the browser tests, not in the unit tests.
 */
const { STAGE, artBox, layout } = require('./recipe.js');
const { tracePath, isBrush, paintStrokes } = require('./cutoutShape.js');
const { tint } = require('./frameMeasure.js');

/** The widest picture written: Atlas draws a token far smaller than this even when zoomed in. */
const MAX_SIDE = 1024;
const MIN_DISC = 96;

function canvasOf(width, height) {
  const canvas = activeDocument.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

/** The pixels of anything a canvas can draw. */
function pixelsOf(picture, width, height) {
  const { context } = canvasOf(width, height);
  context.drawImage(picture, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** A frame picture in a color, where it takes one. */
function tintedFrame(picture, color) {
  const { canvas, context } = canvasOf(picture.width, picture.height);
  context.drawImage(picture, 0, 0);
  if (color) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    tint(pixels.data, color);
    context.putImageData(pixels, 0, 0);
  }
  return canvas;
}

/** The art on the stage, `discPx` pixels to a disc: the square a cutout is drawn on. */
function stageOf(art, placement, discPx) {
  const side = STAGE * discPx;
  const { canvas, context } = canvasOf(side, side);
  const box = artBox(placement, art.width, art.height);
  context.drawImage(art, (box.left + STAGE / 2) * discPx, (box.top + STAGE / 2) * discPx, box.width * discPx, box.height * discPx);
  return canvas;
}

/** The box around a canvas' visible pixels, in discs from the stage's middle; null when it shows nothing. */
function visibleBox(canvas, discPx) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  const from = (px) => px / discPx - STAGE / 2;
  return { left: from(left), right: from(right + 1), top: from(top), bottom: from(bottom + 1) };
}

/**
 * The token as one picture.
 *   art        what to draw, with a width and a height
 *   placement  { zoom, x, y }: how the art lies on the disc
 *   backdrop   null, { color } or { picture }
 *   frame      null or { picture, opening, color? }
 *   shape      null, a cutout's corners or `{ kind: 'brush', strokes }`, shares of the stage
 *   maxSide    the picture's largest width in pixels
 * Answers the canvas and `frameShare`, the frame's width as a share of the picture's: below 1 when
 * a cutout reaches past the frame.
 */
function composeToken(parts) {
  const { art, placement, backdrop, frame, shape } = parts;
  const maxSide = parts.maxSide || MAX_SIDE;
  const natural = Math.min(art.width, art.height) / placement.zoom;
  let discPx = Math.max(MIN_DISC, Math.min(natural, maxSide / STAGE * 2));
  const stage = stageOf(art, placement, discPx);

  let over = null;
  if (shape) {
    const cut = canvasOf(stage.width, stage.height);
    if (isBrush(shape)) {
      // The art stays where the brush painted, with the brush's soft rim
      paintStrokes(cut.context, shape.strokes, stage.width, stage.height);
      cut.context.globalCompositeOperation = 'source-in';
    } else {
      tracePath(cut.context, shape, 0, 0, stage.width, stage.height);
      cut.context.clip();
    }
    cut.context.drawImage(stage, 0, 0);
    over = cut.canvas;
  }
  const measures = layout(frame ? frame.opening : null, over ? visibleBox(over, discPx) : null);
  const scale = Math.min(1, maxSide / (measures.side * discPx));
  const side = Math.round(measures.side * discPx * scale);
  discPx *= scale;
  const { canvas, context } = canvasOf(side, side);
  const middle = side / 2;
  const stagePx = STAGE * discPx;
  const drawStage = (picture) => context.drawImage(picture, middle - stagePx / 2, middle - stagePx / 2, stagePx, stagePx);

  context.save();
  context.beginPath();
  context.arc(middle, middle, discPx / 2, 0, Math.PI * 2);
  context.clip();
  if (backdrop && backdrop.color) {
    context.fillStyle = backdrop.color;
    context.fillRect(middle - discPx / 2, middle - discPx / 2, discPx, discPx);
  } else if (backdrop && backdrop.picture) {
    const { width, height } = backdrop.picture;
    const cover = discPx / Math.min(width, height);
    context.drawImage(backdrop.picture, middle - width * cover / 2, middle - height * cover / 2, width * cover, height * cover);
  }
  drawStage(stage);
  context.restore();

  if (frame) {
    const framePx = measures.frame * discPx;
    context.drawImage(tintedFrame(frame.picture, frame.color), middle - framePx / 2, middle - framePx / 2, framePx, framePx);
  }
  if (over) drawStage(over);
  return { canvas, frameShare: measures.frameShare, side: measures.side };
}

/** The widest stage written for a look: two discs, so a disc as wide as a baked token's at most. */
const LOOK_SIDE = 1536;

/** The disc with what lies a little under a frame's band, as Atlas cuts the art (4% past the opening). */
const DISC_REACH = 0.53;

/**
 * The pictures of a look Atlas draws a token from (`atlasFiles.js` `studioLook`): the art as
 * placed, and for a token with a ring (`ringed`, as unless said otherwise) and a cutout (`shape`)
 * the cutout's area, opaque where the art rises over the ring; `mask` is null otherwise. A token
 * without a ring has its art cut here to the disc and what the cutout lets out of it. Both are the same part
 * of the stage: the disc and whatever of the art shows over the frame, and no more, since Atlas'
 * portraits (the initiative card) make room for all of the art's picture, also where it is empty.
 * `box` is that part in discs: its width and height, and its middle from the disc's.
 */
function composeLook(parts) {
  const { art, placement, shape } = parts;
  const ringed = parts.ringed !== false;
  const natural = Math.min(art.width, art.height) / placement.zoom;
  const discPx = Math.max(MIN_DISC, Math.min(natural, (parts.maxSide || LOOK_SIDE) / STAGE));
  const stage = stageOf(art, placement, discPx);
  const mask = canvasOf(stage.width, stage.height);
  if (!shape) {
    // No cutout: nothing rises over a ring, and the mask stays empty
  } else if (isBrush(shape)) paintStrokes(mask.context, shape.strokes, stage.width, stage.height);
  else {
    tracePath(mask.context, shape, 0, 0, stage.width, stage.height);
    mask.context.fillStyle = '#000';
    mask.context.fill();
  }
  const over = canvasOf(stage.width, stage.height);
  over.context.drawImage(mask.canvas, 0, 0);
  over.context.globalCompositeOperation = 'source-in';
  over.context.drawImage(stage, 0, 0);
  const shown = visibleBox(over.canvas, discPx) || { left: 0, right: 0, top: 0, bottom: 0 };
  // Without a ring Atlas cuts the art by nothing, so the picture is cut here: the disc, and what the cutout lets out of it
  let whole = stage;
  if (!ringed) {
    const cut = canvasOf(stage.width, stage.height);
    cut.context.beginPath();
    cut.context.arc(stage.width / 2, stage.height / 2, discPx / 2, 0, Math.PI * 2);
    cut.context.fill();
    cut.context.globalCompositeOperation = 'source-in';
    cut.context.drawImage(stage, 0, 0);
    cut.context.globalCompositeOperation = 'source-over';
    cut.context.drawImage(over.canvas, 0, 0);
    whole = cut.canvas;
  }
  const reach = ringed ? DISC_REACH : 0.5;
  const px = (discs) => Math.round((discs + STAGE / 2) * discPx);
  const left = px(Math.max(-STAGE / 2, Math.min(-reach, shown.left)));
  const top = px(Math.max(-STAGE / 2, Math.min(-reach, shown.top)));
  const width = px(Math.min(STAGE / 2, Math.max(reach, shown.right))) - left;
  const height = px(Math.min(STAGE / 2, Math.max(reach, shown.bottom))) - top;
  const part = (picture) => {
    const cut = canvasOf(width, height);
    cut.context.drawImage(picture, -left, -top);
    return cut.canvas;
  };
  const box = { width: width / discPx, height: height / discPx, x: (left + width / 2) / discPx - STAGE / 2, y: (top + height / 2) / discPx - STAGE / 2 };
  return { art: part(whole), mask: ringed && shape ? part(mask.canvas) : null, box };
}

/** The art alone on its stage, as a picture the cutout editor draws on. */
function stagePicture(art, placement, side) {
  return stageOf(art, placement, side / STAGE);
}

function blobOf(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be written'))), type, quality));
}

module.exports = { MAX_SIDE, canvasOf, pixelsOf, tintedFrame, composeToken, composeLook, stagePicture, visibleBox, blobOf };
