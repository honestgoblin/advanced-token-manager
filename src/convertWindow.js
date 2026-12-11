/*
 * The window that converts a collection's token art to WebP: it says what would be converted and
 * what is left alone before anything is touched, and what came of it afterwards.
 */
const convert = require('./convertArt.js');

const WHY = {
  outside: 'outside Atlas\' folders, among your own files',
  moving: 'an animated picture, kept as it is',
  'no smaller': 'no smaller as WebP',
  'name taken': 'another file already has its name as WebP',
  failed: 'could not be converted, see the console',
};

/** A size as people read one: 340 KB, 2.4 MB. */
function sizeText(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

module.exports = (obsidian) => {
  const { Modal, Notice, Setting } = obsidian;

  class ConvertArt extends Modal {
    constructor(app, store) {
      super(app);
      this.store = store;
      this.collection = '';
      this.collections = [];
      this.tokens = [];
      this.working = false;
    }

    async onOpen() {
      this.modalEl.addClass('atm-convert');
      this.titleEl.setText('Convert token art to WebP');
      try {
        this.collections = await this.store.collections();
        this.tokens = await this.store.atlasTokens();
      } catch (error) {
        console.error('[ATM] Could not read Atlas\' tokens', error);
        new Notice('ATM: Atlas\' tokens could not be read, see the console.');
      }
      this.collection = this.collections.includes(this.store.lastCollection) ? this.store.lastCollection : this.collections[0] || '';
      this.draw();
    }

    draw() {
      const host = this.contentEl;
      host.empty();
      host.createEl('p', { text: `PNG and JPEG token pictures take far more room than they need. This writes them again as WebP, as Atlas does with what it imports, at up to ${convert.MAX_SIDE} pixels. Every token keeps its place on your maps. The pictures as they were go to Obsidian's trash.`, cls: 'atm-studio__hint' });
      if (this.collections.length === 0) { host.createEl('p', { text: 'There is no Atlas collection in this vault yet.', cls: 'atm-studio__hint' }); return; }
      new Setting(host).setName('Collection').addDropdown((dropdown) => {
        for (const name of this.collections) dropdown.addOption(name, name);
        dropdown.setValue(this.collection).onChange((value) => { this.collection = value; this.draw(); });
      });
      const { pictures, outside } = convert.plan(this.tokens, this.collection);
      const size = pictures.reduce((sum, picture) => sum + this.store.sizeOf(picture.path), 0);
      const state = host.createDiv({ cls: 'atm-convert__state' });
      state.createEl('p', { text: pictures.length === 0 ? 'No picture in this collection needs converting.' : `${pictures.length} picture${pictures.length === 1 ? '' : 's'} can be converted${size > 0 ? `, ${sizeText(size)} now` : ''}.` });
      if (outside.length > 0) state.createEl('p', { text: `${outside.length} picture${outside.length === 1 ? ' lies' : 's lie'} outside Atlas' folders, among your own files, and ${outside.length === 1 ? 'is' : 'are'} left alone.`, cls: 'atm-studio__hint' });
      this.progress = state.createEl('p', { cls: 'atm-studio__hint' });
      new Setting(host)
        .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
        .addButton((button) => button.setButtonText('Convert').setCta().onClick(() => { if (pictures.length > 0) this.run(); else new Notice('ATM: nothing to convert in this collection.'); }));
    }

    async run() {
      if (this.working) return;
      this.working = true;
      try {
        const result = await this.store.convertCollection(this.collection, (done, all) => { if (this.progress) this.progress.setText(`Converting ${done} of ${all}…`); });
        this.tokens = await this.store.atlasTokens();
        this.show(result);
      } catch (error) {
        console.error('[ATM] Could not convert the collection', error);
        new Notice('ATM: the collection could not be converted, see the console.');
      }
      this.working = false;
    }

    /** What came of it: how many, how much room, and each picture that was left with the reason. */
    show(result) {
      const host = this.contentEl;
      host.empty();
      host.createEl('p', { text: result.converted === 0 ? 'No picture was converted.' : `Converted ${result.converted} picture${result.converted === 1 ? '' : 's'} and saved ${sizeText(result.saved)}.` });
      if (result.left.length > 0) {
        host.createEl('p', { text: 'Left as they are:', cls: 'atm-studio__hint' });
        const list = host.createEl('ul', { cls: 'atm-convert__left' });
        for (const { path, why } of result.left) list.createEl('li', { text: `${path.slice(path.lastIndexOf('/') + 1)}: ${WHY[why] || why}` });
      }
      new Setting(host).addButton((button) => button.setButtonText('Done').setCta().onClick(() => this.close()));
    }

    onClose() { this.contentEl.empty(); }
  }

  return { ConvertArt };
};

module.exports.sizeText = sizeText;
