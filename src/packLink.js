/*
 * A pack from a link: what a pasted share link becomes before it can be downloaded, and the download
 * itself. A share link of Dropbox or Google Drive opens a page, not the file; each is turned into
 * the address that answers the file's bytes. Any other https address is asked as it is.
 *
 * No Obsidian and no DOM here: `fetchPack` is handed the function that asks the network, which in
 * the plugin is Obsidian's `requestUrl` (it is not held to a web page's cross-origin rules).
 *
 * What comes back is a stranger's file. Nothing of it runs: a page is read as text, only to find
 * Google Drive's "download anyway" form, and everything else goes to the pack reader as bytes.
 * `requestUrl` cannot stop a download halfway, so the size is asked for first, with a request for
 * the first four bytes; a host that does not answer that is only measured once it has arrived.
 */
const { sizeText } = require('./packModel.js');

/** The most a pack from a link may weigh: it is held in memory whole while it is read. */
const MOST_BYTES = 250 * 1024 * 1024;
/** As much of a page as is read to find out what it is. */
const MOST_PAGE = 512 * 1024;
const MANUAL = 'Download the file in your browser instead, then use "Import a pack…".';
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const DRIVE_DOWNLOAD = 'https://drive.usercontent.google.com/download';

const isHost = (host, name) => host === name || host.endsWith(`.${name}`);

/**
 * What a pasted link is downloaded from. Answers `{ url, host }`, the host one of `dropbox`,
 * `drive` and `direct`, or `{ error }` in words for the user.
 */
function directUrl(text) {
  const pasted = String(text || '').trim();
  if (pasted === '') return { error: 'Paste a link to a pack first.' };
  let url;
  try {
    url = new URL(pasted);
  } catch {
    return { error: 'That is not a link. Paste the whole address, starting with https://.' };
  }
  if (url.protocol !== 'https:') return { error: 'ATM only downloads from addresses that start with https://.' };
  const host = url.hostname.toLowerCase();

  if (isHost(host, 'dropbox.com')) {
    if (/^\/(scl\/fo|sh)\//.test(url.pathname)) return { error: `That is a link to a Dropbox folder. Share the pack file itself and paste its link. ${MANUAL}` };
    // "dl=0" opens Dropbox's page; "dl=1" answers the file
    url.searchParams.delete('raw');
    url.searchParams.set('dl', '1');
    return { url: url.toString(), host: 'dropbox' };
  }
  if (isHost(host, 'dropboxusercontent.com')) return { url: url.toString(), host: 'dropbox' };

  if (host === 'drive.google.com' || host === 'drive.usercontent.google.com' || host === 'docs.google.com') {
    if (/\/folders\//.test(url.pathname)) return { error: `That is a link to a Google Drive folder. Share the pack file itself and paste its link. ${MANUAL}` };
    const inPath = /\/file\/d\/([^/]+)/.exec(url.pathname);
    const id = inPath ? inPath[1] : url.searchParams.get('id');
    if (!id || !DRIVE_ID.test(id) || (host === 'docs.google.com' && !inPath)) return { error: `ATM could not find the file in that Google link. In Google Drive, use "Share" then "Copy link" on the pack file. ${MANUAL}` };
    // "confirm=t" is the answer to Drive's "this file is too large to scan for viruses" page
    return { url: `${DRIVE_DOWNLOAD}?id=${id}&export=download&confirm=t`, host: 'drive' };
  }

  return { url: url.toString(), host: 'direct' };
}

const attribute = (tag, name) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return found ? (found[2] ?? found[3] ?? found[4]).replace(/&amp;/g, '&') : null;
};

/**
 * Where Google Drive's "download anyway" page sends its form, or null where the page is no such
 * page. Only an address of Drive's own is answered, whatever the page says.
 */
function confirmUrl(html) {
  const form = /<form\b[^>]*\bid\s*=\s*["']?download-form["']?[^>]*>([\s\S]*?)<\/form>/i.exec(html);
  if (!form) return null;
  let url;
  try {
    url = new URL(attribute(form[0], 'action') || '');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !['drive.google.com', 'drive.usercontent.google.com'].includes(url.hostname)) return null;
  for (const input of form[1].match(/<input\b[^>]*>/gi) || []) {
    const name = attribute(input, 'name');
    const value = attribute(input, 'value');
    if (name && value !== null && /^[a-z_]{1,20}$/i.test(name) && value.length <= 200) url.searchParams.set(name, value);
  }
  const id = url.searchParams.get('id');
  return id && DRIVE_ID.test(id) ? url.toString() : null;
}

function header(headers, name) {
  for (const [key, value] of Object.entries(headers || {})) if (key.toLowerCase() === name) return String(value);
  return '';
}

/** The size a host says the whole file has, or null where it does not say. */
function sizeOf(headers, partial) {
  const range = /\/(\d+)\s*$/.exec(header(headers, 'content-range'));
  if (range) return Number(range[1]);
  if (partial) return null;
  const length = header(headers, 'content-length');
  return /^\d+$/.test(length) ? Number(length) : null;
}

const NAMES = { dropbox: 'Dropbox', drive: 'Google Drive', direct: 'That address' };
const tooLarge = (size, most) => `This pack is ${sizeText(size)}, and ATM takes at most ${sizeText(most)} from a link. ${MANUAL}`;

/** Whether what a host answered is a web page: by what it says it is, or by how it starts. */
function isPage(headers, bytes) {
  if (/text\/html|application\/xhtml/i.test(header(headers, 'content-type'))) return true;
  let at = 0;
  while (at < bytes.length && at < 64 && [0x20, 0x09, 0x0a, 0x0d, 0xef, 0xbb, 0xbf].includes(bytes[at])) at += 1;
  const start = String.fromCharCode(...bytes.subarray(at, at + 14)).toLowerCase();
  return start.startsWith('<!doctype html') || start.startsWith('<html') || start.startsWith('<head');
}

/** Why a host's answer is no pack, in words for the user: by its status, or by the page it sent. */
function whyNot(host, status, html) {
  const name = NAMES[host] || NAMES.direct;
  if (status === 404 || status === 410) return `${name} has no file at that link. It may have been deleted, or the link may be cut short: copy it again.`;
  if (status === 401 || status === 403) return `${name} did not let ATM have the file: it is not shared with everyone who has the link. Ask for it to be shared that way. ${MANUAL}`;
  if (status === 429 || (host === 'drive' && /too many users|quota/i.test(html || ''))) return `${name} is not handing this file out right now: it was downloaded too often. Try again later. ${MANUAL}`;
  if (status >= 500) return `${name} had a problem of its own (error ${status}). Try again in a while.`;
  if (status < 200 || status >= 300) return `${name} answered with error ${status}. ${MANUAL}`;
  if (host === 'drive') return `Google Drive showed a page instead of the file. Most often the file is not shared with "Anyone with the link": change that under "Share" in Google Drive. ${MANUAL}`;
  if (host === 'dropbox') return `Dropbox showed a page instead of the file. Check that the link is the whole link of a shared file. ${MANUAL}`;
  return `That link opens a web page, not a pack file. ATM knows the share links of Dropbox and Google Drive; from anywhere else it needs the address of the file itself. ${MANUAL}`;
}

/**
 * Downloads what a pasted link leads to. `request` asks the network as Obsidian's `requestUrl`
 * does: handed `{ url, headers, throw: false }`, it answers `{ status, headers, arrayBuffer }`.
 * Answers `{ bytes, host }`, or `{ error }` in words for the user. Whether the bytes are a pack is
 * for the pack reader to say.
 */
async function fetchPack(request, text, most = MOST_BYTES) {
  const link = directUrl(text);
  if (link.error) return link;
  const { host } = link;
  const ask = async (url, headers) => {
    const answer = await request({ url, method: 'GET', headers: headers || {}, throw: false });
    return { status: answer.status, headers: answer.headers || {}, bytes: new Uint8Array(answer.arrayBuffer || new ArrayBuffer(0)) };
  };
  /** The file at an address, its size asked for first where the host says it. */
  const whole = async (url) => {
    let first = await ask(url, { Range: 'bytes=0-3' });
    // A host that takes the question amiss is asked plainly
    if (first.status === 416 || first.status === 400) first = await ask(url);
    if (first.status !== 206) return first;
    const size = sizeOf(first.headers, true);
    if (size !== null && size > most) return { tooLarge: size };
    return ask(url);
  };
  try {
    let answer = await whole(link.url);
    for (let turn = 0; turn < 2; turn += 1) {
      if (answer.tooLarge) return { error: tooLarge(answer.tooLarge, most) };
      if (answer.status === 206) return { error: `${NAMES[host]} only sent a part of the file. ${MANUAL}` };
      const page = isPage(answer.headers, answer.bytes);
      const html = page ? new TextDecoder().decode(answer.bytes.subarray(0, MOST_PAGE)) : '';
      // Drive's page for a file too large for its virus scan: its form says where the file is
      const onward = turn === 0 && host === 'drive' && page && answer.status === 200 ? confirmUrl(html) : null;
      if (onward) { answer = await whole(onward); continue; }
      if (answer.status < 200 || answer.status >= 300 || page) return { error: whyNot(host, answer.status, html) };
      if (answer.bytes.length > most) return { error: tooLarge(answer.bytes.length, most) };
      if (answer.bytes.length === 0) return { error: `${NAMES[host]} sent an empty file. ${MANUAL}` };
      return { bytes: answer.bytes, host };
    }
    return { error: whyNot(host, 200, '') };
  } catch (error) {
    return { error: `ATM could not reach ${host === 'direct' ? 'that address' : NAMES[host]}. Check the link and your connection. ${MANUAL}`, cause: error };
  }
}

module.exports = { MOST_BYTES, MANUAL, directUrl, confirmUrl, sizeOf, isPage, whyNot, fetchPack };
