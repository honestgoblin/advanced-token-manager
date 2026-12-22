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

/** The longest side of a vehicle's stored picture: a galleon at 70 pixels a square is some 2,200. */
const MAX_SIDE = 4096;
const QUALITY = 0.9;
/** Pixels a square on the battle maps most art is drawn for. */
const USUAL_SQUARE = 70;
const PICTURE_TYPES = 'image/png,image/webp,image/jpeg';
/** A vehicle that has not moved for this long, in milliseconds, is at rest: its next move is a new one, with the crew that stands on it then. */
const AT_REST = 600;
/** The journeys remembered of each vehicle, to tell an undo of one. */
const JOURNEYS_KEPT = 50;

/** Atlas' plugin API, where Atlas is running. */
function atlasApi(app) {
  const atlas = app.plugins && app.plugins.plugins ? app.plugins.plugins['atlas-vtt'] : null;
  return atlas && atlas.api ? atlas.api : null;
}

/** Whether this Atlas can keep a token under the others and tell enough of the tokens to carry them. */
/** What ATM's settings say about the feature, and the API functions it asks for (`xtm.js`). */
const FEATURE = { name: 'Vehicles', about: 'A token that lies under the others and carries the tokens that stand on it: a ship, a boat, a cart.', needs: ['tokens.setFloor', 'tokens.list', 'tokens.onChange', 'tokens.place', 'tokens.cellSize'] };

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

  /** Makes a vehicle token from a picture: `start` names one in the vault (`path`), or none, and the window asks for a file. */
  class MakeVehicle extends Modal {
    constructor(app, store, start) {
      super(app);
      this.store = store;
      this.start = start || {};
      this.facts = { name: '', collection: store.lastCollection || '', squares: 1 };
      this.picture = null;
      this.source = null;
    }

    async onOpen() {
      this.setTitle('Make a vehicle (experimental)');
      this.modalEl.addClass('atm-vehicle');
      this.collections = await this.store.collections();
      if (!this.collections.includes(this.facts.collection)) this.facts.collection = this.collections[0] || '';
      if (this.start.path) await this.take(await this.store.bytes(this.start.path), this.start.path.slice(this.start.path.lastIndexOf('/') + 1));
      this.draw();
    }

    onClose() {
      this.contentEl.empty();
    }

    /** Takes a picture's bytes: cuts it to what it shows and suggests its name and its length. */
    async take(bytes, fileName) {
      try {
        this.picture = await vehiclePicture(bytes);
        this.source = { bytes, extension: (fileName.match(/\.([^.]+)$/) || ['', 'png'])[1].toLowerCase() };
        this.facts.name = nameFrom(fileName);
        this.facts.squares = model.squaresIn(this.picture.width, this.picture.height, USUAL_SQUARE);
      } catch (error) {
        this.picture = null;
        new Notice(`ATM: this picture cannot be made a vehicle (${error.message}).`);
      }
    }

    draw() {
      const host = this.contentEl;
      host.empty();
      host.createEl('p', { text: 'A vehicle is a token that lies under the other tokens: a ship, a boat, a raft, a cart. Tokens that stand on it move and turn with it; drag one off its edge and it stays behind. Use a picture seen from above with nothing around the vehicle (a transparent background).' });
      new Setting(host).setName('Picture').setDesc(this.picture ? `${this.picture.width} × ${this.picture.height} pixels once the empty margins are cut off.` : 'A PNG or WebP with a transparent background.').addButton((button) => button.setButtonText(this.picture ? 'Choose another…' : 'Choose a picture…').onClick(() => this.choose()));
      if (!this.picture) return;
      new Setting(host).setName('Name').addText((text) => text.setValue(this.facts.name).onChange((value) => { this.facts.name = value; }));
      new Setting(host).setName('Collection').setDesc('The Atlas collection the token goes into.').addDropdown((dropdown) => {
        for (const name of this.collections) dropdown.addOption(name, name);
        dropdown.setValue(this.facts.collection).onChange((value) => { this.facts.collection = value; });
      });
      new Setting(host).setName('Length in squares').setDesc(`How many squares of the map its longer side spans, from 1 to ${model.MAX_SQUARES}. Suggested from the picture at ${USUAL_SQUARE} pixels a square.`).addText((text) => {
        text.inputEl.type = 'number';
        text.inputEl.min = '1';
        text.inputEl.max = String(model.MAX_SQUARES);
        text.setValue(String(this.facts.squares)).onChange((value) => { this.facts.squares = Number(value); });
      });
      new Setting(host).addButton((button) => button.setButtonText('Make vehicle').setCta().onClick(() => this.make(button)));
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
        const source = await this.store.keepSource(name, this.source.bytes, this.source.extension);
        const recipe = readRecipe({ name, collection: this.facts.collection, size: model.sizeOf(this.facts.squares), source, vehicle: { aspect: this.picture.width / this.picture.height } });
        await this.store.saveToken(recipe, this.picture.data, this.picture.extension);
        new Notice(`ATM: "${name}" is in Atlas' collection "${this.facts.collection}". Place it on a map from Atlas' asset manager, or with the map pin on its row in ATM's panel.`, 10000);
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
