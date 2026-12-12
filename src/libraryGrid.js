/*
 * The frame and backdrop libraries on screen: a grid of pictures with a search, the user's tags as
 * chips, a star on each and a way to add, change and remove one. The studio picks from it; the side
 * panel manages with it.
 */
const library = require('./libraryModel.js');
const measure = require('./frameMeasure.js');
const { pixelsOf } = require('./compose.js');

const WORDS = {
  frame: { one: 'frame', add: 'Add a frame', none: 'No frame', empty: 'No frame matches.' },
  backdrop: { one: 'backdrop', add: 'Add a backdrop', none: 'No backdrop', empty: 'No backdrop yet. Add a picture to put behind see-through art.' },
};
const PICTURES = 'image/png,image/webp,image/jpeg';

/** What a frame's picture says of itself: how wide its opening is and whether it is grey and so takes a colour. */
function frameFacts(bitmap) {
  const side = Math.min(512, bitmap.width);
  const pixels = pixelsOf(bitmap, side, Math.round(side * bitmap.height / bitmap.width));
  return { opening: measure.measureOpening(pixels.data, pixels.width, pixels.height), tint: measure.isGreyscale(pixels.data) };
}

module.exports = (obsidian) => {
  const { Modal, Setting, Notice, Menu } = obsidian;

  function extensionOf(file) {
    return file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
  }

  /** Asks for a frame's or backdrop's facts: for a new one its picture too. */
  class EntryDialog extends Modal {
    constructor(app, store, kind, entry) {
      super(app);
      this.store = store;
      this.kind = kind;
      this.entry = entry;
      this.facts = entry ? { name: entry.name, tags: entry.tags.join(', '), tint: entry.tint === true, opening: entry.opening } : { name: '', tags: '', tint: false, opening: measure.DEFAULT_OPENING };
      this.file = null;
    }

    onOpen() {
      const words = WORDS[this.kind];
      this.titleEl.setText(this.entry ? `Change this ${words.one}` : words.add);
      this.contentEl.addClass('atm-entry');
      this.shown = this.contentEl.createDiv({ cls: 'atm-entry__shown' });
      if (this.entry) this.show(this.store.urlOf(this.kind, this.entry));
      else {
        new Setting(this.contentEl).setName('Picture').setDesc(this.kind === 'frame' ? 'A square picture with a see-through middle. PNG or WebP.' : 'PNG, WebP or JPG.').addButton((button) => button.setButtonText('Choose a file').onClick(() => this.choose()));
      }
      this.fields = this.contentEl.createDiv();
      this.drawFields();
      new Setting(this.contentEl).addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
        .addButton((button) => button.setCta().setButtonText(this.entry ? 'Save' : 'Add').onClick(() => this.keep()));
    }

    drawFields() {
      this.fields.empty();
      new Setting(this.fields).setName('Name').addText((text) => text.setValue(this.facts.name).onChange((value) => { this.facts.name = value; }));
      new Setting(this.fields).setName('Tags').setDesc('Your own words, with commas between them: nature, steampunk, flames, stone.').addText((text) => text.setValue(this.facts.tags).onChange((value) => { this.facts.tags = value; }));
      if (this.kind !== 'frame') return;
      new Setting(this.fields).setName('Takes a colour').setDesc('For a grey frame: the studio offers a colour for it. Off for a frame that keeps its own colours.').addToggle((toggle) => toggle.setValue(this.facts.tint).onChange((value) => { this.facts.tint = value; }));
      new Setting(this.fields).setName('Opening').setDesc('How wide the see-through middle is. The circle on the picture shows where the art will end.').addSlider((slider) => slider.setLimits(0.4, 0.97, 0.01).setValue(this.facts.opening).setDynamicTooltip().onChange((value) => { this.facts.opening = value; this.showOpening(); }));
    }

    show(url) {
      this.shown.empty();
      this.shown.createEl('img', { attr: { src: url, alt: '' } });
      this.ring = this.kind === 'frame' ? this.shown.createDiv({ cls: 'atm-entry__opening' }) : null;
      this.showOpening();
    }

    showOpening() {
      if (!this.ring) return;
      const share = `${this.facts.opening * 100}%`;
      this.ring.style.width = share;
      this.ring.style.height = share;
    }

    choose() {
      const input = this.contentEl.createEl('input', { attr: { type: 'file', accept: PICTURES }, cls: 'atm-hidden' });
      input.addEventListener('change', () => { if (input.files && input.files[0]) this.take(input.files[0]); input.remove(); });
      input.click();
    }

    /** Reads a new picture: a frame's opening and whether it is grey are measured, and offered for correction. */
    async take(file) {
      try {
        const bitmap = await createImageBitmap(file);
        this.file = file;
        if (this.facts.name === '') this.facts.name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (this.kind === 'frame') Object.assign(this.facts, frameFacts(bitmap));
        bitmap.close();
        this.show(URL.createObjectURL(file));
        this.drawFields();
      } catch (error) {
        console.error('[ATM] Could not read the picture', error);
        new Notice('ATM: that file could not be read as a picture.');
      }
    }

    async keep() {
      const facts = { name: this.facts.name, tags: library.tagsOf(this.facts.tags), tint: this.facts.tint, opening: this.facts.opening };
      try {
        if (this.entry) await this.store.change(this.kind, this.entry.id, facts);
        else if (this.file) await this.store.add(this.kind, facts, await this.file.arrayBuffer(), extensionOf(this.file));
        else { new Notice('ATM: choose a picture first.'); return; }
        this.close();
      } catch (error) {
        console.error('[ATM] Could not keep the picture', error);
        new Notice('ATM: that could not be saved, see the console.');
      }
    }
  }

  /**
   * Draws a library into `host`. `ask.kind` is 'frame' or 'backdrop'; `ask.picked()` answers the
   * chosen id (null for none) and `ask.pick(id | null)` chooses, both left out where nothing is picked.
   * Answers a function that draws it again.
   */
  function libraryGrid(app, store, host, ask) {
    const words = WORDS[ask.kind];
    const filter = { text: '', tags: [], starred: false };
    host.addClass('atm-library');
    const bar = host.createDiv({ cls: 'atm-library__bar' });
    const search = bar.createEl('input', { attr: { type: 'search', placeholder: `Search ${words.one}s`, 'aria-label': `Search ${words.one}s` } });
    const starred = bar.createEl('button', { text: '★ Favourites', cls: 'atm-chip', attr: { type: 'button', 'aria-pressed': 'false' } });
    bar.createEl('button', { text: words.add, attr: { type: 'button' } }).addEventListener('click', () => new EntryDialog(app, store, ask.kind, null).open());
    const chips = host.createDiv({ cls: 'atm-library__tags' });
    const grid = host.createDiv({ cls: 'atm-library__grid' });

    function menuFor(entry, event) {
      const menu = new Menu();
      menu.addItem((item) => item.setTitle('Change name and tags').setIcon('pencil').onClick(() => new EntryDialog(app, store, ask.kind, entry).open()));
      menu.addItem((item) => item.setTitle(entry.builtIn ? 'Hide' : 'Remove').setIcon('trash').onClick(() => {
        if (ask.pick && ask.picked() === entry.id) ask.pick(null);
        store.remove(ask.kind, entry.id).catch((error) => console.error('[ATM] Could not remove', error));
      }));
      menu.showAtMouseEvent(event);
    }

    function tile(entry) {
      const picked = ask.picked ? ask.picked() === entry.id : false;
      const cell = grid.createDiv({ cls: `atm-tile${picked ? ' is-picked' : ''}` });
      const face = cell.createEl('button', { cls: 'atm-tile__face', attr: { type: 'button', 'aria-pressed': String(picked), 'aria-label': entry.name, title: entry.pack ? `From the pack "${entry.pack}"${entry.credit ? `, ${entry.credit}` : ''}` : entry.tags.join(', ') } });
      face.createEl('img', { attr: { src: store.urlOf(ask.kind, entry), alt: '', loading: 'lazy' } });
      face.addEventListener('click', () => { if (ask.pick) ask.pick(entry.id); else new EntryDialog(app, store, ask.kind, entry).open(); });
      face.addEventListener('contextmenu', (event) => menuFor(entry, event));
      const foot = cell.createDiv({ cls: 'atm-tile__foot' });
      foot.createSpan({ text: entry.name, cls: 'atm-tile__name' });
      const star = foot.createEl('button', { text: entry.star ? '★' : '☆', cls: 'atm-tile__star', attr: { type: 'button', 'aria-pressed': String(entry.star), 'aria-label': entry.star ? `${entry.name}: favourite` : `${entry.name}: make a favourite` } });
      star.addEventListener('click', () => store.change(ask.kind, entry.id, { star: !entry.star }).catch((error) => console.error('[ATM] Could not star', error)));
    }

    function draw() {
      const entries = store.list(ask.kind);
      filter.tags = filter.tags.filter((tag) => entries.some((entry) => entry.tags.includes(tag)));
      chips.empty();
      for (const tag of library.allTags(entries)) {
        const on = filter.tags.includes(tag);
        const chip = chips.createEl('button', { text: tag, cls: `atm-chip${on ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(on) } });
        chip.addEventListener('click', () => { filter.tags = on ? filter.tags.filter((other) => other !== tag) : [...filter.tags, tag]; draw(); });
      }
      grid.empty();
      if (ask.pick) {
        const none = grid.createDiv({ cls: `atm-tile${ask.picked() === null ? ' is-picked' : ''}` });
        none.createEl('button', { text: words.none, cls: 'atm-tile__face atm-tile__face--none', attr: { type: 'button' } }).addEventListener('click', () => ask.pick(null));
      }
      const shown = library.visible(entries, filter);
      for (const entry of shown) tile(entry);
      if (shown.length === 0) grid.createDiv({ text: words.empty, cls: 'atm-library__empty' });
    }

    search.addEventListener('input', () => { filter.text = search.value; draw(); });
    starred.addEventListener('click', () => {
      filter.starred = !filter.starred;
      starred.toggleClass('is-on', filter.starred);
      starred.setAttribute('aria-pressed', String(filter.starred));
      draw();
    });
    draw();
    return draw;
  }

  return { libraryGrid, EntryDialog };
};

module.exports.frameFacts = frameFacts;
