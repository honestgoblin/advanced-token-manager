/*
 * Moving over a zoomed picture the way Atlas moves over a map: the mouse wheel and a pinch on a
 * touchpad zoom about the pointer, two fingers on a touchpad move the view, and so does a drag
 * with the right button held.
 *
 * Atlas asks in its settings whether a mouse or a touchpad is used. ATM cannot read that choice,
 * so each wheel event is told apart by what it carries, with the test Atlas itself uses where it
 * counts wheel steps: a notch of a mouse wheel says so in the legacy `wheelDelta` or in `deltaMode`.
 *
 * The view is an element that scrolls (`overflow: auto`) over the thing zoomed, so a touchpad's
 * two fingers move it without any code here.
 */
const NOTCH_WHEEL_DELTA = 120;
const PRECISE_WHEEL_DELTA_PER_PIXEL = 3;
/** How far one notch of a mouse wheel zooms, in doublings. */
const NOTCH_DOUBLINGS = 0.25;
/** How many pixels of a pinch make one doubling. */
const PINCH_PIXELS = 100;
const MAX_EVENT_DOUBLINGS = 1;

/** Whether a wheel event is whole notches of a mouse wheel, and no touchpad's scroll. */
function isNotch(event) {
  if (event.deltaMode) return true;
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  return [event.wheelDeltaY, event.wheelDeltaX].some((value) => typeof value === 'number' && value !== 0 && value % NOTCH_WHEEL_DELTA === 0
    && Math.abs(Math.abs(value) - PRECISE_WHEEL_DELTA_PER_PIXEL * Math.abs(delta)) > 0.5);
}

/**
 * What a wheel event asks for: the zoom in doublings (positive zooms in), or null when it is a
 * touchpad's two fingers, which move the view. A pinch arrives as a wheel event with Ctrl held;
 * Ctrl or Cmd with the wheel zooms too.
 */
function wheelZoom(event) {
  const pinch = event.ctrlKey || event.metaKey;
  if (!pinch && !isNotch(event)) return null;
  let doublings;
  if (pinch && !isNotch(event)) doublings = -event.deltaY / PINCH_PIXELS;
  else if (typeof event.wheelDeltaY === 'number' && event.wheelDeltaY !== 0) doublings = event.wheelDeltaY / NOTCH_WHEEL_DELTA * NOTCH_DOUBLINGS;
  else doublings = -Math.sign(event.deltaY) * NOTCH_DOUBLINGS;
  return Math.max(-MAX_EVENT_DOUBLINGS, Math.min(MAX_EVENT_DOUBLINGS, doublings));
}

/**
 * Sets the zoom so that the point of `zoomed` under `anchor` (client x and y; the view's middle
 * without one) is under it afterwards too. `resize()` gives `zoomed` its new size.
 */
function zoomAbout(view, zoomed, anchor, resize) {
  const seen = view.getBoundingClientRect();
  const at = anchor || [seen.left + seen.width / 2, seen.top + seen.height / 2];
  const before = zoomed.getBoundingClientRect();
  const share = [before.width > 0 ? (at[0] - before.left) / before.width : 0.5, before.height > 0 ? (at[1] - before.top) / before.height : 0.5];
  resize();
  const after = zoomed.getBoundingClientRect();
  view.scrollLeft += after.left + share[0] * after.width - at[0];
  view.scrollTop += after.top + share[1] * after.height - at[1];
}

/**
 * Makes `view` answer to the wheel and to a drag with the right button. `host.zoom` is the zoom
 * now and `host.zoomTo(zoom, anchor)` sets it. Returns a function that takes the listeners off.
 */
function navigate(view, host) {
  let pan = null;
  const wheel = (event) => {
    const doublings = wheelZoom(event);
    if (doublings === null) return;
    event.preventDefault();
    host.zoomTo(host.zoom * 2 ** doublings, [event.clientX, event.clientY]);
  };
  const down = (event) => {
    if (event.button !== 2) return;
    pan = { x: event.clientX, y: event.clientY, left: view.scrollLeft, top: view.scrollTop };
    view.classList.add('is-panning');
    if (view.setPointerCapture && event.pointerId !== undefined) {
      try { view.setPointerCapture(event.pointerId); } catch { /* a pointer that is gone needs no capture */ }
    }
    event.preventDefault();
  };
  const move = (event) => {
    if (!pan) return;
    view.scrollLeft = pan.left - (event.clientX - pan.x);
    view.scrollTop = pan.top - (event.clientY - pan.y);
  };
  const up = () => { pan = null; view.classList.remove('is-panning'); };
  // The right button moves the view, so it opens no menu here
  const menu = (event) => event.preventDefault();
  const heard = [['wheel', wheel, { passive: false }], ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['contextmenu', menu]];
  for (const [name, listener, options] of heard) view.addEventListener(name, listener, options);
  return () => { for (const [name, listener, options] of heard) view.removeEventListener(name, listener, options); };
}

module.exports = { isNotch, wheelZoom, zoomAbout, navigate };
