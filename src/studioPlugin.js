/*
 * Puts the token studio into Obsidian: the ways in (ribbon icon, commands, an image's menu in the
 * file list) and the side panel, and the commands that share frames and backdrops as a pack. None of it needs Atlas' plugin API; the studio writes the files
 * Atlas reads.
 */
const makeStore = require('./store.js');
const makeGrid = require('./libraryGrid.js');
const makeStudio = require('./studio.js');
const makePanel = require('./panel.js');
const makeTokens = require('./tokenList.js');
const makePacks = require('./packs.js');
const steps = require('./studioSteps.js');
const moving = require('./moving.js');

const PICTURE_FILE = /\.(png|jpe?g|webp|gif|webm|mp4)$/i;
const ICON = 'circle-user-round';

module.exports = async function install(plugin, obsidian, CutoutEditor) {
  const parts = { ...makeGrid(obsidian), ...makeTokens(obsidian), ...makePacks(obsidian), CutoutEditor, steps: steps.steps, noteFor: steps.noteFor, firstFrame: moving.firstFrame, player: moving.player, record: moving.record };
  const Store = makeStore(obsidian);
  const Studio = makeStudio(obsidian, parts);
  const Panel = makePanel(obsidian, parts);

  plugin.store = new Store(plugin);
  plugin.openStudio = (start) => new Studio(plugin.app, plugin.store, start).open();
  plugin.openPanel = async () => {
    const { workspace } = plugin.app;
    let leaf = workspace.getLeavesOfType(makePanel.VIEW)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf.setViewState({ type: makePanel.VIEW, active: true });
    }
    workspace.revealLeaf(leaf);
  };

  plugin.registerView(makePanel.VIEW, (leaf) => new Panel(leaf, plugin));
  plugin.addRibbonIcon(ICON, 'New token in Advanced Token Manager', () => plugin.openStudio());
  plugin.addRibbonIcon('panel-right', 'Open the token panel of Advanced Token Manager', () => plugin.openPanel());
  plugin.addCommand({ id: 'new-token', name: 'New token in the studio', callback: () => plugin.openStudio() });
  plugin.addCommand({ id: 'open-panel', name: 'Open the token panel', callback: () => plugin.openPanel() });
  plugin.addCommand({ id: 'export-pack', name: 'Export a pack of frames and backdrops', callback: () => new parts.PackExport(plugin.app, plugin.store).open() });
  plugin.addCommand({ id: 'import-pack', name: 'Import a pack of frames and backdrops', callback: () => parts.choosePack(plugin.app, plugin.store, activeDocument.body) });
  plugin.registerEvent(plugin.app.workspace.on('file-menu', (menu, file) => {
    if (!(file instanceof obsidian.TFile)) return;
    if (parts.isPack(file.path)) menu.addItem((item) => item.setTitle('Add this pack to ATM').setIcon(ICON).onClick(async () => parts.openPack(plugin.app, plugin.store, await plugin.app.vault.adapter.read(file.path))));
    if (!PICTURE_FILE.test(file.path)) return;
    menu.addItem((item) => item.setTitle('Make an Atlas token in ATM').setIcon(ICON).onClick(() => plugin.openStudio({ path: file.path })));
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
