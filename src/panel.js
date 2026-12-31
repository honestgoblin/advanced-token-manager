/*
 * ATM's side panel, docked in Obsidian's sidebar: the tokens made in the studio (`tokenList.js`)
 * and the frame and backdrop libraries, with the ways to add a folder of pictures (`folderIntake.js`)
 * and to share tokens, frames and backdrops as a pack (`packs.js`).
 */
const VIEW = 'atm-panel';
const TABS = [['tokens', 'Tokens'], ['frame', 'Frames'], ['backdrop', 'Backdrops']];

module.exports = (obsidian, parts) => {
  const { ItemView } = obsidian;

  return class Panel extends ItemView {
    constructor(leaf, plugin) {
      super(leaf);
      this.plugin = plugin;
      this.tab = 'tokens';
      /** What the token list shows: kept here so that it survives a redraw. `tagsOpen` is whether the filter by tag shows its tags; `recent`, `folders` and `loose` are whether "Recent", "Folders" and "Not in a folder" are open, once the user has clicked them. */
      this.view = { text: '', tags: [], folder: '' };
      /** What each library shows: its search, the tags switched on and whether the filter by tag is open. */
      this.libraries = { frame: {}, backdrop: {} };
    }

    getViewType() { return VIEW; }
    getDisplayText() { return 'Advanced Token Manager'; }
    getIcon() { return 'circle-user-round'; }

    async onOpen() {
      this.contentEl.addClass('atm-panel');
      this.off = this.plugin.store.onChange(() => this.draw());
      this.contentEl.addEventListener('dragover', (event) => event.preventDefault());
      this.contentEl.addEventListener('drop', (event) => {
        const file = event.dataTransfer && event.dataTransfer.files[0];
        if (!file) return;
        event.preventDefault();
        if (parts.mayBePack(file.name)) file.arrayBuffer().then((data) => parts.openPack(this.app, this.plugin.store, data));
        else this.plugin.openStudio({ file });
      });
      this.draw();
    }

    async onClose() {
      if (this.off) this.off();
    }

    draw() {
      const host = this.contentEl;
      host.empty();
      host.createEl('button', { text: 'Make a new token', cls: 'mod-cta atm-panel__new', attr: { type: 'button' } }).addEventListener('click', () => this.plugin.openStudio());
      host.createEl('button', { text: 'Edit existing Atlas Tokens', cls: 'atm-panel__new', attr: { type: 'button', title: 'Add a ring to a token Atlas already has, or replace its art.' } }).addEventListener('click', () => this.plugin.openAtlasTokens());
      host.createEl('button', { text: 'Make bulk tokens…', cls: 'atm-panel__new', attr: { type: 'button', title: 'Point ATM at a folder of character portraits and make a token of each, all with one template.' } }).addEventListener('click', () => this.plugin.makeBulkTokens(host));
      if (this.plugin.canMakeVehicles()) host.createEl('button', { text: 'Make a vehicle… (experimental)', cls: 'atm-panel__new', attr: { type: 'button', title: 'A ship, a boat or a cart: a token that lies under the others and carries the tokens that stand on it.' } }).addEventListener('click', () => this.plugin.makeVehicle());
      const tabs = host.createDiv({ cls: 'atm-panel__tabs', attr: { role: 'tablist' } });
      for (const [id, label] of TABS) {
        const tab = tabs.createEl('button', { text: label, cls: `atm-chip${id === this.tab ? ' is-on' : ''}`, attr: { type: 'button', role: 'tab', 'aria-selected': String(id === this.tab) } });
        tab.addEventListener('click', () => { this.tab = id; this.draw(); });
      }
      const body = host.createDiv({ cls: 'atm-panel__body' });
      if (this.tab === 'tokens') parts.tokenList(this.app, this.plugin, body, this.view);
      else parts.libraryGrid(this.app, this.plugin.store, body, { kind: this.tab, fold: true, view: this.libraries[this.tab] });
      const share = host.createDiv({ cls: 'atm-panel__packs' });
      if (this.tab !== 'tokens') share.createEl('button', { text: 'Bulk Import…', attr: { type: 'button', title: `Add every picture of a folder on your computer to your ${this.tab === 'backdrop' ? 'backdrops' : 'frames'} in one go.` } }).addEventListener('click', () => this.plugin.addFolder(share, this.tab));
      share.createEl('button', { text: 'Export a pack…', attr: { type: 'button' } }).addEventListener('click', () => new parts.PackExport(this.app, this.plugin.store).open());
      share.createEl('button', { text: 'Import a pack…', attr: { type: 'button' } }).addEventListener('click', () => parts.choosePack(this.app, this.plugin.store, share));
      share.createEl('button', { text: 'Import from a link…', attr: { type: 'button', title: 'Paste a Dropbox or Google Drive share link, or the address of a pack file, and ATM downloads the pack.' } }).addEventListener('click', () => new parts.PackLink(this.app, this.plugin.store).open());
    }
  };
};

module.exports.VIEW = VIEW;
