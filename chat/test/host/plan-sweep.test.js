// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sweep of Agent Tower's Codex plan folder for conversations that no longer exist (src/host/plan-sweep.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createPlanSweep, sweep, liveThreads, SETTLED_MS, STALE_MS, OWN_FOLDER } = require('../../src/host/plan-sweep');

const LIVE = '01a20000-0000-7000-8000-00000000aaaa';
const GONE = '01a20000-0000-7000-8000-00000000bbbb';
const FRESH = '01a20000-0000-7000-8000-00000000cccc';
const ARCHIVED = '01a20000-0000-7000-8000-00000000dddd';
const NOW = Date.UTC(2026, 11, 14, 12);

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'na-plan-sweep-'));
  const home = path.join(root, '.codex');
  const dir = path.join(home, 'plugins', 'data', OWN_FOLDER);
  fs.mkdirSync(path.join(dir, 'closed'), { recursive: true });
  fs.mkdirSync(path.join(home, 'sessions', '2026', '12', '01'), { recursive: true });
  fs.mkdirSync(path.join(home, 'archived_sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, 'sessions', '2026', '12', '01', `rollout-2026-12-01T10-00-00-${LIVE}.jsonl`), '');
  fs.writeFileSync(path.join(home, 'archived_sessions', `rollout-2026-11-01T10-00-00-${ARCHIVED}.jsonl.zst`), '');
  const old = (NOW - SETTLED_MS - 60000) / 1000;
  const put = (name, mtime = old) => { const f = path.join(dir, name); fs.writeFileSync(f, '{}'); fs.utimesSync(f, mtime, mtime); return f; };
  for (const id of [LIVE, GONE, ARCHIVED]) for (const s of ['.json', '.reply.json', '.model.json', '.tz', '.wakeup']) put(`${id}${s}`);
  put(path.join('closed', `${GONE}.json`));
  put(`${FRESH}.json`, (NOW - 60000) / 1000);
  put('config.json');
  put('notes-of-mine.txt');
  fs.mkdirSync(path.join(dir, `${GONE}.json.lock`));
  fs.utimesSync(path.join(dir, `${GONE}.json.lock`), (NOW - STALE_MS - 60000) / 1000, (NOW - STALE_MS - 60000) / 1000);
  put(`${LIVE}.json.4242.tmp`, (NOW - STALE_MS - 60000) / 1000);
  return { root, home, dir };
}
const left = (dir) => fs.readdirSync(dir).concat(fs.readdirSync(path.join(dir, 'closed')).map((n) => `closed/${n}`)).sort();

test('a gone conversation\'s plan and the files beside it go; a live, archived or recently written one stays, and other files are left alone', (t) => {
  const s = setup();
  t.after(() => fs.rmSync(s.root, { recursive: true, force: true }));
  assert.deepEqual([...liveThreads(s.home)].sort(), [LIVE, ARCHIVED].sort());
  const r = sweep({ dir: s.dir, home: s.home, now: NOW });
  assert.equal(r.deleted, 6, 'its plan, four files beside it and its closed rows');
  assert.equal(r.cleared, 2, 'the abandoned lock folder and temporary file');
  const names = left(s.dir);
  assert.equal(names.some((n) => n.includes(GONE)), false);
  for (const id of [LIVE, ARCHIVED]) assert.ok(names.includes(`${id}.json`) && names.includes(`${id}.reply.json`), id);
  assert.ok(names.includes(`${FRESH}.json`), 'a plan written within a week stays, whatever the rollouts say');
  assert.ok(names.includes('config.json') && names.includes('notes-of-mine.txt'), 'files of no conversation stay');
});

test('nothing is taken as gone when a rollout folder cannot be read, and Codex Plus\'s folder is not swept', (t) => {
  const s = setup();
  t.after(() => { try { fs.chmodSync(path.join(s.home, 'sessions', '2026'), 0o755); } catch (_) { /* gone */ } fs.rmSync(s.root, { recursive: true, force: true }); });
  if (process.getuid && process.getuid() !== 0) {
    fs.chmodSync(path.join(s.home, 'sessions', '2026'), 0o000);
    const r = sweep({ dir: s.dir, home: s.home, now: NOW });
    assert.deepEqual([r.deleted, /could not all be read/.test(r.why)], [0, true]);
    assert.ok(left(s.dir).includes(`${GONE}.json`));
    fs.chmodSync(path.join(s.home, 'sessions', '2026'), 0o755);
  }
  const other = path.join(s.home, 'plugins', 'data', 'agent-work-plan-codex-plus');
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, `${GONE}.json`), '{}');
  assert.equal(sweep({ dir: other, home: s.home, now: NOW + SETTLED_MS * 2 }).deleted, 0);
  assert.ok(fs.existsSync(path.join(other, `${GONE}.json`)));
});

test('the window sweeps once, a while after it starts, and only in a trusted workspace', async (t) => {
  const s = setup();
  t.after(() => fs.rmSync(s.root, { recursive: true, force: true }));
  const lines = [];
  let trusted = false;
  const sw = createPlanSweep({ planDir: () => s.dir, codexHome: () => s.home, trusted: () => trusted, log: (l) => lines.push(l), delayMs: 20, now: () => NOW });
  sw.start();
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(left(s.dir).includes(`${GONE}.json`), 'not in Restricted Mode');
  trusted = true;
  assert.equal(sw.run().deleted, 6);
  assert.match(lines.pop(), /^Codex plan cleanup: removed 6 file\(s\) of conversations that no longer exist, and 2 abandoned lock or temporary file\(s\)$/);
  sw.dispose();
});
