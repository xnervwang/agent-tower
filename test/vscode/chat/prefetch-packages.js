// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * node test/vscode/chat/prefetch-packages.js <folder> [--platform <platform>-<arch>]
 *
 * Downloads into <folder> the released packages that steps of the chat window test take from the folder that holds the
 * repository when they are there, so that a machine without network, such as the macOS virtual machines, runs those
 * steps whole once the folder's files are put beside its copy of the repository:
 *   - Agent Tower at the version host-mix, host-handover, host-handover-mix and version-side-by-side install
 *     (lib/host-mix.js oldPackage(), AGENT_TOWER_OLD_VERSION naming another) and at the one shells-upgrade starts from
 *     (lib/shells-upgrade.js FROM), at the one host-handover-big installs (lib/host-handover-big.js OLD_VERSION,
 *     AGENT_TOWER_BIG_OLD_VERSION naming another) and at the one claude-node-upgrade updates from
 *     (lib/claude-node-upgrade.js FROM), from the Visual Studio Marketplace, as xnervwang.agent-tower-<version>.vsix
 *     (lib/old-extensions.js fetchVsix());
 *   - codex at the version cx-ask-live runs, npm's package of @openai/codex for <platform>-<arch> (by default this
 *     machine's; darwin-arm64 for the macOS virtual machines), as npm names it, codex-<version>-<platform>-<arch>.tgz
 *     (lib/cx-ask-live.js codexProgram()), kept only when its sha512 is the one npm records.
 * Open VSX is not asked: it keeps only the latest few releases. A .vsix already there that starts as a zip file does is
 * not downloaded again, nor a .tgz whose sha512 is still the one npm records. Each file is printed with its sha256.
 * Exits 1 when a package could not be had, naming each one and why, and 2 on bad arguments.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const oldExt = require('./lib/old-extensions');
const { OLD_VERSION } = require('./lib/host-mix');
const { FROM } = require('./lib/shells-upgrade');
const { OLD_VERSION: BIG_OLD } = require('./lib/host-handover-big');
const { FROM: NODE_FROM } = require('./lib/claude-node-upgrade');
const { VERSION: CODEX } = require('./lib/cx-ask-live');
const latest = require('../../codex-against-latest');

const TOWER = 'xnervwang.agent-tower';
const TIMEOUT_MS = 10 * 60000;

/* The packages to fetch for `platform`: [{ name, kind, id?, version, spec? }], Agent Tower's first, each version once. */
function wanted({ platform = latest.npmPlatform(), env = process.env } = {}) {
  if (!latest.PLATFORMS.includes(platform)) throw new Error(`npm has no codex package for ${platform}: one of ${latest.PLATFORMS.join(', ')}`);
  const towers = [...new Set([env.AGENT_TOWER_OLD_VERSION || OLD_VERSION, FROM, env.AGENT_TOWER_BIG_OLD_VERSION || BIG_OLD, NODE_FROM])];
  return [
    ...towers.map((version) => ({ name: oldExt.vsixName(TOWER, version), kind: 'vsix', id: TOWER, version })),
    { name: latest.tarballName(CODEX, platform), kind: 'npm', version: CODEX, spec: `${CODEX}-${platform}` },
  ];
}

const sha = (algo, buf, enc) => crypto.createHash(algo).update(buf).digest(enc);

/* Writes `body` to `file` through a .part file beside it, so that a cut-off write leaves nothing under its name. */
function put(file, body) {
  fs.writeFileSync(`${file}.part`, body);
  fs.renameSync(`${file}.part`, file);
}

/* The body of a GET of `url` through `get` (fetch()), as a Buffer; throws on a status other than 200. */
async function bodyOf(get, url) {
  const r = await get(url, { redirect: 'follow', headers: { 'User-Agent': 'agent-tower-window-test' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/* One package into `dir`: resolves with its path, or throws saying why it could not be had. */
async function one(p, dir, get) {
  const file = path.join(dir, p.name);
  if (p.kind === 'vsix') {
    if (fs.existsSync(file) && oldExt.isZip(fs.readFileSync(file).subarray(0, 2))) return file;
    const url = oldExt.vsixUrls(p.id, p.version)[0];
    const body = await bodyOf(get, url);
    if (!oldExt.isZip(body)) throw new Error(`${p.name}: ${url} gave something that is not a .vsix`);
    put(file, body);
    return file;
  }
  const url = `${latest.REGISTRY}/${latest.PACKAGE.replace('/', '%2F')}/${p.spec}`;
  const { dist } = JSON.parse(String(await bodyOf(get, url)));
  if (!dist || !String(dist.tarball || '').startsWith(`${latest.REGISTRY}/`)) throw new Error(`${p.name}: npm gives no package of ${latest.PACKAGE}@${p.spec}`);
  if (fs.existsSync(file) && latest.integrityOk(file, dist.integrity)) return file;
  const body = await bodyOf(get, dist.tarball);
  const sri = `sha512-${sha('sha512', body, 'base64')}`;
  if (!String(dist.integrity || '').split(/\s+/).includes(sri)) throw new Error(`${p.name}: ${dist.tarball} is not the package npm records (sha512)`);
  put(file, body);
  return file;
}

/* Fetches wanted() into `dir`: resolves with [{ file, sha256 }], each also given to `log` as a line, after trying
   every package; throws naming each that could not be had. o: { platform, env, fetch, log }. */
async function prefetch(dir, o = {}) {
  const get = o.fetch || fetch;
  const log = o.log || console.log;
  fs.mkdirSync(dir, { recursive: true });
  const got = [];
  const failed = [];
  for (const p of wanted(o)) {
    try {
      const file = await one(p, dir, get);
      const x = { file, sha256: sha('sha256', fs.readFileSync(file), 'hex') };
      got.push(x);
      log(`${x.sha256}  ${x.file}`);
    } catch (e) { failed.push(e.message); }
  }
  if (failed.length) throw new Error(failed.join('; '));
  return got;
}

async function main(argv = process.argv.slice(2)) {
  const args = [...argv];
  let platform = latest.npmPlatform();
  const at = args.indexOf('--platform');
  if (at >= 0) { platform = args[at + 1] || ''; args.splice(at, 2); }
  if (args.length !== 1 || args[0].startsWith('--')) { console.error('usage: node test/vscode/chat/prefetch-packages.js <folder> [--platform <platform>-<arch>]'); return 2; }
  if (!latest.PLATFORMS.includes(platform)) { console.error(`prefetch-packages: --platform is one of ${latest.PLATFORMS.join(', ')}, not ${platform || 'empty'}`); return 2; }
  try { await prefetch(path.resolve(args[0]), { platform }); return 0; } catch (e) { console.error(`prefetch-packages: ${e.message}`); return 1; }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { wanted, prefetch, main };
