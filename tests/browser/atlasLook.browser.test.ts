import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { installElementHelpers, loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Tokens saved as Atlas looks: on an Atlas that takes rings from a plugin (0.25 and later), a still
// token with a frame or a backdrop is saved as an Atlas look beside its picture. Atlas is a stand-in here that
// keeps the rings it is handed; what ATM wrote is read back the way Atlas reads a record file.

installElementHelpers();

interface Ring { id: string; name: string; source?: string; colouring: string; builtIn: boolean; opening: { x: number; y: number; radius: number }; span: number; picture: ArrayBuffer }
interface Frame { id: string; name: string; opening: number; tint: boolean }
interface Recipe { tokenId: string; imagePath: string; name: string }
interface Look { ring: string | null; colour?: string; art?: { picture: string; scale: number; x: number; y: number }; over?: { mask: string } | null; background?: unknown }
interface Store {
  list: (kind: string) => Frame[]; canSaveLooks: () => boolean;
  keepSource: (name: string, data: ArrayBuffer, extension: string) => Promise<string>; saveToken: (recipe: object, data: ArrayBuffer, extension: string, look?: object | null) => Promise<Recipe>;
}
interface Plugin { store: Store; openStudio: (start?: object) => Promise<void>; app: { plugins?: unknown } }
interface Compose { composeLook: (parts: { art: HTMLCanvasElement; placement: { zoom: number; x: number; y: number }; shape: unknown; maxSide?: number; ringed?: boolean }) => { art: HTMLCanvasElement; mask: HTMLCanvasElement | null; box: { width: number; height: number; x: number; y: number } } }

const compose = loadAtm<Compose>('compose.js');
const recipes = loadAtm<{ frameWidth: (opening: number) => number; STAGE: number }>('recipe.js');

function canvasOf(side: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  draw(canvas.getContext('2d')!);
  return canvas;
}
const blue = canvasOf(400, (c) => { c.fillStyle = '#0000ff'; c.fillRect(0, 0, 400, 400); });
const bytesOf = async (canvas: HTMLCanvasElement, type = 'image/png'): Promise<ArrayBuffer> => (await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), type))).arrayBuffer();
const at = (canvas: HTMLCanvasElement, x: number, y: number): number[] => [...canvas.getContext('2d')!.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data];

/** Atlas' rings as its plugin API offers them, kept in memory. */
function standInRings(): { api: { list: () => Ring[]; add: (ring: Omit<Ring, 'id' | 'builtIn'>) => Promise<Ring> }; added: Ring[] } {
  const added: Ring[] = [];
  return { added, api: {
    list: () => [{ id: 'atlas:iron', name: 'Iron', colouring: 'recolour', builtIn: true, opening: { x: 0, y: 0, radius: 0.8 }, span: 1, picture: new ArrayBuffer(0) }, ...added],
    add: async (ring) => {
      if (!(ring.picture instanceof ArrayBuffer)) throw new Error('rings.add: picture is no picture\'s bytes');
      const made = { ...ring, id: `ring-${added.length + 1}`, builtIn: false };
      added.push(made);
      return made;
    },
  } };
}

async function setUp(withRings = true): Promise<{ plugin: Plugin; vault: Vault; notices: string[]; rings: ReturnType<typeof standInRings> }> {
  const { obsidian, notices } = standInObsidian();
  const vault = new Vault();
  vault.folders.add('atlas-vtt/collections/QA');
  const plugin = await standInPlugin(vault) as unknown as Plugin;
  const rings = standInRings();
  if (withRings) plugin.app.plugins = { plugins: { 'atlas-vtt': { api: { rings: rings.api } } } };
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, loadAtm('cutoutShape.js'));
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  return { plugin, vault, notices, rings };
}

const SHAPE = [[0.3, 0], [0.7, 0], [0.7, 0.5], [0.3, 0.5]];
const lookOf = (vault: Vault, recipe: Recipe): Look | undefined => {
  const path = `atlas-vtt/collections/QA/tokens/${recipe.tokenId}.json`;
  return parseRecordFile(String(vault.files.get(path)), path)!.record!.look as Look | undefined;
};
const looksOf = (vault: Vault): string[] => [...vault.files.keys()].filter((path) => path.startsWith('ATM/looks/')).sort();

afterEach(() => {
  document.body.replaceChildren();
});

describe('the pictures of a look whose cutout Atlas draws', () => {
  it('are the same part of the stage, the disc and what shows over the frame: the art where the studio placed it, and the cutout\'s area in one color', () => {
    // Art two discs wide fills the stage; the cutout lets its top middle rise, half a disc over the disc
    const made = compose.composeLook({ art: blue, placement: { zoom: 2, x: 0, y: 0 }, shape: SHAPE });
    expect([made.art.width, made.art.height]).toEqual([made.mask.width, made.mask.height]);
    expect(made.box.width).toBeCloseTo(1.06, 2);
    expect(made.box.height).toBeCloseTo(1.53, 2);
    expect(made.box.x).toBeCloseTo(0, 2);
    expect(made.box.y).toBeCloseTo(-0.235, 2);
    expect(made.art.height / made.art.width).toBeCloseTo(1.53 / 1.06, 2);
    expect(at(made.art, 0.5, 0.5)).toEqual([0, 0, 255, 255]);
    // The cutout spans 0.3 to 0.7 of the stage, from its top to its middle
    expect(at(made.mask, 0.5, 0.2)[3]).toBe(255);
    expect(at(made.mask, 0.5, 0.8)[3]).toBe(0);
    expect(at(made.mask, 0.05, 0.2)[3]).toBe(0);
  });

  it('are the art alone, cut to the disc\'s box, for a token with a ring and no cutout', () => {
    const made = compose.composeLook({ art: blue, placement: { zoom: 2, x: 0, y: 0 }, shape: null });
    expect(made.mask).toBeNull();
    expect(made.box).toEqual({ width: 1.06, height: 1.06, x: 0, y: 0 });
    // Atlas' ring cuts the art: its corners stay
    expect(at(made.art, 0.02, 0.02)).toEqual([0, 0, 255, 255]);
  });

  it('are the art cut to the disc, and to what a cutout lets out of it, for a token without a ring', () => {
    const plain = compose.composeLook({ art: blue, placement: { zoom: 2, x: 0, y: 0 }, shape: null, ringed: false });
    expect(plain.mask).toBeNull();
    expect(plain.box).toEqual({ width: 1, height: 1, x: 0, y: 0 });
    expect(at(plain.art, 0.5, 0.5)).toEqual([0, 0, 255, 255]);
    expect(at(plain.art, 0.03, 0.03)[3]).toBe(0);

    // With a cutout over the top middle: the disc, and the art half a disc above it, in one picture
    const cut = compose.composeLook({ art: blue, placement: { zoom: 2, x: 0, y: 0 }, shape: SHAPE, ringed: false });
    expect(cut.mask).toBeNull();
    expect(cut.box.width).toBeCloseTo(1, 2);
    expect(cut.box.height).toBeCloseTo(1.5, 2);
    expect(cut.box.y).toBeCloseTo(-0.25, 2);
    expect(at(cut.art, 0.5, 0.05)).toEqual([0, 0, 255, 255]);
    expect(at(cut.art, 0.03, 0.05)[3]).toBe(0);
    expect(at(cut.art, 0.03, 0.97)[3]).toBe(0);
  });

  it('show the disc alone where the art inside the cutout does not reach past it', () => {
    const made = compose.composeLook({ art: blue, placement: { zoom: 1, x: 0, y: 0 }, shape: SHAPE });
    expect(made.box).toEqual({ width: 1.06, height: 1.06, x: 0, y: 0 });
  });

  it('take a painted area as they take corners, without what the brush erased again', () => {
    const strokes = [{ mode: 'keep', size: 0.2, points: [0.5, 0.05, 0.5, 0.45] }, { mode: 'remove', size: 0.1, points: [0.45, 0.4, 0.55, 0.4] }];
    const made = compose.composeLook({ art: blue, placement: { zoom: 2, x: 0, y: 0 }, shape: { kind: 'brush', strokes } });
    // The stroke runs down the middle from near the top; the part shown starts where it does
    const stage = (y: number): number => (y * 2 - 1 - (made.box.y - made.box.height / 2)) / made.box.height;
    expect(at(made.mask, 0.5, stage(0.2))[3]).toBe(255);
    expect(at(made.mask, 0.5, stage(0.4))[3]).toBe(0);
    expect(at(made.mask, 0.05, stage(0.2))[3]).toBe(0);
  });

  it('are no wider than asked', () => {
    const large = canvasOf(3000, (c) => { c.fillStyle = '#0000ff'; c.fillRect(0, 0, 3000, 3000); });
    expect(compose.composeLook({ art: large, placement: { zoom: 2, x: 0, y: 0 }, shape: [[0, 0], [1, 0], [1, 1], [0, 1]] }).art.width).toBe(1536);
  });
});

describe('a token saved as an Atlas look', () => {
  it('is a look on an Atlas that takes rings from a plugin, and its picture alone on one that does not', async () => {
    const { plugin } = await setUp();
    expect(plugin.store.canSaveLooks()).toBe(true);

    // An Atlas before 0.25: the studio says nothing of looks, and the record states none
    const bare = await setUp(false);
    expect(bare.plugin.store.canSaveLooks()).toBe(false);
    const frame = bare.plugin.store.list('frame')[0]!;
    const source = await bare.plugin.store.keepSource('Scout', await bytesOf(blue), 'png');
    const recipe = { name: 'Scout', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1.5, x: 0, y: 0 }, frame: { id: frame.id }, backdrop: null, cutout: SHAPE };
    const baked = await bare.plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp');
    await bare.plugin.openStudio({ recipe: { ...recipe, ...baked } });
    const studio = document.querySelector<HTMLElement>('.atm-studio')!;
    await vi.waitFor(() => expect(studio.textContent).toContain('The cutout reaches past the frame, so the frame is drawn at'));
    expect(studio.textContent).not.toContain('Atlas look');
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__step')].find((step) => step.textContent!.includes('Finish'))!.click();
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__foot button')].find((button) => button.textContent!.includes('Save token'))!.click();
    await vi.waitFor(() => expect(bare.notices).toContain('ATM: "Scout" is updated.'));
    expect(lookOf(bare.vault, baked)).toBeUndefined();
    expect(looksOf(bare.vault)).toEqual([]);
  });

  it('goes from the studio into the record as a look, with its frame registered as an Atlas ring once', async () => {
    const { plugin, vault, notices, rings } = await setUp();
    const frame = plugin.store.list('frame')[0]!;
    const source = await plugin.store.keepSource('Scout', await bytesOf(blue), 'png');
    const recipe = { name: 'Scout', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1.5, x: 0, y: 0 }, frame: { id: frame.id, color: '#ff8000' }, backdrop: { kind: 'color', color: '#112233' }, cutout: SHAPE };
    // Saved first as the picture alone, as on an older Atlas
    const baked = await plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp');
    expect(lookOf(vault, baked)).toBeUndefined();
    expect(rings.added).toHaveLength(0);

    await plugin.openStudio({ recipe: { ...recipe, ...baked } });
    const studio = document.querySelector<HTMLElement>('.atm-studio')!;
    await vi.waitFor(() => expect(studio.querySelector('.atm-studio__shown canvas')).not.toBeNull());
    await vi.waitFor(() => expect(studio.textContent).toContain('Saved as an Atlas look: on the map the frame keeps its full size'));
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__step')].find((step) => step.textContent!.includes('Finish'))!.click();
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__foot button')].find((button) => button.textContent!.includes('Save token'))!.click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Scout" is updated.'));

    expect(rings.added).toHaveLength(1);
    expect(rings.added[0]).toMatchObject({ name: frame.name, source: `advanced-token-manager:${frame.id}`, span: 1, colouring: frame.tint ? 'recolour' : 'none', opening: { x: 0, y: 0, radius: frame.opening } });
    const look = lookOf(vault, baked)!;
    expect(look.ring).toBe('ring-1');
    expect(look.background).toEqual({ colour: '#112233' });
    // Art 1.5 discs wide inside a cutout over its top middle: the disc and a quarter disc above it
    expect(look.art!.x).toBeCloseTo(0, 2);
    expect(look.art!.scale).toBeCloseTo(1.28 / recipes.frameWidth(frame.opening), 1);
    expect(look.art!.y).toBeLessThan(0);
    expect(looksOf(vault)).toEqual([look.art!.picture, look.over!.mask].sort());
    expect(look.art!.picture).toMatch(new RegExp(`^ATM/looks/${baked.tokenId}/art_\\d+\\.webp$`));
    // The token keeps its picture, which holds the frame and the cutout for every reader without looks
    expect(vault.files.has(baked.imagePath)).toBe(true);
  });

  it('goes into the record as a look without a cutout too: a frame alone as a ring with the art inside it, a backdrop alone with no ring', async () => {
    const { plugin, vault, notices, rings } = await setUp();
    const frame = plugin.store.list('frame')[0]!;
    const saved = async (name: string, look: object): Promise<Recipe> => {
      document.body.replaceChildren();
      const source = await plugin.store.keepSource(name, await bytesOf(blue), 'png');
      const recipe = { name, tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1.5, x: 0, y: 0 }, frame: null, backdrop: null, cutout: null, ...look };
      const baked = await plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp');
      await plugin.openStudio({ recipe: { ...recipe, ...baked } });
      const studio = document.querySelector<HTMLElement>('.atm-studio')!;
      await vi.waitFor(() => expect(studio.textContent).toContain('Saved as an Atlas look: its ring, color, backdrop and art, and from Atlas 0.26 whether it is drawn in 3D, can be changed in Atlas too.'));
      [...studio.querySelectorAll<HTMLElement>('.atm-studio__step')].find((step) => step.textContent!.includes('Finish'))!.click();
      [...studio.querySelectorAll<HTMLElement>('.atm-studio__foot button')].find((button) => button.textContent!.includes('Save token'))!.click();
      await vi.waitFor(() => expect(notices).toContain(`ATM: "${name}" is updated.`));
      return baked;
    };

    const framed = await saved('Framed', { frame: { id: frame.id } });
    const ringed = lookOf(vault, framed)!;
    expect(ringed.ring).toBe('ring-1');
    expect(ringed.over).toBeNull();
    expect(ringed.background).toBeNull();
    // To the pixel the picture was cut at
    expect(ringed.art!.x).toBeCloseTo(0, 2);
    expect(ringed.art!.y).toBeCloseTo(0, 2);
    expect(ringed.art!.scale).toBeCloseTo(1.06 / recipes.frameWidth(frame.opening), 2);
    expect(looksOf(vault).filter((path) => path.includes(framed.tokenId))).toEqual([ringed.art!.picture]);

    const backed = await saved('Backed', { backdrop: { kind: 'color', color: '#112233' } });
    const bare = lookOf(vault, backed)!;
    expect(bare).toMatchObject({ ring: null, over: null, background: { colour: '#112233' } });
    for (const [key, value] of [['scale', 1], ['x', 0], ['y', 0]] as const) expect(bare.art![key]).toBeCloseTo(value, 2);
    expect(bare).not.toHaveProperty('colour');
    expect(looksOf(vault).filter((path) => path.includes(backed.tokenId))).toEqual([bare.art!.picture]);
    expect(rings.added).toHaveLength(1);

    // A token that is its picture alone has no parts to state
    const source = await plugin.store.keepSource('Whole', await bytesOf(blue), 'png');
    const whole = await plugin.store.saveToken({ name: 'Whole', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1, x: 0, y: 0 }, frame: null, backdrop: null, cutout: null }, await bytesOf(blue, 'image/webp'), 'webp');
    document.body.replaceChildren();
    await plugin.openStudio({ recipe: (plugin.store as unknown as { recipes: Record<string, object> }).recipes[whole.tokenId] });
    const studio = document.querySelector<HTMLElement>('.atm-studio')!;
    await vi.waitFor(() => expect(studio.textContent).toContain('the token is the whole picture'));
    expect(studio.textContent).not.toContain('Atlas look');
  });

  it('gets new pictures at each save, loses the old ones, and uses the ring it has', async () => {
    const { plugin, vault, rings } = await setUp();
    const frame = plugin.store.list('frame')[0]!;
    const source = await plugin.store.keepSource('Scout', await bytesOf(blue), 'png');
    const recipe = { name: 'Scout', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1, x: 0, y: 0 }, frame: { id: frame.id }, backdrop: null, cutout: SHAPE };
    const parts = { frame, color: null, backdrop: null, box: { width: 2, height: 2, x: 0, y: 0 }, art: { data: await bytesOf(blue, 'image/webp'), extension: 'webp' }, mask: { data: await bytesOf(blue), extension: 'png' } };
    const first = await plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp', parts);
    const before = lookOf(vault, first)!;
    expect(before.background).toBeNull();
    expect(before).not.toHaveProperty('colour');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const again = await plugin.store.saveToken({ ...recipe, ...first }, await bytesOf(blue, 'image/webp'), 'webp', parts);
    const after = lookOf(vault, again)!;
    expect(after.art!.picture).not.toBe(before.art!.picture);
    expect(looksOf(vault)).toEqual([after.art!.picture, after.over!.mask].sort());
    expect(rings.added).toHaveLength(1);

    // Saved without a look again, as on an older Atlas: the picture alone, without Atlas' ring
    const plain = await plugin.store.saveToken({ ...recipe, ...again }, await bytesOf(blue, 'image/webp'), 'webp');
    // What the token had of 3D stays with it
    expect(lookOf(vault, plain)).toEqual({ ring: null, depth: true });
    expect(looksOf(vault)).toEqual([]);
  });

  it('says in the studio what was changed in Atlas since, before a save puts ATM\'s look back', async () => {
    const { plugin, vault, notices } = await setUp();
    const frame = plugin.store.list('frame')[0]!;
    const source = await plugin.store.keepSource('Scout', await bytesOf(blue), 'png');
    const recipe = { name: 'Scout', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1.5, x: 0, y: 0 }, frame: { id: frame.id }, backdrop: null, cutout: SHAPE };
    const parts = { frame, color: null, backdrop: null, box: { width: 2, height: 2, x: 0, y: 0 }, art: { data: await bytesOf(blue, 'image/webp'), extension: 'webp' }, mask: { data: await bytesOf(blue), extension: 'png' } };
    const kept = await plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp', parts);
    const shown = async (): Promise<HTMLElement> => {
      document.body.replaceChildren();
      await plugin.openStudio({ recipe: (plugin.store as unknown as { recipes: Record<string, object> }).recipes[kept.tokenId] });
      const studio = document.querySelector<HTMLElement>('.atm-studio')!;
      await vi.waitFor(() => expect(studio.textContent).toContain('Pull the token to move the art'));
      await new Promise((resolve) => setTimeout(resolve, 150));
      return studio;
    };
    expect((await shown()).textContent).not.toContain('Changed in Atlas');

    // The user gives the token another ring and color in Atlas' asset manager
    const path = `atlas-vtt/collections/QA/tokens/${kept.tokenId}.json`;
    const file = JSON.parse(String(vault.files.get(path))) as { atlasRecord: { look: Look } };
    Object.assign(file.atlasRecord.look, { ring: 'atlas:oak', colour: '#e93147' });
    vault.files.set(path, JSON.stringify(file));
    const studio = await shown();
    expect(studio.querySelector('.atm-studio__note')!.textContent).toContain('Changed in Atlas since you saved this token here: ring and ring color. Saving here puts ATM\'s version back; cancel to keep what Atlas has.');

    // Saved all the same: ATM's look is back, and the next time nothing differs
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__step')].find((step) => step.textContent!.includes('Finish'))!.click();
    [...studio.querySelectorAll<HTMLElement>('.atm-studio__foot button')].find((button) => button.textContent!.includes('Save token'))!.click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Scout" is updated.'));
    expect(lookOf(vault, kept)!.ring).toBe('ring-1');
    expect((await shown()).textContent).not.toContain('Changed in Atlas');
  });

  it('keeps its pictures when ATM forgets a token Atlas still has, and loses them when Atlas has deleted the token', async () => {
    const { plugin, vault } = await setUp();
    const frame = plugin.store.list('frame')[0]!;
    const store = plugin.store as unknown as { forget(id: string): Promise<void> };
    const made = async (name: string) => {
      const source = await plugin.store.keepSource(name, await bytesOf(blue), 'png');
      const recipe = { name, tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1.5, x: 0, y: 0 }, frame: { id: frame.id }, backdrop: null, cutout: SHAPE };
      const parts = { frame, color: null, backdrop: null, box: { width: 2, height: 2, x: 0, y: 0 }, art: { data: await bytesOf(blue, 'image/webp'), extension: 'webp' }, mask: { data: await bytesOf(blue), extension: 'png' } };
      return plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp', parts);
    };
    const pictures = (id: string): string[] => [...vault.files.keys()].filter((path) => path.startsWith(`ATM/looks/${id}/`));

    const stays = await made('Stays');
    await store.forget(stays.tokenId);
    expect(pictures(stays.tokenId)).toHaveLength(2);
    expect(vault.files.has(lookOf(vault, stays)!.art!.picture)).toBe(true);

    // Atlas deletes a token: its record and its art go, ATM's pictures for the look are left
    const goes = await made('Goes');
    vault.files.delete(`atlas-vtt/collections/QA/tokens/${goes.tokenId}.json`);
    vault.files.delete(goes.imagePath);
    expect(pictures(goes.tokenId)).toHaveLength(2);
    await store.forget(goes.tokenId);
    expect(pictures(goes.tokenId)).toEqual([]);
  });

  it('is saved as its picture alone, and says so, where Atlas refuses the frame', async () => {
    const { plugin, vault, notices, rings } = await setUp();
    rings.api.add = async () => { throw new Error('rings.add: picture has 20000000 bytes, more than 16777216.'); };
    const frame = plugin.store.list('frame')[0]!;
    const source = await plugin.store.keepSource('Scout', await bytesOf(blue), 'png');
    const recipe = { name: 'Scout', tags: [], size: 1, collection: 'QA', folder: '', source, art: { zoom: 1, x: 0, y: 0 }, frame: { id: frame.id }, backdrop: null, cutout: SHAPE };
    const parts = { frame, color: null, backdrop: null, box: { width: 2, height: 2, x: 0, y: 0 }, art: { data: await bytesOf(blue, 'image/webp'), extension: 'webp' }, mask: { data: await bytesOf(blue), extension: 'png' } };
    const kept = await plugin.store.saveToken(recipe, await bytesOf(blue, 'image/webp'), 'webp', parts);
    expect(lookOf(vault, kept)).toBeUndefined();
    expect(looksOf(vault)).toEqual([]);
    expect(notices.some((notice) => notice.includes('Atlas did not take the frame as a ring'))).toBe(true);
  });
});
