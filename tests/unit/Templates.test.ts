import { describe, expect, it } from 'vitest';
import shape from '../../src/cutoutShape.js';
import recipes from '../../src/recipe.js';
import templates from '../../src/templateModel.js';

// Advanced Token Manager's token templates, and the cutout a user paints with the brush: what is
// kept of each in the plugin's data, and how it is read back.

const stroke = (mode: string, points: number[], size = 0.05): { mode: string; size: number; points: number[] } => ({ mode, size, points });

describe('a cutout painted with the brush', () => {
  it('is read back with its strokes held inside the art, beside the cutout of corners', () => {
    const painted = shape.readCutout({ kind: 'brush', strokes: [stroke('keep', [0.2, 0.1, 1.6, -2]), stroke('remove', [0.5, 0.5], 9), { mode: 'wave', points: [0, 0] }] });
    expect(painted).toEqual({ kind: 'brush', strokes: [stroke('keep', [0.2, 0.1, 1, 0]), stroke('remove', [0.5, 0.5], 0.3)] });
    expect(shape.isBrush(painted)).toBe(true);
    const corners = shape.readCutout([[0, 0], [2, 0], [0.5, 0.5]]);
    expect(corners).toEqual([[0, 0], [1, 0], [0.5, 0.5]]);
    expect(shape.isBrush(corners)).toBe(false);
    expect(shape.isBrush(null)).toBe(false);
  });

  it('is none when nothing was painted in: no stroke, or only strokes that take away', () => {
    expect(shape.readCutout({ kind: 'brush', strokes: [] })).toBeNull();
    expect(shape.readCutout({ kind: 'brush', strokes: [stroke('remove', [0.5, 0.5])] })).toBeNull();
    expect(shape.readCutout({ kind: 'lasso', strokes: [stroke('keep', [0.5, 0.5])] })).toBeNull();
    expect(shape.readCutout('brush')).toBeNull();
    // What was erased before the first paint took nothing, and is not kept
    expect(shape.readCutout({ kind: 'brush', strokes: [stroke('remove', [0.1, 0.1]), stroke('keep', [0.5, 0.5])] })!.strokes).toHaveLength(1);
  });

  it('stays in a token\'s recipe, as does the template the token\'s look came from', () => {
    const recipe = recipes.readRecipe({ source: 'ATM/sources/elf.png', frame: { id: 'a' }, cutout: { kind: 'brush', strokes: [stroke('keep', [0.4, 0.1, 0.6, 0.3])] }, template: 'template-1' })!;
    expect(recipe.cutout).toEqual({ kind: 'brush', strokes: [stroke('keep', [0.4, 0.1, 0.6, 0.3])] });
    expect(recipe.template).toBe('template-1');
    expect(recipes.isPlain(recipe)).toBe(false);
    expect(recipes.readRecipe({ source: 's.png', template: 7 })!.template).toBe('');
    expect(recipes.newRecipe().template).toBe('');
  });
});

describe('a token template', () => {
  const stored = [
    { id: 't1', name: '  Moon   Tribe ', frame: { id: 'builtin:band', color: '#C9A227' }, backdrop: { kind: 'color', color: '#102030' }, cutout: [[0, 0], [1, 0], [1, 1]], art: { zoom: 2 } },
    { id: 't2', name: 'Standard Monster', frame: { id: 'frame-1' }, backdrop: { kind: 'image', id: 'backdrop-1' } },
    { id: 't2', name: 'Same id again' },
    { id: 't3', name: '   ' },
    { name: 'No id' },
    'not a template',
  ];

  it('is read back as its name, frame with colour and backdrop, and nothing of one picture', () => {
    expect(templates.readTemplates(stored)).toEqual([
      { id: 't1', name: 'Moon Tribe', frame: { id: 'builtin:band', color: '#c9a227' }, backdrop: { kind: 'color', color: '#102030' } },
      { id: 't2', name: 'Standard Monster', frame: { id: 'frame-1' }, backdrop: { kind: 'image', id: 'backdrop-1' } },
    ]);
    expect(templates.readTemplates(undefined)).toEqual([]);
    expect(templates.readTemplates({ t1: stored[0] })).toEqual([]);
  });

  it('knows whether a token still has its look', () => {
    const [moon] = templates.readTemplates(stored);
    const recipe = { ...recipes.newRecipe(), frame: { id: 'builtin:band', color: '#c9a227' }, backdrop: { kind: 'color', color: '#102030' }, cutout: [[0, 0], [1, 0], [0, 1]] };
    expect(templates.sameLook(moon, recipe)).toBe(true);
    expect(templates.sameLook(moon, { ...recipe, frame: { id: 'builtin:band', color: '#ff0000' } })).toBe(false);
    expect(templates.sameLook(moon, { ...recipe, frame: { id: 'builtin:band' } })).toBe(false);
    expect(templates.sameLook(moon, { ...recipe, backdrop: null })).toBe(false);
    expect(templates.lookOf(recipe)).toEqual({ frame: recipe.frame, backdrop: recipe.backdrop });
    expect(templates.isBare(templates.lookOf(recipes.newRecipe()))).toBe(true);
    expect(templates.isBare(templates.lookOf(recipe))).toBe(false);
  });

  it('keeps names apart whatever their capitals, and lets a template keep its own', () => {
    const list = templates.readTemplates(stored);
    expect(templates.nameTaken(list, ' moon tribe ')).toBe(true);
    expect(templates.nameTaken(list, 'Moon Tribe', 't1')).toBe(false);
    expect(templates.nameTaken(list, 'Sun Tribe')).toBe(false);
    expect(templates.nameOf('x'.repeat(200))).toHaveLength(templates.MAX_NAME);
    expect(templates.byName(list).map((template) => template.name)).toEqual(['Moon Tribe', 'Standard Monster']);
  });
});
