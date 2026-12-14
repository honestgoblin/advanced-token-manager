# What Atlas' plugin API could offer companion plugins

This is a running archive of places where Advanced Token Manager (ATM) met the edge of what a companion plugin can do with Atlas VTT. It is kept to share with Atlas' maintainer at a later date, for ATM and for other plugins that will meet the same limits.

ATM depends only on Atlas' file formats and its official plugin API (`app.plugins.plugins['atlas-vtt'].api`). It does not use Atlas' CSS class names, React internals, stores or renderer privates, and it sends no synthetic clicks or drops. Each entry below is something ATM left out or reduced for that reason, and what would lift the limit. The suggested functions are sketches of the need, not demands for one signature.

Entries are never deleted. When an Atlas release changes one, the entry gets a dated line.

---

## 1. Put a library token on the open map

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** A user finishes a token in ATM's studio and wants it on the map they have open, in one step ("Save and place").
- **What Atlas offers today:** `tokens.place` moves tokens that are already on the map and ignores ids it does not list. No command, `obsidian://` link or drop target takes a token from outside; the asset manager's drag is its own internal state. Writing the token into the `.atlasmap` file works only for a closed map, and would skip what Atlas works out when it places a token: vision defaults, statblock values, rolled hit points.
- **What would lift it:** a function that places a library token by its asset id, for example `tokens.add({ assetId, x?, y? })`, built by Atlas exactly as a click in the asset manager builds it. Without a position, the middle of the view would do.
- **What it makes possible:** "Save and place" in token studios; generators that put a rolled encounter on the map; importers that place what they bring in.
- **What ATM does meanwhile:** saves the token, copies its name, and tells the user where to find it in Atlas' asset manager. Since 2026-12-12 the side panel also offers the card described in the next line.
- **2026-12-12, Atlas 0.23.0 (`src/app/links/`, `asset-manager/utils/tokenSpawnService.ts`):** Atlas already has a "Place on map" that starts from a file. An encounter JSON embedded in a note (`![[…/encounters/….json]]`) shows as a card whose button puts the encounter in the user's hand to set down on the open scene, built as the asset manager builds it. The function behind it, `placeEncounterFile`, is not in the API, so a companion reaches it only through a user's click on that card. ATM now uses this: a map pin on a token in its side panel writes a one-token encounter (`encounters/Advanced Token Manager/place-<token id>.json`) and draws Atlas' card for it under the token's row, through Obsidian's `MarkdownRenderer`. Tried in the QA Sandbox against the 0.23.0 build there. What this costs, and an API would lift: two clicks before the one on the map; a button that Atlas shows only while the pointer is over the card, which ATM overrides with a style rule on its own box (any button inside it is fully visible) that names no class of Atlas'; the whole card where only its button is wanted; an encounter left in the user's library for every token placed; and a wait of a fixed 1.5 seconds after writing a new file, since nothing tells a companion when Atlas has taken a file into its index. The tracker's "Place on Map" only moves a combatant that is already in the scene, beside the map. Exposing the same path in the API (place an encounter file, or a token asset, by id or path), or an event when the library has taken in a file, would cover this entry without new placement code in Atlas.

## 2. Read and set a placed token's picture and ring

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** ATM adds a frame to a token Atlas made. The new picture holds the frame, so the token must lose Atlas' own ring. Atlas copies `showRing` onto each token when it is placed, so tokens already on maps keep the ring over the new picture.
- **What Atlas offers today:** a `TokenHandle` carries `id`, `name`, `x` and `y` only: nothing says which library token it came from, what it shows, or whether it has a ring. Atlas' own fix (`services/tokenRingSync.ts`, `setTokenRing`) reaches the open maps through their stores, which a companion must not do. A companion can rewrite closed `.atlasmap` files, but an open map's next autosave writes the old value back.
- **What would lift it:** either of these.
  - `assetId`, `imagePath` and `showRing` on `TokenHandle`, and a way to change `showRing` on placed tokens.
  - One function that does what `setTokenRing` does: set the ring for a library token and every token placed from it, on open and closed maps.
- **What it makes possible:** any plugin that changes a token's art can keep the map, the asset card and the initiative list in step; plugins that restyle tokens (status rings, faction colours) get a supported switch.
- **What ATM does meanwhile:** sets `showRing: false` in closed map files only, lists the open maps that hold the token, and asks the user to close them and run the fix again.

## 3. Add entries to a token's menu in the asset manager

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** "Add a ring in ATM", "Replace art in ATM" and "Edit in ATM" belong on the token the user is looking at, which is in Atlas' asset manager.
- **What Atlas offers today:** the API has extension points for appearance settings and token overlays, none for menus. The asset manager's context menu is Atlas' own component.
- **What would lift it:** an extension point for menu entries on library assets, for example `assets.addMenuItem({ types: ['token'], title, icon, onClick(asset) })`, where `asset` gives at least the id, the collection and the art's path. A matching one for tokens on the map would serve the same plugins.
- **What it makes possible:** companions that act on a token, a map or an encounter can be reached where the user already is, the way Obsidian's `file-menu` event serves plugins that act on files.
- **What ATM does meanwhile:** offers the entries in its own side panel, as commands, and in Obsidian's file menu on a token's record or art file.

## 4. Open the asset manager at a token

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** After saving a token, ATM wants to show it to the user in Atlas, ready to be placed.
- **What Atlas offers today:** no command or API function opens the asset manager, and none selects a collection, folder or asset in it.
- **What would lift it:** a command that opens the asset manager, and a function such as `assets.reveal(assetId)` that opens it at that asset.
- **What it makes possible:** a hand-over from any companion that makes or changes library assets. With entry 1 it is not needed for placing, but it stays useful for "show me what was just imported".
- **What ATM does meanwhile:** names the collection and folder in a notice and copies the token's name for the asset manager's search.

## 5. Read the token library, and be told when it changes

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** ATM lists Atlas' tokens so the user can pick one to change, and follows tokens the user moves or renames in Atlas.
- **What Atlas offers today:** the record files, which ATM reads: `atlas-vtt/collections/<collection>/tokens/**/<id>.json` with the `atlasRecord` key, format 1. This works and has been stable from 0.22.1 to 0.23.0, but it is a file format ATM has to re-check at every release, and ATM cannot tell a record Atlas has taken in from one it is still holding back (a copy waiting out `COPY_SETTLE_MS`, a file from a newer format).
- **What would lift it:** `assets.list({ type: 'token', collection? })` returning id, name, collection, tags, art path, ring, size and folder, and `assets.onChange(listener)`.
- **What it makes possible:** token pickers, bulk tools and exporters that show exactly what Atlas shows, without each plugin carrying its own copy of the reader's rules.
- **What ATM does meanwhile:** reads the record files and checks its assumptions against Atlas' reader at each release (see the README's "tested with" line).

## 6. Create or change a library token through Atlas

- **Recorded:** 2026-12-10, against Atlas 0.23.0 (API 0.2).
- **Context:** ATM writes token art and record files itself. That is how every token it makes reaches Atlas, and how it saves over one.
- **What Atlas offers today:** Atlas takes in a record another plugin writes (on the vault's `create` and `modify`) and follows a vault rename of the art everywhere. Both hold in 0.23.0. What a companion cannot get this way: Atlas' own thumbnail and image conversion, its checks, and one moment at which the token is known to be in the library.
- **What would lift it:** `assets.saveToken({ id?, name, collection, folder?, tags?, art, showRing?, size?, playerCharacter? })` that creates a token or replaces one by id and resolves when the library holds it.
- **What it makes possible:** companions stop writing into Atlas' folders at all, so a change to the record format can no longer break them; entries 1 and 4 can follow a save without waiting on a file watcher.
- **What ATM does meanwhile:** writes the files in the format Atlas reads, keeps every field of a record it does not own, and moves files through the vault so Atlas follows.
- **2026-12-11, still Atlas 0.23.0:** ATM now adds many tokens at once, from a pack another user made (`src/store.js` `importTokens`). Each is one art file and one record written as above, so a pack of 200 tokens is 400 file events for Atlas to take in one by one, with no thumbnail made by Atlas and no word back on which were accepted. A call that takes several tokens at once, or `assets.saveToken` awaited in a loop, would let ATM show true progress and report a token Atlas refused. Other companions that ship content (monster packs, map packs with their tokens) meet the same.

## 7. Read a collection's tags, and register a new one

- **Recorded:** 2026-12-11, against Atlas 0.23.0 (API 0.2).
- **Context:** A user gives a token tags in ATM's studio and expects them to be Atlas' tags: the ones in the asset manager's sidebar ("Party Member"), which filter the token grid. They also want to make a new tag there, which is the part ATM cannot do.
- **What Atlas offers today:** two things in files, none in the API. A token's record carries `tags`, an array of strings, which ATM writes. A collection registers its tags in `collection.json` under `tags`, keyed `tokens:<id>` with `{ id, name, group }` (`services/tagGroups.ts`, `AssetService.createTag`); the id is the name in lower case with hyphens. The sidebar lists only registered tags, and a token carries one when its `tags` hold that tag's name or id exactly, capitals included (`hasAssetTag`). So a companion can assign an existing tag by writing its name into the record. It cannot register a new tag without rewriting `collection.json`, which also holds the collection's grid defaults, conditions and party, which Atlas calls a file only it writes (`library/libraryPaths.ts`), and which Atlas saves over from its own state.
- **What would lift it:** a way to read the tags a collection registers for tokens and to register one, for example `tags.list({ collection, group: 'tokens' })` and `tags.create({ collection, group: 'tokens', name })`. Entry 6's `assets.saveToken` could instead register any tag it is given that the collection lacks.
- **What it makes possible:** importers and token makers that file what they bring in under the user's own tags, or under a new one ("Imported 2026-12"), with the sidebar showing it at once; bulk taggers.
- **What ATM does meanwhile:** reads `collection.json` and never writes it. The studio offers the tags the chosen collection registers for tokens, and a save spells the token's tags as the collection does, so Atlas lists the token under them at once. A name the collection lacks stays on the token unseen until the user creates a tag of that name in Atlas' asset manager, which then finds the token; the studio says so. (Through 0.1.3 ATM wrote tags in lower case, so a tag with a capital in its name did not match. That was ATM's own fault, not a limit of Atlas.)
- **2026-12-11, still Atlas 0.23.0:** tokens from a pack arrive with their maker's tags and the pack's name as a tag (`src/packZip.js` `tokenFacts`). None of them is registered in the receiving collection unless a tag of that name happens to exist, so a pack's tokens are not listed under their tags in Atlas until the user makes each tag by hand. Registering tags is the one thing that stands between "added a pack" and "can filter by it in the asset manager"; ATM tells the user to make the tags in Atlas.

## 8. Link a library token to a statblock

- **Recorded:** 2026-12-12, against Atlas 0.23.0 (API 0.2).
- **Context:** A user making a token in ATM's studio wants to say which statblock it has in the same window, instead of saving, finding the token in Atlas' asset manager and linking it there. The same holds for any companion that makes tokens for creatures: a monster importer, a pack of tokens that ships with its statblocks.
- **What Atlas offers today:** a file field, and nothing in the API. A token's record carries `statblockPath`, the vault path of a statblock note (`services/AssetService.ts` `TokenAsset`), and Atlas reads it when the token is placed (`asset-manager/utils/tokenSpawnData.ts` `resolveTokenSource`). A record written by hand with that field is taken in: checked in a running Atlas 0.23.0, which kept the field when it rewrote the file with its thumbnail. So a companion can set, change and clear the link in the file. What it cannot get this way is the rest of what Atlas' own linking does (`services/TokenStatblockLinkService.ts` `linkTokenToStatblock` and `unlinkToken`):
  - tokens of it already on maps get the statblock, its name, its resources and its difficulty, on open maps through the service's `link-changed` event and in closed maps' files; a link written to the record reaches none of them, and they keep the old statblock or none;
  - the statblock's note gets the token's art as its `image` when it shows no picture, and loses it again on an unlink;
  - the asset manager and open statblock views are told of the change.
  Nor is there a way to ask which notes Atlas takes for a statblock. The rule is in `statblocks/notes/statblockSource.ts` (`statblock: true` in the properties, with or without `atlas-template`; `statblock: inline`; a `statblock` code block), and Atlas' own picker (`asset-manager/statblock-link/useStatblockEntries.ts`) also lists what Fantasy Statblocks' bestiary knows by a note's path and names each entry through the template's meanings ("Huge Dragon · CR 16"). A companion has to carry its own copy of that rule and shows plainer names.
- **What would lift it:** a way to link and unlink through Atlas, for example `assets.linkStatblock(assetId, notePath | null)` doing exactly what "Link statblock…" does, or a `statblockPath` on entry 6's `assets.saveToken` that Atlas treats as a link made by the user. And a way to list what can be linked, for example `statblocks.list()` returning path, name and Atlas' one-line description, or `statblocks.isStatblock(path)`. A function that opens Atlas' own link dialog for a token (`assets.chooseStatblock(assetId)`) would serve as well, and keeps the preview Atlas shows there.
- **What it makes possible:** token makers and importers that hand over a creature ready to play, with its statblock, on the maps it is already on; bulk linking of a folder of tokens to a folder of statblocks by name; a pack of tokens that links the statblocks it brings.
- **What ATM does meanwhile:** writes `statblockPath` into the record from the studio's Finish step, and only when the user changed the link there: a record's link is otherwise kept as Atlas has it, and read from the record each time the token is opened. It lists statblock notes by its own copy of Atlas' rule (`src/statblockNotes.js`), read from Obsidian's metadata cache, with the note's `name` or file name. It does not write to the statblock's note and does not touch map files for this. The studio says that placed tokens keep what they have and sends the user to "Link statblock…" in Atlas' asset manager for those; the change log says the same of the statblock's picture.
