import { describe, expect, it } from 'vitest';
import removal from '../../src/backgroundRemoval.js';
import brush from '../../src/brushMask.js';
import frames from '../../src/frameMeasure.js';
import recipes from '../../src/recipe.js';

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

describe('the brush that corrects background removal', () => {
  const at = (x: number, y: number): number[] => [x / (SIDE - 1), y / (SIDE - 1)];
  const dab = (mode: string, x: number, y: number, size = 0.1): { mode: string; size: number; points: number[] } => ({ mode, size, points: at(x, y) });
  const line = (mode: string, from: number[], to: number[], size = 0.1): { mode: string; size: number; points: number[] } => ({ mode, size, points: [...at(from[0]!, from[1]!), ...at(to[0]!, to[1]!)] });
  /** The red figure on white, with a pale shield that reaches from the figure out into the background. */
  const inShield = (x: number, y: number): boolean => x >= 44 && x <= 58 && y >= 28 && y <= 36;
  const withShield = picture((x, y) => (inShield(x, y) && !inFigure(x, y) ? [250, 250, 250, 255] : inFigure(x, y) ? [180, 30, 30, 255] : [255, 255, 255, 255]));

  it('reads strokes back held to what a brush can paint, and leaves out what is none', () => {
    const read = brush.readStrokes([
      { mode: 'keep', size: 9, points: [0.5, 0.5, 2, -1] },
      { mode: 'remove', size: 0.05, points: [0.123456, 0.9] },
      { mode: 'erase', size: 0.05, points: [0.1, 0.1] },
      { mode: 'keep', size: 0.05, points: [0.1] },
      { mode: 'keep', size: 0.05, points: [0.1, 'x'] },
      null,
    ]);
    expect(read).toEqual([{ mode: 'keep', size: brush.MAX_SIZE, points: [0.5, 0.5, 1, 0] }, { mode: 'remove', size: 0.05, points: [0.1235, 0.9] }]);
    expect(brush.readStrokes('nothing')).toEqual([]);
    expect(brush.readStrokes(Array.from({ length: 500 }, () => dab('keep', 5, 5)))).toHaveLength(brush.MAX_STROKES);
  });

  it('keeps of a pointer\'s many points only those that add to the stroke, the first and the last always', () => {
    const crawl: number[] = [];
    for (let step = 0; step <= 1000; step++) crawl.push(0.1 + step * 0.0001, 0.5);
    const stroke = brush.strokeOf('keep', 0.08, crawl)!;
    expect(stroke.points.length / 2).toBeLessThan(12);
    expect(stroke.points.slice(0, 2)).toEqual([0.1, 0.5]);
    expect(stroke.points.slice(-2)).toEqual([0.2, 0.5]);
    const long: number[] = [];
    for (let step = 0; step < 5000; step++) long.push(step % 2, (step * 37 % 100) / 100);
    expect(brush.strokeOf('remove', 0.01, long)!.points.length / 2).toBe(brush.MAX_POINTS);
    expect(brush.strokeOf('keep', 0.05, [0.3, 0.3])).toEqual({ mode: 'keep', size: 0.05, points: [0.3, 0.3] });
  });

  it('paints strokes into a mask as wide as the brush, a later stroke over an earlier one', () => {
    expect(brush.maskOf([], SIDE, SIDE)).toBeNull();
    const mask = brush.maskOf([line('keep', [10, 32], [50, 32], 0.125), dab('remove', 30, 32, 0.0625)], SIDE, SIDE)!;
    const maskAt = (x: number, y: number): number => mask[y * SIDE + x]!;
    expect([maskAt(10, 32), maskAt(50, 32), maskAt(20, 35), maskAt(20, 29)]).toEqual([brush.KEEP, brush.KEEP, brush.KEEP, brush.KEEP]);
    expect([maskAt(20, 38), maskAt(20, 26), maskAt(56, 32)]).toEqual([0, 0, 0]);
    expect([maskAt(30, 32), maskAt(31, 33), maskAt(34, 32)]).toEqual([brush.REMOVE, brush.REMOVE, brush.KEEP]);
  });

  it('fills what the keep strokes close in, and leaves the outside and an open outline alone', () => {
    const maskAt = (mask: Uint8Array, x: number, y: number): number => mask[y * SIDE + x]!;
    // A square outline that comes round to itself, with a dab of remove inside it
    const square = [line('keep', [20, 20], [44, 20], 0.05), line('keep', [44, 20], [44, 44], 0.05), line('keep', [44, 44], [20, 44], 0.05), line('keep', [20, 44], [20, 20], 0.05)];
    const closed = brush.maskOf([...square, dab('remove', 32, 32, 0.08)], SIDE, SIDE, true)!;
    expect([maskAt(closed, 26, 26), maskAt(closed, 38, 38), maskAt(closed, 32, 32)]).toEqual([brush.KEEP, brush.KEEP, brush.REMOVE]);
    expect([maskAt(closed, 5, 5), maskAt(closed, 55, 32)]).toEqual([0, 0]);
    // The same outline with a side missing is open, and so is every outline while the fill is off
    expect(maskAt(brush.maskOf(square.slice(0, 3), SIDE, SIDE, true)!, 32, 32)).toBe(0);
    expect(maskAt(brush.maskOf(square, SIDE, SIDE)!, 32, 32)).toBe(0);
    // An outline that starts and ends on the picture's lower edge closes with that edge, as around a figure cut off at the waist
    const arch = brush.maskOf([line('keep', [20, 63], [20, 24], 0.05), line('keep', [20, 24], [44, 24], 0.05), line('keep', [44, 24], [44, 63], 0.05)], SIDE, SIDE, true)!;
    expect([maskAt(arch, 32, 40), maskAt(arch, 32, 62), maskAt(arch, 5, 40), maskAt(arch, 32, 5)]).toEqual([brush.KEEP, brush.KEEP, 0, 0]);
    // A stroke from side to side parts the picture in two halves, neither of which is closed in
    const across = brush.maskOf([line('keep', [0, 32], [63, 32], 0.05)], SIDE, SIDE, true)!;
    expect([maskAt(across, 32, 10), maskAt(across, 32, 54)]).toEqual([0, 0]);
  });

  it('keeps a pale part of the figure that removal would take, and still clears the background around it', () => {
    const plain = removal.removeBackground(withShield, SIDE, SIDE, 24);
    expect(alphaAt(plain, 54, 32)).toBe(0);
    const mask = brush.maskOf([line('keep', [50, 32], [58, 32], 0.2)], SIDE, SIDE);
    const kept = removal.removeBackground(withShield, SIDE, SIDE, 24, false, mask);
    expect([alphaAt(kept, 54, 32), alphaAt(kept, 57, 29), alphaAt(kept, 46, 35)]).toEqual([255, 255, 255]);
    expect([alphaAt(kept, 2, 2), alphaAt(kept, 54, 50), alphaAt(kept, 54, 14), alphaAt(kept, 62, 46)]).toEqual([0, 0, 0, 0]);
    expect(alphaAt(kept, 32, 44)).toBe(255);
  });

  it('stops removal at a keep stroke as at a wall', () => {
    // A white corridor leads from the border into a white room inside the figure
    const room = picture((x, y) => {
      const corridor = x >= 30 && x <= 34 && y < 27;
      const inside = Math.hypot(x - 32, y - 34) < 10;
      return Math.hypot(x - 32, y - 32) < 28 && !corridor && !inside ? [180, 30, 30, 255] : [255, 255, 255, 255];
    });
    expect(alphaAt(removal.removeBackground(room, SIDE, SIDE, 24), 32, 36)).toBe(0);
    const walled = removal.removeBackground(room, SIDE, SIDE, 24, false, brush.maskOf([line('keep', [28, 20], [36, 20], 0.06)], SIDE, SIDE));
    expect([alphaAt(walled, 32, 36), alphaAt(walled, 32, 20)]).toEqual([255, 255]);
    expect([alphaAt(walled, 32, 10), alphaAt(walled, 2, 2)]).toEqual([0, 0]);
  });

  it('clears a closed-in patch from one dab of remove, and nothing of the figure around it', () => {
    const hollow = picture((x, y) => (Math.hypot(x - 32, y - 32) < 28 && Math.hypot(x - 32, y - 40) >= 9 ? [180, 30, 30, 255] : [255, 255, 255, 255]));
    const cleared = removal.removeBackground(hollow, SIDE, SIDE, 24, false, brush.maskOf([dab('remove', 32, 40, 0.05)], SIDE, SIDE));
    expect([alphaAt(cleared, 32, 40), alphaAt(cleared, 32, 46), alphaAt(cleared, 27, 38)]).toEqual([0, 0, 0]);
    expect([alphaAt(cleared, 32, 20), alphaAt(cleared, 20, 30), alphaAt(cleared, 44, 44)]).toEqual([255, 255, 255]);
  });

  it('takes exactly what is painted where a picture has no background to read', () => {
    const busy = picture((x, y) => [(x * 53 + y * 101) % 256, (x * 17 + y * 29) % 256, (x * 89 + y * 7) % 256, 255]);
    expect(removal.fitBackground(busy, SIDE, SIDE)).toBeNull();
    const mask = brush.maskOf([dab('remove', 20, 20, 0.2)], SIDE, SIDE)!;
    const cleared = removal.removeBackground(busy, SIDE, SIDE, 24, false, mask);
    for (let index = 0; index < mask.length; index++) expect(cleared[index * 4 + 3]).toBe(mask[index] === brush.REMOVE ? 0 : 255);
  });

  it('takes any background off by hand: all that is not kept once something is, and else only what is painted away', () => {
    // A picture of stripes, which is no background removal can read
    const busy = new Uint8ClampedArray(SIDE * SIDE * 4);
    for (let at = 0; at < SIDE * SIDE; at++) busy.set((at % SIDE) % 8 < 4 ? [200, 30, 30, 255] : [30, 30, 200, 255], at * 4);
    const alpha = (pixels: Uint8ClampedArray, x: number, y: number): number => pixels[(y * SIDE + x) * 4 + 3]!;
    const middle = Math.floor(SIDE / 2);
    expect(removal.removeBackground(busy, SIDE, SIDE, 24, false, null, true)).toEqual(busy);
    const away = removal.removeBackground(busy, SIDE, SIDE, 24, false, brush.maskOf([{ mode: 'remove', size: 0.2, points: [0.5, 0.5] }], SIDE, SIDE, false), true);
    expect(alpha(away, middle, middle)).toBe(0);
    expect(alpha(away, 2, 2)).toBe(255);
    const kept = removal.removeBackground(busy, SIDE, SIDE, 24, false, brush.maskOf([{ mode: 'keep', size: 0.3, points: [0.5, 0.5] }, { mode: 'remove', size: 0.05, points: [0.5, 0.5] }], SIDE, SIDE, false), true);
    expect(alpha(kept, middle + 6, middle)).toBe(255);
    expect(alpha(kept, middle, middle)).toBe(0);
    expect(alpha(kept, 2, 2)).toBe(0);
    expect(alpha(kept, SIDE - 3, middle)).toBe(0);
    // Where a background is found, a keep stroke takes nothing else away
    expect(alpha(removal.removeBackground(busy, SIDE, SIDE, 24, false, brush.maskOf([{ mode: 'keep', size: 0.3, points: [0.5, 0.5] }], SIDE, SIDE, false), false), 2, 2)).toBe(255);
  });

  it('belongs to the token\'s recipe, and a recipe from before the brush has none', () => {
    const base = { source: 'ATM/sources/orc.png', name: 'Orc' };
    const stroke = { mode: 'keep', size: 0.06, points: [0.2, 0.3, 0.4, 0.5] };
    expect(recipes.readRecipe({ ...base, removeBackground: { tolerance: 30, enclosed: true, strokes: [stroke, { mode: 'nonsense' }] } })!.removeBackground).toEqual({ tolerance: 30, enclosed: true, fill: false, byHand: false, strokes: [stroke] });
    expect(recipes.readRecipe({ ...base, removeBackground: { tolerance: 30 } })!.removeBackground).toEqual({ tolerance: 30, enclosed: false, fill: false, byHand: false, strokes: [] });
    // A picture with no plain background to find has the brush alone
    expect(recipes.readRecipe({ ...base, removeBackground: { byHand: true, strokes: [{ ...stroke, mode: 'remove' }] } })!.removeBackground).toMatchObject({ byHand: true, strokes: [{ mode: 'remove' }] });
    expect(recipes.readRecipe(base)!.removeBackground).toBeNull();
    expect(recipes.isPlain(recipes.readRecipe({ ...base, removeBackground: { strokes: [stroke] } })!)).toBe(false);
  });
});
