/*
 * The studio's steps: what each offers and how it reads when the user looks down the list.
 * Each step is `{ id, label, state(), draw(host) }`; `studio` is the window they belong to.
 */
const { isPlain, MIN_ZOOM, MAX_ZOOM } = require('./recipe.js');
const { isBrush } = require('./cutoutShape.js');
const atlas = require('./atlasFiles.js');
const { folderOf } = require('./tokenModel.js');
const looks = require('./templateModel.js');

/** Atlas' token sizes, as the size multiplier a record stores. */
const SIZES = [['0.75', 'Tiny'], ['0.875', 'Small'], ['1', 'Medium'], ['1.5', 'Large'], ['2', 'Huge'], ['2.5', 'Gargantuan']];
const PICTURES = 'image/png,image/jpeg,image/webp,image/gif,video/webm,video/mp4';
const PICTURE_FILE = /\.(png|jpe?g|webp|gif|webm|mp4)$/i;
const NEW_ONE = '\u0000new';
const DEFAULT_COLOR = '#3b4a5a';
const SMALL_FRAME = 0.999;

/** What the studio says under the token. */
function noteFor(studio) {
  if (studio.facts.moving && isPlain(studio.recipe)) return 'A moving picture is kept as it is and plays on the map.';
  if (studio.whole) return 'No frame and no backdrop: the token is the whole picture.';
  const words = ['Pull the token to move the art, scroll to zoom.'];
  if (studio.facts.moving) words.push('This shows the first frame. The moving token is recorded as a looping video when you create it, which takes as long as the loop runs.');
  if (studio.frameShare < SMALL_FRAME && studio.drawnByAtlas && studio.drawnByAtlas()) words.push('Saved as an Atlas look: on the map the frame keeps its full size and the art reaches past the token\'s square.');
  else if (studio.drawnByAtlas && studio.drawnByAtlas()) words.push('Saved as an Atlas look: its ring, color, backdrop and art, and from Atlas 0.26 whether it is drawn in 3D, can be changed in Atlas too.');
  else if (studio.frameShare < SMALL_FRAME) words.push(`The cutout reaches past the frame, so the frame is drawn at ${Math.round(studio.frameShare * 100)}% of the token's square.`);
  if (studio.changedInAtlas && studio.changedInAtlas.length > 0) words.push(`Changed in Atlas since you saved this token here: ${listOf(studio.changedInAtlas)}. Saving here puts ATM's version back; cancel to keep what Atlas has.`);
  return words.join(' ');
}

/** A list in words: "ring", "ring and art", "ring, ring color and art". */
function listOf(words) {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

function steps(obsidian, parts, studio) {
  const { Setting, FuzzySuggestModal, Notice, Modal } = obsidian;

  /** Asks for a template's name: `ask.title` and `ask.action` say what for, `ask.name` is the name it has, `ask.except` the template that may keep its name. */
  class TemplateName extends Modal {
    constructor(app, ask, done) {
      super(app);
      this.ask = ask;
      this.done = done;
      this.name = ask.name || '';
    }

    onOpen() {
      this.modalEl.addClass('atm-template-modal');
      this.titleEl.setText(this.ask.title);
      new Setting(this.contentEl).setName('Template name').setDesc('What the tokens of this look have in common: Standard Monster, Moon Tribe.').addText((text) => text.setValue(this.name).onChange((value) => { this.name = value; }));
      new Setting(this.contentEl)
        .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
        .addButton((button) => button.setButtonText(this.ask.action).setCta().onClick(() => {
          const name = looks.nameOf(this.name);
          if (name === '') { new Notice('ATM: give the template a name.'); return; }
          if (looks.nameTaken(studio.store.templates, name, this.ask.except)) { new Notice(`ATM: there is a template "${name}" already.`); return; }
          this.close();
          this.done(name);
        }));
    }

    onClose() { this.contentEl.empty(); }
  }

  class VaultPicture extends FuzzySuggestModal {
    getItems() { return this.app.vault.getFiles().filter((file) => PICTURE_FILE.test(file.path) && !file.path.startsWith('ATM/sources/')); }
    getItemText(file) { return file.path; }
    onChooseItem(file) { take(() => studio.takePath(file.path)); }
  }

  /** The vault's statblocks to choose one from, by name; the folder tells two of a name apart. */
  class StatblockPicker extends FuzzySuggestModal {
    constructor(app, entries, choose) {
      super(app);
      this.entries = entries;
      this.choose = choose;
      if (this.setPlaceholder) this.setPlaceholder('Search the vault\'s statblocks by name or folder');
    }

    getItems() { return this.entries; }
    getItemText(entry) { return entry.folder === '' ? entry.name : `${entry.name} (${entry.folder})`; }
    onChooseItem(entry) { this.choose(entry); }
  }

  /** Reads a newly chosen picture and draws the step again; a file that is no picture is said so. */
  async function take(read) {
    try {
      await read();
    } catch (error) {
      console.error('[ATM] Could not read the picture', error);
      new Notice('ATM: that file could not be read as a picture.');
    }
    studio.go(studio.step);
  }

  function heading(host, title, text) {
    host.createEl('h3', { text: title });
    if (text) host.createEl('p', { text, cls: 'atm-studio__hint' });
  }

  function picture(host) {
    const about = studio.adopting === 'keep' && studio.wholeArt ? 'The whole picture Atlas keeps for this token, before it was cropped into Atlas\' ring. Choose another here to replace it.'
      : studio.adopting === 'keep' ? 'The picture Atlas keeps for this token: at most 400 pixels wide, and all Atlas has of it. For a sharper token, choose the original picture here.'
      : studio.adopting ? 'Choose the new picture for this token. It keeps its name, its collection and its place on your maps.'
        : studio.editing ? 'The picture this token was made from. Choose another to replace it.' : 'A portrait or any image: PNG, JPG or WebP, or a moving GIF, WebM or MP4.';
    heading(host, 'Picture', about);
    const drop = host.createEl('button', { cls: 'atm-studio__drop', attr: { type: 'button' } });
    drop.createDiv({ text: studio.source ? studio.source.name.slice(studio.source.name.lastIndexOf('/') + 1) : 'Drop a picture here' });
    drop.createDiv({ text: studio.source ? 'Drop or click to choose another' : 'or click to choose a file', cls: 'atm-studio__state' });
    const input = host.createEl('input', { attr: { type: 'file', accept: PICTURES }, cls: 'atm-hidden' });
    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { if (input.files && input.files[0]) take(() => studio.takeFile(input.files[0])); });
    drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.addClass('is-over'); });
    drop.addEventListener('dragleave', () => drop.removeClass('is-over'));
    drop.addEventListener('drop', (event) => {
      event.preventDefault();
      drop.removeClass('is-over');
      const file = event.dataTransfer && event.dataTransfer.files[0];
      if (file) take(() => studio.takeFile(file));
    });
    new Setting(host).setName('From the vault').setDesc('A picture that is already in this vault.').addButton((button) => button.setButtonText('Choose from vault').onClick(() => new VaultPicture(studio.app).open()));
    template(host);
    if (!studio.art) return;
    new Setting(host).setName('Zoom').setDesc(studio.whole ? 'Used once the token has a frame or a backdrop.' : 'How large the art is inside the frame.')
      .addSlider((slider) => slider.setLimits(MIN_ZOOM, MAX_ZOOM, 0.01).setValue(studio.recipe.art.zoom).setDisabled(studio.whole).onChange((zoom) => studio.set({ art: { ...studio.recipe.art, zoom } })))
      .addExtraButton((button) => button.setIcon('reset').setTooltip('Center the art again').onClick(() => { studio.set({ art: { zoom: 1, x: 0, y: 0 } }); studio.go(studio.step); }));
  }

  /** The template the token takes its frame, frame color and backdrop from, chosen beside the picture. */
  function template(host) {
    const templates = looks.byName(studio.store.templates);
    const using = studio.store.template(studio.recipe.template);
    new Setting(host).setName('Use template')
      .setDesc(templates.length === 0 ? 'No templates yet. Choose a frame, its color and a backdrop for a token, then save them as a template on the Finish step.' : 'A template sets the frame, the frame\'s color and the backdrop at once. They can still be changed in their steps.')
      .addToggle((toggle) => toggle.setValue(Boolean(using)).setDisabled(templates.length === 0).onChange((on) => {
        studio.useTemplate(on ? (studio.store.template(studio.store.lastTemplate) || templates[0]).id : '');
        studio.go(studio.step);
      }));
    if (!using) return;
    new Setting(host).setName('Template').setDesc(studio.art ? 'The token on the right shows it.' : 'The token shows it once you have chosen a picture.').addDropdown((dropdown) => {
      for (const entry of templates) dropdown.addOption(entry.id, entry.name);
      dropdown.setValue(using.id).onChange((id) => { studio.useTemplate(id); studio.go(studio.step); });
    });
  }

  /**
   * The Finish step's template options: the token's look written back into its template, kept as a
   * new one, and the template renamed or deleted. A change to a template is for the tokens made
   * after it; the ones made before keep their look.
   */
  function templateOptions(host) {
    const { store } = studio;
    const using = store.template(studio.recipe.template);
    const look = looks.lookOf(studio.recipe);
    const changed = Boolean(using) && !looks.sameLook(using, look);
    const fail = (error) => { console.error('[ATM] Could not keep the template', error); new Notice('ATM: the template could not be saved, see the console.'); };
    host.createEl('h4', { text: 'Template options' });
    const words = !using ? 'A template keeps this token\'s frame, frame color and backdrop for the tokens you make next.'
      : changed ? `This token started from "${using.name}", and its frame, frame color or backdrop differ from it now.` : `This token uses "${using.name}".`;
    host.createEl('p', { text: words, cls: 'atm-studio__hint atm-studio__template' });
    const row = new Setting(host).setName('Template').setDesc(looks.isBare(look) ? 'This token has no frame and no backdrop: there is nothing for a template to keep.' : 'Tokens made before keep their look.');
    row.addButton((button) => button.setButtonText('Update Template').setDisabled(!changed || looks.isBare(look)).onClick(() => {
      store.changeTemplate(using.id, look).then(() => new Notice(`ATM: "${using.name}" is updated.`), fail);
    }));
    row.addButton((button) => button.setButtonText('Save as New Template').setDisabled(looks.isBare(look)).onClick(() => {
      new TemplateName(studio.app, { title: 'Save as new template', action: 'Save template' }, (name) => {
        store.addTemplate(name, look).then((made) => { studio.recipe.template = made.id; studio.go(studio.step); new Notice(`ATM: the template "${made.name}" is saved.`); }, fail);
      }).open();
    }));
    if (!using) return;
    new Setting(host).setName(`"${using.name}"`).setDesc('Deleting a template leaves the tokens made from it as they are.')
      .addButton((button) => button.setButtonText('Rename').onClick(() => {
        new TemplateName(studio.app, { title: `Rename "${using.name}"`, action: 'Rename', name: using.name, except: using.id }, (name) => { store.changeTemplate(using.id, { name }).catch(fail); }).open();
      }))
      .addButton((button) => button.setButtonText('Delete').onClick(() => {
        studio.recipe.template = '';
        store.removeTemplate(using.id).then(() => new Notice(`ATM: the template "${using.name}" is deleted.`), fail);
      }));
  }

  function background(host) {
    heading(host, 'Background', 'Optional. Take a plain background off the picture, and put a backdrop behind see-through art.');
    const removing = studio.recipe.removeBackground;
    // A moving picture is recorded frame by frame as it is: nothing is taken off it
    if (!studio.facts.moving || removing) {
      const strokes = removing ? removing.strokes || [] : [];
      const count = `${strokes.length} brush stroke${strokes.length === 1 ? '' : 's'}`;
      const row = new Setting(host).setName('Remove the background')
        .setDesc(removing && removing.byHand ? `The background is removed by brush, with ${count}. Open it to change what is kept and what is removed.`
          : removing ? `The background is removed${strokes.length > 0 ? `, with ${count}` : ''}. Open it to change how much is taken or to paint what to keep and remove.`
            : studio.facts.plain ? 'This picture has a plain background: white, one color or an even gradient. ATM finds it, and a brush corrects what it gets wrong.'
              : studio.facts.transparent ? 'This picture is see-through already, so ATM takes nothing off by itself. With the brush, paint away what should not show, such as a shadow, or paint what to keep and the rest comes off.'
                : 'ATM finds no plain background in this picture: white, one color or an even gradient. With the brush, paint the figure or draw round it to keep it, and the rest comes off.')
        .addButton((button) => button.setButtonText(removing ? 'Adjust' : 'Remove the background').setCta().onClick(() => studio.paintMask()));
      if (removing) row.addButton((button) => button.setButtonText('Put it back').onClick(() => { studio.set({ removeBackground: null }); studio.go(studio.step); }));
    }
    if (!studio.facts.plain && !studio.facts.transparent && !removing) {
      host.createEl('p', { text: 'This picture has no see-through areas yet, so a backdrop would not show behind it.', cls: 'atm-studio__hint' });
    }
    const backdrop = studio.recipe.backdrop;
    new Setting(host).setName('Color backdrop').setDesc('One color behind the art.')
      .addToggle((toggle) => toggle.setValue(Boolean(backdrop && backdrop.kind === 'color')).onChange((on) => { studio.set({ backdrop: on ? { kind: 'color', color: DEFAULT_COLOR } : null }); studio.go(studio.step); }))
      .addColorPicker((picker) => picker.setValue(backdrop && backdrop.kind === 'color' ? backdrop.color : DEFAULT_COLOR).setDisabled(!(backdrop && backdrop.kind === 'color')).onChange((color) => studio.set({ backdrop: { kind: 'color', color } })));
    host.createEl('h4', { text: 'Backdrop pictures' });
    parts.libraryGrid(studio.app, studio.store, host.createDiv(), {
      kind: 'backdrop',
      fold: true,
      view: studio.libraries.backdrop,
      picked: () => (studio.recipe.backdrop && studio.recipe.backdrop.kind === 'image' ? studio.recipe.backdrop.id : studio.recipe.backdrop ? undefined : null),
      pick: (id) => { studio.set({ backdrop: id ? { kind: 'image', id } : null }); studio.go(studio.step); },
    });
  }

  function frame(host) {
    heading(host, 'Frame', 'Optional. The ring or border around the token.');
    const chosen = studio.recipe.frame ? studio.store.entry('frame', studio.recipe.frame.id) : null;
    if (chosen && chosen.tint) {
      const color = studio.recipe.frame.color;
      new Setting(host).setName('Frame color').setDesc('This frame is gray and takes a color.')
        .addToggle((toggle) => toggle.setValue(Boolean(color)).onChange((on) => { studio.set({ frame: on ? { id: chosen.id, color: '#c9a227' } : { id: chosen.id } }); studio.go(studio.step); }))
        .addColorPicker((picker) => picker.setValue(color || '#c9a227').setDisabled(!color).onChange((value) => studio.set({ frame: { id: chosen.id, color: value } })));
    }
    parts.libraryGrid(studio.app, studio.store, host.createDiv(), {
      kind: 'frame',
      fold: true,
      view: studio.libraries.frame,
      picked: () => (studio.recipe.frame ? studio.recipe.frame.id : null),
      pick: (id) => { studio.set({ frame: id ? { id } : null }); studio.go(studio.step); },
    });
  }

  function cutout(host) {
    heading(host, 'Cutout', 'Optional. Let part of the art show over the frame: a head, a weapon, a wing. Skip this and the token stays inside its frame.');
    if (studio.whole) { host.createEl('p', { text: 'A cutout needs a frame or a backdrop to rise over. Choose one first.', cls: 'atm-studio__hint' }); return; }
    const has = Boolean(studio.recipe.cutout);
    const row = new Setting(host).setName(has ? 'This token has a cutout' : 'No cutout').setDesc(has ? `The area you ${isBrush(studio.recipe.cutout) ? 'painted' : 'drew'} shows over the frame.` : 'Mark the area of the art that should show over the frame: plot lines around a simple one, or paint a detailed one with the brush.');
    row.addButton((button) => button.setCta().setButtonText(has ? 'Change the cutout' : 'Draw a cutout').onClick(() => studio.drawCutout()));
    if (has) row.addButton((button) => button.setButtonText('Remove').onClick(() => { studio.set({ cutout: null }); studio.go(studio.step); }));
    host.createEl('p', { text: 'Atlas draws a token inside its square. What rises over the frame needs room in that square, so the frame of a cutout token is drawn a little smaller than a token without one.', cls: 'atm-studio__hint' });
  }

  /**
   * The token's tags: a field for typing them, and the tags the chosen collection registers in Atlas
   * to switch on and off. A typed tag the collection lacks is kept on the token; Atlas lists the token
   * under it once the user makes a tag of that name in the asset manager.
   */
  function tags(host, registered) {
    const words = registered.length === 0 ? 'This collection has no tags for tokens in Atlas yet. Type tags with commas between them.' : 'Choose from the collection\'s tags in Atlas, or type tags with commas between them.';
    const row = new Setting(host).setName('Tags');
    let field = null;
    const chips = new Map();
    // The chips and the note follow the tags as they are typed, without drawing the step again: that would take the field away from under the user
    const show = () => {
      const carried = studio.recipe.tags;
      const unknown = carried.filter((tag) => !registered.some((name) => atlas.isTag(tag, name)));
      row.setDesc(unknown.length === 0 ? words : `${words} Atlas lists the token under ${unknown.map((tag) => `"${tag}"`).join(', ')} once you make a tag of that name in its asset manager.`);
      for (const [name, chip] of chips) {
        const on = carried.some((tag) => atlas.isTag(tag, name));
        chip.classList.toggle('is-on', on);
        chip.setAttribute('aria-pressed', String(on));
      }
    };
    row.addText((text) => { field = text; text.setValue(studio.recipe.tags.join(', ')).onChange((value) => { studio.recipe.tags = atlas.tagsOf(value); show(); }); });
    if (registered.length > 0) {
      const group = host.createDiv({ cls: 'atm-library__tags atm-studio__tags', attr: { role: 'group', 'aria-label': 'Atlas\' tags in this collection' } });
      for (const name of registered) {
        const chip = group.createEl('button', { text: name, cls: 'atm-chip', attr: { type: 'button' } });
        chip.addEventListener('click', () => { studio.recipe.tags = atlas.toggleTag(studio.recipe.tags, name); field.setValue(studio.recipe.tags.join(', ')); show(); });
        chips.set(name, chip);
      }
    }
    show();
  }

  /**
   * The statblock the token links in Atlas: a note of the vault, written into the token's record.
   * Atlas reads it when the token is placed, so the tokens already on maps keep what they have.
   */
  function statblock(host) {
    const path = studio.recipe.statblock || '';
    const linked = path === '' ? null : studio.store.statblockAt(path);
    const about = !linked ? 'Optional. The statblock note Atlas gives this token when you place it on a map.'
      : linked.missing ? `Linked to "${path}", which is not in the vault. Choose another statblock, or remove the link.`
        : `Linked to "${linked.name}" (${path}).`;
    const row = new Setting(host).setName('Statblock').setDesc(about);
    row.addButton((button) => button.setButtonText(linked ? 'Change' : 'Choose statblock').onClick(async () => {
      let entries = [];
      try {
        entries = await studio.store.statblocks();
      } catch (error) {
        console.error('[ATM] Could not list the statblocks', error);
      }
      if (entries.length === 0) { new Notice('ATM: this vault has no statblock notes yet. Make one in Atlas or with Fantasy Statblocks, then link it here.'); return; }
      new StatblockPicker(studio.app, entries, (entry) => { studio.recipe.statblock = entry.path; studio.go(studio.step); }).open();
    }));
    if (linked) row.addButton((button) => button.setButtonText('Remove link').onClick(() => { studio.recipe.statblock = ''; studio.go(studio.step); }));
    if (studio.editing && path !== studio.linked) {
      const words = path === '' ? 'Tokens of it already on maps keep the statblock they have. To take it off those too, use "Unlink statblock" on the token in Atlas\' asset manager instead.'
        : 'This holds for the tokens you place from now on. Tokens of it already on maps keep the statblock they have, and the statblock\'s own picture stays as it is: for those, use "Link statblock…" on the token in Atlas\' asset manager instead.';
      host.createEl('p', { text: words, cls: 'atm-studio__hint atm-studio__statblock' });
    }
  }

  function finish(host) {
    heading(host, 'Finish', studio.editing ? 'Saving draws the token again; tokens of it already on maps show the new picture.' : 'The token goes into Atlas\' asset manager, in the collection you choose.');
    if (studio.adopting && studio.start.token.ring && studio.drawnByAtlas && studio.drawnByAtlas()) host.createEl('p', { text: 'Atlas draws its own ring around this token now. Saving replaces that ring with what you set here, on every map.', cls: 'atm-studio__hint' });
    else if (studio.adopting && studio.start.token.ring) host.createEl('p', { text: 'Atlas draws its own ring around this token now. Saving switches that ring off, here and on closed maps: the token\'s picture is all that shows from then on.', cls: 'atm-studio__hint' });
    const { recipe } = studio;
    new Setting(host).setName('Name').addText((text) => text.setValue(recipe.name).onChange((name) => { studio.recipe.name = name; }));
    new Setting(host).setName('Size').addDropdown((dropdown) => {
      for (const [value, label] of SIZES) dropdown.addOption(value, label);
      dropdown.setValue(String(SIZES.some(([value]) => Number(value) === recipe.size) ? recipe.size : 1)).onChange((value) => { studio.recipe.size = Number(value); });
    });
    const known = studio.collections.includes(recipe.collection);
    const collection = new Setting(host).setName(studio.editing ? 'Collection' : 'Add to collection');
    if (studio.editing) collection.setDesc('Choosing another moves the token there in Atlas\' asset manager.');
    collection.addDropdown((dropdown) => {
      for (const name of studio.collections) dropdown.addOption(name, name);
      dropdown.addOption(NEW_ONE, 'New collection…');
      dropdown.setValue(known ? recipe.collection : NEW_ONE).onChange((value) => { studio.recipe.collection = value === NEW_ONE ? '' : value; studio.go(studio.step); });
    });
    if (!known) {
      new Setting(host).setName('New collection\'s name').addText((text) => text.setValue(recipe.collection).onChange((value) => { studio.recipe.collection = atlas.collectionName(value) || ''; }));
    }
    tags(host, known ? studio.atlasTags.get(recipe.collection) || [] : []);
    const { folders } = studio.store;
    const filed = !studio.namingFolder && (recipe.folder === '' || folders.includes(recipe.folder));
    new Setting(host).setName('Folder').setDesc('The token\'s folder here and in Atlas\' asset manager.').addDropdown((dropdown) => {
      dropdown.addOption('', 'No folder');
      for (const path of folders) dropdown.addOption(path, path);
      dropdown.addOption(NEW_ONE, 'New folder…');
      dropdown.setValue(filed ? recipe.folder : NEW_ONE).onChange((value) => { studio.namingFolder = value === NEW_ONE; studio.recipe.folder = value === NEW_ONE ? '' : value; studio.go(studio.step); });
    });
    if (!filed) {
      new Setting(host).setName('New folder\'s name').setDesc('A "/" makes a folder inside another: Monsters/Goblins.').addText((text) => text.setValue(recipe.folder).onChange((value) => { studio.recipe.folder = folderOf(value); }));
    }
    new Setting(host).setName('Make player character').setDesc('Puts the token on the Players tab of Atlas\' asset manager.').addToggle((toggle) => toggle.setValue(recipe.playerCharacter).onChange((on) => { studio.recipe.playerCharacter = on; }));
    statblock(host);
    templateOptions(host);
  }

  return [
    { id: 'picture', label: 'Picture', draw: picture, state: () => (studio.art ? 'Chosen' : 'Choose one') },
    { id: 'background', label: 'Background', draw: background, state: () => [studio.recipe.removeBackground ? 'Removed' : null, studio.recipe.backdrop ? 'Backdrop' : null].filter(Boolean).join(', ') || 'None' },
    { id: 'frame', label: 'Frame', draw: frame, state: () => { const entry = studio.recipe.frame ? studio.store.entry('frame', studio.recipe.frame.id) : null; return entry ? entry.name : 'None'; } },
    { id: 'cutout', label: 'Cutout', draw: cutout, state: () => (isBrush(studio.recipe.cutout) ? 'Painted' : studio.recipe.cutout ? 'Drawn' : 'Skipped') },
    { id: 'finish', label: 'Finish', draw: finish, state: () => studio.recipe.collection || '' },
  ];
}

module.exports = { steps, noteFor, SIZES };
