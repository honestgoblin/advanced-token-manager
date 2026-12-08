import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's packs, used as two users use them: one chooses frames and
// backdrops and exports a pack, the other opens that file, looks at it and adds it to a library.

interface Entry { id: string; name: string; file: string; tags: string[]; star: boolean; opening?: number; tint?: boolean; pack?: string; credit?: string }
interface Store { list: (kind: string) => Entry[]; addAll: (items: object[]) => Promise<Entry[]>; change: (kind: string, id: string, changes: object) => Promise<void> }
interface Parts {
  PackExport: new (app: unknown, store: Store) => { open: () => Promise<void> };
  openPack: (app: unknown, store: Store, text: string) => void;
  choosePack: (app: unknown, store: Store, host: HTMLElement) => void;
}
interface User { app: unknown; store: Store; vault: Vault; notices: string[]; parts: Parts }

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

async function user(): Promise<User> {
  const { obsidian, notices } = standInObsidian();
  const vault = new Vault();
  const plugin = await standInPlugin(vault);
  const shapes = loadAtm('cutoutShape.js');
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, shapes);
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  return { app: plugin.app, store: plugin.store as Store, vault, notices, parts: loadAtm<(o: unknown) => Parts>('packs.js')(obsidian) };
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

const dialog = (): HTMLElement => document.querySelector<HTMLElement>('.atm-pack')!;
const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
function type(name: string, value: string): void {
  const input = dialog().querySelector<HTMLInputElement>(`.setting-item[data-name="${name}"] input`)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

/** Exports "Workshop" with the brass frame and the cave from a library of three, and answers the file's text. */
async function exported(one: User): Promise<string> {
  await new one.parts.PackExport(one.app, one.store).open();
  type('Pack name', 'Workshop');
  type('Made by', 'Ryan');
  type('Licence', 'Personal use only');
  dialog().querySelector<HTMLElement>('button[aria-label="Brass Cogs"]')!.click();
  dialog().querySelector<HTMLElement>('button[aria-label="Cave"]')!.click();
  byText(dialog(), 'button', 'Export pack').click();
  await vi.waitFor(() => expect(one.vault.files.has('ATM/packs/Workshop.atmpack')).toBe(true));
  return one.vault.files.get('ATM/packs/Workshop.atmpack') as string;
}

afterEach(() => { document.body.replaceChildren(); });

describe('a pack of frames and backdrops', () => {
  it('offers only what the user added, counts what is chosen and refuses a pack of nothing or without a name', async () => {
    const one = await maker();
    await new one.parts.PackExport(one.app, one.store).open();
    expect([...dialog().querySelectorAll('.atm-tile__face')].map((face) => face.getAttribute('aria-label'))).toEqual(['Brass Cogs', 'Oak Wreath', 'Cave']);
    expect(dialog().querySelector('.atm-pack__count')!.textContent).toBe('Nothing chosen yet.');
    byText(dialog(), 'button', 'Export pack').click();
    expect(one.notices.at(-1)).toContain('choose at least one');

    const search = dialog().querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'nature';
    search.dispatchEvent(new Event('input'));
    byText(dialog(), 'button', 'Choose all shown').click();
    expect(dialog().querySelector('.atm-pack__count')!.textContent).toBe('1 picture chosen.');
    byText(dialog(), 'button', 'Export pack').click();
    expect(one.notices.at(-1)).toContain('give the pack a name');
    expect([...one.vault.files.keys()].filter((path) => path.startsWith('ATM/packs/'))).toEqual([]);
  });

  it('goes from one user\'s library into another\'s, pictures byte for byte, with its name as a tag', async () => {
    const one = await maker();
    const text = await exported(one);
    expect(document.querySelector('.atm-pack')).toBeNull();
    expect(one.notices.at(-1)).toContain('ATM/packs/Workshop.atmpack');

    const other = await user();
    other.parts.openPack(other.app, other.store, text);
    expect(dialog().querySelector('.modal-title')!.textContent).toBe('Pack: Workshop');
    expect([...dialog().querySelectorAll('dd')].map((fact) => fact.textContent)).toEqual(['Ryan', 'Personal use only']);
    expect([...dialog().querySelectorAll('.atm-tile__name')].map((name) => name.textContent)).toEqual(['Brass Cogs', 'Cave']);
    byText(dialog(), 'button', 'Add 2 pictures to my library').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 backdrop from "Workshop".'));

    const frame = other.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(frame).toMatchObject({ tags: ['steampunk', 'workshop'], star: false, tint: false, opening: 0.75, pack: 'Workshop', credit: 'Ryan · Personal use only' });
    const cave = other.store.list('backdrop')[0];
    expect(cave).toMatchObject({ name: 'Cave', tags: ['dark', 'workshop'], pack: 'Workshop' });
    const source = one.store.list('frame').find((entry) => entry.name === 'Brass Cogs')!;
    expect(new Uint8Array(other.vault.files.get(`ATM/frames/${frame.file}`) as ArrayBuffer)).toEqual(new Uint8Array(one.vault.files.get(`ATM/frames/${source.file}`) as ArrayBuffer));
    expect(other.store.list('frame').some((entry) => entry.name === 'Oak Wreath')).toBe(false);
  });

  it('adds nothing a second time', async () => {
    const text = await exported(await maker());
    const other = await user();
    other.parts.openPack(other.app, other.store, text);
    byText(dialog(), 'button', 'Add 2 pictures').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).toBeNull());

    other.parts.openPack(other.app, other.store, text);
    const add = byText(dialog(), 'button', 'Nothing new to add') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(dialog().querySelector('.atm-pack__count')!.textContent).toBe('2 already in your library.');
    expect(other.store.list('frame').filter((entry) => entry.name === 'Brass Cogs')).toHaveLength(1);
  });

  it('takes a pack as a file from the computer, and leaves out a picture that only begins like one', async () => {
    const value = JSON.parse(await exported(await maker())) as { items: Array<{ kind: string; name: string; data: string }> };
    value.items.push({ kind: 'frame', name: 'Hollow', data: btoa(`\x89PNG\r\n\x1a\n${'x'.repeat(40)}`) });
    const other = await user();
    other.parts.choosePack(other.app, other.store, document.body);
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(value)], 'Workshop.atmpack'));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.accept).toBe('.atmpack');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(document.querySelector('.atm-pack')).not.toBeNull());
    byText(dialog(), 'button', 'Add 3 pictures').click();
    await vi.waitFor(() => expect(other.notices.at(-1)).toBe('ATM: added 1 frame and 1 backdrop from "Workshop".'));
    expect(other.store.list('frame').some((entry) => entry.name === 'Hollow')).toBe(false);
    expect([...other.vault.files.keys()].filter((path) => path.startsWith('ATM/frames/'))).toHaveLength(1);
  });

  it('says so when a file is no pack, and opens nothing', async () => {
    const other = await user();
    other.parts.openPack(other.app, other.store, 'a text file');
    expect(other.notices.at(-1)).toContain('not an ATM pack');
    expect(document.querySelector('.atm-pack')).toBeNull();
  });
});
