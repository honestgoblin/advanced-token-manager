import { describe, expect, it } from 'vitest';
import intake from '../../src/intakeModel.js';

// Advanced Token Manager's folder intake: a folder of pictures becomes rows to review.

describe('a folder of pictures for the libraries', () => {
  it('names a picture after its file, words apart and a capital in front', () => {
    expect(intake.nameOf('ring_gold-01.png')).toBe('Ring gold 01');
    expect(intake.nameOf('Rings/Fire/Ember Crown.webp')).toBe('Ember Crown');
    expect(intake.nameOf('___.png')).toBe('Untitled');
    expect(intake.nameOf(`${'a'.repeat(120)}.png`)).toHaveLength(80);
  });

  it('takes PNG, JPG and WebP files and nothing else', () => {
    expect(['a.png', 'b.JPG', 'c.jpeg', 'd.webp', 'e.gif', 'notes.txt', '.DS_Store', 'png'].filter(intake.isPicture)).toEqual(['a.png', 'b.JPG', 'c.jpeg', 'd.webp']);
  });

  it('reads the library from a folder on the way, the nearest first', () => {
    expect(intake.kindOf('Rings/gold.png')).toBe('frame');
    expect(intake.kindOf('Set/Backgrounds/cave.jpg')).toBe('backdrop');
    expect(intake.kindOf('Frames/backdrops/cave.jpg')).toBe('backdrop');
    expect(intake.kindOf('Art/cave.jpg')).toBeNull();
    expect(intake.kindOf('ring.png')).toBeNull();
  });

  it('offers the folders below the chosen one as tags, without the ones that name the library', () => {
    expect(intake.folderTags('My Set/Frames/Fire_Rings/Molten/a.png')).toEqual(['fire rings', 'molten']);
    expect(intake.folderTags('My Set/a.png')).toEqual([]);
    expect(intake.folderTags('a.png')).toEqual([]);
  });

  it('makes rows by path, each ticked, with the kind asked for where no folder says otherwise', () => {
    const { rows, more } = intake.rowsOf([{ path: 'Set/ring10.png' }, { path: 'Set/readme.txt' }, { path: 'Set/ring2.png' }, { path: 'Set/backdrops/Caves/deep.jpg' }], 'frame');
    expect(more).toBe(0);
    expect(rows.map((row: { path: string }) => row.path)).toEqual(['Set/backdrops/Caves/deep.jpg', 'Set/ring2.png', 'Set/ring10.png']);
    expect(rows[0]).toEqual({ path: 'Set/backdrops/Caves/deep.jpg', name: 'Deep', kind: 'backdrop', folderTags: ['caves'], tags: '', on: true });
    expect(rows[1]).toMatchObject({ name: 'Ring2', kind: 'frame', folderTags: [] });
  });

  it('stops at what one go takes and says how many are left', () => {
    const files = Array.from({ length: intake.MOST + 3 }, (_, at) => ({ path: `Set/${at}.png` }));
    const { rows, more } = intake.rowsOf(files, 'frame');
    expect(rows).toHaveLength(intake.MOST);
    expect(more).toBe(3);
  });

  it('joins a row\'s tags with those for all and its folders\', each once', () => {
    const row = { tags: 'Gold, fire', folderTags: ['fire', 'molten'] };
    expect(intake.tagsFor(row, 'promo, gold', true)).toEqual(['gold', 'fire', 'promo', 'molten']);
    expect(intake.tagsFor(row, '', false)).toEqual(['gold', 'fire']);
  });
});

describe('a folder of pictures for tokens', () => {
  it('makes rows of the stills, with their folders, and counts the moving pictures it leaves out', () => {
    const { rows, more, moving } = intake.tokenRowsOf([{ path: 'Set/Monsters/Goblin_Kin/scout.png' }, { path: 'Set/boss.webp' }, { path: 'Set/flame.gif' }, { path: 'Set/loop.webm' }, { path: 'Set/readme.md' }]);
    expect([more, moving]).toEqual([0, 2]);
    expect(rows).toEqual([
      { path: 'Set/boss.webp', name: 'Boss', folders: [], tags: '', on: true },
      { path: 'Set/Monsters/Goblin_Kin/scout.png', name: 'Scout', folders: ['Monsters', 'Goblin Kin'], tags: '', on: true },
    ]);
  });

  it('keeps the capitals of a token\'s tags, each tag once whatever its capitals', () => {
    const row = { tags: 'Goblinoid, scout', folders: ['Monsters', 'Goblin Kin'] };
    expect(intake.tokenTags(row, 'Forest, goblinoid', true)).toEqual(['Goblinoid', 'scout', 'Forest', 'Monsters', 'Goblin Kin']);
    expect(intake.tokenTags(row, '', false)).toEqual(['Goblinoid', 'scout']);
  });

  it('files a token in the folder for all, and below it in its own folders where asked', () => {
    const row = { folders: ['Monsters', 'Goblin Kin'] };
    expect(intake.tokenFolder('', row, false)).toBe('');
    expect(intake.tokenFolder('Campaign', row, false)).toBe('Campaign');
    expect(intake.tokenFolder('Campaign', row, true)).toBe('Campaign/Monsters/Goblin Kin');
    expect(intake.tokenFolder('', row, true)).toBe('Monsters/Goblin Kin');
  });
});
