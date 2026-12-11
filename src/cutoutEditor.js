/*
 * The cutout editor: the token's art with its visible area drawn over it. The user pulls the area's
 * corners around what should show over the ring (a head, a weapon, hair), and sees beside it the token
 * as the map will draw it.
 *
 * Pull a corner to move it, press the outline to add a corner there, pull inside the area to move all
 * of it, press a corner twice (or Delete on it) to take it away. Arrow keys move the corner in focus.
 *
 * Obsidian's `require` is not Node's, which loads this file: what it needs of Obsidian is handed in.
 */
const SVG = 'http://www.w3.org/2000/svg';
const TWICE_MS = 350;
const STEP = 0.01;
const LONG_STEP = 0.05;
const ZOOM_STEP = 1.5;
const WHEEL_STEP = 1.15;
const MAX_ZOOM = 6;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

module.exports = function cutoutEditor({ Modal }, shapes) {
  return class CutoutEditor extends Modal {
    /**
     * `ask.name` and `ask.artUrl` say whose art; `ask.shape` is the area it has (null for none) and
     * `ask.reach` where one starts; `ask.disc` is the token's disc as a share of the art's width;
     * `ask.preview(points)` resolves to a canvas of the whole token; `ask.save(points | null)` keeps it.
     */
    constructor(app, ask) {
      super(app);
      this.ask = ask;
      this.start = shapes.defaultShape(ask.reach);
      this.points = ask.shape || this.start;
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

      this.make(this.contentEl, 'p', 'atm-cutout__hint', 'Pull the corners around what should show over the ring; the rest stays behind it. The dashed circle is the token\'s disc. Press the outline to add a corner, press a corner twice to remove it, pull inside the area to move it all. Zoomed in, scroll to move over the art.');

      const buttons = this.make(this.contentEl, 'div', 'atm-cutout__buttons');
      this.make(buttons, 'button', '', 'Reset visible area').addEventListener('click', () => this.change(this.start));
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
      // Ctrl or Cmd with the wheel, and a pinch on a trackpad, zoom; the wheel alone moves over the art
      this.view.addEventListener('wheel', (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoomTo(this.zoom * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP));
      }, { passive: false });
      this.make(buttons, 'span', 'atm-cutout__gap');
      this.make(buttons, 'button', '', 'Cancel').addEventListener('click', () => this.close());
      this.make(buttons, 'button', 'mod-cta', 'Save cutout').addEventListener('click', () => {
        this.ask.save(shapes.sameShape(this.points, this.start) ? null : this.points);
        this.close();
      });

      this.well.addEventListener('pointerdown', (event) => this.press(event));
      this.well.addEventListener('pointermove', (event) => this.drag(event));
      this.well.addEventListener('pointerup', () => { this.pull = null; });
      this.well.addEventListener('pointercancel', () => { this.pull = null; });
      this.well.addEventListener('keydown', (event) => this.key(event));
      this.zoomTo(1);
      this.change(this.points);
    }

    /** Zooms on the middle of what shows. The corners keep their size on screen, so a zoom makes them finer to place. */
    zoomTo(zoom) {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const { view } = this;
      const middle = [(view.scrollLeft + view.clientWidth / 2) / Math.max(1, view.scrollWidth), (view.scrollTop + view.clientHeight / 2) / Math.max(1, view.scrollHeight)];
      this.zoom = next;
      this.well.style.width = `${next * 100}%`;
      this.zoomText.textContent = `${Math.round(next * 100)}%`;
      this.outButton.disabled = next <= 1;
      this.fitButton.disabled = next <= 1;
      this.inButton.disabled = next >= MAX_ZOOM;
      view.scrollLeft = middle[0] * view.scrollWidth - view.clientWidth / 2;
      view.scrollTop = middle[1] * view.scrollHeight - view.clientHeight / 2;
    }

    onClose() {
      this.drawn++;
      this.contentEl.replaceChildren();
    }

    /** Where a pointer is, as a share of the art. */
    place(event) {
      const box = this.well.getBoundingClientRect();
      return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    }

    change(points, focus) {
      this.points = points;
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

    /** Draws the token again, once per frame at most and never two at a time; a late answer for an older shape is dropped. */
    preview() {
      if (this.drawing) return;
      this.drawing = true;
      const turn = ++this.drawn;
      const points = this.points;
      this.contentEl.ownerDocument.defaultView.requestAnimationFrame(() => {
        this.ask.preview(points).then(
          (canvas) => { if (turn === this.drawn) this.shown.replaceChildren(canvas); },
          (error) => console.error('[ATM] Could not draw the cutout', error),
        ).then(() => {
          this.drawing = false;
          if (turn === this.drawn && this.points !== points) this.preview();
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
