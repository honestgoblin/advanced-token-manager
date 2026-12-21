# Advanced Token Manager: rules for work in this repository

## Branches: `develop` collects work, `main` holds releases

- `main` is what users have installed. It moves only when a version is released, and every release tag sits on it. It stays the GitHub default branch.
- `develop` collects finished features and fixes between releases. Start feature and fix branches from `develop`, and open their pull requests against `develop` (`gh pr create --base develop`). Squashing them is fine.
- A release is one pull request from `develop` into `main`, holding the version bump and the change log heading, merged with a merge commit and never squashed. Tag the merge commit on `main`.
- An urgent fix to a released version branches from `main` and merges into `main`. Then merge `main` back into `develop`, as after every release, so nothing lands on one and not the other.
- Merge into `develop` only work whose tests pass, so a release can be cut from it on any day.
- Committing, pushing and opening pull requests still wait for the user to ask.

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
  - Put it under "Unreleased", below "Added", "Changed", "Fixed" or "Known limits". When a version is released, "Unreleased" becomes that version's heading with its date, and a new empty "Unreleased" goes above it.
  - Write for someone who uses ATM, not for someone who reads its code: what they can do now, or what went wrong before and is right now.
  - A change users cannot notice (tests, refactoring, this file) needs no entry.
- Prepare a message for the ATM plugin thread on Atlas VTT's Discord and show it in the reply, in a code block ready to paste.
  - Say what is new or fixed in plain words, name any limit a user will meet and the manual step around it, and link the change log.
  - Say whether the change is released. Before a release it is "coming in the next release"; after one, name the version.
  - Use Discord's own formatting: bold for the lead of each point, and a link in angle brackets so it draws no preview.
  - The message is prepared, not sent. Nothing is posted to Discord without the user asking for it.
