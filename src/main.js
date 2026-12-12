/*
 * Advanced Token Manager, a companion plugin for Atlas VTT. `build.mjs` bundles this file and all it
 * requires into the one `main.js` Obsidian installs, the frames ATM brings included.
 */
const obsidian = require('obsidian');
const shapes = require('./cutoutShape.js');
const makeEditor = require('./cutoutEditor.js');
const install = require('./studioPlugin.js');

const PICTURES = {
  'band.webp': require('./rings/band.webp'),
  'metallic.webp': require('./rings/metallic.webp'),
  'wispy.webp': require('./rings/wispy.webp'),
  'smokey.webp': require('./rings/smokey.webp'),
  'eclipse.webp': require('./rings/eclipse.webp'),
  'sunburst.webp': require('./rings/sunburst.webp'),
  'stone.webp': require('./rings/stone.webp'),
};

module.exports = class AdvancedTokenManager extends obsidian.Plugin {
  async onload() {
    this.builtInPictures = PICTURES;
    try {
      await install(this, obsidian, makeEditor(obsidian, shapes));
    } catch (error) {
      console.error('[ATM] Could not start', error);
      new obsidian.Notice('Advanced Token Manager could not start, see the console.');
    }
  }
};
