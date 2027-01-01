import { describe, expect, it } from 'vitest';
import atlas from '../../src/atlasFiles.js';
import rings from '../../src/mapRings.js';
import recipes from '../../src/recipe.js';

// ATM writes a studio token straight into Atlas' library files. Atlas' own reader is not at hand
// here: the record is read back as plain JSON, in the form Atlas' record files have.

const parseRecordFile = (text: string, _path: string): { record: Record<string, unknown> } | null => {
  const value = JSON.parse(text) as { atlasRecord?: Record<string, unknown> };
  return value.atlasRecord ? { record: value.atlasRecord } : null;
};

const token = { id: 'token-5-abc123', name: 'Goblin Spearman', tags: ['goblin', 'goblin', ' '], collection: 'QA', imagePath: 'atlas-vtt/assets/Goblin_5_abc123.webp', size: 1.5, playerCharacter: true };

describe('a studio token\'s record file', () => {
  it('is read by Atlas as a ring-less token of the collection whose folder it lies in', () => {
    const path = atlas.recordPath('QA', token.id);
    expect(path).toBe('atlas-vtt/collections/QA/tokens/token-5-abc123.json');
    const read = parseRecordFile(atlas.serialize(atlas.tokenRecord(token, 1000)), path);
    expect(read?.record).toMatchObject({ id: token.id, type: 'token', name: 'Goblin Spearman', collection: 'QA', imagePath: token.imagePath, showRing: false, size: 1.5, playerCharacter: true, tags: ['goblin'], createdAt: 1000, modifiedAt: 1000 });
  });

  it('leaves out what Atlas reads as its default: a medium size, and no player character', () => {
    const record = atlas.tokenRecord({ ...token, size: 1, playerCharacter: false }, 1000);
    expect(record).not.toHaveProperty('size');
    expect(record).not.toHaveProperty('playerCharacter');
    expect(atlas.isTokenRecord(record)).toBe(true);
  });

  it('keeps on an edit what Atlas added, takes the collection the studio states, and drops the stale thumbnail', () => {
    const atAtlas = { ...atlas.tokenRecord(token, 1000), collection: 'Moved', statblockPath: 'Monsters/Goblin.md', thumbnailPath: 'atlas-vtt/thumbs/old.webp' };
    const edited = atlas.editedRecord(atAtlas, { ...token, name: 'Goblin Captain', playerCharacter: false, collection: 'Bosses' }, 2000);
    expect(edited).toMatchObject({ name: 'Goblin Captain', collection: 'Bosses', statblockPath: 'Monsters/Goblin.md', createdAt: 1000, modifiedAt: 2000 });
    expect(edited).not.toHaveProperty('thumbnailPath');
    expect(edited).not.toHaveProperty('playerCharacter');
  });

  it('places art where Atlas shows the token in its folder, and reads the folder back from the place', () => {
    expect(atlas.artIn('QA', 'Monsters/Goblins', 'g.webp')).toBe('atlas-vtt/collections/QA/tokens/Monsters/Goblins/g.webp');
    expect(atlas.artIn('QA', '', 'g.webp')).toBe('atlas-vtt/assets/g.webp');
    expect(atlas.folderOfArt('atlas-vtt/collections/QA 2/tokens/Monsters/Goblins/g.webp')).toBe('Monsters/Goblins');
    expect(atlas.folderOfArt('atlas-vtt/collections/QA/tokens/g.webp')).toBe('');
    expect(atlas.folderOfArt('atlas-vtt/assets/g.webp')).toBe('');
    expect(atlas.collectionOfPath('atlas-vtt/collections/QA 2/tokens/x/g.webp')).toBe('QA 2');
    expect(atlas.collectionOfPath('atlas-vtt/assets/g.webp')).toBeNull();
  });

  it('refuses a file that is no record', () => {
    expect(atlas.parse('not json')).toBeNull();
    expect(atlas.parse('{"atlasRecord":[]}')).toBeNull();
    expect(atlas.isTokenRecord({ ...atlas.tokenRecord(token, 1), id: '' })).toBe(false);
  });

  it('names art as Atlas names what it stores, and a collection as a folder can be named', () => {
    expect(atlas.artPath('Goblin: Spearman', 'webp', 1700000000000, 0.5)).toMatch(/^atlas-vtt\/assets\/Goblin__Spearman_1700000000000_[a-z0-9]{6}\.webp$/);
    expect(atlas.newTokenId(1700000000000, 0.5)).toMatch(/^token-1700000000000-[a-z0-9]{6}$/);
    expect(atlas.collectionName('  My: Heroes/2  ')).toBe('My Heroes 2');
    expect(atlas.collectionName(' /: ')).toBeNull();
  });
});

describe('a token\'s tags and the tags its collection registers in Atlas', () => {
  // A collection's file as Atlas 0.23.0 writes it: tags keyed by group and id, beside settings ATM leaves alone
  const collectionFile = JSON.stringify({ format: 1, uid: 'c709', version: 1, tags: {
    'tokens:party-member': { id: 'party-member', name: 'Party Member', group: 'tokens' },
    'tokens:boss': { id: 'boss', name: 'Boss', group: 'tokens' },
    'maps:cave': { id: 'cave', name: 'Cave', group: 'maps' },
    old: { id: 'old', name: 'Old' },
  }, settings: { conditions: [] } });

  it('keeps a tag\'s capitals, typed or stored, and takes the same tag once', () => {
    expect(atlas.tagsOf('Party Member, boss ,, Boss')).toEqual(['Party Member', 'boss']);
    expect(atlas.tagsOf(['Monster', 7, ' ', 'monster'])).toEqual(['Monster']);
    expect(atlas.tokenRecord({ ...token, tags: ['Party Member'] }, 1000).tags).toEqual(['Party Member']);
    expect(recipes.readRecipe({ source: 'x.png', tags: ['Party Member'] })!.tags).toEqual(['Party Member']);
  });

  it('reads the tags a collection registers for tokens, not those for maps, and none from a file that holds none', () => {
    expect(atlas.collectionFile('Nimble')).toBe('atlas-vtt/collections/Nimble/collection.json');
    expect(atlas.tokenTags(collectionFile)).toEqual(['Boss', 'Old', 'Party Member']);
    expect(atlas.tokenTags('{"uid":"c709"}')).toEqual([]);
    expect(atlas.tokenTags('{"tags":["Boss"]}')).toEqual([]);
    expect(atlas.tokenTags('not json')).toEqual([]);
  });

  it('spells a token\'s tags as the collection registers them, by name in any capitals or by Atlas\' id, and keeps the others', () => {
    const registered = atlas.tokenTags(collectionFile);
    expect(atlas.matchTags(['party member', 'Fire', 'boss'], registered)).toEqual(['Party Member', 'Fire', 'Boss']);
    expect(atlas.matchTags(['party-member', 'Party Member'], registered)).toEqual(['Party Member']);
    expect(atlas.matchTags(['Fire'], [])).toEqual(['Fire']);
  });

  it('switches a registered tag on and off on a token, however the token spelled it', () => {
    expect(atlas.toggleTag(['Fire'], 'Party Member')).toEqual(['Fire', 'Party Member']);
    expect(atlas.toggleTag(['Fire', 'party member'], 'Party Member')).toEqual(['Fire']);
    expect(atlas.toggleTag(['party-member'], 'Party Member')).toEqual([]);
  });
});

describe('a token Atlas holds and ATM did not make', () => {
  const record = { format: 1, id: 'token-9-orc001', type: 'token', name: 'Orc', tags: ['Orc', 'brute'], collection: 'QA', createdAt: 50, modifiedAt: 60, imagePath: 'atlas-vtt/collections/QA/tokens/Monsters/Orcs/Orc_9_orc001.webp', size: 1.5, statblockPath: 'Monsters/Orc.md' };

  it('is known by where its record may lie, in or below a collection\'s token folder', () => {
    expect(atlas.isTokenRecordPath('atlas-vtt/collections/QA/tokens/token-9-orc001.json')).toBe(true);
    expect(atlas.isTokenRecordPath('atlas-vtt/collections/QA/tokens/Monsters/token-9-orc001.json')).toBe(true);
    expect(atlas.isTokenRecordPath('atlas-vtt/collections/QA/maps/cave.json')).toBe(false);
    expect(atlas.isTokenRecordPath('atlas-vtt/collections/QA/collection.json')).toBe(false);
  });

  it('starts a recipe from its record: the same token, in its file\'s collection and its art\'s folder, with no source yet', () => {
    const recipe = recipes.recipeFromRecord(record, 'Moved');
    expect(recipe).toMatchObject({ tokenId: record.id, name: 'Orc', collection: 'Moved', folder: 'Monsters/Orcs', imagePath: record.imagePath, size: 1.5, createdAt: 50, playerCharacter: false, adopted: true, source: '', frame: null });
    expect(recipes.readRecipe(recipe)).toBeNull();
    expect(recipes.readRecipe({ ...recipe, source: 'ATM/sources/orc.webp' })).toMatchObject({ tokenId: record.id, adopted: true });
  });

  it('keeps its art\'s place and name when the picture\'s kind changes', () => {
    expect(atlas.withExtension('atlas-vtt/assets/Orc_9_orc001.png', 'webp')).toBe('atlas-vtt/assets/Orc_9_orc001.webp');
    expect(atlas.withExtension('atlas-vtt/collections/Q.A/tokens/Orc', 'webm')).toBe('atlas-vtt/collections/Q.A/tokens/Orc.webm');
  });
});

// Atlas 0.25 keeps a token's look in its record: these are records as its token creator and its
// API wrote them in a vault on 0.25.0.
describe('a token that carries an Atlas look (Atlas 0.25 and later)', () => {
  const base = { format: 1, id: 'token-9-ui0001', type: 'token', name: 'Mage', tags: [], collection: 'Default', createdAt: 50, modifiedAt: 60, imagePath: 'atlas-vtt/assets/Mage_1798590264748_zcitlm.webp', thumbnailPath: 'atlas-vtt/assets/thumbnails/Mage-cd.webp' };
  const fromCreator = { ...base, showRing: true, look: { over: { at: 0, width: 180 }, colour: '#086ddd', art: { picture: 'atlas-vtt/assets/look-Mage_1798590264748_pvulc4.png', scale: 1.5152, x: 0, y: 0 } } };
  const namedRing = { ...base, showRing: true, look: { ring: 'atlas:iron-slim', colour: '#ff0000' } };
  const studioToken = { id: base.id, name: 'Mage', tags: [], collection: 'Default', imagePath: base.imagePath };

  it('wears no Atlas ring once the studio made its picture, also where its look named one', () => {
    const edited = atlas.editedRecord(namedRing, studioToken, 2000);
    expect(edited.showRing).toBe(false);
    expect(edited.look).toEqual({ ring: null, colour: '#ff0000' });
  });

  it('drops what the look said of the art Atlas drew, and keeps the rest, also what a newer Atlas added', () => {
    const edited = atlas.editedRecord({ ...fromCreator, look: { ...fromCreator.look, background: { colour: '#112233' }, effects: [], later: { any: 1 } } }, studioToken, 2000);
    expect(edited.look).toEqual({ ring: null, colour: '#086ddd', effects: [], later: { any: 1 } });
    expect(atlas.isTokenRecord(edited)).toBe(true);
  });

  it('gets no look where it had none: an older Atlas reads the switch alone', () => {
    expect(atlas.editedRecord({ ...base, showRing: true }, studioToken, 2000)).not.toHaveProperty('look');
    expect(atlas.editedRecord({ ...base, look: 'broken' }, studioToken, 2000).look).toBe('broken');
    expect(atlas.tokenRecord(studioToken, 1000)).not.toHaveProperty('look');
  });

  it('opens in the studio from its whole art, and from its picture where the look names none', () => {
    expect(atlas.wholeArtOf(fromCreator)).toBe('atlas-vtt/assets/look-Mage_1798590264748_pvulc4.png');
    expect(atlas.wholeArtOf(namedRing)).toBe(base.imagePath);
    expect(atlas.wholeArtOf(base)).toBe(base.imagePath);
    expect(atlas.wholeArtOf({ ...base, look: { art: { picture: '' } } })).toBe(base.imagePath);
  });

  it('has Atlas\' ring by its look first, then by the older switch, then by Atlas\' default ring', () => {
    expect(atlas.wearsRing(namedRing, 'atlas:iron')).toBe(true);
    expect(atlas.wearsRing({ ...namedRing, showRing: false }, 'atlas:iron')).toBe(true);
    expect(atlas.wearsRing({ ...base, showRing: true, look: { ring: null } }, 'atlas:iron')).toBe(false);
    expect(atlas.wearsRing({ ...fromCreator, showRing: false }, 'atlas:iron')).toBe(false);
    expect(atlas.wearsRing(fromCreator, 'atlas:iron')).toBe(true);
    expect(atlas.wearsRing(fromCreator, null)).toBe(false);
    expect(atlas.wearsRing(base, undefined)).toBe(true);
    expect(atlas.wearsRing({ ...base, showRing: false }, undefined)).toBe(false);
  });

  it('never has its art named as Atlas names the pictures of a look, which Atlas may trash', () => {
    expect(atlas.isAtlasLookPicture('atlas-vtt/assets/look-Mage_1798590264748_pvulc4.png')).toBe(true);
    expect(atlas.isAtlasLookPicture('atlas-vtt/collections/QA/tokens/Monsters/look-Mage_1798590264748_pvulc4-2.webp')).toBe(true);
    expect(atlas.isAtlasLookPicture('ATM/sources/look-Mage_1798590264748_pvulc4.png')).toBe(false);
    expect(atlas.isAtlasLookPicture(base.imagePath)).toBe(false);
    for (const name of ['look-Mage', 'look-', 'look', 'Look-out tower']) expect(atlas.isAtlasLookPicture(atlas.artPath(name, 'webp', 1798590264748, 0.123456))).toBe(false);
  });
});

describe('a token whose cutout Atlas draws (experimental, Atlas 0.25 and later)', () => {
  const opening = 0.8;
  const inFrames = (width: number, height: number, x: number, y: number) => ({ width: width / recipes.frameWidth(opening), height: height / recipes.frameWidth(opening), x: x / recipes.frameWidth(opening), y: y / recipes.frameWidth(opening) });
  const parts = { ring: 'ring-9', color: '#ff8000', box: inFrames(recipes.STAGE, recipes.STAGE, 0, 0), art: 'ATM/looks/token-5-abc123/art_7.webp', mask: 'ATM/looks/token-5-abc123/mask_7.png', backdrop: null };

  it('states the frame as a ring, the art as whole art measured in frame widths, and the cutout as a mask over it', () => {
    const look = atlas.studioLook(parts);
    expect(look).toEqual({ ring: 'ring-9', colour: '#ff8000', art: { picture: parts.art, scale: 1.648, x: 0, y: 0 }, over: { mask: parts.mask }, background: null });
    // Atlas takes art from half a token wide to three
    expect(look.art.scale).toBeGreaterThanOrEqual(0.5);
    expect(look.art.scale).toBeLessThanOrEqual(3);
  });

  it('measures art that shows only a part of the stage by its longer side, and moves it to where that part lies', () => {
    // A cutout that rises half a disc over the top: the disc and what is above it
    const look = atlas.studioLook({ ...parts, box: inFrames(1.06, 1.53, 0, -0.235) });
    expect(look.art).toEqual({ picture: parts.art, scale: 1.2607, x: 0, y: -0.1936 });
  });

  it('states no cutout for a token that has none, and no ring for a token without a frame', () => {
    expect(atlas.studioLook({ ...parts, mask: null })).toEqual({ ring: 'ring-9', colour: '#ff8000', art: { picture: parts.art, scale: 1.648, x: 0, y: 0 }, over: null, background: null });
    // Without a ring nothing rises over anything, and the token's disc is the token's whole width
    expect(atlas.studioLook({ ring: null, color: null, box: { width: 1, height: 1.5, x: 0, y: -0.25 }, art: parts.art, mask: null, backdrop: { color: '#112233' } })).toEqual({ ring: null, art: { picture: parts.art, scale: 1.5, x: 0, y: -0.25 }, over: null, background: { colour: '#112233' } });
  });

  it('leaves no ring color of an older look on a token whose new look states none', () => {
    const existing = { ...atlas.tokenRecord({ ...token, look: atlas.studioLook(parts) }, 1000), };
    existing.look = { ...existing.look, effects: [{ picture: 'fx.webp', span: 1.2, at: 'front' }] };
    const record = atlas.editedRecord(existing, { ...token, look: atlas.studioLook({ ...parts, ring: null, color: null, mask: null }) }, 2000);
    expect(record.look).not.toHaveProperty('colour');
    expect(record.look.effects).toEqual(existing.look.effects);
  });

  it('names a backdrop as Atlas names a background, and no color for a frame that takes none', () => {
    expect(atlas.studioLook({ ...parts, backdrop: { color: '#112233' } }).background).toEqual({ colour: '#112233' });
    expect(atlas.studioLook({ ...parts, backdrop: { picture: 'ATM/backdrops/swamp.webp' } }).background).toEqual({ picture: 'ATM/backdrops/swamp.webp' });
    expect(atlas.studioLook({ ...parts, color: null })).not.toHaveProperty('colour');
  });

  it('names the frame to Atlas by a source of its own and its opening as a circle in the picture\'s middle', () => {
    expect(atlas.ringSource('frame-1-abc')).toBe('advanced-token-manager:frame-1-abc');
    expect(atlas.ringOpening(0.8)).toEqual({ x: 0, y: 0, radius: 0.8 });
  });

  it('is written into a new token\'s record beside the picture, which older readers still show', () => {
    const look = atlas.studioLook(parts);
    const record = atlas.tokenRecord({ ...token, look }, 1000);
    // With the 3D that Atlas 0.26 gives a token it makes; an older Atlas keeps the field and draws flat
    expect(record.look).toEqual({ ...look, depth: true });
    expect(record.imagePath).toBe(token.imagePath);
    expect(record.showRing).toBe(false);
    expect(atlas.wearsRing(record, null)).toBe(true);
    expect(atlas.isTokenRecord(record)).toBe(true);
  });

  it('replaces the look of a token saved again and keeps what Atlas added to the old one', () => {
    const existing = { ...atlas.tokenRecord(token, 1000), look: { ring: 'atlas:iron', art: { picture: 'atlas-vtt/assets/look-old_1798590688892_ab12.webp', scale: 1, x: 0.1, y: 0 }, over: 'top', effects: [{ picture: 'fx.webp', span: 1.2, at: 'front' }] } };
    const record = atlas.editedRecord(existing, { ...token, look: atlas.studioLook(parts) }, 2000);
    expect(record.look).toEqual({ ...atlas.studioLook(parts), effects: existing.look.effects });
  });

  it('starts a new token in 3D, as Atlas 0.26 starts its own, and leaves a token made before as it is', () => {
    const look = atlas.studioLook(parts);
    expect(atlas.tokenRecord({ ...token, look }, 1000).look.depth).toBe(true);
    // A token without a look gets none for the sake of 3D
    expect(atlas.tokenRecord(token, 1000)).not.toHaveProperty('look');
    // Made flat before, by ATM or by Atlas: saving it again does not switch it
    const flat = { ...atlas.tokenRecord(token, 1000), look };
    expect(atlas.editedRecord(flat, { ...token, look }, 2000).look).not.toHaveProperty('depth');
    const bare = atlas.tokenRecord(token, 1000);
    expect(atlas.editedRecord(bare, { ...token, look }, 2000).look).not.toHaveProperty('depth');
    // Switched in Atlas' token editor, either way: the switch holds through a save here
    expect(atlas.editedRecord({ ...flat, look: { ...look, depth: true } }, { ...token, look }, 2000).look.depth).toBe(true);
    expect(atlas.editedRecord({ ...flat, look: { ...look, depth: false } }, { ...token, look }, 2000).look.depth).toBe(false);
  });

  it('gives way to the picture alone when the token is saved without a look again', () => {
    const existing = atlas.tokenRecord({ ...token, look: atlas.studioLook(parts) }, 1000);
    const record = atlas.editedRecord(existing, token, 2000);
    expect(record.look).toEqual({ ring: null, colour: '#ff8000', depth: true });
    expect(atlas.wearsRing(record, 'atlas:iron')).toBe(false);
  });
});

describe('a look changed in Atlas after ATM wrote it', () => {
  const written = { ring: 'ring-9', colour: '#ff8000', art: { picture: 'ATM/looks/t/art_7.webp', scale: 1.2, x: 0, y: -0.1 }, over: { mask: 'ATM/looks/t/mask_7.png' }, background: null };

  it('is told from the record by what the studio states, in the studio\'s words', () => {
    expect(atlas.lookChanges(written, { look: written })).toEqual([]);
    expect(atlas.lookChanges(written, { look: { ...written, ring: 'atlas:oak', colour: '#e93147', art: { ...written.art, scale: 1.5 } } })).toEqual(['ring', 'ring color', 'art']);
    expect(atlas.lookChanges(written, { look: { ...written, over: null, background: { colour: '#112233' } } })).toEqual(['backdrop', 'cutout']);
  });

  it('is none where Atlas only wrote the same look down in another order, or added what ATM does not state', () => {
    const again = { effects: [{ picture: 'fx.webp', span: 1.2, at: 'front' }], background: null, over: { mask: written.over.mask }, art: { y: -0.1, x: 0, scale: 1.2, picture: written.art.picture }, colour: '#ff8000', ring: 'ring-9' };
    expect(atlas.lookChanges(written, { look: again })).toEqual([]);
  });

  it('is none where the token was only switched between flat and 3D in Atlas: a save here keeps that', () => {
    expect(atlas.lookChanges(written, { look: { ...written, depth: true } })).toEqual([]);
    expect(atlas.lookChanges({ ...written, depth: true }, { look: { ...written, depth: false } })).toEqual([]);
    expect(atlas.lookChanges({ ...written, depth: true }, { look: written })).toEqual([]);
  });

  it('is none for a token ATM wrote no look for, and all of it where the record has lost its look', () => {
    expect(atlas.lookChanges(undefined, { look: written })).toEqual([]);
    expect(atlas.lookChanges(written, {})).toEqual(['ring', 'ring color', 'art', 'cutout']);
  });
});

describe('Atlas\' ring on tokens already on a map', () => {
  const art = 'atlas-vtt/assets/Orc_9_orc001.webp';
  const map = (tokens: Record<string, unknown>): string => JSON.stringify({ version: 3, state: { grid: { size: 70 }, objects: { tokens, walls: {} } } });
  const tokensOf = (text: string): Record<string, Record<string, unknown>> => JSON.parse(text).state.objects.tokens;

  it('comes off the tokens drawn with the art, and off nothing else', () => {
    const content = map({
      a: { id: 'a', imagePath: art, x: 10, y: 20, hp: { current: 4, max: 9 } },
      b: { id: 'b', imagePath: art, showRing: true },
      c: { id: 'c', imagePath: art, showRing: false },
      d: { id: 'd', imagePath: 'atlas-vtt/assets/Elf.webp' },
    });
    expect(rings.ringedIn(content, [art])).toBe(2);
    const changed = rings.withoutRing(content, ['atlas-vtt/assets/Orc_9_orc001.png', art])!;
    expect(tokensOf(changed)).toEqual({
      a: { id: 'a', imagePath: art, x: 10, y: 20, hp: { current: 4, max: 9 }, showRing: false },
      b: { id: 'b', imagePath: art, showRing: false },
      c: { id: 'c', imagePath: art, showRing: false },
      d: { id: 'd', imagePath: 'atlas-vtt/assets/Elf.webp' },
    });
    expect(JSON.parse(changed).state.grid).toEqual({ size: 70 });
    expect(rings.ringedIn(changed, [art])).toBe(0);
  });

  it('leaves a map alone that holds no such token, and a file that is no map it knows', () => {
    expect(rings.withoutRing(map({ d: { imagePath: 'atlas-vtt/assets/Elf.webp' } }), [art])).toBeNull();
    expect(rings.withoutRing(map({ c: { imagePath: art, showRing: false } }), [art])).toBeNull();
    for (const text of ['not json', '[]', '{"state":{"objects":{"tokens":[]}}}', '{"state":null}', '{}']) {
      expect(rings.withoutRing(text, [art])).toBeNull();
      expect(rings.ringedIn(text, [art])).toBe(0);
    }
  });
});

describe('the one-token encounter Atlas places a library token from', () => {
  const placed = { id: 'token-5-abc123', name: 'Goblin Spearman', imagePath: 'atlas-vtt/assets/Goblin_5_abc123.webp', size: 1.5 };

  it('lies below the collection\'s encounters, where Atlas takes a JSON file in as an encounter, under a name no token has', () => {
    const path = atlas.placePath('QA', placed.id);
    expect(path).toBe('atlas-vtt/collections/QA/encounters/Advanced Token Manager/place-token-5-abc123.json');
    expect(path).toMatch(/^atlas-vtt\/collections\/[^/]+\/encounters\/.+\.json$/);
    expect(path).not.toMatch(/[#|^[\]]/);
  });

  it('names the token by the id, name and art Atlas asks of a token reference, and its size unless it is medium', () => {
    const encounter = JSON.parse(atlas.placeEncounter(placed, 1000));
    expect(encounter).toEqual({ name: 'Goblin Spearman', tags: [], createdAt: 1000, modifiedAt: 1000, tokens: [{ id: placed.id, name: 'Goblin Spearman', imagePath: placed.imagePath, size: 1.5 }] });
    expect(JSON.parse(atlas.placeEncounter({ ...placed, size: 1 }, 1000)).tokens[0]).not.toHaveProperty('size');
  });

  it('is kept while it still says the same of the token, also after Atlas added its record to the file, and written again once the token changed', () => {
    const atAtlas = JSON.stringify({ ...JSON.parse(atlas.placeEncounter(placed, 1000)), atlasRecord: { format: 1, id: 'place-token-5-abc123', type: 'encounter' } });
    expect(atlas.placesToken(atAtlas, placed)).toBe(true);
    expect(atlas.placesToken(atAtlas, { ...placed, name: 'Goblin Captain' })).toBe(false);
    expect(atlas.placesToken(atAtlas, { ...placed, imagePath: 'atlas-vtt/collections/QA/tokens/Goblins/g.webp' })).toBe(false);
    expect(atlas.placesToken('not json', placed)).toBe(false);
  });
});
