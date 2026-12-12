import { describe, expect, it } from 'vitest';

import { installElementHelpers, loadAtm } from './standIn';

// Advanced Token Manager's studio draws a token into one picture on a canvas.

// The studio makes its canvases in Obsidian's `activeDocument`
installElementHelpers();

interface Composed { canvas: HTMLCanvasElement; frameShare: number; side: number }
interface Compose {
  composeToken: (parts: { art: HTMLCanvasElement; placement: { zoom: number; x: number; y: number }; backdrop: { color: string } | null; frame: { picture: HTMLCanvasElement; opening: number; color?: string } | null; shape: number[][] | { kind: string; strokes: Array<{ mode: string; size: number; points: number[] }> } | null; maxSide?: number }) => Composed;
}
const compose = loadAtm<Compose>('compose.js');
const recipes = loadAtm<{ frameWidth: (opening: number) => number; STAGE: number }>('recipe.js');

const ART = 400;
const OPENING = 0.8;

function canvasOf(side: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  draw(canvas.getContext('2d')!);
  return canvas;
}

/** Art that is blue in its top half and red below, with a see-through square in its very middle. */
const art = canvasOf(ART, (c) => {
  c.fillStyle = '#0000ff';
  c.fillRect(0, 0, ART, ART / 2);
  c.fillStyle = '#ff0000';
  c.fillRect(0, ART / 2, ART, ART / 2);
  c.clearRect(ART / 2 - 10, ART / 2 - 10, 20, 20);
});

/** A white ring whose see-through middle is `OPENING` of its width. */
const frame = canvasOf(500, (c) => {
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(250, 250, 250, 0, Math.PI * 2);
  c.arc(250, 250, 250 * OPENING, 0, Math.PI * 2, true);
  c.fill();
});

/** The colour at a place given in discs from the picture's middle. */
function at(made: Composed, x: number, y: number): number[] {
  const perDisc = made.canvas.width / made.side;
  const pixel = made.canvas.getContext('2d')!.getImageData(Math.round(made.canvas.width / 2 + x * perDisc), Math.round(made.canvas.height / 2 + y * perDisc), 1, 1).data;
  return [...pixel];
}

const placement = { zoom: 2, x: 0, y: 0 };
const frameRadius = recipes.frameWidth(OPENING) / 2;
const onFrame = (0.5 + frameRadius) / 2;

describe('a studio token drawn into one picture', () => {
  it('shows the art in the disc, the frame in its colour around it, and nothing outside the frame', () => {
    const made = compose.composeToken({ art, placement, backdrop: null, frame: { picture: frame, opening: OPENING, color: '#ff8000' }, shape: null });
    expect(made.frameShare).toBe(1);
    expect(made.canvas.width).toBe(made.canvas.height);
    expect(at(made, 0, -0.3)).toEqual([0, 0, 255, 255]);
    expect(at(made, 0, 0.3)).toEqual([255, 0, 0, 255]);
    expect(at(made, 0, -onFrame)).toEqual([255, 128, 0, 255]);
    expect(at(made, frameRadius * 0.95, frameRadius * 0.95)[3]).toBe(0);
  });

  it('puts the backdrop behind see-through art, inside the disc only', () => {
    const made = compose.composeToken({ art, placement, backdrop: { color: '#00ff00' }, frame: { picture: frame, opening: OPENING }, shape: null });
    expect(at(made, 0, 0)).toEqual([0, 255, 0, 255]);
    expect(at(made, 0, -onFrame)).toEqual([255, 255, 255, 255]);
  });

  it('lets the art inside a cutout show over the frame, and grows the picture to hold what reaches past it', () => {
    const shape = [[0.3, 0], [0.7, 0], [0.7, 0.5], [0.3, 0.5]];
    const made = compose.composeToken({ art, placement, backdrop: null, frame: { picture: frame, opening: OPENING }, shape });
    expect(made.side).toBeCloseTo(recipes.STAGE, 1);
    expect(made.frameShare).toBeCloseTo(recipes.frameWidth(OPENING) / recipes.STAGE, 1);
    expect(at(made, 0, -onFrame)).toEqual([0, 0, 255, 255]);
    expect(at(made, 0, -0.9)).toEqual([0, 0, 255, 255]);
    expect(at(made, onFrame, 0.02)).toEqual([255, 255, 255, 255]);
    expect(at(made, -0.9, -0.9)[3]).toBe(0);
  });

  it('lets the art a brush painted show over the frame, and not where the brush erased again', () => {
    const up = { mode: 'keep', size: 0.2, points: [0.5, 0.05, 0.5, 0.45] };
    const painted = compose.composeToken({ art, placement, backdrop: null, frame: { picture: frame, opening: OPENING }, shape: { kind: 'brush', strokes: [up] } });
    expect(painted.side).toBeCloseTo(recipes.STAGE, 1);
    expect(painted.frameShare).toBeCloseTo(recipes.frameWidth(OPENING) / recipes.STAGE, 1);
    expect(at(painted, 0, -onFrame)).toEqual([0, 0, 255, 255]);
    expect(at(painted, 0, -0.8)).toEqual([0, 0, 255, 255]);
    // Beside the stroke the frame lies over the art, and past the frame nothing shows
    expect(at(painted, onFrame, 0.02)).toEqual([255, 255, 255, 255]);
    expect(at(painted, -0.9, -0.9)[3]).toBe(0);
    expect(at(painted, 0.4, -0.8)[3]).toBe(0);

    const across = { mode: 'remove', size: 0.1, points: [0.2, 0.1, 0.8, 0.1] };
    const erased = compose.composeToken({ art, placement, backdrop: null, frame: { picture: frame, opening: OPENING }, shape: { kind: 'brush', strokes: [up, across] } });
    expect(at(erased, 0, -0.8)[3]).toBe(0);
    expect(at(erased, 0, -onFrame)).toEqual([0, 0, 255, 255]);
  });

  it('writes no picture wider than asked for', () => {
    const made = compose.composeToken({ art, placement, backdrop: null, frame: { picture: frame, opening: OPENING }, shape: null, maxSide: 128 });
    expect(made.canvas.width).toBe(128);
    expect(at(made, 0, -0.3)).toEqual([0, 0, 255, 255]);
  });
});
