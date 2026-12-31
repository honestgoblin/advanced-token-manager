/*
 * XTM, the experimental token manager features: every feature of ATM that works only because of
 * functions in Atlas' plugin API that released Atlas does not have (`docs/xtm.md` is the register).
 *
 * An XTM feature is offered behind two gates. The setting "Experimental: XTM features", off by
 * default, is kept here: with it off, ATM adds nothing to Atlas and calls none of those functions,
 * whatever Atlas offers. With it on, each feature still asks Atlas for its own functions by name
 * (`statusRings.js` `canMark`) and stays out of sight where one is missing.
 */

/** The key of the setting in the plugin's data. */
const KEY = 'xtm';

/** Atlas' plugin API, where Atlas is running. */
function atlasApi(app) {
  const atlas = app.plugins && app.plugins.plugins ? app.plugins.plugins['atlas-vtt'] : null;
  return atlas && atlas.api ? atlas.api : null;
}

/** The functions of `needs` (such as `tokens.addLook`) that the API given does not have. */
function missing(api, needs) {
  return needs.filter((path) => {
    let at = api;
    for (const part of path.split('.')) at = at === null || at === undefined ? undefined : at[part];
    return typeof at !== 'function';
  });
}

/**
 * Reads the setting and keeps it. `features` are the XTM features of this build, each `{ name, about,
 * needs }` with the API functions it asks for; a listener is told when the setting changes, so that a
 * feature can come and go without a restart.
 */
async function start(plugin, features) {
  let on = ((await plugin.loadData()) || {})[KEY] === true;
  const listeners = new Set();
  return {
    features,
    on: () => on,
    /** Other keys in the plugin's data stay as they are. */
    set: async (value) => {
      on = value === true;
      const data = (await plugin.loadData()) || {};
      await plugin.saveData({ ...data, [KEY]: on });
      for (const listener of listeners) listener();
    },
    onChange: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    /** Each feature with the functions this Atlas lacks for it: none means it is offered while the setting is on. */
    state: () => {
      const api = atlasApi(plugin.app);
      return features.map((feature) => ({ ...feature, missing: missing(api, feature.needs) }));
    },
  };
}

module.exports = (obsidian) => {
  const { PluginSettingTab, Setting } = obsidian;

  /** ATM's settings: the switch for XTM features, and which of them this Atlas can run. */
  class Settings extends PluginSettingTab {
    constructor(app, plugin, xtm) {
      super(app, plugin);
      this.xtm = xtm;
    }

    display() {
      const host = this.containerEl;
      host.empty();
      const { store } = this.plugin;
      if (store) {
        const can = store.ringsApi() !== null;
        new Setting(host)
          .setName('Experimental: tokens saved as Atlas looks')
          .setDesc(`With this on, a still token with a frame or a backdrop, made in the studio or in bulk with a template, is saved as an Atlas look: its frame becomes one of Atlas' rings, and ring, color, backdrop and art are parts Atlas draws and can change, also in Atlas Online. A cutout reaches past the token's square while the frame keeps its full size. Off, the token is one picture with everything inside it, as before. Tokens change when you save them again in the studio. Moving tokens and tokens that come from a pack stay pictures. Needs Atlas VTT 0.25 or later. ${can ? 'This Atlas can draw them.' : 'This Atlas cannot: nothing changes with it on.'}`)
          .addToggle((toggle) => toggle.setValue(store.nativeCutouts).onChange((value) => store.setNativeCutouts(value)));
      }
      new Setting(host)
        .setName('Experimental: XTM features')
        .setDesc('XTM features are experiments that need functions Atlas VTT\'s plugin API does not have in any release yet. Leave this off with Atlas as the community plugins install it: nothing would change. With an Atlas that has the functions, switching it on offers the features listed below. They may change or go away.')
        .addToggle((toggle) => toggle.setValue(this.xtm.on()).onChange(async (value) => { await this.xtm.set(value); this.display(); }));
      for (const feature of this.xtm.state()) {
        const ready = feature.missing.length === 0;
        const state = ready ? (this.xtm.on() ? 'Offered now.' : 'This Atlas can run it. Switch XTM features on to use it.') : `Not offered: this Atlas lacks ${feature.missing.join(', ')}.`;
        new Setting(host).setName(`${feature.name} (experimental)`).setDesc(`${feature.about} ${state}`);
      }
    }
  }

  return { Settings };
};

Object.assign(module.exports, { KEY, atlasApi, missing, start });
