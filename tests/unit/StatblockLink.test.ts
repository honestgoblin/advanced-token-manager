import { describe, expect, it } from 'vitest';
import atlas from '../../src/atlasFiles.js';
import recipes from '../../src/recipe.js';
import notes from '../../src/statblockNotes.js';

// A token links a statblock by the path of a note, in the token's record file. Atlas' own reader is
// not at hand here: the record is read back as plain JSON, in the form Atlas' record files have.

const token = { id: 'token-5-abc123', name: 'Goblin Spearman', tags: ['goblin'], collection: 'QA', imagePath: 'atlas-vtt/assets/Goblin_5_abc123.webp', size: 1, playerCharacter: false };
const recordIn = (text: string): Record<string, unknown> => (JSON.parse(text) as { atlasRecord: Record<string, unknown> }).atlasRecord;

describe('a token\'s statblock link in its record file', () => {
  it('is written as the note\'s path where the studio links one, and left out where it links none', () => {
    const linked = recordIn(atlas.serialize(atlas.tokenRecord({ ...token, statblockPath: 'Monsters/Goblin.md' }, 1000)));
    expect(linked.statblockPath).toBe('Monsters/Goblin.md');
    expect(atlas.isTokenRecord(linked)).toBe(true);
    expect(atlas.tokenRecord({ ...token, statblockPath: '' }, 1000)).not.toHaveProperty('statblockPath');
    expect(atlas.tokenRecord(token, 1000)).not.toHaveProperty('statblockPath');
  });

  it('stays as Atlas has it on an edit that states no link', () => {
    const atAtlas = { ...atlas.tokenRecord(token, 1000), statblockPath: 'Monsters/Goblin.md' };
    expect(atlas.editedRecord(atAtlas, { ...token, name: 'Goblin Captain' }, 2000)).toMatchObject({ name: 'Goblin Captain', statblockPath: 'Monsters/Goblin.md' });
    expect(atlas.editedRecord(atlas.tokenRecord(token, 1000), token, 2000)).not.toHaveProperty('statblockPath');
  });

  it('is replaced by the link an edit states, and taken off by an edit that states none', () => {
    const atAtlas = { ...atlas.tokenRecord(token, 1000), statblockPath: 'Monsters/Goblin.md', thumbnailPath: 'atlas-vtt/thumbs/old.webp' };
    expect(atlas.editedRecord(atAtlas, { ...token, statblockPath: 'Monsters/Hobgoblin.md' }, 2000).statblockPath).toBe('Monsters/Hobgoblin.md');
    const unlinked = atlas.editedRecord(atAtlas, { ...token, statblockPath: '' }, 2000);
    expect(unlinked).not.toHaveProperty('statblockPath');
    expect(unlinked).toMatchObject({ id: token.id, createdAt: 1000, modifiedAt: 2000 });
  });
});

describe('a recipe\'s statblock link', () => {
  it('is read from a stored recipe where it names a note, and is absent otherwise', () => {
    expect(recipes.readRecipe({ source: 'x.png', statblock: 'Monsters/Goblin.md' })!.statblock).toBe('Monsters/Goblin.md');
    expect(recipes.readRecipe({ source: 'x.png' })).not.toHaveProperty('statblock');
    expect(recipes.readRecipe({ source: 'x.png', statblock: '' })).not.toHaveProperty('statblock');
    expect(recipes.readRecipe({ source: 'x.png', statblock: 7 })).not.toHaveProperty('statblock');
    expect(recipes.readRecipe({ source: 'x.png', statblock: 'atlas-vtt/assets/goblin.webp' })).not.toHaveProperty('statblock');
    expect(recipes.newRecipe()).not.toHaveProperty('statblock');
  });

  it('starts from the link Atlas made, for a token ATM did not make', () => {
    const record = { format: 1, id: 'token-9-orc001', type: 'token', name: 'Orc', tags: [], collection: 'QA', createdAt: 50, modifiedAt: 60, imagePath: 'atlas-vtt/assets/Orc_9_orc001.webp', statblockPath: 'Monsters/Orc.md' };
    expect(recipes.recipeFromRecord(record, 'QA').statblock).toBe('Monsters/Orc.md');
    const { statblockPath: _none, ...plain } = record;
    expect(recipes.recipeFromRecord(plain, 'QA')).not.toHaveProperty('statblock');
  });
});

describe('the notes Atlas takes for a statblock', () => {
  it('are those whose properties mark one: true, the text "true", or inline; a layout\'s name marks none', () => {
    expect(notes.marksStatblock({ statblock: true, 'atlas-template': 'dnd5e-monster' })).toBe(true);
    expect(notes.marksStatblock({ statblock: 'true' })).toBe(true);
    expect(notes.marksStatblock({ statblock: 'inline' })).toBe(true);
    expect(notes.marksStatblock({ statblock: 'Basic 5e Layout' })).toBe(false);
    expect(notes.marksStatblock({ statblock: false })).toBe(false);
    expect(notes.marksStatblock({ name: 'Goblin' })).toBe(false);
    expect(notes.marksStatblock(undefined)).toBe(false);
  });

  it('and those that hold a statblock code block, with backticks or tildes, and no other code block', () => {
    expect(notes.hasStatblockFence('# Goblin\n\n```statblock\nmonster: Goblin\n```\n')).toBe(true);
    expect(notes.hasStatblockFence('~~~ statblock\nname: Orc\n~~~')).toBe(true);
    expect(notes.hasStatblockFence('  ````statblock\nname: Orc\n  ````')).toBe(true);
    expect(notes.hasStatblockFence('```js\nconst statblock = 1;\n```')).toBe(false);
    expect(notes.hasStatblockFence('```atlas-statblock\n```')).toBe(false);
    expect(notes.hasStatblockFence('The word statblock alone.')).toBe(false);
  });

  it('go by the name their properties give them, else by their note\'s, and are listed by name', () => {
    expect(notes.statblockEntry('Monsters/Goblins/goblin-boss.md', { name: 'Goblin Boss' })).toEqual({ path: 'Monsters/Goblins/goblin-boss.md', name: 'Goblin Boss', folder: 'Monsters/Goblins' });
    expect(notes.statblockEntry('Orc.md', { name: '  ' })).toEqual({ path: 'Orc.md', name: 'Orc', folder: '' });
    expect(notes.statblockEntry('B/7.md', { name: 7 }).name).toBe('7');
    const listed = notes.byName([notes.statblockEntry('b/Orc.md'), notes.statblockEntry('a/Orc.md'), notes.statblockEntry('Goblin.md')]);
    expect(listed.map((entry: { path: string }) => entry.path)).toEqual(['Goblin.md', 'a/Orc.md', 'b/Orc.md']);
  });

  it('are linked by a note\'s path only', () => {
    expect(notes.linkOf('Monsters/Goblin.md')).toBe('Monsters/Goblin.md');
    expect(notes.linkOf('Monsters/Goblin.MD')).toBe('Monsters/Goblin.MD');
    expect(notes.linkOf('Monsters/Goblin.json')).toBe('');
    expect(notes.linkOf('.md')).toBe('');
    expect(notes.linkOf(undefined)).toBe('');
    expect(notes.linkOf(null)).toBe('');
  });
});
