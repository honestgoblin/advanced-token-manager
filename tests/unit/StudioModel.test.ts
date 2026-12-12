import { describe, expect, it } from 'vitest';
import library from '../../src/libraryModel.js';
import recipes from '../../src/recipe.js';
import tokens from '../../src/tokenModel.js';

// Advanced Token Manager's frame library (tags, stars, search) and a token's recipe.

const frames = library.readLibrary([
  { id: 'a', name: 'Oak Wreath', file: 'oak.png', tags: ['Nature', 'wood'], opening: 0.8, tint: false },
  { id: 'b', name: 'Brass Cogs', file: 'cogs.png', tags: ['steampunk'], star: true, opening: 2, tint: true },
  { id: 'c', name: 'Ember', file: 'ember.png', tags: 'flames, nature', opening: 0.7 },
  { id: 'a', name: 'A second one with a taken id', file: 'x.png' },
  { id: 'd', name: 'No picture' },
], 'frame');

describe('the frame library', () => {
  it('reads what is stored: tags in lower case, an opening that fits, no entry twice and none without a picture', () => {
    expect(frames.map((frame) => frame.id)).toEqual(['a', 'b', 'c']);
    expect(frames[0]).toMatchObject({ tags: ['nature', 'wood'], star: false, tint: false, opening: 0.8 });
    expect(frames[1]).toMatchObject({ star: true, tint: true, opening: 0.97 });
    expect(frames[2]!.tags).toEqual(['flames', 'nature']);
  });

  it('lists the tags in use, the most used first', () => {
    expect(library.allTags(frames)).toEqual(['nature', 'flames', 'steampunk', 'wood']);
  });

  it('shows favourites first, then by name', () => {
    expect(library.visible(frames, {}).map((frame) => frame.name)).toEqual(['Brass Cogs', 'Ember', 'Oak Wreath']);
  });

  it('narrows by a tag, by several, by a search in names and tags, and to favourites', () => {
    const names = (filter: object): string[] => library.visible(frames, filter).map((frame) => frame.name);
    expect(names({ tags: ['nature'] })).toEqual(['Ember', 'Oak Wreath']);
    expect(names({ tags: ['nature', 'flames'] })).toEqual(['Ember']);
    expect(names({ text: 'COG' })).toEqual(['Brass Cogs']);
    expect(names({ text: 'wood' })).toEqual(['Oak Wreath']);
    expect(names({ starred: true })).toEqual(['Brass Cogs']);
  });

  it('stars an entry and takes one away without touching the others', () => {
    const starred = library.change(frames, 'c', { star: true });
    expect(starred.find((frame) => frame.id === 'c')!.star).toBe(true);
    expect(frames.find((frame) => frame.id === 'c')!.star).toBe(false);
    expect(library.without(frames, 'b').map((frame) => frame.id)).toEqual(['a', 'c']);
  });
});

describe('a token\'s recipe', () => {
  it('is read back with everything held to what the studio can draw', () => {
    const recipe = recipes.readRecipe({ source: 'ATM/sources/goblin.png', name: 'Goblin', size: 99, art: { zoom: 9, x: -4, y: 0.25 }, backdrop: { kind: 'color', color: '#ABCDEF' }, frame: { id: 'b', color: 'gold' }, cutout: [[0, 0], [2, 0], [0.5, 0.5]], removeBackground: { tolerance: 500 }, tokenId: 'token-1-a' });
    expect(recipe).toMatchObject({ size: 8, art: { zoom: 3, x: -1, y: 0.25 }, backdrop: { kind: 'color', color: '#abcdef' }, frame: { id: 'b' }, cutout: [[0, 0], [1, 0], [0.5, 0.5]], removeBackground: { tolerance: 80 }, tokenId: 'token-1-a' });
    expect(recipe!.frame).not.toHaveProperty('color');
    expect(recipes.readRecipe({ name: 'No source' })).toBeNull();
  });

  it('counts as the plain picture only while nothing is laid around, behind or over it', () => {
    const plain = recipes.readRecipe({ source: 's.gif' })!;
    expect(recipes.isPlain(plain)).toBe(true);
    expect(recipes.isPlain({ ...plain, frame: { id: 'a' } })).toBe(false);
    expect(recipes.isPlain({ ...plain, removeBackground: { tolerance: 24 } })).toBe(false);
  });

  it('lays wide art over the disc by its shorter side', () => {
    expect(recipes.artBox({ zoom: 1, x: 0, y: 0 }, 200, 100)).toEqual({ left: -1, top: -0.5, width: 2, height: 1 });
    expect(recipes.artBox({ zoom: 2, x: 0.5, y: 0 }, 100, 100)).toEqual({ left: -0.5, top: -1, width: 2, height: 2 });
  });
});

describe('the finished picture\'s measures', () => {
  const frame = recipes.frameWidth(0.8);

  it('is as wide as its frame when nothing reaches past it', () => {
    expect(recipes.layout(0.8, null)).toEqual({ side: frame, frame, frameShare: 1 });
    expect(recipes.layout(0.8, { left: -0.3, right: 0.3, top: -0.55, bottom: 0 }).frameShare).toBe(1);
  });

  it('grows evenly around the middle to hold a cutout that reaches past the frame, which is then drawn smaller', () => {
    const measures = recipes.layout(0.8, { left: -0.2, right: 0.2, top: -0.9, bottom: 0 });
    expect(measures.side).toBeCloseTo(1.8);
    expect(measures.frameShare).toBeCloseTo(frame / 1.8);
  });

  it('never grows past the stage a cutout is drawn on', () => {
    expect(recipes.layout(0.8, { left: -5, right: 0, top: 0, bottom: 0 }).side).toBe(recipes.STAGE);
  });

  it('is the disc itself for a token with a backdrop and no frame', () => {
    expect(recipes.layout(null, null)).toEqual({ side: 1, frame: 1, frameShare: 1 });
  });
});

describe('the list of tokens', () => {
  const made = [
    { name: 'Goblin Spearman', folder: 'Monsters/Goblins', tags: ['goblin', 'swamp'], createdAt: 10, usedAt: 50 },
    { name: 'Bone Shaman', folder: 'Monsters/Goblins/Casters', tags: ['goblin'], createdAt: 20 },
    { name: 'Red Dragon', folder: 'Monsters', tags: ['dragon'], createdAt: 30, usedAt: 40 },
    { name: 'Aura Gemheart', folder: '', tags: ['elf'], createdAt: 5, usedAt: 60 },
  ].map((value) => recipes.readRecipe({ ...value, source: 'ATM/sources/x.png' })!);
  const names = (list: Array<{ name: string }>): string[] => list.map((recipe) => recipe.name);

  it('keeps a folder\'s path tidy and reads it back with a recipe', () => {
    expect(tokens.folderOf(' Monsters // Gob:lins? /')).toBe('Monsters/Goblins');
    expect(made[0]!.folder).toBe('Monsters/Goblins');
    expect(recipes.readRecipe({ source: 'x.png', folder: 7 })!.folder).toBe('');
  });

  it('starts with three folders, and knows a folder\'s parents once one is added', () => {
    expect(tokens.readFolders(undefined)).toEqual(['Monsters', 'NPCs', 'Player Characters']);
    expect(tokens.withFolder(['NPCs'], 'Monsters/Goblins/Casters')).toEqual(['Monsters', 'Monsters/Goblins', 'Monsters/Goblins/Casters', 'NPCs']);
    expect(tokens.readFolders([])).toEqual([]);
  });

  it('lists the folders inside a folder with the tokens in and below each', () => {
    expect(tokens.childFolders(['Monsters', 'NPCs'], made, '')).toEqual([
      { path: 'Monsters', name: 'Monsters', count: 3 },
      { path: 'NPCs', name: 'NPCs', count: 0 },
    ]);
    expect(tokens.childFolders([], made, 'Monsters')).toEqual([{ path: 'Monsters/Goblins', name: 'Goblins', count: 2 }]);
  });

  it('shows the tokens used last first, and only as many as asked', () => {
    expect(names(tokens.recent(made))).toEqual(['Aura Gemheart', 'Goblin Spearman', 'Red Dragon', 'Bone Shaman']);
    expect(names(tokens.recent(made, 2))).toEqual(['Aura Gemheart', 'Goblin Spearman']);
  });

  it('shows a folder\'s own tokens, and searches through the folders below it by name, tag and folder', () => {
    expect(names(tokens.tokensIn(made, { folder: 'Monsters' }))).toEqual(['Red Dragon']);
    expect(names(tokens.tokensIn(made, { folder: '' }))).toEqual(['Aura Gemheart']);
    expect(names(tokens.tokensIn(made, { folder: 'Monsters', text: 'gob' }))).toEqual(['Bone Shaman', 'Goblin Spearman']);
    expect(names(tokens.tokensIn(made, { text: 'SHAMAN' }))).toEqual(['Bone Shaman']);
    expect(names(tokens.tokensIn(made, { text: 'casters' }))).toEqual(['Bone Shaman']);
    expect(names(tokens.tokensIn(made, { tags: ['goblin', 'swamp'] }))).toEqual(['Goblin Spearman']);
    expect(names(tokens.tokensIn(made, { folder: 'Monsters/Goblins', text: 'dragon' }))).toEqual([]);
  });
});

describe('the filter by tag of the token list', () => {
  it('counts a tag once whatever its capitals, spelled as most tokens spell it, most used first', async () => {
    const model = (await import('../../src/tokenModel.js')).default;
    const recipes = [{ tags: ['Elf', 'rogue'] }, { tags: ['elf', 'Rogue'] }, { tags: ['Elf', 'Bard'] }, { tags: ['Rogue', 'elf', 'ELF'] }];
    expect(model.filterTags(recipes)).toEqual([{ name: 'Elf', count: 4 }, { name: 'Rogue', count: 3 }, { name: 'Bard', count: 1 }]);
    const named = recipes.map((recipe, at) => ({ ...recipe, name: `t${at}`, folder: '' }));
    expect(model.tokensIn(named, { text: '', tags: ['elf', 'ROGUE'], folder: '' }).map((recipe: { name: string }) => recipe.name)).toEqual(['t0', 't1', 't3']);
  });
});
