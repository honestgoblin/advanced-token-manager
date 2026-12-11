import { describe, expect, it } from 'vitest';
import animated from '../../src/animated.js';
import convert from '../../src/convertArt.js';
import window from '../../src/convertWindow.js';

// Converting still token art to WebP: which pictures are stills, which a collection's conversion
// touches, and how large a converted picture may be.

const text = (value: string): number[] => [...value].map((letter) => letter.charCodeAt(0));
const u32 = (value: number): number[] => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

/** A GIF of `frames` one-pixel pictures, each behind a graphic control block as animations have them. */
function gif(frames: number): Uint8Array {
  const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 0x01, 0];
  return new Uint8Array([...text('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, ...Array.from({ length: frames }, () => frame).flat(), 0x3b]);
}

/** A PNG's chunks as they follow its signature; no picture data is needed to tell what it is. */
function png(chunks: string[]): Uint8Array {
  return new Uint8Array([0x89, ...text('PNG'), 13, 10, 26, 10, ...chunks.flatMap((type) => [...u32(8), ...text(type), ...new Array(8).fill(0), ...u32(0)])]);
}

function webp(first: string, flags: number): Uint8Array {
  return new Uint8Array([...text('RIFF'), 0, 0, 0, 0, ...text('WEBP'), ...text(first), 10, 0, 0, 0, flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
}

describe('a picture\'s bytes', () => {
  it('tell a GIF of one frame from an animation', () => {
    expect(animated.isAnimated(gif(1))).toBe(false);
    expect(animated.isAnimated(gif(2))).toBe(true);
    expect(animated.isAnimated(gif(5).buffer)).toBe(true);
  });

  it('tell an animated PNG by the chunk that comes before its picture', () => {
    expect(animated.isAnimated(png(['IHDR', 'IDAT', 'IEND']))).toBe(false);
    expect(animated.isAnimated(png(['IHDR', 'acTL', 'IDAT', 'IEND']))).toBe(true);
    expect(animated.isAnimated(png(['IHDR', 'IDAT', 'acTL']))).toBe(false);
  });

  it('tell an animated WebP by its flag', () => {
    expect(animated.isAnimated(webp('VP8X', 0x02))).toBe(true);
    expect(animated.isAnimated(webp('VP8X', 0x10))).toBe(false);
    expect(animated.isAnimated(webp('VP8 ', 0x02))).toBe(false);
  });

  it('are no animation when they are cut short or no picture at all', () => {
    expect(animated.isAnimated(gif(2).subarray(0, 20))).toBe(false);
    expect(animated.isAnimated(new Uint8Array(64))).toBe(false);
    expect(animated.isAnimated(new Uint8Array(text('GIF89a')))).toBe(false);
  });
});

describe('converting a collection\'s art', () => {
  const tokens = [
    { collection: 'QA', name: 'Orc', imagePath: 'atlas-vtt/assets/Orc.png' },
    { collection: 'QA', name: 'Orc Chief', imagePath: 'atlas-vtt/assets/Orc.png' },
    { collection: 'QA', name: 'Elf', imagePath: 'atlas-vtt/collections/QA/tokens/Elves/Elf.JPG' },
    { collection: 'QA', name: 'Imp', imagePath: 'atlas-vtt/assets/Imp.webp' },
    { collection: 'QA', name: 'Wisp', imagePath: 'atlas-vtt/assets/Wisp.webm' },
    { collection: 'QA', name: 'Hero', imagePath: 'Campaign/Art/hero.png' },
    { collection: 'Other', name: 'Bat', imagePath: 'atlas-vtt/assets/Bat.png' },
  ];

  it('touches each still of the collection once, and none outside Atlas\' folders or of another collection', () => {
    expect(convert.plan(tokens, 'QA')).toEqual({
      pictures: [{ path: 'atlas-vtt/assets/Orc.png', names: ['Orc', 'Orc Chief'] }, { path: 'atlas-vtt/collections/QA/tokens/Elves/Elf.JPG', names: ['Elf'] }],
      outside: ['Campaign/Art/hero.png'],
    });
    expect(convert.plan(tokens, 'Empty')).toEqual({ pictures: [], outside: [] });
  });

  it('holds a picture to ATM\'s largest token and never enlarges one', () => {
    expect(convert.MAX_SIDE).toBe(1024);
    expect(convert.QUALITY).toBe(0.85);
    expect(convert.fit(4000, 2000)).toEqual({ width: 1024, height: 512 });
    expect(convert.fit(900, 3600)).toEqual({ width: 256, height: 1024 });
    expect(convert.fit(300, 200)).toEqual({ width: 300, height: 200 });
  });

  it('states sizes as people read them', () => {
    expect(window.sizeText(2_516_582)).toBe('2.4 MB');
    expect(window.sizeText(348_160)).toBe('340 KB');
    expect(window.sizeText(10)).toBe('1 KB');
  });
});
