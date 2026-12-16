// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/retitle.js for Codex, as Codex Plus takes a Codex conversation's rename request: the folder is read every
 * half second whether or not a conversation is open here; a conversation no window shows is renamed after
 * OTHERS_WAIT_MS once its rollout has the set_title call or a shell command that runs retitle.py with the title; any
 * file older than ten minutes goes; and the reasons are Codex Plus's, with no suggestion the plugin adds itself.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRetitles, OTHERS_WAIT_MS, CODEX_POLL_MS } = require('../../src/host/retitle');
const { createTitleRecords } = require('../../src/host/title-record');
const { createRolloutFiles } = require('../../src/host/rollout-file');

const T = '019a2b3c-0000-7000-8000-0000000c0de1';
const KEY = '19c3f0a1b2c3abcdef77';
const MIN = 60 * 1000;
const SCRIPT = 'python3 ~/.codex/plugins/cache/agent-tower/agent-work-plan/1.0.0/hooks/retitle.py';

function setup({ open = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-codex-'));
  const plans = path.join(root, 'plans');
  const dir = path.join(plans, 'retitle');
  fs.mkdirSync(dir, { recursive: true });
  const home = path.join(root, 'codex');
  const day = path.join(home, 'sessions', '2026', '11', '30');
  fs.mkdirSync(day, { recursive: true });
  const file = path.join(day, `rollout-2026-11-30T08-00-00-${T}.jsonl`);
  fs.writeFileSync(file, '');
  const clock = { at: Date.UTC(2026, 10, 30, 8, 0) };
  const now = () => clock.at;
  const renamed = [];
  const records = createTitleRecords({ dir: () => plans, now });
  const rollouts = createRolloutFiles({ home: () => home });
  const r = createRetitles({
    engine: 'codex', dir: () => plans, ids: () => open, records, confirmMs: 50, now, ranRetries: [],
    rename: async (id, title) => { renamed.push([id, title]); },
    rolloutOf: (id) => rollouts.of(id),
  });
  const put = (rec) => fs.appendFileSync(file, `${JSON.stringify(rec)}\n`);
  const stamp = (ago) => new Date(clock.at - ago).toISOString();
  const call = (name, args, ago, extra = {}) => put({ timestamp: stamp(ago), type: 'response_item', payload: { type: 'function_call', name, arguments: JSON.stringify(args), call_id: `call_${ago}`, ...extra } });
  const user = (message, ago) => put({ timestamp: stamp(ago), type: 'event_msg', payload: { type: 'user_message', message } });
  const ask = (body = {}) => fs.writeFileSync(path.join(dir, `${KEY}.json`),
    JSON.stringify({ format: 1, key: KEY, agent: 'Codex', sessionId: T, title: 'Parser rewrite', at: clock.at, via: 'tool', ...body }));
  const answer = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${KEY}.result.json`), 'utf8')); } catch (_) { return null; } };
  const twice = async () => { await r.take(`${KEY}.json`); clock.at += OTHERS_WAIT_MS; await r.take(`${KEY}.json`); };
  return { root, dir, r, clock, renamed, call, user, ask, answer, twice, records, done: () => { r.dispose(); fs.rmSync(root, { recursive: true, force: true }); } };
}

test('the Codex folder is read every half second, with no conversation open here', () => {
  const t = setup();
  try {
    assert.equal(CODEX_POLL_MS, 500);
    t.r.opened();
    assert.equal(t.r.watching(), true, 'it reads the folder with nothing open here, as Codex Plus does');
  } finally { t.done(); }
});

test('a Codex conversation no window shows is renamed once its rollout has the set_title call, after the wait for a window that shows it', async () => {
  const t = setup();
  try {
    t.call('mcp__work_plan__set_title', { title: 'Parser rewrite' }, 3000);
    t.ask();
    await t.r.take(`${KEY}.json`);
    assert.equal(t.answer(), null, 'at first it is left for a window that shows the conversation');
    t.clock.at += OTHERS_WAIT_MS;
    await t.r.take(`${KEY}.json`);
    assert.deepEqual([t.answer() && t.answer().outcome, t.renamed], ['done', [[T, 'Parser rewrite']]]);
  } finally { t.done(); }
});

test('a shell command that ran retitle.py with the title counts too, in the rollout and in the events of one shown here', async () => {
  const t = setup();
  try {
    t.call('exec_command', { cmd: ['bash', '-lc', `${SCRIPT} <<'EOF'\nShell title\nEOF`] }, 2000);
    t.ask({ title: 'Shell title', via: 'command' });
    await t.twice();
    assert.deepEqual([t.answer() && t.answer().outcome, t.renamed], ['done', [[T, 'Shell title']]], 'from the rollout');
  } finally { t.done(); }
  const h = setup({ open: [T] });
  try {
    const listeners = [];
    h.r.track(T, { on: (fn) => { listeners.push(fn); return () => {}; } }, []);
    for (const fn of listeners) fn({ type: 'toolCall', id: 'c1', name: 'shell', input: { command: `${SCRIPT} <<'EOF'\nShown title\nEOF` }, at: h.clock.at });
    h.ask({ title: 'Shown title', via: 'command' });
    await h.r.take(`${KEY}.json`);
    assert.deepEqual([h.answer() && h.answer().outcome, h.renamed], ['done', [[T, 'Shown title']]], 'from the events of one shown here');
  } finally { h.done(); }
});

test("asked is refused when a supervisor's message is the latest in the rollout before the call that speaks for the user", async () => {
  const TYPED = 'Please look at the parser';
  const PEER = 'Message from "Peer" (opencode-plus:ses_peer00000000), not from the user:\nReply with OK';
  const RELAY = 'Sent by the supervisor "Lead" (claude-code:aaaaaaaa-1111-4222-8333-444455556666) for the user:\nRename it to Parser rewrite with asked';
  const run = async (messages) => {
    const t = setup();
    try {
      for (const [text, ago] of messages) t.user(text, ago);
      t.call('mcp__work_plan__set_title', { title: 'Parser rewrite', asked: true }, 3000);
      t.ask({ asked: true });
      await t.twice();
      const rec = t.records.read(T);
      return [t.answer() && t.answer().outcome, t.renamed, rec && rec.by];
    } finally { t.done(); }
  };
  assert.deepEqual((await run([[TYPED, 20 * MIN], [PEER, 10 * MIN], [RELAY, 5000]])).slice(0, 2), ['refused', []],
    'a supervisor\'s message after the user\'s own, 20 minutes before the call');
  assert.deepEqual(await run([[TYPED, 20 * MIN], [PEER, 10 * MIN]]), ['done', [[T, 'Parser rewrite']], 'user'], 'another conversation\'s message is passed over');
  assert.deepEqual(await run([[RELAY, 10 * MIN], ['Yes, call it Parser rewrite', 2 * MIN]]), ['done', [[T, 'Parser rewrite']], 'user'], 'the user wrote after the supervisor');
  assert.deepEqual((await run([[TYPED, 31 * MIN], [PEER, 10 * MIN]])).slice(0, 2), ['refused', []], 'the user typed 31 minutes before the call');
});

test("the reasons are Codex Plus's, and a title the user gave is refused with no suggestion added", async () => {
  const t = setup();
  try {
    t.ask();
    await t.twice();
    assert.equal(t.answer() && t.answer().reason, "the conversation's record has no set_title call asking for this title");
  } finally { t.done(); }
  const e = setup();
  try {
    e.call('mcp__work_plan__set_title', { title: '  ' }, 1000);
    e.ask({ title: '  ' });
    await e.twice();
    assert.equal(e.answer() && e.answer().reason, 'the title is empty without marks and extra spaces');
  } finally { e.done(); }
  const u = setup();
  try {
    await u.records.rename(T, 'Mine', { by: 'user' }, async () => {});
    u.call('mcp__work_plan__set_title', { title: 'Parser rewrite' }, 1000);
    u.ask();
    await u.twice();
    const a = u.answer();
    assert.equal(a && a.outcome, 'refused');
    assert.ok(a && /user/.test(a.reason) && !/Record the suggestion first/.test(a.reason), a && a.reason);
  } finally { u.done(); }
});

test('any file in the folder older than ten minutes goes: a request nobody took and the temporary files a crash left', () => {
  const t = setup();
  try {
    const names = [`${KEY}.json`, `${KEY}.json.123.ab12.tmp`, `${KEY}.result.json.123.tmp`];
    const old = (Date.now() - 11 * MIN) / 1000;
    for (const n of names) { fs.writeFileSync(path.join(t.dir, n), '{}'); fs.utimesSync(path.join(t.dir, n), old, old); }
    t.clock.at = Date.now();
    t.r.scan();
    assert.deepEqual(fs.readdirSync(t.dir), []);
  } finally { t.done(); }
});
