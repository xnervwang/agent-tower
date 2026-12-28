// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * supervise-tool.js, the Node form of supervise-tool.py, with stand-ins for plan_agent.js, steward.js,
 * steward_table.js, peeking.js and supervising.js: what each of the thirteen kinds passes on, the defaults for the
 * parameters the tool left out or gave as null, the plans folder it falls back to, what it says for a request it
 * cannot read, and its exit status, run in this process and started as a program.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { sandbox } = require('./node-script-sandbox');

const SID = 'ses_0000000000SUPERVISOR001';
const CALLER = `opencode:${SID}`;
const PLANS = process.platform === 'win32' ? 'C:\\home\\plans' : '/home/plans';
const UNREAD = 'The tool could not read its request, so nothing was done.\n';
const NOTHING = 'No conversation is on your list now. The user ticks conversations for you in Agent Tower\'s '
  + 'Supervisor panel, or asks you in this conversation to take one with supervise_manage.\n';
const request = (name) => `exports.${name} = (...args) => { record('${name}', ...args); return { from: '${name}' }; };`;
const STANDS = {
  'plan_agent.js': "exports.SOURCE_ID = 'opencode';",
  'steward.js': `
exports.own_dir = (...args) => { record('own_dir', ...args); return '/own/plans'; };
exports.turn_text = (...args) => { record('turn_text', ...args); return process.env.FAKE_TURN_TEXT || ''; };
`,
  'steward_table.js': "exports.supervisors_dir = (...args) => { record('supervisors_dir', ...args); return '/supervisors'; };",
  'peeking.js': "exports.peek = (...args) => { record('peek', ...args); return 'PEEKED'; };",
  'supervising.js': [request('request_relay'), request('request_manage'), request('request_take_lead'), request('request_model'),
    request('request_hand_over'), request('request_open'), request('request_resume'), request('request_close'), request('request_archive'),
    request('request_transfer'), request('request_draft'),
    "exports.describe = (...args) => { record('describe', ...args); return 'DESCRIBED ' + args[1]; };"].join('\n'),
};
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';

const ask = (o) => JSON.stringify({ session: SID, ...o });

test('each request kind passes the parameters on as the tool gave them, with via "tool"', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  const cases = [
    [{ kind: 'relay', to: 'codex:x', text: 'go on', action: 'steer', asked: true }, ['request_relay', CALLER, 'codex:x', 'go on', { action: 'steer', asked: true, via: 'tool' }]],
    [{ kind: 'manage', op: 'add', key: 'codex:x', value: 'lead' }, ['request_manage', CALLER, 'add', { key: 'codex:x', value: 'lead', via: 'tool' }]],
    [{ kind: 'take-lead', key: 'codex:x', ask: 'yes' }, ['request_take_lead', CALLER, 'codex:x', { ask: 'yes', via: 'tool' }]],
    [{ kind: 'model', key: 'codex:x', model: 'gpt-5', effort: 'high' }, ['request_model', CALLER, 'codex:x', 'gpt-5', 'high', { via: 'tool' }]],
    [{ kind: 'hand-over', key: 'codex:x', text: 'yours now' }, ['request_hand_over', CALLER, 'codex:x', 'yours now', { via: 'tool' }]],
  ];
  for (const [asked, call] of cases) {
    assert.deepEqual(b.run([PLANS], ask(asked)), { code: 0, out: `DESCRIBED ${asked.kind}\n`, err: '' }, asked.kind);
    assert.deepEqual(b.calls(), [call, ['describe', { from: call[0] }, asked.kind]], asked.kind);
  }
});

test('a parameter left out or given as null takes the default Python gave it; false, 0 and "" are passed on', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  const cases = [
    [{ kind: 'relay' }, ['request_relay', CALLER, '', '', { action: 'send', asked: false, via: 'tool' }]],
    [{ kind: 'relay', to: null, text: null, action: null, asked: null }, ['request_relay', CALLER, '', '', { action: 'send', asked: false, via: 'tool' }]],
    [{ kind: 'relay', to: 0, text: false, action: '', asked: 0 }, ['request_relay', CALLER, 0, false, { action: '', asked: 0, via: 'tool' }]],
    [{ kind: 'manage' }, ['request_manage', CALLER, '', { key: '', value: '', via: 'tool' }]],
    [{ kind: 'take-lead' }, ['request_take_lead', CALLER, '', { ask: false, via: 'tool' }]],
    [{ kind: 'model' }, ['request_model', CALLER, '', '', '', { via: 'tool' }]],
    [{ kind: 'hand-over', key: null }, ['request_hand_over', CALLER, '', '', { via: 'tool' }]],
  ];
  for (const [asked, call] of cases) {
    assert.equal(b.run([PLANS], ask(asked)).code, 0);
    assert.deepEqual(b.calls()[0], call, JSON.stringify(asked));
  }
});

test('open, resume, close, archive, transfer and draft pass the parameters on as the tool gave them, with via "tool"', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  const cases = [
    [{ kind: 'open', folder: '/w', text: 'Port the lexer.', agent: 'codex', model: 'gpt-5.1-codex', effort: 'high', temp: true, tab: true, show: false },
      ['request_open', CALLER, '/w', 'Port the lexer.', { agent: 'codex', model: 'gpt-5.1-codex', effort: 'high', temp: true, tab: true, show: false, worktree: '', base: '', via: 'tool' }]],
    [{ kind: 'open', folder: '/w', text: 'Port the lexer.', worktree: 'lexer', base: 'main' },
      ['request_open', CALLER, '/w', 'Port the lexer.', { agent: '', model: '', effort: '', temp: false, tab: false, show: false, worktree: 'lexer', base: 'main', via: 'tool' }]],
    [{ kind: 'resume', to: 'codex:x', text: ' Go on. ', tab: false, show: true }, ['request_resume', CALLER, 'codex:x', ' Go on. ', { tab: false, show: true, via: 'tool' }]],
    [{ kind: 'close', to: 'codex:x', confirmed: true }, ['request_close', CALLER, 'codex:x', { confirmed: true, via: 'tool' }]],
    [{ kind: 'archive', ids: ' codex:x  CODEX:Y ' }, ['request_archive', CALLER, ' codex:x  CODEX:Y ', { via: 'tool' }]],
    [{ kind: 'transfer', to: CC, ids: 'codex:x', auto: true, text: 'It is release work.' },
      ['request_transfer', CALLER, CC, 'codex:x', { auto: true, text: 'It is release work.', via: 'tool' }]],
    [{ kind: 'draft', to: 'codex:x', row: '2.1', text: 'Yes, ship it.' }, ['request_draft', CALLER, 'codex:x', '2.1', 'Yes, ship it.', { via: 'tool' }]],
  ];
  for (const [asked, call] of cases) {
    assert.deepEqual(b.run([PLANS], ask(asked)), { code: 0, out: `DESCRIBED ${asked.kind}\n`, err: '' }, asked.kind);
    assert.deepEqual(b.calls(), [call, ['describe', { from: call[0] }, asked.kind]], asked.kind);
  }
});

test('for open, resume, close, archive, transfer and draft a parameter left out or null takes its default; false, 0 and "" are passed on', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  const cases = [
    [{ kind: 'open' }, ['request_open', CALLER, '', '', { agent: '', model: '', effort: '', temp: false, tab: false, show: false, worktree: '', base: '', via: 'tool' }]],
    [{ kind: 'open', folder: null, text: null, agent: null, model: null, effort: null, temp: null, tab: null, show: null },
      ['request_open', CALLER, '', '', { agent: '', model: '', effort: '', temp: false, tab: false, show: false, worktree: '', base: '', via: 'tool' }]],
    [{ kind: 'open', folder: 0, text: false, agent: '', model: 0, effort: false, temp: 0, tab: '', show: 0 },
      ['request_open', CALLER, 0, false, { agent: '', model: 0, effort: false, temp: 0, tab: '', show: 0, worktree: '', base: '', via: 'tool' }]],
    [{ kind: 'resume' }, ['request_resume', CALLER, '', '', { tab: false, show: false, via: 'tool' }]],
    [{ kind: 'resume', to: null, text: null, tab: null, show: null }, ['request_resume', CALLER, '', '', { tab: false, show: false, via: 'tool' }]],
    [{ kind: 'close' }, ['request_close', CALLER, '', { confirmed: false, via: 'tool' }]],
    [{ kind: 'close', to: 0, confirmed: 0 }, ['request_close', CALLER, 0, { confirmed: 0, via: 'tool' }]],
    [{ kind: 'archive' }, ['request_archive', CALLER, '', { via: 'tool' }]],
    [{ kind: 'archive', ids: null }, ['request_archive', CALLER, '', { via: 'tool' }]],
    [{ kind: 'transfer' }, ['request_transfer', CALLER, '', '', { auto: false, text: '', via: 'tool' }]],
    [{ kind: 'transfer', to: null, ids: null, auto: null, text: null }, ['request_transfer', CALLER, '', '', { auto: false, text: '', via: 'tool' }]],
    [{ kind: 'draft' }, ['request_draft', CALLER, '', '', '', { via: 'tool' }]],
    [{ kind: 'draft', to: '', row: 3, text: null }, ['request_draft', CALLER, '', 3, '', { via: 'tool' }]],
  ];
  for (const [asked, call] of cases) {
    assert.equal(b.run([PLANS], ask(asked)).code, 0);
    assert.deepEqual(b.calls()[0], call, JSON.stringify(asked));
  }
});

test('list gives the supervisor\'s list without recording it, or says that nothing is on it', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  assert.deepEqual(b.run([PLANS], ask({ kind: 'list' })), { code: 0, out: NOTHING, err: '' });
  assert.deepEqual(b.calls(), [['supervisors_dir'], ['turn_text', CALLER, '/supervisors', PLANS, { record: false }]]);
  process.env.FAKE_TURN_TEXT = 'You lead 2 conversations.';
  t.after(() => { delete process.env.FAKE_TURN_TEXT; });
  assert.deepEqual(b.run([PLANS], ask({ kind: 'list' })), { code: 0, out: 'You lead 2 conversations.\n', err: '' });
});

test('peek passes the key, and said only when it is true itself', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  for (const [asked, call] of [
    [{ kind: 'peek', key: 'codex:x', said: true }, ['peek', CALLER, 'codex:x', { said: true }]],
    [{ kind: 'peek', key: 'codex:x', said: 'true' }, ['peek', CALLER, 'codex:x', { said: false }]],
    [{ kind: 'peek', key: 'codex:x', said: 1 }, ['peek', CALLER, 'codex:x', { said: false }]],
    [{ kind: 'peek' }, ['peek', CALLER, '', { said: false }]],
  ]) {
    assert.deepEqual(b.run([PLANS], ask(asked)), { code: 0, out: 'PEEKED\n', err: '' });
    assert.deepEqual(b.calls(), [call], JSON.stringify(asked));
  }
});

test('without an absolute plans folder it uses steward.own_dir([])', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  for (const argv of [[], [''], ['plans']]) {
    assert.equal(b.run(argv, ask({ kind: 'list' })).code, 0);
    assert.deepEqual(b.calls(), [['own_dir', []], ['supervisors_dir'], ['turn_text', CALLER, '/supervisors', '/own/plans', { record: false }]], JSON.stringify(argv));
  }
});

test('a request it cannot read is said to be unread, with status 2, and nothing is asked', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  for (const input of ['', 'not json', '[]', 'null', '"list"', '{"kind": "list"}', '{"kind": "list", "session": 5}', '{"kind": "stop", "session": "s"}',
    '{"kind": null, "session": "s"}', '{"session": "s"}']) {
    assert.deepEqual(b.run([PLANS], input), { code: 2, out: UNREAD, err: '' }, input);
  }
  assert.deepEqual(b.calls(), []);
});

test('started as a program it writes its answer and exits with its status', (t) => {
  const b = sandbox(t, 'supervise-tool.js', STANDS);
  assert.deepEqual(b.spawn([PLANS], ask({ kind: 'manage', op: 'remove', key: 'codex:x' })), { code: 0, out: 'DESCRIBED manage\n', err: '' });
  assert.deepEqual(b.spawn([PLANS], ask({ kind: 'open', folder: '/w', text: 'Start.' })), { code: 0, out: 'DESCRIBED open\n', err: '' });
  assert.deepEqual(b.spawn([PLANS], ask({ kind: 'list' })), { code: 0, out: NOTHING, err: '' });
  assert.deepEqual(b.spawn([PLANS], '{'), { code: 2, out: UNREAD, err: '' });
});
