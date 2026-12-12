/*
 * Bulk token creation: a folder of character portraits made into tokens in one go. The user chooses a folder on the computer and a
 * template, and sees each picture as the token it becomes, with a name and tags to it. A row can be
 * opened in the studio to move its art or give it a cutout, and saved alone; "Save all and close"
 * saves the rest. Every token is made as the studio makes one (`studio.js` `load` and `keep`), so
 * each can be opened from the token panel later and changed. What a row starts with is in
 * `intakeModel.js`.
 */
const intake = require('./intakeModel.js');
const atlas = require('./atlasFiles.js');
const compose = require('./compose.js');
const { newRecipe } = require('./recipe.js');
const { SIZES } = require('./studioSteps.js');
const { askFolder } = require('./folderIntake.js');

/** The side of a row's picture of its token, drawn at twice the size it shows at. */
const PREVIEW = 160;
const counted = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** A picture drawn whole into a square of its own, as a row shows it. */
function fitted(picture) {
  const { canvas, context } = compose.canvasOf(PREVIEW, PREVIEW);
  const scale = Math.min(PREVIEW / picture.width, PREVIEW / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  context.drawImage(picture, (PREVIEW - width) / 2, (PREVIEW - height) / 2, width, height);
  return canvas;
}

module.exports = (obsidian, Studio) => {
  const { Modal, Setting, Notice } = obsidian;

  class TokenIntake extends Modal {
    constructor(app, store, files) {
      super(app);
      this.store = store;
      this.files = new Map(files.map((file) => [file.webkitRelativePath || file.name, file]));
      const { rows, more, moving } = intake.tokenRowsOf([...this.files.keys()].map((path) => ({ path })));
      Object.assign(this, { rows, more, moving });
      this.template = store.template(store.lastTemplate) ? store.lastTemplate : '';
      this.collection = '';
      this.collections = [];
      this.atlasTags = new Map();
      this.folder = '';
      this.size = 1;
      this.forAll = '';
      this.useFolders = rows.some((row) => row.folders.length > 0);
      this.keepFolders = false;
      this.busy = false;
      /** Counts the times the rows' pictures were asked for anew: a drawing begun for an older look is dropped. */
      this.turn = 0;
      /** Reads a template's look as the studio does; never opened. */
      this.looks = new Studio(app, store, {});
    }

    async onOpen() {
      this.modalEl.addClass('atm-pack');
      this.modalEl.addClass('atm-intake');
      this.titleEl.setText('Make bulk tokens');
      const host = this.contentEl;
      host.empty();
      if (this.rows.length === 0) {
        host.createEl('p', { text: this.moving > 0 ? 'That folder holds only moving pictures (GIF, WebM, MP4). Make those one at a time with "Make a new token".' : 'That folder holds no portrait ATM reads: no PNG, WebP or JPG picture.' });
        return;
      }
      this.collections = await this.store.collections();
      this.atlasTags = new Map(await Promise.all(this.collections.map(async (name) => [name, await this.store.tokenTags(name)])));
      // As in the studio: without a collection in Atlas yet, the tokens start its first one
      if (this.collections.length === 0) this.collections = ['Default'];
      this.collection = this.collections.includes(this.store.lastCollection) ? this.store.lastCollection : this.collections[0];

      host.createEl('p', { text: 'Every ticked portrait of the folder becomes a token with the look chosen here, under the name and tags it has in the list. "Edit" opens one in the studio to move its art, take off its background or give it a cutout before it is saved. Nothing has to be right now: every token can be opened from the token panel later and changed.', cls: 'atm-pack__lead' });
      const left = [this.more > 0 ? `The folder holds ${counted(this.more, 'more picture')} than ATM takes in one go (${intake.MOST}): save these, then choose the folder again for the rest.` : '', this.moving > 0 ? `${counted(this.moving, 'moving picture')} (GIF, WebM, MP4) ${this.moving === 1 ? 'is' : 'are'} left out: make ${this.moving === 1 ? 'it' : 'those'} one at a time with "Make a new token".` : ''].filter((note) => note !== '');
      if (left.length > 0) host.createEl('p', { text: left.join(' '), cls: 'atm-pack__lead' });

      new Setting(host).setName('Template').setDesc(this.store.templates.length === 0 ? 'You have no template yet, so each token is its whole picture. Save one from the studio\'s Finish step, under "Template options", to give many tokens a frame and backdrop at once.' : 'The frame, its colour and the backdrop every token gets. A row you edited keeps the look you gave it.').addDropdown((dropdown) => {
        dropdown.addOption('', 'No template: the whole picture');
        for (const template of this.store.templates) dropdown.addOption(template.id, template.name);
        dropdown.setValue(this.template).onChange((value) => { this.template = value; this.picture(); });
      });
      new Setting(host).setName('Add to collection').addDropdown((dropdown) => {
        for (const name of this.collections) dropdown.addOption(name, name);
        dropdown.setValue(this.collection).onChange((value) => { this.collection = value; this.drawTags(); this.drawRows(); });
      });
      new Setting(host).setName('Folder').setDesc('The tokens\' folder here and in Atlas\' asset manager.').addDropdown((dropdown) => {
        dropdown.addOption('', 'No folder');
        for (const path of this.store.folders) dropdown.addOption(path, path);
        dropdown.setValue(this.folder).onChange((value) => { this.folder = value; });
      });
      if (this.useFolders) new Setting(host).setName('Keep the folders').setDesc('A picture in a folder inside the chosen one goes into a token folder of that name, below the folder above.').addToggle((toggle) => toggle.setValue(this.keepFolders).onChange((value) => { this.keepFolders = value; }));
      new Setting(host).setName('Size').addDropdown((dropdown) => {
        for (const [value, label] of SIZES) dropdown.addOption(value, label);
        dropdown.setValue('1').onChange((value) => { this.size = Number(value); });
      });
      this.tagsRow = new Setting(host).setName('Tags for all').addText((text) => { this.tagsField = text; text.setValue(this.forAll).onChange((value) => { this.forAll = value; this.markTags(); }); });
      this.tagChips = host.createDiv({ cls: 'atm-library__tags atm-studio__tags', attr: { role: 'group', 'aria-label': 'Atlas\' tags in this collection' } });
      if (this.useFolders) new Setting(host).setName('Use folder names as tags').setDesc('A picture in a folder inside the chosen one gets that folder\'s name as a tag.').addToggle((toggle) => toggle.setValue(true).onChange((value) => { this.useFolders = value; this.drawRows(); }));

      const bar = host.createDiv({ cls: 'atm-library__bar' });
      bar.createEl('button', { text: 'Tick all', attr: { type: 'button' } }).addEventListener('click', () => this.all(true));
      bar.createEl('button', { text: 'Tick none', attr: { type: 'button' } }).addEventListener('click', () => this.all(false));
      this.list = host.createDiv({ cls: 'atm-intake__rows' });
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      this.count = foot.createSpan({ cls: 'atm-pack__count' });
      const buttons = foot.createDiv({ cls: 'atm-intake__go' });
      buttons.createEl('button', { text: 'Close', attr: { type: 'button' } }).addEventListener('click', () => this.close());
      this.go = buttons.createEl('button', { text: 'Save all and close', cls: 'mod-cta', attr: { type: 'button' } });
      this.go.addEventListener('click', () => this.saveAll());
      // A saved token changed in the studio shows its new picture here
      this.off = this.store.onChange(() => this.follow());
      this.drawTags();
      this.drawRows();
      this.picture();
    }

    onClose() {
      this.turn += 1;
      if (this.off) this.off();
      this.looks.release();
    }

    all(on) {
      for (const row of this.rows) if (!row.kept && !row.broken) row.on = on;
      this.drawRows();
    }

    /** The collection's tags in Atlas as chips under "Tags for all", to switch on and off. */
    drawTags() {
      const registered = this.atlasTags.get(this.collection) || [];
      this.tagsRow.setDesc(registered.length === 0 ? 'Added to every token, with commas between them: goblinoid, forest.' : 'Added to every token. Choose from the collection\'s tags in Atlas, or type tags with commas between them.');
      this.tagChips.empty();
      this.chips = new Map();
      for (const name of registered) {
        const chip = this.tagChips.createEl('button', { text: name, cls: 'atm-chip', attr: { type: 'button' } });
        chip.addEventListener('click', () => { this.forAll = atlas.toggleTag(this.forAll, name).join(', '); this.tagsField.setValue(this.forAll); this.markTags(); });
        this.chips.set(name, chip);
      }
      this.markTags();
    }

    markTags() {
      const carried = atlas.tagsOf(this.forAll);
      for (const [name, chip] of this.chips) {
        const on = carried.some((tag) => atlas.isTag(tag, name));
        chip.classList.toggle('is-on', on);
        chip.setAttribute('aria-pressed', String(on));
      }
    }

    /**
     * What a row's token is made with, laid over the recipe its picture starts with. A row the user
     * edited keeps the recipe the studio handed back, under the name and tags its fields have now.
     */
    draftOf(row) {
      const name = row.name.trim() || intake.nameOf(row.path);
      if (row.edited) return { ...row.edited, name, tags: atlas.tagsOf(row.tags) };
      const blank = newRecipe();
      const look = { template: '', frame: null, backdrop: null, ...this.looks.templateLook(this.template) };
      return { ...look, name, tags: intake.tokenTags(row, this.forAll, this.useFolders), size: this.size, playerCharacter: false, collection: this.collection, folder: intake.tokenFolder(this.folder, row, this.keepFolders), art: blank.art, cutout: null, removeBackground: null };
    }

    /** A studio that holds the row's picture and recipe and is never opened: it draws and saves the token. */
    async makerOf(row) {
      const file = this.files.get(row.path);
      const maker = new Studio(this.app, this.store, {});
      await maker.load(await file.arrayBuffer(), file.name, this.draftOf(row));
      return maker;
    }

    /** Draws the rows' tokens, one after another so that the window stays quick; `only` draws one row's. */
    async picture(only) {
      const turn = only ? this.turn : ++this.turn;
      for (const row of only ? [only] : this.rows) {
        if (row.kept || row.broken || (!only && row.edited && row.shown)) continue;
        let maker = null;
        try {
          maker = await this.makerOf(row);
          const made = await maker.compose(PREVIEW);
          if (turn !== this.turn) return;
          row.shown = fitted(made.canvas);
        } catch (error) {
          console.warn('[ATM] Left out of the folder, not a picture:', row.path, error);
          row.broken = true;
          row.on = false;
        } finally {
          if (maker) maker.release();
        }
        if (turn !== this.turn) return;
        this.drawRow(row);
        this.drawCount();
        await new Promise((resolve) => { setTimeout(resolve, 0); });
      }
    }

    drawRows() {
      this.list.empty();
      for (const row of this.rows) { row.line = null; this.drawRow(row); }
      this.drawCount();
    }

    /** Whether ATM already keeps a token of this name in the collection chosen. */
    named(row) {
      const name = (row.name.trim() || intake.nameOf(row.path)).toLowerCase();
      return Object.values(this.store.recipes).some((recipe) => recipe.collection === this.collection && recipe.name.toLowerCase() === name);
    }

    stateOf(row) {
      if (row.kept) return 'Saved. "Edit" opens it in the studio.';
      if (row.broken) return 'This file could not be read as a picture.';
      return [row.edited ? 'Edited: keeps its own look.' : '', this.named(row) ? 'A token of this name is in the collection already.' : ''].filter((note) => note !== '').join(' ');
    }

    drawRow(row) {
      const line = this.list.createDiv({ cls: `atm-intake__row${row.on || row.kept ? '' : ' is-off'}${row.kept ? ' is-saved' : ''}`, attr: { 'data-path': row.path } });
      // Drawn again, a row takes the place it had
      if (row.line) row.line.replaceWith(line);
      row.line = line;
      const fixed = Boolean(row.kept) || row.broken;
      const tick = line.createEl('input', { attr: { type: 'checkbox', 'aria-label': `Add ${row.path}` } });
      tick.checked = row.kept ? true : row.on;
      tick.disabled = fixed;
      tick.addEventListener('change', () => { row.on = tick.checked; line.toggleClass('is-off', !row.on); this.drawCount(); });
      const shown = line.createDiv({ cls: 'atm-intake__shown' });
      if (row.kept) {
        const file = this.app.vault.getAbstractFileByPath(row.kept.imagePath);
        shown.createEl('img', { attr: { src: `${this.app.vault.adapter.getResourcePath(row.kept.imagePath)}&atm=${file && file.stat ? file.stat.mtime : 0}`, alt: '' } });
      } else if (row.shown) shown.appendChild(row.shown);
      const facts = line.createDiv({ cls: 'atm-intake__facts' });
      facts.createDiv({ text: row.path.split('/').pop(), cls: 'atm-intake__file', attr: { title: row.path } });
      const name = facts.createEl('input', { attr: { type: 'text', placeholder: 'Name', 'aria-label': `Name of ${row.path}` } });
      name.value = row.kept ? row.kept.name : row.name;
      const tags = facts.createEl('input', { attr: { type: 'text', placeholder: !row.edited && this.useFolders && row.folders.length > 0 ? `Tags, besides: ${row.folders.join(', ')}` : 'Tags, with commas between them', 'aria-label': `Tags of ${row.path}` } });
      tags.value = row.kept ? row.kept.tags.join(', ') : row.tags;
      name.disabled = fixed;
      tags.disabled = fixed;
      const state = facts.createDiv({ text: this.stateOf(row), cls: 'atm-intake__state' });
      name.addEventListener('input', () => { row.name = name.value; state.setText(this.stateOf(row)); });
      tags.addEventListener('input', () => { row.tags = tags.value; });
      const act = line.createDiv({ cls: 'atm-intake__act' });
      const edit = act.createEl('button', { text: 'Edit', attr: { type: 'button', 'aria-label': `Edit ${row.path}` } });
      edit.disabled = row.broken || this.busy;
      edit.addEventListener('click', () => this.edit(row));
      const save = act.createEl('button', { text: row.kept ? 'Saved' : 'Save', attr: { type: 'button', 'aria-label': `Save ${row.path}` } });
      save.disabled = fixed || this.busy;
      save.addEventListener('click', () => this.saveOne(row));
    }

    drawCount() {
      const saved = this.rows.filter((row) => row.kept).length;
      const waiting = this.rows.filter((row) => row.on && !row.kept && !row.broken).length;
      this.count.setText([waiting === 0 ? 'Nothing left to save.' : `${counted(waiting, 'token')} to save.`, saved > 0 ? `${saved} saved.` : ''].filter((note) => note !== '').join(' '));
      this.go.setText(waiting === 0 ? 'Close' : 'Save all and close');
      this.go.disabled = this.busy;
    }

    /**
     * Opens a row in the studio. One not saved yet comes back as a recipe, kept on the row until it is
     * saved; a saved one is the token itself, changed as any token is.
     */
    edit(row) {
      if (row.kept) { new Studio(this.app, this.store, { recipe: this.store.recipes[row.kept.tokenId] || row.kept }).open(); return; }
      new Studio(this.app, this.store, {
        file: this.files.get(row.path),
        draft: this.draftOf(row),
        done: (recipe) => {
          row.edited = recipe;
          row.name = recipe.name;
          row.tags = recipe.tags.join(', ');
          row.on = true;
          row.shown = null;
          this.drawRow(row);
          this.picture(row);
        },
      }).open();
    }

    async save(row) {
      const maker = await this.makerOf(row);
      try {
        row.kept = await maker.keep();
      } finally {
        maker.release();
      }
    }

    async saveOne(row) {
      if (this.busy) return;
      this.busy = true;
      try {
        await this.save(row);
      } catch (error) {
        console.error('[ATM] Could not make the token', row.path, error);
        new Notice(`ATM: "${row.name}" could not be made, see the console.`);
      }
      this.busy = false;
      this.drawRows();
    }

    /** Saves every ticked row that is not saved yet, and closes when all of them are. */
    async saveAll() {
      const waiting = this.rows.filter((row) => row.on && !row.kept && !row.broken);
      if (waiting.length === 0) { this.close(); return; }
      if (this.busy) return;
      this.busy = true;
      this.turn += 1;
      this.drawRows();
      const failed = [];
      await this.store.batch(async () => {
        for (const [at, row] of waiting.entries()) {
          this.count.setText(`Saving ${at + 1} of ${waiting.length}…`);
          try {
            await this.save(row);
          } catch (error) {
            console.error('[ATM] Could not make the token', row.path, error);
            failed.push(row.name);
          }
        }
      });
      this.busy = false;
      const saved = waiting.length - failed.length;
      const places = [...new Set(waiting.filter((row) => row.kept).map((row) => row.kept.collection))];
      new Notice(`ATM: added ${counted(saved, 'token')}${places.length === 1 ? ` to the collection "${places[0]}"` : ''}.${failed.length > 0 ? ` Not made, see the console: ${failed.join(', ')}.` : ' Open any of them from the token panel to change it.'}`, failed.length > 0 ? 0 : 8000);
      if (failed.length === 0) this.close();
      else this.drawRows();
    }

    /** Takes over what the store now holds of the saved rows' tokens. */
    follow() {
      if (this.busy || !this.list) return;
      for (const row of this.rows) {
        const now = row.kept ? this.store.recipes[row.kept.tokenId] : null;
        if (now && now !== row.kept) { row.kept = now; this.drawRow(row); }
      }
    }
  }

  /** Asks for a folder on the computer and opens the review of its pictures as tokens. */
  function chooseTokenFolder(app, store, host) {
    askFolder(host, (files) => new TokenIntake(app, store, files).open());
  }

  return { TokenIntake, chooseTokenFolder };
};
