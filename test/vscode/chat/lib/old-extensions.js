// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extensions Agent Tower replaces, installed as a user has them, for the switch paths of the chat window test
 * (lib/corpus-switch.js).
 *
 * full() gives the last full release of each (FULL): the ones with their own conversation list and data. Every release
 * after them (Agent Plus 1.28.0, Claude Code Plus 1.35.0, Codex Plus 1.29.0, OpenCode Agent Plus 1.23.0) is a shell that
 * depends on Agent Tower and keeps only its settings, so a switch that starts from one writes none of the data the
 * switch is to carry over. latest() asks the Visual Studio Marketplace (its extensionquery API, the one VS Code's
 * gallery uses) and Open VSX (its REST API) for the newest version of each id that is not a pre-release, and takes the
 * higher of the two. For either, AGENT_TOWER_OLD_VERSIONS (id@version, comma-separated) gives the versions instead,
 * for a run that has to repeat another. `code --install-extension id@version` fetches a version from the Visual Studio
 * Marketplace with the official extensions it depends on; fetchVsix() gives the same version as a .vsix instead, for a
 * version or a machine the first does not serve. It takes the package from the folder that holds the repository when it
 * is there under the name a download has (vsixName(); test/vscode/chat/prefetch-packages.js puts it there for the macOS
 * virtual machines, which have no network), and otherwise downloads it: from the Visual Studio Marketplace, which keeps
 * every release, or else from Open VSX, which keeps only the latest few.
 */
const fs = require('fs');
const https = require('https');
const path = require('path');
const officialPackage = require('./official-package');

/* In the order they are installed: the core, then the extensions that depend on it. */
const IDS = Object.freeze(['xnervwang.agent-plus', 'xnervwang.claude-code-plus', 'xnervwang.codex-plus', 'xnervwang.opencode-agent-plus']);
const OFFICIAL = Object.freeze(['anthropic.claude-code', 'openai.chatgpt']);
const TIMEOUT_MS = 30000;
/* The last full release of each extension in IDS (see the top of this file). */
const FULL = Object.freeze({ 'xnervwang.agent-plus': '1.27.0', 'xnervwang.claude-code-plus': '1.34.1', 'xnervwang.codex-plus': '1.28.1',
  'xnervwang.opencode-agent-plus': '1.22.0' });

function request(url, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const r = https.request(url, { method, headers: { 'User-Agent': 'agent-tower-window-test', ...headers }, timeout: TIMEOUT_MS }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); resolve(request(new URL(res.headers.location, url).toString(), { headers })); return; }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => (res.statusCode === 200 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${url}: HTTP ${res.statusCode}`))));
    });
    r.on('timeout', () => r.destroy(new Error(`${url}: no answer in ${TIMEOUT_MS / 1000} s`)));
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

/* Whether version string `a` is higher than `b`, by their dotted numbers. */
function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

/* The Visual Studio Marketplace's newest version of each of `ids` that is not a pre-release: { id: version }. */
async function fromMarketplace(ids) {
  const body = JSON.stringify({ filters: [{ criteria: ids.map((value) => ({ filterType: 7, value })), pageSize: ids.length }], flags: 0x1 | 0x10 });
  const got = JSON.parse(String(await request('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', { method: 'POST', body,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=7.2-preview.1' } })));
  const out = {};
  for (const e of ((got.results || [])[0] || {}).extensions || []) {
    const id = `${e.publisher.publisherName}.${e.extensionName}`.toLowerCase();
    const pre = (v) => (v.properties || []).some((p) => p.key === 'Microsoft.VisualStudio.Code.PreRelease' && p.value === 'true');
    const v = (e.versions || []).find((x) => !pre(x));
    if (v) out[id] = v.version;
  }
  return out;
}

/* Open VSX's newest version of each of `ids`: { id: version }. */
async function fromOpenVsx(ids) {
  const out = {};
  for (const id of ids) {
    const [ns, name] = id.split('.');
    try { const d = JSON.parse(String(await request(`https://open-vsx.org/api/${ns}/${name}`))); if (d && d.version && !d.preRelease) out[id] = d.version; } catch (_) { /* not there */ }
  }
  return out;
}

/*
 * The version of each of IDS to install: { versions: { id: version }, markets: { marketplace, openvsx }, from }, `from`
 * saying where the versions came from. Throws when neither marketplace answers and AGENT_TOWER_OLD_VERSIONS is not set.
 */
/* The versions AGENT_TOWER_OLD_VERSIONS gives, in latest()'s form, or null when it is not set. */
function given(env) {
  if (!env.AGENT_TOWER_OLD_VERSIONS) return null;
  const versions = Object.fromEntries(env.AGENT_TOWER_OLD_VERSIONS.split(',').map((x) => x.trim().split('@')).filter((x) => x.length === 2).map(([i, v]) => [i.toLowerCase(), v]));
  return { versions, markets: {}, from: 'AGENT_TOWER_OLD_VERSIONS' };
}

function full(env = process.env) {
  return given(env) || { versions: { ...FULL }, markets: {}, from: 'the last full releases' };
}

async function latest(env = process.env) {
  if (given(env)) return given(env);
  const markets = { marketplace: {}, openvsx: {} };
  const errors = [];
  try { markets.marketplace = await fromMarketplace(IDS); } catch (e) { errors.push(`Visual Studio Marketplace: ${e.message}`); }
  try { markets.openvsx = await fromOpenVsx(IDS); } catch (e) { errors.push(`Open VSX: ${e.message}`); }
  const versions = {};
  for (const id of IDS) {
    const a = markets.marketplace[id], b = markets.openvsx[id];
    if (a || b) versions[id] = !a ? b : !b ? a : newer(b, a) ? b : a;
  }
  if (!Object.keys(versions).length) throw new Error(`no marketplace gave a version: ${errors.join('; ')}`);
  return { versions, markets, from: 'the marketplaces', errors };
}

/* The download URLs of `id`'s version `version`, in the order fetchVsix() tries them. */
function vsixUrls(id, version) {
  const [ns, name] = id.split('.');
  return [
    `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/${ns}/vsextensions/${name}/${version}/vspackage`,
    `https://open-vsx.org/api/${ns}/${name}/${version}/file/${ns}.${name}-${version}.vsix`,
  ];
}

/* The name of a downloaded package of `id`'s version `version` that is the same for every platform, as both
   marketplaces give it. */
const vsixName = (id, version) => `${id}-${version}.vsix`;

/* Whether the first bytes of `buf` are a zip file's, as a .vsix's are. */
const isZip = (buf) => buf.subarray(0, 2).toString() === 'PK';

/* `id`'s version `version` as a .vsix: the one beside the repository (o.beside, by default the folder that holds it)
   when it is there, else the one downloaded into `dir` before, else downloaded into `dir` from the first of vsixUrls()
   that gives a .vsix; resolves with its path. A file of that name beside the repository that is not a .vsix is an
   error rather than a reason to download. fetch() undoes the gzip the Visual Studio Marketplace sends the package in. */
async function fetchVsix(id, version, dir, o = {}) {
  const local = officialPackage.beside(vsixName(id, version), { dir: o.beside });
  if (local) {
    const head = Buffer.alloc(2);
    const fd = fs.openSync(local, 'r');
    try { fs.readSync(fd, head, 0, 2, 0); } finally { fs.closeSync(fd); }
    if (!isZip(head)) throw new Error(`${id} ${version}: ${local}, beside the repository, is not a .vsix`);
    console.log(`  note  ${id} ${version}: ${local}, beside the repository; not downloaded`);
    return local;
  }
  const file = path.join(dir, vsixName(id, version));
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const failed = [];
  for (const url of vsixUrls(id, version)) {
    const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'agent-tower-window-test' }, signal: AbortSignal.timeout(4 * TIMEOUT_MS) })
      .catch((e) => ({ ok: false, status: e.message }));
    const body = r.ok ? Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))) : null;
    if (body && isZip(body)) {
      fs.writeFileSync(`${file}.part`, body);
      fs.renameSync(`${file}.part`, file);
      console.log(`  note  ${id} ${version}: downloaded from ${url}`);
      return file;
    }
    failed.push(`${url}: ${body ? 'not a .vsix' : `HTTP ${r.status}`}`);
  }
  throw new Error(`downloading ${id} ${version}: ${failed.join('; ')}`);
}

module.exports = { IDS, OFFICIAL, FULL, full, latest, fetchVsix, vsixUrls, vsixName, isZip, newer };
