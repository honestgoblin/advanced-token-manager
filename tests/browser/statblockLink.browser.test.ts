import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecordFile } from './atlasRecord';
import { loadAtm, standInObsidian, standInPlugin, Vault } from './standIn';

// The studio's statblock link, used as a user uses it: by the Finish step's buttons, on a stand-in
// for Obsidian and a vault in memory. What it wrote is read back the way Atlas reads a record file.

interface Recipe { tokenId: string; imagePath: string; source: string; name: string; statblock?: string }
interface Plugin { openStudio: (start?: object) => Promise<void>; openAtlasTokens: (only?: string) => Promise<void>; loadData: () => Promise<{ recipes: Record<string, Recipe> }> }

const GOBLIN = 'Bestiary/Goblin.md';
const ORC = 'atlas-vtt/collections/QA/statblocks/orc-raider.md';
const WOLF = 'Bestiary/Beasts/Wolf.md';

async function picture(name: string): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 200;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#b01e1e';
  c.beginPath();
  c.ellipse(100, 100, 60, 90, 0, 0, Math.PI * 2);
  c.fill();
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
  return new File([blob], name, { type: 'image/png' });
}

async function setUp(): Promise<{ plugin: Plugin; vault: Vault; notices: string[] }> {
  const { obsidian, notices } = standInObsidian();
  const vault = new Vault();
  vault.folders.add('atlas-vtt/collections/Default');
  vault.folders.add('atlas-vtt/collections/QA');
  // The three ways a note is a statblock, and two notes that are none
  vault.files.set(GOBLIN, '---\nstatblock: true\nname: Goblin Warrior\n---\n');
  vault.files.set(ORC, '---\nstatblock: true\natlas-template: dnd5e-monster\n---\n');
  vault.files.set(WOLF, '# Wolf\n\n```statblock\nmonster: Wolf\n```\n');
  vault.files.set('Notes/Session 1.md', '---\ntags: log\n---\nThe goblins fled.\n\n```js\nlet statblock;\n```\n');
  vault.files.set('Notes/Layout.md', '---\nstatblock: Basic 5e Layout\n---\n');
  const plugin = await standInPlugin(vault);
  const shapes = loadAtm('cutoutShape.js');
  const CutoutEditor = loadAtm<(o: unknown, s: unknown) => unknown>('cutoutEditor.js')(obsidian, shapes);
  await loadAtm<(p: unknown, o: unknown, c: unknown) => Promise<void>>('studioPlugin.js')(plugin, obsidian, CutoutEditor);
  return { plugin: plugin as unknown as Plugin, vault, notices };
}

const studio = (): HTMLElement => document.querySelector<HTMLElement>('.atm-studio')!;
const byText = (root: ParentNode, selector: string, text: string): HTMLElement => {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`Nothing reads "${text}"`);
  return found;
};
const goTo = (step: string): void => byText(studio(), '.atm-studio__step', step).click();
const row = (): HTMLElement => studio().querySelector<HTMLElement>('.setting-item[data-name="Statblock"]')!;
const says = (): string => row().querySelector('.setting-item-description')!.textContent!;
const buttons = (): string[] => [...row().querySelectorAll('button')].map((button) => button.textContent!);
const offered = (): string[] => [...document.querySelectorAll('.suggest-modal .suggestion-item')].map((item) => item.textContent!);

/** Opens the list of statblocks from the Finish step and waits until it shows. */
async function openList(button: string): Promise<void> {
  byText(row(), 'button', button).click();
  await vi.waitFor(() => expect(offered().length).toBeGreaterThan(0));
}

async function save(notices: string[], button: string): Promise<void> {
  const before = notices.length;
  byText(studio(), '.atm-studio__foot button', button).click();
  await vi.waitFor(() => expect(notices.length).toBeGreaterThan(before));
  await vi.waitFor(() => expect(document.querySelector('.atm-studio')).toBeNull());
}

function recordOf(vault: Vault, collection = 'QA'): { path: string; record: Record<string, unknown> } {
  const path = [...vault.files.keys()].find((file) => file.startsWith(`atlas-vtt/collections/${collection}/tokens/`) && file.endsWith('.json'))!;
  return { path, record: parseRecordFile(String(vault.files.get(path)), path)!.record };
}

/** Changes a record file as Atlas does when the user links or unlinks a statblock there. */
function inAtlas(vault: Vault, path: string, change: (record: Record<string, unknown>) => void): void {
  const file = JSON.parse(String(vault.files.get(path))) as { atlasRecord: Record<string, unknown> };
  change(file.atlasRecord);
  vault.files.set(path, JSON.stringify(file, null, 2));
}

async function makeToken(plugin: Plugin, notices: string[], link?: string): Promise<Recipe> {
  await plugin.openStudio({ file: await picture('goblin.png') });
  goTo('Finish');
  const collection = studio().querySelector<HTMLSelectElement>('.setting-item[data-name="Add to collection"] select')!;
  collection.value = 'QA';
  collection.dispatchEvent(new Event('change'));
  if (link) {
    await openList('Choose statblock');
    byText(document, '.suggest-modal .suggestion-item', link).click();
  }
  await save(notices, 'Create token');
  return Object.values((await plugin.loadData()).recipes)[0]!;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('the studio\'s statblock link', () => {
  it('offers the vault\'s statblock notes by name and writes the chosen one\'s path into the new token\'s record', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await picture('goblin.png') });
    goTo('Finish');
    expect(says()).toContain('Optional');
    expect(buttons()).toEqual(['Choose statblock']);
    expect(studio().querySelector('.atm-studio__statblock')).toBeNull();
    await openList('Choose statblock');
    expect(offered()).toEqual(['Goblin Warrior (Bestiary)', 'orc-raider (atlas-vtt/collections/QA/statblocks)', 'Wolf (Bestiary/Beasts)']);
    byText(document, '.suggest-modal .suggestion-item', 'Goblin Warrior').click();
    expect(says()).toBe(`Linked to "Goblin Warrior" (${GOBLIN}).`);
    expect(buttons()).toEqual(['Change', 'Remove link']);
    // A new token has none on a map yet: nothing to say about those
    expect(studio().querySelector('.atm-studio__statblock')).toBeNull();
    await save(notices, 'Create token');

    expect(recordOf(vault, 'Default').record).toMatchObject({ type: 'token', name: 'goblin', statblockPath: GOBLIN });
    expect(Object.values((await plugin.loadData()).recipes)[0]!.statblock).toBe(GOBLIN);
    // The statblock's own note is left as it is
    expect(vault.files.get(GOBLIN)).toBe('---\nstatblock: true\nname: Goblin Warrior\n---\n');
  });

  it('writes no link for a token that is given none, and one chosen and removed again', async () => {
    const { plugin, vault, notices } = await setUp();
    await plugin.openStudio({ file: await picture('goblin.png') });
    goTo('Finish');
    await openList('Choose statblock');
    byText(document, '.suggest-modal .suggestion-item', 'Wolf').click();
    byText(row(), 'button', 'Remove link').click();
    expect(buttons()).toEqual(['Choose statblock']);
    await save(notices, 'Create token');
    expect(recordOf(vault, 'Default').record).not.toHaveProperty('statblockPath');
    expect(Object.values((await plugin.loadData()).recipes)[0]!).not.toHaveProperty('statblock');
  });

  it('shows the link when the token is edited, changes it, and removes it', async () => {
    const { plugin, vault, notices } = await setUp();
    const made = await makeToken(plugin, notices, 'Goblin Warrior');
    const { path } = recordOf(vault);

    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    expect(says()).toBe(`Linked to "Goblin Warrior" (${GOBLIN}).`);
    expect(studio().querySelector('.atm-studio__statblock')).toBeNull();
    await openList('Change');
    byText(document, '.suggest-modal .suggestion-item', 'orc-raider').click();
    expect(says()).toBe(`Linked to "orc-raider" (${ORC}).`);
    // A changed link says what it does not reach, and the way round it in Atlas
    expect(studio().querySelector('.atm-studio__statblock')!.textContent).toContain('Link statblock…');
    await save(notices, 'Save token');
    expect(recordOf(vault).record.statblockPath).toBe(ORC);
    expect(recordOf(vault).path).toBe(path);

    await plugin.openStudio({ recipe: (await plugin.loadData()).recipes[made.tokenId] });
    goTo('Finish');
    byText(row(), 'button', 'Remove link').click();
    expect(says()).toContain('Optional');
    expect(studio().querySelector('.atm-studio__statblock')!.textContent).toContain('Unlink statblock');
    await save(notices, 'Save token');
    expect(recordOf(vault).record).not.toHaveProperty('statblockPath');
    expect((await plugin.loadData()).recipes[made.tokenId]).not.toHaveProperty('statblock');
  });

  it('shows and keeps a link made in Atlas since, and does not bring back one unlinked there', async () => {
    const { plugin, vault, notices } = await setUp();
    const made = await makeToken(plugin, notices);
    const { path } = recordOf(vault);
    expect(recordOf(vault).record).not.toHaveProperty('statblockPath');

    // Linked in Atlas after ATM made the token: ATM's recipe knows of no link
    inAtlas(vault, path, (record) => { record.statblockPath = WOLF; });
    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    expect(says()).toBe(`Linked to "Wolf" (${WOLF}).`);
    const name = studio().querySelector<HTMLInputElement>('.setting-item[data-name="Name"] input')!;
    name.value = 'Goblin Rider';
    name.dispatchEvent(new Event('input'));
    await save(notices, 'Save token');
    expect(recordOf(vault).record).toMatchObject({ name: 'Goblin Rider', statblockPath: WOLF });
    const kept = (await plugin.loadData()).recipes[made.tokenId]!;
    expect(kept.statblock).toBe(WOLF);

    // Unlinked in Atlas: the recipe's older link does not come back
    inAtlas(vault, path, (record) => { delete record.statblockPath; });
    await plugin.openStudio({ recipe: kept });
    goTo('Finish');
    expect(says()).toContain('Optional');
    await save(notices, 'Save token');
    expect(recordOf(vault).record).not.toHaveProperty('statblockPath');
  });

  it('leaves a link alone that Atlas makes while the studio is open, unless the user changed the link here', async () => {
    const { plugin, vault, notices } = await setUp();
    const made = await makeToken(plugin, notices);
    const { path } = recordOf(vault);

    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    inAtlas(vault, path, (record) => { record.statblockPath = WOLF; });
    await save(notices, 'Save token');
    expect(recordOf(vault).record.statblockPath).toBe(WOLF);

    await plugin.openStudio({ recipe: (await plugin.loadData()).recipes[made.tokenId] });
    goTo('Finish');
    inAtlas(vault, path, (record) => { record.statblockPath = ORC; });
    await openList('Change');
    byText(document, '.suggest-modal .suggestion-item', 'Goblin Warrior').click();
    await save(notices, 'Save token');
    expect(recordOf(vault).record.statblockPath).toBe(GOBLIN);
  });

  it('says when the linked note has left the vault, and keeps the link until the user changes it', async () => {
    const { plugin, vault, notices } = await setUp();
    const made = await makeToken(plugin, notices, 'Goblin Warrior');
    vault.files.delete(GOBLIN);
    await plugin.openStudio({ recipe: made });
    goTo('Finish');
    expect(says()).toBe(`Linked to "${GOBLIN}", which is not in the vault. Choose another statblock, or remove the link.`);
    expect(buttons()).toEqual(['Change', 'Remove link']);
    await save(notices, 'Save token');
    expect(recordOf(vault).record.statblockPath).toBe(GOBLIN);
  });

  it('says so where the vault has no statblock to choose', async () => {
    const { plugin, vault, notices } = await setUp();
    for (const note of [GOBLIN, ORC, WOLF]) vault.files.delete(note);
    await plugin.openStudio({ file: await picture('goblin.png') });
    goTo('Finish');
    byText(row(), 'button', 'Choose statblock').click();
    await vi.waitFor(() => expect(notices.some((notice) => notice.includes('no statblock notes yet'))).toBe(true));
    expect(document.querySelector('.suggest-modal')).toBeNull();
  });

  it('carries over the link of a token Atlas holds when ATM gives it a ring', async () => {
    const { plugin, vault, notices } = await setUp();
    const made = await makeToken(plugin, notices);
    const { path, record } = recordOf(vault);
    // The same token as one ATM never made: a record with Atlas' link, and no recipe behind it
    inAtlas(vault, path, (stored) => { stored.statblockPath = ORC; });
    const store = (plugin as unknown as { store: { recipes: Record<string, unknown>; atlasTokens: () => Promise<Array<{ id: string }>> } }).store;
    store.recipes = {};
    const [token] = await store.atlasTokens();
    expect(token!.id).toBe(made.tokenId);
    await plugin.openStudio({ token, art: 'keep' });
    await vi.waitFor(() => expect(studio().querySelector('.atm-studio__shown canvas')).not.toBeNull());
    goTo('Frame');
    studio().querySelector<HTMLElement>('button[aria-label="Band"]')!.click();
    goTo('Finish');
    expect(says()).toBe(`Linked to "orc-raider" (${ORC}).`);
    await save(notices, 'Save token');
    expect(recordOf(vault).record).toMatchObject({ id: record.id, statblockPath: ORC });
  });
});
