# Contributing to Advanced Token Manager

Bug reports, ideas and changes are welcome. Advanced Token Manager (ATM) is a community extension for [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt); it is not made, endorsed or supported by Atlas VTT or Atlas Online, so please bring ATM's problems here and not to Atlas.

## Report a bug or suggest something

[Open an issue](https://github.com/honestgoblin/advanced-token-manager/issues). For a bug, say:

- what you did, what you expected and what happened instead,
- your versions of Obsidian, Atlas VTT and ATM, and your operating system,
- the kind of picture, if it matters (PNG, JPEG, WebP, GIF, WebM or MP4).

A picture or a pack that shows the problem helps, if you are free to share it.

## Propose a change

For anything larger than a small fix, open an issue first, so that we can agree on the way before you write it. Then send a pull request against `develop`, where changes wait for the next release; `main` holds only released versions.

Leave the version alone: `manifest.json`, `versions.json` and `package.json` change when a release is made.

## Build and test

Use the Node version in `.nvmrc`.

- `npm install`, then `npm run build` writes `main.js` beside `manifest.json` and `styles.css`.
- `npm test` runs the unit tests.
- `npm run test:browser` uses the studio by its buttons and fields in a headless Chromium, on a stand-in for Obsidian. It needs `npx playwright install chromium` once.

Both sets of tests have to pass. A change in behavior comes with a test that shows it.

The source is plain JavaScript in `src/`. The tests are TypeScript, in `tests/unit` and `tests/browser`.

## What every change has to keep

- **ATM must not be fragile.** It may depend on Atlas' file formats and on Atlas' official plugin API, and on nothing else of Atlas: no CSS class names, no internals, no synthetic clicks. Where a feature cannot be built inside that, it becomes a manual step for the user instead. A feature that needs an API function is shown only when that function exists.
- **ATM works offline.** No network request, no telemetry, no account.
- **ATM follows Obsidian's rules.** Obsidian's community directory scans every release, and its findings are public. Read the [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines) and the [developer policies](https://docs.obsidian.md/Community+directory/Developer+policies): among them, `activeDocument` and not `document`, no `innerHTML`, and nothing left running when the plugin unloads.
- **ATM follows Atlas' rules.** The [brand and extension policy](https://atlas-vtt.dev/legal/brand) says how a community extension names and presents itself.

## License

ATM is free software under the GNU Affero General Public License, version 3. By sending a change you agree that it is published under that license. See [LICENSE](LICENSE).
