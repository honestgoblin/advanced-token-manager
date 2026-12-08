import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's token studio, used as a user uses it: by its buttons and
// fields, on a stand-in for Obsidian and a vault in memory. What it wrote is read back the way Atlas
// reads it.

interface Plugin { openStudio: (start?: object) => Promise<void>; loadData: () => Promise<{ recipes: Record<string, Recipe>; frames: Array<{ name: string; tags: string[]; star: boolean; tint: boolean; opening: number }> }> }
interface Recipe { tokenId: string; imagePath: string; source: string; name: string; frame: { id: string; color?: string } | null; cutout: number[][] | null }

const SIDE = 400;

function canvasOf(side: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  draw(canvas.getContext('2d')!);
  return canvas;
}

/** A red figure that fills the picture's middle; `ground` is painted behind it, or nothing for see-through. */
function figure(ground?: string): HTMLCanvasElement {
  return canvasOf(SIDE, (c) => {
    if (ground) { c.fillStyle = ground; c.fillRect(0, 0, SIDE, SIDE); }
    c.fillStyle = '#b01e1e';
    c.beginPath();
    c.ellipse(SIDE / 2, SIDE / 2, 120, 190, 0, 0, Math.PI * 2);
    c.fill();
  });
}

async function fileOf(canvas: HTMLCanvasElement, name: string, type = 'image/png'): Promise<File> {
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), type));
  return new File([blob], name, { type });
}

async function setUp(carried = false): Promise<{ plugin: Plugin; vault: Vault; notices: string[]; windows: () => Array<{ contentEl: HTMLElement; titleEl: HTMLElement }> }> {
  const { obsidian, notices, open } = standInObsidian();
  const vault = new Vault();
  vault.folders.add('atlas-vtt/collections/Default');
  vault.folders.add('atlas-vtt/collections/QA');
  const plugin = await standInPlugin(vault, carried);
  const shapes = loadAtm('cutoutShape.js');
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, shapes);
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  return { plugin: plugin as unknown as Plugin, vault, notices, windows: open };
}

const studio = (): HTMLElement => document.querySelector<HTMLElement>('.atm-studio')!;
const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
const goTo = (step: string): void => byText(studio(), '.atm-studio__step', step).click();
const control = <T extends HTMLElement>(name: string, selector: string): T => {
  const found = studio().querySelector<T>(`.setting-item[data-name="${name}"] ${selector}`);
  if (!found) throw new Error(`No control "${name}"`);
  return found;
};
function type(input: HTMLInputElement | HTMLSelectElement, value: string, event = 'input'): void {
  input.value = value;
  input.dispatchEvent(new Event(event));
}
const shownToken = async (): Promise<HTMLCanvasElement> => {
  await vi.waitFor(() => expect(studio().querySelector('.atm-studio__shown canvas')).not.toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 80));
  return studio().querySelector<HTMLCanvasElement>('.atm-studio__shown canvas')!;
};
const pixel = (canvas: HTMLCanvasElement, x: number, y: number): number[] => [...canvas.getContext('2d')!.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data];

async function pictureAt(vault: Vault, path: string): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(new Blob([vault.files.get(path) as ArrayBuffer]));
  const canvas = canvasOf(bitmap.width, (c) => c.drawImage(bitmap, 0, 0));
  canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  return canvas;
}

const recordsOf = (vault: Vault, collection: string): string[] => [...vault.files.keys()].filter((path) => path.startsWith(`atlas-vtt/collections/${collection}/tokens/`) && path.endsWith('.json'));

afterEach(() => {
  document.body.replaceChildren();
});

describe('the token studio', () => {
  it('takes a picture through a frame to a player character\'s token in the chosen collection, as Atlas reads it', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'goblin_scout.png') });
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    control<HTMLInputElement>('Frame colour', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Frame colour', 'input[type=color]'), '#ff0000');
    goTo('Finish');
    expect(control<HTMLInputElement>('Name', 'input').value).toBe('goblin scout');
    type(control<HTMLInputElement>('Name', 'input'), 'Goblin Scout');
    type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
    control<HTMLInputElement>('Make player character', 'input').click();
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Goblin Scout" is in the collection "QA".'));

    const [recordPath] = recordsOf(vault, 'QA');
    const record = parseRecordFile(String(vault.files.get(recordPath!)), recordPath!)?.record;
    expect(record).toMatchObject({ type: 'token', name: 'Goblin Scout', collection: 'QA', showRing: false, playerCharacter: true });
    const imagePath = (record as { imagePath: string }).imagePath;
    expect(imagePath).toMatch(/^atlas-vtt\/assets\/Goblin_Scout_\d+_[a-z0-9]+\.webp$/);
    const token = await pictureAt(vault, imagePath);
    expect(token.width).toBe(token.height);
    const [r, g, b, a] = pixel(token, 0.5, 0.04);
    expect(a).toBeGreaterThan(250);
    expect(r).toBeGreaterThan(g! + 60);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);
    expect(pixel(token, 0.5, 0.5)[0]).toBeGreaterThan(150);
    expect(pixel(token, 0.02, 0.02)[3]).toBe(0);

    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(recipe).toMatchObject({ imagePath, frame: { id: 'builtin:band', color: '#ff0000' } });
    expect(vault.files.has(recipe.source)).toBe(true);
    expect(recipe.source).toMatch(/^ATM\/sources\//);
  });

  it('draws the frames it brings from inside its own code, as a release has no folder of them', async () => {
    const { plugin, vault, notices } = await setUp(true);
    expect([...vault.files.keys()].filter((path) => path.includes('/rings/'))).toEqual([]);
    await plugin.openStudio({ file: await fileOf(figure(), 'kobold.png') });
    goTo('Frame');
    const band = studio().querySelector<HTMLElement>('button[aria-label="Band"]')!;
    const face = band.querySelector('img')!;
    await vi.waitFor(() => expect(face.naturalWidth).toBeGreaterThan(0));
    band.click();
    control<HTMLInputElement>('Frame colour', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Frame colour', 'input[type=color]'), '#ff0000');
    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    const [r, g, , a] = pixel(await pictureAt(vault, recipe.imagePath), 0.5, 0.04);
    expect(a).toBeGreaterThan(250);
    expect(r).toBeGreaterThan(g! + 60);
  });

  it('opens a token it made again and writes the change over the same picture and record', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'imp.png') });
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Stone"]')!.click();
    goTo('Finish');
    type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const made = Object.values((await plugin.loadData()).recipes)[0]!;
    const [recordPath] = recordsOf(vault, 'QA');
    const before = parseRecordFile(String(vault.files.get(recordPath!)), recordPath!)!.record!;
    const framed = pixel(await pictureAt(vault, made.imagePath), 0.5, 0.5);

    await plugin.openStudio({ recipe: made });
    expect(document.querySelector('.atm-studio .modal-title')!.textContent).toBe('Edit token: imp');
    goTo('Background');
    control<HTMLInputElement>('Colour backdrop', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Colour backdrop', 'input[type=color]'), '#00ff00');
    goTo('Finish');
    type(control<HTMLInputElement>('Name', 'input'), 'Imp Lord');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Imp Lord" is updated.'));

    expect(recordsOf(vault, 'QA')).toEqual([recordPath]);
    const after = parseRecordFile(String(vault.files.get(recordPath!)), recordPath!)!.record!;
    expect(after).toMatchObject({ id: before.id, name: 'Imp Lord', createdAt: before.createdAt, imagePath: made.imagePath });
    expect(vault.writes.filter((path) => path === made.imagePath)).toHaveLength(2);
    expect(framed.slice(0, 3)).not.toEqual([0, 255, 0]);
    const edited = await pictureAt(vault, made.imagePath);
    const [r, g, b] = pixel(edited, 0.5, 0.3);
    expect(r).toBeGreaterThan(150);
    const [gr, gg, gb] = pixel(edited, 0.15, 0.5);
    expect([gr! < 40, gg! > 215, gb! < 40]).toEqual([true, true, true]);
    expect([g! < 80, b! < 80]).toEqual([true, true]);
  });

  it('offers to take a plain background off, and does', async () => {
    const { plugin } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure('#ffffff'), 'on white.png') });
    goTo('Background');
    expect(pixel(await shownToken(), 0.03, 0.03)).toEqual([255, 255, 255, 255]);
    control<HTMLInputElement>('Remove the background', 'input').click();
    const cleared = await shownToken();
    expect(pixel(cleared, 0.03, 0.03)[3]).toBe(0);
    expect(pixel(cleared, 0.5, 0.5)).toEqual([176, 30, 30, 255]);
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('Removed');
  });

  it('does not offer it for a picture that is see-through already', async () => {
    const { plugin } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'clear.png') });
    goTo('Background');
    expect(studio().querySelector('.setting-item[data-name="Remove the background"]')).toBeNull();
  });

  it('keeps the cutout step optional, and draws the frame smaller for a cutout that reaches past it', async () => {
    const { plugin, windows } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'tall.png') });
    goTo('Cutout');
    expect(studio().textContent).toContain('A cutout needs a frame or a backdrop');
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    goTo('Picture');
    type(control<HTMLInputElement>('Zoom', 'input'), '2');
    goTo('Cutout');
    expect(byText(studio(), '.atm-studio__step', 'Cutout').textContent).toContain('Skipped');
    const whole = (await shownToken()).width;
    byText(studio(), '.setting-item button', 'Draw a cutout').click();
    expect(windows()).toHaveLength(2);
    byText(document, '.atm-cutout-modal button', 'Save cutout').click();
    await vi.waitFor(() => expect(byText(studio(), '.atm-studio__step', 'Cutout').textContent).toContain('Drawn'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__note')!.textContent).toMatch(/frame is drawn at \d\d%/));
    const token = await shownToken();
    expect(token.width).toBeGreaterThanOrEqual(whole);
    expect(pixel(token, 0.5, 0.06)[0]).toBeGreaterThan(150);
    byText(studio(), '.setting-item button', 'Remove').click();
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__note')!.textContent).not.toContain('drawn at'));
  });
});

/** A short moving picture: a red disc that grows on see-through ground, recorded as a WebM as the browser records one. */
async function movingFile(): Promise<File> {
  const canvas = canvasOf(200, () => {});
  const context = canvas.getContext('2d')!;
  const stream = canvas.captureStream(0);
  const [track] = stream.getVideoTracks() as [MediaStreamTrack & { requestFrame: () => void }];
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => chunks.push(event.data));
  recorder.start();
  for (let frame = 0; frame < 8; frame++) {
    context.clearRect(0, 0, 200, 200);
    context.fillStyle = '#b01e1e';
    context.beginPath();
    context.arc(100, 100, 40 + frame * 4, 0, Math.PI * 2);
    context.fill();
    track.requestFrame();
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  await new Promise((resolve) => { recorder.addEventListener('stop', resolve, { once: true }); recorder.stop(); });
  return new File(chunks, 'wisp.webm', { type: 'video/webm' });
}

/** A frame of the video at `path`, drawn on a cleared canvas, so that what the video leaves see-through stays so. */
async function videoFrameAt(vault: Vault, path: string): Promise<HTMLCanvasElement> {
  const video = document.createElement('video');
  video.muted = true;
  await new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', resolve, { once: true });
    video.addEventListener('error', () => reject(new Error('The written video does not play')), { once: true });
    video.src = URL.createObjectURL(new Blob([vault.files.get(path) as ArrayBuffer], { type: 'video/webm' }));
  });
  await new Promise<void>((resolve, reject) => {
    video.requestVideoFrameCallback(() => { video.pause(); resolve(); });
    video.play().catch(reject);
  });
  const canvas = canvasOf(video.videoWidth, () => {});
  canvas.height = video.videoHeight;
  canvas.getContext('2d')!.drawImage(video, 0, 0);
  return canvas;
}

describe('a new install', () => {
  it('shows its panel once, and not again when the plugin loads the next time', async () => {
    const { obsidian } = standInObsidian();
    const plugin = await standInPlugin(new Vault());
    const install = loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js');
    await install(plugin, obsidian, null);
    await vi.waitFor(() => expect(plugin.panels).toEqual(['atm-panel']));
    await install(plugin, obsidian, null);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(plugin.panels).toEqual(['atm-panel']);
  });
});

describe('a moving picture in the studio', () => {
  it('is kept byte for byte when nothing is laid around it', async () => {
    const { plugin, vault, notices } = await setUp();
    const file = await movingFile();
    await plugin.openStudio({ file });
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__note')!.textContent).toContain('kept as it is'));
    goTo('Finish');
    type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "wisp" is in the collection "QA".'));
    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(recipe.imagePath).toMatch(/\.webm$/);
    expect(new Uint8Array(vault.files.get(recipe.imagePath) as ArrayBuffer)).toEqual(new Uint8Array(await file.arrayBuffer()));
  });

  it('is recorded with its frame as a video that plays and stays see-through outside the frame', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await movingFile() });
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    goTo('Finish');
    type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "wisp" is in the collection "QA".'), { timeout: 15000 });
    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(recipe.imagePath).toMatch(/\.webm$/);
    const frame = await videoFrameAt(vault, recipe.imagePath);
    expect(frame.width).toBe(frame.height);
    expect(pixel(frame, 0.5, 0.5)[0]).toBeGreaterThan(140);
    expect(pixel(frame, 0.5, 0.04)[3]).toBeGreaterThan(200);
    expect(pixel(frame, 0.03, 0.03)[3]).toBeLessThan(30);
  });
});

describe('the frame library', () => {
  it('takes an uploaded frame with its measured opening and the user\'s tags, and stars it', async () => {
    const { plugin } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'any.png') });
    goTo('Frame');
    byText(studio(), '.atm-library__bar button', 'Add a frame').click();
    const dialog = document.querySelector<HTMLElement>('.atm-entry')!;
    byText(dialog, 'button', 'Choose a file').click();
    const brass = canvasOf(300, (c) => {
      c.fillStyle = '#c08a2a';
      c.beginPath();
      c.arc(150, 150, 150, 0, Math.PI * 2);
      c.arc(150, 150, 105, 0, Math.PI * 2, true);
      c.fill();
    });
    const transfer = new DataTransfer();
    transfer.items.add(await fileOf(brass, 'brass_cogs.png'));
    const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!;
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(dialog.querySelector<HTMLInputElement>('.setting-item[data-name="Name"] input')!.value).toBe('brass cogs'));
    type(dialog.querySelector<HTMLInputElement>('.setting-item[data-name="Tags"] input')!, 'Steampunk, brass');
    byText(dialog, 'button', 'Add').click();
    await vi.waitFor(async () => expect((await plugin.loadData()).frames.map((frame) => frame.name)).toContain('brass cogs'));

    const kept = (await plugin.loadData()).frames.find((frame) => frame.name === 'brass cogs')!;
    expect(kept.tags).toEqual(['steampunk', 'brass']);
    expect(kept.tint).toBe(false);
    expect(kept.opening).toBeCloseTo(0.7, 1);
    await vi.waitFor(() => expect(studio().querySelector('button[aria-label="brass cogs"]')).not.toBeNull());
    expect([...studio().querySelectorAll('.atm-library__tags .atm-chip')].map((chip) => chip.textContent)).toEqual(['brass', 'steampunk']);
    studio().querySelector<HTMLElement>('button[aria-label="brass cogs: make a favourite"]')!.click();
    await vi.waitFor(async () => expect((await plugin.loadData()).frames.find((frame) => frame.name === 'brass cogs')!.star).toBe(true));
    await vi.waitFor(() => expect(studio().querySelector('.atm-library__grid .atm-tile:nth-child(2) .atm-tile__name')!.textContent).toBe('brass cogs'));
  });
});

describe('the panel\'s list of tokens', () => {
  async function make(plugin: Plugin, notices: string[], name: string, finish: () => void = () => {}): Promise<void> {
    const before = notices.length;
    await plugin.openStudio({ file: await fileOf(figure(), `${name}.png`) });
    goTo('Finish');
    finish();
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(before + 1));
  }
  function list(plugin: Plugin, vault: Vault): { host: HTMLElement; redraw: () => void } {
    const { obsidian } = standInObsidian();
    const host = document.body.appendChild(document.createElement('div'));
    const view = { text: '', tags: [], folder: '' };
    const { tokenList } = loadAtm<(o: unknown) => { tokenList: (app: unknown, plugin: unknown, host: HTMLElement, view: object) => void }>('tokenList.js')(obsidian);
    const redraw = (): void => { host.replaceChildren(); tokenList({ vault }, plugin, host, view); };
    redraw();
    return { host, redraw };
  }
  const titles = (host: HTMLElement): string[] => [...host.querySelectorAll('.atm-tokens__title')].map((title) => title.textContent!);
  const shown = (host: HTMLElement): string[] => [...host.querySelectorAll('.atm-tokens__row .atm-panel__token > div:last-child > div:first-child')].map((name) => name.textContent!);

  it('files a token in a new folder from the studio, opens that folder, and finds the token by a search from the top', async () => {
    const { plugin, vault, notices } = await setUp();
    await make(plugin, notices, 'imp', () => {
      type(control<HTMLSelectElement>('Folder', 'select'), '\u0000new', 'change');
      type(control<HTMLInputElement>('New folder\'s name', 'input'), 'Monsters / Fiends');
      type(control<HTMLInputElement>('Tags', 'input'), 'Fire, small');
    });
    await make(plugin, notices, 'guard');
    const { host } = list(plugin, vault);

    const impRecipe = Object.values((await plugin.loadData()).recipes).find((recipe) => recipe.name === 'imp')!;
    expect(impRecipe.imagePath).toMatch(/^atlas-vtt\/collections\/Default\/tokens\/Monsters\/Fiends\/imp_\d+_[a-z0-9]+\.png$/);
    expect(vault.files.has(impRecipe.imagePath)).toBe(true);
    expect(Object.values((await plugin.loadData()).recipes).find((recipe) => recipe.name === 'guard')!.imagePath).toMatch(/^atlas-vtt\/assets\//);
    expect(titles(host)).toEqual(['Recent', 'Folders', 'Not in a folder']);
    expect(shown(host)).toEqual(['guard', 'imp', 'guard']);
    expect(byText(host, '.atm-tokens__folder', 'Monsters').textContent).toBe('Monsters1');

    byText(host, '.atm-tokens__folder', 'Monsters').click();
    expect(shown(host)).toEqual([]);
    byText(host, '.atm-tokens__folder', 'Fiends').click();
    expect(shown(host)).toEqual(['imp']);
    byText(host, '.atm-tokens__crumbs button', 'All tokens').click();

    type(host.querySelector<HTMLInputElement>('input[type=search]')!, 'fie');
    expect(titles(host)).toEqual(['Found']);
    expect(shown(host)).toEqual(['imp']);
    type(host.querySelector<HTMLInputElement>('input[type=search]')!, '');
    byText(host, '.atm-library__tags .atm-chip', 'fire').click();
    expect(shown(host)).toEqual(['imp']);
  });

  it('moves a saved token to another collection by moving its record, and Atlas reads it there', async () => {
    const { plugin, vault, notices } = await setUp();
    await make(plugin, notices, 'imp', () => type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change'));
    const [from] = recordsOf(vault, 'QA');
    const art = Object.values((await plugin.loadData()).recipes)[0]!.imagePath;
    const { host, redraw } = list(plugin, vault);

    host.querySelector<HTMLElement>('button[aria-label="Folder and collection of imp"]')!.click();
    const dialog = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('.atm-token-dialog .setting-item[data-name="Collection"] select');
      expect(found).not.toBeNull();
      return found!.closest<HTMLElement>('.atm-token-dialog')!;
    });
    type(dialog.querySelector<HTMLSelectElement>('.setting-item[data-name="Collection"] select')!, 'Default', 'change');
    type(dialog.querySelector<HTMLSelectElement>('.setting-item[data-name="Folder"] select')!, 'NPCs', 'change');
    byText(dialog, 'button', 'Save').click();
    await vi.waitFor(() => expect(recordsOf(vault, 'Default')).toHaveLength(1));

    const [to] = recordsOf(vault, 'Default');
    expect(recordsOf(vault, 'QA')).toEqual([]);
    const filed = `atlas-vtt/collections/Default/tokens/NPCs/${art.slice(art.lastIndexOf('/') + 1)}`;
    expect(vault.renames).toEqual([[art, filed], [from, to]]);
    expect(vault.files.has(filed)).toBe(true);
    const read = parseRecordFile(String(vault.files.get(to!)), to!)!;
    expect(read.record).toMatchObject({ name: 'imp', collection: 'Default', imagePath: filed });
    expect(read.writtenFor).toBe('Default');
    await vi.waitFor(async () => expect(Object.values((await plugin.loadData()).recipes)[0]).toMatchObject({ collection: 'Default', folder: 'NPCs', imagePath: filed }));
    redraw();
    byText(host, '.atm-tokens__folder', 'NPCs').click();
    expect(shown(host)).toEqual(['imp']);
  });

  it('takes a token out of its folder again, back among Atlas\' assets, and follows a move made in Atlas', async () => {
    const { plugin, vault, notices } = await setUp();
    await make(plugin, notices, 'imp', () => type(control<HTMLSelectElement>('Folder', 'select'), 'NPCs', 'change'));
    const store = (plugin as unknown as { store: { place: (id: string, where: object) => Promise<void>; followRename: (from: string, to: string) => Promise<void>; recipes: Record<string, Recipe & { folder: string; collection: string }> } }).store;
    const made = Object.values(store.recipes)[0]!;
    expect(made.imagePath).toMatch(/^atlas-vtt\/collections\/Default\/tokens\/NPCs\//);
    const name = made.imagePath.slice(made.imagePath.lastIndexOf('/') + 1);

    await store.place(made.tokenId, { folder: '' });
    expect(store.recipes[made.tokenId]!.imagePath).toBe(`atlas-vtt/assets/${name}`);
    const [record] = recordsOf(vault, 'Default');
    expect(parseRecordFile(String(vault.files.get(record!)), record!)!.record).toMatchObject({ imagePath: `atlas-vtt/assets/${name}` });

    await store.followRename(`atlas-vtt/assets/${name}`, `atlas-vtt/collections/Default/tokens/Monsters/Imps/${name}`);
    expect(store.recipes[made.tokenId]).toMatchObject({ folder: 'Monsters/Imps', imagePath: `atlas-vtt/collections/Default/tokens/Monsters/Imps/${name}` });
  });

  it('moves a token\'s collection from the studio when it is saved again', async () => {
    const { plugin, vault, notices } = await setUp();
    await make(plugin, notices, 'imp', () => type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change'));
    const made = Object.values((await plugin.loadData()).recipes)[0]!;
    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    type(control<HTMLSelectElement>('Collection', 'select'), 'Default', 'change');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "imp" is updated.'));
    expect(recordsOf(vault, 'QA')).toEqual([]);
    const [to] = recordsOf(vault, 'Default');
    expect(parseRecordFile(String(vault.files.get(to!)), to!)!.record).toMatchObject({ id: made.tokenId, collection: 'Default', imagePath: made.imagePath });
  });
});
