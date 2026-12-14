/*
 * "Import from a link…": a window that takes a pasted link to a pack, downloads it (`packLink.js`)
 * and hands what came to the same review a pack file from the computer gets (`packs.js`). Nothing
 * enters ATM before the user has seen the pack and said so there.
 */
const link = require('./packLink.js');
const { sizeText } = require('./packModel.js');

module.exports = (obsidian, parts) => {
  const { Modal } = obsidian;

  class PackLink extends Modal {
    constructor(app, store) {
      super(app);
      this.store = store;
      this.busy = false;
    }

    onOpen() {
      this.modalEl.addClass('atm-pack-link');
      this.titleEl.setText('Import a pack from a link');
      const host = this.contentEl;
      host.empty();
      host.createEl('p', { text: 'Paste a share link from Dropbox or Google Drive, or the address of a pack file anywhere else. The file must be shared with anyone who has the link. ATM downloads it and shows you what is in it before anything is added.', cls: 'atm-pack__lead' });
      this.input = host.createEl('input', { cls: 'atm-pack-link__url', attr: { type: 'url', placeholder: 'https://…', 'aria-label': 'Link to a pack', spellcheck: 'false' } });
      this.input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); this.go(); } });
      this.said = host.createDiv({ cls: 'atm-pack-link__said', attr: { role: 'status', 'aria-live': 'polite' } });
      const foot = host.createDiv({ cls: 'atm-pack__foot' });
      foot.createSpan({ text: `At most ${sizeText(link.MOST_BYTES)}. A larger pack, or one from a place ATM cannot download from: save it with your browser and use "Import a pack…".`, cls: 'atm-pack__count' });
      this.button = foot.createEl('button', { text: 'Download and open', cls: 'mod-cta', attr: { type: 'button' } });
      this.button.addEventListener('click', () => this.go());
      this.input.focus();
    }

    say(text, wrong) {
      this.said.setText(text);
      this.said.toggleClass('is-wrong', wrong === true);
    }

    async go() {
      if (this.busy) return;
      if (typeof obsidian.requestUrl !== 'function') { this.say(`This Obsidian cannot download for ATM. ${link.MANUAL}`, true); return; }
      this.busy = true;
      this.button.disabled = true;
      this.say('Downloading…');
      let wrong;
      let read;
      try {
        const got = await link.fetchPack(obsidian.requestUrl, this.input.value);
        if (got.cause) console.warn('[ATM] Could not download the pack', got.cause);
        if (got.error) wrong = got.error;
        else {
          read = parts.readAny(got.bytes);
          if (read.error) wrong = `The link gave a file (${sizeText(got.bytes.length)}), but ${read.error.charAt(0).toLowerCase()}${read.error.slice(1)}`;
        }
      } catch (error) {
        console.error('[ATM] Could not read the pack from the link', error);
        wrong = `What the link gave could not be read. ${link.MANUAL}`;
      }
      this.busy = false;
      this.button.disabled = false;
      if (wrong) { this.say(wrong, true); return; }
      this.close();
      await parts.showPack(this.app, this.store, read);
    }
  }

  return { PackLink };
};
