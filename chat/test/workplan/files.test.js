// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const workplan = require('../../src/workplan');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'na-wpfiles-'));
const SID = 'ses_df3c20000ffeFakeSession016';
const OTHER = 'ses_df3c20000ffeFakeSession017';

test("removePlan deletes a conversation's plan, its side files and closed rows, and leaves other conversations' files alone", () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'closed'));
  const mine = ['.json', '.injected', '.turn', '.settled', '.nudged', '.briefed', '.compacted', '.model.json'].map((s) => `${SID}${s}`);
  for (const n of mine) fs.writeFileSync(path.join(dir, n), '{}');
  fs.writeFileSync(path.join(dir, 'closed', `${SID}.json`), '{}');
  const kept = [`${OTHER}.json`, `${OTHER}.injected`, 'config.json', `${SID}.json.bak`, `${SID}x.json`];
  for (const n of kept) fs.writeFileSync(path.join(dir, n), '{}');
  fs.writeFileSync(path.join(dir, 'closed', `${OTHER}.json`), '{}');

  const gone = workplan.removePlan(SID, dir);
  assert.deepEqual(gone.slice().sort(), mine.concat(path.join('closed', `${SID}.json`)).sort());
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n !== 'closed').sort(), kept.slice().sort());
  assert.deepEqual(fs.readdirSync(path.join(dir, 'closed')), [`${OTHER}.json`]);
  assert.deepEqual(workplan.removePlan(SID, dir), [], 'a second call finds nothing');
});

test('removePlan touches nothing for an id that is not OpenCode\'s shape', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '..json'), '{}');
  fs.writeFileSync(path.join(dir, 'config.json'), '{}');
  for (const id of ['', '.', '..', '../x', 'config', '3f2b6c1e-0000-4000-8000-00000000000a', undefined, null, 42]) {
    assert.deepEqual(workplan.removePlan(id, dir), []);
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), ['..json', 'config.json']);
});

test("removeThreadPlan deletes a Codex conversation's plan, the files Codex's plugin keeps beside it and its empty lock folders", () => {
  const dir = tmp();
  const THREAD = '3f2b6c1e-0000-4000-8000-00000000000a';
  const OTHER_THREAD = '3f2b6c1e-0000-4000-8000-00000000000b';
  for (const d of ['closed', 'stewards-told']) fs.mkdirSync(path.join(dir, d));
  const mine = ['.json', '.turn', '.wakeup', '.woke', '.model.json', '.model-pending.json', '.title.json', '.reply.json'].map((s) => `${THREAD}${s}`)
    .concat(path.join('closed', `${THREAD}.json`), path.join('stewards-told', `${THREAD}.json`));
  for (const n of mine) fs.writeFileSync(path.join(dir, n), '{}');
  fs.mkdirSync(path.join(dir, `${THREAD}.json.lock`));
  fs.mkdirSync(path.join(dir, `${THREAD}.wakeup.lock`));
  fs.writeFileSync(path.join(dir, `${THREAD}.wakeup.lock`, 'owner'), 'x');
  const kept = [`${OTHER_THREAD}.json`, `${OTHER_THREAD}.wakeup`, 'config.json', `${THREAD}.json.bak`, `${SID}.json`];
  for (const n of kept) fs.writeFileSync(path.join(dir, n), '{}');
  fs.mkdirSync(path.join(dir, `${OTHER_THREAD}.json.lock`));

  const gone = workplan.removeThreadPlan(THREAD, dir);
  assert.deepEqual(gone.slice().sort(), mine.concat(`${THREAD}.json.lock`).sort());
  assert.ok(fs.existsSync(path.join(dir, `${THREAD}.wakeup.lock`, 'owner')), 'a lock folder with something in it is left');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => !['closed', 'stewards-told'].includes(n)).sort(),
    kept.concat(`${OTHER_THREAD}.json.lock`, `${THREAD}.wakeup.lock`).sort());
  assert.deepEqual(workplan.removeThreadPlan(THREAD, dir), [], 'a second call finds nothing');
  for (const [id, d] of [[SID, dir], ['../x', dir], [OTHER_THREAD, ''], [OTHER_THREAD, undefined], [undefined, dir]]) {
    assert.deepEqual(workplan.removeThreadPlan(id, d), [], `${id} in ${d}`);
  }
  assert.ok(fs.existsSync(path.join(dir, `${OTHER_THREAD}.json`)));
});

test('the files removeThreadPlan takes include every side file of Codex\'s plugin', () => {
  const codex = require('../../../src/engines/codex/plugin-plans');
  const ours = new Set([...workplan.SIDE_SUFFIXES, ...workplan.OWN_SUFFIXES, ...workplan.THREAD_SUFFIXES]);
  assert.deepEqual(codex.SIDE_SUFFIXES.filter((s) => !ours.has(s)), []);
});

test('scratchDir is <root>/scratch/<id>, and removeScratch takes that folder only', () => {
  const root = tmp();
  assert.equal(workplan.scratchDir(SID, root), path.join(root, 'scratch', SID));
  for (const id of ['', '.', '..', '../x', `${SID}/../x`, 'ses_../../x', '3f2b6c1e-0000-4000-8000-00000000000a', undefined, null]) {
    assert.equal(workplan.scratchDir(id, root), null);
    assert.equal(workplan.removeScratch(id, root), false);
  }
  assert.equal(workplan.removeScratch(SID, root), false, 'no folder yet');
  for (const id of [SID, OTHER]) {
    fs.mkdirSync(path.join(root, 'scratch', id, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(root, 'scratch', id, 'chart.png'), 'png');
    fs.writeFileSync(path.join(root, 'scratch', id, 'sub', 'b.svg'), '<svg/>');
  }
  assert.equal(workplan.removeScratch(SID, root), true);
  assert.deepEqual(fs.readdirSync(path.join(root, 'scratch')), [OTHER]);
  assert.deepEqual(fs.readdirSync(path.join(root, 'scratch', OTHER)).sort(), ['chart.png', 'sub']);
  assert.equal(workplan.removeScratch(SID, root), false, 'a second call finds nothing');
});

test('removeScratch removes a symbolic link in place of the folder and leaves what it points to', { skip: process.platform === 'win32' && 'links need rights on Windows' }, () => {
  const root = tmp();
  const outside = tmp();
  fs.writeFileSync(path.join(outside, 'keep.txt'), 'x');
  fs.mkdirSync(path.join(root, 'scratch'));
  fs.symlinkSync(outside, path.join(root, 'scratch', SID));
  assert.equal(workplan.removeScratch(SID, root), true);
  assert.deepEqual(fs.readdirSync(path.join(root, 'scratch')), []);
  assert.deepEqual(fs.readdirSync(outside), ['keep.txt']);
});

test('the side files are the ones plan_common.js names', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', '..', 'opencode-plugin', 'agent-work-plan', 'hooks', 'plan_common.js'), 'utf8');
  const named = [...text.matchAll(/^const [A-Z_]+_SUFFIX = '(\.[a-z-]+)';/gm)].map((m) => m[1]).filter((s) => s !== '.lock');
  assert.deepEqual(workplan.SIDE_SUFFIXES.filter((s) => s !== '.json').slice().sort(), named.sort());
});

test('writeLauncher keeps the Python found in this machine\'s record, and writes only when it changes', () => {
  const dir = tmp();
  const record = () => fs.readFileSync(path.join(dir, 'pythons', 'machine-a'), 'utf8');
  const py = { launcher: ['py', '-3'], executable: 'C:/Python312/python.exe', version: '3.12' };
  assert.equal(workplan.writeLauncher(py, dir, 'machine-a'), true);
  assert.equal(record(), 'C:/Python312/python.exe\npy\n-3\n', 'the command first, then the words that start it');
  assert.equal(workplan.writeLauncher(py, dir, 'machine-a'), false, 'unchanged, not written');
  assert.equal(workplan.writeLauncher({ launcher: ['python3'], executable: '/usr/bin/python3' }, dir, 'machine-a'), true);
  assert.equal(record(), 'python3\npython3\n', 'python3 by its name, as found on the PATH');
  assert.equal(workplan.writeLauncher(null, dir, 'machine-a'), true);
  assert.equal(record(), '', 'an empty record for a machine with no Python');
  assert.deepEqual([fs.readdirSync(dir), fs.readdirSync(path.join(dir, 'pythons'))], [['pythons'], ['machine-a']]);
});
