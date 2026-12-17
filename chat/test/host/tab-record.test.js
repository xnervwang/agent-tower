// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createTabRecord, dropped, read, LIMIT } = require('../../src/host/tab-record');

const A = '3f2b6c1e-0000-4000-8000-00000000000a';
const B = '3f2b6c1e-0000-4000-8000-00000000000b';
const C = 'ses_c1caFakeSession0';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setup(record, { tabs = [], shown = [], elsewhere = [], skip = [], fail = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-tabrec-'));
  const file = path.join(dir, 'ws', 'chat-tabs.json');
  if (record) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof record === 'string' ? record : JSON.stringify(record)); }
  const open = tabs.slice();
  const listeners = new Set();
  const opened = [];
  const r = createTabRecord({
    file, tabs: () => open, shown: (id) => shown.includes(id), elsewhere: (id) => elsewhere.includes(id), skip: (id) => skip.includes(id),
    reopen: async (t) => { if (fail.includes(t.sessionId)) throw new Error('no such conversation'); opened.push(t); open.push(t); },
    onDidChangeTabs: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  });
  return { r, file, open, opened, fire: () => { for (const fn of [...listeners]) fn(); } };
}
const rec = (tabs) => ({ format: 1, at: 1, tabs });

test('the tabs VS Code did not bring back open again, in their columns, and the record then follows the tabs', async () => {
  const s = setup(rec([{ sessionId: A, title: 'Fix the build', viewColumn: 2 }, { sessionId: B, title: 'Docs' }]), { tabs: [{ sessionId: B, title: 'Docs', viewColumn: 1 }] });
  assert.deepEqual(s.r.atStart.map((t) => t.sessionId), [A, B], 'the record as it was at the start');
  assert.deepEqual(await s.r.restore(), [A]);
  assert.deepEqual(s.opened, [{ sessionId: A, title: 'Fix the build', viewColumn: 2 }], 'only the one VS Code dropped, with its title and column');
  assert.deepEqual(read(s.file).map((t) => t.sessionId), [B, A], 'the record is written once the tabs are back');
  s.open.splice(0, 1);
  s.fire();
  await wait(700);
  assert.deepEqual(read(s.file).map((t) => t.sessionId), [A], 'a closed tab leaves the record a moment later');
  s.r.dispose();
});

test('a tab closed just before the extension goes leaves the record all the same, as the tabs were at that change', async () => {
  const s = setup(null, { tabs: [{ sessionId: A, title: 'a', viewColumn: 1 }, { sessionId: B, title: 'b', viewColumn: 1 }] });
  await s.r.restore();
  assert.deepEqual(read(s.file).map((t) => t.sessionId), [A, B]);
  s.open.splice(0, 1);
  s.fire();
  /* The window goes before the moment after the change, and its tabs are no longer read then. */
  s.open.length = 0;
  s.r.dispose();
  assert.deepEqual(read(s.file).map((t) => t.sessionId), [B], 'the closed tab left the record when the extension went');
  await wait(700);
  assert.deepEqual(read(s.file).map((t) => t.sessionId), [B], 'and nothing is written after it went');
  const t = setup(null, { tabs: [{ sessionId: A, title: 'a', viewColumn: 1 }] });
  await t.r.restore();
  const before = fs.readFileSync(t.file, 'utf8');
  t.open.length = 0;
  t.r.dispose();
  assert.equal(fs.readFileSync(t.file, 'utf8'), before, 'with no change since the last write the record is left as it is');
});

test('the tab that was in front of its group opens first, then the ones behind it, each told what comes after it', async () => {
  const D = '3f2b6c1e-0000-4000-8000-00000000000d';
  const four = rec([{ sessionId: B, title: 'b', viewColumn: 1 }, { sessionId: A, title: 'a', viewColumn: 1, active: true }, { sessionId: C, title: 'c', viewColumn: 2, active: true },
    { sessionId: D, title: 'd', viewColumn: 1 }]);
  const s = setup(four);
  assert.deepEqual(await s.r.restore(), [A, C, B, D], 'each group\'s front tab first, so that a tab behind does not take an empty group\'s front; then the ones behind');
  s.r.dispose();
  const later = [];
  fs.writeFileSync(s.file, JSON.stringify(four));
  const v = createTabRecord({ file: s.file, tabs: () => [], reopen: async (t, place) => { later.push([t.sessionId, place.later]); }, onDidChangeTabs: () => ({ dispose() {} }) });
  await v.restore();
  v.dispose();
  assert.deepEqual(later, [[A, [D]], [C, []], [B, [A, D]], [D, []]], 'each is told the conversations recorded after it in its own group, so that it goes before the first of them');
  const t = setup(null, { tabs: [{ sessionId: A, title: 'a', viewColumn: 1, active: false }, { sessionId: B, title: 'b', viewColumn: 1, active: true }] });
  await t.r.restore();
  assert.deepEqual(read(t.file), [{ sessionId: A, title: 'a', viewColumn: 1 }, { sessionId: B, title: 'b', viewColumn: 1, active: true }]);
  t.r.dispose();
});

test('a conversation shown in the sidebar, held by another window, skipped or already in a tab is not opened again', async () => {
  const D = '3f2b6c1e-0000-4000-8000-00000000000d';
  const s = setup(rec([{ sessionId: A }, { sessionId: B }, { sessionId: C }, { sessionId: D }, { sessionId: A }]),
    { tabs: [{ sessionId: D, title: '' }], shown: [A], elsewhere: [B], skip: [C] });
  assert.deepEqual(await s.r.restore(), []);
  s.r.dispose();
  assert.deepEqual(dropped([{ sessionId: A }, { sessionId: A }], {}).length, 1, 'each conversation once');
  const many = Array.from({ length: LIMIT + 5 }, (_, i) => ({ sessionId: `ses_${String(i).padStart(4, '0')}` }));
  assert.equal(dropped(many, {}).length, LIMIT, 'and no more than the limit');
});

test('nothing is written before the restore, and a record that does not read is an empty one', async () => {
  const s = setup('{ not json', { tabs: [{ sessionId: A, title: 'x', viewColumn: 1 }] });
  assert.deepEqual(s.r.atStart, []);
  s.fire();
  await wait(700);
  assert.equal(fs.readFileSync(s.file, 'utf8'), '{ not json', 'tab changes before the restore leave the record as it was');
  await s.r.restore();
  assert.deepEqual(read(s.file), [{ sessionId: A, title: 'x', viewColumn: 1 }]);
  s.r.dispose();
  assert.deepEqual(read(''), []);
  const other = setup(rec([{ sessionId: '../x' }, { sessionId: A, viewColumn: -1, title: 7 }]));
  assert.deepEqual(other.r.atStart, [{ sessionId: A, title: '', viewColumn: 0 }], 'entries that are not a conversation are left out');
  other.r.dispose();
});

test('a tab that fails to open is left, and the others still open; without a file nothing is read or written', async () => {
  const s = setup(rec([{ sessionId: A }, { sessionId: B }]), { fail: [A] });
  assert.deepEqual(await s.r.restore(), [B]);
  s.r.dispose();
  const none = createTabRecord({ file: '', tabs: () => [{ sessionId: A }], reopen: async () => { throw new Error('not asked'); } });
  assert.deepEqual([none.atStart, await none.restore()], [[], []]);
  none.dispose();
});
