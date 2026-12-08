/*
 * Packs on screen: a window that makes a pack from frames and backdrops the user chooses, and one
 * that shows what a pack file holds before anything of it enters the library. The file's form is in
 * `packModel.js`.
 */
const packs = require('./packModel.js');
const library = require('./libraryModel.js');

const FOLDER = 'ATM/packs';
const KINDS = [['frame', 'Frames'], ['backdrop', 'Backdrops']];
const counted = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

module.exports = (obsidian) => {
  const { Modal, Setting, Notice } = obsidian;

  /** Makes a pack. ATM's own frames are left out: every ATM has them. */
  class PackExport extends Modal {
    constructor(app, store) {
      super(app);
      this.store = store;
      this.facts = { name: '', author: '', licence: '', notes: '' };
      this.chosen = new Set();
      this.text = '';
    }

    own(kind) {
      return this.store.list(kind).filter((entry) => !entry.builtIn);
    }

    shown(kind) {
      return library.visible(this.own(kind), { text: this.text });
    }

    onOpen() {
      this.modalEl.addClass('atm-pack');
      this.titleEl.setText('Export a pack');
      const host = this.contentEl;
      host.empty();
      if (KINDS.every(([kind]) => this.own(kind).length === 0)) {
        host.createEl('p', { text: 'A pack holds frames and backdrops you added yourself. Add one first, then come back.' });
        return;
      }
      host.createEl('p', { text: 'Choose the frames and backdrops to share. The pack is one file that anyone with ATM can add to their library.', cls: 'atm-pack__lead' });
      const field = (name, key, hint) => new Setting(host).setName(name).setDesc(hint).addText((input) => input.setValue(this.facts[key]).onChange((value) => { this.facts[key] = value; }));
      field('Pack name', 'name', 'Shown to whoever opens the pack, and added to each picture as a tag.');
      field('Made by', 'author', 'Your name or handle, and the artist if that is someone else.');
      field('Licence', 'licence', 'What others may do with the art, for example "Personal use only" or "CC BY 4.0".');
      field('Notes', 'notes', 'Anything else: a link, a thank-you, what the pack is for.');
      const bar = host.createDiv({ cls: 'atm-library__bar' });
      const search = bar.createEl('input', { attr: { type: 'search', placeholder: 'Search by name or tag', 'aria-label': 'Search by name or tag' } });
      search.addEventListener('input', () => { this.text = search.value; this.drawLists(); });
      bar.createEl('button', { text: 'Choose all shown', attr: { type: 'button' } }).addEventListener('click', () => this.all(true));
      bar.createEl('button', { text: 'Choose none', attr: { type: 'button' } }).addEventListener('click', () => this.all(false));
      this.lists = host.createDiv();
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      this.count = foot.createSpan({ cls: 'atm-pack__count' });
      this.go = foot.createEl('button', { text: 'Export pack', cls: 'mod-cta', attr: { type: 'button' } });
      this.go.addEventListener('click', () => this.export());
      this.drawLists();
    }

    all(on) {
      for (const [kind] of KINDS) for (const entry of this.shown(kind)) this.chosen[on ? 'add' : 'delete'](`${kind}:${entry.id}`);
      this.drawLists();
    }

    drawLists() {
      this.lists.empty();
      for (const [kind, title] of KINDS) {
        const entries = this.shown(kind);
        if (entries.length === 0) continue;
        this.lists.createEl('h4', { text: title });
        const grid = this.lists.createDiv({ cls: 'atm-library__grid' });
        for (const entry of entries) {
          const key = `${kind}:${entry.id}`;
          const on = this.chosen.has(key);
          const cell = grid.createDiv({ cls: `atm-tile${on ? ' is-picked' : ''}` });
          const face = cell.createEl('button', { cls: 'atm-tile__face', attr: { type: 'button', 'aria-pressed': String(on), 'aria-label': entry.name, title: entry.pack ? `From the pack "${entry.pack}"` : entry.tags.join(', ') } });
          face.createEl('img', { attr: { src: this.store.urlOf(kind, entry), alt: '', loading: 'lazy' } });
          face.addEventListener('click', () => { this.chosen[on ? 'delete' : 'add'](key); this.drawLists(); });
          cell.createDiv({ cls: 'atm-tile__foot' }).createSpan({ text: `${on ? '✓ ' : ''}${entry.name}`, cls: 'atm-tile__name' });
        }
      }
      if (!this.lists.hasChildNodes()) this.lists.createDiv({ text: 'Nothing matches.', cls: 'atm-library__empty' });
      this.count.setText(this.chosen.size === 0 ? 'Nothing chosen yet.' : `${counted(this.chosen.size, 'picture')} chosen.`);
    }

    async export() {
      const picked = [];
      for (const [kind] of KINDS) for (const entry of this.own(kind)) if (this.chosen.has(`${kind}:${entry.id}`)) picked.push({ kind, entry });
      if (picked.length === 0) { new Notice('ATM: choose at least one frame or backdrop.'); return; }
      if (this.facts.name.trim() === '') { new Notice('ATM: give the pack a name.'); return; }
      this.go.disabled = true;
      try {
        for (const item of picked) item.data = await this.store.bytes(this.store.pathOf(item.kind, item.entry));
        const text = packs.buildPack(this.facts, picked);
        const path = `${FOLDER}/${packs.fileName(this.facts.name)}`;
        await this.store.write(path, text);
        const large = text.length > packs.EASY_TO_SEND ? ' Many chats refuse a file this large: a smaller pack is easier to send.' : '';
        new Notice(`ATM: the pack is at ${path} in your vault (${packs.sizeText(text.length)}).${large}`, 10000);
        if (typeof this.app.showInFolder === 'function') this.app.showInFolder(path);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not export the pack', error);
        new Notice('ATM: the pack could not be written, see the console.');
        this.go.disabled = false;
      }
    }
  }

  /** Shows a pack that was read, and adds what the library does not hold of it when the user says so. */
  class PackImport extends Modal {
    constructor(app, store, pack, left) {
      super(app);
      this.store = store;
      this.pack = pack;
      this.left = left;
      this.urls = [];
    }

    fresh() {
      return this.pack.items.filter((item) => !packs.has(this.store.list(item.kind), this.pack, item));
    }

    onOpen() {
      const { pack } = this;
      this.modalEl.addClass('atm-pack');
      this.titleEl.setText(`Pack: ${pack.name}`);
      const host = this.contentEl;
      host.empty();
      const facts = host.createEl('dl', { cls: 'atm-pack__facts' });
      for (const [label, value] of [['Made by', pack.author], ['Licence', pack.licence], ['Notes', pack.notes]]) {
        if (value === '') continue;
        facts.createEl('dt', { text: label });
        facts.createEl('dd', { text: value });
      }
      if (pack.licence === '') host.createEl('p', { text: 'This pack states no licence. Ask its maker what you may do with the art.', cls: 'atm-pack__lead' });
      const fresh = this.fresh();
      for (const [kind, title] of KINDS) {
        const items = pack.items.filter((item) => item.kind === kind);
        if (items.length === 0) continue;
        host.createEl('h4', { text: `${title} (${items.length})` });
        const grid = host.createDiv({ cls: 'atm-library__grid' });
        for (const item of items) {
          const url = URL.createObjectURL(new Blob([item.bytes]));
          this.urls.push(url);
          const cell = grid.createDiv({ cls: `atm-tile${fresh.includes(item) ? '' : ' is-there'}` });
          cell.createDiv({ cls: 'atm-tile__face' }).createEl('img', { attr: { src: url, alt: '' } });
          cell.createDiv({ cls: 'atm-tile__foot' }).createSpan({ text: item.name, cls: 'atm-tile__name', attr: { title: item.tags.join(', ') } });
        }
      }
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      const there = pack.items.length - fresh.length;
      const notes = [there > 0 ? `${there} already in your library.` : '', this.left > 0 ? `${counted(this.left, 'item')} of the pack could not be read as a picture and ${this.left === 1 ? 'is' : 'are'} left out.` : ''];
      foot.createSpan({ text: notes.filter((note) => note !== '').join(' '), cls: 'atm-pack__count' });
      const go = foot.createEl('button', { text: fresh.length === 0 ? 'Nothing new to add' : `Add ${counted(fresh.length, 'picture')} to my library`, cls: 'mod-cta', attr: { type: 'button' } });
      go.disabled = fresh.length === 0;
      go.addEventListener('click', () => { go.disabled = true; this.add(); });
    }

    onClose() {
      for (const url of this.urls) URL.revokeObjectURL(url);
    }

    /** A picture that does not open is left out: its first bytes can lie. */
    async add() {
      const good = [];
      for (const item of this.fresh()) {
        try {
          (await createImageBitmap(new Blob([item.bytes]))).close();
          good.push({ kind: item.kind, facts: packs.entryFacts(this.pack, item), data: item.bytes.buffer, extension: item.extension });
        } catch {
          console.warn('[ATM] Left out of the pack, not a picture:', item.name);
        }
      }
      try {
        const added = await this.store.addAll(good);
        const frames = added.filter((entry) => entry.id.startsWith('frame-')).length;
        new Notice(`ATM: added ${counted(frames, 'frame')} and ${counted(added.length - frames, 'backdrop')} from "${this.pack.name}".`);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not add the pack', error);
        new Notice('ATM: the pack could not be added, see the console.');
      }
    }
  }

  /** Opens the review of a pack from its file's text. */
  function openPack(app, store, text) {
    const read = packs.readPack(text);
    if (read.error) { new Notice(`ATM: ${read.error}`); return; }
    new PackImport(app, store, read.pack, read.left).open();
  }

  /** Asks for a pack file from the computer. */
  function choosePack(app, store, host) {
    const input = host.createEl('input', { attr: { type: 'file', accept: `.${packs.EXTENSION}` }, cls: 'atm-hidden' });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (file) openPack(app, store, await file.text());
    });
    input.click();
  }

  return { PackExport, PackImport, openPack, choosePack, isPack: (name) => String(name).toLowerCase().endsWith(`.${packs.EXTENSION}`) };
};
