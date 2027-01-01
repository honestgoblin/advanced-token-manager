# Advanced Token Manager

Advanced Token Manager is a community extension. It is not made, endorsed or supported by Atlas VTT or Atlas Online. For help, [open an issue](https://github.com/honestgoblin/advanced-token-manager/issues).

<a href="https://atlas-vtt.dev"><picture><source media="(prefers-color-scheme: dark)" srcset="https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-dark.svg"><img src="https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-light.svg" alt="Compatible with Atlas VTT" height="28"></picture></a>

A token studio for [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt), the virtual tabletop for Obsidian. It takes a picture to a finished token in one of your Atlas collections, and keeps the recipe so that you can change the token later.

Advanced Token Manager (ATM) is a companion plugin. It needs Atlas VTT installed and enabled, and Obsidian 1.8.7 or newer on desktop.

## What it does

- **Picture.** Drop a picture, choose a file, or right-click an image in your vault. PNG, JPEG, WebP, GIF, WebM and MP4.
- **Background.** Take a plain background off a picture, or lay a backdrop from your own library behind see-through art. "Remove the background" opens a window that shows what ATM found: the background in red, the subject in blue. Where it got that wrong, paint over the picture with a brush: green keeps a part and locks it, so that nothing takes it and removal stops there; red removes. A green outline that closes is filled. A preview shows the result on a light or a dark ground. The settings and strokes are kept with the token, so they are there when you edit it. A picture that is see-through already, or whose background is not plain, gets the brush alone: ATM takes nothing off by itself. Paint green over the figure or draw round it, and everything else comes off, whatever the background; or paint red over a single part that should go.
- **Frame.** Pick a frame from your library. Add your own frames with a name and tags, star your favorites, and give a gray frame any color. Seven frames come with ATM.
- **Cutout.** Optional: mark which part of the figure rises over the frame. "Plot lines" puts corners around a simple area; "Brush" paints a detailed one, such as hair or a wing.
- **Templates.** Keep a frame, its color and a backdrop under a name, such as "Standard Monster" or "Moon Tribe", from "Template options" on the Finish step. Switch on "Use template" on the Picture step to give the next token that look; you can still change it, and write the change back into the template or save it as a new one.
- **Finish.** Name, size, tags, folder, collection, and whether the token is a player character. The tags are Atlas' own: pick from the ones the collection has in Atlas' asset manager, and the token is listed under them there. A tag you type that the collection lacks stays on the token, and Atlas lists the token under it once you make a tag of that name in the asset manager. The token appears in Atlas' asset manager a moment later.
- **Statblock.** Also on the Finish step: link one of the vault's statblock notes, and Atlas gives the token that statblock when you place it. Editing a token shows the statblock it links, also one linked in Atlas, to change or remove. Tokens already on a map keep what they have; for those, link in Atlas' asset manager.
- **Place.** "Create and find in Atlas" creates the token, copies its name and tells you where it is in Atlas' asset manager. Placing it on the map is one paste and one click there: Atlas gives other plugins no way to place a token.
- **Edit.** Open a token from ATM's side panel to change it. Tokens already on a map show the new picture.
- **Atlas' own tokens.** "Edit existing Atlas Tokens" in the side panel lists every token in your collections. A token ATM did not make can get a ring around the picture Atlas keeps ("Add a ring in ATM") or new art ("Replace art in ATM"). It stays the same token: its name, its collection, its statblock and its place on your maps.
- **Smaller pictures.** **Convert a collection's token art to WebP** (command palette, or the button in "Edit existing Atlas Tokens") writes a collection's PNG and JPEG token pictures again as WebP, as Atlas does with what it imports. It tells you first what it will touch. Tokens keep their place on your maps, and the pictures as they were go to Obsidian's trash.
- **Find.** The side panel lists your tokens by folder, with a search, tags and the ten you used last. ATM's folders are Atlas' own token folders.
- **Make bulk tokens.** "Make bulk tokens…" in the side panel points ATM at a folder of character portraits and makes a token of each with one template: a list with each token as it will look, its name and its tags, an "Edit" that opens the studio for one of them, and "Save all and close". Change any of them later like any other token.
- **Bulk import.** "Bulk Import…" on the Frames and Backdrops tabs takes a whole folder of frames or backdrops from your computer: one list with each picture, a name from its file name, and tags, added to your libraries in one go.
- **Packs.** Export tokens, frames and backdrops as one zip file, `<name>.atmpack.zip`, and add a pack someone gave you after a look at what is in it. A token from a pack arrives named, tagged and framed, and opens in the studio like one you made.

## Install

ATM is in Obsidian's community plugins.

**In Obsidian:** open **Settings → Community plugins → Browse**, search for **Advanced Token Manager**, and select **Install**, then **Enable**. Or open [its page in the community directory](https://community.obsidian.md/plugins/advanced-token-manager) and select **Add to Obsidian**.

**By hand:** download `main.js`, `manifest.json` and `styles.css` from a release and place them in `<your vault>/.obsidian/plugins/advanced-token-manager/`. Then enable the plugin.

## Use

Click the ribbon icon, or run **New token in the studio** from the command palette. **Open the token panel** docks the side panel with your tokens, frames and backdrops.

## Sharing a pack

- **Make one.** "Export a pack…" in the side panel. Choose tokens, frames and backdrops by hand, by search, or by switching on a tag and pressing "Choose all shown". Give the pack a name, your name and a license, and save the zip.
- **What a token brings.** The finished token, the picture it was made from, its studio settings, and the frame and backdrop it uses. That is what lets others change it, and it means the original art is in the pack.
- **Add one.** "Import a pack…", or drop the zip on the side panel. "Import from a link…" downloads a pack from a pasted Dropbox or Google Drive share link, or from the address of the file. ATM shows what the pack holds, who made it and under which license before anything is added. Tokens go into the Atlas collection you choose; what you already have from that pack is left out.
- **By hand.** A pack is an ordinary zip: `atmpack.json` beside `frames/`, `backdrops/` and `tokens/`. Open one ATM made to see the form.

## Where your files are

- Frames, backdrops and the pictures tokens are made from lie in the vault's `ATM` folder. So does an exported pack where Obsidian cannot ask you for a place on your computer.
- Finished tokens lie where Atlas keeps tokens: their pictures in `atlas-vtt/assets` or in a collection's token folder, their records in `atlas-vtt/collections/<collection>/tokens`.
- Names, tags, stars and every token's recipe are in the plugin's own data file.

ATM writes Atlas' token files itself. Should a later Atlas change how it stores tokens, "Add to collection" may stop working until ATM follows.

## Atlas versions

Tested with Atlas VTT 0.25.0: making, editing and bulk-making tokens, importing a pack, the place-on-map card, a statblock link, a moving token, the initiative list and the player window. With Atlas 0.26.2, making a token, changing it in Atlas' token editor and saving it again in ATM were tried. Atlas 0.26 draws tokens in 3D: a token ATM makes new starts in 3D like one made in Atlas, a token you already have stays flat, and Atlas' token editor switches either way; ATM keeps that switch when you save the token again. ATM uses only the files Atlas keeps its tokens in and Atlas' plugin API, never Atlas' inner workings. Those files are read the same way from 0.22.1 on; since 0.25.0 a token can also carry a look (Atlas' own ring, backdrop and art placement), which ATM reads and keeps out of the way of a frame it bakes in. What Atlas' plugin API would have to offer for ATM to do more is collected in [docs/atlas-requests.md](docs/atlas-requests.md).

## Experimental features (XTM)

Some features of ATM are experiments that need functions Atlas' plugin API does not have in any release yet. They are called XTM features and say "(experimental)" wherever they appear. They are off unless you switch on "Experimental: XTM features" in ATM's settings, and with Atlas as the community plugins install it, switching it on changes nothing: ATM asks Atlas for each function and offers a feature only where they are all there. The settings list the XTM features and what your Atlas lacks for each, and [docs/xtm.md](docs/xtm.md) says what each one waits for.

## Privacy

ATM works offline. It makes no network request, has no telemetry and needs no account. A pack is a file you hand on yourself: to share one by link, upload the zip where you like and link to it.

## Limits

- Desktop only.
- On Atlas 0.24 and earlier, a cutout stays inside the token's square, so a token with a cutout has a smaller frame than one without. On Atlas 0.25 and later the token is saved as an Atlas look: the frame keeps its full size and the cutout reaches past the square.
- A token's color is part of its picture. To change it, edit the token in ATM.
- A still that becomes a token with no frame, backdrop or cutout is stored as WebP where that is smaller. Animated pictures and videos are kept byte for byte.
- Converting to WebP holds a picture to 1024 pixels and loses a little detail, as any WebP does. It leaves alone animated pictures, pictures outside the `atlas-vtt` folder, and pictures that would not get smaller.
- The brush works on still pictures whose background ATM can take off, and a token keeps at most 120 strokes. Choosing another picture for a token starts the removal, and the brush, anew.
- A moving picture with a frame, backdrop or cutout is recorded anew as a WebM video.
- Of a token that was not made in ATM, Atlas keeps only the finished picture, at most 400 pixels wide. "Add a ring" works from that picture; for a sharper token use "Replace art" with the original. After either, the token is one of ATM's and can be edited.
- A token taken in from Atlas loses Atlas' own ring: its picture holds the frame. ATM switches the ring off on the maps that are closed. A map that is open keeps it until you close the map and run **Take Atlas' ring off placed tokens** from the command palette.
- ATM cannot add its entries to Atlas' own token menu. Use the side panel, the command **Add a ring to an Atlas token, or replace its art**, or right-click a token's file under `atlas-vtt` in Obsidian's file list.

## Build

`npm install`, then `npm run build` writes `main.js` beside `manifest.json` and `styles.css`: the three files of a release. `npm test` runs the unit tests. `npm run test:browser` uses the studio by its buttons and fields in a headless Chromium, on a stand-in for Obsidian; it needs `npx playwright install chromium` once. The source is plain JavaScript in `src/`.

Pushing a tag builds a draft release on GitHub with the three files attached. The tag is the version in `manifest.json` exactly (`0.1.0`, not `v0.1.0`). `versions.json` names the oldest Obsidian each version runs on.

## License

Advanced Token Manager is free software under the GNU Affero General Public License, version 3. See [LICENSE](LICENSE). Copyright (C) 2026 Ryan Carlson (Honest Goblin).

Frames and backdrops you add, and packs you make from them, are yours: the license of a pack is whatever its maker states in it.
