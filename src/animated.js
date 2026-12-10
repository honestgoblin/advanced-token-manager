/*
 * Whether a picture's bytes hold more than one frame: an animated GIF, PNG (APNG) or WebP. Such a
 * picture is kept byte for byte, as Atlas keeps it, since drawing it anew would leave one frame.
 * The kind is read from the bytes, not from the file's name. No Obsidian and no DOM here.
 */

const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));

/** A GIF's frames are its image blocks; the walk stops at the second. */
function gifFrames(bytes) {
  let at = 13;
  if (bytes[10] & 0x80) at += 3 * (2 ** ((bytes[10] & 0x07) + 1));
  const skipSubBlocks = () => {
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1;
    at += 1;
  };
  let frames = 0;
  while (at < bytes.length && frames < 2) {
    const block = bytes[at];
    if (block === 0x2c) {
      frames += 1;
      const packed = bytes[at + 9];
      at += 10;
      if (packed & 0x80) at += 3 * (2 ** ((packed & 0x07) + 1));
      at += 1;
      skipSubBlocks();
    } else if (block === 0x21) {
      at += 2;
      skipSubBlocks();
    } else {
      break;
    }
  }
  return frames;
}

/** An animated PNG states so in an `acTL` chunk before its first picture data. */
function pngAnimated(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  while (at + 8 <= bytes.length) {
    const type = ascii(bytes, at + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    at += 12 + view.getUint32(at);
  }
  return false;
}

/** An animated WebP is an extended one (`VP8X`) with the animation flag set. */
function webpAnimated(bytes) {
  return ascii(bytes, 12, 4) === 'VP8X' && (bytes[20] & 0x02) !== 0;
}

function isAnimated(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 21) return false;
  try {
    const head = ascii(bytes, 0, 6);
    if (head === 'GIF87a' || head === 'GIF89a') return gifFrames(bytes) > 1;
    if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return pngAnimated(bytes);
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return webpAnimated(bytes);
  } catch {
    return false;
  }
  return false;
}

module.exports = { isAnimated };
