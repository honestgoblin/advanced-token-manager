/*
 * The cutout editor: the token's art with its visible area drawn over it. The user pulls the area's
 * corners around what should show over the ring (a head, a weapon, hair), and sees beside it the token
 * as the map will draw it.
 *
 * Pull a corner to move it, press the outline to add a corner there, pull inside the area to move all
 * of it, press a corner twice (or Delete on it) to take it away. Arrow keys move the corner in focus.
 *
 * That is "Plot lines", for an area with few corners. "Brush" is the other way to say the area, for
 * one with many: hair, a wing, a ragged cloak. The user paints over what should show over the ring,
 * and erases where the brush went too far. Each way keeps its own work while the window is open, and
 * the one on screen is the one that is saved.
 *
 * Obsidian's `require` is not Node's, which loads this file: what it needs of Obsidian is handed in.
 */
const navigation = require('./viewNavigation.js');
const brush = require('./brushMask.js');

const SVG = 'http://www.w3.org/2000/svg';
const TWICE_MS = 350;
const STEP = 0.01;
const LONG_STEP = 0.05;
const ZOOM_STEP = 1.5;
const MAX_ZOOM = 6;
/** The painted area is drawn at this width, whatever the art's own. */
const PAINT_SIDE = 900;
const PAINT_COLOR = 'rgb(40, 190, 90)';
const MAX_BRUSH = 0.2;
const HINTS = {
  lines: 'Pull the corners around what should show over the ring; the rest stays behind it. The dashed circle is the token\'s disc. Press the outline to add a corner, press a corner twice to remove it, pull inside the area to move it all. The wheel or a pinch zooms; two fingers on a touchpad, or a drag with the right button, move over the art.',
  brush: 'Paint over what should show over the ring; the rest stays behind it. The dashed circle is the token\'s disc. Erase takes paint away again. Zoom in for fine parts: the wheel or a pinch zooms; two fingers on a touchpad, or a drag with the right button, move over the art.',
};
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

module.exports = function cutoutEditor({ Modal }, shapes) {
  return class CutoutEditor extends Modal {
    /**
     * `ask.name` and `ask.artUrl` say whose art; `ask.shape` is the cutout it has (corners, a painted
     * area, or null for none) and `ask.reach` where a shape starts; `ask.disc` is the token's disc as a
     * share of the art's width; `ask.preview(cutout)` resolves to a canvas of the whole token;
     * `ask.save(cutout | null)` keeps it, null standing for the shape a token starts with.
     */
    constructor(app, ask) {
      super(app);
      this.ask = ask;
      this.start = shapes.defaultShape(ask.reach);
      const painted = shapes.isBrush(ask.shape);
      this.points = Array.isArray(ask.shape) ? ask.shape : this.start;
      /** 'lines' for the corners, 'brush' for the painted area. */
      this.way = painted ? 'brush' : 'lines';
      this.strokes = painted ? brush.readStrokes(ask.shape.strokes) : [];
      this.mode = 'keep';
      this.size = 0.05;
      this.painting = null;
      /** The cutout as it stands, in the way on screen: what the preview draws and Save keeps. */
      this.cutout = null;
      this.handles = [];
      this.pull = null;
      this.pressed = { index: -1, at: 0 };
      this.drawn = 0;
      this.drawing = false;
      this.zoom = 1;
    }

    make(parent, tag, className, text) {
      const element = parent.ownerDocument.createElement(tag);
      if (className) element.className = className;
      if (text) element.textContent = text;
      parent.appendChild(element);
      return element;
    }

    outline(className) {
      const polygon = this.svg.ownerDocument.createElementNS(SVG, 'polygon');
      polygon.setAttribute('class', className);
      this.svg.appendChild(polygon);
      return polygon;
    }

    onOpen() {
      this.modalEl.classList.add('atm-cutout-modal');
      this.titleEl.textContent = `Cutout: ${this.ask.name}`;
      const ways = this.make(this.contentEl, 'div', 'atm-cutout__ways');
      ways.setAttribute('role', 'group');
      ways.setAttribute('aria-label', 'How to draw the cutout');
      this.ways = {};
      for (const [way, label, title] of [['lines', 'Plot lines', 'Corners joined by straight lines: for a simple area.'], ['brush', 'Brush', 'Paint the area: for a detailed one.']]) {
        const chip = this.make(ways, 'button', 'atm-chip', label);
        chip.type = 'button';
        chip.dataset.way = way;
        chip.title = title;
        chip.addEventListener('click', () => this.show(way));
        this.ways[way] = chip;
      }
      // The brush's own tools, shown while it is the way
      this.tools = this.make(ways, 'div', 'atm-cutout__tools');
      this.modes = {};
      for (const [mode, label] of [['keep', 'Add'], ['remove', 'Erase']]) {
        const chip = this.make(this.tools, 'button', 'atm-chip', label);
        chip.type = 'button';
        chip.dataset.mode = mode;
        chip.addEventListener('click', () => { this.mode = mode; this.mark(); });
        this.modes[mode] = chip;
      }
      const sized = this.make(this.tools, 'label', 'atm-cutout__size', 'Brush size');
      this.sizer = this.make(sized, 'input');
      this.sizer.type = 'range';
      this.sizer.min = String(brush.MIN_SIZE);
      this.sizer.max = String(MAX_BRUSH);
      this.sizer.step = '0.005';
      this.sizer.value = String(this.size);
      this.sizer.addEventListener('input', () => { this.size = Number(this.sizer.value); this.ringAt(null); });
      this.undoButton = this.make(this.tools, 'button', '', 'Undo');
      this.undoButton.addEventListener('click', () => this.paint(this.strokes.slice(0, -1)));
      this.clearButton = this.make(this.tools, 'button', '', 'Clear all');
      this.clearButton.addEventListener('click', () => this.paint([]));
      this.state = this.make(this.tools, 'span', 'atm-cutout__state');

      const panes = this.make(this.contentEl, 'div', 'atm-cutout__panes');

      const stage = this.make(panes, 'div', 'atm-cutout__stage');
      // The art shows whole in the view; zoomed in, the view scrolls over it
      this.view = this.make(stage, 'div', 'atm-cutout__view');
      this.well = this.make(this.view, 'div', 'atm-cutout__well');
      const art = this.make(this.well, 'img', 'atm-cutout__art');
      art.alt = '';
      art.draggable = false;
      art.addEventListener('load', () => {
        this.well.style.aspectRatio = `${art.naturalWidth} / ${art.naturalHeight}`;
        this.view.style.aspectRatio = `${art.naturalWidth} / ${art.naturalHeight}`;
      });
      art.src = this.ask.artUrl;

      // The painted area lies over the art and under the disc's circle
      this.sheet = this.make(this.well, 'canvas', 'atm-cutout__paint');
      this.sheet.width = PAINT_SIDE;
      this.sheet.height = PAINT_SIDE;
      this.ring = this.make(this.well, 'div', 'atm-cutout__ring atm-hidden');

      this.svg = this.well.ownerDocument.createElementNS(SVG, 'svg');
      this.svg.setAttribute('class', 'atm-cutout__outline');
      this.svg.setAttribute('viewBox', '0 0 100 100');
      this.svg.setAttribute('preserveAspectRatio', 'none');
      this.well.appendChild(this.svg);
      const disc = this.svg.ownerDocument.createElementNS(SVG, 'ellipse');
      disc.setAttribute('class', 'atm-cutout__disc');
      for (const [name, value] of [['cx', 50], ['cy', 50], ['rx', 50 * this.ask.disc], ['ry', 50 * this.ask.disc]]) disc.setAttribute(name, String(value));
      this.svg.appendChild(disc);
      this.area = this.outline('atm-cutout__area');
      this.sides = this.outline('atm-cutout__sides');
      this.line = this.outline('atm-cutout__line');

      const result = this.make(panes, 'div', 'atm-cutout__result');
      this.make(result, 'div', 'atm-cutout__label', 'On the map');
      this.shown = this.make(result, 'div', 'atm-cutout__shown');

      this.hint = this.make(this.contentEl, 'p', 'atm-cutout__hint');

      const buttons = this.make(this.contentEl, 'div', 'atm-cutout__buttons');
      this.resetButton = this.make(buttons, 'button', '', 'Reset visible area');
      this.resetButton.addEventListener('click', () => this.change(this.start));
      this.outButton = this.make(buttons, 'button', '', '−');
      this.outButton.setAttribute('aria-label', 'Zoom out');
      this.zoomText = this.make(buttons, 'span', 'atm-cutout__zoomed');
      this.inButton = this.make(buttons, 'button', '', '+');
      this.inButton.setAttribute('aria-label', 'Zoom in');
      this.fitButton = this.make(buttons, 'button', '', 'Fit');
      this.fitButton.setAttribute('aria-label', 'Show all of the art');
      this.outButton.addEventListener('click', () => this.zoomTo(this.zoom / ZOOM_STEP));
      this.inButton.addEventListener('click', () => this.zoomTo(this.zoom * ZOOM_STEP));
      this.fitButton.addEventListener('click', () => this.zoomTo(1));
      // The wheel and a pinch zoom, two fingers and a drag with the right button move: as on Atlas' map
      this.unbind = navigation.navigate(this.view, this);
      this.make(buttons, 'span', 'atm-cutout__gap');
      this.make(buttons, 'button', '', 'Cancel').addEventListener('click', () => this.close());
      this.saveButton = this.make(buttons, 'button', 'mod-cta', 'Save cutout');
      this.saveButton.addEventListener('click', () => {
        if (this.way === 'brush') {
          if (!this.cutout) return;
          this.ask.save(this.cutout);
        } else {
          this.ask.save(shapes.sameShape(this.points, this.start) ? null : this.points);
        }
        this.close();
      });

      this.well.addEventListener('pointerdown', (event) => (this.way === 'brush' ? this.dab(event) : this.press(event)));
      this.well.addEventListener('pointermove', (event) => {
        if (this.way === 'brush') { this.ringAt(event); this.sweep(event); } else this.drag(event);
      });
      this.well.addEventListener('pointerenter', (event) => { if (this.way === 'brush') this.ringAt(event); });
      this.well.addEventListener('pointerleave', () => { if (!this.painting) this.ring.classList.add('atm-hidden'); });
      this.well.addEventListener('pointerup', () => { this.pull = null; this.lift(); });
      this.well.addEventListener('pointercancel', () => { this.pull = null; this.lift(); });
      this.well.addEventListener('keydown', (event) => this.key(event));
      this.zoomTo(1);
      this.mark();
      this.show(this.way);
    }

    /** Turns to one way of drawing the cutout. The other way's work stays as it was, for a turn back. */
    show(way) {
      this.way = way;
      this.painting = null;
      this.pull = null;
      const painting = way === 'brush';
      for (const [name, chip] of Object.entries(this.ways)) {
        chip.classList.toggle('is-on', name === way);
        chip.setAttribute('aria-pressed', String(name === way));
      }
      this.well.classList.toggle('is-brush', painting);
      this.tools.classList.toggle('atm-hidden', !painting);
      this.resetButton.classList.toggle('atm-hidden', painting);
      this.ring.classList.add('atm-hidden');
      this.hint.textContent = HINTS[way];
      if (painting) this.paint(this.strokes);
      else {
        this.saveButton.disabled = false;
        this.change(this.points);
      }
    }

    mark() {
      for (const [mode, chip] of Object.entries(this.modes)) {
        chip.classList.toggle('is-on', mode === this.mode);
        chip.setAttribute('aria-pressed', String(mode === this.mode));
      }
    }

    /** Takes the strokes as the painted area: draws them, says how many there are, and shows the token with them. */
    paint(strokes) {
      this.strokes = strokes;
      this.cutout = shapes.readCutout({ kind: 'brush', strokes });
      const count = strokes.length;
      this.undoButton.disabled = count === 0;
      this.clearButton.disabled = count === 0;
      this.saveButton.disabled = !this.cutout;
      this.state.textContent = count >= brush.MAX_STROKES ? `${count} strokes, the most a token holds: undo some, or clear all and paint with a wider brush.`
        : !this.cutout ? 'Nothing painted yet.' : `${count} stroke${count === 1 ? '' : 's'}.`;
      this.drawPaint();
      this.preview();
    }

    /** The painted area over the art, with the stroke that is being painted. */
    drawPaint() {
      const context = this.sheet.getContext('2d');
      context.clearRect(0, 0, PAINT_SIDE, PAINT_SIDE);
      shapes.paintStrokes(context, this.painting ? [...this.strokes, this.painting] : this.strokes, PAINT_SIDE, PAINT_SIDE, PAINT_COLOR);
    }

    /** Puts the brush's circle where the pointer is, at the size it paints on screen; without a pointer it keeps its place at the new size. */
    ringAt(event) {
      const box = this.well.getBoundingClientRect();
      if (box.width === 0) return;
      if (event) {
        this.ring.style.left = `${event.clientX - box.left}px`;
        this.ring.style.top = `${event.clientY - box.top}px`;
        this.ring.classList.remove('atm-hidden');
      }
      const across = Math.max(2, this.size * Math.min(box.width, box.height));
      this.ring.style.width = `${across}px`;
      this.ring.style.height = `${across}px`;
    }

    dab(event) {
      if (event.button !== 0 || this.strokes.length >= brush.MAX_STROKES) return;
      // Erasing before anything is painted has nothing to take
      if (this.mode === 'remove' && !this.cutout) return;
      this.painting = { mode: this.mode, size: this.size, points: this.place(event).map((share) => Math.min(1, Math.max(0, share))) };
      event.preventDefault();
      if (this.well.setPointerCapture && event.pointerId !== undefined) {
        try { this.well.setPointerCapture(event.pointerId); } catch { /* a pointer that is gone needs no capture */ }
      }
      this.drawPaint();
    }

    sweep(event) {
      if (!this.painting) return;
      this.painting.points.push(...this.place(event).map((share) => Math.min(1, Math.max(0, share))));
      this.drawPaint();
    }

    lift() {
      if (!this.painting) return;
      const stroke = brush.strokeOf(this.painting.mode, this.painting.size, this.painting.points);
      this.painting = null;
      this.paint(stroke ? [...this.strokes, stroke] : this.strokes);
    }

    /** Zooms about `anchor`, a point of the screen, or about the middle of what shows. The corners keep their size on screen, so a zoom makes them finer to place. */
    zoomTo(zoom, anchor) {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      navigation.zoomAbout(this.view, this.well, anchor, () => {
        this.zoom = next;
        this.well.style.width = `${next * 100}%`;
      });
      this.zoomText.textContent = `${Math.round(next * 100)}%`;
      this.outButton.disabled = next <= 1;
      this.fitButton.disabled = next <= 1;
      this.inButton.disabled = next >= MAX_ZOOM;
    }

    onClose() {
      this.drawn++;
      if (this.unbind) this.unbind();
      this.contentEl.replaceChildren();
    }

    /** Where a pointer is, as a share of the art. */
    place(event) {
      const box = this.well.getBoundingClientRect();
      return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    }

    change(points, focus) {
      this.points = points;
      this.cutout = points;
      const list = points.map(([x, y]) => `${x * 100},${y * 100}`).join(' ');
      for (const polygon of [this.area, this.sides, this.line]) polygon.setAttribute('points', list);
      while (this.handles.length > points.length) this.handles.pop().remove();
      while (this.handles.length < points.length) {
        const handle = this.make(this.well, 'button', 'atm-cutout__handle');
        handle.type = 'button';
        this.handles.push(handle);
      }
      this.handles.forEach((handle, index) => {
        const [x, y] = points[index];
        handle.dataset.index = String(index);
        handle.style.left = `${x * 100}%`;
        handle.style.top = `${y * 100}%`;
        handle.setAttribute('aria-label', `Corner ${index + 1} of ${points.length}: ${Math.round(x * 100)}% across, ${Math.round(y * 100)}% down. Arrow keys move it, Delete removes it.`);
      });
      if (focus !== undefined && this.handles[focus]) this.handles[focus].focus();
      this.preview();
    }

    /** Draws the token again, once per frame at most and never two at a time; a late answer for an older cutout is dropped. */
    preview() {
      if (this.drawing) return;
      this.drawing = true;
      const turn = ++this.drawn;
      const cutout = this.cutout;
      this.contentEl.ownerDocument.defaultView.requestAnimationFrame(() => {
        this.ask.preview(cutout).then(
          (canvas) => { if (turn === this.drawn) this.shown.replaceChildren(canvas); },
          (error) => console.error('[ATM] Could not draw the cutout', error),
        ).then(() => {
          this.drawing = false;
          if (turn === this.drawn && this.cutout !== cutout) this.preview();
        });
      });
    }

    press(event) {
      if (event.button !== 0) return;
      const target = event.target;
      const [x, y] = this.place(event);
      const at = target.classList.contains('atm-cutout__handle') ? Number(target.dataset.index) : -1;
      if (at >= 0) {
        const twice = this.pressed.index === at && event.timeStamp - this.pressed.at < TWICE_MS;
        this.pressed = { index: twice ? -1 : at, at: event.timeStamp };
        if (twice) {
          this.remove(at);
          event.preventDefault();
          return;
        }
        this.pull = { index: at };
        this.handles[at].focus();
      } else if (target === this.sides) {
        const added = shapes.insertPoint(this.points, x, y);
        if (added.index < 0) return;
        this.change(added.points, added.index);
        this.pull = { index: added.index };
      } else if (target === this.area) {
        this.pull = { from: [x, y], points: this.points };
      } else {
        return;
      }
      event.preventDefault();
      this.well.setPointerCapture(event.pointerId);
    }

    drag(event) {
      if (!this.pull) return;
      const [x, y] = this.place(event);
      if (this.pull.points) this.change(shapes.moveShape(this.pull.points, x - this.pull.from[0], y - this.pull.from[1]));
      else this.change(shapes.movePoint(this.points, this.pull.index, x, y));
    }

    key(event) {
      const at = this.handles.indexOf(event.target);
      if (at < 0) return;
      const arrow = ARROWS[event.key];
      if (arrow) {
        const step = event.shiftKey ? LONG_STEP : STEP;
        this.change(shapes.movePoint(this.points, at, this.points[at][0] + arrow[0] * step, this.points[at][1] + arrow[1] * step));
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        this.remove(at);
      } else {
        return;
      }
      event.preventDefault();
    }

    remove(at) {
      const left = shapes.removePoint(this.points, at);
      this.change(left, Math.min(at, left.length - 1));
    }
  };
};
