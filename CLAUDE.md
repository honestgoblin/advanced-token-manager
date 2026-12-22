# Advanced Token Manager: rules for work in this repository

## Branches: `develop` collects work, `main` holds releases

- `main` is what users have installed. It moves only when a version is released, and every release tag sits on it. It stays the GitHub default branch.
- `develop` collects finished features and fixes between releases. Start feature and fix branches from `develop`, and open their pull requests against `develop` (`gh pr create --base develop`). Squashing them is fine.
- A release is one pull request from `develop` into `main`, holding the version bump and the change log heading, merged with a merge commit and never squashed. Tag the merge commit on `main`.
- An urgent fix to a released version branches from `main` and merges into `main`. Then merge `main` back into `develop`, as after every release, so nothing lands on one and not the other.
- Merge into `develop` only work whose tests pass, so a release can be cut from it on any day.
- Committing, pushing and opening pull requests still wait for the user to ask.

## Experimental work runs beside `develop`, not in it

An experiment is work whose shape or future is not settled yet: it may take longer than a release or two, change course, or be dropped.

- Give each experiment its own branch from `develop`, named `exp/<what-it-tries>` (such as `exp/hex-grid-rings`), in its own worktree. `develop` stays ready to release and never waits for an experiment.
- Open a draft pull request into `develop` early, so the tests run on every push and a merge cannot happen by accident. Mark it ready only when the work is.
- Merge `develop` into the experiment branch often, and at least after every release. Merge, never rebase: the branch is pushed, and force-pushing is not allowed.
- When an experiment runs long but parts of it are finished, merge those parts into `develop` behind a setting named "Experimental: …" that is off by default. The code stays tested with everything else while users who do not turn the setting on see no change. Hidden work needs no change log entry or Discord post yet. When the feature is ready, remove the setting, and that change gets its entry under "New features" or "Enhancements".
- For people to try an experiment before it is released, publish a pre-release from its branch: set `manifest.json` to a version such as `0.2.0-beta.1`, tag that commit with the same name, and mark the drafted GitHub release as a pre-release, with notes saying what to try and what may break. BRAT installs pre-releases; Obsidian's own updates ignore them, and `main` does not change.
- An experiment that is given up is closed, not left open: close its pull request with a short note on why, and delete its branch. If Atlas' files or API were what stopped it, add or update an entry in [docs/atlas-requests.md](docs/atlas-requests.md).
- An experiment that is finished merges into `develop` like any other change, with its category, change log entry and Discord post.
- Publishing a pre-release, like pushing and opening pull requests, waits for the user to ask.

## XTM: experimental features that need the Atlas Vibe fork

XTM ("experimental token manager") names every ATM feature that works only because of functions in Atlas' plugin API that released Atlas does not have. Such a feature runs only with the Atlas Vibe fork (`Murphillious/atlas-vtt-vibe`), where those functions are built. The name is for keeping track of which features in use depend on the fork.

- An XTM feature is offered behind two gates, and both must hold.
  - The setting "Experimental: XTM features" in ATM's settings, off by default (`src/xtm.js`). With it off, ATM adds nothing to Atlas and calls none of those functions, whatever Atlas offers: a released Atlas that one day ships a function of the same name in another shape meets no XTM code.
  - Each function the feature asks for exists, asked by function ("ATM must not be fragile").
- There is one line of ATM, and no branch that collects XTM features. A feature is built on its own `exp/<what-it-tries>` branch and tried in the Dev Sandbox. Once it works and its tests pass, it merges into `develop` behind the two gates, and reaches `main` and the public plugin with the next release, where it stays out of sight for everyone who has not switched the setting on.
- Every XTM feature is in the list handed to `xtm.start` in `src/studioPlugin.js`, with its name and the functions it asks for, so that the settings say which features this Atlas can run and what it lacks for the others.
- Every XTM feature has a row in [docs/xtm.md](docs/xtm.md): what it does, each API function it asks for, where that function stands (fork branch, pull request to Atlas, released), and where its code is. Add or update the row in the same change as the code.
- Its buttons, menu rows, commands and window titles say "(experimental)".
- Its change log entry begins "XTM:" and says under "Known limits" that it needs the setting and that no released Atlas shows it. This holds although the feature is behind a setting: the user wants XTM features in the change log. It gets no Discord post while it is XTM.
- When work touches the API functions a feature asks for, or an Atlas release or merged pull request changes where one stands, update the row and keep the old state in a dated line.
- A feature stops being XTM when a released Atlas has every function it asks for. Then it leaves the list in `src/studioPlugin.js` and the setting's gate, loses "(experimental)", its row leaves the register, and it gets its category, change log entry and Discord post like any other change.
- An experiment that needs nothing from the fork is not XTM and has no row.

## Three vaults, one way through them

A build is tried where a mistake costs least and moves on only when it held there. Each vault's Atlas and ATM are named in [docs/xtm.md](docs/xtm.md).

- **Atlas Dev Sandbox** (`~/Atlas Dev Sandbox`): parallel work on larger structural changes. It takes builds of `exp/*` branches and whatever Atlas build that work needs.
- **Atlas QA Sandbox** (`~/Atlas QA Sandbox`): changes, updates, fixes and minor features, mostly ATM's. It takes builds of `develop`, on the Atlas Vibe build the Campaign Vault runs or the one meant for it next, so that what passes here says something about the table.
- **Campaign Vault**: actual play. ATM comes from Obsidian's community plugins, a released version; Atlas Vibe is a tagged build. What goes in and how is in `TOUCH-TABLE-UPDATES.md` of the Atlas fork, which holds for every Atlas build copied anywhere.
- Before copying a build into a vault, look at what is installed there: other sessions copy builds too. Never touch a plugin's `data.json`.
- Copying a build into any vault waits for the user to ask, and for the Campaign Vault each time anew.

## Every change is a new feature, an enhancement or a fix, and that sets the version

Decide the category of each change users can notice, as part of the same work, and say it when the work is reported.

- **New feature:** something users could not do at all before, such as a new tool, window, command or kind of import or export.
- **Enhancement:** an existing feature does more or works better, such as a new option on it, clearer wording, a better layout or more speed.
- **Fix:** something that went wrong before is right now.

When unsure between a new feature and an enhancement, ask: could a user do this task with ATM before, at all? If yes, it is an enhancement.

The categories decide the next version number, which follows `0.minor.patch`:

- If "Unreleased" holds at least one new feature, the release raises the minor number and sets the patch number to 0: 0.1.7 becomes 0.2.0, then 0.3.0.
- If it holds only enhancements and fixes, the release raises the patch number: 0.1.7 becomes 0.1.8.
- Tags and `manifest.json` carry the bare number, with no "v" in front: `0.2.0`. Obsidian and the release workflow need the tag to match the manifest exactly.
- Moving to 1.0.0 is the user's call alone; never propose it as part of a release.

## ATM must not be fragile

ATM is a companion to Atlas VTT and has to keep working across Atlas releases.

- ATM may depend on Atlas' file formats (token art, `atlasRecord` JSON, `.atlasmap`) and on its official plugin API, `app.plugins.plugins['atlas-vtt'].api`.
- ATM must not depend on Atlas' CSS class names, React internals, stores, renderer privates, or synthetic clicks and drops.
- Where a feature cannot be built inside that, do not build the fragile version. Say what is lost and give the user a manual step instead.
- A feature that needs an API function Atlas does not have yet is shown only when that function exists, checked by feature, never by version number.

## Record what Atlas' API would have to offer

Every time work on ATM runs into something Atlas' files and official API cannot do, write it down in [docs/atlas-requests.md](docs/atlas-requests.md) before moving on. That file is an archive to share with Atlas' maintainer later, for ATM and for other companion plugins that meet the same limits.

- Add an entry when a feature is cut, reduced to a manual step, or built in a weaker form because of such a limit. Also add one when a possible API comes up in planning, even if nothing is built.
- Each entry gives: the context (what ATM was trying to do and for whom), what Atlas offers today and where that stops (with the Atlas version and file read), the API or change that would lift the limit, the features it would make possible in ATM and in plugins like it, and what ATM does in the meantime.
- Describe the need, not only one function signature: the maintainer may solve it another way.
- Update an entry when a later Atlas release changes the picture, and keep the old state in a dated line. Do not delete entries.
- Recording a request changes nothing about the rule above. ATM does not reach into Atlas' internals while it waits.
- Nothing from this file is posted to Atlas' repository, or sent anywhere, without the user asking for it.

## Every feature and fix goes in the change log and gets a Discord post

Every time a new feature or a bug fix is made, do both of these as part of the same work, without being asked.

- Add it to [CHANGELOG.md](CHANGELOG.md), in the same change as the code, so that it reaches `develop`, and later `main`, in the same merge as the code.
  - Put it under "Unreleased", below the heading of its category: "New features", "Enhancements" or "Fixes". A limit users will meet goes under "Known limits". Versions up to 0.1.7 used "Added", "Changed" and "Fixed"; leave those as they are. When a version is released, "Unreleased" becomes that version's heading with its date, and a new empty "Unreleased" goes above it.
  - Write for someone who uses ATM, not for someone who reads its code: what they can do now, or what went wrong before and is right now.
  - A change users cannot notice (tests, refactoring, this file) needs no entry.
- Prepare a message for the ATM plugin thread on Atlas VTT's Discord and show it in the reply, in a code block ready to paste.
  - Say what is new or fixed in plain words, name any limit a user will meet and the manual step around it, and link the change log.
  - Lead each point with its category, such as "New feature:", "Enhancement:" or "Fix:".
  - Say whether the change is released. Before a release it is "coming in the next release"; after one, name the version.
  - Use Discord's own formatting: bold for the lead of each point, and a link in angle brackets so it draws no preview.
  - The message is prepared, not sent. Nothing is posted to Discord without the user asking for it.
