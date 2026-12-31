import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// Advanced Token Manager's token studio, used as a user uses it: by its buttons and
// fields, on a stand-in for Obsidian and a vault in memory. What it wrote is read back the way Atlas
// reads it.

interface Template { id: string; name: string; frame: { id: string; color?: string } | null; backdrop: { kind: string; color?: string; id?: string } | null }
interface Store { templates: Template[]; lastTemplate: string; addTemplate: (name: string, look: object) => Promise<Template>; recipes: Record<string, Recipe>; adoptedArt: () => string[]; takeRingsOff: (paths: string[]) => Promise<{ tokens: number; maps: number; open: string[] }> }
interface Plugin { openStudio: (start?: object) => Promise<void>; openAtlasTokens: (only?: string) => Promise<void>; openConvert: () => Promise<void>; store: Store; openFiles: string[]; loadData: () => Promise<{ recipes: Record<string, Recipe>; frames: Array<{ name: string; tags: string[]; star: boolean; tint: boolean; opening: number }> }> }
interface Recipe { removeBackground?: { tolerance: number; fill?: boolean; byHand?: boolean; strokes: Array<{ mode: string; size: number; points: number[] }> } | null; adopted?: boolean; tokenId: string; imagePath: string; source: string; name: string; frame: { id: string; color?: string } | null; cutout: number[][] | { kind: string; strokes: Array<{ mode: string }> } | null; template?: string }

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
    control<HTMLInputElement>('Frame color', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Frame color', 'input[type=color]'), '#ff0000');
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
    control<HTMLInputElement>('Frame color', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Frame color', 'input[type=color]'), '#ff0000');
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
    control<HTMLInputElement>('Color backdrop', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Color backdrop', 'input[type=color]'), '#00ff00');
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
    // Removal is one button: it opens the window, and nothing is taken until that is applied
    byText(control<HTMLElement>('Remove the background', '.setting-item-control'), 'button', 'Remove the background').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-mask-modal')).not.toBeNull());
    expect(pixel(await shownToken(), 0.03, 0.03)).toEqual([255, 255, 255, 255]);
    byText(document, '.atm-mask-modal button', 'Apply').click();
    const cleared = await shownToken();
    expect(pixel(cleared, 0.03, 0.03)[3]).toBe(0);
    expect(pixel(cleared, 0.5, 0.5)).toEqual([176, 30, 30, 255]);
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('Removed');
    byText(control<HTMLElement>('Remove the background', '.setting-item-control'), 'button', 'Put it back').click();
    expect(pixel(await shownToken(), 0.03, 0.03)).toEqual([255, 255, 255, 255]);
  });

  it('offers the brush alone for a picture that is see-through already, and takes nothing off it by itself', async () => {
    const { plugin, notices } = await setUp();
    // The figure on see-through ground, with a black boot at its foot and a gray shadow beside it
    const picture = figure();
    const c = picture.getContext('2d')!;
    c.fillStyle = '#000000';
    c.fillRect(170, 330, 60, 60);
    c.fillStyle = '#808080';
    c.fillRect(300, 350, 80, 30);
    await plugin.openStudio({ file: await fileOf(picture, 'clear.png') });
    goTo('Background');
    const row = (): HTMLElement => studio().querySelector<HTMLElement>('.setting-item[data-name="Remove the background"]')!;
    const removal = (): HTMLElement => document.querySelector<HTMLElement>('.atm-mask-modal')!;
    expect(row().textContent).toContain('see-through already');
    byText(row(), 'button', 'Remove the background').click();
    await vi.waitFor(() => expect(removal()).not.toBeNull());
    // Nothing is found by itself, so what sets that is not offered; the brush starts on Remove
    expect(removal().textContent).toContain('Nothing found by itself');
    expect(removal().querySelector('.setting-item[data-name="How much to take"]')).toBeNull();
    expect(removal().querySelector('.setting-item[data-name="Remove closed-in patches"]')).toBeNull();
    expect(removal().querySelector('[data-mode="remove"]')!.getAttribute('aria-pressed')).toBe('true');
    // Applied with nothing painted, the picture stays as it is
    byText(removal(), 'button', 'Apply').click();
    expect(row().textContent).toContain('see-through already');
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('None');

    byText(row(), 'button', 'Remove the background').click();
    await vi.waitFor(() => expect(removal()).not.toBeNull());
    removal().querySelector<HTMLInputElement>('.setting-item[data-name="Preview"] input')!.click();
    const canvas = removal().querySelector<HTMLCanvasElement>('canvas')!;
    const box = canvas.getBoundingClientRect();
    const event = (name: string, x: number, y: number): PointerEvent => new PointerEvent(name, { clientX: box.left + x * box.width, clientY: box.top + y * box.height, button: 0, pointerId: 1, bubbles: true });
    type(removal().querySelector<HTMLInputElement>('.setting-item[data-name="Brush size"] input')!, '0.12');
    canvas.dispatchEvent(event('pointerdown', 0.76, 0.91));
    for (let step = 1; step <= 8; step++) canvas.dispatchEvent(event('pointermove', 0.76 + 0.18 * step / 8, 0.91));
    canvas.dispatchEvent(event('pointerup', 0.94, 0.91));
    expect(pixel(canvas, 0.85, 0.91)[3]).toBe(0);
    byText(removal(), 'button', 'Apply').click();
    expect(row().textContent).toContain('The background is removed by brush, with 1 brush stroke');
    const shown = await shownToken();
    // The shadow is gone; the figure and its black boot, which a color read from the see-through border would take, stay
    expect(pixel(shown, 0.85, 0.91)[3]).toBe(0);
    expect(pixel(shown, 0.5, 0.9)).toEqual([0, 0, 0, 255]);
    expect(pixel(shown, 0.5, 0.5)[3]).toBe(255);
    expect(pixel(shown, 0.5, 0.5)[0]).toBeGreaterThan(150);

    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const made = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(made.removeBackground).toMatchObject({ byHand: true, strokes: [{ mode: 'remove' }] });
    await plugin.openStudio({ recipe: made });
    goTo('Background');
    expect(row().textContent).toContain('The background is removed by brush');
    expect(pixel(await shownToken(), 0.85, 0.91)[3]).toBe(0);
  });

  it('takes any background off a picture by what the brush keeps, where ATM finds no plain one', async () => {
    const { plugin } = await setUp();
    const busy = canvasOf(SIDE, (c) => {
      for (let x = 0; x < SIDE; x += 20) for (let y = 0; y < SIDE; y += 20) { c.fillStyle = (x + y) % 40 === 0 ? '#204080' : '#c0a020'; c.fillRect(x, y, 20, 20); }
    });
    await plugin.openStudio({ file: await fileOf(busy, 'busy.png') });
    goTo('Background');
    const row = studio().querySelector<HTMLElement>('.setting-item[data-name="Remove the background"]')!;
    expect(row.textContent).toContain('ATM finds no plain background in this picture');
    expect(studio().textContent).toContain('a backdrop would not show behind it');
    byText(row, 'button', 'Remove the background').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-mask-modal')).not.toBeNull());
    const removal = document.querySelector<HTMLElement>('.atm-mask-modal')!;
    expect(removal.textContent).toContain('Nothing found by itself');
    // The brush starts on Keep: what is drawn round and so filled stays, and all the rest of the background comes off
    expect(removal.querySelector('[data-mode="keep"]')!.getAttribute('aria-pressed')).toBe('true');
    const canvas = removal.querySelector<HTMLCanvasElement>('canvas')!;
    const box = canvas.getBoundingClientRect();
    const event = (name: string, [x, y]: number[]): PointerEvent => new PointerEvent(name, { clientX: box.left + x * box.width, clientY: box.top + y * box.height, button: 0, pointerId: 1, bubbles: true });
    type(removal.querySelector<HTMLInputElement>('.setting-item[data-name="Brush size"] input')!, '0.04');
    const round = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7], [0.3, 0.3]];
    canvas.dispatchEvent(event('pointerdown', round[0]!));
    for (const corner of round.slice(1)) canvas.dispatchEvent(event('pointermove', corner));
    canvas.dispatchEvent(event('pointerup', round[4]!));
    removal.querySelector<HTMLInputElement>('.setting-item[data-name="Preview"] input')!.click();
    expect(pixel(canvas, 0.5, 0.5)[3]).toBe(255);
    expect(pixel(canvas, 0.3, 0.5)[3]).toBe(255);
    expect(pixel(canvas, 0.1, 0.1)[3]).toBe(0);
    expect(pixel(canvas, 0.85, 0.5)[3]).toBe(0);
    // Red inside what is kept takes that part alone
    removal.querySelector<HTMLElement>('[data-mode="remove"]')!.click();
    canvas.dispatchEvent(event('pointerdown', [0.5, 0.5]));
    canvas.dispatchEvent(event('pointerup', [0.5, 0.5]));
    expect(pixel(canvas, 0.5, 0.5)[3]).toBe(0);
    expect(pixel(canvas, 0.4, 0.4)[3]).toBe(255);
    byText(removal, 'button', 'Apply').click();
    expect(studio().querySelector('.setting-item[data-name="Remove the background"]')!.textContent).toContain('The background is removed by brush, with 2 brush strokes');
    expect(studio().textContent).not.toContain('a backdrop would not show behind it');
    const shown = await shownToken();
    expect(pixel(shown, 0.4, 0.4)[3]).toBe(255);
    expect(pixel(shown, 0.1, 0.1)[3]).toBe(0);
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
    const cutout = document.querySelector<HTMLElement>('.atm-cutout-modal')!;
    cutout.querySelector<HTMLElement>('button[aria-label="Zoom in"]')!.click();
    expect(cutout.querySelector<HTMLElement>('.atm-cutout__well')!.style.width).toBe('150%');
    expect(cutout.querySelector('.atm-cutout__zoomed')!.textContent).toBe('150%');
    cutout.querySelector<HTMLElement>('button[aria-label="Zoom out"]')!.click();
    expect(cutout.querySelector<HTMLElement>('.atm-cutout__well')!.style.width).toBe('100%');
    // As on Atlas' map: a notch of the mouse wheel zooms, two fingers on a touchpad do not, and the right button drags the view
    const view = cutout.querySelector<HTMLElement>('.atm-cutout__view')!;
    const turn = (init: WheelEventInit & { wheelDeltaY: number }): boolean => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 200, clientY: 200, ...init });
      Object.defineProperty(event, 'wheelDeltaY', { value: init.wheelDeltaY });
      Object.defineProperty(event, 'wheelDeltaX', { value: 0 });
      view.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(turn({ deltaY: 30, wheelDeltaY: -90 })).toBe(false);
    expect(cutout.querySelector('.atm-cutout__zoomed')!.textContent).toBe('100%');
    expect(turn({ deltaY: -4, wheelDeltaY: 120 })).toBe(true);
    expect(cutout.querySelector('.atm-cutout__zoomed')!.textContent).toBe('119%');
    expect(turn({ deltaY: -50, wheelDeltaY: 150, ctrlKey: true })).toBe(true);
    expect(cutout.querySelector('.atm-cutout__zoomed')!.textContent).toBe('168%');
    view.style.overflow = 'auto';
    view.style.height = '200px';
    view.style.width = '200px';
    view.scrollLeft = 60;
    view.scrollTop = 60;
    const held = { button: 2, pointerId: 7, bubbles: true, cancelable: true };
    view.dispatchEvent(new PointerEvent('pointerdown', { ...held, clientX: 100, clientY: 100 }));
    view.dispatchEvent(new PointerEvent('pointermove', { ...held, clientX: 80, clientY: 70 }));
    view.dispatchEvent(new PointerEvent('pointerup', { ...held, clientX: 80, clientY: 70 }));
    expect([view.scrollLeft, view.scrollTop]).toEqual([80, 90]);
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    view.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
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
    // The picker's tags wait behind "Filter by tag", and stay open through a choice, which draws the step anew
    expect(studio().querySelector('.atm-library__tags')).toBeNull();
    expect(studio().querySelector('.atm-tokens__filterhead')!.textContent).toBe('▸ Filter by tag2 tags');
    studio().querySelector<HTMLElement>('.atm-tokens__filterhead')!.click();
    expect([...studio().querySelectorAll('.atm-library__tags .atm-chip')].map((chip) => chip.textContent)).toEqual(['brass1', 'steampunk1']);
    byText(studio(), '.atm-library__tags .atm-chip', 'brass').click();
    studio().querySelector<HTMLElement>('button[aria-label="brass cogs"]')!.click();
    expect(studio().querySelector('.atm-tokens__filterhead')!.textContent).toBe('▾ Filter by tag1 on: brass');
    expect([...studio().querySelectorAll('.atm-tile__name')].map((name) => name.textContent)).toEqual(['brass cogs']);
    studio().querySelector<HTMLElement>('.atm-tokens__filterclear')!.click();
    studio().querySelector<HTMLElement>('button[aria-label="brass cogs: make a favorite"]')!.click();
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
  it('draws Atlas\' card of a token\'s one-token encounter under its row at a click on its pin, and takes it away at the next', async () => {
    const { plugin, vault, notices } = await setUp();
    await make(plugin, notices, 'imp');
    const { obsidian } = standInObsidian();
    const drawn: string[] = [];
    const withCards = { ...obsidian, Component: class { load(): void {} unload(): void {} }, MarkdownRenderer: { render: async (_app: unknown, markdown: string, el: HTMLElement) => { drawn.push(markdown); el.textContent = markdown; } } };
    const host = document.body.appendChild(document.createElement('div'));
    const view = { text: '', tags: [], folder: '' };
    loadAtm<(o: unknown) => { tokenList: (app: unknown, plugin: unknown, host: HTMLElement, view: object) => void }>('tokenList.js')(withCards).tokenList({ vault }, plugin, host, view);
    const pin = (): HTMLElement => host.querySelector<HTMLElement>('[aria-label="Place imp on the map"]')!;

    pin().click();
    await vi.waitFor(() => expect(drawn).toHaveLength(1), { timeout: 4000 });
    const recipe = Object.values((await plugin.loadData()).recipes).find((one) => one.name === 'imp')!;
    const path = `atlas-vtt/collections/Default/encounters/Advanced Token Manager/place-${recipe.tokenId}.json`;
    expect(drawn[0]).toBe(`![[${path}]]`);
    expect(host.querySelectorAll('.atm-tokens__placecard')).toHaveLength(1);
    expect(pin().getAttribute('aria-pressed')).toBe('true');

    pin().click();
    expect(host.querySelector('.atm-tokens__placecard')).toBeNull();
    expect(vault.files.has(path)).toBe(true);
  });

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
    expect(impRecipe.imagePath).toMatch(/^atlas-vtt\/collections\/Default\/tokens\/Monsters\/Fiends\/imp_\d+_[a-z0-9]+\.webp$/);
    expect(vault.files.has(impRecipe.imagePath)).toBe(true);
    expect(Object.values((await plugin.loadData()).recipes).find((recipe) => recipe.name === 'guard')!.imagePath).toMatch(/^atlas-vtt\/assets\//);
    expect(titles(host)).toEqual([]);
    // The folders wait behind one row with their number, closed at the top until it is clicked
    const folders = (): HTMLElement => host.querySelector<HTMLElement>('.atm-tokens__folders > button')!;
    expect([folders().textContent, folders().getAttribute('aria-expanded')]).toEqual(['▸ Folders3', 'false']);
    expect(host.querySelector('.atm-tokens__add')).toBeNull();
    folders().click();
    expect(folders().getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('.atm-tokens__add')!.textContent).toBe('+ New folder');
    // The tokens used last are open to begin with, behind a row that closes them
    const recent = (): HTMLElement => host.querySelector<HTMLElement>('.atm-tokens__recent > button')!;
    expect([recent().textContent, recent().getAttribute('aria-expanded')]).toEqual(['▾ Recent2', 'true']);
    recent().click();
    expect([recent().textContent, recent().getAttribute('aria-expanded')]).toEqual(['▸ Recent2', 'false']);
    expect(shown(host)).toEqual([]);
    recent().click();
    // The tokens filed nowhere wait behind one row with their number, closed until it is clicked
    const loose = (): HTMLElement => host.querySelector<HTMLElement>('.atm-tokens__loose > button')!;
    expect([loose().textContent, loose().getAttribute('aria-expanded')]).toEqual(['▸ Not in a folder1', 'false']);
    expect(shown(host)).toEqual(['guard', 'imp']);
    loose().click();
    expect([loose().textContent, loose().getAttribute('aria-expanded')]).toEqual(['▾ Not in a folder1', 'true']);
    expect(shown(host)).toEqual(['guard', 'imp', 'guard']);
    loose().click();
    expect(shown(host)).toEqual(['guard', 'imp']);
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
    // The tags wait behind "Filter by tag", which says how many there are and, once one is on, which
    const filter = (): HTMLElement => host.querySelector<HTMLElement>('.atm-tokens__filterhead')!;
    expect([filter().textContent, filter().getAttribute('aria-expanded')]).toEqual(['▸ Filter by tag2 tags', 'false']);
    expect(host.querySelector('.atm-library__tags')).toBeNull();
    filter().click();
    expect(host.querySelector('.atm-tokens__filterhint')!.textContent).toContain('Click a tag to show only the tokens that carry it');
    expect([...host.querySelectorAll('.atm-library__tags .atm-chip')].map((chip) => chip.textContent)).toEqual(['Fire1', 'small1']);
    byText(host, '.atm-library__tags .atm-chip', 'Fire').click();
    expect(shown(host)).toEqual(['imp']);
    filter().click();
    expect(filter().textContent).toBe('▸ Filter by tag1 on: Fire');
    expect(shown(host)).toEqual(['imp']);
    host.querySelector<HTMLElement>('.atm-tokens__filterclear')!.click();
    expect(filter().textContent).toBe('▸ Filter by tag2 tags');
    expect(host.querySelector('.atm-tokens__filterclear')).toBeNull();
  });

  it('offers the tags the collection registers in Atlas, and writes a token\'s tags as Atlas spells them', async () => {
    const { plugin, vault, notices } = await setUp();
    const collectionFile = JSON.stringify({ format: 1, uid: 'c1', version: 1, tags: { 'tokens:party-member': { id: 'party-member', name: 'Party Member', group: 'tokens' }, 'tokens:boss': { id: 'boss', name: 'Boss', group: 'tokens' }, 'maps:cave': { id: 'cave', name: 'Cave', group: 'maps' } }, settings: { conditions: [] } });
    vault.files.set('atlas-vtt/collections/Default/collection.json', collectionFile);
    const chips = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.atm-studio__tags .atm-chip')];
    const on = (): string[] => chips().filter((chip) => chip.getAttribute('aria-pressed') === 'true').map((chip) => chip.textContent!);
    await make(plugin, notices, 'hero', () => {
      expect(chips().map((chip) => chip.textContent)).toEqual(['Boss', 'Party Member']);
      expect(on()).toEqual([]);
      chips()[1]!.click();
      expect(control<HTMLInputElement>('Tags', 'input').value).toBe('Party Member');
      type(control<HTMLInputElement>('Tags', 'input'), 'party member, boss, Fire');
      expect(on()).toEqual(['Boss', 'Party Member']);
      expect(control<HTMLElement>('Tags', '.setting-item-description').textContent).toContain('"Fire"');
      type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
      expect(chips()).toEqual([]);
      type(control<HTMLSelectElement>('Add to collection', 'select'), 'Default', 'change');
      expect(on()).toEqual(['Boss', 'Party Member']);
    });

    const [recordPath] = recordsOf(vault, 'Default');
    expect(parseRecordFile(String(vault.files.get(recordPath!)), recordPath!)!.record!.tags).toEqual(['Party Member', 'Boss', 'Fire']);
    expect(Object.values((await plugin.loadData()).recipes).find((recipe) => recipe.name === 'hero')!.tags).toEqual(['Party Member', 'Boss', 'Fire']);
    expect(vault.files.get('atlas-vtt/collections/Default/collection.json')).toBe(collectionFile);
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
    host.querySelector<HTMLElement>('.atm-tokens__folders > button')!.click();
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

describe('a token Atlas made', () => {
  const ART = 'atlas-vtt/assets/Orc_1_orc001.png';
  const RECORD = 'atlas-vtt/collections/QA/tokens/token-1-orc001.json';
  const CLOSED = 'Maps/cave.atlasmap';
  const OPEN = 'Maps/keep.atlasmap';
  const mapOf = (art: string): string => JSON.stringify({ version: 3, state: { objects: { tokens: { a: { id: 'a', imagePath: art, x: 5 }, e: { id: 'e', imagePath: 'atlas-vtt/assets/Elf.webp' } } } } });
  const placed = (vault: Vault, path: string): Record<string, { imagePath: string; showRing?: boolean; x?: number }> => JSON.parse(String(vault.files.get(path))).state.objects.tokens;

  /** A token as Atlas keeps one with its ring: square art, a record that links a statblock, and the token on two maps. */
  async function atlasToken(vault: Vault, plugin: Plugin): Promise<void> {
    vault.files.set(ART, await (await fileOf(figure('#224488'), 'orc.png')).arrayBuffer());
    vault.files.set(RECORD, JSON.stringify({ atlasRecord: { format: 1, id: 'token-1-orc001', type: 'token', name: 'Orc', tags: ['orc'], collection: 'QA', createdAt: 100, modifiedAt: 100, imagePath: ART, statblockPath: 'Monsters/Orc.md', thumbnailPath: 'atlas-vtt/thumbs/orc.webp' } }));
    vault.files.set(CLOSED, mapOf(ART));
    vault.files.set(OPEN, mapOf(ART));
    plugin.openFiles.push(OPEN);
  }
  const picker = (): HTMLElement => document.querySelector<HTMLElement>('.atm-atlas-tokens')!;
  const recordAt = (vault: Vault, path: string): Record<string, unknown> => parseRecordFile(String(vault.files.get(path)), path)!.record;

  it('gets a ring around the picture Atlas keeps, and stays the same token on the maps', async () => {
    const { plugin, vault, notices } = await setUp();
    await atlasToken(vault, plugin);
    await plugin.openAtlasTokens();
    const row = picker().querySelector<HTMLElement>('[data-token="token-1-orc001"]')!;
    expect([...row.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Add a ring in ATM', 'Replace art in ATM']);
    byText(row, 'button', 'Add a ring in ATM').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-studio .modal-title')?.textContent).toBe('Add a ring: Orc'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__step.is-current')?.textContent).toContain('Frame'));

    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: choose a frame for the token first.'));
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Stone"]')!.click();
    goTo('Finish');
    expect(studio().textContent).toContain('Saving switches that ring off');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Orc" is updated.'));
    await vi.waitFor(() => expect(document.querySelector('.atm-studio')).toBeNull());

    // The art's file was renamed for its new kind and written over: what names it follows the rename
    const art = ART.replace('.png', '.webp');
    expect(vault.renames).toContainEqual([ART, art]);
    expect(vault.files.has(ART)).toBe(false);
    expect(recordsOf(vault, 'QA')).toEqual([RECORD]);
    const record = recordAt(vault, RECORD);
    expect(record).toMatchObject({ id: 'token-1-orc001', name: 'Orc', createdAt: 100, imagePath: art, showRing: false, statblockPath: 'Monsters/Orc.md' });
    expect(record.thumbnailPath).toBeUndefined();
    const token = await pictureAt(vault, art);
    expect(pixel(token, 0.02, 0.02)[3]).toBe(0);
    expect(pixel(token, 0.5, 0.5)[0]).toBeGreaterThan(150);

    // It is a token of ATM's now, with the picture Atlas kept as its source
    const recipe = (await plugin.loadData()).recipes['token-1-orc001']!;
    expect(recipe).toMatchObject({ adopted: true, imagePath: art, frame: { id: 'builtin:stone' } });
    expect(recipe.source).toMatch(/^ATM\/sources\//);

    // The closed map lost Atlas' ring on this token alone; the open one is named and waits
    // (the stand-in vault follows no rename, so the maps still name the art's old path)
    expect(placed(vault, CLOSED)).toEqual({ a: { id: 'a', imagePath: ART, x: 5, showRing: false }, e: { id: 'e', imagePath: 'atlas-vtt/assets/Elf.webp' } });
    expect(placed(vault, OPEN).a!.showRing).toBeUndefined();
    expect(notices).toContain('ATM: took Atlas\' ring off 1 placed token in 1 map.');
    expect(notices.some((text) => text.includes('keep.atlasmap') && text.includes('Close it'))).toBe(true);

    // Once the map is closed and names the art where it is now, the command's work reaches it
    vault.files.set(OPEN, mapOf(art));
    plugin.openFiles.length = 0;
    expect(await plugin.store.takeRingsOff(plugin.store.adoptedArt())).toEqual({ tokens: 1, maps: 1, open: [] });
    expect(placed(vault, OPEN).a!.showRing).toBe(false);

    await plugin.openAtlasTokens();
    expect([...picker().querySelectorAll('[data-token="token-1-orc001"] button')].map((button) => button.textContent)).toEqual(['Edit in ATM']);
  });

  it('becomes an Atlas look on an Atlas that takes rings, and the maps are left as they are', async () => {
    const { plugin, vault, notices } = await setUp();
    const added: { id: string; source: string }[] = [];
    (plugin.app as unknown as { plugins: unknown }).plugins = { plugins: { 'atlas-vtt': { api: { rings: {
      list: () => added.map((ring) => ({ ...ring, builtIn: false, colouring: 'none' })),
      add: async (ring: { source: string }) => { const made = { id: `ring-${added.length + 1}`, source: ring.source }; added.push(made); return made; },
    } } } } };
    await atlasToken(vault, plugin);
    const maps = [String(vault.files.get(CLOSED)), String(vault.files.get(OPEN))];
    await plugin.openAtlasTokens();
    byText(picker().querySelector<HTMLElement>('[data-token="token-1-orc001"]')!, 'button', 'Add a ring in ATM').click();
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__step.is-current')?.textContent).toContain('Frame'));
    studio().querySelector<HTMLElement>('button[aria-label="Stone"]')!.click();
    goTo('Finish');
    expect(studio().textContent).toContain('Saving replaces that ring with what you set here, on every map.');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Orc" is updated.'));
    await vi.waitFor(() => expect(document.querySelector('.atm-studio')).toBeNull());

    // The same token, with ATM's frame as its ring and the art ATM drew: Atlas follows a library token's look on every map
    const record = recordAt(vault, RECORD) as { id: string; statblockPath: string; look: { ring: string; art: { picture: string }; over: unknown } };
    expect(record).toMatchObject({ id: 'token-1-orc001', statblockPath: 'Monsters/Orc.md', look: { ring: 'ring-1', over: null } });
    expect(added[0]!.source).toBe('advanced-token-manager:builtin:stone');
    expect(vault.files.has(record.look.art.picture)).toBe(true);
    expect([String(vault.files.get(CLOSED)), String(vault.files.get(OPEN))]).toEqual(maps);
    expect(notices.some((text) => text.includes('Atlas\' ring'))).toBe(false);
  });

  it('takes new art made in the studio in place of its own', async () => {
    const { plugin, vault, notices } = await setUp();
    await atlasToken(vault, plugin);
    plugin.openFiles.length = 0;
    await plugin.openAtlasTokens('token-1-orc001');
    byText(picker(), 'button', 'Replace art in ATM').click();
    await vi.waitFor(() => expect(document.querySelector('.atm-studio .modal-title')?.textContent).toBe('Replace art: Orc'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__step')).not.toBeNull());
    expect(byText(studio(), '.atm-studio__step', 'Finish').hasAttribute('disabled')).toBe(true);

    const given = new DataTransfer();
    given.items.add(await fileOf(figure(), 'orc_warlord.png'));
    const input = studio().querySelector<HTMLInputElement>('input[type=file]')!;
    input.files = given.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(byText(studio(), '.atm-studio__step', 'Finish').hasAttribute('disabled')).toBe(false));
    goTo('Background');
    control<HTMLInputElement>('Color backdrop', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Color backdrop', 'input[type=color]'), '#00ff00');
    goTo('Finish');
    expect(control<HTMLInputElement>('Name', 'input').value).toBe('Orc');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Orc" is updated.'));

    const art = ART.replace('.png', '.webp');
    expect(recordsOf(vault, 'QA')).toEqual([RECORD]);
    expect(recordAt(vault, RECORD)).toMatchObject({ id: 'token-1-orc001', imagePath: art, showRing: false, statblockPath: 'Monsters/Orc.md' });
    const [r, g, b] = pixel(await pictureAt(vault, art), 0.15, 0.5);
    expect([r! < 40, g! > 215, b! < 40]).toEqual([true, true, true]);
    expect(placed(vault, CLOSED).a).toMatchObject({ showRing: false });
    expect(placed(vault, OPEN).a).toMatchObject({ showRing: false });
    expect(Object.keys((await plugin.loadData()).recipes)).toEqual(['token-1-orc001']);
  });
});

describe('a token of ATM\'s that is given another picture', () => {
  it('stays the same token: its id, its record and its art\'s file', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'imp.png') });
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Stone"]')!.click();
    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const made = Object.values((await plugin.loadData()).recipes)[0]!;

    await plugin.openStudio({ recipe: made });
    const given = new DataTransfer();
    given.items.add(await fileOf(figure('#ffffff'), 'imp_two.png'));
    const input = studio().querySelector<HTMLInputElement>('input[type=file]')!;
    input.files = given.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__drop')!.textContent).toContain('imp_two.png'));
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Save token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "imp" is updated.'));

    const recipes = (await plugin.loadData()).recipes;
    expect(Object.keys(recipes)).toEqual([made.tokenId]);
    expect(recipes[made.tokenId]).toMatchObject({ imagePath: made.imagePath, frame: { id: 'builtin:band' } });
    expect(recipes[made.tokenId]!.source).not.toBe(made.source);
    expect(recordsOf(vault, 'Default')).toHaveLength(1);
  });
});

describe('a new token that is to go on a map', () => {
  it('is created, and the way to it in Atlas is shown with its name copied', async () => {
    const { plugin, vault, notices } = await setUp();
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { copied = text; } } });
    await plugin.openStudio({ file: await fileOf(figure(), 'wolf.png') });
    const find = byText(studio(), '.atm-studio__foot button', 'Create and find in Atlas');
    expect(find.classList.contains('atm-hidden')).toBe(true);
    goTo('Finish');
    expect(find.classList.contains('atm-hidden')).toBe(false);
    type(control<HTMLInputElement>('Name', 'input'), 'Dire Wolf');
    type(control<HTMLSelectElement>('Add to collection', 'select'), 'QA', 'change');
    type(control<HTMLSelectElement>('Folder', 'select'), 'Monsters', 'change');
    byText(studio(), '.atm-studio__foot button', 'Create and find in Atlas').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    expect(copied).toBe('Dire Wolf');
    expect(notices[0]).toContain('"Dire Wolf" is in Atlas\' asset manager under QA › Monsters.');
    expect(notices[0]).toContain('Its name is copied');
    expect(recordsOf(vault, 'QA')).toHaveLength(1);

    const made = Object.values((await plugin.loadData()).recipes)[0]!;
    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    // A token that is there already is found the same way, after its changes are saved
    type(control<HTMLInputElement>('Name', 'input'), 'Dire Wolf Alpha');
    byText(studio(), '.atm-studio__foot button', 'Save and find in Atlas').click();
    await vi.waitFor(() => expect(notices).toHaveLength(2));
    expect(copied).toBe('Dire Wolf Alpha');
    expect(notices[1]).toContain('"Dire Wolf Alpha" is in Atlas\' asset manager under QA › Monsters.');
    expect(recordsOf(vault, 'QA')).toHaveLength(1);
  });

  it('says when a step goes on below what shows, and scrolls on when asked', async () => {
    const { plugin } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'wolf.png') });
    goTo('Background');
    const body = studio().querySelector<HTMLElement>('.atm-studio__body')!;
    const more = byText(studio(), '.atm-studio__main button', 'More below');
    body.style.maxHeight = '120px';
    body.style.overflowY = 'auto';
    await vi.waitFor(() => expect(more.classList.contains('atm-hidden')).toBe(false));
    body.scrollTop = body.scrollHeight;
    await vi.waitFor(() => expect(more.classList.contains('atm-hidden')).toBe(true));
  });
});

describe('converting a collection\'s token art to WebP', () => {
  /** A picture that a PNG stores badly: every pixel another color. */
  async function noisy(): Promise<ArrayBuffer> {
    const canvas = canvasOf(SIDE, (c) => {
      const pixels = c.createImageData(SIDE, SIDE);
      for (let at = 0; at < pixels.data.length; at += 4) {
        pixels.data[at] = (at * 7) % 251;
        pixels.data[at + 1] = (at * 13) % 241;
        pixels.data[at + 2] = (at * 29) % 239;
        pixels.data[at + 3] = 255;
      }
      c.putImageData(pixels, 0, 0);
    });
    return (await fileOf(canvas, 'noise.png')).arrayBuffer();
  }
  const record = (id: string, name: string, imagePath: string): string => JSON.stringify({ atlasRecord: { format: 1, id, type: 'token', name, tags: [], collection: 'QA', createdAt: 1, modifiedAt: 1, imagePath, statblockPath: `Monsters/${name}.md` } });
  const window = (): HTMLElement => document.querySelector<HTMLElement>('.atm-convert')!;
  const kindOf = (vault: Vault, path: string): string => String.fromCharCode(...new Uint8Array(vault.files.get(path) as ArrayBuffer).subarray(0, 12));

  it('writes each still again as WebP under its own name, for every token that shows it, and leaves the rest', async () => {
    const { plugin, vault } = await setUp();
    const png = await noisy();
    const webp = await (await fileOf(figure(), 'imp.webp', 'image/webp')).arrayBuffer();
    vault.files.set('atlas-vtt/assets/Orc.png', png);
    vault.files.set('atlas-vtt/assets/Imp.webp', webp);
    vault.files.set('Campaign/Art/hero.png', png);
    vault.files.set('atlas-vtt/assets/Taken.png', png);
    vault.files.set('atlas-vtt/assets/Taken.webp', webp);
    for (const [id, name, art] of [['t-orc', 'Orc', 'atlas-vtt/assets/Orc.png'], ['t-chief', 'Orc Chief', 'atlas-vtt/assets/Orc.png'], ['t-imp', 'Imp', 'atlas-vtt/assets/Imp.webp'], ['t-hero', 'Hero', 'Campaign/Art/hero.png'], ['t-taken', 'Taken', 'atlas-vtt/assets/Taken.png']] as const) {
      vault.files.set(`atlas-vtt/collections/QA/tokens/${id}.json`, record(id, name, art));
    }

    await plugin.openConvert();
    await vi.waitFor(() => expect(window().querySelector('select')).not.toBeNull());
    expect(window().textContent).toContain('No picture in this collection needs converting.');
    type(window().querySelector<HTMLSelectElement>('select')!, 'QA', 'change');
    expect(window().textContent).toContain('2 pictures can be converted');
    expect(window().textContent).toContain('1 picture lies outside Atlas\' folders');
    byText(window(), 'button', 'Convert').click();
    await vi.waitFor(() => expect(window().textContent).toContain('Converted 1 picture and saved'));
    expect(window().textContent).toContain('Taken.png: another file already has its name as WebP');
    expect(window().textContent).toContain('hero.png: outside Atlas\' folders');

    expect(vault.renames).toContainEqual(['atlas-vtt/assets/Orc.png', 'atlas-vtt/assets/Orc.webp']);
    expect(vault.files.has('atlas-vtt/assets/Orc.png')).toBe(false);
    expect(kindOf(vault, 'atlas-vtt/assets/Orc.webp')).toMatch(/^RIFF....WEBP$/s);
    expect((vault.files.get('atlas-vtt/assets/Orc.webp') as ArrayBuffer).byteLength).toBeLessThan(png.byteLength);
    for (const id of ['t-orc', 't-chief']) {
      const path = `atlas-vtt/collections/QA/tokens/${id}.json`;
      const read = parseRecordFile(String(vault.files.get(path)), path)!.record;
      expect(read).toMatchObject({ id, imagePath: 'atlas-vtt/assets/Orc.webp', statblockPath: expect.stringContaining('Monsters/') });
      expect(read.modifiedAt).toBeGreaterThan(1);
    }
    // The picture as it was went to the trash, and nothing else was touched
    expect([...vault.files.keys()].filter((path) => path.startsWith('ATM/originals/'))).toEqual([]);
    expect(vault.files.get('Campaign/Art/hero.png')).toBe(png);
    expect(vault.files.get('atlas-vtt/assets/Taken.png')).toBe(png);
    expect(vault.files.get('atlas-vtt/assets/Imp.webp')).toBe(webp);
    expect(String(vault.files.get('atlas-vtt/collections/QA/tokens/t-hero.json'))).toContain('Campaign/Art/hero.png');
  });

  it('follows a token of ATM\'s whose picture it converted, so that it can still be edited', async () => {
    const { plugin, vault, notices } = await setUp();
    vault.files.set('atlas-vtt/assets/Orc.png', await noisy());
    vault.files.set('atlas-vtt/collections/QA/tokens/t-orc.json', record('t-orc', 'Orc', 'atlas-vtt/assets/Orc.png'));
    plugin.store.recipes['t-orc'] = { tokenId: 't-orc', name: 'Orc', imagePath: 'atlas-vtt/assets/Orc.png', source: 'ATM/sources/orc.png', frame: null, cutout: null };

    await plugin.openConvert();
    await vi.waitFor(() => expect(window().querySelector('select')).not.toBeNull());
    type(window().querySelector<HTMLSelectElement>('select')!, 'QA', 'change');
    byText(window(), 'button', 'Convert').click();
    await vi.waitFor(() => expect(window().textContent).toContain('Converted 1 picture'));
    expect(plugin.store.recipes['t-orc']!.imagePath).toBe('atlas-vtt/assets/Orc.webp');
    expect(notices).toEqual([]);
  });
});

describe('a still that becomes a token as it is', () => {
  it('is stored as WebP, as Atlas stores stills, and stays the picture it was', async () => {
    const { plugin, vault, notices } = await setUp();
    const file = await fileOf(figure('#224488'), 'knight.png');
    await plugin.openStudio({ file });
    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(recipe.imagePath).toMatch(/^atlas-vtt\/assets\/knight_\d+_[a-z0-9]+\.webp$/);
    expect((vault.files.get(recipe.imagePath) as ArrayBuffer).byteLength).toBeLessThan(file.size);
    const token = await pictureAt(vault, recipe.imagePath);
    expect([token.width, token.height]).toEqual([SIDE, SIDE]);
    const [r, g, b] = pixel(token, 0.05, 0.05);
    expect([r! < 70, g! > 30 && g! < 110, b! > 100]).toEqual([true, true, true]);
    // The source it can be made from again is the picture as it was given
    expect(recipe.source).toMatch(/\.png$/);
    expect(new Uint8Array(vault.files.get(recipe.source) as ArrayBuffer)).toEqual(new Uint8Array(await file.arrayBuffer()));
  });
});

describe('the brush for background removal', () => {
  /** The red figure on white with a pale shield that reaches out of it into the background, which removal takes for background. */
  const withShield = (): HTMLCanvasElement => {
    const canvas = figure('#ffffff');
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#fafafa';
    c.fillRect(300, 180, 70, 40);
    return canvas;
  };
  const brushWindow = (): HTMLElement => document.querySelector<HTMLElement>('.atm-mask-modal')!;
  function paint(from: [number, number], to: [number, number]): void {
    const canvas = brushWindow().querySelector<HTMLCanvasElement>('canvas')!;
    const box = canvas.getBoundingClientRect();
    const event = (name: string, [x, y]: [number, number]): PointerEvent => new PointerEvent(name, { clientX: box.left + x * box.width, clientY: box.top + y * box.height, button: 0, pointerId: 1, bubbles: true });
    canvas.dispatchEvent(event('pointerdown', from));
    for (let step = 1; step <= 8; step++) canvas.dispatchEvent(event('pointermove', [from[0] + (to[0] - from[0]) * step / 8, from[1] + (to[1] - from[1]) * step / 8]));
    canvas.dispatchEvent(event('pointerup', to));
  }
  const brushRow = (): HTMLElement => studio().querySelector<HTMLElement>('.setting-item[data-name="Remove the background"]')!;

  it('keeps what the user paints, shows the result at once, and is there again when the token is edited', async () => {
    const { plugin, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(withShield(), 'paladin.png') });
    goTo('Background');
    expect(brushRow().textContent).toContain('ATM finds it, and a brush corrects');

    byText(brushRow(), 'button', 'Remove the background').click();
    await vi.waitFor(() => expect(brushWindow()).not.toBeNull());
    const picture = brushWindow().querySelector<HTMLCanvasElement>('canvas')!;
    // The whole picture shows, the figure marked blue and the background, with the shield in it, marked red
    const [figureRed, , figureBlue] = pixel(picture, 0.5, 0.5);
    expect(pixel(picture, 0.5, 0.5)[3]).toBe(255);
    expect(figureBlue).toBeGreaterThan(80);
    expect(figureRed).toBeLessThan(170);
    const ground = pixel(picture, 0.82, 0.3);
    expect(ground[3]).toBe(255);
    expect(ground[0]).toBeGreaterThan(ground[1] + 40);
    expect(pixel(picture, 0.82, 0.5)[0]).toBeGreaterThan(pixel(picture, 0.82, 0.5)[1] + 40);
    // The ground behind see-through parts is dark or light as chosen here
    const well = brushWindow().querySelector<HTMLElement>('.atm-mask__well')!;
    expect(well.classList.contains('is-dark')).toBe(true);
    brushWindow().querySelector<HTMLInputElement>('.setting-item[data-name="Light ground"] input')!.click();
    expect(well.classList.contains('is-light')).toBe(true);
    expect(well.classList.contains('is-dark')).toBe(false);
    expect(brushWindow().querySelector('[data-mode="keep"]')!.getAttribute('aria-pressed')).toBe('true');
    type(brushWindow().querySelector<HTMLInputElement>('.setting-item[data-name="Brush size"] input')!, '0.14');
    paint([0.74, 0.5], [0.93, 0.5]);
    expect(brushWindow().querySelector('.atm-mask__state')!.textContent).toBe('1 stroke.');
    // The shield is marked green now: kept, and locked
    expect(pixel(picture, 0.82, 0.5)[1]).toBeGreaterThan(pixel(picture, 0.82, 0.5)[0]);
    expect(pixel(picture, 0.82, 0.5)[1]).toBeGreaterThan(pixel(picture, 0.82, 0.5)[2]);
    // The preview shows the picture as it will be: the shield is back, the background is not
    brushWindow().querySelector<HTMLInputElement>('.setting-item[data-name="Preview"] input')!.click();
    expect(pixel(picture, 0.82, 0.5)).toEqual([250, 250, 250, 255]);
    expect(pixel(picture, 0.82, 0.3)[3]).toBe(0);

    // A dab of remove takes a piece of the figure, and Undo gives it back
    // The brush shows as a circle of its own size where the pointer is, and both follow the zoom
    const ring = brushWindow().querySelector<HTMLElement>('.atm-mask__ring')!;
    const shownAt = picture.getBoundingClientRect().width;
    expect(ring.classList.contains('atm-hidden')).toBe(false);
    expect(parseFloat(ring.style.width)).toBeCloseTo(0.14 * shownAt, 0);
    brushWindow().querySelector<HTMLElement>('button[aria-label="Zoom in"]')!.click();
    // The test's page has no styles, so the zoomed picture may be held to the window's width
    const zoomedAt = picture.getBoundingClientRect().width;
    expect(zoomedAt).toBeGreaterThan(shownAt * 1.2);
    expect(parseFloat(ring.style.width)).toBeCloseTo(0.14 * zoomedAt, 0);
    expect(brushWindow().querySelector('.atm-mask__zoomed')!.textContent).toBe('150%');
    brushWindow().querySelector<HTMLElement>('button[aria-label="Show the whole picture"]')!.click();
    expect(picture.getBoundingClientRect().width).toBeLessThan(zoomedAt);
    expect(brushWindow().querySelector('.atm-mask__zoomed')!.textContent).toBe('100%');

    brushWindow().querySelector<HTMLElement>('[data-mode="remove"]')!.click();
    paint([0.5, 0.5], [0.5, 0.5]);
    expect(pixel(picture, 0.5, 0.5)[3]).toBe(0);
    byText(brushWindow(), 'button', 'Undo').click();
    expect(pixel(picture, 0.5, 0.5)[3]).toBe(255);
    // The removal's strength is set here too, and goes back to the studio with the strokes
    type(brushWindow().querySelector<HTMLInputElement>('.setting-item[data-name="How much to take"] input')!, '30');
    byText(brushWindow(), 'button', 'Apply').click();

    expect(brushWindow()).toBeNull();
    expect(brushRow().textContent).toContain('with 1 brush stroke');
    const shown = await shownToken();
    expect(pixel(shown, 0.82, 0.5)[3]).toBe(255);
    expect(pixel(shown, 0.03, 0.03)[3]).toBe(0);

    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    const made = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(made.removeBackground!.strokes).toHaveLength(1);
    expect(made.removeBackground!.tolerance).toBe(30);
    expect(made.removeBackground!.fill).toBe(true);
    expect(made.removeBackground!.strokes[0]).toMatchObject({ mode: 'keep', size: 0.14 });

    await plugin.openStudio({ recipe: made });
    goTo('Background');
    expect(brushRow().textContent).toContain('with 1 brush stroke');
    expect(pixel(await shownToken(), 0.82, 0.5)[3]).toBe(255);
    // Opened again, it has its strokes; without them the shield goes again
    byText(brushRow(), 'button', 'Adjust').click();
    await vi.waitFor(() => expect(brushWindow()).not.toBeNull());
    expect(brushWindow().querySelector('.atm-mask__state')!.textContent).toBe('1 stroke.');
    byText(brushWindow(), 'button', 'Clear all').click();
    byText(brushWindow(), 'button', 'Apply').click();
    expect(pixel(await shownToken(), 0.82, 0.5)[3]).toBe(0);
  });
});

describe('the brush in the cutout window', () => {
  const cutoutWindow = (): HTMLElement => document.querySelector<HTMLElement>('.atm-cutout-modal')!;
  const way = (name: string): HTMLElement => cutoutWindow().querySelector<HTMLElement>(`[data-way="${name}"]`)!;
  const state = (): string => cutoutWindow().querySelector('.atm-cutout__state')!.textContent!;
  const save = (): HTMLButtonElement => byText(cutoutWindow(), 'button', 'Save cutout') as HTMLButtonElement;
  function paint(from: [number, number], to: [number, number]): void {
    const well = cutoutWindow().querySelector<HTMLElement>('.atm-cutout__well')!;
    const box = well.getBoundingClientRect();
    const event = (name: string, [x, y]: [number, number]): PointerEvent => new PointerEvent(name, { clientX: box.left + x * box.width, clientY: box.top + y * box.height, button: 0, pointerId: 1, bubbles: true });
    well.dispatchEvent(event('pointerdown', from));
    for (let step = 1; step <= 8; step++) well.dispatchEvent(event('pointermove', [from[0] + (to[0] - from[0]) * step / 8, from[1] + (to[1] - from[1]) * step / 8]));
    well.dispatchEvent(event('pointerup', to));
  }

  it('paints the area that shows over the frame, beside plot lines, and is there again when the cutout is changed', async () => {
    const { plugin, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'harpy.png') });
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    goTo('Picture');
    type(control<HTMLInputElement>('Zoom', 'input'), '2');
    goTo('Cutout');
    byText(studio(), '.setting-item button', 'Draw a cutout').click();
    await vi.waitFor(() => expect(cutoutWindow()).not.toBeNull());

    // Plot lines is the way a cutout starts with: its corners show, the brush's tools do not
    expect(way('lines').getAttribute('aria-pressed')).toBe('true');
    expect(way('brush').getAttribute('aria-pressed')).toBe('false');
    expect(cutoutWindow().querySelector('.atm-cutout__tools')!.classList.contains('atm-hidden')).toBe(true);
    expect(cutoutWindow().querySelectorAll('.atm-cutout__handle')).toHaveLength(8);

    way('brush').click();
    expect(way('brush').getAttribute('aria-pressed')).toBe('true');
    expect(cutoutWindow().querySelector('.atm-cutout__well')!.classList.contains('is-brush')).toBe(true);
    expect(cutoutWindow().querySelector('.atm-cutout__tools')!.classList.contains('atm-hidden')).toBe(false);
    expect(state()).toBe('Nothing painted yet.');
    expect(save().disabled).toBe(true);
    // Erasing has nothing to take yet
    cutoutWindow().querySelector<HTMLElement>('[data-mode="remove"]')!.click();
    paint([0.3, 0.2], [0.7, 0.2]);
    expect(state()).toBe('Nothing painted yet.');

    cutoutWindow().querySelector<HTMLElement>('[data-mode="keep"]')!.click();
    type(cutoutWindow().querySelector<HTMLInputElement>('.atm-cutout__size input')!, '0.2');
    paint([0.5, 0.06], [0.5, 0.45]);
    expect(state()).toBe('1 stroke.');
    expect(save().disabled).toBe(false);
    const sheet = cutoutWindow().querySelector<HTMLCanvasElement>('.atm-cutout__paint')!;
    expect(pixel(sheet, 0.5, 0.2)[3]).toBe(255);
    expect(pixel(sheet, 0.1, 0.2)[3]).toBe(0);
    cutoutWindow().querySelector<HTMLElement>('[data-mode="remove"]')!.click();
    paint([0.3, 0.2], [0.7, 0.2]);
    expect(state()).toBe('2 strokes.');
    expect(pixel(sheet, 0.5, 0.2)[3]).toBe(0);
    byText(cutoutWindow(), 'button', 'Undo').click();
    expect(state()).toBe('1 stroke.');
    expect(pixel(sheet, 0.5, 0.2)[3]).toBe(255);

    // A turn to plot lines and back loses nothing of what was painted
    way('lines').click();
    expect(save().disabled).toBe(false);
    way('brush').click();
    expect(state()).toBe('1 stroke.');
    save().click();
    await vi.waitFor(() => expect(byText(studio(), '.atm-studio__step', 'Cutout').textContent).toContain('Painted'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__note')!.textContent).toMatch(/frame is drawn at \d\d%/));
    expect(pixel(await shownToken(), 0.5, 0.06)[0]).toBeGreaterThan(150);

    byText(studio(), '.setting-item button', 'Change the cutout').click();
    await vi.waitFor(() => expect(cutoutWindow()).not.toBeNull());
    expect(way('brush').getAttribute('aria-pressed')).toBe('true');
    expect(state()).toBe('1 stroke.');
    byText(cutoutWindow(), 'button', 'Cancel').click();

    goTo('Finish');
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "harpy" is in the collection "Default".'));
    const recipe = Object.values((await plugin.loadData()).recipes)[0]!;
    expect(recipe.cutout).toMatchObject({ kind: 'brush', strokes: [{ mode: 'keep' }] });
  });
});

describe('token templates', () => {
  const templateWindow = (): HTMLElement => document.querySelector<HTMLElement>('.atm-template-modal')!;
  const button = (text: string): HTMLButtonElement => byText(studio(), '.setting-item button', text) as HTMLButtonElement;
  const templates = async (plugin: Plugin): Promise<Template[]> => ((await plugin.loadData()) as unknown as { templates: Template[] }).templates;
  function name(as: string, action: string): void {
    type(templateWindow().querySelector<HTMLInputElement>('input')!, as);
    byText(templateWindow(), 'button', action).click();
  }

  it('keep a token\'s frame, frame color and backdrop under a name, and give them to the next token from the picture step', async () => {
    const { plugin, notices } = await setUp();
    await plugin.openStudio({ file: await fileOf(figure(), 'wolf.png') });
    // Without a template there is none to use
    expect(control<HTMLInputElement>('Use template', 'input').disabled).toBe(true);
    goTo('Finish');
    expect(button('Save as New Template').disabled).toBe(true);
    expect(button('Update Template').disabled).toBe(true);
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    control<HTMLInputElement>('Frame color', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Frame color', 'input[type=color]'), '#ff0000');
    goTo('Background');
    control<HTMLInputElement>('Color backdrop', 'input[type=checkbox]').click();
    type(control<HTMLInputElement>('Color backdrop', 'input[type=color]'), '#001080');
    goTo('Finish');
    expect(studio().textContent).toContain('Template options');
    button('Save as New Template').click();
    name('  ', 'Save template');
    expect(notices).toContain('ATM: give the template a name.');
    name('Moon Tribe', 'Save template');
    await vi.waitFor(() => expect(notices).toContain('ATM: the template "Moon Tribe" is saved.'));
    expect(templateWindow()).toBeNull();
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__template')!.textContent).toBe('This token uses "Moon Tribe".'));
    expect(button('Update Template').disabled).toBe(true);
    expect(await templates(plugin)).toMatchObject([{ name: 'Moon Tribe', frame: { id: 'builtin:band', color: '#ff0000' }, backdrop: { kind: 'color', color: '#001080' } }]);
    byText(studio(), '.atm-studio__foot button', 'Create token').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "wolf" is in the collection "Default".'));

    // The next token starts with the template the last one used, before it has a picture and after
    await plugin.openStudio();
    expect(control<HTMLInputElement>('Use template', 'input').checked).toBe(true);
    const [moon] = await templates(plugin);
    expect(control<HTMLSelectElement>('Template', 'select').value).toBe(moon!.id);
    byText(studio(), '.atm-studio__foot button', 'Cancel').click();
    await plugin.openStudio({ file: await fileOf(figure(), 'bear.png') });
    expect(control<HTMLInputElement>('Use template', 'input').checked).toBe(true);
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('Band');
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('Backdrop');
    const token = await shownToken();
    const [r, g, b] = pixel(token, 0.5, 0.04);
    expect(r).toBeGreaterThan(g! + 60);
    expect(b).toBeLessThan(60);

    // Its choices can still be changed, and the change written back into the template
    goTo('Frame');
    type(control<HTMLInputElement>('Frame color', 'input[type=color]'), '#00ff00');
    goTo('Finish');
    expect(studio().querySelector('.atm-studio__template')!.textContent).toContain('differ from it now');
    button('Update Template').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: "Moon Tribe" is updated.'));
    expect((await templates(plugin))[0]!.frame).toEqual({ id: 'builtin:band', color: '#00ff00' });
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__template')!.textContent).toBe('This token uses "Moon Tribe".'));

    // Another name for it, and no second template of a name that is taken
    button('Rename').click();
    name('Sun Tribe', 'Rename');
    await vi.waitFor(async () => expect((await templates(plugin))[0]!.name).toBe('Sun Tribe'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__template')!.textContent).toBe('This token uses "Sun Tribe".'));
    button('Save as New Template').click();
    name('sun tribe', 'Save template');
    expect(notices).toContain('ATM: there is a template "sun tribe" already.');
    byText(templateWindow(), 'button', 'Cancel').click();

    // Switched off on the picture step, the template lets go and the look stays
    goTo('Picture');
    control<HTMLInputElement>('Use template', 'input').click();
    expect(studio().querySelector('.setting-item[data-name="Template"]')).toBeNull();
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('Band');
    control<HTMLInputElement>('Use template', 'input').click();
    expect(control<HTMLSelectElement>('Template', 'select').value).toBe(moon!.id);

    goTo('Finish');
    button('Delete').click();
    await vi.waitFor(() => expect(notices).toContain('ATM: the template "Sun Tribe" is deleted.'));
    expect(await templates(plugin)).toEqual([]);
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('Band');
    goTo('Picture');
    expect(control<HTMLInputElement>('Use template', 'input').disabled).toBe(true);
  });

  it('say when a template\'s frame has left the library, and draw the token without it', async () => {
    const { plugin, notices } = await setUp();
    await plugin.store.addTemplate('Ghost', { frame: { id: 'frame-gone' }, backdrop: { kind: 'color', color: '#203040' } });
    await plugin.store.addTemplate('Plain Band', { frame: { id: 'builtin:band' }, backdrop: null });
    await plugin.openStudio({ file: await fileOf(figure(), 'shade.png') });
    expect(control<HTMLInputElement>('Use template', 'input').checked).toBe(false);
    control<HTMLInputElement>('Use template', 'input').click();
    // The first by name is offered
    expect(control<HTMLSelectElement>('Template', 'select').selectedOptions[0]!.textContent).toBe('Ghost');
    expect(notices.some((text) => text.includes('"Ghost" names a frame that is no longer in the library'))).toBe(true);
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('None');
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('Backdrop');
    const other = plugin.store.templates.find((template) => template.name === 'Plain Band')!;
    type(control<HTMLSelectElement>('Template', 'select'), other.id, 'change');
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('Band');
    expect(byText(studio(), '.atm-studio__step', 'Background').textContent).toContain('None');
    // Another picture keeps the template
    const input = studio().querySelector<HTMLInputElement>('input[type=file]')!;
    const files = new DataTransfer();
    files.items.add(await fileOf(figure(), 'wraith.png'));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__drop')!.textContent).toContain('wraith.png'));
    expect(control<HTMLSelectElement>('Template', 'select').value).toBe(other.id);
    expect(byText(studio(), '.atm-studio__step', 'Frame').textContent).toContain('Band');
  });
});
