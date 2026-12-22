import { describe, expect, it } from 'vitest';
import library from '../../src/libraryModel.js';
import packs from '../../src/packModel.js';

// Advanced Token Manager's packs: frames and backdrops in one file to hand on.

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const picture = (start: number[], length = 40): Uint8Array => Uint8Array.from({ length }, (_, at) => start[at] ?? (at * 7) % 256);
const oak = { id: 'frame-1', name: 'Oak Wreath', file: 'oak.png', tags: ['nature', 'wood'], star: true, tint: true, opening: 0.8 };
const cave = { id: 'backdrop-1', name: 'Cave', file: 'cave.jpg', tags: ['dark'], star: false };

function built(): string {
  return packs.buildPack({ name: '  Forest   set ', author: 'Ryan', licence: 'CC BY 4.0', notes: '' }, [
    { kind: 'frame', entry: oak, data: picture(PNG) },
    { kind: 'backdrop', entry: cave, data: picture([0xff, 0xd8, 0xff, 0xe0]).buffer },
  ]);
}

describe('a pack of frames and backdrops', () => {
  it('carries bytes through base64 unchanged, also where a picture is longer than one piece', () => {
    const bytes = picture(PNG, 3 * 8192 * 2 + 5);
    expect(packs.fromBase64(packs.toBase64(bytes))).toEqual(bytes);
    expect(packs.fromBase64('not base64!')).toBeNull();
    expect(packs.fromBase64('')).toBeNull();
  });

  it('tells a picture by its first bytes', () => {
    expect(packs.pictureKind(picture(PNG))).toBe('png');
    expect(packs.pictureKind(picture([0xff, 0xd8, 0xff]))).toBe('jpg');
    expect(packs.pictureKind(picture([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
    expect(packs.pictureKind(picture([0x3c, 0x73, 0x76, 0x67]))).toBeNull();
    expect(packs.pictureKind(Uint8Array.from(PNG))).toBeNull();
  });

  it('is read back as it was built, without the maker\'s stars', () => {
    const { pack, left } = packs.readPack(built());
    expect(left).toBe(0);
    expect(pack).toMatchObject({ name: 'Forest set', author: 'Ryan', licence: 'CC BY 4.0', notes: '' });
    expect(pack.items).toHaveLength(2);
    expect(pack.items[0]).toMatchObject({ kind: 'frame', name: 'Oak Wreath', tags: ['nature', 'wood'], tint: true, opening: 0.8, extension: 'png' });
    expect(pack.items[0].bytes).toEqual(picture(PNG));
    expect(pack.items[1]).toMatchObject({ kind: 'backdrop', name: 'Cave', tags: ['dark'], extension: 'jpg' });
    expect(pack.items[1]).not.toHaveProperty('opening');
    expect(built()).not.toContain('star');
  });

  it('leaves out what is no picture, and believes the bytes over what the pack says', () => {
    const value = JSON.parse(built());
    value.items.push({ kind: 'frame', name: 'A script', data: packs.toBase64(picture([0x3c, 0x73, 0x63, 0x72])) });
    value.items.push({ kind: 'token', name: 'No such kind', data: value.items[0].data });
    value.items.push({ kind: 'backdrop', name: 'No data' });
    value.items[1].extension = 'exe';
    value.items[0].opening = 7;
    const { pack, left } = packs.readPack(JSON.stringify(value));
    expect(left).toBe(3);
    expect(pack.items.map((item: { extension: string }) => item.extension)).toEqual(['png', 'jpg']);
    expect(pack.items[0].opening).toBeLessThanOrEqual(1);
  });

  it('says in words why a file is no pack', () => {
    expect(packs.readPack('{').error).toContain('not an ATM pack');
    expect(packs.readPack('{"items":[]}').error).toContain('not an ATM pack');
    expect(packs.readPack(JSON.stringify({ atmPack: packs.VERSION + 1, items: [] })).error).toContain('newer ATM');
    expect(packs.readPack(JSON.stringify({ atmPack: 1, items: [{ kind: 'frame', data: 'AAAA' }] })).error).toContain('no picture');
    expect(packs.readPack(JSON.stringify({ atmPack: 1, items: Array.from({ length: packs.MOST_ITEMS + 1 }, () => ({})) })).error).toContain(String(packs.MOST_ITEMS));
  });

  it('names its file safely', () => {
    expect(packs.fileName('Forest set')).toBe('Forest set.atmpack');
    expect(packs.fileName('../a/b:c?')).toBe('abc.atmpack');
    expect(packs.fileName('  ')).toBe('pack.atmpack');
  });

  it('enters a library with the pack\'s name as a tag and its maker kept, and is known there the next time', () => {
    const { pack } = packs.readPack(built());
    const facts = packs.entryFacts(pack, pack.items[0]);
    expect(facts).toMatchObject({ name: 'Oak Wreath', tags: ['nature', 'wood', 'forest set'], pack: 'Forest set', credit: 'Ryan · CC BY 4.0', tint: true, opening: 0.8 });
    expect(packs.entryFacts(pack, pack.items[0], ' Mine, wood ,').tags).toEqual(['nature', 'wood', 'mine', 'forest set']);
    const kept = library.readLibrary([{ ...facts, id: 'frame-9', file: 'oak_1.png' }], 'frame');
    expect(kept[0]).toMatchObject({ pack: 'Forest set', credit: 'Ryan · CC BY 4.0', star: false });
    expect(packs.has(kept, pack, pack.items[0])).toBe(true);
    expect(packs.has(kept, { ...pack, name: 'Another' }, pack.items[0])).toBe(false);
    expect(packs.has(library.readLibrary([oak], 'frame'), pack, pack.items[0])).toBe(false);
  });

  it('gives a size in words', () => {
    expect(packs.sizeText(300)).toBe('1 KB');
    expect(packs.sizeText(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});
