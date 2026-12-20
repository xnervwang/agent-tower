// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Tests for src/host/supervisor-marks.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSupervisorMarks, supervisorsIn, tablePath } = require('../../src/host/supervisor-marks');

const X = 'ses_0b30FakeSession0aaaa';
const Y = 'ses_0b30FakeSession0bbbb';
const Z = 'ses_0b30FakeSession0cccc';
const CLAUDE = '3f2b6c1e-0000-4000-8000-00000000000a';
const key = (id) => `opencode-plus:${id}`;

test('a conversation is a supervisor only while its entry looks after a conversation or has All or New conversations on', () => {
  const table = { version: 5, stewards: {
    [key(X)]: { manages: [key(Y)], at: 1 },
    [key(Y)]: { manages: [], all: true, at: 2 },
    [key(Z)]: { manages: [], newSince: 1764000000000, at: 3 },
    [key('ses_idle0000000000000000')]: { manages: [], all: false, newSince: 0, at: 4 },
  } };
  assert.deepEqual([...supervisorsIn(table)].sort(), [X, Y, Z]);
});

test('the keys of all four agents these pages run count, other keys and a broken entry are left out', () => {
  const table = { version: 5, stewards: {
    [CLAUDE]: { manages: [key(Y)] },
    'codex:019a2b3c-0000-7000-8000-000000000001': { all: true },
    'antigravity:7c1d9e2a-0000-4000-8000-00000000000b': { manages: [key(X)] },
    'antigravity:': { all: true },
    'antigravity:../x': { all: true },
    'claude-code:3f2b6c1e-0000-4000-8000-00000000000c': { all: true },
    'gemini:abc': { all: true },
    'opencode-plus:': { all: true },
    [key(X)]: null,
    [key(Y)]: 'all',
    [key(Z)]: { manages: 'not a list', newSince: '1764000000000' },
  } };
  assert.deepEqual([...supervisorsIn(table)].sort(), [CLAUDE, '019a2b3c-0000-7000-8000-000000000001', '7c1d9e2a-0000-4000-8000-00000000000b'].sort());
  assert.deepEqual([...supervisorsIn(null)], []);
  assert.deepEqual([...supervisorsIn({ version: 5 })], []);
});

test('a table before version 5 names no supervisor of another agent; version 5 and later do', () => {
  const stewards = { [key(X)]: { manages: [CLAUDE] } };
  assert.deepEqual([...supervisorsIn({ version: 4, stewards })], [], 'version 4 has only Claude Code supervisors');
  assert.deepEqual([...supervisorsIn({ stewards })], [], 'a table without a version names none');
  assert.deepEqual([...supervisorsIn({ version: '5', stewards })], [], 'a table whose version is not a number names none');
  assert.deepEqual([...supervisorsIn({ version: 5, stewards })], [X]);
  assert.deepEqual([...supervisorsIn({ version: 6, stewards })], [X]);
  const claudeOnly = { version: 4, stewards: { [CLAUDE]: { manages: [key(X)] } } };
  assert.deepEqual([...supervisorsIn(claudeOnly)], [], 'a conversation that a Claude Code supervisor looks after is not a supervisor');
});

test('the table is in supervisors/ of the shared folder, or in the folder AGENT_TOWER_SUPERVISORS names', () => {
  const shared = path.join(os.tmpdir(), 'oap-supervisors-shared');
  const named = path.join(os.tmpdir(), 'oap-supervisors-named');
  assert.equal(tablePath({ AGENT_WORK_PLAN_HOME: shared }), path.join(shared, 'supervisors', 'stewards.json'));
  assert.equal(tablePath({}), path.join(os.homedir(), '.agent-work-plan', 'supervisors', 'stewards.json'));
  assert.equal(tablePath({ AGENT_WORK_PLAN_HOME: shared, AGENT_TOWER_SUPERVISORS: named }), path.join(named, 'stewards.json'));
  assert.equal(tablePath({ AGENT_WORK_PLAN_HOME: shared, AGENT_TOWER_SUPERVISORS: 'relative' }), path.join(shared, 'supervisors', 'stewards.json'),
    'a folder that is not absolute is not taken');
});

test('check() finds the table\'s folder again each time', (t) => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-supervisors-a-'));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-supervisors-b-'));
  const saved = process.env.AGENT_TOWER_SUPERVISORS;
  process.env.AGENT_TOWER_SUPERVISORS = a;
  t.after(() => {
    if (saved === undefined) delete process.env.AGENT_TOWER_SUPERVISORS; else process.env.AGENT_TOWER_SUPERVISORS = saved;
    for (const d of [a, b]) fs.rmSync(d, { recursive: true, force: true });
  });
  const write = (dir, id) => fs.writeFileSync(path.join(dir, 'stewards.json'), JSON.stringify({ version: 5, stewards: { [key(id)]: { manages: [key(Z)] } } }));
  const marks = createSupervisorMarks();
  write(a, X);
  assert.equal(marks.check(), true);
  assert.deepEqual(marks.list(), [X], 'the folder named: its table');
  write(b, Y);
  assert.equal(marks.check(), false, 'another folder\'s table is not read');
  process.env.AGENT_TOWER_SUPERVISORS = b;
  assert.equal(marks.check(), true, 'the folder named since the last check: its table');
  assert.deepEqual(marks.list(), [Y]);
  marks.dispose();
});

test('check() reads the table again when it changes, tells its listeners when the supervisors change, and keeps the supervisors when the file does not parse', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-supervisors-'));
  const file = path.join(dir, 'stewards.json');
  const lines = [];
  const marks = createSupervisorMarks({ file, log: (l) => lines.push(l) });
  let told = 0;
  const sub = marks.onDidChange(() => told++);
  const write = (t) => fs.writeFileSync(file, typeof t === 'string' ? t : JSON.stringify(t));

  assert.equal(marks.check(), false, 'no file: no supervisor, and nothing changed');
  assert.equal(marks.has(X), false);

  write({ version: 5, stewards: { [key(X)]: { manages: [key(Y)] } } });
  assert.equal(marks.check(), true);
  assert.equal(marks.has(X), true);
  assert.equal(marks.has(Y), false, 'the conversation it looks after is not a supervisor');
  assert.deepEqual(marks.list(), [X]);
  assert.equal(told, 1);
  assert.equal(marks.check(), false, 'the same file is not read again');
  assert.equal(told, 1);

  write('{"version": 5, "stewards": {');
  assert.equal(marks.check(), false, 'check() is false for a file that does not parse');
  assert.equal(marks.has(X), true, 'a file that does not parse leaves the supervisors as they were');
  assert.equal(told, 1);

  write({ version: 5, stewards: { [key(X)]: { manages: [key(Y)] }, [key(Z)]: { manages: [], newSince: 5 } } });
  assert.equal(marks.check(), true, 'the file is read again once it parses');
  assert.deepEqual(marks.list().sort(), [X, Z]);
  assert.equal(told, 2);

  write({ version: 5, stewards: { [key(Z)]: { manages: [], newSince: 5 } } });
  assert.equal(marks.check(), true, 'taken off the table');
  assert.equal(marks.has(X), false);
  assert.equal(told, 3);

  write({ version: 5, stewards: { [key(Z)]: { manages: [], newSince: 5, title: 'Renamed' } } });
  assert.equal(marks.check(), false, 'a change that leaves the same supervisors does not call the listeners');
  assert.equal(told, 3);

  fs.unlinkSync(file);
  assert.equal(marks.check(), true, 'the file removed: no supervisors');
  assert.deepEqual(marks.list(), []);
  assert.equal(told, 4);
  assert.ok(lines.some((l) => l.includes(X)), 'the supervisors found are logged');

  write({ version: 5, stewards: { [key(X)]: { all: true } } });
  sub.dispose();
  assert.equal(marks.check(), true);
  assert.equal(told, 4, 'a disposed listener is not called');
  marks.dispose();
  fs.unlinkSync(file);
  assert.equal(marks.check(), false, 'nothing is read once disposed');
  fs.rmSync(dir, { recursive: true, force: true });
});
