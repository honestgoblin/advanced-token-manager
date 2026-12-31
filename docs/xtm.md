# XTM: the experimental token manager features

XTM is the name for every feature of Advanced Token Manager that works only because of functions in Atlas' plugin API that released Atlas does not have. With Atlas as the community plugin list installs it, an XTM feature is not shown at all. It shows up with the Atlas Vibe fork ([Murphillious/atlas-vtt-vibe](https://github.com/Murphillious/atlas-vtt-vibe)), where those functions are built.

This file is the register: one row per XTM feature, with the API functions it asks for and where each of those stands. It answers two questions. Which of the features in use depend on the fork? And what has to reach Atlas' own releases before a feature can stop being XTM?

## What makes a feature XTM

- It calls at least one function of `app.plugins.plugins['atlas-vtt'].api` that no released Atlas has.
- It is offered behind two gates. The setting "Experimental: XTM features" in ATM's settings is off by default; with it off, ATM adds nothing to Atlas and calls none of those functions. With it on, ATM asks for each function by name before it offers the feature, never for a version, so the feature stays out of sight wherever a function is missing ([CLAUDE.md](../CLAUDE.md), "ATM must not be fragile").
- ATM's settings list every XTM feature of the build with what this Atlas lacks for it.
- Its buttons, menu rows, commands and window titles say "(experimental)".
- A feature that is experimental for another reason (its shape is not settled, but it needs nothing from the fork) is an experiment, not XTM, and has no row here.

## How an XTM feature travels

There is one line of ATM. A feature is built on an `exp/*` branch and tried in the Dev Sandbox. When it works, it merges into `develop` behind the two gates, is tried in the QA Sandbox, and reaches `main` and the public plugin with the next release. In the Campaign Vault it arrives with that release and is switched on in the settings. Nobody else sees it.

## The register

| Feature | What it does | API functions it asks for | Where those functions are | Where it is in ATM | In ATM's code |
| --- | --- | --- | --- | --- | --- |
| Status rings | "Status ring…" in the menu of a token on the map draws a colored ring around it, to mark a status effect. | `tokens.addLook`, `tokens.addMenuItem` | `addLook`: Atlas PR 1015, fork branch `api/token-look` (PR 1017, `api/token-look-portraits`, carries it to portraits). `addMenuItem`: in released Atlas since 0.25.0 (Atlas PR 1016 and fork branch `api/token-menu` before that). `addLook`: not in 0.25.0; PRs 1015 and 1017 open. | In `develop`, behind the setting | `src/statusRings.js` (`canMark`), `src/statusRingModel.js` |
| Vehicles | A token that lies under the others and carries the tokens that stand on it: a ship, a boat, a cart. | `tokens.setFloor`, and `tokens.list`, `tokens.onChange`, `tokens.place`, `tokens.cellSize` with a token's size, turn and library token in `tokens.list` | `setFloor` and a token's size and turn in `tokens.list`: fork branch `api/token-floor`, not proposed to Atlas yet. The library token (`assetId`) is in released Atlas since 0.25.0, as are the others. | In `develop`, behind the setting | `src/vehicles.js` (`FEATURE`, `canCarry`), `src/vehicleModel.js` |

Last checked: 2026-12-29, against Atlas 0.25.0 (released 2026-12-28), a stock build in the Dev Sandbox. The fork's branches were last checked 2026-12-22.

- **2026-12-29, Atlas 0.25.0 (`apiVersion` 0.3, `currentApi` 0.4):** `tokens.addMenuItem` is in released Atlas, and `tokens.list()` now gives each token's `assetId`, `imagePath` and `ringColour`. Not in 0.25.0: `tokens.addLook`, `tokens.setFloor`, and a token's size and turn in `tokens.list`. Both features stay XTM. Until this date the row said `addMenuItem` was Atlas PR 1016, open, and that the wider `tokens.list` was fork-only as a whole.
- **2026-12-29, can status rings use `tokens.setColour` and leave XTM? No, not for the tokens ATM makes.** Tried on stock 0.25.0 with `setColour(ids, '#00ff00')`, the color read back from every token: a token with no ring (ATM's baked frame, or `look.ring: null`) shows nothing; a ring whose `colouring` is `'none'` shows nothing; a recoloring ring turns green; the player window shows what the GM's map shows; a downed token (a character at 0 hit points) is drawn grey, its ring and color too. So `setColour` marks only tokens that wear one of Atlas' recoloring rings, and the fork cannot drop `addLook` while ATM's tokens are baked. `src/statusRings.js` is unchanged.

## Which build of the fork has what

No single branch of the fork holds every function yet, so an XTM feature shows only in a vault whose Atlas was built from a branch that has its functions.

| Vault | Atlas build | Has | Missing |
| --- | --- | --- | --- |
| Atlas Dev Sandbox | stock 0.25.0, as released (since 2026-12-29) | `addMenuItem` | `addLook`, `setFloor` |
| Atlas QA Sandbox | 0.25.0-beta.0 with the floor branch | `setFloor` | `addLook`, `addMenuItem` |

So since 2026-12-29 no sandbox runs status rings; vehicles run in the QA Sandbox.

- **2026-12-30, evening:** that setting is removed; looks are what ATM saves on Atlas 0.25 and later. Never XTM: stock Atlas 0.25.0 has everything it asks for.
- **2026-12-30, later:** that setting is now "Experimental: tokens saved as Atlas looks" and covers every still studio token with a frame or a backdrop. Still not XTM.
- **2026-12-30:** the Dev Sandbox runs a build of `exp/native-cutouts` on the same stock Atlas 0.25.0, with "Experimental: cutouts drawn by Atlas" switched on. That experiment needs nothing from the fork, so it is not XTM and has no row here.
- **2026-12-29:** the Dev Sandbox got stock Atlas 0.25.0, to try ATM against unmodified Atlas, and a build of `claude/atm-atlas-0-25-compat`. Until then it ran 0.23.1-beta.0 with the look, portraits and menu branches (`check/all-three`: `addLook`, `addMenuItem`, no `setFloor`), where status rings ran. The whole vault as it was is in `~/Atlas Dev Sandbox backups/2026-12-29-before-atlas-0.25.0/`.
- **2026-12-22:** status rings ran in the Dev Sandbox and vehicles in the QA Sandbox, and no vault ran both.

- **2026-12-22:** the fork has a local branch `vibe` that holds every function in the register: Atlas Vibe's own branch `feature/player-window-touch` (Atlas 0.24.0, the touch table and `tokens.setFloor`) with `api/token-look-portraits` and `api/token-menu` merged in. Its API says 0.6. Typecheck, lint, the boundary check and the build pass; of 23,298 unit tests one fails, a sound library folder-watch test that fails the same way on `feature/player-window-touch`. It is not pushed and not installed in any vault yet, so the table above still holds.
- **2026-12-22:** Vehicles is behind the setting (it was offered wherever `tokens.setFloor` existed) and in the list handed to `xtm.start`. Since 2026-12-21 the Campaign Vault runs a hand-copied test build from before that: Atlas Vibe 0.24.0 with `tokens.setFloor` (the fork's tag `touch-0.24.0-floor`) and ATM 0.1.7 with vehicles always on. When a released ATM replaces it there, vehicles need the setting switched on.
- **2026-12-22, later:** the Campaign Vault runs both features. Atlas Vibe there is the `vibe` branch (the fork's local tag `touch-0.24.0-xtm`: `setFloor`, `addLook`, `addMenuItem`), and ATM is a hand-copied build of `claude/ship-sized-token-feasibility-943a60` (pull request 17: `develop` with status rings and pack import, plus vehicles and their highlight tools). It still says 0.1.7. Both features need "Experimental: XTM features" switched on there. The builds they replaced are in `.obsidian/atlas-vtt-backup-touch-0.24.0-floor/` and `.obsidian/advanced-token-manager-backup-0.1.7-vehicles-2026-12-21/`. The `vibe` build was not tried in a sandbox first.
- **2026-12-22:** both features are in `develop` behind the setting: status rings since pull request 16, vehicles with pull request 17. Until then their rows named the branches `exp/status-rings` and `claude/ship-sized-token-feasibility-943a60`. Ryan tried both together in the Campaign Vault on the builds named above, with the setting on.

## Keeping the register

- Add a row in the same change that adds an XTM feature, name every function its check asks for, and add the feature to the list handed to `xtm.start` in `src/studioPlugin.js`.
- When Atlas merges or releases a function, change the row's "Where those functions are" and add a dated line under the table. Do not delete what was there.
- A feature leaves the register when a released Atlas has every function it asks for. From then on it is an ordinary feature: it loses "(experimental)", gets its change log entry under its category, and its Discord post.
- What Atlas' API lacks, and what would lift each limit, is in [atlas-requests.md](atlas-requests.md). This file only says which features wait on which functions.
