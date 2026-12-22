/*
 * Status rings (experimental), in Obsidian: a row in the menu of a token on the map that opens a
 * small window of colors, and the colored ring Atlas then draws around that token, to mark a status
 * effect so that it is seen across the table. The reckoning is in `statusRingModel.js`.
 *
 * All of it goes through Atlas' plugin API: the row is `tokens.addMenuItem`, the ring a look from
 * `tokens.addLook`. Not every Atlas has those. `canMark` asks for the functions, never for a version,
 * and nothing of status rings is offered where they are missing, or while the setting for XTM
 * features is off (`xtm.js`). Which token wears which color is kept in ATM's own data, by the
 * token's id: Atlas' API has no place for it on the token.
 */
const model = require('./statusRingModel.js');
const { atlasApi, missing } = require('./xtm.js');

/** What the settings say of this feature, and the API functions it asks for. */
const FEATURE = { name: 'Status rings', about: '"Status ring…" in the menu of a token on the map draws a colored ring around it, to mark a status effect.', needs: ['tokens.addLook', 'tokens.addMenuItem'] };

/** The picture's side in pixels: enough for a token seen large, small enough to draw at once. */
const SIDE = 256;
const EDGE_COLOR = 'rgba(0, 0, 0, 0.75)';
/** The key of the rings in the plugin's data. */
const KEY = 'statusRings';

/** Whether this Atlas lets a companion draw on single tokens and add a row to a token's menu. */
function canMark(api) {
  return Boolean(api) && missing(api, FEATURE.needs).length === 0;
}

const pictures = new Map();

/** The ring's picture in `color`, as a PNG data URL: a band with a dark line on both sides, and nothing inside. */
function ringPicture(color) {
  if (pictures.has(color)) return pictures.get(color);
  const canvas = activeDocument.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext('2d');
  const band = model.BAND * SIDE;
  const edge = model.EDGE * SIDE;
  const stroke = (style, width) => {
    context.strokeStyle = style;
    context.lineWidth = width;
    context.beginPath();
    context.arc(SIDE / 2, SIDE / 2, SIDE / 2 - band / 2, 0, Math.PI * 2);
    context.stroke();
  };
  stroke(EDGE_COLOR, band);
  stroke(color, band - edge * 2);
  const url = canvas.toDataURL('image/png');
  pictures.set(color, url);
  return url;
}

/**
 * Starts status rings: reads the rings kept, and adds the look and the menu row to the Atlas that is
 * running, where it can take them and while `allowed()` says XTM features are on. `choose(ids, names)`
 * opens the window of colors.
 */
async function start(plugin, choose, allowed = () => true) {
  let rings = model.readRings(((await plugin.loadData()) || {})[KEY]);
  let api = null;
  let looks = null;
  let row = null;

  /** Other keys in the plugin's data stay as they are. */
  const keep = async () => {
    const data = (await plugin.loadData()) || {};
    await plugin.saveData({ ...data, [KEY]: rings });
  };
  const set = async (ids, color) => {
    rings = model.withRing(rings, ids, color);
    if (looks) looks.refresh();
    await keep();
  };
  const clear = async () => {
    rings = {};
    if (looks) looks.refresh();
    await keep();
  };
  const detach = () => {
    for (const off of [looks && looks.remove, row]) {
      try { if (off) off(); } catch (error) { console.error('[ATM] Could not take the status rings off Atlas', error); }
    }
    looks = null;
    row = null;
    api = null;
  };
  /**
   * Atlas may start after ATM, and may be switched off and on, and so may the setting: the rings go
   * to the API that is there now, and leave it when XTM features are switched off.
   */
  const attach = () => {
    const current = allowed() ? atlasApi(plugin.app) : null;
    const usable = canMark(current) ? current : null;
    if (usable === api) return;
    detach();
    if (!usable) return;
    api = usable;
    try {
      looks = api.tokens.addLook((token) => {
        const color = model.ringOf(rings, token && token.id);
        return color ? { layers: [{ image: ringPicture(color), span: model.SPAN }] } : null;
      });
      row = api.tokens.addMenuItem({
        title: 'Status ring… (experimental)',
        icon: 'circle-dot',
        onClick: (token, tokens) => {
          const marked = tokens && tokens.length > 0 ? tokens : [token];
          choose(marked.map((each) => each.id), marked.map((each) => each.name).filter(Boolean));
        },
      });
    } catch (error) {
      console.error('[ATM] Could not add status rings to Atlas', error);
      detach();
    }
  };

  plugin.app.workspace.onLayoutReady(attach);
  plugin.registerEvent(plugin.app.workspace.on('layout-change', attach));
  plugin.register(detach);
  return {
    attach,
    ready: () => { attach(); return api !== null; },
    ringOf: (id) => model.ringOf(rings, id),
    shared: (ids) => model.sharedRing(rings, ids),
    count: () => Object.keys(rings).length,
    set,
    clear,
  };
}

module.exports = (obsidian) => {
  const { Modal } = obsidian;

  /** The window of colors for the tokens of `ids`: a click on a color rings them and closes it. */
  class StatusRing extends Modal {
    constructor(app, marker, ids, names) {
      super(app);
      this.marker = marker;
      this.ids = ids;
      this.names = names || [];
    }

    onOpen() {
      this.titleEl.setText('Status ring (experimental)');
      this.modalEl.addClass('atm-status-ring');
      const host = this.contentEl;
      host.empty();
      const count = this.ids.length;
      const who = count === 1 ? (this.names[0] ? `"${this.names[0]}"` : 'this token') : `${count} tokens`;
      host.createEl('p', { text: `Choose a color for the ring around ${who}. It marks a status effect and is drawn on your map and in the player window.` });
      const now = this.marker.shared(this.ids);
      const swatches = host.createDiv({ cls: 'atm-status-ring__colors' });
      for (const { name, color } of model.COLORS) {
        const swatch = swatches.createEl('button', { cls: `atm-status-ring__color${color === now ? ' is-on' : ''}`, attr: { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(color === now) } });
        swatch.style.setProperty('--atm-ring-color', color);
        swatch.addEventListener('click', () => this.choose(color));
      }
      const more = host.createDiv({ cls: 'atm-status-ring__more' });
      const label = more.createEl('label', { text: 'Another color ' });
      const input = label.createEl('input', { attr: { type: 'color', 'aria-label': 'Another color' } });
      input.value = now || model.COLORS[0].color;
      more.createEl('button', { text: 'Use this color', attr: { type: 'button' } }).addEventListener('click', () => this.choose(input.value));
      const off = more.createEl('button', { text: 'No ring', cls: 'mod-warning', attr: { type: 'button' } });
      off.addEventListener('click', () => this.choose(null));
    }

    onClose() {
      this.contentEl.empty();
    }

    async choose(color) {
      this.close();
      try {
        await this.marker.set(this.ids, color);
      } catch (error) {
        console.error('[ATM] Could not keep the status ring', error);
        new obsidian.Notice('ATM: the status ring could not be saved, see the console.');
      }
    }
  }

  return { StatusRing };
};

Object.assign(module.exports, { FEATURE, canMark, ringPicture, start, KEY });
