// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests, outside a window, of where the steps that need a released package take it from: Agent Tower 1.1.0 for
 * host-mix, host-handover, host-handover-mix and version-side-by-side (lib/host-mix.js oldPackage()) and for
 * shells-upgrade (lib/old-extensions.js fetchVsix()), the release claude-node-upgrade updates from, and codex for cx-ask-live
 * (lib/cx-ask-live.js codexProgram()).
 * A file of the download's name in the folder that holds the repository is taken and nothing is fetched; without one
 * each is downloaded as before. prefetch-packages.js puts those files in a folder, under the names the steps look for.
 * Every download here is a stand-in: fetch() answers only what a test gives it and records each address asked for.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const hostMix = require('./lib/host-mix');
const oldExt = require('./lib/old-extensions');
const shells = require('./lib/shells-upgrade');
const big = require('./lib/host-handover-big');
const nodeUp = require('./lib/claude-node-upgrade');
const askLive = require('./lib/cx-ask-live');
const latest = require('../../codex-against-latest');
const prefetch = require('./prefetch-packages');

const TOWER = 'xnervwang.agent-tower';
const VSIX = Buffer.concat([Buffer.from('PK\x03\x04'), crypto.randomBytes(64)]);
const MARKET = (version) => `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/xnervwang/vsextensions/agent-tower/${version}/vspackage`;

const made = [];
const tmp = (what) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `released-${what}-`)); made.push(d); return d; };
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

/* A gzipped tar holding `program` as package/vendor/<triple>/bin/codex, as npm's package of one platform does, with
   another program of that folder before it. */
function codexTgz(file, program, triple = 'aarch64-apple-darwin') {
  const header = (name, size) => {
    const h = Buffer.alloc(512);
    h.write(name, 0, 100);
    h.write('0000755\0', 100);
    h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    h.write('0', 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    h.fill(' ', 148, 156);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    return h;
  };
  const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
  const entry = (name, data) => Buffer.concat([header(name, data.length), pad(data)]);
  fs.writeFileSync(file, zlib.gzipSync(Buffer.concat([entry(`package/vendor/${triple}/bin/codex-code-mode-host`, Buffer.from('not codex')),
    entry(`package/vendor/${triple}/bin/codex`, program), Buffer.alloc(1024)])));
  return file;
}

/* fetch() for the test: `routes` maps an address to a function giving the body (a Buffer, or an object sent as JSON);
   any other address fails as fetch() does without network. Every address asked for is kept in `asked`. */
function standInFetch(routes = {}) {
  const asked = [];
  const fn = async (url) => {
    asked.push(String(url));
    const give = routes[String(url)];
    if (!give) throw new TypeError('fetch failed');
    const body = give();
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
      json: async () => JSON.parse(buf.toString()), body: null };
  };
  return { fn, asked };
}

/* Runs `body` with globalThis.fetch replaced by `f`. */
async function withFetch(f, body) {
  const was = globalThis.fetch;
  globalThis.fetch = f;
  try { return await body(); } finally { globalThis.fetch = was; }
}

test('Agent Tower 1.1.0 beside the repository is the released package, and nothing is downloaded', async () => {
  const beside = tmp('beside');
  const run = tmp('run');
  const file = path.join(beside, `${TOWER}-1.1.0.vsix`);
  fs.writeFileSync(file, VSIX);
  const net = standInFetch();
  await withFetch(net.fn, async () => {
    assert.equal(await hostMix.oldPackage(run, { beside, env: {} }), file, 'host-mix, host-handover and version-side-by-side take it');
    assert.equal(await oldExt.fetchVsix(TOWER, shells.FROM, path.join(run, 'tower'), { beside }), file, 'shells-upgrade takes it');
  });
  assert.deepEqual(net.asked, [], 'no address was asked for');
  assert.deepEqual(fs.readdirSync(run), [], 'nothing is written in the run\'s folder');
});

test('without it there, the released package is downloaded from the Visual Studio Marketplace, as before', async () => {
  const beside = tmp('beside-empty');
  const run = tmp('run');
  fs.writeFileSync(path.join(beside, `${TOWER}-1.2.0.vsix`), VSIX);
  const net = standInFetch({ [MARKET('1.1.0')]: () => VSIX });
  const got = await withFetch(net.fn, () => hostMix.oldPackage(run, { beside, env: {} }));
  assert.equal(got, path.join(run, `${TOWER}-1.1.0.vsix`));
  assert.ok(fs.readFileSync(got).equals(VSIX), 'with the bytes the marketplace gave');
  assert.deepEqual(net.asked, [MARKET('1.1.0')], 'from the Visual Studio Marketplace, and another version beside the repository is not taken');
  const again = standInFetch();
  assert.equal(await withFetch(again.fn, () => hostMix.oldPackage(run, { beside, env: {} })), got, 'a second call takes the download in the run\'s folder');
  assert.deepEqual(again.asked, []);
});

test('AGENT_TOWER_OLD_VSIX comes first, and AGENT_TOWER_OLD_VERSION names the version looked for beside the repository', async () => {
  const beside = tmp('beside');
  const run = tmp('run');
  const named = path.join(tmp('named'), 'old.vsix');
  fs.writeFileSync(named, VSIX);
  fs.writeFileSync(path.join(beside, `${TOWER}-1.1.0.vsix`), VSIX);
  fs.writeFileSync(path.join(beside, `${TOWER}-1.0.0.vsix`), VSIX);
  const net = standInFetch();
  await withFetch(net.fn, async () => {
    assert.equal(await hostMix.oldPackage(run, { beside, env: { AGENT_TOWER_OLD_VSIX: named } }), named);
    assert.equal(await hostMix.oldPackage(run, { beside, env: { AGENT_TOWER_OLD_VERSION: '1.0.0' } }), path.join(beside, `${TOWER}-1.0.0.vsix`));
  });
  assert.deepEqual(net.asked, []);
});

test('a file of that name beside the repository that is not a .vsix is an error naming it, not a download', async () => {
  const beside = tmp('beside');
  const file = path.join(beside, `${TOWER}-1.1.0.vsix`);
  fs.writeFileSync(file, '<html>not found</html>');
  const net = standInFetch({ [MARKET('1.1.0')]: () => VSIX });
  await withFetch(net.fn, () => assert.rejects(hostMix.oldPackage(tmp('run'), { beside, env: {} }), (e) => e.message.includes(file) && /not a \.vsix/.test(e.message)));
  assert.deepEqual(net.asked, []);
});

test('codex beside the repository, npm\'s package of this platform, is unpacked as a download is, and npm is not asked', async () => {
  const beside = tmp('beside');
  const work = tmp('work');
  const program = crypto.randomBytes(5000);
  const platform = latest.npmPlatform();
  const name = latest.tarballName(askLive.VERSION, platform);
  assert.equal(name, `codex-${askLive.VERSION}-${platform}.tgz`, 'named as npm names the package of this platform');
  codexTgz(path.join(beside, name), program);
  let npm = 0;
  const got = await askLive.codexProgram(work, { beside, env: {}, fromNpm: async () => { npm += 1; return { program: 'from npm' }; } });
  assert.equal(npm, 0);
  assert.equal(got.program, path.join(work, platform.startsWith('win32') ? 'codex.exe' : 'codex'), 'the program where a download puts it');
  assert.ok(fs.readFileSync(got.program).equals(program), 'with the bytes of the package\'s bin/codex');
  assert.equal(got.from, path.join(beside, name));
  assert.deepEqual(fs.readdirSync(work), [path.basename(got.program)], 'and nothing else is unpacked');
});

test('without it there, codex is downloaded from npm as before, and AGENT_TOWER_CHAT_CODEX_PROGRAM comes before both', async () => {
  const beside = tmp('beside-empty');
  codexTgz(path.join(beside, latest.tarballName('0.1.0', latest.npmPlatform())), Buffer.from('another version'));
  const calls = [];
  const fromNpm = async (work, version) => { calls.push([work, version]); return { program: path.join(work, 'codex'), from: 'npm' }; };
  const work = tmp('work');
  assert.deepEqual(await askLive.codexProgram(work, { beside, env: {}, fromNpm }), { program: path.join(work, 'codex'), from: 'npm' });
  assert.deepEqual(calls, [[work, askLive.VERSION]], 'npm is asked for the version the step runs');
  codexTgz(path.join(beside, latest.tarballName(askLive.VERSION, latest.npmPlatform())), Buffer.from('codex'));
  const named = await askLive.codexProgram(work, { beside, env: { AGENT_TOWER_CHAT_CODEX_PROGRAM: ' /opt/codex ' }, fromNpm });
  assert.deepEqual([named.program, named.named, calls.length], ['/opt/codex', true, 1]);
});

test('prefetch-packages.js puts the packages in a folder under the names the steps look for, and fetches nothing it has', async () => {
  const dir = tmp('prefetch');
  const program = crypto.randomBytes(3000);
  const tgz = codexTgz(path.join(tmp('npm'), 'codex.tgz'), program);
  const integrity = `sha512-${crypto.createHash('sha512').update(fs.readFileSync(tgz)).digest('base64')}`;
  const spec = `${askLive.VERSION}-darwin-arm64`;
  const manifest = `https://registry.npmjs.org/@openai%2Fcodex/${spec}`;
  const tarball = `https://registry.npmjs.org/@openai/codex/-/codex-${spec}.tgz`;
  const routes = { [MARKET('1.1.0')]: () => VSIX, [MARKET(big.OLD_VERSION)]: () => VSIX, [MARKET(nodeUp.FROM)]: () => VSIX,
    [manifest]: () => ({ version: spec, dist: { tarball, integrity } }), [tarball]: () => fs.readFileSync(tgz) };
  const lines = [];
  const first = standInFetch(routes);
  const got = await prefetch.prefetch(dir, { platform: 'darwin-arm64', env: {}, fetch: first.fn, log: (l) => lines.push(l) });
  const names = [`${TOWER}-1.1.0.vsix`, `${TOWER}-${big.OLD_VERSION}.vsix`, `${TOWER}-${nodeUp.FROM}.vsix`, `codex-${spec}.tgz`];
  assert.deepEqual(got.map((x) => path.basename(x.file)), names);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...names].sort(), 'only the four packages are left in the folder');
  for (const x of got) {
    assert.equal(x.sha256, crypto.createHash('sha256').update(fs.readFileSync(x.file)).digest('hex'));
    assert.ok(lines.some((l) => l.includes(x.file) && l.includes(x.sha256)), `a line names ${path.basename(x.file)} and its sha256`);
  }
  assert.deepEqual(first.asked, [MARKET('1.1.0'), MARKET(big.OLD_VERSION), MARKET(nodeUp.FROM), manifest, tarball], 'the Visual Studio Marketplace for Agent Tower, npm for codex');
  const second = standInFetch(routes);
  await prefetch.prefetch(dir, { platform: 'darwin-arm64', env: {}, fetch: second.fn, log: () => {} });
  assert.deepEqual(second.asked, [manifest], 'a second run downloads neither again; it only reads npm\'s sha512 for the package it has');
  /* The folder the script filled, put beside the repository, is what the steps take on the platform it was filled for. */
  assert.equal(await hostMix.oldPackage(tmp('run'), { beside: dir, env: {} }), path.join(dir, names[0]));
  assert.equal(await oldExt.fetchVsix(TOWER, shells.FROM, tmp('run'), { beside: dir }), path.join(dir, names[0]));
  assert.equal(await oldExt.fetchVsix(TOWER, big.OLD_VERSION, tmp('run'), { beside: dir }), path.join(dir, names[1]), 'and host-handover-big takes the release it installs');
  assert.equal(await hostMix.oldPackage(tmp('run'), { beside: dir, env: { AGENT_TOWER_OLD_VERSION: nodeUp.FROM } }), path.join(dir, names[2]), 'and claude-node-upgrade the release it updates from');
  const unpacked = await latest.fromTarball(path.join(dir, names[3]), tmp('work'), 'darwin-arm64');
  assert.ok(fs.readFileSync(unpacked.program).equals(program));
});

test('prefetch-packages.js keeps no package whose sha512 is not the one npm records, nor a page that is not a .vsix', async () => {
  const dir = tmp('prefetch-bad');
  const spec = `${askLive.VERSION}-linux-x64`;
  const manifest = `https://registry.npmjs.org/@openai%2Fcodex/${spec}`;
  const tarball = `https://registry.npmjs.org/@openai/codex/-/codex-${spec}.tgz`;
  const tgz = codexTgz(path.join(tmp('npm'), 'codex.tgz'), Buffer.from('codex'), 'x86_64-unknown-linux-musl');
  const routes = { [MARKET('1.1.0')]: () => Buffer.from('<html>busy</html>'), [manifest]: () => ({ version: spec, dist: { tarball, integrity: 'sha512-AAAA' } }),
    [tarball]: () => fs.readFileSync(tgz) };
  const net = standInFetch(routes);
  await assert.rejects(prefetch.prefetch(dir, { platform: 'linux-x64', env: {}, fetch: net.fn, log: () => {} }),
    (e) => /not a \.vsix/.test(e.message) && /sha512/.test(e.message));
  assert.deepEqual(fs.readdirSync(dir), [], 'neither is written');
});

test('prefetch-packages.js asks for what the steps pin: the version host-mix and shells-upgrade install, the one host-handover-big installs, the one claude-node-upgrade updates from and the codex cx-ask-live runs', () => {
  assert.deepEqual(prefetch.wanted({ platform: 'darwin-arm64', env: {} }).map((x) => x.name),
    [`${TOWER}-${hostMix.OLD_VERSION}.vsix`, `${TOWER}-${big.OLD_VERSION}.vsix`, `${TOWER}-${nodeUp.FROM}.vsix`, `codex-${askLive.VERSION}-darwin-arm64.tgz`]);
  assert.equal(shells.FROM, hostMix.OLD_VERSION, 'shells-upgrade starts from the release host-mix installs, so one file serves all five');
  assert.deepEqual(prefetch.wanted({ platform: 'darwin-arm64', env: { AGENT_TOWER_OLD_VERSION: '1.0.0', AGENT_TOWER_BIG_OLD_VERSION: '1.5.0' } }).map((x) => x.name),
    [`${TOWER}-1.0.0.vsix`, `${TOWER}-${shells.FROM}.vsix`, `${TOWER}-1.5.0.vsix`, `${TOWER}-${nodeUp.FROM}.vsix`, `codex-${askLive.VERSION}-darwin-arm64.tgz`]);
  assert.throws(() => prefetch.wanted({ platform: 'darwin-riscv', env: {} }), /darwin-riscv/);
});
