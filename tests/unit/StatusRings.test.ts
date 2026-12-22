import { describe, expect, it } from 'vitest';
import model from '../../src/statusRingModel.js';

// Advanced Token Manager's status rings (experimental): which token wears a ring of which color,
// and what is kept of that in the plugin's data.

describe('a status ring\'s color', () => {
  it('is read as #rrggbb in small letters, a short one spelled out, and anything else is none', () => {
    expect(model.readColor('#E5484D')).toBe('#e5484d');
    expect(model.readColor(' #fa0 ')).toBe('#ffaa00');
    for (const wrong of ['red', '#12345', '#gggggg', 'rgb(1,2,3)', '', 7, null, undefined]) expect(model.readColor(wrong)).toBeNull();
  });

  it('is offered in colors that are each a color, with no two alike', () => {
    for (const { name, color } of model.COLORS) {
      expect(name).not.toBe('');
      expect(model.readColor(color)).toBe(color);
    }
    expect(new Set(model.COLORS.map((each) => each.color)).size).toBe(model.COLORS.length);
  });
});

describe('the status rings of the tokens on a map', () => {
  it('are given to several tokens at once, changed, and taken off, without touching what was there', () => {
    const none = {};
    const two = model.withRing(none, ['a', 'b'], '#E5484D');
    expect(none).toEqual({});
    expect(two).toEqual({ a: '#e5484d', b: '#e5484d' });
    const changed = model.withRing(two, ['a'], '#3e63dd');
    expect(changed).toEqual({ b: '#e5484d', a: '#3e63dd' });
    expect(model.withRing(changed, ['b', 'never-ringed'], null)).toEqual({ a: '#3e63dd' });
    // No color at all takes the ring off, as "No ring" does
    expect(model.withRing(changed, ['a'], 'red')).toEqual({ b: '#e5484d' });
    expect(model.withRing(none, ['', 7 as unknown as string], '#ffffff')).toEqual({});
  });

  it('tell a token\'s ring, and the one ring several tokens share', () => {
    const rings = model.withRing(model.withRing({}, ['a', 'b'], '#e5484d'), ['c'], '#3e63dd');
    expect(model.ringOf(rings, 'a')).toBe('#e5484d');
    expect(model.ringOf(rings, 'd')).toBeNull();
    expect(model.ringOf(rings, undefined)).toBeNull();
    // A name every object inherits is no token's id
    expect(model.ringOf(rings, 'constructor')).toBeNull();
    expect(model.ringOf(rings, '__proto__')).toBeNull();
    expect(model.sharedRing(rings, ['a', 'b'])).toBe('#e5484d');
    expect(model.sharedRing(rings, ['a', 'c'])).toBeNull();
    expect(model.sharedRing(rings, ['a', 'd'])).toBeNull();
    expect(model.sharedRing(rings, ['d'])).toBeNull();
  });

  it('are read back from the plugin\'s data with anything unusable left out', () => {
    expect(model.readRings({ a: '#E5484D', b: 'red', c: 5, d: '#abc' })).toEqual({ a: '#e5484d', d: '#aabbcc' });
    for (const wrong of [null, undefined, 'rings', 7, ['#e5484d']]) expect(model.readRings(wrong)).toEqual({});
  });

  it('are held to a number, and the ones set longest ago give way', () => {
    let rings = {};
    const ids = Array.from({ length: model.MAX_KEPT + 5 }, (_, index) => `token-${index}`);
    rings = model.withRing(rings, ids, '#e5484d');
    expect(Object.keys(rings)).toHaveLength(model.MAX_KEPT);
    expect(model.ringOf(rings, 'token-0')).toBeNull();
    expect(model.ringOf(rings, `token-${model.MAX_KEPT + 4}`)).toBe('#e5484d');
    // A ring set again is the newest, and outlasts the others
    rings = model.withRing(rings, ['token-5'], '#3e63dd');
    rings = model.withRing(rings, ['new-1', 'new-2'], '#30a46c');
    expect(model.ringOf(rings, 'token-5')).toBe('#3e63dd');
    expect(model.ringOf(rings, 'token-6')).toBeNull();
  });

  it('have a picture whose band lies outside Atlas\' ring, with a dark line on both sides', () => {
    expect(model.SPAN).toBeGreaterThan(1);
    // The band's inner edge is where Atlas' ring ends: half a ring's diameter from the middle
    expect(0.5 - model.BAND).toBeCloseTo(0.5 / model.SPAN, 10);
    expect(model.EDGE * 2).toBeLessThan(model.BAND);
  });
});
