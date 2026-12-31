import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import zip from '../../src/packZip.js';

// Advanced Token Manager's packs as a zip: frames, backdrops and tokens to hand on.

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
const picture = (start: number[], salt = 0, length = 40): Uint8Array => Uint8Array.from({ length }, (_, at) => start[at] ?? (at * 7 + salt) % 256);

const oak = { id: 'frame-1', name: 'Oak Wreath', file: 'oak.png', tags: ['nature', 'wood'], star: true, tint: true, opening: 0.8 };
const cave = { id: 'backdrop-1', name: 'Cave', file: 'cave.jpg', tags: ['dark'], star: false };
const facts = { name: '  Forest   set ', author: 'Ryan', licence: 'CC BY 4.0', notes: '' };
const goblin = {
  name: 'Goblin Scout', tags: ['Goblinoid', 'Scout'], size: 0.75, playerCharacter: false, collection: 'Mine', folder: 'Monsters/Goblins',
  source: 'ATM/sources/goblin_1_ab.png', imagePath: 'atlas-vtt/collections/Mine/tokens/Monsters/Goblins/Goblin_1.webp', tokenId: 'token-1-abc', template: 'template-1',
  removeBackground: { tolerance: 30, enclosed: true, fill: false, byHand: false, strokes: [] }, art: { zoom: 1.5, x: 0.1, y: -0.2 }, cutout: null,
  frame: { id: 'frame-1', color: '#aa3300' }, backdrop: { kind: 'image', id: 'backdrop-1' },
};
const banner = { ...goblin, name: 'Banner', tokenId: 'token-2', source: 'ATM/sources/banner.gif', imagePath: 'atlas-vtt/assets/banner.webm', folder: '', frame: { id: 'builtin:band' }, backdrop: { kind: 'color', color: '#102030' }, removeBackground: null };

function built(): Uint8Array {
  return zip.buildZip(facts, [
    { kind: 'frame', entry: oak, data: picture(PNG) },
    { kind: 'backdrop', entry: cave, data: picture(JPG).buffer },
  ], [
    { recipe: goblin, source: picture(PNG, 1), art: picture(WEBP, 2) },
    { recipe: banner, source: picture([0x47, 0x49, 0x46, 0x38], 3), art: picture(WEBM, 4) },
  ]);
}

const manifestOf = (bytes: Uint8Array) => JSON.parse(strFromU8(unzipSync(bytes)[zip.MANIFEST]));
/** The same pack with its manifest changed, and files added where asked. */
function changed(change: (manifest: any) => void, more: Record<string, Uint8Array> = {}): Uint8Array {
  const files = unzipSync(built());
  const manifest = JSON.parse(strFromU8(files[zip.MANIFEST]));
  change(manifest);
  return zipSync({ ...files, ...more, [zip.MANIFEST]: strToU8(JSON.stringify(manifest)) }, { level: 0 });
}

describe('a pack as a zip', () => {
  it('is a zip a maker can open: a manifest, and every picture a file of its own', () => {
    const bytes = built();
    expect(zip.isZip(bytes)).toBe(true);
    expect(Object.keys(unzipSync(bytes)).sort()).toEqual(['atmpack.json', 'backdrops/1.jpg', 'frames/1.png', 'tokens/1.source.png', 'tokens/1.token.webp', 'tokens/2.source.gif', 'tokens/2.token.webm']);
    const manifest = manifestOf(bytes);
    expect(manifest).toMatchObject({ atmPack: 2, name: 'Forest set', author: 'Ryan', licence: 'CC BY 4.0' });
    expect(manifest.frames[0]).toEqual({ key: 'frame-1', file: 'frames/1.png', name: 'Oak Wreath', tags: ['nature', 'wood'], tint: true, opening: 0.8 });
    expect(JSON.stringify(manifest)).not.toContain('star');
    expect(JSON.stringify(manifest)).not.toContain('template');
    expect(JSON.stringify(manifest)).not.toContain('ATM/sources');
  });

  it('is read back as it was built: pictures byte for byte, tokens with their recipes', () => {
    const { pack, left } = zip.readZip(built());
    expect(left).toBe(0);
    expect(pack).toMatchObject({ name: 'Forest set', author: 'Ryan', licence: 'CC BY 4.0', notes: '' });
    expect(pack.items.map((item: any) => [item.kind, item.key, item.name, item.extension])).toEqual([['frame', 'frame-1', 'Oak Wreath', 'png'], ['backdrop', 'backdrop-1', 'Cave', 'jpg']]);
    expect(pack.items[0]).toMatchObject({ tags: ['nature', 'wood'], tint: true, opening: 0.8 });
    expect(new Uint8Array(pack.items[0].bytes)).toEqual(picture(PNG));
    const [first, second] = pack.tokens;
    expect(first).toMatchObject({ name: 'Goblin Scout', tags: ['Goblinoid', 'Scout'], size: 0.75, playerCharacter: false, folder: 'Monsters/Goblins', art: { zoom: 1.5, x: 0.1, y: -0.2 }, removeBackground: { tolerance: 30, enclosed: true } });
    expect(first.look).toEqual({ frame: { key: 'frame-1', color: '#aa3300' }, backdrop: { key: 'backdrop-1' } });
    expect(first.source.extension).toBe('png');
    expect(first.finished.extension).toBe('webp');
    expect(new Uint8Array(first.source.bytes)).toEqual(picture(PNG, 1));
    expect(new Uint8Array(first.finished.bytes)).toEqual(picture(WEBP, 2));
    expect(second.look).toEqual({ frame: { builtIn: 'builtin:band' }, backdrop: { color: '#102030' } });
    expect([second.source.extension, second.finished.extension]).toEqual(['gif', 'webm']);
  });

  it('leaves a frame off a token when the frame is not in the pack', () => {
    const bytes = zip.buildZip(facts, [], [{ recipe: goblin, source: picture(PNG, 1), art: picture(WEBP, 2) }]);
    expect(zip.readZip(bytes).pack.tokens[0].look).toEqual({ frame: null, backdrop: null });
  });

  it('reads a folder zipped by hand, one level down and with what a Mac adds', () => {
    const files = unzipSync(built());
    const nested: Record<string, Uint8Array> = { '__MACOSX/My pack/._atmpack.json': picture([1, 2, 3]) };
    for (const [name, data] of Object.entries(files)) nested[`My pack/${name}`] = data;
    const { pack } = zip.readZip(zipSync(nested));
    expect(pack.items).toHaveLength(2);
    expect(pack.tokens).toHaveLength(2);
  });

  it('believes nothing: a file outside the pack\'s folders, a wrong kind and wild measures', () => {
    const bytes = changed((manifest) => {
      manifest.frames[0].file = '../frames/1.png';
      manifest.frames.push({ key: 'x', file: 'frames/script.png', name: 'A script' });
      manifest.frames.push({ key: 'y', file: 'frames/none.png', name: 'No file' });
      manifest.backdrops.push({ key: 'backdrop-1', file: 'backdrops/1.jpg', name: 'Same key again' });
      manifest.tokens[0].size = 400;
      manifest.tokens[0].name = 'x'.repeat(500);
      manifest.tokens[0].folder = '../../outside';
      manifest.tokens[0].recipe.art = { zoom: 99, x: 'left', y: -7 };
      manifest.tokens[0].recipe.frame = { key: 5, color: 'red' };
      manifest.tokens[0].tokenId = 'token-of-theirs';
      manifest.tokens[1].art = 'tokens/1.source.png/../../atmpack.json';
    }, { 'frames/script.png': picture([0x3c, 0x73, 0x63, 0x72]) });
    const { pack, left } = zip.readZip(bytes);
    expect(pack.items.map((item: any) => item.name)).toEqual(['Cave']);
    expect(pack.tokens).toHaveLength(1);
    expect(left).toBe(5);
    const [token] = pack.tokens;
    expect(token.size).toBe(8);
    expect(token.name).toHaveLength(120);
    expect(token.folder).toBe('outside');
    expect(token.art).toEqual({ zoom: 3, x: 0, y: -1 });
    expect(token.look.frame).toBeNull();
    expect(token).not.toHaveProperty('tokenId');
  });

  it('says in words why a file is no pack', () => {
    expect(zip.readZip(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 9, 9, 9, 9])).error).toContain('could not be read');
    expect(zip.readZip(zipSync({ 'notes.txt': strToU8('hello') })).error).toContain('no atmpack.json');
    expect(zip.readZip(zipSync({ 'atmpack.json': strToU8('{') })).error).toContain('could not be read');
    expect(zip.readZip(zipSync({ 'atmpack.json': strToU8('{"name":"x"}') })).error).toBe('This is not an ATM pack.');
    expect(zip.readZip(changed((manifest) => { manifest.atmPack = 3; })).error).toContain('newer ATM');
    expect(zip.readZip(changed((manifest) => { manifest.frames = []; manifest.backdrops = []; manifest.tokens = []; })).error).toContain('nothing ATM can read');
    expect(zip.readZip(changed((manifest) => { manifest.tokens = Array.from({ length: zip.MOST_TOKENS + 1 }, () => ({})); })).error).toContain('more than');
  });

  it('names its file as a zip that says it is a pack', () => {
    expect(zip.fileName('Forest: set?')).toBe('Forest set.atmpack.zip');
    expect(zip.fileName('')).toBe('pack.atmpack.zip');
  });

  it('turns a token into a recipe for the vault it is added to', () => {
    const { pack } = zip.readZip(built());
    const ids = new Map([['frame:frame-1', 'frame-99-new'], ['backdrop:backdrop-1', 'backdrop-77-new']]);
    const made = zip.tokenFacts(pack, pack.tokens[0], 'Theirs', ids);
    expect(made).toMatchObject({ name: 'Goblin Scout', tags: ['Goblinoid', 'Scout', 'Forest set'], size: 0.75, collection: 'Theirs', folder: 'Monsters/Goblins', frame: { id: 'frame-99-new', color: '#aa3300' }, backdrop: { kind: 'image', id: 'backdrop-77-new' }, pack: 'Forest set', credit: 'Ryan · CC BY 4.0' });
    expect(zip.tokenFacts(pack, pack.tokens[0], 'Theirs', ids, 'Ambush, scout').tags).toEqual(['Goblinoid', 'Scout', 'Ambush', 'Forest set']);
    expect(zip.tokenFacts(pack, pack.tokens[1], 'Theirs', new Map())).toMatchObject({ frame: { id: 'builtin:band' }, backdrop: { kind: 'color', color: '#102030' } });
    // The frame was left out of what was added: the token comes without it rather than with a dead id
    expect(zip.tokenFacts(pack, pack.tokens[0], 'Theirs', new Map())).toMatchObject({ frame: null, backdrop: null });
  });

  it('knows a token of a pack that is kept already', () => {
    const { pack } = zip.readZip(built());
    expect(zip.hasToken([{ pack: 'Forest set', name: 'Goblin Scout' }], pack, pack.tokens[0])).toBe(true);
    expect(zip.hasToken([{ pack: 'Other', name: 'Goblin Scout' }, { name: 'Goblin Scout' }], pack, pack.tokens[0])).toBe(false);
  });
});
