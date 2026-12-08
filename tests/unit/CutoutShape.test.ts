import { describe, expect, it } from 'vitest';
import shape from '../../src/cutoutShape.js';

// The visible area Advanced Token Manager lets a user draw over a cutout token's art.

describe('a cutout token\'s visible area', () => {
  it('starts as the part of the art the token shows without one: its whole width, down to the reach', () => {
    const start = shape.defaultShape(0.4);
    expect(start).toHaveLength(8);
    expect(shape.contains(start, 0.5, 0.39)).toBe(true);
    expect(shape.contains(start, 0.02, 0.01)).toBe(true);
    expect(shape.contains(start, 0.5, 0.41)).toBe(false);
  });

  it('reads a stored shape, holds its corners inside the art and refuses what is none', () => {
    expect(shape.readShape([[0.1, 0.2], [1.4, 0.2], [0.5, -3]])).toEqual([[0.1, 0.2], [1, 0.2], [0.5, 0]]);
    expect(shape.readShape([[0, 0], [1, 1]])).toBeNull();
    expect(shape.readShape([[0, 0], [1, 1], [0, Number.NaN]])).toBeNull();
    expect(shape.readShape([[0, 0], [1, 1], [0, 1, 2]])).toBeNull();
    expect(shape.readShape({ points: [] })).toBeNull();
    expect(shape.readShape(Array.from({ length: shape.MAX_POINTS + 1 }, () => [0, 0]))).toBeNull();
  });

  it('puts a new corner on the side nearest to where it was asked for', () => {
    const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const onRight = shape.insertPoint(square, 0.95, 0.5);
    expect(onRight.index).toBe(2);
    expect(onRight.points).toEqual([[0, 0], [1, 0], [0.95, 0.5], [1, 1], [0, 1]]);
    const onClosingSide = shape.insertPoint(square, 0.05, 0.5);
    expect(onClosingSide.index).toBe(4);
    expect(onClosingSide.points[4]).toEqual([0.05, 0.5]);
  });

  it('takes no more corners than it can store', () => {
    const full = Array.from({ length: shape.MAX_POINTS }, (_, at) => [at / shape.MAX_POINTS, at % 2]);
    const refused = shape.insertPoint(full, 0.5, 0.5);
    expect(refused.index).toBe(-1);
    expect(refused.points).toBe(full);
  });

  it('keeps three corners however many are removed', () => {
    const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const triangle = shape.removePoint(square, 1);
    expect(triangle).toEqual([[0, 0], [1, 1], [0, 1]]);
    expect(shape.removePoint(triangle, 0)).toBe(triangle);
  });

  it('moves a corner, and the whole shape, only as far as the art goes', () => {
    const square = [[0.2, 0.2], [0.6, 0.2], [0.6, 0.6], [0.2, 0.6]];
    expect(shape.movePoint(square, 2, 1.3, 0.7)[2]).toEqual([1, 0.7]);
    expect(shape.moveShape(square, 0.9, -0.1)).toEqual([[0.6, 0.1], [1, 0.1], [1, 0.5], [0.6, 0.5]]);
    expect(shape.moveShape(square, -0.5, 0.9)).toEqual([[0, 0.6], [0.4, 0.6], [0.4, 1], [0, 1]]);
  });

  it('says what lies inside a shape that folds in on itself', () => {
    const notch = [[0, 0], [1, 0], [1, 1], [0.5, 0.2], [0, 1]];
    expect(shape.contains(notch, 0.5, 0.1)).toBe(true);
    expect(shape.contains(notch, 0.5, 0.6)).toBe(false);
    expect(shape.contains(notch, 0.9, 0.6)).toBe(true);
  });

  it('tells two shapes apart, and a shape from none', () => {
    const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
    expect(shape.sameShape(square, square.map((point) => [...point]))).toBe(true);
    expect(shape.sameShape(square, shape.movePoint(square, 0, 0.1, 0))).toBe(false);
    expect(shape.sameShape(square, null)).toBe(false);
    expect(shape.sameShape(null, null)).toBe(true);
  });
});
