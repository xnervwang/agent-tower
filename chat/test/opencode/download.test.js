// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* src/opencode/download.js with an injected fetch and unpack, so nothing goes to the network. Also the order findOpenCode
   searches in. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const dl = require('../../src/opencode/download');
const { findOpenCode, OpenCodeError, DOWNLOAD_HINT } = require('../../src/opencode/server');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('./fake-agent');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const tmpRoot = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-dl-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
};
const LINUX = dl.asset('linux', 'x64', false);
/* A fetch that writes a small file and reports the size and SHA-256 in `said`, by default those recorded for the linux
   x64 archive. */
const fakeFetch = (said = { sha256: LINUX.sha256, bytes: LINUX.size }, calls = []) => async (url, file, { onProgress } = {}) => {
  calls.push(url);
  fs.writeFileSync(file, 'archive bytes');
  if (onProgress) { onProgress(Math.floor(said.bytes / 2)); onProgress(said.bytes); }
  return said;
};
/* Stands in for extract(): puts an executable called `name` (opencode by default) into the folder. */
const fakeUnpack = (name = 'opencode', calls = []) => async (archive, dir, opts) => {
  calls.push({ archive, dir, opts });
  fs.writeFileSync(path.join(dir, name), '#!/bin/sh\necho 2.4.1\n', { mode: 0o644 });
  return true;
};
const leftovers = (root) => fs.readdirSync(dl.folder(root)).filter((n) => n.startsWith('.'));

test('the archive for each platform: baseline on x64, musl where Linux has no glibc, none elsewhere', () => {
  const names = {
    'darwin arm64': 'opencode-darwin-arm64.zip',
    'darwin x64': 'opencode-darwin-x64-baseline.zip',
    'linux x64': 'opencode-linux-x64-baseline.tar.gz',
    'linux arm64': 'opencode-linux-arm64.tar.gz',
    'win32 x64': 'opencode-windows-x64-baseline.zip',
    'win32 arm64': 'opencode-windows-arm64.zip',
  };
  for (const [k, name] of Object.entries(names)) {
    const [platform, arch] = k.split(' ');
    const a = dl.asset(platform, arch, false);
    assert.equal(a.name, name, k);
    assert.equal(a.url, `https://github.com/anomalyco/opencode/releases/download/v2.4.1/${name}`);
    assert.equal(a.kind, name.endsWith('.tar.gz') ? 'tar.gz' : 'zip');
    assert.match(a.sha256, /^[0-9a-f]{64}$/);
    assert.ok(a.size > 100e6 && a.size < 140e6, `${k}: ${a.size}`);
    assert.equal(dl.available(platform, arch), true);
  }
  assert.equal(dl.asset('linux', 'x64', true).name, 'opencode-linux-x64-baseline-musl.tar.gz');
  assert.equal(dl.asset('linux', 'arm64', true).name, 'opencode-linux-arm64-musl.tar.gz');
  assert.equal(dl.asset('darwin', 'arm64', true).name, 'opencode-darwin-arm64.zip', 'musl changes nothing outside Linux');
  assert.equal(dl.asset('win32', 'x64', true).name, 'opencode-windows-x64-baseline.zip');
  for (const [platform, arch] of [['win32', 'ia32'], ['linux', 'ia32'], ['linux', 'arm'], ['freebsd', 'x64'], ['darwin', 'ppc64']]) {
    assert.equal(dl.asset(platform, arch, false), null, `${platform} ${arch}`);
    assert.equal(dl.available(platform, arch), false);
  }
  assert.equal(LINUX.size, 130647866);
  assert.equal(LINUX.sha256, '9ddd18e3faf64eaeccf6a0fcbc96a5c7a14520ae5fd5b61e5be51d894f478b47');
});

test('musl is detected from Node\'s report: its header has no glibcVersionRuntime', () => {
  assert.equal(dl.isMusl({ getReport: () => ({ header: { glibcVersionRuntime: '2.26' } }) }), false);
  assert.equal(dl.isMusl({ getReport: () => ({ header: {} }) }), true);
  assert.equal(dl.isMusl({ getReport: () => { throw new Error('no report'); } }), false);
  assert.equal(dl.isMusl(null), false);
});

test('each platform and processor has a folder of its own, <root>/opencode/2.4.1-<platform>-<arch>[-musl], with opencode.exe on Windows', () => {
  assert.equal(dl.home('/r', 'linux', 'x64', false), path.join('/r', 'opencode', '2.4.1-linux-x64'));
  assert.equal(dl.home('/r', 'linux', 'arm64', true), path.join('/r', 'opencode', '2.4.1-linux-arm64-musl'));
  assert.equal(dl.home('/r', 'darwin', 'arm64', true), path.join('/r', 'opencode', '2.4.1-darwin-arm64'), 'musl names only a Linux');
  assert.equal(dl.executable('/r', 'linux', 'x64', false), path.join('/r', 'opencode', '2.4.1-linux-x64', 'opencode'));
  assert.equal(dl.executable('/r', 'win32', 'arm64'), path.join('/r', 'opencode', '2.4.1-win32-arm64', 'opencode.exe'));
  assert.equal(dl.namesBuild(dl.executable('/r', 'linux', 'x64', false)), true);
  assert.equal(dl.namesBuild(path.join('/r', 'opencode', '2.4.1', 'opencode')), false, 'the folder earlier builds unpacked into names no machine');
  assert.equal(dl.namesBuild(dl.oldExecutable('/h', 'linux')), false, 'nor does OpenCode Agent Plus\'s');
});

test('findOpenCode tries the downloaded OpenCode last', () => {
  const home = '/home/u';
  const env = { PATH: ['/usr/bin', '/opt/tools'].join(path.delimiter) };
  const downloaded = '/data/opencode/2.4.1/opencode';
  const version = (p) => ({ major: 2, minor: 4, patch: 1, text: p === downloaded ? '2.4.1' : '2.9.0' });
  const has = (set) => (p) => set.includes(p);
  const find = (set, more = {}) => findOpenCode({ env, home, platform: 'linux', arch: 'x64', downloaded, isExecutable: has(set), readVersion: version, ...more });
  /* Built with path.join, since on Windows the paths findOpenCode returns have backslashes. */
  const [tools, installer, mine] = [path.join('/opt/tools', 'opencode'), path.join(home, '.opencode', 'bin', 'opencode'), path.join(home, 'x', 'opencode')];
  assert.equal(find([downloaded, tools]).path, tools, 'PATH first');
  assert.equal(find([downloaded, installer]).path, installer, 'the installer folders next');
  assert.equal(find([downloaded, mine], { configured: '~/x/opencode' }).path, mine, 'the setting comes first');
  const r = find([downloaded]);
  assert.equal(r.path, downloaded);
  assert.equal(r.version.text, '2.4.1');
  assert.throws(() => find([downloaded], { configured: '/nope/opencode' }),
    (e) => e instanceof OpenCodeError && e.code === 'configuredNotFound' && e.message.includes('/nope/opencode') && !e.message.includes(DOWNLOAD_HINT),
    'a configured path that is not there does not fall back to the download');
});

test('OpenCode Agent Plus\'s download of the same version is <home>/.opencode-agent-plus/opencode/2.4.1/opencode, and comes after this extension\'s', () => {
  assert.equal(dl.oldExecutable('/h', 'linux'), path.join('/h', '.opencode-agent-plus', 'opencode', '2.4.1', 'opencode'));
  assert.equal(dl.oldExecutable('/h', 'win32'), path.join('/h', '.opencode-agent-plus', 'opencode', '2.4.1', 'opencode.exe'));
  /* This machine's own folder, then the one earlier builds of this extension unpacked into, then OpenCode Agent Plus's. */
  assert.deepEqual(dl.executables('/h', 'linux', '/r', {}, { arch: 'arm64', musl: false }),
    [path.join('/r', 'opencode', '2.4.1-linux-arm64', 'opencode'), path.join('/r', 'opencode', '2.4.1', 'opencode'), dl.oldExecutable('/h', 'linux', {})]);
  /* OPENCODE_AGENT_PLUS_HOME moved all of OpenCode Agent Plus's folder, its downloads with it. */
  const env = { OPENCODE_AGENT_PLUS_HOME: '/data/ocp' };
  assert.equal(dl.oldRoot('/h', env), '/data/ocp');
  assert.equal(dl.oldExecutable('/h', 'linux', env), path.join('/data/ocp', 'opencode', '2.4.1', 'opencode'));
  assert.deepEqual(dl.executables('/h', 'linux', '/r', env)[2], path.join('/data/ocp', 'opencode', '2.4.1', 'opencode'));
  assert.equal(dl.oldRoot('/h', { OPENCODE_AGENT_PLUS_HOME: '' }), path.join('/h', '.opencode-agent-plus'), 'an empty variable is not set');
});

test('findOpenCode uses OpenCode Agent Plus\'s download where this extension has none of its own, and asks for no download', () => {
  const home = '/home/u';
  const env = { PATH: ['/usr/bin', '/opt/tools'].join(path.delimiter) };
  const ours = dl.executable('/data', 'linux');
  const theirs = dl.oldExecutable(home, 'linux');
  const tools = path.join('/opt/tools', 'opencode');
  const version = (p) => (p === tools ? { major: 1, minor: 2, patch: 0, text: '1.2.0' } : { major: 2, minor: 4, patch: 1, text: '2.4.1' });
  const find = (set) => findOpenCode({ env, home, platform: 'linux', arch: 'x64', downloaded: [ours, theirs], isExecutable: (p) => set.includes(p), readVersion: version });
  const r = find([theirs]);
  assert.deepEqual([r.path, r.version.text], [theirs, '2.4.1'], 'the one OpenCode Agent Plus downloaded, with no notFound for the download offer');
  assert.equal(find([ours, theirs]).path, ours, 'this extension\'s own download first');
  assert.equal(find([theirs, tools]).path, theirs, 'in place of a copy on PATH too old for the conversation list');
  /* By default the old one is looked for in the home folder given. */
  const d = findOpenCode({ env: { PATH: '' }, home, platform: 'linux', arch: 'x64', isExecutable: (p) => p === theirs, readVersion: version });
  assert.equal(d.path, theirs);
});

test('on a home folder machines of two processors share, a downloaded copy in a folder that names no machine is used only where it gives its version', () => {
  const home = '/home/u';
  const mine = dl.executable('/data', 'linux', 'x64', false);
  const unnamed = path.join('/data', 'opencode', '2.4.1', 'opencode');
  const theirs = dl.oldExecutable(home, 'linux', {});
  const runsHere = new Set([theirs]);
  const version = (p) => (runsHere.has(p) ? { major: 2, minor: 4, patch: 1, text: '2.4.1' } : null);
  const find = (set) => findOpenCode({ env: { PATH: '' }, home, platform: 'linux', arch: 'x64', downloaded: [mine, unnamed, theirs],
    isExecutable: (p) => set.includes(p), readVersion: version });
  assert.equal(find([unnamed, theirs]).path, theirs, 'a copy an earlier build put there that does not run on this processor is passed over');
  runsHere.add(unnamed);
  assert.equal(find([unnamed, theirs]).path, unnamed, 'and used where it runs');
  assert.equal(find([mine, unnamed]).path, mine, 'this machine\'s own folder comes first, with or without a version');
});

test('findOpenCode\'s notFound points to the download button where there is an archive for the machine', () => {
  const opts = { env: { PATH: '' }, home: '/h', downloaded: '/d/opencode', isExecutable: () => false, readVersion: () => null };
  assert.throws(() => findOpenCode({ ...opts, platform: 'linux', arch: 'x64' }),
    (e) => e.code === 'notFound' && e.message.endsWith(DOWNLOAD_HINT) && /opencode\.ai\/v2\/install/.test(e.message));
  assert.match(DOWNLOAD_HINT, /^Or download OpenCode 2\.4\.1 with the Download OpenCode button in the OpenCode note of the Conversations sidebar\.$/);
  assert.ok(!/Command Palette/.test(DOWNLOAD_HINT), 'the download command is not in the Command Palette');
  assert.throws(() => findOpenCode({ ...opts, platform: 'win32', arch: 'ia32' }), (e) => e.code === 'notFound' && !e.message.includes(DOWNLOAD_HINT));
  /* By default this extension's download is looked for under AGENT_TOWER_CHAT_HOME, and OpenCode Agent Plus's in the home
     folder after it. */
  const saved = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = '/agent-home';
  try {
    const seen = [];
    assert.throws(() => findOpenCode({ env: { PATH: '' }, home: '/h', platform: 'linux', isExecutable: (p) => { seen.push(p); return false; }, readVersion: () => null }));
    assert.deepEqual(seen.slice(-2), [path.join('/agent-home', 'opencode', '2.4.1', 'opencode'), path.join('/h', '.opencode-agent-plus', 'opencode', '2.4.1', 'opencode')],
      'the two downloaded copies are the last paths tried');
  } finally {
    if (saved === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = saved;
  }
});

test('a download that matches is unpacked and moved into place, and the archive is removed', async (t) => {
  const root = tmpRoot(t);
  const fetched = [];
  const unpacked = [];
  const progress = [];
  const steps = [];
  const r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch(undefined, fetched), unpack: fakeUnpack('opencode', unpacked),
    onProgress: (n, total) => progress.push([n, total]), onStep: (s) => steps.push(s) });
  assert.equal(r.ok, true, r.said);
  assert.equal(r.path, dl.executable(root, 'linux', 'x64', false));
  assert.deepEqual(fetched, [LINUX.url]);
  assert.equal(unpacked[0].opts.kind, 'tar.gz');
  assert.ok(unpacked[0].archive.endsWith('.tar.gz'), unpacked[0].archive);
  assert.deepEqual(progress, [[Math.floor(LINUX.size / 2), LINUX.size], [LINUX.size, LINUX.size]]);
  assert.deepEqual(steps, ['Unpacking']);
  assert.deepEqual(fs.readdirSync(dl.folder(root)), ['2.4.1-linux-x64']);
  assert.deepEqual(fs.readdirSync(dl.home(root, 'linux', 'x64', false)), ['opencode']);
  if (process.platform !== 'win32') fs.accessSync(r.path, fs.constants.X_OK);
  const again = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: () => { throw new Error('not fetched again'); } });
  assert.deepEqual([again.ok, again.already], [true, true]);
});

test('a download whose SHA-256 or size does not match is deleted, with nothing unpacked', async (t) => {
  const root = tmpRoot(t);
  let unpacked = 0;
  const unpack = async () => { unpacked++; return true; };
  let r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch({ sha256: sha(Buffer.from('other')), bytes: LINUX.size }), unpack });
  assert.equal(r.ok, false);
  assert.match(r.said, /^opencode-linux-x64-baseline\.tar\.gz did not match its recorded size and SHA-256 and was deleted\.$/);
  r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch({ sha256: LINUX.sha256, bytes: LINUX.size - 1 }), unpack });
  assert.equal(r.ok, false);
  assert.equal(unpacked, 0);
  assert.deepEqual(fs.readdirSync(dl.folder(root)), [], 'no archive, no folder');
});

test('a failed unpack, or an archive without the executable, leaves nothing behind', async (t) => {
  const root = tmpRoot(t);
  let r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch(), unpack: async () => false });
  assert.deepEqual([r.ok, r.said], [false, 'Unpacking opencode-linux-x64-baseline.tar.gz failed.']);
  r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch(), unpack: fakeUnpack('something-else') });
  assert.deepEqual([r.ok, r.said], [false, 'opencode-linux-x64-baseline.tar.gz had no opencode in it.']);
  r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: async () => { throw new Error('ECONNRESET'); } });
  assert.deepEqual([r.ok, r.said], [false, 'ECONNRESET']);
  assert.deepEqual(fs.readdirSync(dl.folder(root)), []);
});

test('cancelling stops the download and removes the part already written', async (t) => {
  const root = tmpRoot(t);
  const stop = new AbortController();
  let partial = '';
  const fetch = (url, file, { signal }) => new Promise((resolve, reject) => {
    fs.writeFileSync(file, 'half');
    partial = file;
    signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); });
    setTimeout(() => stop.abort(), 10);
  });
  const r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, signal: stop.signal, fetch, unpack: fakeUnpack() });
  assert.deepEqual([r.ok, r.cancelled], [false, true]);
  assert.equal(r.said, 'The download of OpenCode 2.4.1 was cancelled.');
  assert.ok(partial && !fs.existsSync(partial));
  assert.deepEqual(fs.readdirSync(dl.folder(root)), []);
  /* Cancelled after the bytes arrived but before they were used: also nothing kept. */
  const late = new AbortController();
  const r2 = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, signal: late.signal,
    fetch: async (...a) => { const got = await fakeFetch()(...a); late.abort(); return got; }, unpack: fakeUnpack() });
  assert.equal(r2.cancelled, true);
  assert.deepEqual(fs.readdirSync(dl.folder(root)), []);
});

test('when another window put it in place first, that copy is kept and ours is removed', async (t) => {
  const root = tmpRoot(t);
  const unpack = async (archive, dir) => {
    fs.writeFileSync(path.join(dir, 'opencode'), 'ours', { mode: 0o755 });
    fs.mkdirSync(dl.home(root, 'linux', 'x64', false), { recursive: true });
    fs.writeFileSync(dl.executable(root, 'linux', 'x64', false), 'theirs', { mode: 0o755 });
    return true;
  };
  const r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, fetch: fakeFetch(), unpack });
  assert.deepEqual([r.ok, r.already], [true, true]);
  assert.equal(fs.readFileSync(r.path, 'utf8'), 'theirs');
  assert.deepEqual(fs.readdirSync(dl.folder(root)), ['2.4.1-linux-x64']);
});

test('two machines of different processors sharing the home folder each download and use their own build', async (t) => {
  const root = tmpRoot(t);
  const fetched = [];
  const ARM = dl.asset('linux', 'arm64', false);
  const x = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, machine: 'linux-x64box-1', fetch: fakeFetch(undefined, fetched), unpack: fakeUnpack() });
  const a = await dl.download({ root, platform: 'linux', arch: 'arm64', musl: false, machine: 'linux-armbox-1',
    fetch: fakeFetch({ sha256: ARM.sha256, bytes: ARM.size }, fetched), unpack: fakeUnpack() });
  assert.deepEqual([x.ok, a.ok, !!a.already], [true, true, false], 'the second machine does not take the first one\'s build for its own');
  assert.deepEqual([x.path, a.path], [dl.executable(root, 'linux', 'x64', false), dl.executable(root, 'linux', 'arm64', false)]);
  assert.deepEqual(fetched, [LINUX.url, ARM.url]);
  assert.deepEqual(fs.readdirSync(dl.folder(root)).sort(), ['2.4.1-linux-arm64', '2.4.1-linux-x64']);
});

test('a download\'s temporary files are named for its machine, in a form the sweep of earlier builds does not take for its own', async (t) => {
  const root = tmpRoot(t);
  let seen = '';
  const fetch = async (url, file, o) => { seen = path.basename(file); return fakeFetch()(url, file, o); };
  const r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, machine: 'linux-here_1.x', fetch, unpack: fakeUnpack() });
  assert.equal(r.ok, true);
  assert.match(seen, new RegExp(`^\\.2\\.4\\.1-linux-x64\\.${process.pid}\\.linux-here_1\\.x\\.[0-9a-f]{8}\\.tar\\.gz$`));
  /* An earlier build removes .2.4.1.<pid>.… once no process here has that pid, which on another machine is any. */
  assert.doesNotMatch(seen, /^\.2\.4\.1\.(\d+)\./);
});

test('the sweep removes this machine\'s leftovers by their process, and another machine\'s, or ones that name no machine, only once untouched for a day', async (t) => {
  const root = tmpRoot(t);
  const dir = dl.folder(root);
  fs.mkdirSync(dir, { recursive: true });
  const HERE = 'linux-aaaaaaaa-4026531836', THERE = 'linux-bbbbbbbb-4026531836';
  const longAgo = (Date.now() - 2 * 24 * 3600e3) / 1000;
  const put = (n, aged = false) => {
    const p = path.join(dir, n);
    if (n.endsWith('.unpack')) {
      fs.mkdirSync(p);
      fs.writeFileSync(path.join(p, 'opencode'), 'x');
      if (aged) fs.utimesSync(path.join(p, 'opencode'), longAgo, longAgo);
    } else fs.writeFileSync(p, 'x');
    if (aged) fs.utimesSync(p, longAgo, longAgo);
    return n;
  };
  put(`.2.4.1-linux-x64.999001.${HERE}.aaaaaaaa.tar.gz`);
  put(`.2.4.1-linux-x64.999001.${HERE}.aaaaaaaa.unpack`);
  const hereLive = put(`.2.4.1-linux-x64.999002.${HERE}.bbbbbbbb.tar.gz`);
  const there = put(`.2.4.1-linux-arm64.999001.${THERE}.cccccccc.tar.gz`);
  put(`.2.4.1-linux-arm64.999003.${THERE}.dddddddd.unpack`, true);
  const unnamed = put('.2.4.1.999001.eeeeeeee.tar.gz');
  put('.2.4.1.999004.ffffffff.tar.gz', true);
  const otherVersion = put('.2.4.0.999001.cc.tar.gz', true);
  put('notes.txt');
  dl.sweep(dir, (pid) => pid === 999002, { machine: HERE });
  assert.deepEqual(fs.readdirSync(dir).sort(), [hereLive, there, unnamed, otherVersion, 'notes.txt'].sort(),
    'this machine\'s leftovers of a gone process go, its running download stays; another machine\'s, and an earlier build\'s, which name no machine, stay until a day old');
  const r = await dl.download({ root, platform: 'linux', arch: 'x64', musl: false, machine: HERE, fetch: fakeFetch(), unpack: fakeUnpack(), isAlive: () => false });
  assert.equal(r.ok, true);
  assert.deepEqual(leftovers(root).sort(), [there, unnamed, otherVersion].sort(), 'the download sweeps first, as its machine, and leaves the leftovers of another version alone');
});

test('no archive for the machine: nothing is fetched', async (t) => {
  const root = tmpRoot(t);
  const r = await dl.download({ root, platform: 'win32', arch: 'ia32', fetch: () => { throw new Error('fetched'); } });
  assert.deepEqual(r, { ok: false, said: 'OpenCode 2.4.1 is not published for win32 ia32.' });
  assert.equal(fs.existsSync(dl.folder(root)), false);
});

/* A stand-in for https.get: `routes` maps a URL to { status, location } or { status: 200, chunks }. */
function fakeGet(routes, seen = []) {
  return (url, options, cb) => {
    seen.push({ url, agent: options.headers['User-Agent'] });
    const req = new EventEmitter();
    req.setTimeout = () => req;
    req.destroy = (e) => { setImmediate(() => req.emit('error', e)); };
    const r = routes[url];
    setImmediate(() => {
      if (!r) { req.emit('error', new Error(`no route ${url}`)); return; }
      let i = 0;
      const res = new Readable({ read() {
        if (r.stall && i >= r.chunks.length - 1) return;
        this.push(i < (r.chunks || []).length ? Buffer.from(r.chunks[i++]) : null);
      } });
      res.statusCode = r.status;
      res.headers = r.location ? { location: r.location } : {};
      if (options.signal) options.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; res.destroy(e); req.emit('error', e); });
      cb(res);
    });
    return req;
  };
}

test('fetchFile follows the redirect, hashes what it writes and reports each chunk', async (t) => {
  const root = tmpRoot(t);
  const file = path.join(root, 'a.tar.gz');
  const seen = [];
  const get = fakeGet({
    'https://github.com/x/a.tar.gz': { status: 302, location: 'https://objects.example/a?sig=1' },
    'https://objects.example/a?sig=1': { status: 200, chunks: ['abc', 'def', 'gh'] },
  }, seen);
  const progress = [];
  const r = await dl.fetchFile('https://github.com/x/a.tar.gz', file, { get, userAgent: 'agent-tower-chat', onProgress: (n) => progress.push(n) });
  assert.deepEqual(r, { sha256: sha(Buffer.from('abcdefgh')), bytes: 8 });
  assert.equal(fs.readFileSync(file, 'utf8'), 'abcdefgh');
  assert.deepEqual(progress, [3, 6, 8]);
  assert.deepEqual(seen.map((s) => s.url), ['https://github.com/x/a.tar.gz', 'https://objects.example/a?sig=1']);
  assert.ok(seen.every((s) => s.agent === 'agent-tower-chat'));
  await assert.rejects(dl.fetchFile('https://github.com/x/b', file, { get: fakeGet({ 'https://github.com/x/b': { status: 404 } }) }), /answered 404/);
  const loop = fakeGet({ 'https://l/1': { status: 302, location: 'https://l/1' } });
  await assert.rejects(dl.fetchFile('https://l/1', file, { get: loop }), /answered 302/, 'redirects stop after five hops');
});

test('fetchFile stops when cancelled, with the file closed so it can be removed', async (t) => {
  const root = tmpRoot(t);
  const file = path.join(root, 'a.tar.gz');
  const stop = new AbortController();
  const get = fakeGet({ 'https://g/a': { status: 200, chunks: ['abc', 'def', 'never'], stall: true } });
  const going = dl.fetchFile('https://g/a', file, { get, signal: stop.signal, onProgress: (n) => { if (n === 6) stop.abort(); } });
  await assert.rejects(going, (e) => e.name === 'AbortError');
  fs.rmSync(file);
  await assert.rejects(dl.fetchFile('https://g/a', file, { get, signal: stop.signal }), (e) => e.name === 'AbortError', 'already cancelled');
  assert.equal(fs.existsSync(file), false);
});

test('extract runs tar for tar.gz, ditto then unzip on macOS, and tar.exe on Windows', async () => {
  const ran = [];
  const run = (fail) => (bin, args, opts, cb) => { ran.push([path.basename(bin), ...args]); setImmediate(() => cb(fail.includes(path.basename(bin)) ? new Error('no') : null)); };
  assert.equal(await dl.extract('/a.tar.gz', '/d', { kind: 'tar.gz', platform: 'linux', run: run([]) }), true);
  assert.deepEqual(ran.pop(), ['tar', '-xzf', '/a.tar.gz', '-C', '/d']);
  assert.equal(await dl.extract('/a.zip', '/d', { kind: 'zip', platform: 'darwin', run: run(['ditto']) }), true);
  assert.deepEqual(ran.splice(0), [['ditto', '-x', '-k', '/a.zip', '/d'], ['unzip', '-q', '-o', '/a.zip', '-d', '/d']]);
  assert.equal(await dl.extract('C:\\a.zip', 'C:\\d', { kind: 'zip', platform: 'win32', run: run([]) }), true);
  assert.deepEqual(ran.splice(0).map((r) => r.slice(1)), [['-xf', 'C:\\a.zip', '-C', 'C:\\d']]);
  assert.equal(await dl.extract('/a.tar.gz', '/d', { kind: 'tar.gz', platform: 'linux', run: run(['tar']) }), false);
});

test('after notFound the same backend object finds OpenCode on its next start', async (t) => {
  const root = tmpRoot(t);
  let there = false;
  const starter = fakeStarter('v2-run.jsonl', []);
  const finds = [];
  const oc = createOpenCode({ root, idleStopMs: 0, startAcp: starter.start, findOpenCode: (o) => {
    finds.push(o);
    if (!there) throw new OpenCodeError('notFound', 'OpenCode was not found.');
    return { path: dl.executable(root, 'linux'), version: { major: 2, minor: 4, patch: 1, text: '2.4.1' } };
  } });
  t.after(() => oc.dispose());
  await assert.rejects(oc.createSession('/work/project'), (e) => e.code === 'notFound');
  await assert.rejects(oc.listSessions(), (e) => e.code === 'notFound');
  assert.equal(oc.canRename(), false);
  there = true;
  assert.equal(oc.canRename(), true);
  assert.equal(oc.detect().path, dl.executable(root, 'linux'));
  const s = await oc.createSession('/work/project');
  assert.ok(s.id);
  assert.equal(oc.info().path, dl.executable(root, 'linux'));
  assert.ok(finds.length >= 4);
});
