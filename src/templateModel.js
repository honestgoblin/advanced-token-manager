/*
 * Token templates: a look that many tokens share, kept under a name ("Standard Monster",
 * "Moon Tribe"). A template is `{ id, name, frame, backdrop }`: the frame with its colour and the
 * backdrop, as a recipe holds them. It holds nothing of one picture: not the art's place, not its
 * background's removal, not its cutout. No Obsidian and no DOM here.
 */
const { frameOf, backdropOf } = require('./recipe.js');

const MAX_NAME = 60;

/** A template's name as it is kept. */
function nameOf(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
}

/** The look of a recipe or a template: what a template keeps of it. */
function lookOf(from) {
  return { frame: frameOf(from && from.frame), backdrop: backdropOf(from && from.backdrop) };
}

function sameLook(a, b) {
  return JSON.stringify(lookOf(a)) === JSON.stringify(lookOf(b));
}

/** Whether a look is none at all: no frame and no backdrop. */
function isBare(look) {
  return !look || (!look.frame && !look.backdrop);
}

/** The templates of a stored value; what has no id or no name, or an id that came before, is left out. */
function readTemplates(value) {
  const templates = [];
  for (const entry of Array.isArray(value) ? value : []) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || entry.id === '') continue;
    const name = nameOf(entry.name);
    if (name === '' || templates.some((other) => other.id === entry.id)) continue;
    templates.push({ id: entry.id, name, ...lookOf(entry) });
  }
  return templates;
}

/** Whether a template other than `exceptId` bears the name, capitals aside. */
function nameTaken(templates, name, exceptId) {
  const wanted = nameOf(name).toLowerCase();
  return templates.some((template) => template.id !== exceptId && template.name.toLowerCase() === wanted);
}

function byName(templates) {
  return [...templates].sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { MAX_NAME, nameOf, lookOf, sameLook, isBare, readTemplates, nameTaken, byName };
