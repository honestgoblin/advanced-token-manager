import { describe, expect, it } from 'vitest';
import { loadAtm, standInObsidian } from './standIn';

// Advanced Token Manager's status rings (experimental), used as a GM uses them: "Status ring…" in
// the menu of a token on Atlas' map opens a window of colors, a click rings the token, and Atlas is
// answered a ring for that token whenever it draws it. Atlas is a stand-in with the two API functions
// ATM asks for, `tokens.addLook` and `tokens.addMenuItem`.

interface Look { layers: Array<{ image: string; span: number }> }
interface Row { title: string; onClick: (token: { id: string; name: string }, tokens: Array<{ id: string; name: string }>) => void }
interface Marker { attach: () => void; ready: () => boolean; count: () => number; ringOf: (id: string) => string | null; clear: () => Promise<void> }
type Rings = ((obsidian: unknown) => { StatusRing: new (app: unknown, marker: Marker, ids: string[], names: string[]) => { open: () => void } }) & {
  start: (plugin: unknown, choose: (ids: string[], names: string[]) => void, allowed?: () => boolean) => Promise<Marker>;
};
interface Xtm { on: () => boolean; set: (value: boolean) => Promise<void>; onChange: (listener: () => void) => void; state: () => Array<{ name: string; missing: string[] }> }
type XtmParts = ((obsidian: unknown) => { Settings: new (app: unknown, plugin: unknown, xtm: Xtm) => { containerEl: HTMLElement; display: () => void } }) & {
  start: (plugin: unknown, features: object[]) => Promise<Xtm>;
};

const GOBLIN = { id: 'goblin-1', name: 'Goblin' };
const ORC = { id: 'orc-1', name: 'Orc' };

/** An Atlas whose API takes looks and menu rows, and remembers what it was given. */
function standInAtlas() {
  const state = { sources: [] as Array<(token: object) => Look | null>, rows: [] as Row[], refreshed: 0 };
  const api = { tokens: {
    addLook: (source: (token: object) => Look | null) => {
      state.sources.push(source);
      return { remove: () => { state.sources.splice(state.sources.indexOf(source), 1); }, refresh: () => { state.refreshed += 1; } };
    },
    addMenuItem: (row: Row) => {
      state.rows.push(row);
      return () => { state.rows.splice(state.rows.indexOf(row), 1); };
    },
  } };
  return { api, state, lookOf: (id: string) => state.sources[0]({ id }) };
}

/** A GM with ATM running beside the Atlas given, or beside none. */
async function gm(api: unknown, kept: Record<string, unknown> = { xtm: true }) {
  const { obsidian, open } = standInObsidian();
  let data: Record<string, unknown> = kept;
  const unloads: Array<() => void> = [];
  const atlas = { api };
  const plugin = {
    app: { plugins: { plugins: api ? { 'atlas-vtt': atlas } : {} }, workspace: { on: () => ({}), onLayoutReady: (run: () => void) => { run(); } } },
    loadData: async () => JSON.parse(JSON.stringify(data)),
    saveData: async (value: Record<string, unknown>) => { data = JSON.parse(JSON.stringify(value)); },
    registerEvent: () => {},
    register: (run: () => void) => { unloads.push(run); },
  };
  const rings = loadAtm<Rings & { FEATURE: object }>('statusRings.js');
  const xtmParts = loadAtm<XtmParts>('xtm.js');
  const { StatusRing } = rings(obsidian);
  // As the plugin wires them: the setting for XTM features, and status rings that follow it
  const xtm = await xtmParts.start(plugin, [rings.FEATURE]);
  const marker: Marker = await rings.start(plugin, (ids, names) => new StatusRing(plugin.app, marker, ids, names).open(), xtm.on);
  xtm.onChange(marker.attach);
  const settings = new (xtmParts(obsidian).Settings)(plugin.app, plugin, xtm);
  const window = () => open()[0]?.contentEl;
  const click = async (label: string) => {
    const button = [...window()!.querySelectorAll('button')].find((each) => each.getAttribute('aria-label') === label || each.textContent === label);
    if (!button) throw new Error(`No button "${label}"`);
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { marker, xtm, settings, atlas, window, click, open, kept: () => data, unload: () => { for (const run of unloads) run(); } };
}

/** The pixel of a picture at a part of its width from its middle, to the right. */
async function pixelAt(url: string, fromMiddle: number): Promise<number[]> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0);
  return [...context.getImageData(Math.round(picture.width * (0.5 + fromMiddle)) - 1, picture.height / 2, 1, 1).data];
}

describe('status rings on Atlas\' map', () => {
  it('ring a token in the color clicked, through the row in its menu', async () => {
    const { api, state, lookOf } = standInAtlas();
    const table = await gm(api, { panelShown: true, xtm: true });
    expect(table.marker.ready()).toBe(true);
    expect(state.rows.map((row) => row.title)).toEqual(['Status ring… (experimental)']);
    expect(lookOf(GOBLIN.id)).toBeNull();

    state.rows[0].onClick(GOBLIN, [GOBLIN]);
    expect(table.window()!.textContent).toContain('"Goblin"');
    await table.click('Red');

    expect(table.open()).toHaveLength(0);
    expect(state.refreshed).toBe(1);
    const look = lookOf(GOBLIN.id)!;
    expect(look.layers).toHaveLength(1);
    expect(look.layers[0].span).toBeGreaterThan(1);
    expect(lookOf(ORC.id)).toBeNull();
    // The picture is a red band at its rim and nothing where the token is
    expect(look.layers[0].image.startsWith('data:image/png;base64,')).toBe(true);
    expect(await pixelAt(look.layers[0].image, 0)).toEqual([0, 0, 0, 0]);
    expect(await pixelAt(look.layers[0].image, 0.3)).toEqual([0, 0, 0, 0]);
    const band = await pixelAt(look.layers[0].image, 0.5 - 0.034);
    expect(band[3]).toBe(255);
    expect(band[0]).toBeGreaterThan(200);
    expect(band[2]).toBeLessThan(100);
    // Kept beside ATM's other data, which stays
    expect(table.kept()).toEqual({ panelShown: true, xtm: true, statusRings: { 'goblin-1': '#e5484d' } });
  });

  it('ring every selected token at once, show the color they wear, and come off with "No ring"', async () => {
    const { api, state, lookOf } = standInAtlas();
    const table = await gm(api);
    state.rows[0].onClick(GOBLIN, [GOBLIN, ORC]);
    expect(table.window()!.textContent).toContain('2 tokens');
    await table.click('Blue');
    expect(table.marker.ringOf(GOBLIN.id)).toBe('#3e63dd');
    expect(table.marker.ringOf(ORC.id)).toBe('#3e63dd');

    state.rows[0].onClick(ORC, [ORC]);
    expect(table.window()!.querySelector('[aria-pressed="true"]')!.getAttribute('aria-label')).toBe('Blue');
    await table.click('No ring');
    expect(lookOf(ORC.id)).toBeNull();
    expect(lookOf(GOBLIN.id)).not.toBeNull();

    // Any other color, from the color field
    state.rows[0].onClick(GOBLIN, [GOBLIN]);
    table.window()!.querySelector<HTMLInputElement>('input[type="color"]')!.value = '#123456';
    await table.click('Use this color');
    expect(table.marker.ringOf(GOBLIN.id)).toBe('#123456');

    await table.marker.clear();
    expect(table.marker.count()).toBe(0);
    expect(table.kept()).toEqual({ xtm: true, statusRings: {} });
  });

  it('are there again after a restart, and leave Atlas when ATM is switched off', async () => {
    const { api, state, lookOf } = standInAtlas();
    const table = await gm(api, { xtm: true, statusRings: { 'goblin-1': '#30A46C', broken: 'green' } });
    expect(table.marker.count()).toBe(1);
    expect(lookOf(GOBLIN.id)).not.toBeNull();
    table.unload();
    expect(state.sources).toHaveLength(0);
    expect(state.rows).toHaveLength(0);
  });

  it('are not offered where Atlas is missing, or has not both functions', async () => {
    expect((await gm(null)).marker.ready()).toBe(false);
    const { api, state } = standInAtlas();
    const older = { tokens: { addLook: api.tokens.addLook, list: () => [] } };
    expect((await gm(older)).marker.ready()).toBe(false);
    expect(state.sources).toHaveLength(0);
  });

  it('follow an Atlas that starts after ATM', async () => {
    const { api, state } = standInAtlas();
    const table = await gm({});
    expect(table.marker.ready()).toBe(false);
    table.atlas.api = api;
    expect(table.marker.ready()).toBe(true);
    expect(state.rows).toHaveLength(1);
  });

  it('stay off until XTM features are switched on in the settings, and go when they are switched off', async () => {
    const { api, state } = standInAtlas();
    // A new install, and anyone who never opened the settings: Atlas is handed nothing, whatever it offers
    const table = await gm(api, { statusRings: { 'goblin-1': '#e5484d' } });
    expect(table.xtm.on()).toBe(false);
    expect(table.marker.ready()).toBe(false);
    expect(state.sources).toHaveLength(0);
    expect(state.rows).toHaveLength(0);

    table.settings.display();
    const rows = () => [...table.settings.containerEl.querySelectorAll('.setting-item')].map((row) => row.textContent);
    expect(rows()[0]).toContain('Experimental: XTM features');
    expect(rows()[1]).toContain('Status rings (experimental)');
    expect(rows()[1]).toContain('This Atlas can run it. Switch XTM features on to use it.');

    const toggle = table.settings.containerEl.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(table.kept().xtm).toBe(true);
    expect(state.rows).toHaveLength(1);
    // The ring kept from before is drawn again
    expect(state.sources[0]({ id: 'goblin-1' })).not.toBeNull();
    expect(rows()[1]).toContain('Offered now.');

    await table.xtm.set(false);
    expect(state.sources).toHaveLength(0);
    expect(state.rows).toHaveLength(0);
    // The rings are kept for the next time
    expect(table.kept().statusRings).toEqual({ 'goblin-1': '#e5484d' });
  });

  it('are named in the settings with what an Atlas lacks for them', async () => {
    const table = await gm({ tokens: { addLook: () => ({}) } });
    expect(table.xtm.state()).toEqual([expect.objectContaining({ name: 'Status rings', missing: ['tokens.addMenuItem'] })]);
    table.settings.display();
    expect(table.settings.containerEl.textContent).toContain('Not offered: this Atlas lacks tokens.addMenuItem.');
    const none = await gm(null);
    expect(none.xtm.state()[0].missing).toEqual(['tokens.addLook', 'tokens.addMenuItem']);
  });
});
