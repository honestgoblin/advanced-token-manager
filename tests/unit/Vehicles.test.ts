import { describe, expect, it } from 'vitest';
import recipes from '../../src/recipe.js';
import vehicles from '../../src/vehicleModel.js';

// Vehicles: a ship or a cart that lies under the tokens and takes along those that stand on it.

const CELL = 70;
/** A galleon 30 squares long and 10 wide, its bow to the east, and a rowing boat 3 squares long. */
const shapes = new Map([['galleon', { aspect: 3 }], ['boat', { aspect: 2 }]]);

interface Piece { id: string; x: number; y: number; rotation: number; size: number; assetId?: string }

const piece = (id: string, x: number, y: number, more: Partial<Piece> = {}): Piece => ({ id, x, y, rotation: 0, size: 1, ...more });
const ship = (x: number, y: number, rotation = 0): Piece => piece('ship', x, y, { rotation, size: vehicles.sizeOf(30), assetId: 'galleon' });
const boat = (x: number, y: number, rotation = 0): Piece => piece('boat', x, y, { rotation, size: vehicles.sizeOf(3), assetId: 'boat' });
const sorted = (moves: { id: string }[]): { id: string }[] => [...moves].sort((a, b) => a.id.localeCompare(b.id));

describe('a vehicle\'s size', () => {
  it('is Atlas\' multiplier for a whole number of squares, held to what a map can take', () => {
    expect(vehicles.sizeOf(1)).toBe(1);
    expect(vehicles.sizeOf(30)).toBe(15.5);
    expect(vehicles.squaresOf(15.5)).toBe(30);
    expect(vehicles.sizeOf(500)).toBe(50);
    expect(vehicles.sizeOf('no number')).toBe(1);
  });

  it('is suggested from the picture: its longer side at so many pixels a square', () => {
    expect(vehicles.squaresIn(2142, 644, 70)).toBe(31);
    expect(vehicles.squaresIn(200, 420, 140)).toBe(3);
    expect(vehicles.squaresIn(10, 10, 70)).toBe(1);
  });
});

describe('a vehicle\'s deck', () => {
  it('is its picture on the map: the longer side spans the token, the other keeps the picture\'s shape', () => {
    expect(vehicles.deckOf(ship(1000, 500), { aspect: 3 }, CELL)).toMatchObject({ width: 2100, height: 700 });
    expect(vehicles.deckOf(ship(1000, 500), { aspect: 0.5 }, CELL)).toMatchObject({ width: 1050, height: 2100 });
  });

  it('holds a token amidships and at the bow, and not one in the water beside the hull', () => {
    const deck = vehicles.deckOf(ship(1000, 500), { aspect: 3 }, CELL);
    expect(vehicles.onDeck(deck, { x: 1000, y: 500 })).toBe(true);
    expect(vehicles.onDeck(deck, { x: 2040, y: 500 })).toBe(true);
    expect(vehicles.onDeck(deck, { x: 1000, y: 900 })).toBe(false);
  });

  it('turns with the vehicle: after a quarter turn the hull runs down the map', () => {
    const deck = vehicles.deckOf(ship(1000, 500, 90), { aspect: 3 }, CELL);
    expect(vehicles.onDeck(deck, { x: 1000, y: 1500 })).toBe(true);
    expect(vehicles.onDeck(deck, { x: 2000, y: 500 })).toBe(false);
  });
});

describe('carrying', () => {
  it('takes the tokens on deck along by the ship\'s step, and leaves the swimmer where it is', () => {
    const before = [ship(1000, 500), piece('mate', 1400, 450), piece('swimmer', 1000, 1200)];
    const after = [ship(1140, 570), piece('mate', 1400, 450), piece('swimmer', 1000, 1200)];
    expect(vehicles.carry(before, after, shapes, CELL)).toEqual([{ id: 'mate', x: 1540, y: 520 }]);
  });

  it('moves nobody when no vehicle moved, and nobody on a map without a grid', () => {
    const before = [ship(1000, 500), piece('mate', 1400, 450)];
    expect(vehicles.carry(before, [ship(1000, 500), piece('mate', 1470, 450)], shapes, CELL)).toEqual([]);
    expect(vehicles.carry(before, [ship(1140, 500), piece('mate', 1400, 450)], shapes, 0)).toEqual([]);
  });

  it('swings the crew round the ship\'s middle on a quarter turn, and leaves each facing as it did', () => {
    const before = [ship(1000, 500), piece('lookout', 1700, 500, { rotation: 90 }), piece('cook', 1000, 640)];
    const after = [ship(1000, 500, 90), before[1]!, before[2]!];
    const [cook, lookout] = sorted(vehicles.carry(before, after, shapes, CELL)) as Piece[];
    expect(lookout!.x).toBeCloseTo(1000);
    expect(lookout!.y).toBeCloseTo(1200);
    expect(lookout).not.toHaveProperty('rotation');
    expect(cook!.x).toBeCloseTo(860);
    expect(cook!.y).toBeCloseTo(500);
    expect(cook).not.toHaveProperty('rotation');
  });

  it('turns a boat on the deck with the ship, and leaves the rower in it facing as they did', () => {
    const before = [ship(1000, 500), boat(1700, 500), piece('rower', 1700, 500, { rotation: 45 })];
    const after = [ship(1000, 500, 90), before[1]!, before[2]!];
    const [carried, rower] = sorted(vehicles.carry(before, after, shapes, CELL)) as Piece[];
    expect(carried).toMatchObject({ id: 'boat', rotation: 90 });
    expect(carried!.y).toBeCloseTo(1200);
    expect(rower!.y).toBeCloseTo(1200);
    expect(rower).not.toHaveProperty('rotation');
  });

  it('leaves a token Atlas already took along, as when ship and crew are dragged as one selection', () => {
    const before = [ship(1000, 500), piece('mate', 1400, 450), piece('cook', 900, 500)];
    const after = [ship(1070, 500), piece('mate', 1470, 450), piece('cook', 900, 500)];
    expect(vehicles.carry(before, after, shapes, CELL)).toEqual([{ id: 'cook', x: 970, y: 500 }]);
  });

  it('carries a boat that lies on the ship\'s deck, and the rower in it, once', () => {
    const before = [ship(1000, 500), boat(1100, 500), piece('rower', 1100, 500)];
    const after = [ship(1000, 570), boat(1100, 500), piece('rower', 1100, 500)];
    expect(sorted(vehicles.carry(before, after, shapes, CELL))).toEqual([{ id: 'boat', x: 1100, y: 570 }, { id: 'rower', x: 1100, y: 570 }]);
  });

  it('carries only the rower when the boat alone is moved, on the ship\'s deck or beside the ship', () => {
    const before = [ship(1000, 500), boat(1100, 500), piece('rower', 1100, 500), piece('mate', 1400, 450)];
    const after = [ship(1000, 500), boat(1100, 1500), piece('rower', 1100, 500), piece('mate', 1400, 450)];
    expect(vehicles.carry(before, after, shapes, CELL)).toEqual([{ id: 'rower', x: 1100, y: 1500 }]);
  });

  it('keeps two ships apart: each takes its own crew', () => {
    const second = piece('cutter', 1000, 2500, { size: vehicles.sizeOf(30), assetId: 'galleon' });
    const before = [ship(1000, 500), second, piece('mate', 1400, 450), piece('pirate', 1400, 2450)];
    const after = [ship(1000, 500), { ...second, x: 930 }, before[2]!, before[3]!];
    expect(vehicles.carry(before, after, shapes, CELL)).toEqual([{ id: 'pirate', x: 1330, y: 2450 }]);
  });

  it('takes a token for a vehicle only when it was placed from a library token ATM keeps a shape for', () => {
    const dragon = piece('dragon', 1000, 500, { size: 2.5, assetId: 'dragon' });
    const before = [dragon, piece('rider', 1000, 500)];
    expect(vehicles.carry(before, [{ ...dragon, x: 1070 }, before[1]!], shapes, CELL)).toEqual([]);
  });

  it('does not carry over from one map to another: a token that was not there before stays', () => {
    expect(vehicles.carry([piece('other', 0, 0)], [ship(1000, 500), piece('mate', 1400, 450)], shapes, CELL)).toEqual([]);
  });
});

describe('a stored shape', () => {
  it('is read when it states a picture\'s width over its height, and not otherwise', () => {
    expect(vehicles.readShape({ aspect: 3.3 })).toEqual({ aspect: 3.3 });
    expect(vehicles.readShape({ aspect: 0 })).toBeNull();
    expect(vehicles.readShape(true)).toBeNull();
  });
});

describe('a vehicle\'s recipe', () => {
  it('keeps its shape and a size past the largest creature\'s, which no other token may have', () => {
    const galleon = recipes.readRecipe({ name: 'Galleon', source: 'ship.png', size: 15.5, vehicle: { aspect: 3.3 } });
    expect(galleon).toMatchObject({ size: 15.5, vehicle: { aspect: 3.3 } });
    const dragon = recipes.readRecipe({ name: 'Dragon', source: 'dragon.png', size: 15.5 });
    expect(dragon!.size).toBe(8);
    expect('vehicle' in dragon!).toBe(false);
  });
});

describe('cutting a picture to what it shows', () => {
  it('finds the box of the visible pixels, and none in an empty picture', () => {
    const [width, height] = [6, 4];
    const data = new Uint8ClampedArray(width * height * 4);
    for (const [x, y] of [[2, 1], [4, 2]]) data[(y! * width + x!) * 4 + 3] = 255;
    expect(vehicles.visibleRect(data, width, height)).toEqual({ x: 2, y: 1, width: 3, height: 2 });
    expect(vehicles.visibleRect(new Uint8ClampedArray(width * height * 4), width, height)).toBeNull();
  });
});

describe('a painted deck', () => {
  // A ship three times as long as wide, 30 squares long, lying east to west at (1000, 500): its picture's box is 2100 by 700
  const hull = { mode: 'keep', size: 0.3, points: [0.2, 0.5, 0.8, 0.5] };
  const painted = vehicles.readShape({ aspect: 3, deck: [hull] })!;
  const aboard = (shape: unknown, at: Piece, rotation = 0): boolean => vehicles.crewOf(ship(1000, 500, rotation), [at], shape, CELL).has(at.id);

  it('carries who stands on what was painted, and nobody on the rest of the picture', () => {
    expect(aboard(painted, piece('mate', 1000, 500))).toBe(true);
    expect(aboard(painted, piece('mate', 1500, 540))).toBe(true);
    // Under a sail arm, inside the picture's box and off the painted hull
    expect(aboard(painted, piece('swimmer', 1000, 800))).toBe(false);
    expect(aboard(painted, piece('swimmer', 1950, 500))).toBe(false);
    expect(aboard(vehicles.readShape({ aspect: 3 }), piece('swimmer', 1000, 800))).toBe(true);
  });

  it('turns with the ship', () => {
    expect(aboard(painted, piece('mate', 1000, 1000), 90)).toBe(true);
    expect(aboard(painted, piece('swimmer', 1300, 500), 90)).toBe(false);
  });

  it('takes what an outline closes in for deck, and leaves out what was erased', () => {
    const ring = { mode: 'keep', size: 0.05, points: [0.3, 0.3, 0.7, 0.3, 0.7, 0.7, 0.3, 0.7, 0.3, 0.3] };
    const hatch = { mode: 'remove', size: 0.2, points: [0.5, 0.5, 0.5, 0.5] };
    const outlined = vehicles.readShape({ aspect: 3, deck: [ring] });
    const withHatch = vehicles.readShape({ aspect: 3, deck: [ring, hatch] });
    expect(aboard(outlined, piece('mate', 1000, 500))).toBe(true);
    expect(aboard(outlined, piece('swimmer', 300, 500))).toBe(false);
    expect(aboard(withHatch, piece('mate', 1000, 500))).toBe(false);
    expect(aboard(withHatch, piece('mate', 1300, 500))).toBe(true);
  });

  it('takes a rectangle for surface, with a later one cut out of it', () => {
    const hold = { mode: 'keep', rect: [0.1, 0.3, 0.9, 0.7] };
    const hatch = { mode: 'remove', rect: [0.45, 0.4, 0.55, 0.6] };
    const boxed = vehicles.readShape({ aspect: 3, deck: [hold] });
    expect(aboard(boxed, piece('mate', 1700, 600))).toBe(true);
    expect(aboard(boxed, piece('swimmer', 1700, 760))).toBe(false);
    expect(aboard(vehicles.readShape({ aspect: 3, deck: [hold, hatch] }), piece('mate', 1000, 500))).toBe(false);
    // Corners given in any order, and what is no rectangle left out
    expect(vehicles.readDeck([{ mode: 'keep', rect: [0.9, 0.7, 0.1, 0.3] }, { mode: 'keep', rect: [0.2, 0.2, 0.2, 0.9] }, { mode: 'keep', rect: [0, 1] }])).toEqual([hold]);
  });

  it('is no deck when nothing was painted to stand on: the whole picture carries', () => {
    expect(vehicles.readShape({ aspect: 3, deck: [] })).toEqual({ aspect: 3 });
    expect(vehicles.readShape({ aspect: 3, deck: [{ mode: 'remove', size: 0.2, points: [0.5, 0.5, 0.6, 0.5] }] })).toEqual({ aspect: 3 });
    expect(vehicles.readShape({ aspect: 3, deck: 'port' })).toEqual({ aspect: 3 });
  });
});
