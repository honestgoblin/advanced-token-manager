/*
 * Puts the token studio into Obsidian: the ways in (ribbon icon, commands, an image's menu in the
 * file list, the picker of Atlas' tokens) and the side panel, and the commands that add a folder of
 * frames or backdrops and share tokens, frames and backdrops as a pack. Only the XTM features (`xtm.js`), which are off unless switched on in ATM's settings, need Atlas' plugin API; the studio writes the files Atlas reads.
 */
const makeStore = require('./store.js');
const makeGrid = require('./libraryGrid.js');
const makeStudio = require('./studio.js');
const makePanel = require('./panel.js');
const makeTokens = require('./tokenList.js');
const makePacks = require('./packs.js');
const makePackLink = require('./packLinkWindow.js');
const makeIntake = require('./folderIntake.js');
const makeTokenIntake = require('./tokenIntake.js');
const makeConvert = require('./convertWindow.js');
const makeMask = require('./maskEditor.js');
const steps = require('./studioSteps.js');
const moving = require('./moving.js');
const atlas = require('./atlasFiles.js');
const makeStatusRings = require('./statusRings.js');
const makeXtm = require('./xtm.js');
const makeVehicles = require('./vehicles.js');

const PICTURE_FILE = /\.(png|jpe?g|webp|gif|webm|mp4)$/i;
const ICON = 'circle-user-round';

module.exports = async function install(plugin, obsidian, CutoutEditor) {
  const parts = { ...makeGrid(obsidian), ...makeTokens(obsidian), ...makePacks(obsidian), ...makeIntake(obsidian), ...makeConvert(obsidian), ...makeMask(obsidian), ...makeStatusRings(obsidian), ...makeVehicles(obsidian), CutoutEditor, steps: steps.steps, noteFor: steps.noteFor, firstFrame: moving.firstFrame, player: moving.player, record: moving.record };
  Object.assign(parts, makePackLink(obsidian, parts));
  const Store = makeStore(obsidian);
  const Studio = makeStudio(obsidian, parts);
  const Panel = makePanel(obsidian, parts);
  const tokenIntake = makeTokenIntake(obsidian, Studio);

  plugin.store = new Store(plugin);
  // A token that arrives ready-made (a pack's) is drawn again from its source by a studio that never opens, for the parts of its look
  plugin.store.lookOf = async (recipe, source) => {
    const maker = new Studio(plugin.app, plugin.store, {});
    try {
      await maker.load(source.data, `source.${source.extension}`, recipe);
      return await maker.look();
    } finally {
      maker.release();
    }
  };
  // A vehicle is no round token: the studio would lay it out as one, so it opens in its own window (`vehicles.js`)
  plugin.openStudio = (start) => (start && start.recipe && start.recipe.vehicle ? new parts.MakeVehicle(plugin.app, plugin.store, { recipe: start.recipe }) : new Studio(plugin.app, plugin.store, start)).open();
  plugin.openPanel = async () => {
    const { workspace } = plugin.app;
    let leaf = workspace.getLeavesOfType(makePanel.VIEW)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf.setViewState({ type: makePanel.VIEW, active: true });
    }
    workspace.revealLeaf(leaf);
  };

  /** Asks for a folder of frames or backdrops on the computer; what is added can go on into a pack. */
  plugin.addFolder = (host, kind) => parts.chooseFolder(plugin.app, plugin.store, host, { kind, exportPack: (keys) => new parts.PackExport(plugin.app, plugin.store, keys).open() });
  /** Bulk token creation: asks for a folder of portraits on the computer that become tokens, all with one template. */
  plugin.makeBulkTokens = (host) => tokenIntake.chooseTokenFolder(plugin.app, plugin.store, host);
  plugin.openConvert = () => new parts.ConvertArt(plugin.app, plugin.store).open();
  plugin.openAtlasTokens = (only) => new parts.AtlasTokens(plugin.app, plugin, only).open();
  /** Opens the Atlas token a file belongs to, its record or its art; says so when the file is no token's. */
  const openTokenAt = async (path) => {
    const token = await plugin.store.atlasTokenAt(path);
    if (token) await plugin.openAtlasTokens(token.id);
    else new obsidian.Notice('ATM: this file belongs to no token in your Atlas collections.');
  };
  /** Takes Atlas' ring off the placed tokens of every token that came from Atlas, on the maps that are closed. */
  const ringsOff = async () => {
    const paths = plugin.store.adoptedArt();
    const result = paths.length > 0 ? await plugin.store.takeRingsOff(paths) : { tokens: 0, maps: 0, open: [] };
    const names = result.open.map((path) => path.slice(path.lastIndexOf('/') + 1)).join(', ');
    new obsidian.Notice(`ATM: took Atlas' ring off ${result.tokens} placed token${result.tokens === 1 ? '' : 's'} in ${result.maps} map${result.maps === 1 ? '' : 's'}.${result.open.length > 0 ? ` Still open, and so left as they are: ${names}. Close them and run this again.` : ''}`, result.open.length > 0 ? 0 : undefined);
  };

  // XTM features are off until switched on in the settings (`xtm.js`), and each asks Atlas for its own functions
  const xtm = await makeXtm.start(plugin, [makeStatusRings.FEATURE, makeVehicles.FEATURE]);
  plugin.xtm = xtm;
  plugin.addSettingTab(new (makeXtm(obsidian).Settings)(plugin.app, plugin, xtm));
  // Status rings: the row is in Atlas' own token menu (`statusRings.js`)
  const marker = await makeStatusRings.start(plugin, (ids, names) => new parts.StatusRing(plugin.app, marker, ids, names).open(), xtm.on);
  plugin.statusRings = marker;
  xtm.onChange(marker.attach);
  // Vehicles: offered only where Atlas' API can keep a token under the others (`vehicles.js`)
  const carrier = makeVehicles.startCarrying(plugin, xtm.on);
  plugin.canMakeVehicles = () => carrier.ready();
  plugin.makeVehicle = (start) => new parts.MakeVehicle(plugin.app, plugin.store, start).open();
  // The panel's button for it comes and goes with the setting
  xtm.onChange(() => {
    carrier.attach();
    for (const leaf of plugin.app.workspace.getLeavesOfType(makePanel.VIEW)) if (leaf.view instanceof Panel) leaf.view.draw();
  });

  plugin.registerView(makePanel.VIEW, (leaf) => new Panel(leaf, plugin));
  plugin.addRibbonIcon(ICON, 'New token in Advanced Token Manager', () => plugin.openStudio());
  plugin.addRibbonIcon('panel-right', 'Open the token panel of Advanced Token Manager', () => plugin.openPanel());
  plugin.addCommand({ id: 'new-token', name: 'New token in the studio', callback: () => plugin.openStudio() });
  plugin.addCommand({ id: 'atlas-tokens', name: 'Add a ring to an Atlas token, or replace its art', callback: () => plugin.openAtlasTokens() });
  plugin.addCommand({ id: 'convert-webp', name: 'Convert a collection\'s token art to WebP', callback: () => plugin.openConvert() });
  plugin.addCommand({ id: 'rings-off', name: 'Take Atlas\' ring off placed tokens', callback: () => ringsOff() });
  plugin.addCommand({ id: 'open-panel', name: 'Open the token panel', callback: () => plugin.openPanel() });
  plugin.addCommand({ id: 'bulk-tokens', name: 'Make bulk tokens from a folder of portraits', callback: () => plugin.makeBulkTokens(activeDocument.body) });
  plugin.addCommand({ id: 'bulk-import', name: 'Bulk import frames or backdrops from a folder', callback: () => plugin.addFolder(activeDocument.body, 'frame') });
  plugin.addCommand({ id: 'export-pack', name: 'Export a pack of tokens, frames and backdrops', callback: () => new parts.PackExport(plugin.app, plugin.store).open() });
  plugin.addCommand({ id: 'import-pack', name: 'Import a pack of tokens, frames and backdrops', callback: () => parts.choosePack(plugin.app, plugin.store, activeDocument.body) });
  plugin.addCommand({ id: 'import-pack-link', name: 'Import a pack from a link', callback: () => new parts.PackLink(plugin.app, plugin.store).open() });
  plugin.addCommand({ id: 'status-rings-off', name: 'Take the status ring off every token (experimental)', checkCallback: (checking) => {
    if (!marker.ready() || marker.count() === 0) return false;
    if (!checking) marker.clear().then(() => new obsidian.Notice('ATM: took every status ring off.'));
    return true;
  } });
  plugin.addCommand({ id: 'make-vehicle', name: 'Make a vehicle from a picture (experimental)', checkCallback: (checking) => {
    if (!plugin.canMakeVehicles()) return false;
    if (!checking) plugin.makeVehicle();
    return true;
  } });
  plugin.registerEvent(plugin.app.workspace.on('file-menu', (menu, file) => {
    if (!(file instanceof obsidian.TFile)) return;
    if (parts.isPack(file.path)) menu.addItem((item) => item.setTitle('Add this pack to ATM').setIcon(ICON).onClick(async () => parts.openPack(plugin.app, plugin.store, await plugin.app.vault.adapter.readBinary(file.path))));
    if (file.path.startsWith(`${atlas.ASSETS_FOLDER}/`) || file.path.startsWith(`${atlas.COLLECTIONS_FOLDER}/`)) {
      if (PICTURE_FILE.test(file.path) || atlas.isTokenRecordPath(file.path)) menu.addItem((item) => item.setTitle('Open this Atlas token in ATM').setIcon(ICON).onClick(() => openTokenAt(file.path)));
    }
    if (!PICTURE_FILE.test(file.path)) return;
    menu.addItem((item) => item.setTitle('Make an Atlas token in ATM').setIcon(ICON).onClick(() => plugin.openStudio({ path: file.path })));
    if (/\.(png|webp)$/i.test(file.path) && plugin.canMakeVehicles()) menu.addItem((item) => item.setTitle('Make a vehicle in ATM (experimental)').setIcon('sailboat').onClick(() => plugin.makeVehicle({ path: file.path })));
  }));
  await plugin.store.load();
  await plugin.store.reconcile();
  // A new install shows its panel once: after that it is where the user left it, closed included
  plugin.app.workspace.onLayoutReady(async () => {
    const data = (await plugin.loadData()) || {};
    if (data.panelShown === true) return;
    await plugin.saveData({ ...data, panelShown: true });
    await plugin.openPanel();
  });
  plugin.registerEvent(plugin.app.vault.on('rename', (file, from) => { plugin.store.followRename(from, file.path); }));
};
