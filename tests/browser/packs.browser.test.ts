import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's packs, used as two users use them: one adds a folder of pictures, makes a
// token, chooses what to share and exports a pack, the other opens that file, looks at it and adds it.

interface Entry { id: string; name: string; file: string; tags: string[]; star: boolean; opening?: number; tint?: boolean; pack?: string; credit?: string }
interface Recipe { name: string; tags: string[]; tokenId: string; imagePath: string; source: string; collection: string; folder: string; frame: { id: string; color?: string } | null; pack?: string; credit?: string }
interface Store { list: (kind: string) => Entry[]; recipes: Record<string, Recipe>; lastCollection: string; addAll: (items: object[]) => Promise<Entry[]>; change: (kind: string, id: string, changes: object) => Promise<void> }
interface Parts {
  PackExport: new (app: unknown, store: Store) => { open: () => Promise<void> };
  openPack: (app: unknown, store: Store, data: string | ArrayBuffer) => Promise<void>;
  choosePack: (app: unknown, store: Store, host: HTMLElement) => void;
}
interface Plugin { app: unknown; store: Store; openStudio: (start?: object) => Promise<void>; addFolder: (host: HTMLElement, kind: string) => void }
interface User { app: unknown; store: Store; vault: Vault; notices: string[]; parts: Parts; plugin: Plugin }

async function png(color: string, ring: boolean): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 120;
  const c = canvas.getContext('2d')!;
  c.fillStyle = color;
  if (ring) { c.beginPath(); c.arc(60, 60, 60, 0, Math.PI * 2); c.arc(60, 60, 45, 0, Math.PI * 2, true); c.fill(); } else c.fillRect(0, 0, 120, 120);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
  return blob.arrayBuffer();
}

async function user(collection = 'Default'): Promise<User> {
  const { obsidian, notices } = standInObsidian();
  const vault = new Vault();
  vault.folders.add(`atlas-vtt/collections/${collection}`);
  const plugin = await standInPlugin(vault);
  const shapes = loadAtm('cutoutShape.js');
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, shapes);
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  // A test's click is no user's: the window that asks where to save is left out unless a test puts one in
  Object.assign(window, { showSaveFilePicker: undefined });
  return { app: plugin.app, store: plugin.store as Store, vault, notices, parts: loadAtm<(o: unknown) => Parts>('packs.js')(obsidian), plugin: plugin as unknown as Plugin };
}

async function maker(): Promise<User> {
  const one = await user();
  await one.store.addAll([
    { kind: 'frame', facts: { name: 'Brass Cogs', tags: ['steampunk'], tint: false, opening: 0.75 }, data: await png('#c08a2a', true), extension: 'png' },
    { kind: 'frame', facts: { name: 'Oak Wreath', tags: ['nature'], tint: true, opening: 0.8 }, data: await png('#888888', true), extension: 'png' },
    { kind: 'backdrop', facts: { name: 'Cave', tags: ['dark'] }, data: await png('#221a14', false), extension: 'png' },
  ]);
  await one.store.change('frame', one.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!.id, { star: true });
  return one;
}

const FILE = 'ATM/packs/Workshop.atmpack.zip';
const dialog = (): HTMLElement => document.querySelector<HTMLElement>('.atm-pack')!;
const studio = (): HTMLElement => document.querySelector<HTMLElement>('.atm-studio')!;
const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
function type(name: string, value: string, root: () => HTMLElement = dialog): void {
  const input = root().querySelector<HTMLInputElement>(`.setting-item[data-name="${name}"] input`)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}
const choose = (name: string): void => dialog().querySelector<HTMLElement>(`button[aria-label="${name}"]`)!.click();
/** The ticks of a pack's review: what each adds, whether it is ticked and whether it is held as it is. */
const ticks = (): [string, boolean, boolean][] => [...dialog().querySelectorAll<HTMLInputElement>('.atm-pack__rows input[type=checkbox]')].map((tick) => [tick.getAttribute('aria-label')!, tick.checked, tick.disabled]);
function tick(name: string, on: boolean): void {
  const box = dialog().querySelector<HTMLInputElement>(`.atm-pack__rows input[aria-label="Add ${name}"]`)!;
  box.checked = on;
  box.dispatchEvent(new Event('change'));
}
const count = (): string => dialog().querySelector('.atm-pack__count')!.textContent!;

/** Fills in the pack "Workshop", exports it into the vault and answers the zip's bytes. */
async function written(one: User): Promise<ArrayBuffer> {
  type('Pack name', 'Workshop');
  type('Made by', 'Ryan');
  type('License', 'Personal use only');
  byText(dialog(), 'button', 'Export pack').click();
  await vi.waitFor(() => expect(one.vault.files.has(FILE)).toBe(true));
  return one.vault.files.get(FILE) as ArrayBuffer;
}

/** Exports "Workshop" with the brass frame and the cave from a library of three. */
async function exported(one: User): Promise<ArrayBuffer> {
  await new one.parts.PackExport(one.app, one.store).open();
  choose('Brass Cogs');
  choose('Cave');
  return written(one);
}

/** Makes the token "Goblin Scout" in the studio, in the brass frame, filed under Monsters. */
async function goblin(one: User): Promise<Recipe> {
  const file = new File([await png('#b01e1e', false)], 'goblin_scout.png', { type: 'image/png' });
  await one.plugin.openStudio({ file });
  byText(studio(), '.atm-studio__step', 'Frame').click();
  studio().querySelector<HTMLElement>('button[aria-label="Brass Cogs"]')!.click();
  byText(studio(), '.atm-studio__step', 'Finish').click();
  type('Name', 'Goblin Scout', studio);
  type('Tags', 'Goblinoid', studio);
  const folder = studio().querySelector<HTMLSelectElement>('.setting-item[data-name="Folder"] select');
  if (folder && [...folder.options].some((option) => option.value === 'Monsters')) { folder.value = 'Monsters'; folder.dispatchEvent(new Event('change')); }
  byText(studio(), '.atm-studio__foot button', 'Create token').click();
  await vi.waitFor(() => expect(Object.values(one.store.recipes)).toHaveLength(1));
  await vi.waitFor(() => expect(document.querySelector('.atm-studio')).toBeNull());
  return Object.values(one.store.recipes)[0]!;
}

const bytesAt = (one: User, path: string): Uint8Array => new Uint8Array(one.vault.files.get(path) as ArrayBuffer);

afterEach(() => { document.body.replaceChildren(); });

describe('a pack of frames and backdrops', () => {
  it('offers only what the user added, counts what is chosen and refuses a pack of nothing or without a name', async () => {
    const one = await maker();
    await new one.parts.PackExport(one.app, one.store).open();
    expect([...dialog().querySelectorAll('.atm-tile__face')].map((face) => face.getAttribute('aria-label'))).toEqual(['Brass Cogs', 'Oak Wreath', 'Cave']);
    expect(count()).toBe('Nothing chosen yet.');
    byText(dialog(), 'button', 'Export pack').click();
    expect(one.notices.at(-1)).toContain('choose at least one');

    const search = dialog().querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'nature';
    search.dispatchEvent(new Event('input'));
    byText(dialog(), 'button', 'Choose all shown').click();
    expect(count()).toBe('1 picture chosen.');
    byText(dialog(), 'button', 'Export pack').click();
    expect(one.notices.at(-1)).toContain('give the pack a name');
    expect([...one.vault.files.keys()].filter((path) => path.startsWith('ATM/packs/'))).toEqual([]);
  });

  it('chooses by tag: a tag switched on shows what carries it, to choose all at once', async () => {
    const one = await maker();
    await new one.parts.PackExport(one.app, one.store).open();
    byText(dialog(), '.atm-chip', 'dark').click();
    expect([...dialog().querySelectorAll('.atm-tile__face')].map((face) => face.getAttribute('aria-label'))).toEqual(['Cave']);
    byText(dialog(), 'button', 'Choose all shown').click();
    byText(dialog(), '.atm-chip', 'dark').click();
    expect(count()).toBe('1 picture chosen.');
    expect(dialog().querySelector('button[aria-label="Cave"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('goes from one user\'s library into another\'s as a zip, pictures byte for byte, with its name as a tag', async () => {
    const one = await maker();
    const data = await exported(one);
    expect(document.querySelector('.atm-pack')).toBeNull();
    expect(one.notices.at(-1)).toContain(FILE);
    expect(Object.keys(unzipSync(new Uint8Array(data))).sort()).toEqual(['atmpack.json', 'backdrops/1.png', 'frames/1.png']);

    const other = await user();
    await other.parts.openPack(other.app, other.store, data);
    expect(dialog().querySelector('.modal-title')!.textContent).toBe('Import pack: Workshop');
    expect([...dialog().querySelectorAll('dd')].map((fact) => fact.textContent)).toEqual(['Ryan', 'Personal use only']);
    expect([...dialog().querySelectorAll('.atm-pack__name')].map((name) => name.textContent)).toEqual(['Brass Cogs', 'Cave']);
    expect(ticks()).toEqual([['Add Brass Cogs', true, false], ['Add Cave', true, false]]);
    byText(dialog(), 'button', 'Add 2 pictures to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 backdrop from "Workshop".'));

    const frame = other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(frame).toMatchObject({ tags: ['steampunk', 'workshop'], star: false, tint: false, opening: 0.75, pack: 'Workshop', credit: 'Ryan · Personal use only' });
    const cave = other.store.list('backdrop')[0];
    expect(cave).toMatchObject({ name: 'Cave', tags: ['dark', 'workshop'], pack: 'Workshop' });
    const source = one.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(bytesAt(other, `ATM/frames/${frame.file}`)).toEqual(bytesAt(one, `ATM/frames/${source.file}`));
    expect(other.store.list('frame').some((entry) => entry.name === 'Oak Wreath')).toBe(false);
  });

  it('adds only what stays ticked, each kind with the tags typed for it, and offers the rest the next time', async () => {
    const data = await exported(await maker());
    const other = await user();
    await other.parts.openPack(other.app, other.store, data);
    tick('Cave', false);
    expect(byText(dialog(), 'button', 'Add 1 picture to my library')).toBeTruthy();
    byText(dialog(), 'button', 'Tick none').click();
    expect((byText(dialog(), 'button', 'Nothing ticked') as HTMLButtonElement).disabled).toBe(true);
    dialog().querySelector<HTMLElement>('button[aria-label="Tick all frames"]')!.click();
    type('Tags for frames', 'Brass, clockwork');
    type('Tags for backdrops', 'underground');
    byText(dialog(), 'button', 'Add 1 picture to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 0 backdrops from "Workshop".'));
    expect(other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!.tags).toEqual(['steampunk', 'brass', 'clockwork', 'workshop']);
    expect(other.store.list('backdrop')).toHaveLength(0);

    await other.parts.openPack(other.app, other.store, data);
    expect(ticks()).toEqual([['Add Brass Cogs', false, true], ['Add Cave', true, false]]);
    expect(count()).toBe('1 already in your library.');
    type('Tags for backdrops', 'underground');
    byText(dialog(), 'button', 'Add 1 picture to my library').click();
    await vi.waitFor(() => expect(other.store.list('backdrop')[0]?.tags).toEqual(['dark', 'underground', 'workshop']));
  });

  it('adds nothing a second time', async () => {
    const data = await exported(await maker());
    const other = await user();
    await other.parts.openPack(other.app, other.store, data);
    byText(dialog(), 'button', 'Add 2 pictures').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).toBeNull());

    await other.parts.openPack(other.app, other.store, data);
    const add = byText(dialog(), 'button', 'Nothing new to add') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(count()).toBe('2 already in your library.');
    expect(other.store.list('frame').filter((entry) => entry.name === 'Brass Cogs')).toHaveLength(1);
  });

  it('takes a pack as a file from the computer, and leaves out a picture that only begins like one', async () => {
    const files = unzipSync(new Uint8Array(await exported(await maker())));
    const manifest = JSON.parse(strFromU8(files['atmpack.json']!));
    manifest.frames.push({ key: 'hollow', file: 'frames/hollow.png', name: 'Hollow' });
    const data = zipSync({ ...files, 'frames/hollow.png': strToU8(`\x89PNG\r\n\x1a\n${'x'.repeat(40)}`, true), 'atmpack.json': strToU8(JSON.stringify(manifest)) });
    const other = await user();
    other.parts.choosePack(other.app, other.store, document.body);
    const transfer = new DataTransfer();
    transfer.items.add(new File([data], 'Workshop.atmpack.zip'));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.accept).toBe('.zip,.atmpack');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).not.toBeNull());
    byText(dialog(), 'button', 'Add 3 pictures').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 backdrop from "Workshop".'));
    expect(other.store.list('frame').some((entry) => entry.name === 'Hollow')).toBe(false);
    expect([...other.vault.files.keys()].filter((path) => path.startsWith('ATM/frames/'))).toHaveLength(1);
  });

  it('still takes a pack of the older kind, one text file', async () => {
    const one = await maker();
    const model = loadAtm<{ buildPack: (facts: object, items: object[]) => string }>('packModel.js');
    const brass = one.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    const text = model.buildPack({ name: 'Old Set', author: 'Ryan', licence: '', notes: '' }, [{ kind: 'frame', entry: brass, data: bytesAt(one, `ATM/frames/${brass.file}`) }]);
    const other = await user();
    await other.parts.openPack(other.app, other.store, new TextEncoder().encode(text).buffer);
    byText(dialog(), 'button', 'Add 1 picture to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 0 backdrops from "Old Set".'));
    expect(other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')).toMatchObject({ pack: 'Old Set', tags: ['steampunk', 'old set'] });
  });

  it('says so when a file is no pack, and opens nothing', async () => {
    const other = await user();
    await other.parts.openPack(other.app, other.store, 'a text file');
    expect(other.notices.at(-1)).toContain('not an ATM pack');
    await other.parts.openPack(other.app, other.store, zipSync({ 'holiday.txt': strToU8('photos') }).buffer as ArrayBuffer);
    expect(other.notices.at(-1)).toContain('no atmpack.json');
    expect(document.querySelector('.atm-pack')).toBeNull();
  });

  it('saves the zip where the user says on the computer, and then puts no copy in the vault', async () => {
    const one = await maker();
    const saved: Array<{ name: string; bytes: Uint8Array }> = [];
    let asked: { suggestedName?: string } = {};
    Object.assign(window, { showSaveFilePicker: async (options: { suggestedName: string }) => {
      asked = options;
      return { name: 'Workshop.atmpack.zip', createWritable: async () => ({ write: async (bytes: Uint8Array) => { saved.push({ name: 'Workshop.atmpack.zip', bytes }); }, close: async () => {} }) };
    } });
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Cave');
    type('Pack name', 'Workshop');
    byText(dialog(), 'button', 'Export pack').click();
    await vi.waitFor(() => expect(one.notices.at(-1)).toContain('was saved as Workshop.atmpack.zip'));
    expect(asked.suggestedName).toBe('Workshop.atmpack.zip');
    expect(Object.keys(unzipSync(saved[0]!.bytes)).sort()).toEqual(['atmpack.json', 'backdrops/1.png']);
    expect(one.vault.files.has(FILE)).toBe(false);
  });

  it('keeps the window open when the user backs out of saving', async () => {
    const one = await maker();
    Object.assign(window, { showSaveFilePicker: async () => { throw Object.assign(new Error('backed out'), { name: 'AbortError' }); } });
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Cave');
    type('Pack name', 'Workshop');
    const go = byText(dialog(), 'button', 'Export pack') as HTMLButtonElement;
    go.click();
    await vi.waitFor(() => expect(go.disabled).toBe(false));
    expect(document.querySelector('.atm-pack')).not.toBeNull();
    expect(one.vault.files.has(FILE)).toBe(false);
  });
});

describe('a pack with tokens', () => {
  it('takes a token\'s frame along, and the token arrives named, tagged, framed and open to change', async () => {
    const one = await maker();
    const made = await goblin(one);
    await new one.parts.PackExport(one.app, one.store).open();
    expect([...dialog().querySelectorAll('h4')].map((title) => title.textContent)).toEqual(['Tokens', 'Frames', 'Backdrops']);
    choose('Goblin Scout');
    expect(count()).toBe('1 picture and 1 token chosen.');
    const brass = dialog().querySelector<HTMLButtonElement>('button[aria-label="Brass Cogs"]')!;
    expect([brass.getAttribute('aria-pressed'), brass.disabled]).toEqual(['true', true]);
    const data = await written(one);
    const files = unzipSync(new Uint8Array(data));
    expect(Object.keys(files).sort()).toEqual(['atmpack.json', 'frames/1.png', 'tokens/1.source.png', 'tokens/1.token.webp']);

    const other = await user('Home');
    await other.parts.openPack(other.app, other.store, data);
    expect([...dialog().querySelectorAll('h4')].map((title) => title.textContent)).toEqual(['Tokens (1)', 'Frames (1)']);
    expect(dialog().querySelector<HTMLSelectElement>('.setting-item[data-name="Collection"] select')!.value).toBe('Home');
    byText(dialog(), 'button', 'Add 1 picture and 1 token to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 token from "Workshop".'));

    const [recipe] = Object.values(other.store.recipes);
    const frame = other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(recipe).toMatchObject({ name: 'Goblin Scout', collection: 'Home', folder: made.folder, frame: { id: frame.id }, pack: 'Workshop', credit: 'Ryan · Personal use only' });
    expect(recipe!.tags).toEqual([...made.tags, 'Workshop']);
    expect(recipe!.tokenId).not.toBe(made.tokenId);
    expect(recipe!.source).toMatch(/^ATM\/sources\//);
    expect(bytesAt(other, recipe!.source)).toEqual(bytesAt(one, made.source));
    expect(bytesAt(other, recipe!.imagePath)).toEqual(bytesAt(one, made.imagePath));
    const recordPath = `atlas-vtt/collections/Home/tokens/${recipe!.tokenId}.json`;
    expect(parseRecordFile(String(other.vault.files.get(recordPath)), recordPath)?.record).toMatchObject({ type: 'token', name: 'Goblin Scout', collection: 'Home', imagePath: recipe!.imagePath, showRing: false });

    // It opens in the studio as a token made here does, in its frame
    await other.plugin.openStudio({ recipe });
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__shown canvas')).not.toBeNull());
    byText(studio(), '.atm-studio__step', 'Frame').click();
    expect(studio().querySelector('button[aria-label="Brass Cogs"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('arrives as an Atlas look where the experiment is on: drawn again from its source, with its frame as a ring', async () => {
    const one = await maker();
    await goblin(one);
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Goblin Scout');
    const data = await written(one);

    const other = await user('Home');
    const added: { id: string; source: string }[] = [];
    (other.app as { plugins?: unknown }).plugins = { plugins: { 'atlas-vtt': { api: { rings: {
      list: () => added.map((ring) => ({ ...ring, builtIn: false, colouring: 'none' })),
      add: async (ring: { source: string }) => { const made = { id: `ring-${added.length + 1}`, source: ring.source }; added.push(made); return made; },
    } } } } };
    await (other.store as unknown as { setNativeCutouts: (on: boolean) => Promise<void> }).setNativeCutouts(true);
    await other.parts.openPack(other.app, other.store, data);
    byText(dialog(), 'button', 'Add 1 picture and 1 token to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 token from "Workshop".'));

    const [recipe] = Object.values(other.store.recipes);
    const frame = other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(added).toEqual([{ id: 'ring-1', source: `advanced-token-manager:${frame.id}` }]);
    const recordPath = `atlas-vtt/collections/Home/tokens/${recipe!.tokenId}.json`;
    const look = parseRecordFile(String(other.vault.files.get(recordPath)), recordPath)!.record!.look as { ring: string; over: null; art: { picture: string } };
    expect(look).toMatchObject({ ring: 'ring-1', over: null, background: null });
    expect(look.art.picture).toMatch(new RegExp(`^ATM/looks/${recipe!.tokenId}/art_\\d+\\.webp$`));
    expect(other.vault.files.has(look.art.picture)).toBe(true);
    // The finished picture the pack brought stays the token's picture
    expect(other.vault.files.has(recipe!.imagePath)).toBe(true);
  });

  it('arrives with its backdrop picture as the look\'s background, named where that picture lies in this library', async () => {
    const one = await maker();
    const file = new File([await png('#b01e1e', false)], 'cave_troll.png', { type: 'image/png' });
    await one.plugin.openStudio({ file });
    byText(studio(), '.atm-studio__step', 'Background').click();
    studio().querySelector<HTMLElement>('button[aria-label="Cave"]')!.click();
    byText(studio(), '.atm-studio__step', 'Frame').click();
    studio().querySelector<HTMLElement>('button[aria-label="Brass Cogs"]')!.click();
    byText(studio(), '.atm-studio__step', 'Finish').click();
    type('Name', 'Cave Troll', studio);
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(Object.values(one.store.recipes)).toHaveLength(1));
    await vi.waitFor(() => expect(document.querySelector('.atm-studio')).toBeNull());
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Cave Troll');
    expect(count()).toBe('2 pictures and 1 token chosen.');
    const data = await written(one);

    const other = await user('Home');
    const added: { id: string; source: string }[] = [];
    (other.app as { plugins?: unknown }).plugins = { plugins: { 'atlas-vtt': { api: { rings: {
      list: () => added.map((ring) => ({ ...ring, builtIn: false, colouring: 'none' })),
      add: async (ring: { source: string }) => { const made = { id: `ring-${added.length + 1}`, source: ring.source }; added.push(made); return made; },
    } } } } };
    await (other.store as unknown as { setNativeCutouts: (on: boolean) => Promise<void> }).setNativeCutouts(true);
    await other.parts.openPack(other.app, other.store, data);
    byText(dialog(), 'button', 'Add 2 pictures and 1 token to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame, 1 backdrop and 1 token from "Workshop".'));

    const [recipe] = Object.values(other.store.recipes);
    const recordPath = `atlas-vtt/collections/Home/tokens/${recipe!.tokenId}.json`;
    const look = parseRecordFile(String(other.vault.files.get(recordPath)), recordPath)!.record!.look as { ring: string; background: { picture: string } };
    expect(look.ring).toBe('ring-1');
    // The backdrop the pack brought, as a file of this vault
    expect(look.background.picture).toMatch(/^ATM\/backdrops\/Cave_.*\.png$/);
    expect(new Uint8Array(other.vault.files.get(look.background.picture) as ArrayBuffer)).toEqual(new Uint8Array(await png('#221a14', false)));
  });

  it('holds a ticked token\'s frame ticked, lets both go together, and tags the token as typed', async () => {
    const one = await maker();
    const made = await goblin(one);
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Goblin Scout');
    const data = await written(one);

    const other = await user('Home');
    await other.parts.openPack(other.app, other.store, data);
    expect(ticks()).toEqual([['Add Goblin Scout', true, false], ['Add Brass Cogs', true, true]]);
    expect(dialog().textContent).toContain('Goes with a token you ticked.');
    tick('Goblin Scout', false);
    expect(ticks()).toEqual([['Add Goblin Scout', false, false], ['Add Brass Cogs', true, false]]);
    tick('Brass Cogs', false);
    expect((byText(dialog(), 'button', 'Nothing ticked') as HTMLButtonElement).disabled).toBe(true);
    tick('Goblin Scout', true);
    expect(ticks()).toEqual([['Add Goblin Scout', true, false], ['Add Brass Cogs', true, true]]);
    type('Tags for tokens', 'Ambush, scout');
    byText(dialog(), 'button', 'Add 1 picture and 1 token to my library').click();
    await vi.waitFor(() => expect(Object.values(other.store.recipes)).toHaveLength(1));
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).toBeNull());
    const [recipe] = Object.values(other.store.recipes);
    expect(recipe!.tags).toEqual([...made.tags, 'Ambush', 'scout', 'Workshop']);
    expect(recipe!.frame).toEqual({ id: other.store.list('frame')[other.store.list('frame').length - 1]!.id });
  });

  it('adds a token once, and gives one added later the frame that came before', async () => {
    const one = await maker();
    await goblin(one);
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Goblin Scout');
    const data = await written(one);

    const other = await user();
    const before = other.store.lastCollection;
    await other.parts.openPack(other.app, other.store, data);
    byText(dialog(), 'button', 'Add 1 picture and 1 token').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).toBeNull());
    expect(other.store.lastCollection).toBe(before);
    await other.parts.openPack(other.app, other.store, data);
    expect((byText(dialog(), 'button', 'Nothing new to add') as HTMLButtonElement).disabled).toBe(true);
    expect(count()).toBe('2 already in your library.');
    expect(Object.values(other.store.recipes)).toHaveLength(1);
  });

  it('adds the frames and backdrops but no token where Atlas has no collection, and says why', async () => {
    const one = await maker();
    await goblin(one);
    await new one.parts.PackExport(one.app, one.store).open();
    choose('Goblin Scout');
    const data = await written(one);

    const { obsidian, notices } = standInObsidian();
    const vault = new Vault();
    const plugin = await standInPlugin(vault);
    await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, loadAtm('cutoutShape.js')));
    const store = plugin.store as Store;
    await loadAtm<(o: unknown) => Parts>('packs.js')(obsidian).openPack(plugin.app, store, data);
    expect(dialog().textContent).toContain('Atlas has no collection yet');
    byText(dialog(), 'button', 'Add 1 picture to my library').click();
    await vi.waitFor(() => expect(notices.at(-1)).toBe('ATM: added 1 frame from "Workshop".'));
    expect(Object.values(store.recipes)).toHaveLength(0);
  });
});

describe('a folder of pictures', () => {
  const intake = (): HTMLElement => document.querySelector<HTMLElement>('.atm-intake')!;
  const row = (file: string): HTMLElement => intake().querySelector<HTMLElement>(`.atm-intake__row[data-path="${file}"]`)!;

  async function chosen(one: User): Promise<void> {
    one.plugin.addFolder(document.body, 'frame');
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.hasAttribute('webkitdirectory')).toBe(true);
    const transfer = new DataTransfer();
    transfer.items.add(new File([await png('#c08a2a', true)], 'ring_gold-01.png', { type: 'image/png' }));
    transfer.items.add(new File([await png('#221a14', false)], 'deep cave.png', { type: 'image/png' }));
    transfer.items.add(new File(['not a picture at all, whatever its name'], 'broken.png', { type: 'image/png' }));
    transfer.items.add(new File(['read me'], 'notes.txt'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(intake()).not.toBeNull());
  }

  it('lists a folder\'s pictures with a name from each file, and adds the ticked ones with their tags', async () => {
    const one = await user();
    await chosen(one);
    expect([...intake().querySelectorAll('.atm-intake__file')].map((file) => file.textContent)).toEqual(['broken.png', 'deep cave.png', 'ring_gold-01.png']);
    expect(row('ring_gold-01.png').querySelector<HTMLInputElement>('input[aria-label^="Name"]')!.value).toBe('Ring gold 01');
    expect(count()).toBe('3 pictures of 3 ticked.');

    const kind = row('deep cave.png').querySelector<HTMLSelectElement>('select')!;
    kind.value = 'backdrop';
    kind.dispatchEvent(new Event('change'));
    const name = row('deep cave.png').querySelector<HTMLInputElement>('input[aria-label^="Name"]')!;
    name.value = 'Deep Cave';
    name.dispatchEvent(new Event('input'));
    const tags = row('ring_gold-01.png').querySelector<HTMLInputElement>('input[aria-label^="Tags"]')!;
    tags.value = 'Gold, metal';
    tags.dispatchEvent(new Event('input'));
    type('Tags for all', 'promo', intake);
    byText(intake(), 'button', 'Add 3 pictures to library').click();
    await vi.waitFor(() => expect(one.notices.at(-1)).toBe('ATM: added 1 frame and 1 backdrop to your library. 1 file could not be read as a picture and was left out.'));
    expect(document.querySelector('.atm-intake')).toBeNull();

    const ring = one.store.list('frame').find((entry) => entry.name === 'Ring gold 01')!;
    expect(ring).toMatchObject({ tags: ['gold', 'metal', 'promo'], tint: false });
    expect(ring.opening).toBeGreaterThan(0.7);
    expect(ring.opening).toBeLessThan(0.8);
    expect(one.store.list('backdrop')).toMatchObject([{ name: 'Deep Cave', tags: ['promo'] }]);
    expect(one.vault.files.has(`ATM/frames/${ring.file}`)).toBe(true);
  });

  it('leaves out what is not ticked, and adds nothing when nothing is', async () => {
    const one = await user();
    await chosen(one);
    byText(intake(), 'button', 'Tick none').click();
    expect(count()).toBe('Nothing ticked.');
    expect((byText(intake(), 'button', 'Add to library') as HTMLButtonElement).disabled).toBe(true);
    row('deep cave.png').querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    byText(intake(), 'button', 'Add 1 picture to library').click();
    await vi.waitFor(() => expect(one.notices.at(-1)).toBe('ATM: added 1 frame and 0 backdrops to your library.'));
    expect(one.store.list('frame').filter((entry) => !entry.id.startsWith('builtin:')).map((entry) => entry.name)).toEqual(['Deep cave']);
  });

  it('adds to the library and then opens the pack export with just those chosen', async () => {
    const one = await maker();
    await chosen(one);
    row('broken.png').querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    byText(intake(), 'button', 'Add to library and export as a pack').click();
    await vi.waitFor(() => expect(dialog()?.querySelector('.modal-title')?.textContent).toBe('Export a pack'));
    expect(one.store.list('frame').some((entry) => entry.name === 'Ring gold 01')).toBe(true);
    expect(count()).toBe('2 pictures chosen.');
    expect(dialog().querySelector('button[aria-label="Ring gold 01"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(dialog().querySelector('button[aria-label="Brass Cogs"]')!.getAttribute('aria-pressed')).toBe('false');
    const files = unzipSync(new Uint8Array(await written(one)));
    expect(JSON.parse(strFromU8(files['atmpack.json']!)).frames.map((frame: { name: string }) => frame.name)).toEqual(['Deep cave', 'Ring gold 01']);
  });
});

describe('a library in the side panel', () => {
  it('keeps its tags behind "Filter by tag", closed until asked for, and remembers what was switched on', async () => {
    const one = await maker();
    const { obsidian } = standInObsidian();
    const { libraryGrid } = loadAtm<(o: unknown) => { libraryGrid: (app: unknown, store: Store, host: HTMLElement, ask: object) => void }>('libraryGrid.js')(obsidian);
    const view = {};
    const host = document.body.appendChild(document.createElement('div'));
    const drawn = (): void => { host.replaceChildren(); libraryGrid(one.app, one.store, host, { kind: 'frame', fold: true, view }); };
    drawn();
    const head = (): HTMLElement => host.querySelector<HTMLElement>('.atm-tokens__filterhead')!;
    const names = (): string[] => [...host.querySelectorAll('.atm-tile__name')].map((name) => name.textContent!);
    expect([head().textContent, head().getAttribute('aria-expanded')]).toEqual(['▸ Filter by tag2 tags', 'false']);
    expect(host.querySelector('.atm-library__tags')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[type=search]')).not.toBeNull();
    head().click();
    expect(host.querySelector('.atm-tokens__filterhint')!.textContent).toContain('Click a tag to show only the frames that carry it');
    expect([...host.querySelectorAll('.atm-library__tags .atm-chip')].map((chip) => chip.textContent)).toEqual(['nature1', 'steampunk1']);
    byText(host, '.atm-library__tags .atm-chip', 'steampunk').click();
    expect(names()).toEqual(['Brass Cogs']);
    // Drawn anew, as after any change to the library, it is as it was left
    drawn();
    expect(head().textContent).toBe('▾ Filter by tag1 on: steampunk');
    expect(names()).toEqual(['Brass Cogs']);
    host.querySelector<HTMLElement>('.atm-tokens__filterclear')!.click();
    expect(names().length).toBeGreaterThan(1);
    expect(host.querySelector('.atm-tokens__filterclear')).toBeNull();
  });
});
