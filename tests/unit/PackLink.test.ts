import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import link from '../../src/packLink.js';

// Advanced Token Manager's packs from a pasted link: what a share link is downloaded from, and what
// is said when the answer is no pack. The links are made up, in the shape Dropbox and Drive give.

const DRIVE_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456';
const DRIVE = `https://drive.usercontent.google.com/download?id=${DRIVE_ID}&export=download&confirm=t`;
const DROPBOX = 'https://www.dropbox.com/scl/fi/abc123def456ghi789jkl/Forest.atmpack.zip?rlkey=k3yk3yk3yk3y&st=abcd1234';
const PACK = zipSync({ 'atmpack.json': strToU8('{"atmPack":2}') }, { level: 0 });
const PAGE = strToU8('<!DOCTYPE html><html><head><title>Sign in</title></head><body></body></html>');
const CONFIRM = strToU8(`<!DOCTYPE html><html><body><p>Google Drive can't scan this file for viruses.</p><form id="download-form" action="https://drive.usercontent.google.com/download" method="get"><input type="submit" id="uc-download-link" value="Download anyway"/><input type="hidden" name="id" value="${DRIVE_ID}"><input type="hidden" name="export" value="download"><input type="hidden" name="confirm" value="t"><input type="hidden" name="uuid" value="0a1b2c3d-1111-2222-3333-444455556666"></form></body></html>`);

interface Asked { url: string; headers: Record<string, string> }
type Answer = { status: number; headers?: Record<string, string>; body?: Uint8Array };

/** A network of a few addresses: each answers its file, in part when asked for a part, unless it is `whole`. */
function network(sites: Record<string, Answer & { whole?: boolean }>): { request: (asked: Asked) => Promise<object>; asked: Asked[] } {
  const asked: Asked[] = [];
  const request = async (one: Asked): Promise<object> => {
    asked.push(one);
    const site = sites[one.url];
    if (!site) throw new Error('net::ERR_NAME_NOT_RESOLVED');
    const body = site.body ?? new Uint8Array(0);
    const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;
    if (one.headers.Range && site.status === 200 && !site.whole) return { status: 206, headers: { ...site.headers, 'Content-Range': `bytes 0-3/${body.length}` }, arrayBuffer: buffer(body.subarray(0, 4)) };
    return { status: site.status, headers: site.headers ?? {}, arrayBuffer: buffer(body) };
  };
  return { request, asked };
}

describe('a pasted link', () => {
  it('to a file on Dropbox is asked for the file, not the page', () => {
    expect(link.directUrl(`${DROPBOX}&dl=0`)).toEqual({ url: `${DROPBOX}&dl=1`, host: 'dropbox' });
    expect(link.directUrl(`  ${DROPBOX}  `)).toEqual({ url: `${DROPBOX}&dl=1`, host: 'dropbox' });
    expect(link.directUrl('https://dropbox.com/s/abc123/Forest.atmpack.zip?raw=1')).toEqual({ url: 'https://dropbox.com/s/abc123/Forest.atmpack.zip?dl=1', host: 'dropbox' });
    expect(link.directUrl('https://dl.dropboxusercontent.com/s/abc123/Forest.atmpack.zip')).toMatchObject({ host: 'dropbox', url: 'https://dl.dropboxusercontent.com/s/abc123/Forest.atmpack.zip' });
  });

  it('to a file on Google Drive is asked for by the file\'s id, in every shape Drive gives a link', () => {
    for (const pasted of [
      `https://drive.google.com/file/d/${DRIVE_ID}/view?usp=drive_link`,
      `https://drive.google.com/file/d/${DRIVE_ID}/view?usp=sharing`,
      `https://drive.google.com/open?id=${DRIVE_ID}`,
      `https://drive.google.com/uc?export=download&id=${DRIVE_ID}`,
      `https://drive.usercontent.google.com/download?id=${DRIVE_ID}&export=download`,
    ]) expect(link.directUrl(pasted)).toEqual({ url: DRIVE, host: 'drive' });
  });

  it('to anything else is asked as it is', () => {
    expect(link.directUrl('https://example.com/packs/Forest.atmpack.zip?v=2')).toEqual({ url: 'https://example.com/packs/Forest.atmpack.zip?v=2', host: 'direct' });
    // A name that only ends like Dropbox's is not Dropbox
    expect(link.directUrl('https://notdropbox.com/a.zip?dl=0')).toEqual({ url: 'https://notdropbox.com/a.zip?dl=0', host: 'direct' });
  });

  it('is turned down in words when it is no link, not https, a folder or a Google document', () => {
    expect(link.directUrl('').error).toContain('Paste a link');
    expect(link.directUrl('Forest.atmpack.zip').error).toContain('not a link');
    expect(link.directUrl('http://example.com/a.zip').error).toContain('https://');
    expect(link.directUrl('file:///Users/me/a.zip').error).toContain('https://');
    expect(link.directUrl('javascript:alert(1)').error).toContain('https://');
    expect(link.directUrl('https://www.dropbox.com/scl/fo/abc/xyz?rlkey=k&dl=0').error).toContain('Dropbox folder');
    expect(link.directUrl('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing').error).toContain('Google Drive folder');
    expect(link.directUrl('https://drive.google.com/drive/my-drive').error).toContain('could not find the file');
    expect(link.directUrl('https://drive.google.com/file/d/..%2F..%2Fx/view').error).toContain('could not find the file');
    expect(link.directUrl(`https://docs.google.com/document?id=${DRIVE_ID}`).error).toContain('could not find the file');
  });
});

describe('Google Drive\'s "download anyway" page', () => {
  it('says where the file is', () => {
    const onward = new URL(link.confirmUrl(new TextDecoder().decode(CONFIRM))!);
    expect(onward.origin + onward.pathname).toBe('https://drive.usercontent.google.com/download');
    expect(Object.fromEntries(onward.searchParams)).toEqual({ id: DRIVE_ID, export: 'download', confirm: 't', uuid: '0a1b2c3d-1111-2222-3333-444455556666' });
  });

  it('is not believed when it sends ATM anywhere but Drive, or is another page', () => {
    const page = new TextDecoder().decode(CONFIRM);
    expect(link.confirmUrl(page.replace('https://drive.usercontent.google.com/download', 'https://evil.example/download'))).toBeNull();
    expect(link.confirmUrl(page.replace('https://drive.usercontent.google.com/download', 'http://drive.usercontent.google.com/download'))).toBeNull();
    expect(link.confirmUrl(page.replace('action="https://drive.usercontent.google.com/download"', ''))).toBeNull();
    expect(link.confirmUrl(page.replace(`value="${DRIVE_ID}"`, 'value="../x"'))).toBeNull();
    expect(link.confirmUrl(new TextDecoder().decode(PAGE))).toBeNull();
  });
});

describe('a download', () => {
  it('asks for the size first, then for the file, from Dropbox and from Drive', async () => {
    for (const [pasted, direct, host] of [[`${DROPBOX}&dl=0`, `${DROPBOX}&dl=1`, 'dropbox'], [`https://drive.google.com/file/d/${DRIVE_ID}/view?usp=drive_link`, DRIVE, 'drive']]) {
      const net = network({ [direct]: { status: 200, headers: { 'content-type': 'application/octet-stream' }, body: PACK }, [pasted]: { status: 200, headers: { 'content-type': 'text/html' }, body: PAGE } });
      const got = await link.fetchPack(net.request, pasted);
      expect(got.error).toBeUndefined();
      expect(got).toMatchObject({ host });
      expect([...got.bytes]).toEqual([...PACK]);
      expect(net.asked.map((one) => [one.url, one.headers.Range])).toEqual([[direct, 'bytes=0-3'], [direct, undefined]]);
    }
  });

  it('is not begun for a file larger than ATM takes', async () => {
    const net = network({ 'https://example.com/big.zip': { status: 200, body: new Uint8Array(5000) } });
    const got = await link.fetchPack(net.request, 'https://example.com/big.zip', 4096);
    expect(got.error).toContain('ATM takes at most 4 KB from a link');
    expect(got.error).toContain('Import a pack…');
    expect(net.asked).toHaveLength(1);
  });

  it('from a host that does not say the size is measured when it has come', async () => {
    const site = { status: 200, whole: true, body: new Uint8Array(5000) };
    expect((await link.fetchPack(network({ 'https://example.com/big.zip': site }).request, 'https://example.com/big.zip', 4096)).error).toContain('at most 4 KB');
    const net = network({ 'https://example.com/a.zip': { status: 200, whole: true, body: PACK } });
    expect([...(await link.fetchPack(net.request, 'https://example.com/a.zip')).bytes]).toEqual([...PACK]);
    expect(net.asked).toHaveLength(1);
  });

  it('follows Drive\'s "download anyway" page once', async () => {
    const onward = link.confirmUrl(new TextDecoder().decode(CONFIRM))!;
    const net = network({ [DRIVE]: { status: 200, whole: true, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: CONFIRM }, [onward]: { status: 200, body: PACK } });
    const got = await link.fetchPack(net.request, `https://drive.google.com/file/d/${DRIVE_ID}/view`);
    expect([...got.bytes]).toEqual([...PACK]);
    // A page that leads to itself is not followed round and round
    const loop = network({ [DRIVE]: { status: 200, whole: true, headers: { 'content-type': 'text/html' }, body: CONFIRM }, [onward]: { status: 200, whole: true, headers: { 'content-type': 'text/html' }, body: CONFIRM } });
    expect((await link.fetchPack(loop.request, DRIVE)).error).toContain('Google Drive showed a page instead of the file');
    expect(loop.asked).toHaveLength(2);
  });

  it('that brings a page says so, and what to do', async () => {
    const page = { status: 200, whole: true, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
    const drive = await link.fetchPack(network({ [DRIVE]: page }).request, DRIVE);
    expect(drive.error).toContain('Anyone with the link');
    expect(drive.error).toContain('Import a pack…');
    expect((await link.fetchPack(network({ [`${DROPBOX}&dl=1`]: page }).request, DROPBOX)).error).toContain('Dropbox showed a page instead of the file');
    expect((await link.fetchPack(network({ 'https://example.com/share/1': page }).request, 'https://example.com/share/1')).error).toContain('opens a web page, not a pack file');
    // A page that does not say it is one is known by how it starts
    expect((await link.fetchPack(network({ 'https://example.com/a.zip': { status: 200, body: PAGE } }).request, 'https://example.com/a.zip')).error).toContain('opens a web page');
    const busy = { ...page, body: strToU8('<html><body>Sorry, too many users have viewed or downloaded this file recently.</body></html>') };
    expect((await link.fetchPack(network({ [DRIVE]: busy }).request, DRIVE)).error).toContain('downloaded too often');
  });

  it('that fails says why by what the host answered', async () => {
    const failed = async (status: number, url = DRIVE): Promise<string> => (await link.fetchPack(network({ [url]: { status, headers: { 'content-type': 'text/html' }, body: PAGE } }).request, url)).error;
    expect(await failed(404)).toContain('Google Drive has no file at that link');
    expect(await failed(403)).toContain('not shared with everyone who has the link');
    expect(await failed(401, 'https://example.com/a.zip')).toContain('That address did not let ATM have the file');
    expect(await failed(429)).toContain('downloaded too often');
    expect(await failed(503)).toContain('error 503');
    expect(await failed(418)).toContain('error 418');
    const gone = await link.fetchPack(network({}).request, 'https://no-such-host.example/a.zip');
    expect(gone.error).toContain('could not reach that address');
    expect((await link.fetchPack(network({ 'https://example.com/a.zip': { status: 200, body: new Uint8Array(0) } }).request, 'https://example.com/a.zip')).error).toContain('empty file');
  });

  it('asks a host plainly when it takes the question for a part amiss', async () => {
    const asked: Asked[] = [];
    const request = async (one: Asked): Promise<object> => {
      asked.push(one);
      return one.headers.Range ? { status: 416, headers: {}, arrayBuffer: new ArrayBuffer(0) } : { status: 200, headers: {}, arrayBuffer: PACK.slice().buffer };
    };
    expect([...(await link.fetchPack(request, 'https://example.com/a.zip')).bytes]).toEqual([...PACK]);
    expect(asked).toHaveLength(2);
  });

  it('does not ask the network for a link that is turned down', async () => {
    const net = network({});
    expect((await link.fetchPack(net.request, 'http://example.com/a.zip')).error).toContain('https://');
    expect(net.asked).toHaveLength(0);
  });
});
