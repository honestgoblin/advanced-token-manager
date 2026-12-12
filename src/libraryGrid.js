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
   * With `ask.fold` the tags wait behind a "Filter by tag" row, as in the side panel and the studio,
   * since a library soon has more tags than fit above it; without, they show as chips. `ask.view`, where
   * given, is kept by the caller and holds the search, the tags switched on and whether the row is
   * open, so that they outlast the library being drawn anew. Answers a function that draws it again.
   */
  function libraryGrid(app, store, host, ask) {
    const words = WORDS[ask.kind];
    const filter = Object.assign(ask.view || {}, { text: '', tags: [], starred: false, ...(ask.view || {}) });
    host.addClass('atm-library');
    const bar = host.createDiv({ cls: 'atm-library__bar' });
    const search = bar.createEl('input', { attr: { type: 'search', placeholder: `Search ${words.one}s`, 'aria-label': `Search ${words.one}s` } });
    search.value = filter.text;
    const starred = bar.createEl('button', { text: '★ Favourites', cls: `atm-chip${filter.starred ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(filter.starred) } });
    bar.createEl('button', { text: words.add, attr: { type: 'button' } }).addEventListener('click', () => new EntryDialog(app, store, ask.kind, null).open());
    const chips = host.createDiv({ cls: ask.fold ? 'atm-tokens__filter' : 'atm-library__tags' });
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

    /** The filter by tag as one row that says what it is and what is switched on, with the tags behind it. */
    function drawFilter(entries, tags, toggle) {
      if (tags.length === 0) return;
      const open = filter.open === true;
      const on = filter.tags.length;
      const row = chips.createDiv({ cls: 'atm-tokens__filterbar' });
      const head = row.createEl('button', { cls: `atm-tokens__filterhead${on > 0 ? ' is-on' : ''}`, attr: { type: 'button', 'aria-expanded': String(open), 'aria-label': `Filter by tag, ${on === 0 ? 'none switched on' : `${on} switched on`}` } });
      head.createSpan({ text: `${open ? '▾' : '▸'} Filter by tag` });
      head.createSpan({ text: on === 0 ? `${tags.length} tag${tags.length === 1 ? '' : 's'}` : `${on} on: ${filter.tags.join(', ')}`, cls: 'atm-tokens__filterstate' });
      head.addEventListener('click', () => { filter.open = !open; draw(); });
      if (on > 0) row.createEl('button', { text: 'Clear', cls: 'atm-tokens__filterclear', attr: { type: 'button', 'aria-label': 'Clear the filter by tag' } }).addEventListener('click', () => { filter.tags = []; draw(); });
      if (!open) return;
      chips.createEl('p', { text: `Click a tag to show only the ${words.one}s that carry it. Click a second tag to narrow it further. Click a tag again to switch it off.`, cls: 'atm-tokens__filterhint' });
      const list = chips.createDiv({ cls: 'atm-library__tags' });
      for (const tag of tags) {
        const lit = filter.tags.includes(tag);
        const count = entries.filter((entry) => entry.tags.includes(tag)).length;
        const chip = list.createEl('button', { cls: `atm-chip${lit ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(lit), 'aria-label': `${tag}, ${count} ${words.one}${count === 1 ? '' : 's'}` } });
        chip.createSpan({ text: tag });
        chip.createSpan({ text: String(count), cls: 'atm-tokens__tagcount' });
        chip.addEventListener('click', () => toggle(tag, lit));
      }
    }

    function draw() {
      const entries = store.list(ask.kind);
      filter.tags = filter.tags.filter((tag) => entries.some((entry) => entry.tags.includes(tag)));
      chips.empty();
      const tags = library.allTags(entries);
      const toggle = (tag, on) => { filter.tags = on ? filter.tags.filter((other) => other !== tag) : [...filter.tags, tag]; draw(); };
      if (ask.fold) drawFilter(entries, tags, toggle);
      else {
        for (const tag of tags) {
          const on = filter.tags.includes(tag);
          chips.createEl('button', { text: tag, cls: `atm-chip${on ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(on) } }).addEventListener('click', () => toggle(tag, on));
        }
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
