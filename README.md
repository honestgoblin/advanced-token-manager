# Advanced Token Manager

Advanced Token Manager is a community extension. It is not made, endorsed or supported by Atlas VTT or Atlas Online. For help, [open an issue](https://github.com/honestgoblin/advanced-token-manager/issues).

<a href="https://atlas-vtt.dev"><picture><source media="(prefers-color-scheme: dark)" srcset="https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-dark.svg"><img src="https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-light.svg" alt="Compatible with Atlas VTT" height="28"></picture></a>

A token studio for [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt), the virtual tabletop for Obsidian. It takes a picture to a finished token in one of your Atlas collections, and keeps the recipe so that you can change the token later.

Advanced Token Manager (ATM) is a companion plugin. It needs Atlas VTT installed and enabled, and Obsidian 1.8.7 or newer on desktop.

## What it does

- **Picture.** Drop a picture, choose a file, or right-click an image in your vault. PNG, JPEG, WebP, GIF, WebM and MP4.
- **Background.** Take a plain background off a picture, or lay a backdrop from your own library behind see-through art.
- **Frame.** Pick a frame from your library. Add your own frames with a name and tags, star your favourites, and give a grey frame any colour. Five frames come with ATM.
- **Cutout.** Optional: draw which part of the figure rises over the frame.
- **Finish.** Name, size, tags, folder, collection, and whether the token is a player character. The token appears in Atlas' asset manager a moment later.
- **Edit.** Open a token from ATM's side panel to change it. Tokens already on a map show the new picture.
- **Find.** The side panel lists your tokens by folder, with a search, tags and the ten you used last. ATM's folders are Atlas' own token folders.
- **Packs.** Export frames and backdrops you made as one `.atmpack` file, and add a pack someone gave you after a look at what is in it.

## Install

ATM is in Obsidian's community plugins.

**In Obsidian:** open **Settings → Community plugins → Browse**, search for **Advanced Token Manager**, and select **Install**, then **Enable**. Or open [its page in the community directory](https://community.obsidian.md/plugins/advanced-token-manager) and select **Add to Obsidian**.

**By hand:** download `main.js`, `manifest.json` and `styles.css` from a release and place them in `<your vault>/.obsidian/plugins/advanced-token-manager/`. Then enable the plugin.

## Use

Click the ribbon icon, or run **New token in the studio** from the command palette. **Open the token panel** docks the side panel with your tokens, frames and backdrops.

## Where your files are

- Frames, backdrops, the pictures tokens are made from and exported packs lie in the vault's `ATM` folder.
- Finished tokens lie where Atlas keeps tokens: their pictures in `atlas-vtt/assets` or in a collection's token folder, their records in `atlas-vtt/collections/<collection>/tokens`.
- Names, tags, stars and every token's recipe are in the plugin's own data file.

ATM writes Atlas' token files itself. Should a later Atlas change how it stores tokens, "Add to collection" may stop working until ATM follows.

## Privacy

ATM works offline. It makes no network request, has no telemetry and needs no account. A pack is a file you hand on yourself.

## Limits

- Desktop only.
- A cutout stays inside the token's square, so a token with a cutout has a smaller frame than one without.
- A token's colour is part of its picture. To change it, edit the token in ATM.
- A moving picture with a frame, backdrop or cutout is recorded anew as a WebM video.
- Tokens that were not made in ATM have no recipe and cannot be edited in it.

## Build

`npm install`, then `npm run build` writes `main.js` beside `manifest.json` and `styles.css`: the three files of a release. `npm test` runs the unit tests. `npm run test:browser` uses the studio by its buttons and fields in a headless Chromium, on a stand-in for Obsidian; it needs `npx playwright install chromium` once. The source is plain JavaScript in `src/`.

Pushing a tag builds a draft release on GitHub with the three files attached. The tag is the version in `manifest.json` exactly (`0.1.0`, not `v0.1.0`). `versions.json` names the oldest Obsidian each version runs on.

## Licence

Advanced Token Manager is free software under the GNU Affero General Public License, version 3. See [LICENSE](LICENSE). Copyright (C) 2026 Ryan Carlson (Honest Goblin).

Frames and backdrops you add, and packs you make from them, are yours: the licence of a pack is whatever its maker states in it.
