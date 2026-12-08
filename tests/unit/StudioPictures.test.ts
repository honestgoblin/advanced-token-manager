import { describe, expect, it } from 'vitest';
import removal from '../../src/backgroundRemoval.js';
import frames from '../../src/frameMeasure.js';

// What Advanced Token Manager reads out of pictures: a plain background to take off,
// and a frame's opening and greyness.

const SIDE = 64;

/** A picture painted pixel by pixel: `paint` answers [r, g, b, a] for a place. */
function picture(paint: (x: number, y: number) => number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) data.set(paint(x, y), (y * SIDE + x) * 4);
  return data;
}

const inFigure = (x: number, y: number): boolean => Math.hypot(x - 32, y - 32) < 18;
const inEye = (x: number, y: number): boolean => Math.hypot(x - 32, y - 28) < 4;
const alphaAt = (data: Uint8ClampedArray, x: number, y: number): number => data[(y * SIDE + x) * 4 + 3]!;

/** A red figure with a white eye, on a background that `ground` paints. */
const figureOn = (ground: (x: number, y: number) => number[]): Uint8ClampedArray =>
  picture((x, y) => (inEye(x, y) ? [255, 255, 255, 255] : inFigure(x, y) ? [180, 30, 30, 255] : ground(x, y)));

describe('taking a plain background off a picture', () => {
  const white = figureOn(() => [255, 255, 255, 255]);
  const gradient = figureOn((x, y) => [200 - x, 210 - y, 240 - x / 2, 255]);

  it('sees a white background and an even gradient as plain', () => {
    expect(removal.looksPlain(white, SIDE, SIDE)).toBe(true);
    expect(removal.looksPlain(gradient, SIDE, SIDE)).toBe(true);
  });

  it('does not offer it for a busy background or for a picture that is see-through already', () => {
    const busy = figureOn((x, y) => ((x * 7 + y * 13) % 5 < 2 ? [20, 90, 40, 255] : [230, 220, 60, 255]));
    const cutOut = figureOn(() => [0, 0, 0, 0]);
    expect(removal.looksPlain(busy, SIDE, SIDE)).toBe(false);
    expect(removal.looksPlain(cutOut, SIDE, SIDE)).toBe(false);
    expect(removal.hasTransparency(cutOut)).toBe(true);
    expect(removal.hasTransparency(white)).toBe(false);
  });

  it.each([['white', white], ['a gradient', gradient]])('clears %s around the figure and keeps the figure, its white eye too', (_name, source) => {
    const cleared = removal.removeBackground(source, SIDE, SIDE, 24);
    expect(alphaAt(cleared, 2, 2)).toBe(0);
    expect(alphaAt(cleared, 60, 40)).toBe(0);
    expect(alphaAt(cleared, 32, 44)).toBe(255);
    expect(alphaAt(cleared, 32, 28)).toBe(255);
    expect(source[3]).toBe(255);
  });

  it('reads the background past a figure that the picture\'s lower edge cuts off', () => {
    const bust = picture((x, y) => (y > 30 && x > 8 && x < 56 ? [150, 60, 40, 255] : [200 - x, 210 - y, 240 - x / 2, 255]));
    expect(removal.looksPlain(bust, SIDE, SIDE)).toBe(true);
    const cleared = removal.removeBackground(bust, SIDE, SIDE, 24);
    expect(alphaAt(cleared, 4, 60)).toBe(0);
    expect(alphaAt(cleared, 60, 4)).toBe(0);
    expect(alphaAt(cleared, 32, 50)).toBe(255);
  });

  it('clears a patch of background the figure closes in only when asked to, and never a speck', () => {
    const hollow = picture((x, y) => {
      const speck = (x === 32 || x === 33) && (y === 14 || y === 15);
      const patch = Math.hypot(x - 32, y - 40) < 9;
      return Math.hypot(x - 32, y - 32) < 28 && !patch && !speck ? [180, 30, 30, 255] : [255, 255, 255, 255];
    });
    expect(alphaAt(removal.removeBackground(hollow, SIDE, SIDE, 24), 32, 40)).toBe(255);
    const withPatches = removal.removeBackground(hollow, SIDE, SIDE, 24, true);
    expect(alphaAt(withPatches, 32, 40)).toBe(0);
    expect(alphaAt(withPatches, 32, 14)).toBe(255);
    expect(alphaAt(withPatches, 20, 30)).toBe(255);
  });
});

describe('reading a frame picture', () => {
  /** A ring between two radii, in a colour, with an ornament that reaches into the opening at the top. */
  const ring = (inner: number, color: number[]): Uint8ClampedArray => picture((x, y) => {
    const r = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
    const ornament = Math.abs(x - 32) < 3 && y < 32 && r > inner - 6;
    return (r >= inner && r <= 31) || (ornament && r <= 31) ? [...color, 255] : [0, 0, 0, 0];
  });

  it('measures the opening by the frame\'s inner edge, not by an ornament that reaches inward', () => {
    expect(frames.measureOpening(ring(24, [128, 128, 128]), SIDE, SIDE)).toBeCloseTo(24 / 32, 1);
    expect(frames.measureOpening(ring(16, [128, 128, 128]), SIDE, SIDE)).toBeCloseTo(16 / 32, 1);
  });

  it('gives a picture without a see-through middle the usual opening', () => {
    const solid = picture(() => [90, 90, 90, 255]);
    expect(frames.measureOpening(solid, SIDE, SIDE)).toBe(frames.DEFAULT_OPENING);
  });

  it('tells a grey frame, which takes a colour, from one with colours of its own', () => {
    expect(frames.isGreyscale(ring(24, [140, 140, 140]))).toBe(true);
    expect(frames.isGreyscale(ring(24, [200, 120, 40]))).toBe(false);
  });

  it('lays a colour over a grey frame as a multiplication, and leaves it alone for what is no colour', () => {
    const grey = new Uint8ClampedArray([200, 200, 200, 255]);
    expect([...frames.tint(grey, '#ff8000')]).toEqual([200, 100, 0, 255]);
    expect([...frames.tint(new Uint8ClampedArray([200, 200, 200, 255]), 'gold')]).toEqual([200, 200, 200, 255]);
  });
});
