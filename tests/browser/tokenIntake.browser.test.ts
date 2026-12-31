import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's bulk token creation, used as a user uses it: a folder of portraits is chosen,
// one template is laid over all of them, and each is named, tagged, edited or saved from one list.

interface Recipe { name: string; tags: string[]; size: number; tokenId: string; imagePath: string; source: string; collection: string; folder: string; template: string; frame: { id: string; color?: string } | null; backdrop: { kind: string; color?: string } | null }
interface Entry { id: string; name: string }
interface Store { recipes: Record<string, Recipe>; list: (kind: string) => Entry[]; addAll: (items: object[]) => Promise<Entry[]>; addTemplate: (name: string, look: object) => Promise<{ id: string }> }
interface Plugin { app: unknown; store: Store; makeBulkTokens: (host: HTMLElement) => void }

async function png(draw: (c: CanvasRenderingContext2D) => void, side = 240): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  draw(canvas.getContext('2d')!);
  return new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
}
const figure = (color: string): Promise<Blob> => png((c) => { c.fillStyle = color; c.beginPath(); c.ellipse(120, 120, 70, 110, 0, 0, Math.PI * 2); c.fill(); });
const ring = (): Promise<Blob> => png((c) => { c.fillStyle = '#c08a2a'; c.beginPath(); c.arc(120, 120, 120, 0, Math.PI * 2); c.arc(120, 120, 90, 0, Math.PI * 2, true); c.fill(); });

async function setUp(): Promise<{ plugin: Plugin; vault: Vault; notices: string[]; template: string; frame: string }> {
  const { obsidian, notices } = standInObsidian();
  const vault = new Vault();
  vault.folders.add('atlas-vtt/collections/Default');
  const plugin = (await standInPlugin(vault)) as unknown as Plugin;
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, loadAtm('cutoutShape.js'));
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  const [frame] = await plugin.store.addAll([{ kind: 'frame', facts: { name: 'Brass Cogs', tags: [], tint: false, opening: 0.75 }, data: await (await ring()).arrayBuffer(), extension: 'png' }]);
  const template = await plugin.store.addTemplate('Standard Monster', { frame: { id: frame!.id }, backdrop: { kind: 'color', color: '#102030' } });
  return { plugin, vault, notices, template: template.id, frame: frame!.id };
}

const intake = (): HTMLElement => document.querySelector<HTMLElement>('.atm-intake')!;
const studio = (): HTMLElement => document.querySelector<HTMLElement>('.atm-studio')!;
const row = (file: string): HTMLElement => intake().querySelector<HTMLElement>(`.atm-intake__row[data-path="${file}"]`)!;
const field = (file: string, what: string): HTMLInputElement => row(file).querySelector<HTMLInputElement>(`input[aria-label^="${what}"]`)!;
const button = (file: string, what: string): HTMLButtonElement => row(file).querySelector<HTMLButtonElement>(`button[aria-label^="${what}"]`)!;
const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
function set(element: HTMLInputElement | HTMLSelectElement, value: string, event = 'input'): void {
  element.value = value;
  element.dispatchEvent(new Event(event));
}
const control = <T extends HTMLElement>(root: HTMLElement, name: string, selector: string): T => root.querySelector<T>(`.setting-item[data-name="${name}"] ${selector}`)!;
const count = (): string => intake().querySelector('.atm-pack__count')!.textContent!;

/** Chooses a folder of two figures, a file that is no picture and a moving one, and waits for the tokens to be drawn. */
async function chosen(plugin: Plugin): Promise<void> {
  plugin.makeBulkTokens(document.body);
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  expect(input.hasAttribute('webkitdirectory')).toBe(true);
  const transfer = new DataTransfer();
  transfer.items.add(new File([await figure('#2e8b3d')], 'goblin_scout.png', { type: 'image/png' }));
  transfer.items.add(new File([await figure('#8b2e2e')], 'orc-chief.png', { type: 'image/png' }));
  transfer.items.add(new File(['no picture, whatever its name'], 'broken.png', { type: 'image/png' }));
  transfer.items.add(new File(['GIF89a'], 'flame.gif', { type: 'image/gif' }));
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(row('orc-chief.png')?.querySelector('canvas')).not.toBeNull());
  await vi.waitFor(() => expect(row('broken.png').textContent).toContain('could not be read'));
}

async function pictureAt(vault: Vault, path: string): Promise<{ side: [number, number]; pixel: (x: number, y: number) => number[] }> {
  const bitmap = await createImageBitmap(new Blob([vault.files.get(path) as ArrayBuffer]));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const c = canvas.getContext('2d')!;
  c.drawImage(bitmap, 0, 0);
  return { side: [bitmap.width, bitmap.height], pixel: (x, y) => [...c.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data] };
}

afterEach(() => { document.body.replaceChildren(); });

describe('making bulk tokens', () => {
  it('lists the stills with a name from each file, and says what it leaves out', async () => {
    const { plugin } = await setUp();
    await chosen(plugin);
    expect([...intake().querySelectorAll('.atm-intake__file')].map((file) => file.textContent)).toEqual(['broken.png', 'goblin_scout.png', 'orc-chief.png']);
    expect(field('goblin_scout.png', 'Name').value).toBe('Goblin scout');
    expect(intake().textContent).toContain('1 moving picture (GIF, WebM, MP4) is left out');
    expect(intake().querySelector('.modal-title')!.textContent).toBe('Make bulk tokens');
    expect(count()).toBe('2 tokens to save.');
    expect(button('broken.png', 'Save').disabled).toBe(true);
    expect(control<HTMLSelectElement>(intake(), 'Add to collection', 'select').value).toBe('Default');
  });

  it('gives every token the template\'s look and its name and tags, and saves them all at once', async () => {
    const { plugin, vault, notices, template, frame } = await setUp();
    await chosen(plugin);
    set(control<HTMLSelectElement>(intake(), 'Template', 'select'), template, 'change');
    set(control<HTMLSelectElement>(intake(), 'Size', 'select'), '1.5', 'change');
    set(control<HTMLSelectElement>(intake(), 'Folder', 'select'), 'Monsters', 'change');
    set(control<HTMLInputElement>(intake(), 'Tags for all', 'input'), 'Horde');
    set(field('goblin_scout.png', 'Tags'), 'Scout');
    set(field('orc-chief.png', 'Name'), 'Orc Chief');
    byText(intake(), 'button', 'Save all and close').click();
    await vi.waitFor(() => expect(notices.at(-1)).toBe('ATM: added 2 tokens to the collection "Default". Open any of them from the token panel to change it.'));
    expect(document.querySelector('.atm-intake')).toBeNull();

    const recipes = Object.values(plugin.store.recipes).sort((a, b) => a.name.localeCompare(b.name));
    expect(recipes.map((recipe) => recipe.name)).toEqual(['Goblin scout', 'Orc Chief']);
    const [goblin, orc] = recipes;
    expect(goblin).toMatchObject({ tags: ['Scout', 'Horde'], size: 1.5, collection: 'Default', folder: 'Monsters', template, frame: { id: frame }, backdrop: { kind: 'color', color: '#102030' } });
    expect(orc!.tags).toEqual(['Horde']);
    expect(goblin!.source).toMatch(/^ATM\/sources\//);
    expect(vault.files.has(goblin!.source)).toBe(true);
    expect(goblin!.imagePath).toMatch(/^atlas-vtt\/collections\/Default\/tokens\/Monsters\/Goblin_scout_.*\.webp$/);
    const token = await pictureAt(vault, goblin!.imagePath);
    expect(token.side[0]).toBe(token.side[1]);
    // The frame's brass at the top, the figure's green over the backdrop in the middle
    const [r, g, b, a] = token.pixel(0.5, 0.04);
    expect(a).toBeGreaterThan(250);
    expect(r).toBeGreaterThan(b! + 60);
    expect(token.pixel(0.5, 0.5)[1]).toBeGreaterThan(token.pixel(0.5, 0.5)[0]! + 40);
    const recordPath = `atlas-vtt/collections/Default/tokens/${goblin!.tokenId}.json`;
    expect(parseRecordFile(String(vault.files.get(recordPath)), recordPath)?.record).toMatchObject({ type: 'token', name: 'Goblin scout', collection: 'Default', size: 1.5, showRing: false, imagePath: goblin!.imagePath });
  });

  it('saves each token as an Atlas look where the experiment is on, with the template\'s frame as one ring for all of them', async () => {
    const { plugin, vault, notices, template, frame } = await setUp();
    // Atlas' rings as its plugin API offers them, kept in memory
    const added: { id: string; source: string }[] = [];
    (plugin.app as { plugins?: unknown }).plugins = { plugins: { 'atlas-vtt': { api: { rings: {
      list: () => added.map((one) => ({ ...one, builtIn: false, colouring: 'none' })),
      add: async (one: { source: string }) => { const made = { id: `ring-${added.length + 1}`, source: one.source }; added.push(made); return made; },
    } } } } };
    await (plugin.store as unknown as { setNativeCutouts: (on: boolean) => Promise<void> }).setNativeCutouts(true);
    await chosen(plugin);
    set(control<HTMLSelectElement>(intake(), 'Template', 'select'), template, 'change');
    byText(intake(), 'button', 'Save all and close').click();
    await vi.waitFor(() => expect(notices.at(-1)).toContain('ATM: added 2 tokens'));

    expect(added).toEqual([{ id: 'ring-1', source: `advanced-token-manager:${frame}` }]);
    for (const recipe of Object.values(plugin.store.recipes)) {
      const recordPath = `atlas-vtt/collections/Default/tokens/${recipe.tokenId}.json`;
      const look = parseRecordFile(String(vault.files.get(recordPath)), recordPath)!.record!.look as { ring: string; over: null; background: unknown; art: { picture: string } };
      expect(look).toMatchObject({ ring: 'ring-1', over: null, background: { colour: '#102030' } });
      expect(look.art.picture).toMatch(new RegExp(`^ATM/looks/${recipe.tokenId}/art_\\d+\\.webp$`));
      expect(vault.files.has(look.art.picture)).toBe(true);
      // The picture with everything in it stays, for every reader without looks
      expect(vault.files.has(recipe.imagePath)).toBe(true);
    }
  });

  it('saves one row alone, and then opens that token in the studio as any token', async () => {
    const { plugin } = await setUp();
    await chosen(plugin);
    button('orc-chief.png', 'Save').click();
    await vi.waitFor(() => expect(row('orc-chief.png').classList.contains('is-saved')).toBe(true));
    expect(Object.values(plugin.store.recipes).map((recipe) => recipe.name)).toEqual(['Orc chief']);
    expect(button('orc-chief.png', 'Save').textContent).toBe('Saved');
    expect(button('orc-chief.png', 'Save').disabled).toBe(true);
    expect(field('orc-chief.png', 'Name').disabled).toBe(true);
    expect(count()).toBe('1 token to save. 1 saved.');
    button('orc-chief.png', 'Edit').click();
    await vi.waitFor(() => expect(studio()?.querySelector('.modal-title')?.textContent).toBe('Edit token: Orc chief'));
  });

  it('takes a row through the studio before it is saved, and keeps the look it got there', async () => {
    const { plugin, notices, template } = await setUp();
    await chosen(plugin);
    set(control<HTMLSelectElement>(intake(), 'Template', 'select'), template, 'change');
    button('goblin_scout.png', 'Edit').click();
    await vi.waitFor(() => expect(studio()?.querySelector('.atm-studio__shown canvas')).not.toBeNull());
    expect(studio().querySelector('.modal-title')!.textContent).toBe('Edit before saving: Goblin scout');
    byText(studio(), '.atm-studio__step', 'Frame').click();
    expect(studio().querySelector('button[aria-label="Brass Cogs"]')!.getAttribute('aria-pressed')).toBe('true');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    byText(studio(), '.atm-studio__step', 'Finish').click();
    set(control<HTMLInputElement>(studio(), 'Name', 'input'), 'Grik');
    expect([...studio().querySelectorAll<HTMLElement>('.atm-studio__foot button')].filter((one) => !one.classList.contains('atm-hidden')).map((one) => one.textContent)).toEqual(['Cancel', 'Back', 'Done']);
    byText(studio(), '.atm-studio__foot button', 'Done').click();
    expect(document.querySelector('.atm-studio')).toBeNull();
    expect(Object.values(plugin.store.recipes)).toHaveLength(0);
    expect(field('goblin_scout.png', 'Name').value).toBe('Grik');
    expect(row('goblin_scout.png').textContent).toContain('Edited');
    await vi.waitFor(() => expect(row('goblin_scout.png').querySelector('canvas')).not.toBeNull());

    // Another template for all leaves the edited row as it is
    set(control<HTMLSelectElement>(intake(), 'Template', 'select'), '', 'change');
    byText(intake(), 'button', 'Save all and close').click();
    await vi.waitFor(() => expect(notices.at(-1)).toContain('added 2 tokens'));
    const recipes = Object.values(plugin.store.recipes).sort((a, b) => a.name.localeCompare(b.name));
    expect(recipes.map((recipe) => [recipe.name, recipe.frame?.id ?? null, recipe.template])).toEqual([['Grik', 'builtin:band', template], ['Orc chief', null, '']]);
  });

  it('saves only what is ticked', async () => {
    const { plugin, notices } = await setUp();
    await chosen(plugin);
    row('goblin_scout.png').querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    expect(count()).toBe('1 token to save.');
    byText(intake(), 'button', 'Save all and close').click();
    await vi.waitFor(() => expect(notices.at(-1)).toContain('added 1 token to the collection "Default"'));
    expect(Object.values(plugin.store.recipes).map((recipe) => recipe.name)).toEqual(['Orc chief']);
  });
});
