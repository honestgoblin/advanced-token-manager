/*
 * The brush's window: the picture with its background taken off, and a brush to correct that. The
 * user paints "keep" over a part of the figure the removal ate, or "remove" over background it
 * left, and sees the picture made again after every stroke. The strokes are kept as `brushMask.js`
 * describes them and go back to the studio on "Use these strokes".
 *
 * The picture is worked on here at no more than `SIDE` pixels, so that it is made again at once;
 * the studio makes it from the same strokes at its own size.
 */
const removal = require('./backgroundRemoval.js');
const brush = require('./brushMask.js');
const compose = require('./compose.js');

const SIDE = 640;
const ZOOM_STEP = 1.5;
const WHEEL_STEP = 1.15;
const MAX_ZOOM = 6;
/** The well's padding in pixels, as `styles.css` sets it. */
const WELL_PAD = 8;
const TINT = { keep: 'rgba(40, 170, 90, 0.45)', remove: 'rgba(210, 50, 50, 0.45)' };

module.exports = (obsidian) => {
  const { Modal, Notice, Setting } = obsidian;

  class MaskEditor extends Modal {
    /**
     * `ask.name` says whose picture; `ask.picture` is the source picture, anything a canvas draws;
     * `ask.tolerance` and `ask.enclosed` are the removal's settings; `ask.strokes` the strokes it
     * has; `ask.save(strokes)` keeps them.
     */
    constructor(app, ask) {
      super(app);
      this.ask = ask;
      this.strokes = brush.readStrokes(ask.strokes);
      this.mode = 'keep';
      this.size = 0.06;
      this.showStrokes = true;
      this.painting = null;
      this.zoom = 1;
      this.pointer = null;
    }

    onOpen() {
      this.modalEl.addClass('atm-mask-modal');
      this.titleEl.setText(`Brush: ${this.ask.name}`);
      const { picture } = this.ask;
      const scale = Math.min(1, SIDE / Math.max(picture.width, picture.height));
      this.width = Math.max(1, Math.round(picture.width * scale));
      this.height = Math.max(1, Math.round(picture.height * scale));
      this.pixels = compose.pixelsOf(picture, this.width, this.height);

      const panes = this.contentEl.createDiv({ cls: 'atm-mask__panes' });
      // The tools stand beside the picture, so that all of it shows without scrolling
      const side = panes.createDiv({ cls: 'atm-mask__side' });
      const tools = side.createDiv({ cls: 'atm-mask__tools' });
      this.modes = {};
      for (const [mode, label] of [['keep', 'Keep'], ['remove', 'Remove']]) {
        this.modes[mode] = tools.createEl('button', { text: label, cls: 'atm-chip', attr: { type: 'button', 'data-mode': mode } });
        this.modes[mode].addEventListener('click', () => { this.mode = mode; this.mark(); });
      }
      this.undoButton = tools.createEl('button', { text: 'Undo', attr: { type: 'button' } });
      this.undoButton.addEventListener('click', () => { this.strokes = this.strokes.slice(0, -1); this.make(); });
      this.clearButton = tools.createEl('button', { text: 'Clear all', attr: { type: 'button' } });
      this.clearButton.addEventListener('click', () => { this.strokes = []; this.make(); });
      new Setting(side).setName('Brush size').addSlider((slider) => slider.setLimits(brush.MIN_SIZE, 0.2, 0.005).setValue(this.size).onChange((size) => { this.size = size; this.ringAt(null); }));
      const zoom = side.createDiv({ cls: 'atm-mask__zoom', attr: { role: 'group', 'aria-label': 'Zoom' } });
      this.outButton = zoom.createEl('button', { text: '−', attr: { type: 'button', 'aria-label': 'Zoom out' } });
      this.zoomText = zoom.createSpan({ cls: 'atm-mask__zoomed' });
      this.inButton = zoom.createEl('button', { text: '+', attr: { type: 'button', 'aria-label': 'Zoom in' } });
      this.fitButton = zoom.createEl('button', { text: 'Fit', attr: { type: 'button', 'aria-label': 'Show the whole picture' } });
      this.outButton.addEventListener('click', () => this.zoomTo(this.zoom / ZOOM_STEP));
      this.inButton.addEventListener('click', () => this.zoomTo(this.zoom * ZOOM_STEP));
      this.fitButton.addEventListener('click', () => this.zoomTo(1));
      new Setting(side).setName('Show the strokes').setDesc('Green is kept, red is removed.').addToggle((toggle) => toggle.setValue(true).onChange((on) => { this.showStrokes = on; this.draw(); }));
      this.state = side.createEl('p', { cls: 'atm-studio__hint atm-mask__state' });
      side.createEl('p', { text: 'Paint over a part of the figure that went missing to keep it, or over background that stayed to remove it. A keep stroke is also a wall: removal does not pass it. Zoomed in, scroll to move over the picture.', cls: 'atm-studio__hint' });

      this.well = panes.createDiv({ cls: 'atm-mask__well' });
      this.sheet = this.well.createDiv({ cls: 'atm-mask__sheet' });
      this.canvas = this.sheet.createEl('canvas', { cls: 'atm-mask__canvas', attr: { 'aria-label': 'The picture without its background. Paint on it with the brush.' } });
      // The brush as it will paint: a circle of the brush's size, where the pointer is
      this.ring = this.sheet.createDiv({ cls: 'atm-mask__ring atm-hidden' });
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.context = this.canvas.getContext('2d');
      this.canvas.addEventListener('pointerdown', (event) => this.press(event));
      this.canvas.addEventListener('pointermove', (event) => { this.ringAt(event); this.move(event); });
      this.canvas.addEventListener('pointerenter', (event) => this.ringAt(event));
      this.canvas.addEventListener('pointerleave', () => { if (!this.painting) this.ring.addClass('atm-hidden'); });
      this.canvas.addEventListener('pointerup', () => this.lift());
      this.canvas.addEventListener('pointercancel', () => this.lift());
      // Ctrl or Cmd with the wheel, and a pinch on a trackpad, zoom; the wheel alone moves over the picture
      this.well.addEventListener('wheel', (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoomTo(this.zoom * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP));
      }, { passive: false });
      const View = this.contentEl.ownerDocument.defaultView;
      if (View.ResizeObserver) {
        this.sized = new View.ResizeObserver(() => this.fit());
        this.sized.observe(this.well);
      }

      new Setting(this.contentEl)
        .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
        .addButton((button) => button.setButtonText('Use these strokes').setCta().onClick(() => { this.ask.save(this.strokes); this.close(); }));
      this.fit();
      this.mark();
      this.make();
    }

    mark() {
      for (const [mode, button] of Object.entries(this.modes)) {
        button.toggleClass('is-on', mode === this.mode);
        button.setAttribute('aria-pressed', String(mode === this.mode));
      }
    }

    /** Sizes the picture on screen: all of it inside the well at zoom 1, larger than that zoomed in. */
    fit() {
      const room = [this.well.clientWidth - 2 * WELL_PAD, this.well.clientHeight - 2 * WELL_PAD];
      const whole = room[0] > 0 && room[1] > 0 ? Math.min(room[0] / this.width, room[1] / this.height) : 1;
      this.canvas.style.width = `${Math.round(this.width * whole * this.zoom)}px`;
      this.canvas.style.height = `${Math.round(this.height * whole * this.zoom)}px`;
      this.zoomText.setText(`${Math.round(this.zoom * 100)}%`);
      this.outButton.disabled = this.zoom <= 1;
      this.fitButton.disabled = this.zoom <= 1;
      this.inButton.disabled = this.zoom >= MAX_ZOOM;
      this.ringAt(null);
    }

    /** Zooms on the middle of what shows, so that the part being worked on stays in view. */
    zoomTo(zoom) {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      if (next === this.zoom) return;
      const { well } = this;
      const middle = [(well.scrollLeft + well.clientWidth / 2) / Math.max(1, well.scrollWidth), (well.scrollTop + well.clientHeight / 2) / Math.max(1, well.scrollHeight)];
      this.zoom = next;
      this.fit();
      well.scrollLeft = middle[0] * well.scrollWidth - well.clientWidth / 2;
      well.scrollTop = middle[1] * well.scrollHeight - well.clientHeight / 2;
    }

    /**
     * Puts the brush's circle where the pointer is, at the size the brush paints on screen. Without a
     * pointer (the size or the zoom changed) it keeps its place, or shows in the middle of the picture
     * in view, so that a change of size is seen at once.
     */
    ringAt(event) {
      const box = this.canvas.getBoundingClientRect();
      if (box.width === 0) return;
      if (event) this.pointer = [event.clientX - box.left, event.clientY - box.top];
      else if (!this.pointer || this.ring.classList.contains('atm-hidden')) {
        const seen = this.well.getBoundingClientRect();
        this.pointer = [Math.min(box.width, Math.max(0, seen.left + seen.width / 2 - box.left)), Math.min(box.height, Math.max(0, seen.top + seen.height / 2 - box.top))];
      }
      const across = Math.max(2, this.size * Math.min(box.width, box.height));
      this.ring.style.width = `${across}px`;
      this.ring.style.height = `${across}px`;
      this.ring.style.left = `${this.pointer[0]}px`;
      this.ring.style.top = `${this.pointer[1]}px`;
      this.ring.removeClass('atm-hidden');
    }

    /** Where a pointer is on the picture, as shares of its width and height. */
    at(event) {
      const box = this.canvas.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))];
    }

    press(event) {
      if (event.button !== 0) return;
      if (this.strokes.length >= brush.MAX_STROKES) { new Notice(`ATM: a token holds ${brush.MAX_STROKES} brush strokes at most. Undo some, or clear all and paint with a wider brush.`); return; }
      this.painting = { mode: this.mode, size: this.size, points: this.at(event) };
      if (this.canvas.setPointerCapture && event.pointerId !== undefined) {
        try { this.canvas.setPointerCapture(event.pointerId); } catch { /* a pointer that is gone needs no capture */ }
      }
      this.draw();
    }

    move(event) {
      if (!this.painting) return;
      this.painting.points.push(...this.at(event));
      this.draw();
    }

    lift() {
      if (!this.painting) return;
      const stroke = brush.strokeOf(this.painting.mode, this.painting.size, this.painting.points);
      this.painting = null;
      if (stroke) this.strokes = [...this.strokes, stroke];
      this.make();
    }

    /** Takes the background off again with the strokes as they are, and draws the result. */
    make() {
      const cleared = removal.removeBackground(this.pixels.data, this.width, this.height, this.ask.tolerance, this.ask.enclosed, brush.maskOf(this.strokes, this.width, this.height));
      this.result = new ImageData(cleared, this.width, this.height);
      this.undoButton.disabled = this.strokes.length === 0;
      this.clearButton.disabled = this.strokes.length === 0;
      this.state.setText(this.strokes.length === 0 ? 'No stroke yet.' : `${this.strokes.length} stroke${this.strokes.length === 1 ? '' : 's'}.`);
      this.draw();
    }

    draw() {
      const { context } = this;
      context.putImageData(this.result, 0, 0);
      const strokes = [...(this.showStrokes ? this.strokes : []), ...(this.painting ? [this.painting] : [])];
      context.lineCap = 'round';
      context.lineJoin = 'round';
      for (const stroke of strokes) {
        const { points } = stroke;
        context.strokeStyle = TINT[stroke.mode];
        context.lineWidth = Math.max(1, stroke.size * Math.min(this.width, this.height));
        context.beginPath();
        context.moveTo(points[0] * (this.width - 1), points[1] * (this.height - 1));
        // A dab is a stroke of one point: a line to itself draws its round end
        for (let at = points.length > 2 ? 2 : 0; at + 1 < points.length; at += 2) context.lineTo(points[at] * (this.width - 1), points[at + 1] * (this.height - 1));
        context.stroke();
      }
    }

    onClose() {
      if (this.sized) this.sized.disconnect();
      this.contentEl.empty();
    }
  }

  return { MaskEditor };
};
