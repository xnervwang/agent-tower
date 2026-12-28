// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * schedule-tool.js, the Node form of schedule-tool.py, with stand-ins for plan_agent.js, plan_common.js,
 * scheduling.js and tell-time-zone.js: the caller's key, the parameters and the reader's zone it passes to
 * scheduling.request(), when it says the tools are off, what it says for a request it cannot read, and its exit
 * status, run in this process and started as a program.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sandbox } = require('./node-script-sandbox');

const SID = 'ses_df3c20000ffeFakeSession016';
const UNREAD = 'Not done: the tool could not read its request.\n';
const STANDS = {
  'plan_agent.js': "exports.SOURCE_ID = 'opencode';",
  /* The tools are on unless the plans folder holds a file named "off". */
  'plan_common.js': `exports.settings = (...args) => { record('settings', ...args); return { on: !require('fs').existsSync(require('path').join(args[0], 'off')) }; };`,
  'scheduling.js': `
exports.OPS = ['create', 'list', 'update', 'delete'];
exports.OFF = 'Scheduled tasks are off.';
exports.on = (s) => s.on === true;
exports.caller_key = (...args) => { record('caller_key', ...args); return args.join(':'); };
exports.request = (...args) => { record('request', ...args); return { ok: args[2].fail !== true }; };
exports.describe = (...args) => { record('describe', ...args); return 'DESCRIBED ' + args[1]; };
exports.succeeded = (got) => got.ok;
`,
  'tell-time-zone.js': "exports.reported_zone = (...args) => { record('reported_zone', ...args); return 'America/Los_Angeles'; };",
};

function box(t, stands = STANDS) {
  const b = sandbox(t, 'schedule-tool.js', stands);
  b.plans = path.join(b.dir, 'plans');
  fs.mkdirSync(b.plans);
  return b;
}

test('a create gets the caller\'s key, the call as the model gave it and the reader\'s zone', (t) => {
  const b = box(t);
  const call = { prompt: 'check the build', cron: '*/30 * * * *', extra: [1, { a: null }] };
  assert.deepEqual(b.run([b.plans], JSON.stringify({ op: 'create', session: SID, call })), { code: 0, out: 'DESCRIBED create\n', err: '' });
  assert.deepEqual(b.calls(), [
    ['settings', b.plans],
    ['caller_key', 'opencode', SID],
    ['reported_zone', b.plans],
    ['request', 'create', `opencode:${SID}`, call, { via: 'tool', zone: 'America/Los_Angeles' }],
    ['describe', { ok: true }, 'create'],
  ]);
});

test('the other operations ask for no zone, and a request that does not succeed exits 1', (t) => {
  const b = box(t);
  for (const op of ['list', 'update', 'delete']) {
    assert.deepEqual(b.run([b.plans], JSON.stringify({ op, session: SID, call: {} })), { code: 0, out: `DESCRIBED ${op}\n`, err: '' });
    const calls = b.calls();
    assert.deepEqual(calls.map((c) => c[0]), ['settings', 'caller_key', 'request', 'describe'], op);
    assert.deepEqual(calls[2], ['request', op, `opencode:${SID}`, {}, { via: 'tool', zone: '' }]);
  }
  assert.deepEqual(b.run([b.plans], JSON.stringify({ op: 'delete', session: SID, call: { fail: true } })), { code: 1, out: 'DESCRIBED delete\n', err: '' });
});

test('a zone that cannot be read is ""', (t) => {
  const b = box(t, { ...STANDS, 'tell-time-zone.js': "exports.reported_zone = () => { throw new Error('unreadable'); };" });
  assert.equal(b.run([b.plans], JSON.stringify({ op: 'create', session: SID, call: {} })).code, 0);
  assert.deepEqual(b.calls().find((c) => c[0] === 'request')[4], { via: 'tool', zone: '' });
  const none = box(t, Object.fromEntries(Object.entries(STANDS).filter(([k]) => k !== 'tell-time-zone.js')));
  assert.equal(none.run([none.plans], JSON.stringify({ op: 'create', session: SID, call: {} })).code, 0);
  assert.deepEqual(none.calls().find((c) => c[0] === 'request')[4], { via: 'tool', zone: '' });
});

test('without an absolute plans folder, or with the tools off there, it says they are off and exits 1', (t) => {
  const b = box(t);
  const asked = JSON.stringify({ op: 'list', session: SID, call: {} });
  for (const argv of [[], [''], ['plans'], ['./plans']]) {
    assert.deepEqual(b.run(argv, asked), { code: 1, out: 'Scheduled tasks are off.\n', err: '' }, JSON.stringify(argv));
  }
  assert.deepEqual(b.calls(), [], 'settings are not read without a folder');
  fs.writeFileSync(path.join(b.plans, 'off'), '');
  assert.deepEqual(b.run([b.plans], asked), { code: 1, out: 'Scheduled tasks are off.\n', err: '' });
  assert.deepEqual(b.calls(), [['settings', b.plans]]);
});

test('a request it cannot read is said to be unread, with status 2, before the folder is looked at', (t) => {
  const b = box(t);
  for (const input of ['', 'not json', '[]', 'null', '{"op": "run", "session": "s", "call": {}}', '{"op": "list", "call": {}}',
    '{"op": "list", "session": 5, "call": {}}', '{"op": "list", "session": "s"}', '{"op": "list", "session": "s", "call": []}',
    '{"op": "list", "session": "s", "call": null}']) {
    assert.deepEqual(b.run([b.plans], input), { code: 2, out: UNREAD, err: '' }, input);
    assert.deepEqual(b.run([], input), { code: 2, out: UNREAD, err: '' }, input);
  }
  assert.deepEqual(b.calls(), []);
});

test('started as a program it writes its answer and exits with its status', (t) => {
  const b = box(t);
  assert.deepEqual(b.spawn([b.plans], JSON.stringify({ op: 'list', session: SID, call: {} })), { code: 0, out: 'DESCRIBED list\n', err: '' });
  assert.deepEqual(b.spawn([b.plans], JSON.stringify({ op: 'list', session: SID, call: { fail: true } })), { code: 1, out: 'DESCRIBED list\n', err: '' });
  assert.deepEqual(b.spawn([], JSON.stringify({ op: 'list', session: SID, call: {} })), { code: 1, out: 'Scheduled tasks are off.\n', err: '' });
  assert.deepEqual(b.spawn([b.plans], '{'), { code: 2, out: UNREAD, err: '' });
});
