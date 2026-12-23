import { describe, expect, it } from 'vitest';
import { loadAtm, standInObsidian } from './standIn';

// The vehicle window (experimental), used as a GM uses it: the picture is shown under a grid of its
// squares, the surface riders can use is highlighted over it with a brush or with rectangles, and
// "Make vehicle" keeps that surface with the token.

interface Stroke { mode: string; size?: number; points?: number[]; rect?: number[] }
interface Recipe { name: string; size: number; source: string; collection: string; tokenId?: string; tags?: string[]; vehicle?: { aspect: number; deck?: Stroke[] } }
type Vehicles = (obsidian: unknown) => { MakeVehicle: new (app: unknown, store: unknown, start?: { path?: string; recipe?: Recipe }) => { open: () => Promise<void> } };
interface Model {
  crewOf: (vehicle: object, tokens: object[], shape: unknown, cell: number) => Set<string>;
  sizeOf: (squares: number) => number;
}

/** A sailboat seen from above: a hull along the middle, and a yard that reaches far past it on both sides. */
async function sailboat(): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 500, height: 300 });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#8a5a2b';
  context.beginPath();
  context.ellipse(250, 150, 250, 55, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#e8e2d0';
  context.fillRect(230, 0, 40, 300);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
  return blob.arrayBuffer();
}

/** A GM at the vehicle window, with a store that keeps what it is handed. */
async function gm(start: { recipe?: Recipe } = {}) {
  const { obsidian, open, notices } = standInObsidian();
  const { MakeVehicle } = loadAtm<Vehicles>('vehicles.js')(obsidian);
  const picture = await sailboat();
  const saved: Recipe[] = [];
  const sources: string[] = [];
  const store = {
    lastCollection: 'Harbor',
    collections: async () => ['Harbor'],
    bytes: async () => picture,
    keepSource: async (name: string) => { sources.push(name); return `sources/${name}.png`; },
    saveToken: async (recipe: Recipe) => { saved.push(recipe); return recipe; },
  };
  await new MakeVehicle({}, store, start.recipe ? { recipe: start.recipe } : { path: 'art/sailboat.png' }).open();
  const window = () => open()[0]!.contentEl;
  const canvas = () => window().querySelector('canvas')!;
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  const click = async (label: string) => {
    const button = [...window().querySelectorAll('button')].find((each) => each.textContent === label);
    if (!button) throw new Error(`No button "${label}"`);
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  /** Drags the brush over the picture, through places given as shares of its width and height. */
  const paint = async (...places: Array<[number, number]>) => {
    const box = canvas().getBoundingClientRect();
    const at = ([x, y]: [number, number]) => ({ clientX: box.left + x * box.width, clientY: box.top + y * box.height, pointerId: 1, button: 0, bubbles: true });
    canvas().dispatchEvent(new PointerEvent('pointerdown', at(places[0]!)));
    for (const place of places.slice(1)) canvas().dispatchEvent(new PointerEvent('pointermove', at(place)));
    canvas().dispatchEvent(new PointerEvent('pointerup', at(places[places.length - 1]!)));
    await frame();
  };
  /** The color the window shows at a place of the picture. */
  const shown = ([x, y]: [number, number]) => {
    const view = canvas();
    return [...view.getContext('2d')!.getImageData(Math.floor(x * (view.width - 1)), Math.floor(y * (view.height - 1)), 1, 1).data];
  };
  const note = () => window().querySelector('[data-name="Highlight surface riders can use"] .setting-item-description')!.textContent!;
  return { window, canvas, click, paint, shown, note, saved, sources, notices };
}

const model = loadAtm<Model>('vehicleModel.js');
/** Who of the tokens stands on the vehicle a recipe describes, lying at the map's origin at 70 pixels a square. */
const aboard = (recipe: Recipe, x: number, y: number): boolean => model.crewOf({ id: 'boat', x: 0, y: 0, rotation: 0, size: recipe.size }, [{ id: 'who', x, y, rotation: 0, size: 1 }], recipe.vehicle, 70).has('who');

describe('the vehicle window', () => {
  it('shows the picture before it asks for the length, and carries by the whole picture while nothing is painted', async () => {
    const user = await gm();
    expect(user.canvas().width).toBeGreaterThan(300);
    expect(user.canvas().width / user.canvas().height).toBeCloseTo(500 / 300, 1);
    // The hull's wood in the middle of the picture
    expect(user.shown([0.25, 0.5])[0]).toBeGreaterThan(100);
    const rows = [...user.window().querySelectorAll('.setting-item')].map((row) => (row as HTMLElement).dataset.name);
    expect(user.window().querySelector('canvas')!.compareDocumentPosition(user.window().querySelector('[data-name="Length in squares"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows).toContain('Highlight surface riders can use');
    expect(user.note()).toContain('Nothing is highlighted');
    await user.click('Make vehicle');
    expect(user.saved[0]!.vehicle).toEqual({ aspect: 500 / 300 });
    // Under the yard, far from the hull: aboard, as before there was a brush
    expect(aboard(user.saved[0]!, 0, 130)).toBe(true);
  });

  it('paints the deck along the hull: the yard over the water carries nobody', async () => {
    const user = await gm();
    await user.paint([0.1, 0.5], [0.5, 0.5], [0.9, 0.5]);
    expect(user.note()).toContain('highlighted green');
    const [red, green] = user.shown([0.3, 0.5]);
    expect(green).toBeGreaterThan(red!);
    await user.click('Make vehicle');
    const recipe = user.saved[0]!;
    expect(recipe.vehicle!.deck).toHaveLength(1);
    expect(recipe.vehicle!.deck![0]!.mode).toBe('keep');
    expect(aboard(recipe, 0, 0)).toBe(true);
    expect(aboard(recipe, 150, 10)).toBe(true);
    expect(aboard(recipe, 0, 130)).toBe(false);
    expect(aboard(recipe, 0, -130)).toBe(false);
  });

  it('erases a part, takes a stroke back, and clears the deck', async () => {
    const user = await gm();
    await user.paint([0.1, 0.5], [0.9, 0.5]);
    await user.click('Erase');
    await user.paint([0.5, 0.5], [0.5, 0.5]);
    const [red, green] = user.shown([0.5, 0.5]);
    // The mast's pale canvas again, with no green over it
    expect(Math.abs(red! - green!)).toBeLessThan(20);
    await user.click('Undo');
    expect(user.shown([0.5, 0.5])[1]).toBeGreaterThan(user.shown([0.5, 0.5])[0]!);
    await user.click('Clear');
    expect(user.note()).toContain('Nothing is highlighted');
    await user.click('Make vehicle');
    expect(user.saved[0]!.vehicle).toEqual({ aspect: 500 / 300 });
  });

  it('fills a rectangle dragged over the hull, with the cross for a pointer, and erases with one too', async () => {
    const user = await gm();
    await user.click('Rectangle fill');
    expect(user.canvas().classList.contains('is-rectangle')).toBe(true);
    expect(user.window().querySelector('.atm-vehicle__width')!.classList.contains('is-off')).toBe(true);
    await user.paint([0.05, 0.35], [0.5, 0.5], [0.95, 0.65]);
    expect(user.shown([0.3, 0.5])[1]).toBeGreaterThan(user.shown([0.3, 0.5])[0]!);
    // The mast's foot, back out of the surface
    await user.click('Erase');
    await user.paint([0.45, 0.4], [0.55, 0.6]);
    await user.click('Erase');
    await user.click('Make vehicle');
    const recipe = user.saved[0]!;
    expect(recipe.vehicle!.deck).toEqual([{ mode: 'keep', rect: [0.05, 0.35, 0.95, 0.65] }, { mode: 'remove', rect: [0.45, 0.4, 0.55, 0.6] }]);
    expect(aboard(recipe, 150, 10)).toBe(true);
    expect(aboard(recipe, 0, 0)).toBe(false);
    expect(aboard(recipe, 0, 130)).toBe(false);
  });

  it('switches between the two tools, and keeps what each made', async () => {
    const user = await gm();
    await user.click('Rectangle fill');
    await user.paint([0.1, 0.4], [0.4, 0.6]);
    await user.click('Paint with brush');
    expect(user.canvas().classList.contains('is-rectangle')).toBe(false);
    await user.paint([0.5, 0.5], [0.9, 0.5]);
    await user.click('Make vehicle');
    const deck = user.saved[0]!.vehicle!.deck!;
    expect(deck).toHaveLength(2);
    expect(deck[0]!.rect).toEqual([0.1, 0.4, 0.4, 0.6]);
    expect(deck[1]!.points).toBeDefined();
  });

  it('sets the slider between the smallest and the largest circle the brush paints on this picture', async () => {
    const user = await gm();
    const dots = [...user.window().querySelectorAll<HTMLElement>('.atm-vehicle__dot')];
    const slider = user.window().querySelector<HTMLInputElement>('.atm-vehicle__width input[type="range"]')!;
    const across = Math.min(user.canvas().width, user.canvas().height);
    expect(dots).toHaveLength(2);
    expect(dots[0]!.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slider.compareDocumentPosition(dots[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(parseInt(dots[0]!.style.width, 10)).toBe(Math.round(Number(slider.min) * across));
    // The largest is held to what the row can take
    expect(parseInt(dots[1]!.style.width, 10)).toBe(Math.min(44, Math.round(Number(slider.max) * across)));
    expect(user.window().querySelector('.atm-vehicle__brush-icon')).not.toBeNull();
  });

  it('shows the brush as a ring as wide as its stroke, in place of a pointer', async () => {
    const user = await gm();
    const view = user.canvas();
    const box = view.getBoundingClientRect();
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    view.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + box.width * 0.25, clientY: box.top + box.height * 0.5, bubbles: true }));
    await frame();
    // The window's brush is 0.2 of the shorter side wide: the ring lies a tenth of it from the pointer
    const radius = 0.1 * view.height;
    const at = (dx: number) => [...view.getContext('2d')!.getImageData(Math.round(0.25 * (view.width - 1) + dx), Math.round(0.5 * (view.height - 1)), 1, 1).data];
    expect(Math.min(...at(radius).slice(0, 3))).toBeGreaterThan(140);
    expect(Math.min(...at(0).slice(0, 3))).toBeLessThan(100);
    view.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await frame();
    expect(Math.min(...at(radius).slice(0, 3))).toBeLessThan(100);
  });

  it('opens a vehicle made before with its deck, and saves it as the token it was', async () => {
    const deck = [{ mode: 'keep', size: 0.2, points: [0.1, 0.5, 0.9, 0.5] }];
    const user = await gm({ recipe: { name: 'Skiff', size: model.sizeOf(7), source: 'sources/skiff.png', collection: 'Harbor', tokenId: 'token-skiff', tags: ['boats'], vehicle: { aspect: 500 / 300, deck } } });
    expect((user.window().querySelector('[data-name="Length in squares"] input') as HTMLInputElement).value).toBe('7');
    expect((user.window().querySelector('[data-name="Name"] input') as HTMLInputElement).value).toBe('Skiff');
    expect(user.shown([0.3, 0.5])[1]).toBeGreaterThan(user.shown([0.3, 0.5])[0]!);
    await user.click('Save vehicle');
    const recipe = user.saved[0]!;
    expect(recipe).toMatchObject({ name: 'Skiff', tokenId: 'token-skiff', source: 'sources/skiff.png', tags: ['boats'], size: model.sizeOf(7) });
    expect(recipe.vehicle!.deck).toEqual(deck);
    expect(user.sources).toEqual([]);
  });
});
