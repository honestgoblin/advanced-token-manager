# Advanced Token Manager: rules for work in this repository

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
