/*
 * The token studio: one window that takes a picture through background, frame and cutout to a token
 * in an Atlas collection. Steps on the left, the step's choices in the middle, the token as it will
 * look on the right. Every step but the first and the last can be skipped.
 *
 * This file holds the window, what it knows about the token being made, and the making. The steps'
 * own controls are in `studioSteps.js`.
 */
const { newRecipe, readRecipe, recipeFromRecord, isPlain, STAGE, DEFAULT_TOLERANCE } = require('./recipe.js');
const removal = require('./backgroundRemoval.js');
const { defaultShape } = require('./cutoutShape.js');
const compose = require('./compose.js');
const convert = require('./convertArt.js');
const brush = require('./brushMask.js');
const { isAnimated } = require('./animated.js');
const { lookOf } = require('./templateModel.js');
const { linkOf } = require('./statblockNotes.js');

/** The source picture is worked on at no more than this width: wider gains nothing in a token. */
const WORK_SIDE = 2048;
const PREVIEW_SIDE = 560;
const MOVING = { gif: 'image/gif', webm: 'video/webm', mp4: 'video/mp4' };
const STILL = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

function extensionOf(name) {
  const extension = String(name).slice(String(name).lastIndexOf('.') + 1).toLowerCase();
  return extension === 'jpeg' ? 'jpg' : extension;
}

module.exports = (obsidian, parts) => {
  const { Modal, Notice } = obsidian;

  return class Studio extends Modal {
    /**
     * `start` is `{ recipe }` to change a token made before, `{ file }` or `{ path }` to begin with a
     * picture, or nothing. `{ token, art }` takes in a token Atlas holds and ATM did not make
     * (`store.atlasTokens`): with `art: 'keep'` its stored picture gets a frame, with `art: 'replace'`
     * the user gives it a new picture. Either way it keeps its id, collection and place on the maps.
     *
     * `{ file, draft, done }` works on a token that is one of many being added (`tokenIntake.js`):
     * `draft` is laid over the recipe the picture starts with, and the last step hands the recipe to
     * `done` and saves nothing.
     */
    constructor(app, store, start) {
      super(app);
      this.store = store;
      this.start = start || {};
      /** A token taken in from Atlas: 'keep' or 'replace', what becomes of its art; null for any other start. */
      this.adopting = this.start.token ? (this.start.art === 'replace' ? 'replace' : 'keep') : null;
      this.recipe = this.start.token ? recipeFromRecord(this.start.token.record, this.start.token.collection) : this.start.recipe ? readRecipe(this.start.recipe) : newRecipe();
      this.editing = Boolean(this.recipe.tokenId);
      // The statblock the token links: a note's path, "" for none. `linked` is the link Atlas' record
      // carried when the studio opened; only a link the user changed here is written on a save.
      this.recipe.statblock = linkOf(this.recipe.statblock);
      this.linked = '';
      /** What of the token's look was changed in Atlas since ATM saved it; a save here puts ATM's back. */
      this.changedInAtlas = [];
      // A new token starts with the template the last one used
      if (!this.editing && !this.start.recipe) this.recipe = { ...this.recipe, ...this.templateLook(store.lastTemplate) };
      /** The source picture as chosen: its bytes and kind, and whether it still has to be copied into the vault. */
      this.source = null;
      this.facts = { plain: false, transparent: false, moving: false };
      this.original = null;
      this.art = null;
      this.pictures = new Map();
      /** What the frame and backdrop pickers show: their search, the tags switched on and whether the filter by tag is open. A choice draws the step anew, and they stay. */
      this.libraries = { frame: {}, backdrop: {} };
      this.collections = [];
      this.atlasTags = new Map();
      this.step = 0;
      this.drawn = 0;
      this.frameShare = 1;
      this.side = 1;
      this.steps = parts.steps(obsidian, parts, this);
    }

    async onOpen() {
      this.modalEl.addClass('atm-studio');
      this.titleEl.setText(this.start.done ? `Edit before saving: ${(this.start.draft && this.start.draft.name) || 'token'}` : this.adopting === 'keep' ? `Add a ring: ${this.recipe.name}` : this.adopting ? `Replace art: ${this.recipe.name}` : this.editing ? `Edit token: ${this.recipe.name}` : 'New token');
      const layout = this.contentEl.createDiv({ cls: 'atm-studio__layout' });
      this.nav = layout.createEl('nav', { cls: 'atm-studio__steps', attr: { 'aria-label': 'Steps' } });
      // The step's own part scrolls; a button over its foot says when there is more below
      const main = layout.createDiv({ cls: 'atm-studio__main' });
      this.body = main.createDiv({ cls: 'atm-studio__body' });
      this.more = main.createEl('button', { text: 'More below', cls: 'atm-more atm-hidden', attr: { type: 'button' } });
      this.more.addEventListener('click', () => this.body.scrollBy({ top: this.body.clientHeight * 0.8, behavior: 'smooth' }));
      this.body.addEventListener('scroll', () => this.markMore());
      const View = this.contentEl.ownerDocument.defaultView;
      if (View.MutationObserver) {
        this.watch = new View.MutationObserver(() => this.markMore());
        this.watch.observe(this.body, { childList: true, subtree: true });
      }
      if (View.ResizeObserver) {
        this.sized = new View.ResizeObserver(() => this.markMore());
        this.sized.observe(this.body);
      }
      const side = layout.createDiv({ cls: 'atm-studio__side' });
      this.shown = side.createDiv({ cls: 'atm-studio__shown' });
      this.note = side.createDiv({ cls: 'atm-studio__note' });
      const foot = this.contentEl.createDiv({ cls: 'atm-studio__foot' });
      foot.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
      foot.createSpan({ cls: 'atm-studio__gap' });
      this.back = foot.createEl('button', { text: 'Back', attr: { type: 'button' } });
      this.find = foot.createEl('button', { text: 'Create and find in Atlas', attr: { type: 'button', title: 'Saves the token and copies its name, to find it in Atlas\' asset manager and place it on a map.' } });
      this.next = foot.createEl('button', { text: 'Next', cls: 'mod-cta', attr: { type: 'button' } });
      this.find.addEventListener('click', () => this.create(true));
      this.back.addEventListener('click', () => this.go(this.step - 1));
      this.next.addEventListener('click', () => (this.step === this.steps.length - 1 ? this.create() : this.go(this.step + 1)));
      this.shown.addEventListener('pointerdown', (event) => this.press(event));
      this.shown.addEventListener('pointermove', (event) => this.drag(event));
      this.shown.addEventListener('pointerup', () => { this.pull = null; });
      this.shown.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
      this.off = this.store.onChange(() => this.go(this.step));

      try {
        this.collections = await this.store.collections();
        // Atlas' tags are a collection's own: each collection's are read once, when the studio opens
        this.atlasTags = new Map(await Promise.all(this.collections.map(async (name) => [name, await this.store.tokenTags(name)])));
        if (this.recipe.collection === '') this.recipe.collection = this.collections.includes(this.store.lastCollection) ? this.store.lastCollection : this.collections[0] || 'Default';
        if (this.editing) {
          // The token may have been moved in Atlas since: its collection and folder are read from Atlas' files
          const place = await this.store.placeOf(this.recipe);
          Object.assign(this.recipe, place);
          // So may its statblock have been linked or unlinked there: Atlas' record says which it has now
          if (typeof place.statblock === 'string') this.linked = place.statblock;
          this.changedInAtlas = await this.store.changedInAtlas(this.recipe);
        }
        if (this.adopting === 'keep') {
          // Atlas 0.25 and later keep the whole art beside the cropped picture: the studio starts from the whole
          const whole = this.start.token.wholeArt;
          this.wholeArt = typeof whole === 'string' && whole !== this.recipe.imagePath && (await this.app.vault.adapter.exists(whole));
          const from = this.wholeArt ? whole : this.recipe.imagePath;
          await this.takeBytes(await this.store.bytes(from), from.slice(from.lastIndexOf('/') + 1), true);
        }
        else if (this.adopting) this.art = null;
        else if (this.editing) await this.takeBytes(await this.store.bytes(this.recipe.source), this.recipe.source, false);
        else if (this.start.file) await this.load(await this.start.file.arrayBuffer(), this.start.file.name, this.start.draft);
        else if (this.start.path) await this.takePath(this.start.path);
      } catch (error) {
        console.error('[ATM] Could not open the picture', error);
        new Notice('ATM: the picture could not be opened, see the console.');
      }
      // A token that only gets a ring starts where the rings are
      this.go(this.adopting === 'keep' && this.art ? this.steps.findIndex((step) => step.id === 'frame') : 0);
    }

    onClose() {
      this.drawn++;
      if (this.off) this.off();
      if (this.watch) this.watch.disconnect();
      if (this.sized) this.sized.disconnect();
      this.release();
      this.contentEl.empty();
    }

    /** Lets go of the pictures held in memory. */
    release() {
      if (this.original && this.original.close) this.original.close();
      for (const picture of this.pictures.values()) if (picture.close) picture.close();
      this.original = null;
      this.pictures = new Map();
    }

    /**
     * Takes a new picture and lays `draft` over the recipe it starts with. With `finished` this makes
     * a token without the window ever being opened, drawn exactly as the window would draw it.
     */
    async load(bytes, name, draft) {
      await this.takeBytes(bytes, name, true);
      if (!draft) return;
      this.recipe = { ...this.recipe, ...draft };
      if (this.whole) this.recipe.cutout = null;
      this.makeArt();
    }

    async takeFile(file) {
      await this.takeBytes(await file.arrayBuffer(), file.name, true);
    }

    async takePath(path) {
      await this.takeBytes(await this.store.bytes(path), path.slice(path.lastIndexOf('/') + 1), true);
    }

    /** Reads the source picture and what it is: moving, see-through, or on a background that can come off. */
    async takeBytes(bytes, name, isNew) {
      const extension = extensionOf(name);
      const type = MOVING[extension] || STILL[extension];
      if (!type) throw new Error(`Not a picture ATM reads: ${name}`);
      const moving = Boolean(MOVING[extension]);
      const original = moving ? await parts.firstFrame(bytes, type) : await createImageBitmap(new Blob([bytes], { type }));
      if (this.original && this.original.close) this.original.close();
      const scale = Math.min(1, WORK_SIDE / Math.max(original.width, original.height));
      const pixels = compose.pixelsOf(original, Math.round(original.width * scale), Math.round(original.height * scale));
      this.original = original;
      this.pixels = pixels;
      this.source = { bytes, extension, name, isNew, type };
      this.facts = { moving, transparent: removal.hasTransparency(pixels.data), plain: !moving && removal.looksPlain(pixels.data, pixels.width, pixels.height) };
      if (isNew) {
        // A token that exists stays that token with another picture: its id and its art's file are kept
        const kept = {};
        for (const key of ['name', 'tags', 'size', 'playerCharacter', 'collection', 'folder', 'tokenId', 'imagePath', 'createdAt', 'adopted', 'statblock', 'vehicle']) if (key in this.recipe) kept[key] = this.recipe[key];
        // The template is chosen beside the picture, and holds for the next picture too
        this.recipe = { ...newRecipe(), ...kept, ...this.templateLook(this.recipe.template) };
        if (this.recipe.name === '') this.recipe.name = name.replace(/\.[^.]+$/, '').replace(/_\d{10,}_[a-z0-9]{1,8}$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      }
      this.makeArt();
    }

    /** The art the token is drawn from: the source picture, without its background where that was asked for. */
    makeArt() {
      const { canvas, context } = compose.canvasOf(this.pixels.width, this.pixels.height);
      if (this.recipe.removeBackground) {
        const { tolerance, enclosed, strokes, fill, byHand } = this.recipe.removeBackground;
        const cleared = removal.removeBackground(this.pixels.data, this.pixels.width, this.pixels.height, tolerance, enclosed, brush.maskOf(strokes, this.pixels.width, this.pixels.height, fill), byHand);
        context.putImageData(new ImageData(cleared, this.pixels.width, this.pixels.height), 0, 0);
      } else {
        context.putImageData(this.pixels, 0, 0);
      }
      this.art = canvas;
    }

    /** Whether the token is the art alone, in its own proportions: nothing gives it a disc. */
    get whole() {
      return !this.recipe.frame && !this.recipe.backdrop;
    }

    set(changes) {
      this.recipe = { ...this.recipe, ...changes };
      if ('removeBackground' in changes) this.makeArt();
      if (this.whole) this.recipe.cutout = null;
      this.redraw();
    }

    /**
     * What a template gives a recipe: its id, its frame and its backdrop. A frame or a backdrop that
     * has left the library since is left out and named in `missing`. Nothing for a template that is gone.
     */
    templateLook(id, missing = []) {
      const template = this.store.template(id);
      if (!template) return {};
      const look = lookOf(template);
      if (look.frame && !this.store.entry('frame', look.frame.id)) { look.frame = null; missing.push('frame'); }
      if (look.backdrop && look.backdrop.kind === 'image' && !this.store.entry('backdrop', look.backdrop.id)) { look.backdrop = null; missing.push('backdrop'); }
      return { template: template.id, ...look };
    }

    /** Gives the token a template's look, or with '' lets go of the template and leaves the look as it is. */
    useTemplate(id) {
      const missing = [];
      const look = this.templateLook(id, missing);
      this.set(look.template ? look : { template: '' });
      if (missing.length > 0) new Notice(`ATM: the template "${this.store.template(id).name}" names a ${missing.join(' and a ')} that ${missing.length === 1 ? 'is' : 'are'} no longer in the library. The token is drawn without ${missing.length === 1 ? 'it' : 'them'}.`);
    }

    async picture(kind, id) {
      const key = `${kind}|${id}`;
      if (!this.pictures.has(key)) {
        const entry = this.store.entry(kind, id);
        if (!entry) return null;
        this.pictures.set(key, await this.store.bitmap(kind, entry));
      }
      return this.pictures.get(key);
    }

    /**
     * The token's picture. `shape` stands in for the recipe's cutout while one is being drawn, `art`
     * for the art where a moving picture is drawn frame by frame.
     */
    async compose(maxSide, shape, art) {
      if (this.whole) return { canvas: this.art, frameShare: 1, side: 1 };
      const { recipe } = this;
      const entry = recipe.frame ? this.store.entry('frame', recipe.frame.id) : null;
      const framePicture = entry ? await this.picture('frame', entry.id) : null;
      const backdropPicture = recipe.backdrop && recipe.backdrop.kind === 'image' ? await this.picture('backdrop', recipe.backdrop.id) : null;
      return compose.composeToken({
        art: art || this.art,
        placement: recipe.art,
        backdrop: recipe.backdrop && recipe.backdrop.kind === 'color' ? { color: recipe.backdrop.color } : backdropPicture ? { picture: backdropPicture } : null,
        frame: framePicture ? { picture: framePicture, opening: entry.opening, color: entry.tint ? recipe.frame.color || null : null } : null,
        shape: shape === undefined ? recipe.cutout : shape,
        maxSide,
      });
    }

    /** Draws the token on the right, once per frame at most; a late answer for an older state is dropped. */
    redraw() {
      const turn = ++this.drawn;
      this.contentEl.win.requestAnimationFrame(async () => {
        if (turn !== this.drawn) return;
        this.shown.toggleClass('is-empty', !this.art);
        if (!this.art) { this.shown.setText('The token shows here once you have chosen a picture.'); this.note.empty(); return; }
        try {
          const made = this.facts.moving && isPlain(this.recipe) ? { canvas: parts.player(this.source), frameShare: 1, side: 1 } : await this.compose(PREVIEW_SIDE);
          if (turn !== this.drawn) return;
          this.frameShare = made.frameShare;
          this.side = made.side || STAGE;
          this.shown.empty();
          this.shown.appendChild(made.canvas);
          this.shown.toggleClass('is-movable', !this.whole);
          this.note.setText(parts.noteFor(this));
        } catch (error) {
          console.error('[ATM] Could not draw the token', error);
        }
      });
    }

    press(event) {
      if (event.button !== 0 || this.whole || !this.art) return;
      this.pull = { x: event.clientX, y: event.clientY, art: this.recipe.art };
      this.shown.setPointerCapture(event.pointerId);
    }

    /** Pulling the token moves the art under the frame. */
    drag(event) {
      if (!this.pull) return;
      const perPixel = this.side / this.shown.getBoundingClientRect().width;
      const { art } = this.pull;
      this.set({ art: { ...art, x: Math.max(-1, Math.min(1, art.x + (event.clientX - this.pull.x) * perPixel)), y: Math.max(-1, Math.min(1, art.y + (event.clientY - this.pull.y) * perPixel)) } });
    }

    wheel(event) {
      if (this.whole || !this.art) return;
      event.preventDefault();
      const zoom = Math.max(1, Math.min(3, this.recipe.art.zoom * (event.deltaY < 0 ? 1.05 : 1 / 1.05)));
      this.set({ art: { ...this.recipe.art, zoom } });
      if (this.steps[this.step].id === 'picture') this.go(this.step);
    }

    go(step) {
      const from = this.step;
      // A step drawn again, after a choice in it, stays where the user had scrolled to
      const scrolled = this.body.scrollTop;
      this.step = Math.max(0, Math.min(this.steps.length - 1, step));
      this.nav.empty();
      this.steps.forEach((entry, at) => {
        const button = this.nav.createEl('button', { cls: `atm-studio__step${at === this.step ? ' is-current' : ''}`, attr: { type: 'button', 'aria-current': at === this.step ? 'step' : 'false' } });
        button.createSpan({ text: String(at + 1), cls: 'atm-studio__number' });
        const words = button.createSpan();
        words.createDiv({ text: entry.label });
        words.createDiv({ text: entry.state(), cls: 'atm-studio__state' });
        button.disabled = !this.art && at > 0;
        button.addEventListener('click', () => this.go(at));
      });
      this.body.empty();
      this.steps[this.step].draw(this.body);
      this.back.disabled = this.step === 0;
      this.next.disabled = !this.art;
      const last = this.step === this.steps.length - 1;
      this.next.setText(last ? (this.start.done ? 'Done' : this.editing ? 'Save token' : 'Create token') : 'Next');
      this.find.setText(this.editing ? 'Save and find in Atlas' : 'Create and find in Atlas');
      this.find.toggleClass('atm-hidden', !last || Boolean(this.start.done));
      this.find.disabled = !this.art;
      this.body.scrollTop = this.step === from ? scrolled : 0;
      this.markMore();
      this.redraw();
    }

    /** Shows "More below" while the step has rows under the fold. */
    markMore() {
      const left = this.body.scrollHeight - this.body.scrollTop - this.body.clientHeight;
      this.more.toggleClass('atm-hidden', left < 12);
    }

    /** Opens the cutout editor over the studio; a new cutout starts as the art above the disc's middle. */
    drawCutout() {
      const stage = compose.stagePicture(this.art, this.recipe.art, 900);
      new parts.CutoutEditor(this.app, {
        name: this.recipe.name || 'Token',
        artUrl: stage.toDataURL('image/png'),
        shape: this.recipe.cutout,
        reach: 0.5,
        disc: 1 / STAGE,
        preview: async (shape) => (await this.compose(PREVIEW_SIDE, shape)).canvas,
        save: (shape) => { this.set({ cutout: shape || defaultShape(0.5) }); this.go(this.step); },
      }).open();
    }

    /**
     * Opens background removal over the studio: what it finds by itself, and the brush to correct that.
     * A picture with no plain background to find, a see-through one or one with a busy background, gets
     * the brush alone: what is painted "keep" stays and the rest comes off, or single parts are painted
     * away. Nothing changes until the user applies it.
     */
    paintMask() {
      const removing = this.recipe.removeBackground;
      const byHand = removing ? removing.byHand === true : !this.facts.plain;
      const { canvas, context } = compose.canvasOf(this.pixels.width, this.pixels.height);
      context.putImageData(this.pixels, 0, 0);
      new parts.MaskEditor(this.app, {
        name: this.recipe.name || 'Token',
        picture: canvas,
        // A picture whose background is not being removed yet starts from what removal does by itself
        tolerance: removing ? removing.tolerance : DEFAULT_TOLERANCE,
        enclosed: removing ? removing.enclosed : false,
        fill: removing ? removing.fill : true,
        byHand,
        // A see-through picture mostly has a part to lose, a shadow; a busy background is lost by saying what to keep
        mode: byHand && this.facts.transparent ? 'remove' : 'keep',
        strokes: removing ? removing.strokes || [] : [],
        // By hand, nothing goes until something is painted
        save: (kept) => { this.set({ removeBackground: kept.byHand && kept.strokes.length === 0 ? null : kept }); this.go(this.step); },
      }).open();
    }

    /** The finished token's picture as it is stored: its bytes and its file's extension. */
    async finished() {
      let data = this.source.bytes;
      let extension = this.source.extension;
      if (!isPlain(this.recipe)) {
        if (this.facts.moving) new Notice('ATM: recording the moving token; this takes as long as its loop runs.');
        const made = this.facts.moving ? await parts.record(this) : { blob: await compose.blobOf((await this.compose(compose.MAX_SIDE)).canvas, 'image/webp', 0.92), extension: 'webp' };
        data = await made.blob.arrayBuffer();
        extension = made.extension;
      } else if (!this.facts.moving && extension !== 'webp' && !isAnimated(data)) {
        // A still that is the token as it is, is stored as Atlas stores stills: as WebP, where that is smaller
        const smaller = await convert.toWebp(data);
        if (smaller.byteLength < data.byteLength) { data = smaller; extension = 'webp'; }
      }
      return { data, extension };
    }

    /**
     * Whether Atlas draws this token from its parts: a still with a frame or a backdrop, where
     * Atlas can (`store.js` `canSaveLooks`). A token that is its picture alone has no parts.
     */
    drawnByAtlas() {
      return !this.whole && !this.facts.moving && this.store.canSaveLooks();
    }

    /** The parts of the look Atlas draws the token from (`store.js` `writeLook`); null where the token is its picture alone. */
    async look() {
      if (!this.drawnByAtlas()) return null;
      const { recipe } = this;
      // A frame that has left the library is not drawn (`compose`), and the token wears no ring
      const frame = (recipe.frame && this.store.entry('frame', recipe.frame.id)) || null;
      const made = compose.composeLook({ art: this.art, placement: recipe.art, shape: recipe.cutout, ringed: Boolean(frame) });
      const bytes = async (canvas, type, quality) => (await compose.blobOf(canvas, type, quality)).arrayBuffer();
      return { frame, color: frame && frame.tint ? recipe.frame.color || null : null, backdrop: recipe.backdrop, box: made.box, art: { data: await bytes(made.art, 'image/webp', 0.92), extension: 'webp' }, mask: made.mask ? { data: await bytes(made.mask, 'image/png'), extension: 'png' } : null };
    }

    /** Writes the token down: a copy of its source for later edits, and the token in Atlas' library. Answers the recipe as kept. */
    async keep() {
      const name = this.recipe.name.trim();
      const { data, extension } = await this.finished();
      const source = this.source.isNew ? await this.store.keepSource(name, this.source.bytes, this.source.extension) : this.recipe.source;
      const recipe = { ...this.recipe, name, source };
      // A link left as it was is not stated: Atlas may have changed it while the studio was open, and that holds
      if (linkOf(recipe.statblock) === this.linked) delete recipe.statblock;
      return this.store.saveToken(recipe, data, extension, await this.look());
    }

    /**
     * Makes the token: the picture, a copy of its source for later edits, and the token in Atlas' library.
     * With `find`, the user is then shown the way to it in Atlas: ATM cannot place a token on a map itself.
     */
    async create(find) {
      const name = this.recipe.name.trim();
      if (name === '') { new Notice('ATM: give the token a name.'); return; }
      if (!this.recipe.collection) { new Notice('ATM: choose a collection.'); return; }
      if (this.adopting === 'keep' && !this.recipe.frame) { new Notice('ATM: choose a frame for the token first.'); return; }
      // One of many being added: the list it came from keeps the recipe and saves it there
      if (this.start.done) { this.start.done({ ...this.recipe, name }); this.close(); return; }
      this.next.disabled = true;
      this.find.disabled = true;
      try {
        const before = this.recipe.imagePath;
        const kept = await this.keep();
        if (find) await this.showTheWay(kept);
        else new Notice(this.editing ? `ATM: "${name}" is updated.` : `ATM: "${name}" is in the collection "${this.recipe.collection}".`);
        // A look names the token's ring for every map, and Atlas follows it on placed tokens: only a token that stays a picture needs the switch on each map
        if (this.adopting && this.start.token.ring && !kept.atlasLook) await this.ringsOff([before, kept.imagePath]);
        this.close();
      } catch (error) {
        console.error('[ATM] Could not make the token', error);
        new Notice('ATM: the token could not be made, see the console.');
        this.next.disabled = false;
        this.find.disabled = false;
      }
    }

    /** Says where the token is in Atlas, with its name copied for the asset manager's search. The notice stays until it is clicked. */
    async showTheWay(recipe) {
      let copied = true;
      try {
        await navigator.clipboard.writeText(recipe.name);
      } catch {
        copied = false;
      }
      const place = [recipe.collection, ...recipe.folder.split('/').filter(Boolean)].join(' › ');
      new Notice(`ATM: "${recipe.name}" is in Atlas' asset manager under ${place}. ${copied ? 'Its name is copied: paste it into the asset manager\'s search' : 'Search for its name in the asset manager'} and click the token to place it on the map.`, 0);
    }

    /**
     * A token that had Atlas' ring has none from now on: its picture holds its own frame. The tokens
     * of it already on maps carry the ring themselves, so it is taken off them where their map is closed.
     */
    async ringsOff(paths) {
      const result = await this.store.takeRingsOff(paths.filter(Boolean));
      if (result.tokens > 0) new Notice(`ATM: took Atlas' ring off ${result.tokens} placed token${result.tokens === 1 ? '' : 's'} in ${result.maps} map${result.maps === 1 ? '' : 's'}.`);
      if (result.open.length > 0) new Notice(`ATM: ${result.open.length === 1 ? 'an open map still shows' : 'open maps still show'} Atlas' ring on this token: ${result.open.map((path) => path.slice(path.lastIndexOf('/') + 1)).join(', ')}. Close ${result.open.length === 1 ? 'it' : 'them'} and run "Take Atlas' ring off placed tokens" from the command palette.`, 0);
    }
  };
};

module.exports.extensionOf = extensionOf;
module.exports.MOVING = MOVING;
module.exports.STILL = STILL;
