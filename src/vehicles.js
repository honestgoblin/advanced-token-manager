/*
 * Vehicles (experimental), in Obsidian: the window that makes a vehicle token from a picture, and
 * the carrier that follows the open map through Atlas' plugin API and moves the tokens that stand on
 * a vehicle when it moves. The reckoning is in `vehicleModel.js`.
 *
 * All of it needs functions Atlas' API does not have in every release: a token that lies on the
 * floor (`tokens.setFloor`), and a token's size, turn and library token in `tokens.list`. `canCarry`
 * asks for the function, never for a version, and nothing of vehicles is offered where it is missing.
 * ATM reaches the map through that API alone.
 */
const model = require('./vehicleModel.js');
const compose = require('./compose.js');
const { readRecipe } = require('./recipe.js');
const brush = require('./brushMask.js');

/** The longest side of a vehicle's stored picture: a galleon at 70 pixels a square is some 2,200. */
const MAX_SIDE = 4096;
const QUALITY = 0.9;
/** Pixels a square on the battle maps most art is drawn for. */
const USUAL_SQUARE = 70;
const PICTURE_TYPES = 'image/png,image/webp,image/jpeg';
/** The most room the picture takes in the window, in pixels. */
const SHEET_WIDTH = 720;
const SHEET_HEIGHT = 380;
/** The brush's width as a share of the picture's shorter side: from a plank to most of the beam. */
const BRUSH_MIN = 0.03;
const BRUSH_MAX = 0.3;
/** The painted deck over the picture, as red, green, blue and opacity. */
const DECK_TINT = [40, 190, 90, 120];
const GRID_INK = 'rgba(255, 255, 255, 0.55)';
/** A vehicle that has not moved for this long, in milliseconds, is at rest: its next move is a new one, with the crew that stands on it then. */
const AT_REST = 600;
/** The journeys remembered of each vehicle, to tell an undo of one. */
const JOURNEYS_KEPT = 50;

/** Atlas' plugin API, where Atlas is running. */
function atlasApi(app) {
  const atlas = app.plugins && app.plugins.plugins ? app.plugins.plugins['atlas-vtt'] : null;
  return atlas && atlas.api ? atlas.api : null;
}

/** What ATM's settings say about the feature, and the API functions it asks for (`xtm.js`). */
const FEATURE = { name: 'Vehicles', about: 'A token that lies under the others and carries the tokens that stand on it: a ship, a boat, a cart.', needs: ['tokens.setFloor', 'tokens.list', 'tokens.onChange', 'tokens.place', 'tokens.cellSize'] };

/** Whether this Atlas can keep a token under the others and tell enough of the tokens to carry them. */
function canCarry(api) {
  const tokens = api && api.tokens;
  return Boolean(tokens) && FEATURE.needs.every((path) => typeof tokens[path.slice('tokens.'.length)] === 'function');
}

/**
 * A vehicle's picture from any still: cut to what it shows, so that the token is as long as the hull
 * and not as the sea around it, held to `MAX_SIDE`, as WebP (PNG where this Obsidian writes none).
 * `width` and `height` are the cut's, in the source's pixels: they say how many squares it spans.
 */
async function vehiclePicture(bytes) {
  const picture = await createImageBitmap(new Blob([bytes]));
  try {
    const whole = compose.pixelsOf(picture, picture.width, picture.height);
    const rect = model.visibleRect(whole.data, whole.width, whole.height);
    if (!rect) throw new Error('The picture shows nothing');
    const scale = Math.min(1, MAX_SIDE / Math.max(rect.width, rect.height));
    const { canvas, context } = compose.canvasOf(rect.width * scale, rect.height * scale);
    context.drawImage(picture, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
    let blob = await compose.blobOf(canvas, 'image/webp', QUALITY);
    if (blob.type !== 'image/webp') blob = await compose.blobOf(canvas, 'image/png');
    return { data: await blob.arrayBuffer(), extension: blob.type === 'image/webp' ? 'webp' : 'png', width: rect.width, height: rect.height };
  } finally {
    if (picture.close) picture.close();
  }
}

/** A name for a token from its picture's file name. */
function nameFrom(fileName) {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Follows the open map and carries. Atlas tells of every change (`tokens.onChange`), a drag
 * included, frame by frame; the tokens are read once the change is through, and what stood on a
 * vehicle that moved is moved after it with `moving`, which keeps these moves out of Atlas' undo
 * history: undoing the vehicle's move puts the scene back as it was, crew and all.
 *
 * Who is aboard is settled when a vehicle sets off and holds while it is under way, so that a ship
 * dragged under a swimmer leaves the swimmer in the water. Atlas' API tells of no drag's beginning or
 * end, so "under way" is told by time: moves less than `AT_REST` apart are one journey. A token that
 * moves by itself between two of them ends the journey at once. An undo is told the same way, by
 * what it does: the vehicle back in one step where its last journey began.
 *
 * A vehicle is laid on the floor once, when it comes onto the map (or the map comes up): a token
 * the user took off the floor again, or an undo of the laying, is left alone.
 */
function startCarrying(plugin, allowed = () => true) {
  let api = null;
  let off = null;
  let before = [];
  let busy = false;
  let queued = false;
  /** The crew of each vehicle under way: its id to `{ ids, at, journey }`, the ids aboard, when it last moved, and the journey it is on. */
  const crews = new Map();
  /** The journeys each vehicle made, the last one last: `{ from, to, over }`, where it set off, where it stopped, and who it stopped under. */
  const journeys = new Map();

  const poseOf = (token) => ({ x: token.x, y: token.y, rotation: token.rotation });
  const sameSpot = (a, b) => !model.posedApart(a, b);

  /**
   * Names the crew of every vehicle that moved from `before` to `now`: the one it set off with, or
   * who stood on it in `before`.
   *
   * A vehicle that goes back in one step from where its last journey ended to where that began is
   * an undo: whoever it had stopped under was not aboard before, and stays where they are.
   */
  const crewsFor = (now, shapes, cell) => {
    const under = model.movedVehicles(before, now, shapes);
    if (under.length === 0) {
      if (model.stirred(before, now)) crews.clear();
      return new Map();
    }
    const time = Date.now();
    for (const { now: vehicle, then } of under) {
      const shape = shapes.get(then.assetId);
      let kept = crews.get(vehicle.id);
      if (kept && time - kept.at <= AT_REST) kept.at = time;
      else {
        const log = journeys.get(vehicle.id) || [];
        journeys.set(vehicle.id, log);
        const last = log[log.length - 1];
        const undone = last && sameSpot(last.to, then) && sameSpot(last.from, vehicle) ? log.pop() : null;
        const ids = model.crewOf(then, before, shape, cell);
        if (undone) for (const id of undone.over) ids.delete(id);
        kept = { ids, at: time, journey: undone ? null : { from: poseOf(then), to: poseOf(vehicle), over: new Set() } };
        if (kept.journey) log.push(kept.journey);
        if (log.length > JOURNEYS_KEPT) log.shift();
        crews.set(vehicle.id, kept);
      }
      if (kept.journey) {
        kept.journey.to = poseOf(vehicle);
        kept.journey.over = new Set([...model.crewOf(vehicle, now, shape, cell)].filter((id) => !kept.ids.has(id)));
      }
    }
    return new Map(under.map(({ now: vehicle }) => [vehicle.id, crews.get(vehicle.id).ids]));
  };

  const tick = () => {
    queued = false;
    if (!api) return;
    const shapes = plugin.store.vehicleShapes();
    let now = api.tokens.list();
    busy = true;
    try {
      const known = new Set(before.map((token) => token.id));
      const arrived = model.vehiclesAmong(now, shapes).filter((token) => !token.floor && !known.has(token.id)).map((token) => token.id);
      if (arrived.length > 0) {
        api.tokens.setFloor(arrived, true);
        now = api.tokens.list();
      }
      const cell = api.tokens.cellSize() || 0;
      const moves = cell > 0 ? model.carry(before, now, shapes, cell, crewsFor(now, shapes, cell)) : [];
      if (moves.length > 0) {
        api.tokens.place(moves, { moving: true });
        now = api.tokens.list();
      }
    } catch (error) {
      console.error('[ATM] Could not carry the tokens on a vehicle', error);
    } finally {
      busy = false;
    }
    before = now;
  };
  const changed = () => {
    if (busy || queued) return;
    queued = true;
    queueMicrotask(tick);
  };
  /** Atlas may start after ATM, and may be switched off and on, and so may XTM features (`allowed`): the carrier listens to the API that is there now, or to none. */
  const attach = () => {
    const current = allowed() ? atlasApi(plugin.app) : null;
    const usable = canCarry(current) ? current : null;
    if (usable === api) return;
    if (off) off();
    off = null;
    api = usable;
    before = [];
    crews.clear();
    journeys.clear();
    if (!api) return;
    off = api.tokens.onChange(changed);
    tick();
  };

  plugin.app.workspace.onLayoutReady(attach);
  plugin.registerEvent(plugin.app.workspace.on('layout-change', attach));
  plugin.register(() => { if (off) off(); });
  return { attach, ready: () => { attach(); return api !== null; } };
}

module.exports = (obsidian) => {
  const { Modal, Setting, Notice } = obsidian;

  /**
   * Makes a vehicle token from a picture: `start` names one in the vault (`path`), or none, and the
   * window asks for a file. With `start.recipe`, a vehicle made here before, it changes that one: its
   * picture, its length and its deck, and the token stays the token it was.
   *
   * The picture is shown under a grid of as many squares as the length says, and a brush paints the
   * deck over it: where tokens can stand. A ship's sails and bowsprit reach past its hull, and a token
   * in the water under them is not aboard.
   */
  class MakeVehicle extends Modal {
    constructor(app, store, start) {
      super(app);
      this.store = store;
      this.start = start || {};
      this.editing = this.start.recipe || null;
      this.facts = { name: '', collection: store.lastCollection || '', squares: 1 };
      this.picture = null;
      this.bitmap = null;
      /** The picture's bytes and kind where it is not yet among ATM's sources; null while the vehicle keeps the source it has. */
      this.source = null;
      this.strokes = [];
      this.mode = 'keep';
      this.size = 0.2;
      this.painting = null;
      this.queued = false;
    }

    async onOpen() {
      this.setTitle(this.editing ? 'Change a vehicle (experimental)' : 'Make a vehicle (experimental)');
      this.modalEl.addClass('atm-vehicle');
      this.collections = await this.store.collections();
      if (this.editing) {
        const path = this.editing.source;
        await this.take(await this.store.bytes(path), path.slice(path.lastIndexOf('/') + 1));
        this.source = null;
        this.facts = { name: this.editing.name, collection: this.editing.collection, squares: model.squaresOf(this.editing.size) };
        this.strokes = brush.readStrokes(this.editing.vehicle && this.editing.vehicle.deck);
      } else if (this.start.path) await this.take(await this.store.bytes(this.start.path), this.start.path.slice(this.start.path.lastIndexOf('/') + 1));
      if (!this.collections.includes(this.facts.collection)) this.facts.collection = this.collections[0] || '';
      this.draw();
    }

    onClose() {
      if (this.bitmap && this.bitmap.close) this.bitmap.close();
      this.bitmap = null;
      this.contentEl.empty();
    }

    /** Takes a picture's bytes: cuts it to what it shows and suggests its name and its length. A deck painted over another picture is gone. */
    async take(bytes, fileName) {
      try {
        const picture = await vehiclePicture(bytes);
        const bitmap = await createImageBitmap(new Blob([picture.data]));
        if (this.bitmap && this.bitmap.close) this.bitmap.close();
        this.picture = picture;
        this.bitmap = bitmap;
        this.source = { bytes, extension: (fileName.match(/\.([^.]+)$/) || ['', 'png'])[1].toLowerCase() };
        this.facts.name = nameFrom(fileName);
        this.facts.squares = model.squaresIn(picture.width, picture.height, USUAL_SQUARE);
        this.strokes = [];
      } catch (error) {
        if (!this.picture) this.bitmap = null;
        new Notice(`ATM: this picture cannot be made a vehicle (${error.message}).`);
      }
    }

    draw() {
      const host = this.contentEl;
      host.empty();
      this.canvas = null;
      host.createEl('p', { text: 'A vehicle is a token that lies under the other tokens: a ship, a boat, a raft, a cart. Tokens that stand on it move with it; drag one off its edge and it stays behind. Use a picture seen from above with nothing around the vehicle (a transparent background).' });
      new Setting(host).setName('Picture').setDesc(this.picture ? `${this.picture.width} × ${this.picture.height} pixels once the empty margins are cut off.` : 'A PNG or WebP with a transparent background.').addButton((button) => button.setButtonText(this.picture ? 'Choose another…' : 'Choose a picture…').onClick(() => this.choose()));
      if (!this.picture) return;

      const sheet = host.createDiv({ cls: 'atm-vehicle__sheet' });
      const canvas = sheet.createEl('canvas', { cls: 'atm-vehicle__canvas', attr: { 'aria-label': 'The vehicle under a grid of its squares. Paint over it where tokens can stand.' } });
      const scale = Math.min(SHEET_WIDTH / this.picture.width, SHEET_HEIGHT / this.picture.height);
      canvas.width = Math.max(1, Math.round(this.picture.width * scale));
      canvas.height = Math.max(1, Math.round(this.picture.height * scale));
      this.canvas = canvas;
      canvas.addEventListener('pointerdown', (event) => this.press(event));
      canvas.addEventListener('pointermove', (event) => this.drag(event));
      for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, (event) => this.lift(event));

      new Setting(host).setName('Length in squares').setDesc(`How many squares of the map its longer side spans, from 1 to ${model.MAX_SQUARES}. The grid over the picture shows them: change the number until the squares fit the vehicle.`).addText((text) => {
        text.inputEl.type = 'number';
        text.inputEl.min = '1';
        text.inputEl.max = String(model.MAX_SQUARES);
        text.setValue(String(this.facts.squares)).onChange((value) => { this.facts.squares = Number(value); this.paint(); });
      });

      this.deckNote = null;
      const deck = new Setting(host).setName('Deck').setDesc('');
      this.deckNote = deck.descEl;
      const tools = deck.controlEl.createDiv({ cls: 'atm-vehicle__tools', attr: { role: 'group', 'aria-label': 'Deck brush' } });
      const modes = {};
      const choose = (mode) => {
        this.mode = mode;
        for (const [name, button] of Object.entries(modes)) { button.toggleClass('is-active', name === mode); button.setAttribute('aria-pressed', String(name === mode)); }
      };
      for (const [mode, label, title] of [['keep', 'Paint deck', 'Paint where tokens can stand. An outline that closes is filled.'], ['remove', 'Erase', 'Paint over a part of the deck to take it away: a hatch, a mast, the water inside a ring.']]) {
        modes[mode] = tools.createEl('button', { text: label, attr: { type: 'button', title, 'data-mode': mode } });
        modes[mode].addEventListener('click', () => choose(mode));
      }
      choose(this.mode);
      tools.createEl('button', { text: 'Undo', attr: { type: 'button', title: 'Take back the last stroke.' } }).addEventListener('click', () => { this.strokes = this.strokes.slice(0, -1); this.paint(); });
      tools.createEl('button', { text: 'Clear', attr: { type: 'button', title: 'Take the painted deck away: the whole picture carries again.' } }).addEventListener('click', () => { this.strokes = []; this.paint(); });
      new Setting(host).setName('Brush width').addSlider((slider) => slider.setLimits(BRUSH_MIN, BRUSH_MAX, 0.01).setValue(this.size).onChange((value) => { this.size = value; }));

      new Setting(host).setName('Name').addText((text) => text.setValue(this.facts.name).onChange((value) => { this.facts.name = value; }));
      new Setting(host).setName('Collection').setDesc('The Atlas collection the token goes into.').addDropdown((dropdown) => {
        for (const name of this.collections) dropdown.addOption(name, name);
        dropdown.setValue(this.facts.collection).onChange((value) => { this.facts.collection = value; });
      });
      new Setting(host).addButton((button) => button.setButtonText(this.editing ? 'Save vehicle' : 'Make vehicle').setCta().onClick(() => this.make(button)));
      this.paint();
    }

    /** The strokes that count: those kept and the one being painted. */
    shown() {
      const live = this.painting && this.painting.points.length >= 2 ? brush.strokeOf(this.painting.mode, this.painting.size, this.painting.points) : null;
      return live ? [...this.strokes, live] : this.strokes;
    }

    /** Draws the picture, the deck over it and the grid of its squares. */
    paint() {
      this.queued = false;
      const canvas = this.canvas;
      if (!canvas || !this.bitmap) return;
      const context = canvas.getContext('2d');
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      context.drawImage(this.bitmap, 0, 0, width, height);
      const strokes = this.shown();
      const painted = strokes.some((stroke) => stroke.mode === 'keep');
      if (painted) {
        const mask = brush.maskOf(strokes, width, height, true);
        const tint = context.createImageData(width, height);
        for (let at = 0; at < mask.length; at++) {
          if (mask[at] !== brush.KEEP) continue;
          tint.data.set(DECK_TINT, at * 4);
        }
        const over = compose.canvasOf(width, height);
        over.context.putImageData(tint, 0, 0);
        context.drawImage(over.canvas, 0, 0);
      }
      const squares = Math.max(1, Math.min(model.MAX_SQUARES, Math.round(Number(this.facts.squares) || 1)));
      const cell = Math.max(width, height) / squares;
      // The token's middle lies in a square's middle for an odd count and on a corner for an even one, along both sides
      const first = squares % 2 === 1 ? cell / 2 : 0;
      context.save();
      context.lineWidth = 1;
      context.strokeStyle = GRID_INK;
      context.beginPath();
      for (const [middle, extent, line] of [[width / 2, width, (at) => { context.moveTo(at, 0); context.lineTo(at, height); }], [height / 2, height, (at) => { context.moveTo(0, at); context.lineTo(width, at); }]]) {
        for (let step = first; middle + step <= extent + 0.5; step += cell) {
          line(Math.round(middle + step) + 0.5);
          if (step > 0) line(Math.round(middle - step) + 0.5);
        }
      }
      context.stroke();
      context.restore();
      if (this.deckNote) this.deckNote.setText(painted ? 'Tokens stand on what is painted green. The rest of the picture, a sail or a bowsprit over the water, carries nobody.' : 'Nothing is painted: tokens stand anywhere on the picture. Paint the deck, or go round the hull once, to leave out sails and whatever else hangs over the water.');
    }

    /** Paints again at the next frame, however many points came in meanwhile. */
    later() {
      if (this.queued) return;
      this.queued = true;
      window.requestAnimationFrame(() => this.paint());
    }

    /** A pointer's place as shares of the picture. */
    shareOf(event) {
      const box = this.canvas.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))];
    }

    press(event) {
      if (event.button !== 0) return;
      event.preventDefault();
      if (this.canvas.setPointerCapture) { try { this.canvas.setPointerCapture(event.pointerId); } catch { /* a pointer that is gone needs no capture */ } }
      this.painting = { mode: this.mode, size: this.size, points: this.shareOf(event) };
      this.later();
    }

    drag(event) {
      if (!this.painting) return;
      this.painting.points.push(...this.shareOf(event));
      this.later();
    }

    lift(event) {
      if (!this.painting) return;
      this.painting.points.push(...this.shareOf(event));
      const stroke = brush.strokeOf(this.painting.mode, this.painting.size, this.painting.points);
      this.painting = null;
      if (stroke) this.strokes = [...this.strokes, stroke].slice(-brush.MAX_STROKES);
      this.paint();
    }

    choose() {
      const input = this.contentEl.createEl('input', { attr: { type: 'file', accept: PICTURE_TYPES, hidden: '' } });
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (file) await this.take(await file.arrayBuffer(), file.name);
        this.draw();
      });
      input.click();
    }

    async make(button) {
      if (!this.facts.collection) { new Notice('ATM: make a collection in Atlas first.'); return; }
      button.setDisabled(true);
      try {
        const name = this.facts.name.trim() || 'Vehicle';
        const source = this.source ? await this.store.keepSource(name, this.source.bytes, this.source.extension) : this.editing.source;
        // A vehicle that is changed stays the token it was, with its tags, its folder and its statblock
        const kept = this.editing || {};
        const recipe = readRecipe({ ...kept, name, collection: this.facts.collection, size: model.sizeOf(this.facts.squares), source, vehicle: { aspect: this.picture.width / this.picture.height, deck: this.strokes } });
        await this.store.saveToken(recipe, this.picture.data, this.picture.extension);
        new Notice(this.editing ? `ATM: "${name}" is saved. Vehicles of it on a map that is open carry by the new deck from their next move.` : `ATM: "${name}" is in Atlas' collection "${this.facts.collection}". Place it on a map from Atlas' asset manager, or with the map pin on its row in ATM's panel.`, 10000);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not make the vehicle', error);
        new Notice('ATM: the vehicle could not be made, see the console.');
        button.setDisabled(false);
      }
    }
  }

  return { MakeVehicle };
};

Object.assign(module.exports, { FEATURE, atlasApi, canCarry, vehiclePicture, startCarrying });
