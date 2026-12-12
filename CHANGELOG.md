# Changelog

What changed in Advanced Token Manager, newest first. Each version is a release on GitHub and what Obsidian's community plugins install.

## Unreleased

### Added

- The studio's Finish step offers the tags the chosen collection has for tokens in Atlas' asset manager. Switch them on and off, and the token is listed under them in Atlas.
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
- Five neutral frames that take any colour.
- Frame and backdrop libraries with names, tags and stars, and packs to share them.
- A side panel that lists your tokens by folder, with a search and the ones used last.
