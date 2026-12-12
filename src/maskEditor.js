/*
 * The brush's window: the picture with what removal keeps marked green and what it takes marked red,
 * the removal's own settings, and a brush to correct it. The user paints "keep" over a part of the
 * figure the removal ate, or "remove" over background it left, and sees the marks made again after
 * every stroke; a preview shows the picture as it will be, on a light or a dark ground. The strokes are kept as `brushMask.js`
 * describes them and go back to the studio on "Use these strokes".
 *
 * The picture is worked on here at no more than `SIDE` pixels, so that it is made again at once;
 * the studio makes it from the same strokes at its own size.
 */
const removal = require('./backgroundRemoval.js');
const brush = require('./brushMask.js');
const compose = require('./compose.js');
const navigation = require('./viewNavigation.js');

const SIDE = 640;
const ZOOM_STEP = 1.5;
const MAX_ZOOM = 6;
/** The well's padding in pixels, as `styles.css` sets it. */
const WELL_PAD = 8;
/** The stroke being painted. */
const TINT = { keep: 'rgba(40, 190, 90, 0.5)', remove: 'rgba(225, 45, 45, 0.5)' };
/**
 * The marks, as red, green, blue and opacity. What removal found by itself: the subject in blue,
 * the background in red. What the user painted, and what was filled from it: kept in green, removed
 * in a stronger red.
 */
const MARK = { subject: [50, 120, 235, 105], background: [215, 55, 55, 95], keep: [40, 190, 90, 135], remove: [225, 45, 45, 150] };

module.exports = (obsidian) => {
  const { Modal, Notice, Setting } = obsidian;

  class MaskEditor extends Modal {
    /**
     * `ask.name` says whose picture; `ask.picture` is the source picture, anything a canvas draws;
     * `ask.tolerance` and `ask.enclosed` are the removal's settings, which can be changed here;
     * `ask.strokes` the strokes it has; `ask.save({ tolerance, enclosed, strokes })` keeps them all.
     * With `ask.byHand` the picture has no plain background to find: nothing is taken by itself, and
     * the window is the brush alone. There, what is painted "keep" stays and all else comes off, or
     * single parts are painted away. `ask.mode` is the brush the window opens with.
     */
    constructor(app, ask) {
      super(app);
      this.ask = ask;
      this.strokes = brush.readStrokes(ask.strokes);
      this.byHand = ask.byHand === true;
      this.mode = ask.mode === 'remove' ? 'remove' : 'keep';
      this.size = 0.06;
      this.tolerance = ask.tolerance;
      this.enclosed = ask.enclosed === true;
      this.fill = ask.fill === true;
      /** False shows what is kept and what is taken, marked on the whole picture; true shows the picture as it will be. */
      this.previewing = false;
      this.ground = 'dark';
      this.painting = null;
      this.zoom = 1;
      this.pointer = null;
    }

    onOpen() {
      this.modalEl.addClass('atm-mask-modal');
      this.titleEl.setText(`Remove the background: ${this.ask.name}`);
      const { picture } = this.ask;
      const scale = Math.min(1, SIDE / Math.max(picture.width, picture.height));
      this.width = Math.max(1, Math.round(picture.width * scale));
      this.height = Math.max(1, Math.round(picture.height * scale));
      this.pixels = compose.pixelsOf(picture, this.width, this.height);

      const panes = this.contentEl.createDiv({ cls: 'atm-mask__panes' });
      // The tools stand beside the picture, so that all of it shows without scrolling
      const side = panes.createDiv({ cls: 'atm-mask__side' });
      const part = (number, name, words) => {
        const head = side.createDiv({ cls: 'atm-mask__part' });
        head.createSpan({ text: String(number), cls: 'atm-studio__number' });
        head.createSpan({ text: name });
        side.createEl('p', { text: words, cls: 'atm-studio__hint' });
      };

      if (this.byHand) part(1, 'Nothing found by itself', 'This picture has no plain background for ATM to find: it is see-through already, or its background is not one colour. The brush says what comes off.');
      else part(1, 'Detect the background', 'Found by itself: the background is marked red, the subject blue.');
      if (!this.byHand) new Setting(side).setName('How much to take').setDesc('Higher takes more of the pale edge. It never takes what is painted green.').addSlider((slider) => slider.setLimits(4, 80, 1).setValue(this.tolerance).setDynamicTooltip().onChange((tolerance) => { this.tolerance = tolerance; this.make(); }));

      part(2, this.byHand ? 'Paint what to keep or remove' : 'Adjust with the brush', this.byHand ? 'Green keeps: paint the figure, or draw round it, and everything that is not green comes off, whatever the background. Red removes that part alone: a shadow, a stray edge.' : 'Red removes. Green keeps and locks: nothing takes what is green, and removal does not pass it.');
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
      new Setting(side).setName('Fill closed shapes').setDesc('A green outline that closes, or that starts and ends on one edge of the picture, is filled green.').addToggle((toggle) => toggle.setValue(this.fill).onChange((fill) => { this.fill = fill; this.make(); }));
      this.state = side.createEl('p', { cls: 'atm-studio__hint atm-mask__state' });

      if (!this.byHand) part(3, 'Fine-tune', 'Background the figure closes in, between an arm and the body, stays unless it is taken here or painted red.');
      if (!this.byHand) new Setting(side).setName('Remove closed-in patches').setDesc('May take pale parts of the figure with it; paint those green.').addToggle((toggle) => toggle.setValue(this.enclosed).onChange((enclosed) => { this.enclosed = enclosed; this.make(); }));

      side.createDiv({ text: 'View', cls: 'atm-mask__part' });
      const zoom = side.createDiv({ cls: 'atm-mask__zoom', attr: { role: 'group', 'aria-label': 'Zoom' } });
      this.outButton = zoom.createEl('button', { text: '−', attr: { type: 'button', 'aria-label': 'Zoom out' } });
      this.zoomText = zoom.createSpan({ cls: 'atm-mask__zoomed' });
      this.inButton = zoom.createEl('button', { text: '+', attr: { type: 'button', 'aria-label': 'Zoom in' } });
      this.fitButton = zoom.createEl('button', { text: 'Fit', attr: { type: 'button', 'aria-label': 'Show the whole picture' } });
      this.outButton.addEventListener('click', () => this.zoomTo(this.zoom / ZOOM_STEP));
      this.inButton.addEventListener('click', () => this.zoomTo(this.zoom * ZOOM_STEP));
      this.fitButton.addEventListener('click', () => this.zoomTo(1));
      new Setting(side).setName('Preview').setDesc('The picture as it will be, without the marks.').addToggle((toggle) => toggle.setValue(false).onChange((on) => { this.previewing = on; this.draw(); }));
      new Setting(side).setName('Light ground').setDesc('What shows behind see-through parts, in this window only.').addToggle((toggle) => toggle.setValue(false).onChange((light) => { this.ground = light ? 'light' : 'dark'; this.markGround(); }));
      side.createEl('p', { text: 'The wheel or a pinch zooms; two fingers on a touchpad, or a drag with the right button, move over the picture.', cls: 'atm-studio__hint' });

      this.well = panes.createDiv({ cls: 'atm-mask__well' });
      this.sheet = this.well.createDiv({ cls: 'atm-mask__sheet' });
      this.canvas = this.sheet.createEl('canvas', { cls: 'atm-mask__canvas', attr: { 'aria-label': 'The picture, with the subject in blue, what is locked in green and what comes off in red. Paint on it with the brush.' } });
      // The brush as it will paint: a circle of the brush's size, where the pointer is
      this.ring = this.sheet.createDiv({ cls: 'atm-mask__ring atm-hidden' });
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.marks = compose.canvasOf(this.width, this.height);
      this.source = compose.canvasOf(this.width, this.height);
      this.source.context.putImageData(this.pixels, 0, 0);
      this.context = this.canvas.getContext('2d');
      this.canvas.addEventListener('pointerdown', (event) => this.press(event));
      this.canvas.addEventListener('pointermove', (event) => { this.ringAt(event); this.move(event); });
      this.canvas.addEventListener('pointerenter', (event) => this.ringAt(event));
      this.canvas.addEventListener('pointerleave', () => { if (!this.painting) this.ring.addClass('atm-hidden'); });
      this.canvas.addEventListener('pointerup', () => this.lift());
      this.canvas.addEventListener('pointercancel', () => this.lift());
      // The wheel and a pinch zoom, two fingers and a drag with the right button move: as on Atlas' map
      this.unbind = navigation.navigate(this.well, this);
      const View = this.contentEl.ownerDocument.defaultView;
      if (View.ResizeObserver) {
        this.sized = new View.ResizeObserver(() => this.fit());
        this.sized.observe(this.well);
      }

      new Setting(this.contentEl)
        .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
        .addButton((button) => button.setButtonText('Apply').setCta().onClick(() => { this.ask.save({ tolerance: this.tolerance, enclosed: this.enclosed, fill: this.fill, byHand: this.byHand, strokes: this.strokes }); this.close(); }));
      this.fit();
      this.markGround();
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

    /** Zooms about `anchor`, a point of the screen, or about the middle of what shows. */
    zoomTo(zoom, anchor) {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      if (next === this.zoom) return;
      navigation.zoomAbout(this.well, this.canvas, anchor, () => { this.zoom = next; this.fit(); });
      if (anchor) this.ringAt({ clientX: anchor[0], clientY: anchor[1] });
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

    markGround() {
      this.well.toggleClass('is-light', this.ground === 'light');
      this.well.toggleClass('is-dark', this.ground === 'dark');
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

    /** Takes the background off again with the settings and strokes as they are, marks what that kept and took, and draws. */
    make() {
      const mask = brush.maskOf(this.strokes, this.width, this.height, this.fill);
      const cleared = removal.removeBackground(this.pixels.data, this.width, this.height, this.tolerance, this.enclosed, mask, this.byHand);
      this.result = new ImageData(cleared, this.width, this.height);
      // Every pixel of the picture is marked: by the brush where it was painted or filled, else as subject or background by how much of it stayed
      const marks = this.marks.context.createImageData(this.width, this.height);
      const from = this.pixels.data;
      for (let at = 0; at < from.length; at += 4) {
        if (from[at + 3] === 0) continue;
        const painted = mask ? mask[at / 4] : 0;
        // By hand there is no subject found to mark: what was painted shows, and what comes off with it
        if (this.byHand && painted === 0 && cleared[at + 3] > 0) continue;
        const found = painted === brush.KEEP ? MARK.keep : painted === brush.REMOVE ? MARK.remove : cleared[at + 3] * 2 >= from[at + 3] ? MARK.subject : MARK.background;
        marks.data[at] = found[0];
        marks.data[at + 1] = found[1];
        marks.data[at + 2] = found[2];
        marks.data[at + 3] = found[3];
      }
      this.marks.context.putImageData(marks, 0, 0);
      this.undoButton.disabled = this.strokes.length === 0;
      this.clearButton.disabled = this.strokes.length === 0;
      this.state.setText(this.strokes.length === 0 ? 'No stroke yet.' : `${this.strokes.length} stroke${this.strokes.length === 1 ? '' : 's'}.`);
      this.draw();
    }

    /**
     * Draws the whole picture with its marks, or, in the preview, the picture as it will be. The
     * stroke being painted shows in both.
     */
    draw() {
      const { context } = this;
      if (this.previewing) context.putImageData(this.result, 0, 0);
      else {
        context.clearRect(0, 0, this.width, this.height);
        context.drawImage(this.source.canvas, 0, 0);
        context.drawImage(this.marks.canvas, 0, 0);
      }
      const strokes = this.painting ? [this.painting] : [];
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
      if (this.unbind) this.unbind();
      this.contentEl.empty();
    }
  }

  return { MaskEditor };
};
