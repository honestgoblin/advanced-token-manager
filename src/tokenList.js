/*
 * The panel's list of tokens: the ten used last and the folders to start with, a folder's tokens once
 * it is opened, and a search by name, tag or folder that looks through everything below where it
 * stands. A token's row opens it in the studio; its "…" files it in a folder or moves it to another
 * of Atlas' collections, and Atlas' asset manager shows it there. And the picker of all of Atlas'
 * tokens, which is the way in for a token ATM did not make.
 */
const model = require('./tokenModel.js');
const library = require('./libraryModel.js');

const NEW_ONE = '\u0000new';
const MOVING = /\.(webm|mp4)$/i;
/** How long Atlas is given to take in an encounter file written just now, before its card is drawn. */
const TAKE_IN_MS = 1500;
/** The picker draws no more rows than this at once; a search narrows the rest. */
const SHOWN_AT_ONCE = 150;

module.exports = (obsidian) => {
  const { Modal, Menu, Notice, Setting, Component, MarkdownRenderer, setIcon } = obsidian;

  /** Asks for a folder's name; `inside` is the folder it is made in. */
  class FolderDialog extends Modal {
    constructor(app, inside, done) {
      super(app);
      this.inside = inside;
      this.done = done;
      this.name = '';
    }

    onOpen() {
      this.titleEl.setText(this.inside === '' ? 'New folder' : `New folder in ${this.inside}`);
      new Setting(this.contentEl).setName('Name').addText((text) => text.onChange((value) => { this.name = value; }));
      new Setting(this.contentEl).addButton((button) => button.setButtonText('Add folder').setCta().onClick(() => {
        const path = model.folderOf(`${this.inside}/${this.name}`);
        if (path === this.inside) { new Notice('ATM: give the folder a name.'); return; }
        this.close();
        this.done(path);
      }));
    }

    onClose() { this.contentEl.empty(); }
  }

  /** Files one token: its folder in ATM, its collection in Atlas. */
  class TokenDialog extends Modal {
    constructor(app, plugin, recipe) {
      super(app);
      this.plugin = plugin;
      this.recipe = recipe;
      this.folder = recipe.folder;
      this.collection = recipe.collection;
      this.naming = false;
      this.collections = [];
    }

    async onOpen() {
      this.modalEl.addClass('atm-token-dialog');
      this.titleEl.setText(this.recipe.name);
      const { store } = this.plugin;
      this.at = { collection: this.recipe.collection, folder: this.recipe.folder, ...(await store.placeOf(this.recipe)) };
      this.collection = this.at.collection;
      this.folder = this.at.folder;
      this.collections = await store.collections();
      this.draw();
    }

    draw() {
      const host = this.contentEl;
      const { store } = this.plugin;
      host.empty();
      new Setting(host).setName('Folder').setDesc('The token\'s folder here and in Atlas\' asset manager.').addDropdown((dropdown) => {
        dropdown.addOption('', 'No folder');
        for (const path of store.folders) dropdown.addOption(path, path);
        dropdown.addOption(NEW_ONE, 'New folder…');
        dropdown.setValue(this.naming ? NEW_ONE : this.folder).onChange((value) => { this.naming = value === NEW_ONE; this.folder = this.naming ? '' : value; this.draw(); });
      });
      if (this.naming) {
        new Setting(host).setName('New folder\'s name').setDesc('A "/" makes a folder inside another: Monsters/Goblins.').addText((text) => text.setValue(this.folder).onChange((value) => { this.folder = model.folderOf(value); }));
      }
      new Setting(host).setName('Collection').setDesc('The collection in Atlas\' asset manager. Tokens already on maps stay as they are.').addDropdown((dropdown) => {
        for (const name of this.collections) dropdown.addOption(name, name);
        dropdown.setValue(this.collection).onChange((value) => { this.collection = value; });
      });
      new Setting(host)
        .addButton((button) => button.setButtonText('Forget').setTooltip('Takes the token off this list. It stays in Atlas, and can no longer be edited here.').onClick(async () => { await store.forget(this.recipe.tokenId); this.close(); }))
        .addButton((button) => button.setButtonText('Edit in the studio').onClick(() => { this.close(); this.plugin.openStudio({ recipe: this.recipe }); }))
        .addButton((button) => button.setButtonText('Save').setCta().onClick(() => this.save()));
    }

    async save() {
      const { store } = this.plugin;
      const id = this.recipe.tokenId;
      try {
        if (this.collection !== this.at.collection || this.folder !== this.at.folder) await store.place(id, { collection: this.collection, folder: this.folder });
        this.close();
      } catch (error) {
        console.error('[ATM] Could not move the token', error);
        new Notice('ATM: the token could not be moved, see the console.');
      }
    }

    onClose() { this.contentEl.empty(); }
  }

  /**
   * Atlas' tokens, to open one in the studio. A token ATM made has a recipe and is edited; any other
   * is only its finished picture, which can get a ring or be replaced. `only` is one token's id, where
   * the user came from that token's file.
   */
  class AtlasTokens extends Modal {
    constructor(app, plugin, only) {
      super(app);
      this.plugin = plugin;
      this.only = only || null;
      this.text = '';
      this.tokens = [];
    }

    async onOpen() {
      this.modalEl.addClass('atm-atlas-tokens');
      this.titleEl.setText('Edit existing Atlas Tokens');
      this.contentEl.createEl('p', { text: 'Every token in your Atlas collections. A token made in ATM can be edited. Of any other, Atlas keeps only the finished picture, so there is nothing to edit: add a ring around that picture, or replace its art. The token keeps its name, its collection and its place on your maps.', cls: 'atm-studio__hint' });
      if (!this.only) {
        const search = this.contentEl.createEl('input', { attr: { type: 'search', placeholder: 'Search Atlas tokens', 'aria-label': 'Search Atlas tokens by name, tag or collection' } });
        search.addEventListener('input', () => { this.text = search.value; this.draw(); });
      }
      this.list = this.contentEl.createDiv({ cls: 'atm-tokens' });
      if (!this.only) {
        this.contentEl.createEl('button', { text: 'Convert art to WebP…', attr: { type: 'button', title: 'Makes a collection\'s PNG and JPEG token pictures smaller.' } })
          .addEventListener('click', () => { this.close(); this.plugin.openConvert(); });
      }
      try {
        this.tokens = (await this.plugin.store.atlasTokens()).filter((token) => !this.only || token.id === this.only);
      } catch (error) {
        console.error('[ATM] Could not read Atlas\' tokens', error);
        new Notice('ATM: Atlas\' tokens could not be read, see the console.');
      }
      this.draw();
    }

    draw() {
      const { app, plugin } = this;
      const text = this.text.trim().toLowerCase();
      const found = this.tokens.filter((token) => text === '' || [token.name, token.collection, ...token.tags].some((word) => word.toLowerCase().includes(text)));
      this.list.empty();
      if (found.length === 0) { this.list.createEl('p', { text: this.tokens.length === 0 ? 'No token is in your Atlas collections yet.' : 'No token matches.', cls: 'atm-studio__hint' }); return; }
      const box = this.list.createDiv({ cls: 'atm-panel__tokens' });
      for (const token of found.slice(0, SHOWN_AT_ONCE)) {
        const row = box.createDiv({ cls: 'atm-tokens__row atm-atlas-tokens__row', attr: { 'data-token': token.id } });
        const face = row.createDiv({ cls: 'atm-panel__token' });
        if (MOVING.test(token.imagePath)) face.createDiv({ text: '▶', cls: 'atm-panel__moving' });
        else face.createEl('img', { attr: { src: app.vault.adapter.getResourcePath(token.imagePath), alt: '', loading: 'lazy' } });
        const words = face.createDiv();
        words.createDiv({ text: token.name });
        words.createDiv({ text: [token.collection, token.made ? 'made in ATM' : null].filter(Boolean).join(' · '), cls: 'atm-studio__state' });
        const open = (start) => { this.close(); plugin.openStudio(start); };
        const button = (label, tip, start) => {
          const made = row.createEl('button', { text: label, attr: { type: 'button', title: tip, 'aria-label': `${label}: ${token.name}` } });
          made.addEventListener('click', () => open(start()));
        };
        if (token.made) {
          button('Edit in ATM', 'Opens the token\'s recipe in the studio.', () => ({ recipe: plugin.store.recipes[token.id] }));
        } else {
          button('Add a ring in ATM', 'Puts a frame from your library around the picture Atlas keeps.', () => ({ token, art: 'keep' }));
          button('Replace art in ATM', 'Gives the token a new picture, made in the studio.', () => ({ token, art: 'replace' }));
        }
      }
      if (found.length > SHOWN_AT_ONCE) this.list.createEl('p', { text: `Showing ${SHOWN_AT_ONCE} of ${found.length}. Search to narrow the list.`, cls: 'atm-studio__hint' });
    }

    onClose() { this.contentEl.empty(); }
  }

  /**
   * Draws the tokens into `host`. `view` is kept by the caller across redraws: `{ text, tags, folder }`.
   */
  function tokenList(app, plugin, host, view) {
    const { store } = plugin;
    const recipes = Object.values(store.recipes);
    if (recipes.length === 0) {
      host.createEl('p', { text: 'Tokens you make in the studio are listed here, to edit them later. Drop a picture on this panel to start one, or open a token Atlas already has with "Edit existing Atlas Tokens".', cls: 'atm-studio__hint' });
      return;
    }
    const bar = host.createDiv({ cls: 'atm-library__bar' });
    const search = bar.createEl('input', { attr: { type: 'search', placeholder: 'Search tokens', 'aria-label': 'Search tokens by name, tag or folder' } });
    search.value = view.text;
    const filter = host.createDiv({ cls: 'atm-tokens__filter' });
    const body = host.createDiv({ cls: 'atm-tokens' });

    const open = (folder) => { view.folder = folder; draw(); };

    /**
     * Atlas' own card of the token's one-token encounter, under the token's row: its "Place on map"
     * puts the token in the user's hand, to set down on the open map. Atlas draws the card and
     * places the token; ATM only writes the file and embeds it, as a note would.
     */
    function placeCard(list, recipe) {
      const box = list.createDiv({ cls: 'atm-tokens__place' });
      const note = box.createEl('p', { text: 'Getting the token ready for Atlas…', cls: 'atm-studio__hint' });
      const card = box.createDiv({ cls: 'atm-tokens__placecard' });
      const mine = new Component();
      mine.load();
      view.card = mine;
      store.placeFile(recipe).then(async ({ path, fresh }) => {
        if (fresh) await new Promise((done) => window.setTimeout(done, TAKE_IN_MS));
        if (view.card !== mine) return;
        await MarkdownRenderer.render(app, `![[${path}]]`, card, '', mine);
        note.setText('Click "Place on map", then click the open map.');
      }).catch((error) => {
        console.error('[ATM] Could not prepare a token to place', error);
        if (view.card === mine) note.setText('This token could not be made ready to place. See the console.');
      });
    }

    function row(list, recipe, where) {
      const item = list.createDiv({ cls: 'atm-tokens__row' });
      const edit = item.createEl('button', { cls: 'atm-panel__token', attr: { type: 'button', 'aria-label': `Edit ${recipe.name}` } });
      const file = app.vault.getAbstractFileByPath(recipe.imagePath);
      if (MOVING.test(recipe.imagePath)) edit.createDiv({ text: '▶', cls: 'atm-panel__moving' });
      else edit.createEl('img', { attr: { src: `${app.vault.adapter.getResourcePath(recipe.imagePath)}&atm=${file && file.stat ? file.stat.mtime : 0}`, alt: '', loading: 'lazy' } });
      const words = edit.createDiv();
      words.createDiv({ text: recipe.name });
      words.createDiv({ text: where(recipe), cls: 'atm-studio__state' });
      edit.addEventListener('click', async () => { await store.touch(recipe.tokenId); plugin.openStudio({ recipe: store.recipes[recipe.tokenId] }); });
      const organise = () => new TokenDialog(app, plugin, recipe).open();
      const placing = view.placing === recipe.tokenId;
      const togglePlace = () => { view.placing = placing ? null : recipe.tokenId; draw(); };
      const place = item.createEl('button', { cls: `atm-tokens__more${placing ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(placing), 'aria-label': `Place ${recipe.name} on the map` } });
      if (setIcon) setIcon(place, 'map-pin');
      else place.setText('⌖');
      place.addEventListener('click', togglePlace);
      item.createEl('button', { text: '…', cls: 'atm-tokens__more', attr: { type: 'button', 'aria-label': `Folder and collection of ${recipe.name}` } }).addEventListener('click', organise);
      item.addEventListener('contextmenu', (event) => {
        const menu = new Menu();
        menu.addItem((entry) => entry.setTitle('Edit in the studio').setIcon('pencil').onClick(() => edit.click()));
        menu.addItem((entry) => entry.setTitle('Place on the map').setIcon('map-pin').onClick(togglePlace));
        menu.addItem((entry) => entry.setTitle('Folder and collection…').setIcon('folder').onClick(organise));
        menu.showAtMouseEvent(event);
      });
      // A token listed twice, under "Recent" and in its folder, shows its card once
      if (placing && !view.card) placeCard(list, recipe);
    }

    function rows(title, list, where, empty) {
      if (list.length === 0 && !empty) return;
      body.createEl('h4', { text: title, cls: 'atm-tokens__title' });
      if (list.length === 0) { body.createEl('p', { text: empty, cls: 'atm-studio__hint' }); return; }
      const box = body.createDiv({ cls: 'atm-panel__tokens' });
      for (const recipe of list) row(box, recipe, where);
    }

    /**
     * A part of the list behind one row that reads as a folder does, with a number, to open and close.
     * `key` names where `view` keeps whether it is open; until the user has clicked it, it is as `open`
     * says. `fill(box)` draws what it holds. Answers nothing.
     */
    function section(key, title, count, one, open, fill) {
      const shown = typeof view[key] === 'boolean' ? view[key] : open;
      const box = body.createDiv({ cls: `atm-panel__tokens atm-tokens__fold atm-tokens__${key}` });
      const head = box.createEl('button', { cls: 'atm-panel__token atm-tokens__folder atm-tokens__head', attr: { type: 'button', 'aria-expanded': String(shown), 'aria-label': `${title}, ${count} ${one}${count === 1 ? '' : 's'}` } });
      head.createSpan({ text: `${shown ? '▾' : '▸'} ${title}` });
      head.createSpan({ text: String(count), cls: 'atm-studio__state' });
      head.addEventListener('click', () => { view[key] = !shown; draw(); });
      if (shown) fill(box);
    }

    /**
     * A list of tokens as a section. The tokens used last start open. The tokens filed nowhere start
     * closed, so that many loose tokens do not push the rest out of sight.
     */
    function fold(key, title, list, where, open) {
      if (list.length > 0) section(key, title, list.length, 'token', open, (box) => { for (const recipe of list) row(box, recipe, where); });
    }

    /**
     * The folders as a section, with "+ New folder" inside it. At the top it starts closed; inside a
     * folder it starts open, since the folders there are the way further in.
     */
    function folders() {
      const list = model.childFolders(store.folders, recipes, view.folder);
      section('folders', 'Folders', list.length, 'folder', view.folder !== '', (box) => {
        for (const folder of list) {
          const button = box.createEl('button', { cls: 'atm-panel__token atm-tokens__folder', attr: { type: 'button', 'aria-label': `Open folder ${folder.name}` } });
          button.createSpan({ text: folder.name });
          button.createSpan({ text: String(folder.count), cls: 'atm-studio__state' });
          button.addEventListener('click', () => open(folder.path));
        }
        box.createEl('button', { text: '+ New folder', cls: 'atm-panel__token atm-tokens__add', attr: { type: 'button' } })
          .addEventListener('click', () => new FolderDialog(app, view.folder, (path) => store.addFolder(path)).open());
      });
    }

    function crumbs() {
      const trail = body.createDiv({ cls: 'atm-tokens__crumbs' });
      trail.createEl('button', { text: 'All tokens', cls: 'atm-chip', attr: { type: 'button' } }).addEventListener('click', () => open(''));
      for (const path of model.withParents(view.folder)) {
        trail.createSpan({ text: '›' });
        const here = path === view.folder;
        const crumb = trail.createEl('button', { text: path.slice(path.lastIndexOf('/') + 1), cls: `atm-chip${here ? ' is-on' : ''}`, attr: { type: 'button' } });
        if (!here) crumb.addEventListener('click', () => open(path));
      }
    }

    /**
     * The filter by tag, under the search: one row that says what it is and how many tags are switched
     * on, with the tags themselves behind it. They stay out of sight until asked for, since a library
     * of tokens soon has more tags than fit above its list.
     */
    function drawFilter() {
      filter.empty();
      const tags = model.filterTags(recipes);
      const same = (a, b) => a.toLowerCase() === b.toLowerCase();
      view.tags = view.tags.filter((tag) => tags.some((one) => same(one.name, tag)));
      if (tags.length === 0) return;
      const open = view.tagsOpen === true;
      const on = view.tags.length;
      const bar = filter.createDiv({ cls: 'atm-tokens__filterbar' });
      const head = bar.createEl('button', { cls: `atm-tokens__filterhead${on > 0 ? ' is-on' : ''}`, attr: { type: 'button', 'aria-expanded': String(open), 'aria-label': `Filter by tag, ${on === 0 ? 'none switched on' : `${on} switched on`}` } });
      head.createSpan({ text: `${open ? '▾' : '▸'} Filter by tag` });
      head.createSpan({ text: on === 0 ? `${tags.length} tag${tags.length === 1 ? '' : 's'}` : `${on} on: ${view.tags.join(', ')}`, cls: 'atm-tokens__filterstate' });
      head.addEventListener('click', () => { view.tagsOpen = !open; draw(); });
      if (on > 0) bar.createEl('button', { text: 'Clear', cls: 'atm-tokens__filterclear', attr: { type: 'button', 'aria-label': 'Clear the filter by tag' } }).addEventListener('click', () => { view.tags = []; draw(); });
      if (!open) return;
      filter.createEl('p', { text: 'Click a tag to show only the tokens that carry it, in every folder. Click a second tag to narrow it further. Click a tag again to switch it off.', cls: 'atm-tokens__filterhint' });
      const chips = filter.createDiv({ cls: 'atm-library__tags' });
      for (const tag of tags) {
        const lit = view.tags.some((other) => same(other, tag.name));
        const chip = chips.createEl('button', { cls: `atm-chip${lit ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(lit), 'aria-label': `${tag.name}, ${tag.count} token${tag.count === 1 ? '' : 's'}` } });
        chip.createSpan({ text: tag.name });
        chip.createSpan({ text: String(tag.count), cls: 'atm-tokens__tagcount' });
        chip.addEventListener('click', () => { view.tags = lit ? view.tags.filter((other) => !same(other, tag.name)) : [...view.tags, tag.name]; draw(); });
      }
    }

    function draw() {
      if (view.card) view.card.unload();
      view.card = null;
      drawFilter();
      body.empty();
      const searching = view.text.trim() !== '' || view.tags.length > 0;
      const filed = (recipe) => [recipe.folder, recipe.collection].filter(Boolean).join(' · ');
      if (view.folder !== '') crumbs();
      if (searching) {
        rows(view.folder === '' ? 'Found' : `Found in ${view.folder}`, model.tokensIn(recipes, view), filed, 'No token matches.');
        return;
      }
      if (view.folder === '') fold('recent', 'Recent', model.recent(recipes), filed, true);
      folders();
      const here = model.tokensIn(recipes, view);
      if (view.folder === '') fold('loose', 'Not in a folder', here, (recipe) => recipe.collection, false);
      else rows('Tokens', here, (recipe) => recipe.collection, 'No token is filed here yet. Use a token\'s "…" to file it.');
    }

    search.addEventListener('input', () => { view.text = search.value; draw(); });
    draw();
  }

  return { tokenList, TokenDialog, FolderDialog, AtlasTokens };
};
