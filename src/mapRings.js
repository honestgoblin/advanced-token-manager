/*
 * Atlas' ring on tokens that are already on maps. Atlas copies a library token's `showRing` onto
 * each token it places, so a token that had Atlas' ring keeps it on the maps after ATM gave it a
 * picture that holds its own frame. A map's file (`.atlasmap`) is Atlas' file format: its tokens lie
 * in `state.objects.tokens`, each with the `imagePath` of its art, and have Atlas' ring unless
 * `showRing` is false. Nothing but that one field is touched here, and a file that does not look
 * like that is left alone. No Obsidian and no DOM here.
 */

/** The tokens of a map file's content, by their id; null when the content is no map this knows. */
function tokensOf(data) {
  const state = data && typeof data === 'object' && !Array.isArray(data) ? data.state : null;
  const objects = state && typeof state === 'object' ? state.objects : null;
  const tokens = objects && typeof objects === 'object' ? objects.tokens : null;
  return tokens && typeof tokens === 'object' && !Array.isArray(tokens) ? tokens : null;
}

function parse(content) {
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

const ringed = (token, paths) => Boolean(token) && typeof token === 'object' && paths.includes(token.imagePath) && token.showRing !== false;

/** How many tokens drawn with one of `paths` a map file's content holds that still have Atlas' ring. */
function ringedIn(content, paths) {
  const tokens = tokensOf(parse(content));
  return tokens ? Object.values(tokens).filter((token) => ringed(token, paths)).length : 0;
}

/** The map file's content with Atlas' ring off every token drawn with one of `paths`; null when none changes. */
function withoutRing(content, paths) {
  const data = parse(content);
  const tokens = tokensOf(data);
  if (!tokens) return null;
  let changed = false;
  for (const token of Object.values(tokens)) {
    if (!ringed(token, paths)) continue;
    token.showRing = false;
    changed = true;
  }
  return changed ? JSON.stringify(data, null, 2) : null;
}

module.exports = { ringedIn, withoutRing };
