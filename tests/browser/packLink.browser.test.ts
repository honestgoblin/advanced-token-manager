import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's "Import from a link…", used as a user uses it: a share link is pasted
// into the window the side panel opens, the pack is downloaded and reviewed, and its pictures are
// added. The network is a stand-in that answers as Dropbox and Google Drive do: a page at the share
// link, the file at the address ATM makes of it. The links are made up, in the hosts' own shape.

interface Entry { name: string; tags: string[]; pack?: string; credit?: string }
interface Store { list: (kind: string) => Entry[] }
interface Asked { url: string; headers: Record<string, string> }
interface Zip { buildZip: (facts: object, items: object[], tokens: object[]) => Uint8Array }

const DRIVE_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456';
const DRIVE_SHARE = `https://drive.google.com/file/d/${DRIVE_ID}/view?usp=drive_link`;
const DRIVE_FILE = `https://drive.usercontent.google.com/download?id=${DRIVE_ID}&export=download&confirm=t`;
const DROPBOX_SHARE = 'https://www.dropbox.com/scl/fi/abc123def456ghi789jkl/Caves.atmpack.zip?rlkey=k3yk3yk3yk3y&st=abcd1234&dl=0';
const DROPBOX_FILE = DROPBOX_SHARE.replace('dl=0', 'dl=1');
const PAGE = new TextEncoder().encode('<!DOCTYPE html><html><head><title>Caves.atmpack.zip</title><script>window.ran = true;</script></head><body>Shared with you</body></html>');

async function png(color: string): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = color;
  c.fillRect(0, 0, 64, 64);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
  return blob.arrayBuffer();
}

/** The pack "Caves" with two backdrops, as "Export a pack…" writes it. */
async function pack(): Promise<Uint8Array> {
  return loadAtm<Zip>('packZip.js').buildZip({ name: 'Caves', author: 'Honest Goblin', licence: 'CC BY 4.0', notes: '' }, [
    { kind: 'backdrop', entry: { id: 'b1', name: 'Wet Cave', file: 'a.png', tags: ['dark'] }, data: await png('#221a14') },
    { kind: 'backdrop', entry: { id: 'b2', name: 'Lava Cave', file: 'b.png', tags: ['fire'] }, data: await png('#a03010') },
  ], []);
}

/** A user at the side panel, on a network of the addresses given: each answers its bytes, any other a 404 page. */
async function user(sites: Record<string, { type: string; body: Uint8Array }>): Promise<{ store: Store; notices: string[]; asked: Asked[]; panel: HTMLElement }> {
  const { obsidian, notices } = standInObsidian();
  const asked: Asked[] = [];
  obsidian.requestUrl = async (one: Asked) => {
    asked.push(one);
    const site = sites[one.url];
    if (!site) return { status: 404, headers: { 'content-type': 'text/html' }, arrayBuffer: PAGE.slice().buffer };
    if (one.headers.Range) return { status: 206, headers: { 'content-type': site.type, 'content-range': `bytes 0-3/${site.body.length}` }, arrayBuffer: site.body.slice(0, 4).buffer };
    return { status: 200, headers: { 'content-type': site.type, 'content-length': String(site.body.length) }, arrayBuffer: site.body.slice().buffer };
  };
  const vault = new Vault();
  vault.folders.add('atlas-vtt/collections/Default');
  const plugin = await standInPlugin(vault);
  const shapes = loadAtm('cutoutShape.js');
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, shapes);
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  const parts: Record<string, unknown> = { ...loadAtm<(o: unknown) => object>('packs.js')(obsidian), tokenList: () => {}, libraryGrid: () => {} };
  Object.assign(parts, loadAtm<(o: unknown, p: unknown) => object>('packLinkWindow.js')(obsidian, parts));
  const Panel = loadAtm<(o: unknown, p: unknown) => new (leaf: unknown, plugin: unknown) => { app: unknown; contentEl: HTMLElement; onOpen: () => Promise<void> }>('panel.js')(obsidian, parts);
  const panel = new Panel({}, plugin);
  panel.app = plugin.app;
  document.body.appendChild(panel.contentEl);
  await panel.onOpen();
  return { store: plugin.store as Store, notices, asked, panel: panel.contentEl };
}

const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
const linkWindow = (): HTMLElement | null => document.querySelector<HTMLElement>('.atm-pack-link');
const review = (): HTMLElement | null => document.querySelector<HTMLElement>('.atm-pack');
const said = (): string => linkWindow()!.querySelector('.atm-pack-link__said')!.textContent!;

/** Opens the window from the side panel, pastes a link and asks for the download. */
function paste(panel: HTMLElement, url: string, byKey = false): void {
  if (!linkWindow()) byText(panel, 'button', 'Import from a link…').click();
  const input = linkWindow()!.querySelector<HTMLInputElement>('input[type="url"]')!;
  input.value = url;
  if (byKey) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  else byText(linkWindow()!, 'button', 'Download and open').click();
}

afterEach(() => {
  document.body.replaceChildren();
  delete (window as unknown as { ran?: boolean }).ran;
});

describe('a pack from a pasted link', () => {
  it('comes from a Dropbox share link and from a Google Drive one, and is added as a pack file is', async () => {
    const bytes = await pack();
    for (const [share, file] of [[DROPBOX_SHARE, DROPBOX_FILE], [DRIVE_SHARE, DRIVE_FILE]]) {
      const one = await user({ [share]: { type: 'text/html; charset=utf-8', body: PAGE }, [file]: { type: 'application/octet-stream', body: bytes } });
      expect(byText(one.panel, 'button', 'Import a pack…').nextElementSibling!.textContent).toBe('Import from a link…');
      paste(one.panel, share, share === DRIVE_SHARE);
      await vi.waitFor(() => expect(review()).not.toBeNull());
      expect(linkWindow()).toBeNull();
      // The file was asked for, never the share page
      expect(one.asked.map((asked) => asked.url)).toEqual([file, file]);
      expect(review()!.querySelector('.modal-title')!.textContent).toBe('Import pack: Caves');
      expect([...review()!.querySelectorAll('dd')].map((fact) => fact.textContent)).toEqual(['Honest Goblin', 'CC BY 4.0']);
      expect(one.store.list('backdrop')).toHaveLength(0);
      byText(review()!, 'button', 'Add 2 pictures to my library').click();
      await vi.waitFor(() => expect(one.notices.at(-1)).toBe('ATM: added 0 frames and 2 backdrops from "Caves".'));
      expect(one.store.list('backdrop').map((entry) => entry.name).sort()).toEqual(['Lava Cave', 'Wet Cave']);
      expect(one.store.list('backdrop')[0]).toMatchObject({ pack: 'Caves', credit: 'Honest Goblin · CC BY 4.0' });
      document.body.replaceChildren();
    }
  });

  it('that brings a page says so in the window, runs nothing of it, and lets the link be put right', async () => {
    const bytes = await pack();
    const direct = 'https://example.com/packs/Caves.atmpack.zip';
    const one = await user({ [DRIVE_FILE]: { type: 'text/html; charset=utf-8', body: PAGE }, 'https://example.com/share/caves': { type: 'text/html', body: PAGE }, [direct]: { type: 'application/zip', body: bytes } });
    paste(one.panel, DRIVE_SHARE);
    await vi.waitFor(() => expect(said()).toContain('Google Drive showed a page instead of the file'));
    expect(said()).toContain('Anyone with the link');
    expect(said()).toContain('Import a pack…');
    expect(linkWindow()!.querySelector('.atm-pack-link__said')!.classList.contains('is-wrong')).toBe(true);
    expect(review()).toBeNull();
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined();

    paste(one.panel, 'https://example.com/share/caves');
    await vi.waitFor(() => expect(said()).toContain('opens a web page, not a pack file'));
    paste(one.panel, 'https://example.com/gone.zip');
    await vi.waitFor(() => expect(said()).toContain('has no file at that link'));
    paste(one.panel, 'not a link');
    await vi.waitFor(() => expect(said()).toContain('That is not a link'));

    paste(one.panel, direct);
    await vi.waitFor(() => expect(review()).not.toBeNull());
    expect(review()!.querySelector('.modal-title')!.textContent).toBe('Import pack: Caves');
    expect(one.store.list('backdrop')).toHaveLength(0);
  });

  it('that brings a file which is no pack says what the file is not', async () => {
    const zip = loadAtm<{ zipSync: (files: Record<string, Uint8Array>) => Uint8Array }>('fflate').zipSync({ 'holiday.txt': new TextEncoder().encode('sun') });
    const one = await user({ 'https://example.com/holiday.zip': { type: 'application/zip', body: zip }, 'https://example.com/cat.png': { type: 'image/png', body: new Uint8Array(await png('#ffffff')) } });
    paste(one.panel, 'https://example.com/holiday.zip');
    await vi.waitFor(() => expect(said()).toContain('this zip is not an ATM pack: it holds no atmpack.json.'));
    expect(said()).toMatch(/^The link gave a file \(1 KB\), but /);
    paste(one.panel, 'https://example.com/cat.png');
    await vi.waitFor(() => expect(said()).toContain('this is not an ATM pack'));
    expect(review()).toBeNull();
    expect(one.notices).toEqual([]);
  });
});
