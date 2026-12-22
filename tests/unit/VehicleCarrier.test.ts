import { afterEach, describe, expect, it, vi } from 'vitest';
import carrier from '../../src/vehicles.js';
import vehicles from '../../src/vehicleModel.js';

// The carrier: what ATM does with Atlas' plugin API while a map with a vehicle is open.

interface Piece { id: string; x: number; y: number; rotation: number; size: number; assetId?: string; floor: boolean }
interface Call { moves: { id: string; x: number; y: number; rotation?: number }[]; moving: boolean }

/** Atlas' token API as far as the carrier uses it, over a map held here. */
function atlas(pieces: Piece[], more: { withoutFloor?: boolean } = {}) {
  let map = pieces.map((piece) => ({ ...piece }));
  const listeners = new Set<() => void>();
  const tell = (): void => { for (const listener of [...listeners]) listener(); };
  const calls: Call[] = [];
  const floored: string[][] = [];
  const tokens: Record<string, unknown> = {
    list: () => map.map((piece) => Object.freeze({ ...piece })),
    cellSize: () => 70,
    onChange: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    place: (moves: Call['moves'], options?: { moving?: boolean }) => {
      calls.push({ moves, moving: options?.moving === true });
      map = map.map((piece) => ({ ...piece, ...moves.find((move) => move.id === piece.id) }));
      tell();
    },
    setFloor: (ids: string[], floor: boolean) => {
      floored.push(ids);
      map = map.map((piece) => (ids.includes(piece.id) ? { ...piece, floor } : piece));
      tell();
    },
  };
  if (more.withoutFloor) delete tokens.setFloor;
  return {
    api: { tokens },
    calls,
    floored,
    listening: () => listeners.size,
    at: (id: string) => map.find((piece) => piece.id === id)!,
    /** The user changes the map: a drag, a drop, an undo. */
    user: (change: (map: Piece[]) => Piece[]) => { map = change(map); tell(); },
  };
}

/** A plugin as far as the carrier uses it, with Atlas running (or not) and one galleon among ATM's tokens. */
function pluginWith(api: unknown) {
  const unload: (() => void)[] = [];
  const plugin = {
    app: {
      plugins: { plugins: api ? { 'atlas-vtt': { api } } : {} },
      workspace: { onLayoutReady: (run: () => void) => run(), on: () => ({}) },
    },
    store: { vehicleShapes: () => new Map([['galleon', { aspect: 3 }]]) },
    registerEvent: () => undefined,
    register: (run: () => void) => { unload.push(run); },
  };
  return { plugin, unload: () => unload.forEach((run) => run()) };
}

const piece = (id: string, x: number, y: number, more: Partial<Piece> = {}): Piece => ({ id, x, y, rotation: 0, size: 1, floor: false, ...more });
const ship = (x: number, y: number): Piece => piece('ship', x, y, { size: vehicles.sizeOf(30), assetId: 'galleon' });
const settled = (): Promise<void> => Promise.resolve();
const move = (id: string, to: Partial<Piece>) => (map: Piece[]): Piece[] => map.map((each) => (each.id === id ? { ...each, ...to } : each));

describe('the carrier', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('offers vehicles only where Atlas can keep a token on the floor, asked by function', () => {
    expect(carrier.startCarrying(pluginWith(atlas([]).api).plugin).ready()).toBe(true);
    const older = atlas([], { withoutFloor: true });
    expect(carrier.startCarrying(pluginWith(older.api).plugin).ready()).toBe(false);
    expect(older.listening()).toBe(0);
    expect(carrier.startCarrying(pluginWith(null).plugin).ready()).toBe(false);
  });

  it('lays a vehicle that is on the map on the floor, and no other token', () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    expect(map.floored).toEqual([['ship']]);
    expect(map.at('ship').floor).toBe(true);
    expect(map.at('mate').floor).toBe(false);
  });

  it('carries the crew as the ship is dragged, each step kept out of Atlas\' undo history', async () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450), piece('swimmer', 1000, 1300)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user(move('ship', { x: 1070 }));
    await settled();
    map.user(move('ship', { x: 1140, y: 570 }));
    await settled();
    expect(map.at('mate')).toMatchObject({ x: 1540, y: 520 });
    expect(map.at('swimmer')).toMatchObject({ x: 1000, y: 1300 });
    expect(map.calls).toHaveLength(2);
    expect(map.calls.every((call) => call.moving)).toBe(true);
  });

  it('lets a token walk off: once it stands in the water it stays behind', async () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user(move('mate', { y: 1300 }));
    await settled();
    map.user(move('ship', { x: 1700 }));
    await settled();
    expect(map.at('mate')).toMatchObject({ x: 1400, y: 1300 });
    expect(map.calls).toEqual([]);
  });

  it('leaves a swimmer in the water when the ship is dragged under them', async () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450), piece('swimmer', 1000, 1300)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    for (const y of [800, 1100, 1400, 1700]) {
      map.user(move('ship', { y }));
      await settled();
    }
    expect(map.at('swimmer')).toMatchObject({ x: 1000, y: 1300 });
    expect(map.at('mate')).toMatchObject({ x: 1400, y: 1650 });
  });

  it('takes aboard who stands on the deck once the ship has come to rest', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const map = atlas([ship(1000, 500), piece('swimmer', 1000, 1300)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user(move('ship', { y: 1200 }));
    await settled();
    clock.mockReturnValue(5_000);
    map.user(move('ship', { y: 1270 }));
    await settled();
    expect(map.at('swimmer')).toMatchObject({ x: 1000, y: 1370 });
  });

  it('leaves the swimmer the ship stopped under where they are when that move is undone', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450), piece('swimmer', 1000, 1300)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    for (const y of [800, 1200]) {
      map.user(move('ship', { y }));
      await settled();
    }
    clock.mockReturnValue(5_000);
    map.user(move('ship', { y: 500 }));
    await settled();
    expect(map.at('swimmer')).toMatchObject({ x: 1000, y: 1300 });
    expect(map.at('mate')).toMatchObject({ x: 1400, y: 450 });
    clock.mockReturnValue(9_000);
    map.user(move('ship', { y: 1200 }));
    await settled();
    expect(map.at('swimmer')).toMatchObject({ x: 1000, y: 1300 });
    expect(map.at('mate')).toMatchObject({ x: 1400, y: 1150 });
  });

  it('lets a token walk off straight after the ship has moved', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user(move('ship', { x: 1070 }));
    await settled();
    map.user(move('mate', { y: 1300 }));
    await settled();
    map.user(move('ship', { x: 1140 }));
    await settled();
    expect(map.at('mate')).toMatchObject({ x: 1470, y: 1300 });
  });

  it('lays a vehicle on the floor when it is placed, and leaves it when the user undoes that', async () => {
    const map = atlas([piece('mate', 1400, 450)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user((pieces) => [...pieces, ship(1000, 500)]);
    await settled();
    expect(map.at('ship').floor).toBe(true);
    map.user(move('ship', { floor: false }));
    await settled();
    expect(map.at('ship').floor).toBe(false);
    expect(map.floored).toHaveLength(1);
  });

  it('moves nothing when an undo puts ship and crew back together', async () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450)]);
    carrier.startCarrying(pluginWith(map.api).plugin);
    map.user(move('ship', { x: 1070 }));
    await settled();
    const calls = map.calls.length;
    map.user((pieces) => move('mate', { x: 1400 })(move('ship', { x: 1000 })(pieces)));
    await settled();
    expect(map.at('mate').x).toBe(1400);
    expect(map.calls).toHaveLength(calls);
  });

  it('does nothing while XTM features are off, and starts and stops with the setting', () => {
    const map = atlas([ship(1000, 500), piece('mate', 1400, 450)]);
    let on = false;
    const started = carrier.startCarrying(pluginWith(map.api).plugin, () => on);
    expect(started.ready()).toBe(false);
    expect(map.listening()).toBe(0);
    expect(map.floored).toEqual([]);
    on = true;
    started.attach();
    expect(started.ready()).toBe(true);
    expect(map.floored).toEqual([['ship']]);
    on = false;
    started.attach();
    expect(map.listening()).toBe(0);
    expect(started.ready()).toBe(false);
  });

  it('names the functions it asks Atlas for, for ATM\'s settings', () => {
    expect(carrier.FEATURE.needs).toContain('tokens.setFloor');
    expect(carrier.canCarry(atlas([]).api)).toBe(true);
    expect(carrier.canCarry(atlas([], { withoutFloor: true }).api)).toBe(false);
  });

  it('stops listening to Atlas when ATM is switched off', () => {
    const map = atlas([ship(1000, 500)]);
    const { plugin, unload } = pluginWith(map.api);
    carrier.startCarrying(plugin);
    expect(map.listening()).toBe(1);
    unload();
    expect(map.listening()).toBe(0);
  });
});
