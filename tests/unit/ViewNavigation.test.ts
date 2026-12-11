import { describe, expect, it } from 'vitest';
import navigation from '../../src/viewNavigation.js';

const { isNotch, wheelZoom } = navigation;
const wheel = (event: Partial<WheelEvent> & { wheelDeltaY?: number; wheelDeltaX?: number }) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...event });

describe('telling a mouse wheel from a touchpad', () => {
  it('takes a notch of a mouse wheel for a zoom: up zooms in, down zooms out', () => {
    // Chromium on macOS: a notch is a few pixels, and 120 in the legacy wheelDelta
    expect(isNotch(wheel({ deltaY: -4, wheelDeltaY: 120 }))).toBe(true);
    expect(wheelZoom(wheel({ deltaY: -4, wheelDeltaY: 120 }))).toBe(0.25);
    expect(wheelZoom(wheel({ deltaY: 100, wheelDeltaY: -120 }))).toBe(-0.25);
    // A wheel that reports lines
    expect(wheelZoom(wheel({ deltaY: 3, deltaMode: 1 }))).toBe(-0.25);
  });

  it('leaves two fingers on a touchpad to move the view', () => {
    expect(isNotch(wheel({ deltaY: 40, wheelDeltaY: -120 }))).toBe(false);
    expect(wheelZoom(wheel({ deltaY: 40, wheelDeltaY: -120 }))).toBeNull();
    expect(wheelZoom(wheel({ deltaX: 7, deltaY: 2, wheelDeltaX: -21, wheelDeltaY: -6 }))).toBeNull();
  });

  it('takes a pinch, which arrives with Ctrl held, for a zoom by how far the fingers moved', () => {
    expect(wheelZoom(wheel({ deltaY: -10, wheelDeltaY: 30, ctrlKey: true }))).toBeCloseTo(0.1);
    expect(wheelZoom(wheel({ deltaY: 25, wheelDeltaY: -75, ctrlKey: true }))).toBeCloseTo(-0.25);
  });

  it('never zooms further than one doubling for one event', () => {
    expect(wheelZoom(wheel({ deltaY: -900, wheelDeltaY: 1200 }))).toBe(1);
    expect(wheelZoom(wheel({ deltaY: 400, wheelDeltaY: -1200, ctrlKey: true }))).toBe(-1);
  });
});
