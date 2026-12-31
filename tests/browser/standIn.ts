// What Advanced Token Manager's browser tests share: its files as they ship, and a
// stand-in for the parts of Obsidian they are handed. Its source is plain CommonJS that a build bundles; here each file is read as text and run with a `require`
// of its own. The stand-in is real DOM: a test clicks and types as a user would.

import * as fflate from 'fflate';

const SOURCES = import.meta.glob<string>('../../src/*.js', { query: '?raw', import: 'default', eager: true });
const RINGS = import.meta.glob<string>('../../src/rings/*.webp', { query: '?url', import: 'default', eager: true });
const loaded = new Map<string, unknown>();
/** What the plugin requires from outside its own files, which its build bundles in. */
const BUNDLED: Record<string, unknown> = { fflate };

export function loadAtm<T>(name: string): T {
  if (name in BUNDLED) return BUNDLED[name] as T;
  const file = name.replace('./', '');
  if (loaded.has(file)) return loaded.get(file) as T;
  const source = SOURCES[`../../src/${file}`];
  if (source === undefined) throw new Error(`No such file: ${file}`);
  const module = { exports: {} as unknown };
  loaded.set(file, module.exports);
  new Function('module', 'exports', 'require', source)(module, module.exports, loadAtm);
  loaded.set(file, module.exports);
  return module.exports as T;
}

type Maker = Record<string, unknown> & { cls?: string; text?: string; attr?: Record<string, string> };

function make(parent: HTMLElement, tag: string, options?: Maker): HTMLElement {
  const element = document.createElement(tag);
  if (options?.cls) element.className = options.cls;
  if (options?.text !== undefined) element.textContent = options.text;
  for (const [name, value] of Object.entries(options?.attr ?? {})) element.setAttribute(name, value);
  parent.appendChild(element);
  return element;
}

/** The helpers Obsidian adds to every element, as far as the plugin uses them. */
export function installElementHelpers(): void {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  if (proto.createEl) return;
  Object.assign(proto, {
    createEl(this: HTMLElement, tag: string, options?: Maker) { return make(this, tag, options); },
    createDiv(this: HTMLElement, options?: Maker) { return make(this, 'div', options); },
    createSpan(this: HTMLElement, options?: Maker) { return make(this, 'span', options); },
    empty(this: HTMLElement) { this.replaceChildren(); },
    addClass(this: HTMLElement, name: string) { this.classList.add(name); },
    removeClass(this: HTMLElement, name: string) { this.classList.remove(name); },
    toggleClass(this: HTMLElement, name: string, on: boolean) { this.classList.toggle(name, on); },
    setText(this: HTMLElement, text: string) { this.textContent = text; },
  });
  Object.defineProperty(proto, 'win', { get: () => window });
  // Obsidian's name for the document of the window in use
  Object.assign(window, { activeDocument: document });
}

export class TFile {
  constructor(public path: string, public stat: { mtime: number; size?: number } = { mtime: 0 }) {}
}

/** A vault in memory, with the calls of Obsidian's vault and adapter the plugin makes. */
export class Vault {
  files = new Map<string, ArrayBuffer | string>();
  folders = new Set<string>();
  writes: string[] = [];
  renames: Array<[string, string]> = [];

  private put(path: string, data: ArrayBuffer | string): void {
    this.files.set(path, data);
    this.writes.push(path);
  }

  getAbstractFileByPath(path: string): TFile | { path: string } | null {
    const data = this.files.get(path);
    return data !== undefined ? new TFile(path, { mtime: 0, size: data instanceof ArrayBuffer ? data.byteLength : data.length }) : this.folders.has(path) ? { path } : null;
  }

  on(): object { return {}; }
  getFiles(): TFile[] { return [...this.files.keys()].map((path) => new TFile(path)); }
  getMarkdownFiles(): TFile[] { return this.getFiles().filter((file) => file.path.endsWith('.md')); }
  async cachedRead(file: TFile): Promise<string> { return String(this.files.get(file.path)); }
  /**
   * What Obsidian's metadata cache holds of a note, as far as the plugin reads it: the properties
   * between the note's first `---` lines, one `key: value` a line, and whether it has a code block.
   */
  cacheOf(file: TFile): { frontmatter?: Record<string, unknown>; sections: Array<{ type: string }> } | null {
    const text = this.files.get(file.path);
    if (typeof text !== 'string') return null;
    const sections = /^(```|~~~)/m.test(text) ? [{ type: 'code' }] : [];
    const head = /^---\n([\s\S]*?)\n---(\n|$)/.exec(text);
    if (!head) return { sections };
    const frontmatter: Record<string, unknown> = {};
    for (const line of head[1]!.split('\n')) {
      const at = line.indexOf(':');
      if (at < 1) continue;
      const value = line.slice(at + 1).trim();
      frontmatter[line.slice(0, at).trim()] = value === 'true' ? true : value === 'false' ? false : value.replace(/^"(.*)"$/, '$1');
    }
    return { frontmatter, sections };
  }
  async createFolder(path: string): Promise<void> { this.folders.add(path); }
  async create(path: string, data: string): Promise<void> { if (this.files.has(path)) throw new Error(`Exists: ${path}`); this.put(path, data); }
  async createBinary(path: string, data: ArrayBuffer): Promise<void> { if (this.files.has(path)) throw new Error(`Exists: ${path}`); this.put(path, data); }
  async modify(file: TFile, data: string): Promise<void> { this.put(file.path, data); }
  async modifyBinary(file: TFile, data: ArrayBuffer): Promise<void> { this.put(file.path, data); }
  /** Changes a text file's content from what it holds at that moment, as Obsidian's `process` does. */
  async process(file: TFile, change: (text: string) => string): Promise<string> {
    const next = change(String(this.files.get(file.path)));
    this.put(file.path, next);
    return next;
  }
  async rename(file: TFile, path: string): Promise<void> {
    const data = this.files.get(file.path);
    if (data === undefined || this.files.has(path)) throw new Error(`Cannot move ${file.path} to ${path}`);
    this.files.delete(file.path);
    this.files.set(path, data);
    this.renames.push([file.path, path]);
  }

  adapter = {
    exists: async (path: string): Promise<boolean> => this.files.has(path) || this.folders.has(path) || [...this.files.keys(), ...this.folders].some((other) => other.startsWith(`${path}/`)),
    read: async (path: string): Promise<string> => String(this.files.get(path)),
    readBinary: async (path: string): Promise<ArrayBuffer> => {
      const data = this.files.get(path);
      if (!(data instanceof ArrayBuffer)) throw new Error(`No such picture: ${path}`);
      return data;
    },
    list: async (path: string): Promise<{ files: string[]; folders: string[] }> => {
      const folders = new Set<string>();
      for (const other of [...this.files.keys(), ...this.folders]) {
        if (other.startsWith(`${path}/`)) folders.add(`${path}/${other.slice(path.length + 1).split('/')[0]}`);
      }
      const files = [...this.files.keys()].filter((other) => other.startsWith(`${path}/`) && !other.slice(path.length + 1).includes('/'));
      return { files, folders: [...folders].filter((folder) => !this.files.has(folder)) };
    },
    getResourcePath: (path: string): string => {
      const data = this.files.get(path);
      return data instanceof ArrayBuffer ? URL.createObjectURL(new Blob([data])) : `missing:${path}`;
    },
    getBasePath: (): string => '/vault',
  };
}

type Change<T> = (value: T) => void;

/** One row of settings: every control is a real input a test can find and use. */
class Setting {
  private row: HTMLElement;
  private controls: HTMLElement;
  /** Obsidian's own names for a row's description and its controls. */
  descEl: HTMLElement;
  controlEl: HTMLElement;

  constructor(host: HTMLElement) {
    this.row = make(host, 'div', { cls: 'setting-item' });
    make(this.row, 'div', { cls: 'setting-item-name' });
    make(this.row, 'div', { cls: 'setting-item-description' });
    this.controls = make(this.row, 'div', { cls: 'setting-item-control' });
    this.descEl = this.row.querySelector('.setting-item-description')!;
    this.controlEl = this.controls;
  }

  setName(name: string): this { this.row.dataset.name = name; this.row.querySelector('.setting-item-name')!.textContent = name; return this; }
  setDesc(text: string): this { this.row.querySelector('.setting-item-description')!.textContent = text; return this; }

  private input<T>(element: HTMLInputElement | HTMLSelectElement, read: () => T, write: (value: T) => void, build: (component: Record<string, unknown>) => void, event = 'input'): this {
    const component: Record<string, unknown> = {
      inputEl: element,
      setValue: (value: T) => { write(value); return component; },
      setDisabled: (off: boolean) => { element.disabled = off; return component; },
      setLimits: (min: number, max: number, step: number) => { Object.assign(element, { min: String(min), max: String(max), step: String(step) }); return component; },
      setDynamicTooltip: () => component,
      addOption: (value: string, label: string) => { make(element, 'option', { text: label, attr: { value } }); return component; },
      onChange: (change: Change<T>) => { element.addEventListener(event, () => change(read())); return component; },
    };
    build(component);
    return this;
  }

  addText(build: (c: Record<string, unknown>) => void): this {
    const input = make(this.controls, 'input', { attr: { type: 'text' } }) as HTMLInputElement;
    return this.input(input, () => input.value, (value: string) => { input.value = value; }, build);
  }

  addSlider(build: (c: Record<string, unknown>) => void): this {
    const input = make(this.controls, 'input', { attr: { type: 'range' } }) as HTMLInputElement;
    return this.input(input, () => Number(input.value), (value: number) => { input.value = String(value); }, build);
  }

  addColorPicker(build: (c: Record<string, unknown>) => void): this {
    const input = make(this.controls, 'input', { attr: { type: 'color' } }) as HTMLInputElement;
    return this.input(input, () => input.value, (value: string) => { input.value = value; }, build);
  }

  addToggle(build: (c: Record<string, unknown>) => void): this {
    const input = make(this.controls, 'input', { attr: { type: 'checkbox' } }) as HTMLInputElement;
    return this.input(input, () => input.checked, (value: boolean) => { input.checked = value; }, build, 'change');
  }

  addDropdown(build: (c: Record<string, unknown>) => void): this {
    const select = make(this.controls, 'select') as HTMLSelectElement;
    return this.input(select, () => select.value, (value: string) => { select.value = value; }, build, 'change');
  }

  addButton(build: (c: Record<string, unknown>) => void): this {
    const button = make(this.controls, 'button', { attr: { type: 'button' } }) as HTMLButtonElement;
    const component: Record<string, unknown> = {
      setButtonText: (text: string) => { button.textContent = text; return component; },
      setCta: () => component,
      setDisabled: (off: boolean) => { button.disabled = off; return component; },
      setIcon: () => component,
      setTooltip: (text: string) => { button.title = text; return component; },
      onClick: (click: () => void) => { button.addEventListener('click', click); return component; },
    };
    build(component);
    return this;
  }

  addExtraButton(build: (c: Record<string, unknown>) => void): this { return this.addButton(build); }
}

/** The stand-in the plugin's files are handed as `obsidian`, with what it showed kept for the test to read. */
export function standInObsidian(): { obsidian: Record<string, unknown>; notices: string[]; open: () => Array<{ contentEl: HTMLElement; titleEl: HTMLElement }> } {
  installElementHelpers();
  const notices: string[] = [];
  const opened: Array<{ contentEl: HTMLElement; titleEl: HTMLElement; modalEl: HTMLElement }> = [];

  class Modal {
    modalEl = document.createElement('div');
    titleEl = make(this.modalEl, 'div', { cls: 'modal-title' });
    contentEl = make(this.modalEl, 'div', { cls: 'modal-content' });
    constructor(public app: unknown) { this.modalEl.className = 'modal'; }
    onOpen(): void | Promise<void> {}
    onClose(): void {}
    setTitle(title: string): this { this.titleEl.textContent = title; return this; }
    /** Answers when `onOpen` has run, so that a test can wait for a window that reads files as it opens. */
    open(): Promise<void> {
      document.body.appendChild(this.modalEl);
      opened.push(this);
      return Promise.resolve(this.onOpen());
    }
    close(): void {
      this.onClose();
      this.modalEl.remove();
      opened.splice(opened.indexOf(this), 1);
    }
  }

  /** Obsidian's list to choose from, with every item a button a test can click. */
  class FuzzySuggestModal extends Modal {
    placeholder = '';
    getItems(): unknown[] { return []; }
    getItemText(_item: unknown): string { return ''; }
    onChooseItem(_item: unknown): void {}
    setPlaceholder(text: string): void { this.placeholder = text; }
    onOpen(): void {
      this.modalEl.classList.add('suggest-modal');
      for (const item of this.getItems()) {
        make(this.contentEl, 'button', { cls: 'suggestion-item', text: this.getItemText(item), attr: { type: 'button' } })
          .addEventListener('click', () => { this.close(); this.onChooseItem(item); });
      }
    }
  }
  class ItemView { contentEl = document.createElement('div'); constructor(public leaf: unknown) {} }
  class Notice { constructor(text: string) { notices.push(text); } }
  class Menu { addItem(): this { return this; } showAtMouseEvent(): void {} }
  class PluginSettingTab { containerEl = document.createElement('div'); constructor(public app: unknown, public plugin: unknown) {} }

  return { obsidian: { Modal, FuzzySuggestModal, ItemView, Notice, Menu, PluginSettingTab, Setting, TFile }, notices, open: () => opened };
}

/** A plugin as Obsidian hands one to its code, on a vault in memory. The frames ATM brings lie in the plugin's folder, or with `carried` inside the plugin as in a release. */
export async function standInPlugin(vault: Vault, carried = false): Promise<Record<string, unknown>> {
  const dir = '.obsidian/plugins/advanced-token-manager';
  const builtInPictures: Record<string, Uint8Array> = {};
  for (const [path, url] of Object.entries(RINGS)) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const data = await (await fetch(url)).arrayBuffer();
    if (carried) builtInPictures[name] = new Uint8Array(data);
    else vault.files.set(`${dir}/rings/${name}`, data);
  }
  vault.writes.length = 0;
  let data: unknown = null;
  /** The views opened in the sidebar, by type. */
  const panels: string[] = [];
  /** The files a test has open in a tab, as the views of Obsidian that show a file name them. */
  const openFiles: string[] = [];
  return {
    app: { vault, metadataCache: { getFileCache: (file: TFile) => vault.cacheOf(file) }, fileManager: { trashFile: async (file: TFile) => { vault.files.delete(file.path); } }, workspace: {
      on: () => ({}),
      getLeavesOfType: () => [],
      iterateAllLeaves: (each: (leaf: { view: { file: { path: string } } }) => void) => { for (const path of openFiles) each({ view: { file: { path } } }); },
      onLayoutReady: (run: () => void) => { run(); },
      getRightLeaf: () => ({ setViewState: async (state: { type: string }) => { panels.push(state.type); } }),
      revealLeaf: () => {},
    } },
    panels,
    openFiles,
    manifest: { dir },
    ...(carried ? { builtInPictures } : {}),
    loadData: async () => (data === null ? null : JSON.parse(JSON.stringify(data))),
    saveData: async (value: unknown) => { data = JSON.parse(JSON.stringify(value)); },
    registerView: () => {},
    registerEvent: () => {},
    register: () => {},
    addSettingTab: () => {},
    addRibbonIcon: () => {},
    addCommand: () => {},
  };
}
