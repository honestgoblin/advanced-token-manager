/*
 * A folder of frames or backdrops, added in one go: the user chooses a folder on the computer, sees
 * its pictures in one list with a name and tags to each, and adds them to the libraries. What a row
 * starts with is in `intakeModel.js`.
 */
const intake = require('./intakeModel.js');
const library = require('./libraryModel.js');
const packs = require('./packModel.js');
const { frameFacts } = require('./libraryGrid.js');

const KINDS = [['frame', 'Frame'], ['backdrop', 'Backdrop']];
const counted = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** Asks for a folder on the computer and hands its files, those of the folders inside too, to `then`. */
function askFolder(host, then) {
  const input = host.createEl('input', { attr: { type: 'file', webkitdirectory: '', multiple: '' }, cls: 'atm-hidden' });
  input.addEventListener('change', () => {
    const files = [...(input.files || [])];
    input.remove();
    if (files.length > 0) then(files);
  });
  input.addEventListener('cancel', () => input.remove());
  input.click();
}

module.exports = (obsidian) => {
  const { Modal, Setting, Notice } = obsidian;

  /**
   * The review of a folder's pictures. `ask.kind` is the library a picture goes to where its folder
   * does not say; `ask.exportPack(keys)`, where given, opens the pack export with those entries chosen.
   */
  class FolderIntake extends Modal {
    constructor(app, store, files, ask) {
      super(app);
      this.store = store;
      this.ask = ask;
      this.files = new Map(files.map((file) => [file.webkitRelativePath || file.name, file]));
      const { rows, more } = intake.rowsOf([...this.files.keys()].map((path) => ({ path })), ask.kind === 'backdrop' ? 'backdrop' : 'frame');
      this.rows = rows;
      this.more = more;
      this.forAll = '';
      this.useFolders = rows.some((row) => row.folderTags.length > 0);
      this.urls = [];
      this.busy = false;
    }

    onOpen() {
      this.modalEl.addClass('atm-pack');
      this.modalEl.addClass('atm-intake');
      this.titleEl.setText(`Bulk import: ${this.ask.kind === 'backdrop' ? 'backdrops' : 'frames'}`);
      const host = this.contentEl;
      host.empty();
      if (this.rows.length === 0) {
        host.createEl('p', { text: 'That folder holds no PNG, WebP or JPG picture.' });
        return;
      }
      host.createEl('p', { text: 'Every ticked picture goes into your frame or backdrop library with the name and tags it has here. A frame\'s opening and whether it takes a colour are measured for you, and can be changed in the library afterwards.', cls: 'atm-pack__lead' });
      if (this.more > 0) host.createEl('p', { text: `The folder holds ${counted(this.more, 'more picture')} than ATM takes in one go (${intake.MOST}). Add these, then choose the folder again for the rest.`, cls: 'atm-pack__lead' });
      new Setting(host).setName('These are').setDesc('The library every picture goes to. One row can still be set apart below.').addDropdown((dropdown) => {
        for (const [kind, label] of KINDS) dropdown.addOption(kind, `${label}s`);
        dropdown.setValue(this.rows.every((row) => row.kind === 'backdrop') ? 'backdrop' : 'frame').onChange((kind) => { for (const row of this.rows) row.kind = kind; this.drawRows(); });
      });
      new Setting(host).setName('Tags for all').setDesc('Added to every picture, with commas between them: promo, autumn set.').addText((text) => text.setValue(this.forAll).onChange((value) => { this.forAll = value; }));
      if (this.useFolders) new Setting(host).setName('Use folder names as tags').setDesc('A picture in a folder inside the chosen one gets that folder\'s name as a tag.').addToggle((toggle) => toggle.setValue(true).onChange((value) => { this.useFolders = value; this.drawRows(); }));
      const bar = host.createDiv({ cls: 'atm-library__bar' });
      bar.createEl('button', { text: 'Tick all', attr: { type: 'button' } }).addEventListener('click', () => this.all(true));
      bar.createEl('button', { text: 'Tick none', attr: { type: 'button' } }).addEventListener('click', () => this.all(false));
      this.list = host.createDiv({ cls: 'atm-intake__rows' });
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      this.count = foot.createSpan({ cls: 'atm-pack__count' });
      const buttons = foot.createDiv({ cls: 'atm-intake__go' });
      this.andExport = this.ask.exportPack ? buttons.createEl('button', { text: 'Add to library and export as a pack…', attr: { type: 'button' } }) : null;
      if (this.andExport) this.andExport.addEventListener('click', () => this.add(true));
      this.go = buttons.createEl('button', { cls: 'mod-cta', attr: { type: 'button' } });
      this.go.addEventListener('click', () => this.add(false));
      this.drawRows();
    }

    onClose() {
      for (const url of this.urls) URL.revokeObjectURL(url);
    }

    all(on) {
      for (const row of this.rows) row.on = on;
      this.drawRows();
    }

    urlOf(row) {
      if (!row.url) {
        row.url = URL.createObjectURL(this.files.get(row.path));
        this.urls.push(row.url);
      }
      return row.url;
    }

    drawRows() {
      this.list.empty();
      for (const row of this.rows) {
        const line = this.list.createDiv({ cls: `atm-intake__row${row.on ? '' : ' is-off'}`, attr: { 'data-path': row.path } });
        const tick = line.createEl('input', { attr: { type: 'checkbox', 'aria-label': `Add ${row.path}` } });
        tick.checked = row.on;
        tick.addEventListener('change', () => { row.on = tick.checked; line.toggleClass('is-off', !row.on); this.drawCount(); });
        line.createDiv({ cls: 'atm-intake__shown' }).createEl('img', { attr: { src: this.urlOf(row), alt: '', loading: 'lazy' } });
        const facts = line.createDiv({ cls: 'atm-intake__facts' });
        facts.createDiv({ text: row.path.split('/').pop(), cls: 'atm-intake__file', attr: { title: row.path } });
        const name = facts.createEl('input', { attr: { type: 'text', placeholder: 'Name', 'aria-label': `Name of ${row.path}` } });
        name.value = row.name;
        name.addEventListener('input', () => { row.name = name.value; });
        const tags = facts.createEl('input', { attr: { type: 'text', placeholder: this.useFolders && row.folderTags.length > 0 ? `Tags, besides: ${row.folderTags.join(', ')}` : 'Tags, with commas between them', 'aria-label': `Tags of ${row.path}` } });
        tags.value = row.tags;
        tags.addEventListener('input', () => { row.tags = tags.value; });
        const kind = line.createEl('select', { attr: { 'aria-label': `Library for ${row.path}` } });
        for (const [value, label] of KINDS) kind.createEl('option', { text: label, attr: { value } });
        kind.value = row.kind;
        kind.addEventListener('change', () => { row.kind = kind.value; });
      }
      this.drawCount();
    }

    drawCount() {
      const ticked = this.rows.filter((row) => row.on).length;
      this.count.setText(ticked === 0 ? 'Nothing ticked.' : `${counted(ticked, 'picture')} of ${this.rows.length} ticked.`);
      this.go.setText(ticked === 0 ? 'Add to library' : `Add ${counted(ticked, 'picture')} to library`);
      this.go.disabled = this.busy || ticked === 0;
      if (this.andExport) this.andExport.disabled = this.busy || ticked === 0;
    }

    /** One row as the store takes it; null where the file is no picture ATM can open. */
    async itemOf(row) {
      const file = this.files.get(row.path);
      const data = await file.arrayBuffer();
      const extension = packs.pictureKind(new Uint8Array(data.slice(0, 16)));
      if (!extension) return null;
      let bitmap;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        return null;
      }
      const facts = { name: row.name.trim() || intake.nameOf(row.path), tags: intake.tagsFor(row, this.forAll, this.useFolders) };
      if (row.kind === 'frame') Object.assign(facts, frameFacts(bitmap));
      bitmap.close();
      return { kind: row.kind, facts, data, extension };
    }

    /** Adds the ticked pictures to the libraries, and then opens the pack export with them where asked. */
    async add(thenExport) {
      if (this.busy) return;
      const ticked = this.rows.filter((row) => row.on);
      if (ticked.length === 0) return;
      this.busy = true;
      this.drawCount();
      try {
        const items = [];
        let left = 0;
        for (const [at, row] of ticked.entries()) {
          this.count.setText(`Reading ${at + 1} of ${ticked.length}…`);
          const item = await this.itemOf(row);
          if (item) items.push(item);
          else { left += 1; console.warn('[ATM] Left out of the folder, not a picture:', row.path); }
        }
        const added = await this.store.addAll(items);
        const frames = items.filter((item) => item.kind === 'frame').length;
        const leftOut = left > 0 ? ` ${counted(left, 'file')} could not be read as a picture and ${left === 1 ? 'was' : 'were'} left out.` : '';
        new Notice(`ATM: added ${counted(frames, 'frame')} and ${counted(added.length - frames, 'backdrop')} to your library.${leftOut}`, left > 0 ? 10000 : undefined);
        this.close();
        if (thenExport && added.length > 0) this.ask.exportPack(added.map((entry, at) => `${items[at].kind}:${entry.id}`));
      } catch (error) {
        console.error('[ATM] Could not add the folder', error);
        new Notice('ATM: the pictures could not be added, see the console.');
        this.busy = false;
        this.drawCount();
      }
    }
  }

  /** Asks for a folder on the computer and opens the review of its pictures. */
  function chooseFolder(app, store, host, ask) {
    askFolder(host, (files) => new FolderIntake(app, store, files, ask).open());
  }

  return { FolderIntake, chooseFolder };
};

module.exports.askFolder = askFolder;
