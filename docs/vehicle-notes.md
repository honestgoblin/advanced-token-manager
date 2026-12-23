# Vehicles: notes for later

Things asked for after vehicles were tried at the table. Each note says who asked, when, what is
known so far, and whether it is built.

## 1. Paint the deck: where tokens can stand, apart from the picture's size

**Built on 2026-12-22**, in the vehicle window (`src/vehicles.js` `MakeVehicle`): the strokes are kept
as `vehicle.deck` beside `aspect`, and `deckMask` and `onDeck` in `src/vehicleModel.js` ask them. A
deck starts as nothing painted, which means the whole picture. The same day, at Ryan's word: the
row is named "Highlight surface riders can use" (a vehicle is not always a ship), the brush's
pointer is a ring of its width, the slider stands between its smallest and largest circle, and
"Rectangle fill" drags rectangles, kept as `{ mode, rect }` marks among the strokes.

Tried by Ryan in the Atlas QA Sandbox on 2026-12-22: the brush and the rectangle fill both work,
and nothing went wrong. Not tried yet: painting by touch.

Asked by Ryan on 2026-12-22, after trying vehicles in the Campaign Vault.

- **The trouble:** a vehicle carries whatever stands inside the box of its picture. A sailboat
  whose hull is 5 squares long and 2 wide has sail arms that reach 2 squares (10 ft) past the
  hull on each side, so the box takes in open water, and a token swimming beside the hull
  counts as aboard.
- **Asked for:** a way to mark the surface tokens can stand on, with a brush in the vehicle
  window, perhaps like the freehand tool used for cutouts.
- **What is there to build on:** `src/brushMask.js` and `src/cutoutShape.js` already hold
  painted strokes (`{ kind: 'brush', strokes }`, add and take away) over a picture, and the
  studio has a window that paints them. A vehicle's shape is kept in ATM's own settings
  (`vehicle: { aspect }` in its recipe; `readShape`, `deckOf` and `onDeck` in
  `src/vehicleModel.js`). A painted deck would be stored beside `aspect`, and `onDeck` would
  ask the painted area in place of the box. A vehicle with no painted deck keeps the box.
- **Open:** whether the deck starts as the whole picture or as nothing; and whether a second,
  simpler choice is wanted (a rectangle dragged over the hull).
- **A limit that stays:** which presses reach the vehicle is Atlas' decision, not ATM's. On the
  local Atlas branch a floor token answers in the box of its art, so a press on the water
  under a sail arm still takes the ship. Record this in `docs/atlas-requests.md` when the deck
  is built.

## 2. Show the picture before asking how long it is

**Built on 2026-12-22**, with note 1: the picture stands above the length, under a grid of that many
squares.

Asked by Ryan on 2026-12-22.

- **Today:** "Make a vehicle" takes the picture first, but shows only its size in pixels, then
  asks for the length in squares. The user counts squares without seeing the art.
- **Asked for:** the artwork on screen before the question. Drawing a grid of the chosen
  number of squares over it would let the user check the count by eye, and is the natural
  place for the deck brush of note 1.

## 3. Turning a vehicle by touch (Atlas Vibe, not ATM)

Asked by Ryan on 2026-12-22. On the touch board a finger moves a token, a vehicle included, but
cannot change which way it faces.

- **Asked for:** once the rotate handle is visible, pressing and holding it lets a finger turn
  the vehicle.
- **Where:** the Atlas Vibe fork, branch `feature/player-window-touch` (touch input is in
  `src/app/services/PlayerWindowTouch.ts`). The same note is in that repository's
  `TOUCH-TABLE-UPDATES.md`.
- **Not looked at yet:** whether the handle is drawn in the player window at all, where touch
  arrives, or only on the GM's map.
