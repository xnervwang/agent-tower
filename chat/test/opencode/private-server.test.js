// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/opencode/private-server.js against fake-serve.js: the server it starts listens on 127.0.0.1 and takes only its
 * password, started() waits for the folder's plugins, one that exits before it listens is started once more, and
 * withServer() resolves once the server has exited.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ps = require('../../src/opencode/private-server');

const FAKE = path.join(__dirname, 'fake-serve.js');

function setup(t, extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-private-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data.json');
  const log = path.join(root, 'serve.jsonl');
  fs.writeFileSync(data, JSON.stringify({ projectID: 'p', rules: [], skills: [{ id: 's', name: 's', path: '/x/SKILL.md', content: '' }], config: [] }));
  const spawn = (bin, args, opts) => childProcess.spawn(process.execPath, [FAKE, ...args], opts);
  const env = { PATH: process.env.PATH, FAKE_SERVE_DATA: data, FAKE_SERVE_LOG: log, ...extra(root) };
  const lines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { root, env, spawn, lines };
}

test('a server on 127.0.0.1 that takes only its password; started() names the folder and waits for its plugins', async (t) => {
  const { env, spawn, lines } = setup(t, () => ({}));
  const got = await ps.withServer({ bin: 'opencode', env, cwd: os.tmpdir(), spawn }, async (s) => {
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const anon = await ps.httpRequest(`${s.url}/api/skill`);
    assert.equal(anon.status, 401);
    const before = await s.get(`/api/skill?${ps.location('/w/p')}`);
    const started = await s.started('/w/q');
    const after = await s.get(`/api/skill?${ps.location('/w/q')}`);
    return { before: before.data.length, started, after: after.data.length };
  });
  assert.deepEqual(got, { before: 0, started: true, after: 1 }, 'a folder\'s skills come once its plugins have started');
  assert.ok(lines().some((x) => x.path === '/api/location' && x.dir === '/w/q'), 'started() names the folder');
  assert.ok(lines().some((x) => x.stdin === 'closed'), 'withServer resolves once the server has exited');
});

test('a server that exits before it listens is started once more', async (t) => {
  const { env, spawn, lines } = setup(t, (root) => ({ FAKE_SERVE_FAIL_ONCE: path.join(root, 'failed-once') }));
  const url = await ps.withServer({ bin: 'opencode', env, cwd: os.tmpdir(), spawn, retryMs: 50 }, async (s) => s.url);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(lines().filter((x) => x.argv).length, 1, 'the second start listened');
});

test('one that exits twice before it listens is an error that says what it printed', async (t) => {
  const { env, spawn } = setup(t, () => ({}));
  const never = (bin, args, opts) => childProcess.spawn(process.execPath, ['-e', 'process.stderr.write("SQLiteError: database is locked"); process.exit(1)'], opts);
  await assert.rejects(ps.withServer({ bin: 'opencode', env, cwd: os.tmpdir(), spawn: never, retryMs: 50 }, async () => 'x'),
    (e) => /exited \(1\): SQLiteError: database is locked/.test(e.message));
  void spawn;
});
