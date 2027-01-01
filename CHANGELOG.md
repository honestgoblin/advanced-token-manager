# Changelog

What changed in Advanced Token Manager, newest first. Each version is a release on GitHub and what Obsidian's community plugins install.

## Unreleased

### Enhancements

- Atlas 0.26: a token you make in ATM starts in 3D, like a token made in Atlas. Atlas 0.26 draws a token's art standing out of its ring and gives that to every token it makes new; tokens made in ATM came out flat beside them. Now a still token with a frame or a backdrop that you make in the studio, make in bulk or add from a pack starts in 3D too. Tokens you already have stay as they are, as in Atlas. To switch a token between flat and 3D, use "Depth" in Atlas' token editor: ATM keeps what you chose there when you save the token again, and the studio does not report it as a change made in Atlas. On Atlas 0.25 and earlier nothing changes.

### Known limits

- ATM's studio shows a token flat and has no switch for 3D: that switch is in Atlas' token editor. Whether anything is drawn in 3D at all is set in Atlas' Graphics Settings.
- A moving token, and a token without a frame and backdrop, is saved as one picture and starts flat.

## 0.2.0 - 2026-12-31

### New features

- XTM: Status rings, an experimental feature that waits for Atlas. With "Experimental: XTM features" switched on in ATM's settings, right-click a token on Atlas' map and choose "Status ring… (experimental)": a small window offers ten colors, any other color from a color field, and "No ring". A click draws a colored ring several pixels wide around the token, outside its own ring, with a thin dark line on both sides so that it shows on any map: red for the one that is poisoned, blue for the one that is blessed, whatever your table agrees on. With several tokens selected, the row rings them all at once. The ring is drawn on your map and in the player window, moves and grows with the token, and is still there after Obsidian restarts. **Take the status ring off every token (experimental)** in the command palette clears them all.
- XTM: Vehicles, an experimental feature that waits for Atlas. With "Experimental: XTM features" switched on in ATM's settings, a vehicle is a token that lies under the other tokens and carries them: a ship, a boat, a raft, a cart. "Make a vehicle… (experimental)" in the side panel (or **Make a vehicle from a picture (experimental)** in the command palette, or "Make a vehicle in ATM (experimental)" on a PNG or WebP in the file list) takes a picture seen from above with a transparent background, cuts off its empty margins, and shows it under a grid of its squares: set how many squares its longer side spans, up to 99, until the grid fits. Under "Highlight surface riders can use" you mark over the picture where tokens can stand, so that a sail over the water or a cart's shafts carry nobody: "Paint with brush" paints it (go round a hull once and the inside is filled; the pointer is a ring as wide as the brush, and the slider runs from its smallest circle to its largest), "Rectangle fill" fills a rectangle you drag, and "Erase" makes either tool take surface away again. Highlight nothing and the whole picture carries. "Edit in the studio" on a vehicle opens this window again, to change its picture, its length or its surface. Place the token as any other. On the map it stays under the tokens whatever you click, tokens that stand on it move with it when you drag it, and a token you drag off its edge stays behind. When you turn a vehicle, the tokens on it go round with the deck and keep their places on it, but their portraits do not turn: they stay upright to the map, like every other token. A boat on a ship's deck does turn with the ship. Several vehicles on one map each carry their own, and a boat on a ship's deck is carried with whoever sits in it. Who is aboard is settled when the vehicle sets off: drag a ship under a swimmer and the swimmer stays in the water; let the ship stop under them and they are aboard for its next move. Undoing a vehicle's move in Atlas brings back the crew that made the trip and leaves everyone else where they are.

### Enhancements

- Atlas 0.25: tokens are saved as Atlas looks. On Atlas 0.25 and later, a still token with a frame or a backdrop is now saved as its parts as well as its picture, whether you make it in the studio, make it in bulk with a template or add it from a pack. The frame becomes one of Atlas' rings, and the ring, its color, the backdrop, the art and the cutout are things Atlas draws itself. A cutout now reaches past the token's square while the frame keeps its full size, as with a cutout made in Atlas; before, the frame was drawn smaller to make room. You can change the ring, its color, the background or the art in Atlas' own token editor, and ATM's frames show in Atlas' ring chooser. Tokens you already have change when you save them again in the studio, and so does a token made in Atlas when you give it a frame with "Add a ring in ATM": its frame replaces Atlas' ring on every map at once, open maps included. On Atlas 0.24 and earlier nothing changes: a token is one picture with everything in it.
- The studio says when a token's look was changed in Atlas. Open a token whose ring, ring color, backdrop, art or cutout you changed in Atlas since you last saved it in ATM, and the note under the preview names what differs and that saving puts ATM's version back. Cancel to keep what Atlas has.
- "Forget" on a token you deleted in Atlas also removes the pictures ATM kept for its look.
- Atlas 0.25: "Add a ring in ATM" and "Edit in ATM" on a token made in Atlas' "Create tokens" open the whole picture you gave Atlas, not the part Atlas cropped for its ring, so nothing is lost at the edges. The Picture step says so.
- Atlas 0.25: "Edit existing Atlas Tokens" now knows which tokens wear a ring in Atlas when the ring was chosen in Atlas' new ring panel, or when you set Atlas to give new tokens no ring.
- ATM now spells its words in American English throughout: "Frame color", "Color backdrop", "Favorites", "License", "Center the art again" and so on, in the studio, the side panel, pack windows and the README. Packs keep working as before: a pack made with an earlier version still shows its license.
- Choose what to import from a pack. The window a pack opens in now lists its tokens, frames and backdrops as rows with a tick each, like "Make bulk tokens…". Everything you do not have yet starts ticked; untick what you do not want, or use "Tick all" and "Tick none" above each list. What is already in your library is shown dimmed and cannot be ticked. The button says how many pictures and tokens it will add. What you leave out stays on offer: open the pack again later and it is ticked, ready to add.
- Tags of your own for each kind in a pack. Tokens, frames and backdrops each have a "Tags for…" field in the import window. What you type there is added to everything of that kind you import, besides the tags the pack gives it and the pack's name. For tokens, the tags of the chosen Atlas collection are shown as chips to click, as in "Make bulk tokens…".

### Fixes

- Atlas 0.25: a token no longer wears Atlas' ring over the frame ATM gave it. Atlas 0.25 keeps a token's ring in a new place, so "Add a ring in ATM" on a token that had a ring chosen in Atlas left that ring on, drawn over ATM's frame on the map and in the asset manager. ATM now takes it off there too. Save such a token in the studio once more and it is right.
- Atlas 0.25: a token made in Atlas' "Create tokens" now shows the picture ATM made for it. Atlas 0.25 keeps the whole art of such a token beside the token and draws that, so after ATM added a frame the token still showed its old art, with no frame at all. ATM now hands the token over to its own picture. Atlas' backdrop and the part of the art that reached over Atlas' ring go with it, since ATM's picture holds what you set in the studio; the token's ring color and effects in Atlas are kept.
- ATM no longer writes its picture over a file that Atlas 0.25 counts as its own and may remove.

### Known limits

- A token saved as an Atlas look: a change you make to its ring, color, background or art in Atlas' asset manager is replaced the next time you save the token in ATM. The studio warns you before you save. A change made on one token on a map stays on that token.
- A token saved as an Atlas look shows on Atlas' initiative card as its art alone, without ring and backdrop. That is how Atlas draws its cards.
- Moving tokens (GIF, WebM, MP4) are still saved as one picture, on every Atlas.
- A frame that became an Atlas ring stays in Atlas' ring chooser after you remove the frame from ATM. Remove it in Atlas' ring panel.
- On Atlas 0.25, after you add a frame to a moving token that is on an open map, ATM may still say that the open map shows Atlas' ring and ask you to close it and run "Take Atlas' ring off placed tokens". Atlas 0.25 takes the ring off placed tokens by itself, so you can dismiss the notice. On Atlas 0.24 and earlier it still holds.
- When ATM frames a token made in Atlas 0.25's "Create tokens", the whole art Atlas kept for it stays in Atlas' assets folder, unused. ATM does not delete Atlas' files.

- A frame or backdrop that a ticked token is made with is imported with that token and cannot be unticked while the token is ticked; its row says "Goes with a token you ticked." Untick the token first to leave its frame or backdrop out.
- XTM features are ATM's experimental features that need functions Atlas' plugin API does not have in any release yet. They are off until you switch on "Experimental: XTM features" in ATM's settings, and with Atlas as you install it from the community plugins switching it on changes nothing. The settings list each XTM feature and say what your Atlas lacks for it; [docs/xtm.md](docs/xtm.md) says what each waits for.
- Status rings show up only with an Atlas whose plugin API lets a companion draw on single tokens and add a row to a token's menu. No released Atlas can yet (0.25.0 cannot), so with those you will not see the row at all, also with XTM features switched on. ATM asks Atlas for the functions themselves and never goes around the API.
- A token wears one status ring at a time. A new color replaces the old one.
- Players who join through Atlas Online in a browser do not see status rings: Atlas sends them a token's art and its own ring color only. The player window on your own computer shows them.
- Which token wears which ring is kept in ATM's data, not in the map. A copy of a ringed token starts without a ring, a map moved to another vault arrives without its rings, and with ATM switched off the rings are not drawn; they come back when it is switched on.
- The row sits among Atlas' own rows of the token's menu and opens a window: Atlas' API gives a companion one row there, with no colors inside the menu itself.
- Vehicles need "Experimental: XTM features" switched on in ATM's settings, and show up only with an Atlas whose plugin API can keep a token on the floor. No released Atlas can yet (0.25.0 cannot), so with those you will not see the buttons at all, also with XTM features switched on. ATM asks Atlas for the function itself and never goes around the API.
- The highlighted surface says who is carried, not what you can click: a click on a sail over the water still takes the vehicle, since Atlas decides which token a click reaches. A vehicle made before there was a highlight carries by its whole picture until you open it and mark one.
- A vehicle carries tokens. Drawings, texts, pins, walls, lights that are not on a token and fog stay where they are on the map.
- A vehicle does not travel in a pack as a vehicle.
- Do not drag the two resize arrows at a selected vehicle's ends: Atlas resizes a token to 9 squares at most, and the ship shrinks to that. Undo puts it back.
- If you hold a vehicle still over another token for more than about half a second in the middle of a drag and then drag on, that token comes aboard: Atlas does not tell ATM where a drag begins and ends.
- After Obsidian is restarted or reloaded, undoing a vehicle's earlier move also brings along any token the vehicle had stopped under.
- Carrying needs ATM switched on. With ATM off, the vehicle still lies under the other tokens, and you move its crew with it by selecting them together.

## 0.1.7 - 2026-12-13

### Added

- Link a statblock in the studio. The Finish step has a "Statblock" row: "Choose statblock" lists the statblock notes in your vault by name, and the one you pick is written into the token, so Atlas gives the token that statblock when you place it on a map. Listed are the notes Atlas takes for a statblock: those whose properties say `statblock: true` (statblocks made in Atlas, and Fantasy Statblocks' own) or `statblock: inline`, and those that hold a `statblock` code block. When you edit a token, the row shows the statblock it links now, also one you linked in Atlas' asset manager, and "Change" and "Remove link" change it. A token you save without touching the row keeps whatever link it has in Atlas. A token made with "Make bulk tokens…" can be given one through "Edit" on its row.
- Place a token on the map from the side panel. Each token in the list has a map pin button, also in its right-click menu as "Place on the map". It opens Atlas' own card for the token under its row. Click "Place on map" on the card, then click the open map where the token goes. Atlas builds the token as it does from its asset manager, with its statblock and size.
- Import a pack from a link (a first version, to try out). "Import from a link…" beside "Import a pack…" in the side panel (or **Import a pack from a link** in the command palette) takes a pasted link, downloads the pack and shows it in the same window a pack file opens, where you choose to add it. It takes a share link of a file on Dropbox or Google Drive as you copy it, and the address of a pack file anywhere else, as long as it starts with `https://`. Where the link does not lead to a pack, the window says why and what to do: the file is not shared with anyone who has the link, the link is to a folder, nothing is there any more, or what came is a web page or not a pack.

### Known limits

- A statblock linked in the studio reaches the tokens you place afterwards. Tokens of it that are already on a map keep the statblock they have, or none: ATM cannot reach placed tokens. To change those too, use "Link statblock…" (or "Unlink statblock") on the token in Atlas' asset manager instead; that changes the same link, and the studio shows it the next time you open the token.
- Linking in the studio leaves the statblock's note as it is. Atlas' own "Link statblock…" also makes the token's art the statblock's picture when the note has none; for that, link in Atlas, or set the note's `image` yourself.
- A statblock link does not travel in a pack: it names a note in your vault, which the vault that receives the pack does not have.
- Placing a token takes two clicks before the one on the map, because Atlas offers "Place on map" only as a button on its own card and has no function yet that ATM could call for you.
- For each token you place this way, ATM keeps a one-token encounter in the token's collection, in an "Advanced Token Manager" folder of Atlas' encounters. Atlas places the token from it. You can delete that folder in Atlas at any time; ATM writes a token's file again when it is needed.
- The first time a token is placed, ATM waits a moment for Atlas to take the file in. If the card comes up without the token, click the pin twice to draw it again.
- A pack from a link can be at most 250 MB, and the file has to be shared with anyone who has the link: ATM does not sign in to Dropbox or Google Drive. Share links of other services (OneDrive, MEGA, WeTransfer and the like) open a page, not the file, and ATM says so. For any of these, download the pack with your browser and use "Import a pack…".
- Google Drive asks before it hands out a file larger than about 100 MB, and stops handing out a file that was downloaded very often. ATM answers the first for you, but this has not yet been tried on a real pack that large; if it fails, download the pack with your browser.

## 0.1.6 - 2026-12-12

### Added

- Bulk import of frames and backdrops. "Bulk Import…" on the side panel's Frames and Backdrops tabs (or **Bulk import frames or backdrops from a folder** in the command palette) asks for a folder on your computer and lists its pictures: each with its picture, its file name, a name taken from the file name that you can type over, and tags. Set tags for all of them at once, use the names of the folders inside as tags, untick what you do not want, and send a single picture to the other library. "Add to library" puts them all into your libraries; a frame's opening and whether it takes a color are measured as for a frame added alone. "Add to library and export as a pack…" does the same and then opens the pack export with those pictures chosen.
- Make bulk tokens. "Make bulk tokens…" at the top of the side panel (or **Make bulk tokens from a folder of portraits** in the command palette) asks for a folder of character portraits on your computer and one template for all of them, with the collection, folder, size and tags they share. The list shows each picture as the token it becomes, with a name taken from its file name and tags of its own. "Edit" opens a row in the studio to move its art, take off its background, change its frame or give it a cutout; "Done" there brings it back to the list. "Save" saves one row; "Save all and close" saves every ticked one. Each is a token like any made in the studio: open it from the token panel later to change it.
- Tokens in packs. "Export a pack…" now also lists the tokens you made in the studio, and is on the side panel's Tokens tab too. A token goes into the pack with the picture it was made from, its studio settings and the frame and backdrop it uses, which are added to the pack for you. Whoever adds the pack gets the token named, tagged, sized, framed and in its folder, in the Atlas collection they choose, and can open it in the studio to change it.
- Choose what goes into a pack by tag: the export window shows your tags as chips. Switch one on and "Choose all shown" takes everything that carries it.

### Changed

- A pack is now a zip file, `<name>.atmpack.zip`, with every picture a file of its own beside an `atmpack.json` that names them. It uploads anywhere a zip does, and a pack can be far larger than before. Packs of the older kind, `.atmpack`, are still added as before; ATM no longer makes them.
- "Export pack" asks where on your computer to save the zip, the Desktop to begin with. Where Obsidian cannot ask, the pack goes to `ATM/packs` in the vault as before.
- In the side panel's token list, "Recent", "Folders" and "Not in a folder" are each one row with a number, to open and close with a click. "Recent" is open to begin with; "Folders" and "Not in a folder" are closed. Inside a folder, the folders it holds are open.
- The tags of the token list, the frames and the backdrops are behind a "Filter by tag" row under the search box, closed to begin with: in the side panel, and in the studio's Frame and Background steps. It says how many tags there are; opened, it explains what a click does and shows each tag with the number of tokens, frames or backdrops that carry it. With a tag switched on, the row names it and offers "Clear", also while closed. On the Frames and Backdrops tabs and in the studio, the search and the tags switched on now stay as they are when the library changes or a frame is chosen.
- The side panel's "New token" button reads "Make a new token".
- The side panel's "Atlas tokens…" button reads "Edit existing Atlas Tokens", which is what it is for: a ring or new art for a token Atlas already has.
- A zip dropped on the side panel is opened as a pack. "Import a pack…" takes `.zip` and `.atmpack` files.

### Fixed

- The token list showed a tag twice when tokens spelled it with different capitals, such as "elf" and "Elf", and a click on one left out the tokens with the other. It is one tag now, and finds them all.

### Known limits

- A pack with tokens gives away the pictures the tokens were made from: that is what lets others change them. Leave a token out of a pack if its original art should stay with you.
- A pack's tokens get the pack's name and the maker's tags. Atlas lists a token under a tag only once the collection has a tag of that name: make it in Atlas' asset manager, as for a tag typed in the studio.
- Templates do not travel in a pack. A token from a pack keeps its look, but names no template.
- ATM still makes no network request. To share a pack by link, upload the zip wherever you like and link to it; whoever follows the link downloads the zip and adds it with "Import a pack…".
- A pack takes at most 500 frames and backdrops and 500 tokens, and "Bulk Import…" takes 500 pictures in one go.
- Bulk token creation takes still pictures only (PNG, JPG, WebP). Moving pictures (GIF, WebM, MP4) are counted and left out: make those one at a time with "Make a new token".
- Bulk token creation takes off no backgrounds by itself. Open a row with "Edit", or the token later, for that.

## 0.1.5 - 2026-12-11

### Changed

- The Background step offers "Remove the background" for every still picture. Before, it was offered only when ATM found a plain background, so it was absent for a picture that is see-through already and for one with a busy background. For those, ATM takes nothing off by itself and the window is the brush alone. Paint green over the figure, or draw round it and let "Fill closed shapes" fill the outline: everything that is not green comes off, whatever the background. Or paint red over a single part that should go, such as a shadow under a figure.

### Known limits

- A moving picture (GIF, WebM, MP4) is still not offered background removal.

## 0.1.4 - 2026-12-11

### Added

- The studio's Finish step offers the tags the chosen collection has for tokens in Atlas' asset manager. Switch them on and off, and the token is listed under them in Atlas.
- A brush in the cutout window. "Plot lines", the corners you pull, is still how a cutout starts and suits a simple area. "Brush" paints the area that shows over the frame, for a detailed one such as hair or a wing: Add paints, Erase takes paint away, with a brush size, Undo and Clear all. A painted cutout opens in Brush again when you change it.
- Token templates. A template keeps a frame, its color and a backdrop under a name, such as "Standard Monster" or "Moon Tribe". Save one from the Finish step under "Template options"; switch on "Use template" on the Picture step and choose it, and the token on the right takes that look. The frame, its color and the backdrop can still be changed in their steps, and the Finish step then offers "Update Template" and "Save as New Template", along with Rename and Delete. A new token starts with the template the last one used.
- A contributing guide, [CONTRIBUTING.md](CONTRIBUTING.md).
- Two more frames come with ATM: Sunburst, a bevelled band with rays, and Eclipse, a band with a clean inner circle and smoke outside it.

### Changed

- A token's tags keep their capitals, in the studio and in ATM's side panel. The side panel's search still ignores them.
- The Tags row of the Finish step sits below the collection, since the tags on offer are that collection's.
- The Wispy frame has a thicker, rounded band, and a slightly smaller opening for the art. Tokens made with it keep the look they have; one edited in the studio is redrawn with the new frame.

### Fixed

- Tags were written in lower case, so Atlas did not list a token under a tag with a capital in its name, such as "Party Member". A save now spells a token's tags the way the collection does. Tokens saved before are put right the next time they are saved from the studio.
- Saving a token taken over from Atlas no longer rewrites that token's tags in lower case.

### Known limits

- Updating or deleting a template changes nothing on the tokens made from it before. To give one of them the new look, open it in the studio, choose the template on the Picture step and save.
- A template names frames and backdrops of this vault's library, so templates do not travel in a pack. When a template's frame or backdrop has been removed from the library, ATM says so and draws the token without it.
- Each way of drawing a cutout keeps its own work: a turn from Plot lines to Brush does not turn the corners into paint, and the way on screen is the one that is saved.
- ATM cannot make a new tag in Atlas. A tag you type that the collection lacks stays on the token, and Atlas lists the token under it once you make a tag of that name in the asset manager. See entry 7 in [docs/atlas-requests.md](docs/atlas-requests.md).

## 0.1.3 - 2026-12-10

### Added

- Take a token Atlas made into the studio to add a frame or replace its art. The token keeps its id, its collection and the tokens already placed from it.
- Convert a collection's token art to WebP.
- Background removal in a window of its own, in three steps: what ATM found by itself, a brush that keeps and removes, and the closed-in patches. A preview shows the result on a light or a dark ground, and nothing is taken until it is applied.
- Zoom and move in the removal window and the cutout editor the way Atlas' map does: the wheel or a pinch zooms about the pointer, two fingers or the right button move.
- "Create and find" and "Save and find" copy the token's name, ready for the search of Atlas' asset manager.
- A step of the studio says when it goes on below what the window shows.

### Changed

- ATM depends on Atlas' files and its official plugin API only. What that API would have to offer for ATM to do more is collected in [docs/atlas-requests.md](docs/atlas-requests.md).

## 0.1.2 - 2026-12-10

### Changed

- The README and the plugin's description open with the notice Atlas VTT asks of community extensions, and the README says where to get help.
- The README installs from Obsidian's community plugins.

### Fixed

- The studio draws in the window in use, so it works in a window popped out of Obsidian.

## 0.1.1 - 2026-12-07

### Added

- After installing, the side panel opens once by itself, and a ribbon icon opens it at any time.

### Changed

- The release's files carry a build attestation, as Obsidian's publishing guide recommends.

## 0.1.0 - 2026-12-07

### Added

- The first release: a token studio for Atlas VTT. Frame a picture, remove its background, add a backdrop, draw a cutout, and save the result as a token in Atlas' asset manager.
- Five neutral frames that take any color.
- Frame and backdrop libraries with names, tags and stars, and packs to share them.
- A side panel that lists your tokens by folder, with a search and the ones used last.
