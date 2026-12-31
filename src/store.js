/*
 * What ATM keeps and where: the user's frames, backdrops and source pictures as files in the vault's
 * `ATM` folder, their names, tags and stars, the templates and every token's recipe in the plugin's data, and the
 * finished tokens in Atlas' own folders (`atlasFiles.js`). Files in the vault go through Obsidian's
 * vault, not its adapter: Atlas takes a token in on the vault's `create` and `modify` events.
 */
const atlas = require('./atlasFiles.js');
const library = require('./libraryModel.js');
const { readRecipe, frameWidth } = require('./recipe.js');
const tokens = require('./tokenModel.js');
const looks = require('./templateModel.js');
const rings = require('./mapRings.js');
const convert = require('./convertArt.js');
const { isAnimated } = require('./animated.js');
const BUILT_IN = require('./builtInFrames.js');
const statblocks = require('./statblockNotes.js');

const ROOT = 'ATM';
const FOLDERS = { frame: `${ROOT}/frames`, backdrop: `${ROOT}/backdrops`, source: `${ROOT}/sources`, original: `${ROOT}/originals`, look: `${ROOT}/looks` };
const LISTS = { frame: 'frames', backdrop: 'backdrops' };
module.exports = (obsidian) => class Store {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.frames = [];
    this.backdrops = [];
    this.recipes = {};
    this.folders = [];
    this.lastCollection = '';
    this.templates = [];
    /** The template the token made last used, by its id; '' when it used none. */
    this.lastTemplate = '';
    /** The setting "Experimental: tokens saved as Atlas looks", off until switched on. */
    this.nativeCutouts = false;
    this.listeners = new Set();
    this.urls = new Map();
  }

  async load() {
    const data = (await this.plugin.loadData()) || {};
    const kept = library.readLibrary(data.frames, 'frame');
    const builtIn = BUILT_IN.filter((frame) => !kept.some((entry) => entry.id === frame.id))
      .map((frame) => library.readEntry({ ...frame, tint: true, builtIn: true, tags: [] }, 'frame'));
    this.frames = [...builtIn, ...kept];
    this.backdrops = library.readLibrary(data.backdrops, 'backdrop');
    this.recipes = {};
    for (const [id, value] of Object.entries(data.recipes || {})) {
      const recipe = readRecipe(value);
      if (recipe) this.recipes[id] = recipe;
    }
    this.folders = tokens.readFolders(data.folders);
    this.lastCollection = typeof data.lastCollection === 'string' ? data.lastCollection : '';
    this.templates = looks.readTemplates(data.templates);
    this.lastTemplate = typeof data.lastTemplate === 'string' && this.template(data.lastTemplate) ? data.lastTemplate : '';
    this.nativeCutouts = data.nativeCutouts === true;
  }

  async setNativeCutouts(value) {
    this.nativeCutouts = value === true;
    const data = (await this.plugin.loadData()) || {};
    await this.plugin.saveData({ ...data, nativeCutouts: this.nativeCutouts });
  }

  /** The part of Atlas' plugin API that keeps rings, where this Atlas can take a new one; null where it cannot. */
  ringsApi() {
    const atlasPlugin = this.app.plugins && this.app.plugins.plugins ? this.app.plugins.plugins['atlas-vtt'] : null;
    const api = atlasPlugin && atlasPlugin.api ? atlasPlugin.api.rings : null;
    return api && typeof api.add === 'function' && typeof api.list === 'function' ? api : null;
  }

  /** Whether a cutout is handed to Atlas to draw: the setting is on and this Atlas keeps rings a plugin can add. */
  canSaveLooks() {
    return this.nativeCutouts && this.ringsApi() !== null;
  }

  /**
   * The Atlas ring a frame is registered as, by its id. A frame registered before is found by its
   * `source` and used as it is; else it is added, which writes its picture into Atlas' rings.
   */
  async ringFor(entry) {
    const rings = this.ringsApi();
    const source = atlas.ringSource(entry.id);
    const colouring = entry.tint ? 'recolour' : 'none';
    const found = rings.list().find((ring) => !ring.builtIn && ring.source === source);
    if (found && found.colouring === colouring) return found.id;
    const carried = this.carried(entry);
    const data = carried ? carried.buffer.slice(carried.byteOffset, carried.byteOffset + carried.byteLength) : await this.bytes(this.pathOf('frame', entry));
    const ring = await rings.add({ name: String(entry.name || 'Frame').slice(0, 60) || 'Frame', picture: data, opening: atlas.ringOpening(entry.opening), span: 1, colouring, source });
    return ring.id;
  }

  /**
   * Writes the pictures of a look whose cutout Atlas draws, and answers the look (`atlasFiles.js`
   * `studioLook`). `parts` are the token's frame, the frame's color, its backdrop as the recipe
   * names it, the bytes of the art and the mask, and the `box` of the token they show (`compose.js` `composeLook`). The pictures lie in ATM's folder under new
   * names each time, so that Atlas never shows an older picture it still holds for the same file.
   */
  async writeLook(id, parts, now) {
    // A token without a frame wears no ring; one without a cutout has no mask
    const ring = parts.frame ? await this.ringFor(parts.frame) : null;
    const folder = `${FOLDERS.look}/${id}`;
    const art = `${folder}/art_${now}.${parts.art.extension}`;
    const mask = parts.mask ? `${folder}/mask_${now}.${parts.mask.extension}` : null;
    await this.write(art, parts.art.data);
    if (mask) await this.write(mask, parts.mask.data);
    const behind = parts.backdrop && parts.backdrop.kind === 'image' ? this.entry('backdrop', parts.backdrop.id) : null;
    const backdrop = parts.backdrop && parts.backdrop.kind === 'color' ? { color: parts.backdrop.color } : behind ? { picture: this.pathOf('backdrop', behind) } : null;
    // The pictures' part of the token, measured in discs by the studio, in frame widths as Atlas measures
    const frame = parts.frame ? frameWidth(parts.frame.opening) : 1;
    const box = { width: parts.box.width / frame, height: parts.box.height / frame, x: parts.box.x / frame, y: parts.box.y / frame };
    return atlas.studioLook({ ring, color: parts.color, box, art, mask, backdrop });
  }

  /** Puts the pictures ATM wrote for a token's look in the trash, all but those of `keep`. */
  async clearLook(id, keep) {
    const folder = `${FOLDERS.look}/${id}`;
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(folder))) return;
    for (const path of (await adapter.list(folder)).files) {
      if (keep.includes(path)) continue;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file) await this.app.fileManager.trashFile(file);
    }
  }

  /** Other keys in the plugin's data (an earlier version's cutouts) stay as they are. */
  async save() {
    // Many tokens added at once are written down once, at the end
    if (this.held) return;
    const data = (await this.plugin.loadData()) || {};
    await this.plugin.saveData({ ...data, frames: this.frames, backdrops: this.backdrops, recipes: this.recipes, folders: this.folders, lastCollection: this.lastCollection, templates: this.templates, lastTemplate: this.lastTemplate });
    for (const listener of this.listeners) listener();
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  template(id) {
    return (id && this.templates.find((template) => template.id === id)) || null;
  }

  /** Keeps a look under a new name. Answers the template. */
  async addTemplate(name, look) {
    const template = { id: `template-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: looks.nameOf(name), ...looks.lookOf(look) };
    this.templates = [...this.templates, template];
    await this.save();
    return template;
  }

  /** Gives a template another look, another name, or both. Tokens made from it before stay as they are. */
  async changeTemplate(id, changes) {
    this.templates = looks.readTemplates(this.templates.map((template) => (template.id === id ? { ...template, ...changes } : template)));
    await this.save();
  }

  async removeTemplate(id) {
    this.templates = this.templates.filter((template) => template.id !== id);
    if (this.lastTemplate === id) this.lastTemplate = '';
    await this.save();
  }

  list(kind) {
    return this[LISTS[kind]];
  }

  entry(kind, id) {
    return this.list(kind).find((entry) => entry.id === id) || null;
  }

  pathOf(kind, entry) {
    return entry.builtIn ? `${this.plugin.manifest.dir}/rings/${entry.file}` : `${FOLDERS[kind]}/${entry.file}`;
  }

  /** A frame ATM brings lies inside its code in a release, which is three files and no `rings` folder. */
  carried(entry) {
    return (entry.builtIn && this.plugin.builtInPictures && this.plugin.builtInPictures[entry.file]) || null;
  }

  urlOf(kind, entry) {
    const carried = this.carried(entry);
    if (!carried) return this.app.vault.adapter.getResourcePath(this.pathOf(kind, entry));
    if (!this.urls.has(entry.file)) this.urls.set(entry.file, URL.createObjectURL(new Blob([carried], { type: 'image/webp' })));
    return this.urls.get(entry.file);
  }

  async bytes(path) {
    return this.app.vault.adapter.readBinary(path);
  }

  async bitmap(kind, entry) {
    return createImageBitmap(new Blob([this.carried(entry) || await this.bytes(this.pathOf(kind, entry))]));
  }

  async ensureFolder(path) {
    let at = '';
    for (const part of path.split('/')) {
      at = at === '' ? part : `${at}/${part}`;
      if (!this.app.vault.getAbstractFileByPath(at) && !(await this.app.vault.adapter.exists(at))) await this.app.vault.createFolder(at);
    }
  }

  /** Writes a file through the vault, over the one that is there. */
  async write(path, data) {
    await this.ensureFolder(path.slice(0, path.lastIndexOf('/')));
    const file = this.app.vault.getAbstractFileByPath(path);
    const text = typeof data === 'string';
    if (file instanceof obsidian.TFile) return text ? this.app.vault.modify(file, data) : this.app.vault.modifyBinary(file, data);
    return text ? this.app.vault.create(path, data) : this.app.vault.createBinary(path, data);
  }

  unique(name, extension) {
    const safe = String(name).replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40) || 'picture';
    return `${safe}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${extension}`;
  }

  /** Adds a frame or a backdrop: the picture into the vault, its facts into the list. */
  async add(kind, facts, data, extension) {
    return (await this.addAll([{ kind, facts, data, extension }]))[0];
  }

  /** Adds several at once, as a pack brings them, and saves once. */
  async addAll(items) {
    const added = [];
    for (const { kind, facts, data, extension } of items) {
      const file = this.unique(facts.name, extension);
      await this.write(`${FOLDERS[kind]}/${file}`, data);
      const entry = library.readEntry({ ...facts, id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file }, kind);
      this[LISTS[kind]] = [...this.list(kind), entry];
      added.push(entry);
    }
    await this.save();
    return added;
  }

  async change(kind, id, changes) {
    this[LISTS[kind]] = library.change(this.list(kind), id, changes).map((entry) => library.readEntry(entry, kind));
    await this.save();
  }

  /** Takes an entry off the list and its picture to the trash. A frame ATM brought only leaves the list until ATM loads again. */
  async remove(kind, id) {
    const entry = this.entry(kind, id);
    if (!entry) return;
    this[LISTS[kind]] = library.without(this.list(kind), id);
    await this.save();
    const file = entry.builtIn ? null : this.app.vault.getAbstractFileByPath(this.pathOf(kind, entry));
    if (file) await this.app.fileManager.trashFile(file);
  }

  /** A copy of the picture a token is made from, so that the token can be made again when the original is gone. */
  async keepSource(name, data, extension) {
    const path = `${FOLDERS.source}/${this.unique(name, extension)}`;
    await this.write(path, data);
    return path;
  }

  /** Atlas' collections: the folders it keeps them in. */
  async collections() {
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(atlas.COLLECTIONS_FOLDER))) return [];
    const listed = await adapter.list(atlas.COLLECTIONS_FOLDER);
    return listed.folders.map((folder) => folder.slice(folder.lastIndexOf('/') + 1)).filter((name) => !name.startsWith('.')).sort((a, b) => a.localeCompare(b));
  }

  /** The tags a collection registers for its tokens in Atlas, by name; none for a collection Atlas has not made yet. */
  async tokenTags(collection) {
    const adapter = this.app.vault.adapter;
    const path = collection ? atlas.collectionFile(collection) : null;
    try {
      return path && (await adapter.exists(path)) ? atlas.tokenTags(await adapter.read(path)) : [];
    } catch (error) {
      console.error(`[ATM] Could not read ${path}`, error);
      return [];
    }
  }

  /** Where a token's record lies now: the user may have moved the token to another collection in Atlas. */
  async recordOf(id, expected) {
    const adapter = this.app.vault.adapter;
    for (const collection of [expected, ...(await this.collections())]) {
      const path = collection ? atlas.recordPath(collection, id) : null;
      if (path && (await adapter.exists(path))) return { path, collection, record: atlas.parse(await adapter.read(path)) };
    }
    return null;
  }

  /** Moves a file through the vault, which reports the move: Atlas follows a rename it is told of. */
  async moveFile(from, to) {
    if (from === to) return;
    await this.ensureFolder(to.slice(0, to.lastIndexOf('/')));
    const file = this.app.vault.getAbstractFileByPath(from);
    if (file instanceof obsidian.TFile) await this.app.vault.rename(file, to);
    else await this.app.vault.adapter.rename(from, to);
  }

  async keepRecipe(id, changes) {
    if (!this.recipes[id]) return;
    this.recipes = { ...this.recipes, [id]: { ...this.recipes[id], ...changes } };
    await this.save();
  }

  /**
   * Where a token is filed now and the statblock it links, read from Atlas' files: the user may have
   * moved it, or linked or unlinked a statblock, in Atlas since. `statblock` is "" for a token that links none.
   */
  async placeOf(recipe) {
    const found = recipe.tokenId ? await this.recordOf(recipe.tokenId, recipe.collection) : null;
    if (!found || !found.record) return {};
    const imagePath = typeof found.record.imagePath === 'string' && found.record.imagePath !== '' ? found.record.imagePath : recipe.imagePath;
    const inAtlas = atlas.folderOfArt(imagePath);
    return { collection: found.collection, imagePath, folder: inAtlas === '' && imagePath === recipe.imagePath ? recipe.folder : inAtlas, statblock: statblocks.linkOf(found.record.statblockPath) };
  }

  /** What of a token's look was changed in Atlas since ATM saved it (`atlasFiles.js` `lookChanges`), in the studio's words. */
  async changedInAtlas(recipe) {
    if (!recipe.tokenId || !recipe.atlasLook) return [];
    const found = await this.recordOf(recipe.tokenId, recipe.collection);
    return found && found.record ? atlas.lookChanges(recipe.atlasLook, found.record) : [];
  }

  /**
   * The vault's statblocks, as Atlas knows one (`statblockNotes.js`): the notes a token can link, by
   * name. A note's properties come from Obsidian's cache; its text is read only where the cache
   * shows a code block that may be a statblock's.
   */
  async statblocks() {
    const { vault, metadataCache } = this.app;
    const found = [];
    for (const file of vault.getMarkdownFiles()) {
      const cache = metadataCache.getFileCache(file);
      const frontmatter = cache ? cache.frontmatter : undefined;
      let is = statblocks.marksStatblock(frontmatter);
      if (!is && (!cache || (cache.sections || []).some((section) => section.type === 'code'))) {
        try {
          is = statblocks.hasStatblockFence(await vault.cachedRead(file));
        } catch (error) {
          console.error(`[ATM] Could not read ${file.path}`, error);
        }
      }
      if (is) found.push(statblocks.statblockEntry(file.path, frontmatter));
    }
    return statblocks.byName(found);
  }

  /** The statblock a path names, for showing a token's link: `missing` when the vault holds no such note. */
  statblockAt(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    const cache = file instanceof obsidian.TFile ? this.app.metadataCache.getFileCache(file) : null;
    return { ...statblocks.statblockEntry(path, cache ? cache.frontmatter : undefined), missing: !(file instanceof obsidian.TFile) };
  }

  /**
   * Files a token made here: in another of Atlas' collections, which moves its record file, in
   * another folder, which moves its art (`atlasFiles.js` `artIn`), or both. The record is written
   * last and names the art's new place. Tokens of it on maps follow through Atlas.
   */
  async place(id, where) {
    const recipe = this.recipes[id];
    const found = recipe ? await this.recordOf(id, recipe.collection) : null;
    if (!found || !found.record) throw new Error(`No record for token ${id}`);
    const collection = where.collection || found.collection;
    const folder = tokens.folderOf(where.folder === undefined ? recipe.folder : where.folder);
    const from = found.record.imagePath || recipe.imagePath;
    const imagePath = this.artPlace(from, collection, folder);
    await this.moveFile(from, imagePath);
    const path = atlas.recordPath(collection, id);
    await this.moveFile(found.path, path);
    if (imagePath !== from || path !== found.path) await this.write(path, atlas.serialize({ ...found.record, collection, imagePath, modifiedAt: Date.now() }));
    this.folders = tokens.withFolder(this.folders, folder);
    await this.keepRecipe(id, { collection, folder, imagePath });
  }

  /** Where art that lies at `from` belongs for a collection and folder. Art among Atlas' assets stays there while its token is in no folder. */
  artPlace(from, collection, folder) {
    return folder === '' && atlas.folderOfArt(from) === '' ? from : atlas.artIn(collection, folder, atlas.fileNameOf(from));
  }

  /**
   * Brings every token's recipe and Atlas' files into line when ATM starts. A token Atlas moved while
   * ATM did not see it takes Atlas' place; a token filed in a folder here whose art is not in that
   * folder yet (filed before folders reached Atlas) has its art moved there.
   */
  async reconcile() {
    for (const recipe of Object.values(this.recipes)) {
      try {
        const found = await this.recordOf(recipe.tokenId, recipe.collection);
        const imagePath = found && found.record ? found.record.imagePath : null;
        if (!imagePath) continue;
        const inAtlas = atlas.folderOfArt(imagePath);
        if (imagePath !== recipe.imagePath || found.collection !== recipe.collection) await this.keepRecipe(recipe.tokenId, { imagePath, collection: found.collection, folder: imagePath !== recipe.imagePath ? inAtlas : recipe.folder });
        else if (recipe.folder !== inAtlas) await this.place(recipe.tokenId, {});
      } catch (error) {
        console.error(`[ATM] Could not line up the token ${recipe.name}`, error);
      }
    }
  }

  /** Follows a file the vault reports as moved: the user moved a token's art to another folder in Atlas, or renamed a folder. */
  async followRename(from, to) {
    const recipe = Object.values(this.recipes).find((other) => other.imagePath === from);
    if (!recipe) return;
    const inAtlas = atlas.folderOfArt(to);
    await this.keepRecipe(recipe.tokenId, { imagePath: to, folder: inAtlas, collection: inAtlas === '' ? recipe.collection : atlas.collectionOfPath(to) });
    if (inAtlas !== '' && !this.folders.includes(inAtlas)) await this.addFolder(inAtlas);
  }

  async addFolder(path) {
    this.folders = tokens.withFolder(this.folders, path);
    await this.save();
  }

  /** The vehicles among the tokens made here (`vehicleModel.js`): each token's id with the shape of its picture. */
  vehicleShapes() {
    const shapes = new Map();
    for (const [id, recipe] of Object.entries(this.recipes)) if (recipe.vehicle) shapes.set(id, recipe.vehicle);
    return shapes;
  }

  /** Marks a token as used now: the panel lists the tokens used last first. */
  async touch(id) {
    await this.keepRecipe(id, { usedAt: Date.now() });
  }

  /**
   * Writes a token into Atlas' library: its picture, then its record, which is what Atlas takes in.
   * A token made before keeps its id and its picture's file, so that the tokens of it already on maps
   * show the new picture: the file is written over, and where the picture's kind changed (a PNG that
   * is now a WebP) it is first renamed through the vault, which Atlas follows on every map. A token
   * whose recipe names another collection or folder than the one its files lie in is moved there.
   * A recipe that states `statblock`, a note's path or "" for none, sets the token's statblock link;
   * one that states none leaves the link as Atlas has it. With `look`, the parts of a look whose
   * cutout Atlas draws (`writeLook`), the record states that look beside the picture; where Atlas
   * does not take it, the token is the picture alone, as without. Answers the recipe as kept.
   */
  async saveToken(recipe, data, extension, look) {
    const now = Date.now();
    const found = recipe.tokenId ? await this.recordOf(recipe.tokenId, recipe.collection) : null;
    const id = recipe.tokenId || atlas.newTokenId(now, Math.random());
    const folder = tokens.folderOf(recipe.folder);
    const current = found && found.record && found.record.imagePath ? found.record.imagePath : recipe.imagePath;
    const fresh = () => atlas.artIn(recipe.collection, folder, atlas.artName(recipe.name || 'token', extension, now, Math.random()));
    const there = Boolean(current) && (await this.app.vault.adapter.exists(current));
    let imagePath = fresh();
    // A picture Atlas wrote for a look is Atlas' own: the token's art never takes its file or its name
    if (there && !atlas.isAtlasLookPicture(current)) {
      imagePath = this.artPlace(current.endsWith(`.${extension}`) ? current : atlas.withExtension(current, extension), recipe.collection, folder);
      // Another file may bear the name the art would take with its new kind
      if (imagePath !== current && (await this.app.vault.adapter.exists(imagePath))) imagePath = fresh();
      await this.moveFile(current, imagePath);
    }
    await this.write(imagePath, data);
    // Spelled as the collection registers them, or Atlas would not count the token under its tags
    const tags = atlas.matchTags(recipe.tags, await this.tokenTags(recipe.collection));
    const token = { id, name: recipe.name, tags, collection: recipe.collection, imagePath, size: recipe.size, playerCharacter: recipe.playerCharacter, createdAt: recipe.createdAt };
    if (typeof recipe.statblock === 'string') token.statblockPath = statblocks.linkOf(recipe.statblock);
    if (look) {
      try {
        token.look = await this.writeLook(id, look, now);
      } catch (error) {
        console.error(`[ATM] Could not hand the cutout of ${recipe.name} to Atlas`, error);
        new obsidian.Notice('ATM: Atlas did not take the frame as a ring, so the token was saved as a picture with the cutout inside it.');
      }
    }
    const record = found && found.record ? atlas.editedRecord(found.record, token, now) : atlas.tokenRecord(token, now);
    const path = atlas.recordPath(recipe.collection, id);
    if (found) await this.moveFile(found.path, path);
    await this.write(path, atlas.serialize(record));
    // Pictures of an earlier look go once the record names them no longer
    await this.clearLook(id, token.look ? [token.look.art.picture, token.look.over ? token.look.over.mask : null] : []);
    const kept = { ...recipe, tags, folder, tokenId: id, imagePath, collection: record.collection, createdAt: record.createdAt, usedAt: now };
    // The recipe names the link the record carries now, stated here or kept from Atlas
    if (statblocks.linkOf(record.statblockPath) !== '') kept.statblock = record.statblockPath;
    else delete kept.statblock;
    // The look as written now, or none: what Atlas changes after this shows against it (`changedInAtlas`)
    if (token.look) kept.atlasLook = record.look;
    else delete kept.atlasLook;
    this.recipes = { ...this.recipes, [id]: kept };
    this.folders = tokens.withFolder(this.folders, kept.folder);
    this.lastCollection = record.collection;
    // A token made anew says which template the next one starts with; a change to an older token does not
    if (!recipe.tokenId) this.lastTemplate = this.template(kept.template) ? kept.template : '';
    await this.save();
    return kept;
  }

  /**
   * Adds tokens that came ready-made, as a pack brings them: each `{ facts, source, finished }`, a
   * recipe without its source picture and the bytes and extension of that picture and of the finished
   * token. The source is kept as for a token made here, so that each can be opened in the studio.
   * `each(done)` is told after every token. Answers the recipes as kept; the plugin's data is written once.
   */
  /**
   * The parts of the look of a token that arrives ready-made, drawn again from its source and its
   * recipe (`lookOf`, which the plugin sets); null where tokens are saved as pictures, for a vehicle,
   * and where it cannot be drawn: the token is then the finished picture it came with.
   */
  async arrivingLook(recipe, source) {
    if (!this.lookOf || recipe.vehicle || !this.canSaveLooks()) return null;
    try {
      return await this.lookOf(recipe, source);
    } catch (error) {
      console.error(`[ATM] Could not draw the look of ${recipe.name}, so it is saved as its picture`, error);
      return null;
    }
  }

  async importTokens(list, each) {
    const kept = [];
    // What the next token made in the studio starts with is the user's, not the pack's
    const { lastCollection, lastTemplate } = this;
    try {
      await this.batch(async () => {
        for (const { facts, source, finished } of list) {
          const path = await this.keepSource(facts.name || 'token', source.data, source.extension);
          const recipe = readRecipe({ ...facts, source: path });
          kept.push(await this.saveToken(recipe, finished.data, finished.extension, await this.arrivingLook(recipe, source)));
          if (each) each(kept.length);
        }
      });
    } finally {
      Object.assign(this, { lastCollection, lastTemplate });
      await this.save();
    }
    return kept;
  }

  /** Runs work that saves many times, as adding many tokens does, and writes the plugin's data down once at its end. */
  async batch(run) {
    this.held = true;
    try {
      return await run();
    } finally {
      this.held = false;
      await this.save();
    }
  }

  /**
   * Atlas' tokens, read from its record files: every token of every collection, also those ATM did
   * not make. `made` says whether ATM holds the token's recipe; `ring` whether Atlas draws its own
   * ring around it.
   */
  async atlasTokens() {
    const found = [];
    const defaultRing = this.defaultRing();
    for (const file of this.app.vault.getFiles()) {
      if (!atlas.isTokenRecordPath(file.path)) continue;
      try {
        const record = atlas.parse(await this.app.vault.adapter.read(file.path));
        if (!atlas.isTokenRecord(record)) continue;
        found.push({ id: record.id, name: record.name, collection: atlas.collectionOfPath(file.path), path: file.path, imagePath: record.imagePath, tags: atlas.tagsOf(record.tags), ring: atlas.wearsRing(record, defaultRing), wholeArt: atlas.wholeArtOf(record), made: Boolean(this.recipes[record.id]), record });
      } catch (error) {
        console.error(`[ATM] Could not read ${file.path}`, error);
      }
    }
    return found.sort((a, b) => a.name.localeCompare(b.name) || a.collection.localeCompare(b.collection));
  }

  /**
   * The ring Atlas gives a token that chooses none, asked of Atlas' plugin API where it has the
   * function: a ring's id, or null where the user set the default to no ring. Undefined where Atlas
   * does not say (an Atlas before rings, or none running).
   */
  defaultRing() {
    try {
      const atlasPlugin = this.app.plugins && this.app.plugins.plugins ? this.app.plugins.plugins['atlas-vtt'] : null;
      const rings = atlasPlugin && atlasPlugin.api ? atlasPlugin.api.rings : null;
      if (!rings || typeof rings.defaultId !== 'function') return undefined;
      const id = rings.defaultId();
      return typeof id === 'string' || id === null ? id : undefined;
    } catch {
      return undefined;
    }
  }

  /** The Atlas token a file belongs to: the token's record file, or its art. Null when it is neither. */
  async atlasTokenAt(path) {
    return (await this.atlasTokens()).find((token) => token.path === path || token.imagePath === path) || null;
  }

  /** The map files that are open in a tab: Atlas writes an open map from memory, so its file is not the place to change it. */
  openMaps() {
    const open = new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      const file = leaf.view && leaf.view.file;
      if (file && typeof file.path === 'string' && file.path.endsWith('.atlasmap')) open.add(file.path);
    });
    return open;
  }

  /**
   * Takes Atlas' ring off the tokens on maps that are drawn with one of `paths`, in the files of maps
   * that are not open (`mapRings.js`). Answers how many tokens lost the ring, in how many maps, and
   * the open maps that still hold such tokens: those wait until the user has closed them.
   */
  async takeRingsOff(paths) {
    const open = this.openMaps();
    const result = { tokens: 0, maps: 0, open: [] };
    for (const file of this.app.vault.getFiles()) {
      if (!file.path.endsWith('.atlasmap')) continue;
      try {
        const count = rings.ringedIn(await this.app.vault.adapter.read(file.path), paths);
        if (count === 0) continue;
        if (open.has(file.path)) { result.open.push(file.path); continue; }
        await this.app.vault.process(file, (latest) => rings.withoutRing(latest, paths) || latest);
        result.tokens += count;
        result.maps += 1;
      } catch (error) {
        console.error(`[ATM] Could not take the ring off in ${file.path}`, error);
      }
    }
    return result;
  }

  /** The art of the tokens that came from Atlas: the ones whose placed tokens may still carry Atlas' ring. */
  adoptedArt() {
    return Object.values(this.recipes).filter((recipe) => recipe.adopted && recipe.imagePath).map((recipe) => recipe.imagePath);
  }

  /**
   * Converts one still of token art to WebP where that makes it smaller (`convertArt.js`). The file
   * keeps its place and name and is renamed for its new kind through the vault, which Atlas follows
   * on every map; then it is written over, and the records that name it are written with its new
   * path. The picture as it was goes to Obsidian's trash. `tokens` are Atlas' tokens, read before.
   * Answers `{ saved }`, the bytes it is smaller by, or `{ skipped }` with the reason.
   */
  async convertArt(path, tokens) {
    const bytes = await this.bytes(path);
    if (isAnimated(bytes)) return { skipped: 'moving' };
    const data = await convert.toWebp(bytes);
    if (data.byteLength >= bytes.byteLength) return { skipped: 'no smaller' };
    const to = atlas.withExtension(path, 'webp');
    if (await this.app.vault.adapter.exists(to)) return { skipped: 'name taken' };
    const kept = `${FOLDERS.original}/${this.unique(atlas.fileNameOf(path).replace(/\.[^.]+$/, ''), path.slice(path.lastIndexOf('.') + 1))}`;
    await this.write(kept, bytes);
    await this.app.fileManager.trashFile(this.app.vault.getAbstractFileByPath(kept));
    await this.moveFile(path, to);
    await this.write(to, data);
    const now = Date.now();
    for (const token of tokens) {
      if (token.imagePath !== path) continue;
      await this.write(token.path, atlas.serialize({ ...token.record, imagePath: to, modifiedAt: now }));
      if (this.recipes[token.id]) await this.keepRecipe(token.id, { imagePath: to });
    }
    return { saved: bytes.byteLength - data.byteLength, to };
  }

  /**
   * Converts the token art of a collection that can be converted. `each(done, all)` is told after
   * every picture. Answers how many were converted, the bytes saved, and the pictures left with why.
   */
  async convertCollection(collection, each) {
    const tokens = await this.atlasTokens();
    const { pictures, outside } = convert.plan(tokens, collection);
    const result = { converted: 0, saved: 0, left: outside.map((path) => ({ path, why: 'outside' })) };
    for (const [at, picture] of pictures.entries()) {
      try {
        const made = await this.convertArt(picture.path, tokens);
        if (made.skipped) result.left.push({ path: picture.path, why: made.skipped });
        else { result.converted += 1; result.saved += made.saved; }
      } catch (error) {
        console.error(`[ATM] Could not convert ${picture.path}`, error);
        result.left.push({ path: picture.path, why: 'failed' });
      }
      if (each) each(at + 1, pictures.length);
    }
    return result;
  }

  /** The size of a vault file in bytes, as the vault knows it; 0 when it does not. */
  sizeOf(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file && file.stat && typeof file.stat.size === 'number' ? file.stat.size : 0;
  }

  /**
   * Writes the one-token encounter Atlas places a token from (`atlasFiles.js` `placePath`), where
   * the token is filed now. Answers its path, and whether it was written just now: Atlas needs a
   * moment to take a new file in. The file stays, so that the next time needs no wait.
   */
  async placeFile(recipe) {
    const at = { ...recipe, ...(await this.placeOf(recipe)) };
    const token = { id: recipe.tokenId, name: at.name, imagePath: at.imagePath, size: at.size };
    const path = atlas.placePath(at.collection, recipe.tokenId);
    const adapter = this.app.vault.adapter;
    if ((await adapter.exists(path)) && atlas.placesToken(await adapter.read(path), token)) return { path, fresh: false };
    await this.write(path, atlas.placeEncounter(token, Date.now()));
    return { path, fresh: true };
  }

  /**
   * Forgets a token's recipe. The token stays in Atlas; it can no longer be edited here. The pictures
   * of its look stay with it, since Atlas draws the token from them; where Atlas has the token no
   * longer (deleted there), nothing names them and they go to the trash.
   */
  async forget(id) {
    const recipe = this.recipes[id];
    if (recipe && recipe.atlasLook && !(await this.recordOf(id, recipe.collection))) await this.clearLook(id, []);
    const { [id]: _gone, ...rest } = this.recipes;
    this.recipes = rest;
    await this.save();
  }
};

module.exports.FOLDERS = FOLDERS;
module.exports.BUILT_IN = BUILT_IN;
