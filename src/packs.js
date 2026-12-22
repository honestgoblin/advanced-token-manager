/*
 * Packs on screen: a window that makes a pack from the frames, backdrops and tokens the user
 * chooses, and one that shows what a pack file holds, where the user ticks what of it enters ATM. A pack is a
 * zip (`packZip.js`); the older one-file text pack (`packModel.js`) is still read.
 */
const packs = require('./packModel.js');
const zip = require('./packZip.js');
const library = require('./libraryModel.js');
const atlas = require('./atlasFiles.js');

const FOLDER = 'ATM/packs';
const KINDS = [['frame', 'Frames'], ['backdrop', 'Backdrops']];
const PLAYS = /\.(webm|mp4)$/i;
const STILL = ['png', 'jpg', 'webp'];
const counted = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;
/** "1 frame, 2 backdrops and 3 tokens", without the kinds there are none of. */
function listed(parts) {
  const said = parts.filter(([count]) => count > 0).map(([count, one]) => counted(count, one));
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`;
}
const extensionOf = (path) => path.slice(path.lastIndexOf('.') + 1).toLowerCase();

/**
 * Asks where on the computer a file goes and writes it there. Answers the file's name, null when
 * the user backed out, and undefined where this window cannot ask, so that the vault takes the file.
 */
async function saveOutside(name, bytes) {
  if (typeof window.showSaveFilePicker !== 'function') return undefined;
  let handle;
  try {
    handle = await window.showSaveFilePicker({ suggestedName: name, startIn: 'desktop', types: [{ description: 'ATM pack', accept: { 'application/zip': ['.zip'] } }] });
  } catch (error) {
    return error && error.name === 'AbortError' ? null : undefined;
  }
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
  return handle.name;
}

module.exports = (obsidian) => {
  const { Modal, Setting, Notice } = obsidian;

  /**
   * Makes a pack. ATM's own frames are left out: every ATM has them. `chosen` are the keys of what
   * starts out chosen: `frame:<id>`, `backdrop:<id>` or `token:<id>`.
   */
  class PackExport extends Modal {
    constructor(app, store, chosen) {
      super(app);
      this.store = store;
      this.facts = { name: '', author: '', licence: '', notes: '' };
      this.chosen = new Set(chosen || []);
      this.text = '';
      this.tags = [];
    }

    own(kind) {
      return this.store.list(kind).filter((entry) => !entry.builtIn);
    }

    tokens() {
      return Object.values(this.store.recipes).filter((recipe) => recipe.tokenId && recipe.imagePath).sort((a, b) => a.name.localeCompare(b.name));
    }

    /** Whether a frame, backdrop or token passes the search and carries every tag switched on. */
    passes(thing) {
      const text = this.text.trim().toLowerCase();
      const tags = thing.tags.map((tag) => tag.toLowerCase());
      return this.tags.every((tag) => tags.includes(tag)) && (text === '' || thing.name.toLowerCase().includes(text) || tags.some((tag) => tag.includes(text)) || (thing.folder || '').toLowerCase().includes(text));
    }

    /** The frames and backdrops the chosen tokens are made with: they go into the pack with them. */
    needed() {
      const keys = new Set();
      for (const recipe of this.tokens()) {
        if (!this.chosen.has(`token:${recipe.tokenId}`)) continue;
        const frame = recipe.frame ? this.store.entry('frame', recipe.frame.id) : null;
        if (frame && !frame.builtIn) keys.add(`frame:${frame.id}`);
        if (recipe.backdrop && recipe.backdrop.kind === 'image' && this.store.entry('backdrop', recipe.backdrop.id)) keys.add(`backdrop:${recipe.backdrop.id}`);
      }
      return keys;
    }

    onOpen() {
      this.modalEl.addClass('atm-pack');
      this.titleEl.setText('Export a pack');
      const host = this.contentEl;
      host.empty();
      if (KINDS.every(([kind]) => this.own(kind).length === 0) && this.tokens().length === 0) {
        host.createEl('p', { text: 'A pack holds tokens you made in the studio, and frames and backdrops you added yourself. Make or add one first, then come back.' });
        return;
      }
      host.createEl('p', { text: 'Choose the frames, backdrops and tokens to share. The pack is one zip file that anyone with ATM can add. A token goes with the picture it was made from and the frame and backdrop it uses, so that whoever adds it can change it in the studio.', cls: 'atm-pack__lead' });
      const field = (name, key, hint) => new Setting(host).setName(name).setDesc(hint).addText((input) => input.setValue(this.facts[key]).onChange((value) => { this.facts[key] = value; }));
      field('Pack name', 'name', 'Shown to whoever opens the pack, and added to everything in it as a tag.');
      field('Made by', 'author', 'Your name or handle, and the artist if that is someone else.');
      field('Licence', 'licence', 'What others may do with the art, for example "Personal use only" or "CC BY 4.0".');
      field('Notes', 'notes', 'Anything else: a link, a thank-you, what the pack is for.');
      const bar = host.createDiv({ cls: 'atm-library__bar' });
      const search = bar.createEl('input', { attr: { type: 'search', placeholder: 'Search by name or tag', 'aria-label': 'Search by name or tag' } });
      search.addEventListener('input', () => { this.text = search.value; this.drawLists(); });
      bar.createEl('button', { text: 'Choose all shown', attr: { type: 'button' } }).addEventListener('click', () => this.all(true));
      bar.createEl('button', { text: 'Choose none', attr: { type: 'button' } }).addEventListener('click', () => this.all(false));
      this.chips = host.createDiv({ cls: 'atm-library__tags' });
      this.lists = host.createDiv();
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      this.count = foot.createSpan({ cls: 'atm-pack__count' });
      this.go = foot.createEl('button', { text: 'Export pack', cls: 'mod-cta', attr: { type: 'button' } });
      this.go.addEventListener('click', () => this.export());
      this.drawLists();
    }

    all(on) {
      for (const [kind] of KINDS) for (const entry of this.own(kind).filter((one) => this.passes(one))) this.chosen[on ? 'add' : 'delete'](`${kind}:${entry.id}`);
      for (const recipe of this.tokens().filter((one) => this.passes(one))) this.chosen[on ? 'add' : 'delete'](`token:${recipe.tokenId}`);
      this.drawLists();
    }

    drawChips() {
      const everything = [...KINDS.flatMap(([kind]) => this.own(kind)), ...this.tokens()].map((thing) => ({ tags: library.tagsOf(thing.tags) }));
      const tags = library.allTags(everything);
      this.tags = this.tags.filter((tag) => tags.includes(tag));
      this.chips.empty();
      for (const tag of tags) {
        const on = this.tags.includes(tag);
        const chip = this.chips.createEl('button', { text: tag, cls: `atm-chip${on ? ' is-on' : ''}`, attr: { type: 'button', 'aria-pressed': String(on) } });
        chip.addEventListener('click', () => { this.tags = on ? this.tags.filter((other) => other !== tag) : [...this.tags, tag]; this.drawLists(); });
      }
    }

    tile(grid, key, name, title, picture, held) {
      const on = held || this.chosen.has(key);
      const cell = grid.createDiv({ cls: `atm-tile${on ? ' is-picked' : ''}` });
      const face = cell.createEl('button', { cls: 'atm-tile__face', attr: { type: 'button', 'aria-pressed': String(on), 'aria-label': name, title: held ? 'Goes with a token you chose' : title } });
      if (picture) face.createEl('img', { attr: { src: picture, alt: '', loading: 'lazy' } });
      else face.createDiv({ text: '▶', cls: 'atm-panel__moving' });
      face.disabled = held;
      face.addEventListener('click', () => { this.chosen[on ? 'delete' : 'add'](key); this.drawLists(); });
      cell.createDiv({ cls: 'atm-tile__foot' }).createSpan({ text: `${on ? '✓ ' : ''}${name}`, cls: 'atm-tile__name' });
    }

    drawLists() {
      this.drawChips();
      this.lists.empty();
      const needed = this.needed();
      const { adapter } = this.app.vault;
      const tokens = this.tokens().filter((recipe) => this.passes(recipe));
      if (tokens.length > 0) {
        this.lists.createEl('h4', { text: 'Tokens' });
        const grid = this.lists.createDiv({ cls: 'atm-library__grid' });
        for (const recipe of tokens) this.tile(grid, `token:${recipe.tokenId}`, recipe.name, [recipe.folder, ...recipe.tags].filter((part) => part !== '').join(', '), PLAYS.test(recipe.imagePath) ? null : adapter.getResourcePath(recipe.imagePath), false);
      }
      for (const [kind, title] of KINDS) {
        const entries = this.own(kind).filter((entry) => this.passes(entry) || needed.has(`${kind}:${entry.id}`));
        if (entries.length === 0) continue;
        this.lists.createEl('h4', { text: title });
        const grid = this.lists.createDiv({ cls: 'atm-library__grid' });
        for (const entry of library.visible(entries, {})) this.tile(grid, `${kind}:${entry.id}`, entry.name, entry.pack ? `From the pack "${entry.pack}"` : entry.tags.join(', '), this.store.urlOf(kind, entry), needed.has(`${kind}:${entry.id}`));
      }
      if (!this.lists.hasChildNodes()) this.lists.createDiv({ text: 'Nothing matches.', cls: 'atm-library__empty' });
      const keys = new Set([...this.chosen, ...needed]);
      const tokenCount = [...keys].filter((key) => key.startsWith('token:')).length;
      this.count.setText(keys.size === 0 ? 'Nothing chosen yet.' : `${listed([[keys.size - tokenCount, 'picture'], [tokenCount, 'token']])} chosen.`);
    }

    async export() {
      const keys = new Set([...this.chosen, ...this.needed()]);
      const items = [];
      for (const [kind] of KINDS) for (const entry of this.own(kind)) if (keys.has(`${kind}:${entry.id}`)) items.push({ kind, entry });
      const recipes = this.tokens().filter((recipe) => keys.has(`token:${recipe.tokenId}`));
      if (items.length + recipes.length === 0) { new Notice('ATM: choose at least one frame, backdrop or token.'); return; }
      if (this.facts.name.trim() === '') { new Notice('ATM: give the pack a name.'); return; }
      this.go.disabled = true;
      try {
        for (const item of items) item.data = await this.store.bytes(this.store.pathOf(item.kind, item.entry));
        const tokens = [];
        const missing = [];
        for (const recipe of recipes) {
          try {
            tokens.push({ recipe, source: await this.store.bytes(recipe.source), art: await this.store.bytes(recipe.imagePath) });
          } catch (error) {
            console.warn('[ATM] Left out of the pack, a file of it is gone:', recipe.name, error);
            missing.push(recipe.name);
          }
        }
        if (items.length + tokens.length === 0) { new Notice('ATM: the files of the chosen tokens are gone from the vault, so there is nothing to pack.'); this.go.disabled = false; return; }
        const bytes = zip.buildZip(this.facts, items, tokens);
        const name = zip.fileName(this.facts.name);
        const outside = await saveOutside(name, bytes);
        if (outside === null) { this.go.disabled = false; return; }
        const path = `${FOLDER}/${name}`;
        if (outside === undefined) await this.store.write(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        const where = outside === undefined ? `is at ${path} in your vault` : `was saved as ${outside}`;
        const heavy = bytes.length > zip.HEAVY ? ' A pack this large is slow to send and to open: several smaller ones are easier.' : '';
        const gone = missing.length > 0 ? ` Left out, because a file of theirs is gone from the vault: ${missing.join(', ')}.` : '';
        new Notice(`ATM: the pack ${where} (${packs.sizeText(bytes.length)}).${heavy}${gone}`, 10000);
        if (outside === undefined && typeof this.app.showInFolder === 'function') this.app.showInFolder(path);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not export the pack', error);
        new Notice('ATM: the pack could not be written, see the console.');
        this.go.disabled = false;
      }
    }
  }

  /**
   * Shows a pack that was read, and adds what the user leaves ticked of it. Everything ATM does not
   * hold yet starts out ticked; what it holds already cannot be ticked. Each kind (tokens, frames,
   * backdrops) has a field of tags that everything added of that kind gets besides the pack's own.
   */
  class PackImport extends Modal {
    constructor(app, store, pack, left) {
      super(app);
      this.store = store;
      this.pack = pack;
      this.left = left;
      this.urls = [];
      this.collection = '';
      this.atlasTags = new Map();
      /** The items and tokens the user unticked. */
      this.unticked = new Set();
      /** The tags typed for each kind, as typed. */
      this.extra = { token: '', frame: '', backdrop: '' };
      /** What each row shows, by its item or token: `{ line, tick, state }`. */
      this.lines = new Map();
    }

    fresh() {
      return this.pack.items.filter((item) => !packs.has(this.store.list(item.kind), this.pack, item));
    }

    freshTokens() {
      const kept = Object.values(this.store.recipes);
      return this.pack.tokens.filter((token) => !zip.hasToken(kept, this.pack, token));
    }

    /** The new tokens that are ticked; none while there is no collection for them to go into. */
    chosenTokens() {
      return this.collection === '' ? [] : this.newTokens.filter((token) => !this.unticked.has(token));
    }

    /** The new frames and backdrops the ticked tokens are made with: they come along with them. */
    needed() {
      const keys = new Set();
      for (const { look } of this.chosenTokens()) {
        if (look.frame && look.frame.key) keys.add(`frame:${look.frame.key}`);
        if (look.backdrop && look.backdrop.key) keys.add(`backdrop:${look.backdrop.key}`);
      }
      return new Set(this.newItems.filter((item) => item.key && keys.has(`${item.kind}:${item.key}`)));
    }

    /** The new frames and backdrops that are added: the ticked ones, and those a ticked token needs. */
    chosenItems() {
      const needed = this.needed();
      return this.newItems.filter((item) => needed.has(item) || !this.unticked.has(item));
    }

    urlOf(bytes) {
      const url = URL.createObjectURL(new Blob([bytes]));
      this.urls.push(url);
      return url;
    }

    async onOpen() {
      const { pack } = this;
      this.modalEl.addClass('atm-pack');
      this.modalEl.addClass('atm-pack-import');
      this.titleEl.setText(`Import pack: ${pack.name}`);
      const host = this.contentEl;
      host.empty();
      // Nothing is waited for where the pack holds no token: the window is then drawn at once
      let collections = [];
      if (pack.tokens.length > 0) {
        collections = await this.store.collections();
        this.atlasTags = new Map(await Promise.all(collections.map(async (name) => [name, await this.store.tokenTags(name)])));
      }
      this.collection = collections.includes(this.store.lastCollection) ? this.store.lastCollection : (collections[0] || '');
      this.newItems = this.fresh();
      this.newTokens = this.freshTokens();
      const facts = host.createEl('dl', { cls: 'atm-pack__facts' });
      for (const [label, value] of [['Made by', pack.author], ['Licence', pack.licence], ['Notes', pack.notes]]) {
        if (value === '') continue;
        facts.createEl('dt', { text: label });
        facts.createEl('dd', { text: value });
      }
      if (pack.licence === '') host.createEl('p', { text: 'This pack states no licence. Ask its maker what you may do with the art.', cls: 'atm-pack__lead' });
      if (this.newItems.length + this.newTokens.length > 0) host.createEl('p', { text: 'Everything you do not have yet is ticked. Untick what you do not want, and give the tokens, frames and backdrops tags of your own if you like: each kind has its own.', cls: 'atm-pack__lead' });
      if (pack.tokens.length > 0) {
        const rows = this.section(host, 'token', 'Tokens', pack.tokens, this.newTokens, () => {
          if (collections.length === 0) host.createEl('p', { text: 'Atlas has no collection yet, and a token needs one to go into. Make a collection in Atlas, then open this pack again for its tokens. Its frames and backdrops can be added now.', cls: 'atm-pack__lead' });
          else if (this.newTokens.length > 0) new Setting(host).setName('Collection').setDesc('The Atlas collection the tokens go into, each in the folder the pack names for it.').addDropdown((dropdown) => {
            for (const name of collections) dropdown.addOption(name, name);
            dropdown.setValue(this.collection).onChange((value) => { this.collection = value; this.drawTags(); });
          });
        });
        for (const token of pack.tokens) this.row(rows, token, PLAYS.test(`.${token.finished.extension}`) ? null : token.finished.bytes, [token.folder, ...token.tags]);
      }
      for (const [kind, title] of KINDS) {
        const items = pack.items.filter((item) => item.kind === kind);
        if (items.length === 0) continue;
        const rows = this.section(host, kind, title, items, this.newItems.filter((item) => item.kind === kind));
        for (const item of items) this.row(rows, item, item.bytes, item.tags);
      }
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      this.count = foot.createSpan({ cls: 'atm-pack__count' });
      this.go = foot.createEl('button', { cls: 'mod-cta', attr: { type: 'button' } });
      this.go.addEventListener('click', () => { this.go.disabled = true; this.add(); });
      this.drawTags();
      this.mark();
    }

    /**
     * One kind's part of the window: its heading, what `above` puts under it, its tags and its
     * buttons to tick all or none where something of it is new, and the list its rows go into.
     */
    section(host, kind, title, all, fresh, above) {
      const one = title.toLowerCase();
      host.createEl('h4', { text: `${title} (${all.length})` });
      if (above) above();
      if (fresh.length > 0 && (kind !== 'token' || this.collection !== '')) {
        const setting = new Setting(host).setName(`Tags for ${one}`).setDesc(`Added to every one of the ${one} you add, besides the tags the pack gives it and the pack's name. Put commas between them.`).addText((text) => {
          if (kind === 'token') this.tagsField = text;
          text.setValue(this.extra[kind]).onChange((value) => { this.extra[kind] = value; if (kind === 'token') this.markTags(); });
        });
        if (kind === 'token') {
          this.tagsRow = setting;
          this.tagChips = host.createDiv({ cls: 'atm-library__tags atm-studio__tags', attr: { role: 'group', 'aria-label': 'Atlas\' tags in this collection' } });
        }
        const bar = host.createDiv({ cls: 'atm-library__bar' });
        const tick = (on) => { for (const thing of fresh) this.unticked[on ? 'delete' : 'add'](thing); this.mark(); };
        bar.createEl('button', { text: 'Tick all', attr: { type: 'button', 'aria-label': `Tick all ${one}` } }).addEventListener('click', () => tick(true));
        bar.createEl('button', { text: 'Tick none', attr: { type: 'button', 'aria-label': `Tick no ${one}` } }).addEventListener('click', () => tick(false));
      }
      return host.createDiv({ cls: 'atm-intake__rows atm-pack__rows' });
    }

    /** A row of the review: a tick, the picture (none for a moving one), the name and the pack's tags for it. */
    row(rows, thing, bytes, tags) {
      const line = rows.createDiv({ cls: 'atm-intake__row' });
      const tick = line.createEl('input', { attr: { type: 'checkbox', 'aria-label': `Add ${thing.name}` } });
      tick.addEventListener('change', () => { this.unticked[tick.checked ? 'delete' : 'add'](thing); this.mark(); });
      const shown = line.createDiv({ cls: 'atm-intake__shown' });
      if (bytes) shown.createEl('img', { attr: { src: this.urlOf(bytes), alt: '', loading: 'lazy' } });
      else shown.createDiv({ text: '▶', cls: 'atm-panel__moving' });
      const facts = line.createDiv({ cls: 'atm-pack__about' });
      facts.createDiv({ text: thing.name, cls: 'atm-pack__name', attr: { title: thing.name } });
      const said = tags.filter((part) => part !== '').join(', ');
      if (said !== '') facts.createDiv({ text: said, cls: 'atm-intake__file', attr: { title: said } });
      const state = facts.createDiv({ cls: 'atm-intake__state' });
      this.lines.set(thing, { line, tick, state });
    }

    /** The collection's tags in Atlas as chips under the tokens' tags, to switch on and off. */
    drawTags() {
      this.chips = new Map();
      if (!this.tagChips) return;
      const registered = this.atlasTags.get(this.collection) || [];
      this.tagChips.empty();
      for (const name of registered) {
        const chip = this.tagChips.createEl('button', { text: name, cls: 'atm-chip', attr: { type: 'button' } });
        chip.addEventListener('click', () => { this.extra.token = atlas.toggleTag(this.extra.token, name).join(', '); this.tagsField.setValue(this.extra.token); this.markTags(); });
        this.chips.set(name, chip);
      }
      this.markTags();
    }

    markTags() {
      const carried = atlas.tagsOf(this.extra.token);
      for (const [name, chip] of this.chips) {
        const on = carried.some((tag) => atlas.isTag(tag, name));
        chip.classList.toggle('is-on', on);
        chip.setAttribute('aria-pressed', String(on));
      }
    }

    /** Shows every row as it stands now, and what the button would add. */
    mark() {
      const needed = this.needed();
      const items = new Set(this.chosenItems());
      const tokens = new Set(this.chosenTokens());
      const isNew = new Set([...this.newItems, ...this.newTokens]);
      for (const [thing, { line, tick, state }] of this.lines) {
        const on = items.has(thing) || tokens.has(thing);
        const isToken = this.pack.tokens.includes(thing);
        let note = '';
        if (!isNew.has(thing)) note = 'Already in your library.';
        else if (isToken && this.collection === '') note = 'Needs a collection in Atlas.';
        else if (needed.has(thing)) note = 'Goes with a token you ticked.';
        tick.checked = on;
        tick.disabled = note !== '';
        line.toggleClass('is-off', !on);
        state.setText(note);
      }
      const there = this.pack.items.length - this.newItems.length + this.pack.tokens.length - this.newTokens.length;
      const open = this.newItems.length + (this.collection === '' ? 0 : this.newTokens.length);
      const notes = [there > 0 ? `${there} already in your library.` : '', this.left > 0 ? `${counted(this.left, 'item')} of the pack could not be read and ${this.left === 1 ? 'is' : 'are'} left out.` : ''];
      this.count.setText(notes.filter((note) => note !== '').join(' '));
      const nothing = items.size + tokens.size === 0;
      this.go.setText(open === 0 ? 'Nothing new to add' : nothing ? 'Nothing ticked' : `Add ${listed([[items.size, 'picture'], [tokens.size, 'token']])} to my library`);
      this.go.disabled = nothing;
    }

    onClose() {
      for (const url of this.urls) URL.revokeObjectURL(url);
    }

    /** Whether bytes open as a picture: their first bytes can lie. A moving picture is taken by its first bytes. */
    async opens(bytes, extension) {
      if (!STILL.includes(extension)) return true;
      try {
        (await createImageBitmap(new Blob([bytes]))).close();
        return true;
      } catch {
        return false;
      }
    }

    async add() {
      const { pack } = this;
      // A zip's pictures are views into the one file: each is copied out for the vault
      const dataOf = (bytes) => bytes.slice().buffer;
      try {
        const good = [];
        for (const item of this.chosenItems()) {
          if (await this.opens(item.bytes, item.extension)) good.push({ item, kind: item.kind, facts: packs.entryFacts(pack, item, this.extra[item.kind]), data: dataOf(item.bytes), extension: item.extension });
          else console.warn('[ATM] Left out of the pack, not a picture:', item.name);
        }
        const tokens = [];
        for (const token of this.chosenTokens()) {
          if ((await this.opens(token.source.bytes, token.source.extension)) && (await this.opens(token.finished.bytes, token.finished.extension))) tokens.push(token);
          else console.warn('[ATM] Left out of the pack, not a picture:', token.name);
        }
        const added = await this.store.addAll(good);
        // A token's frame and backdrop by the ids they have here: those just added, and those of this pack added before
        const ids = new Map();
        for (const item of pack.items) {
          const held = this.store.list(item.kind).find((entry) => entry.pack === pack.name && entry.name === item.name);
          if (item.key && held) ids.set(`${item.kind}:${item.key}`, held.id);
        }
        added.forEach((entry, at) => { if (good[at].item.key) ids.set(`${good[at].kind}:${good[at].item.key}`, entry.id); });
        const kept = await this.store.importTokens(tokens.map((token) => ({
          facts: zip.tokenFacts(pack, token, this.collection, ids, this.extra.token),
          source: { data: dataOf(token.source.bytes), extension: token.source.extension },
          finished: { data: dataOf(token.finished.bytes), extension: token.finished.extension },
        })), (done) => this.count.setText(`Adding token ${done} of ${tokens.length}…`));
        const frames = good.filter((one) => one.kind === 'frame').length;
        const what = pack.tokens.length === 0 ? `${counted(frames, 'frame')} and ${counted(added.length - frames, 'backdrop')}` : listed([[frames, 'frame'], [added.length - frames, 'backdrop'], [kept.length, 'token']]) || 'nothing';
        new Notice(`ATM: added ${what} from "${pack.name}".`);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not add the pack', error);
        new Notice('ATM: the pack could not be added, see the console.');
      }
    }
  }

  /** Reads a pack file: a zip, or the text of an older pack, as text or as bytes. */
  function readAny(data) {
    if (typeof data === 'string') return packs.readPack(data);
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    return zip.isZip(bytes) ? zip.readZip(bytes) : packs.readPack(new TextDecoder().decode(bytes));
  }

  /** Opens the review of a pack from its file's contents. Answers when the window is open, or was not opened. */
  async function openPack(app, store, data) {
    const read = readAny(data);
    if (read.error) { new Notice(`ATM: ${read.error}`); return; }
    await showPack(app, store, read);
  }

  /** Opens the review of a pack that `readAny` read without an error. */
  function showPack(app, store, read) {
    return new PackImport(app, store, { ...read.pack, tokens: read.pack.tokens || [] }, read.left).open();
  }

  /** Asks for a pack file from the computer. */
  function choosePack(app, store, host) {
    const input = host.createEl('input', { attr: { type: 'file', accept: `.zip,.${packs.EXTENSION}` }, cls: 'atm-hidden' });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (file) openPack(app, store, await file.arrayBuffer());
    });
    input.click();
  }

  const isPack = (name) => [packs.EXTENSION, zip.EXTENSION].some((extension) => String(name).toLowerCase().endsWith(`.${extension}`));
  /** A file that may be a pack: one named as a pack, or any zip, which says what it is when it is opened. */
  const mayBePack = (name) => isPack(name) || String(name).toLowerCase().endsWith('.zip');

  return { PackExport, PackImport, readAny, openPack, showPack, choosePack, isPack, mayBePack };
};
