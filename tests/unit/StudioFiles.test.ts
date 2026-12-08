import { describe, expect, it } from 'vitest';
import atlas from '../../src/atlasFiles.js';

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
