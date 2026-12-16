// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/retitle.js for a Claude Code conversation this window does not show, run in a terminal or by claude --bg:
 * its request is taken after OTHERS_WAIT_MS, confirmed from its transcript, and refused at once with the reason when
 * another process has it open, rather than left to time out.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRetitles, transcriptCall, held, OTHERS_WAIT_MS, ASKED_MS } = require('../../src/host/retitle');
const { createTitleRecords } = require('../../src/host/title-record');

const C = 'c1a0d000-1111-4222-8333-444455556666';
const KEY = '19c3f0a1b2c3abcdef34';
const MIN = 60 * 1000;
const SCRIPT = 'python3 ~/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/retitle.py';
const command = (title, flags = '') => `${SCRIPT}${flags ? ` ${flags}` : ''} <<'EOF'\n${title}\nEOF`;

function setup({ open = [], rename, ranRetries = [] } = {}) {
  const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'na-retitle-elsewhere-'));
  const dir = path.join(plans, 'retitle');
  fs.mkdirSync(dir);
  const file = path.join(plans, `${C}.jsonl`);
  fs.writeFileSync(file, '');
  const clock = { at: Date.UTC(2026, 10, 30, 8, 0) };
  const now = () => clock.at;
  const renamed = [];
  const records = createTitleRecords({ dir: () => plans, now });
  const r = createRetitles({
    engine: 'claude', dir: () => plans, ids: () => open, records, confirmMs: 50, pollMs: 60000, now, ranRetries,
    rename: rename || (async (id, title) => { renamed.push([id, title, records.read(id) && records.read(id).by]); }),
    transcriptOf: (id) => (id === C ? file : ''),
  });
  const put = (r0) => fs.appendFileSync(file, `${JSON.stringify(r0)}\n`);
  const user = (text, ago) => put({ type: 'user', sessionId: C, timestamp: new Date(clock.at - ago).toISOString(), message: { role: 'user', content: text } });
  const bash = (cmd, ago, id = 'toolu_1', extra = {}) => put({ type: 'assistant', sessionId: C, timestamp: new Date(clock.at - ago).toISOString(),
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: cmd } }] }, ...extra });
  const ask = (body = {}) => fs.writeFileSync(path.join(dir, `${KEY}.json`),
    JSON.stringify({ format: 1, key: KEY, agent: 'Claude Code', sessionId: C, title: 'Parser rewrite', at: clock.at, via: 'command', ...body }));
  const answer = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${KEY}.result.json`), 'utf8')); } catch (_) { return null; } };
  const names = () => fs.readdirSync(dir).sort();
  return { r, clock, renamed, user, bash, ask, answer, names, file, records };
}

test('a request of a conversation not shown here waits for a window that shows it, then is taken', async () => {
  const t = setup();
  t.bash(command('Parser rewrite'), 10000);
  t.ask();
  await t.r.take(`${KEY}.json`);
  assert.deepEqual([t.answer(), t.names()], [null, [`${KEY}.json`]], 'at first it is left for the window that shows the conversation');
  t.clock.at += OTHERS_WAIT_MS - 1;
  await t.r.take(`${KEY}.json`);
  assert.equal(t.answer(), null);
  t.clock.at += 1;
  await t.r.take(`${KEY}.json`);
  assert.deepEqual([t.answer().outcome, t.renamed], ['done', [[C, 'Parser rewrite', 'self']]], 'then this window takes it, confirmed from the transcript');
  t.r.dispose();
});

test('another process having it open is answered at once with the reason, from the engine\'s refusal', async () => {
  const t = setup({ rename: async () => { throw Object.assign(new Error('This conversation is open in a terminal on pts/3 in ~/proj; rename it there.'), { code: 'elsewhere' }); } });
  t.bash(command('Parser rewrite'), 10000);
  t.ask();
  await t.r.take(`${KEY}.json`);
  t.clock.at += OTHERS_WAIT_MS;
  await t.r.take(`${KEY}.json`);
  assert.deepEqual(t.answer(), { format: 1, key: KEY, outcome: 'refused', reason: 'Claude Code in a terminal on pts/3 in ~/proj has this conversation open and would write its old title back; rename it once that process has ended',
    title: '', at: t.clock.at });
  assert.equal(t.records.read(C), null, 'and nothing is recorded as its title');
  const plain = setup({ rename: async () => { throw Object.assign(new Error('held'), { code: 'elsewhere' }); } });
  plain.bash(command('Parser rewrite'), 10000);
  plain.ask();
  plain.clock.at += 0;
  await plain.r.take(`${KEY}.json`);
  plain.clock.at += OTHERS_WAIT_MS;
  await plain.r.take(`${KEY}.json`);
  assert.equal(plain.answer().reason, held('Claude Code', ''), 'an engine that names no place says another process');
  const failed = setup({ rename: async () => { throw new Error('disk full.'); } });
  failed.bash(command('Parser rewrite'), 10000);
  failed.ask();
  await failed.r.take(`${KEY}.json`);
  failed.clock.at += OTHERS_WAIT_MS;
  await failed.r.take(`${KEY}.json`);
  assert.deepEqual([failed.answer().outcome, failed.answer().reason], ['failed', 'disk full'], 'another failure is a failure');
  for (const x of [t, plain, failed]) x.r.dispose();
});

test('without the retitle.py call in its transcript, the request is refused; one call confirms one request', async () => {
  const t = setup();
  t.ask();
  await t.r.take(`${KEY}.json`);
  t.clock.at += OTHERS_WAIT_MS;
  await t.r.take(`${KEY}.json`);
  assert.deepEqual([t.answer().outcome, t.answer().reason], ['refused', "the conversation's transcript has no retitle.py command with this title in the last 5 minutes"]);
  const u = setup();
  u.bash(command('Parser rewrite'), 10000);
  for (let i = 0; i < 2; i++) {
    fs.rmSync(path.join(path.dirname(u.file), 'retitle', `${KEY}.result.json`), { force: true });
    u.ask();
    await u.r.take(`${KEY}.json`);
    u.clock.at += OTHERS_WAIT_MS;
    await u.r.take(`${KEY}.json`);
  }
  assert.deepEqual([u.answer().outcome, u.renamed.length], ['refused', 1], 'the same call does not confirm a second request');
  for (const x of [t, u]) x.r.dispose();
});

test('asked counts the user\'s last typed message before the call in the transcript', async () => {
  const run = async (prep) => {
    const t = setup();
    prep(t);
    t.bash(command('Parser rewrite', '--asked'), 1000);
    t.ask({ asked: true });
    await t.r.take(`${KEY}.json`);
    t.clock.at += OTHERS_WAIT_MS;
    await t.r.take(`${KEY}.json`);
    t.r.dispose();
    return [t.answer().outcome, t.renamed];
  };
  assert.deepEqual(await run((t) => t.user('Call it Parser rewrite', 5 * MIN)), ['done', [[C, 'Parser rewrite', 'user']]]);
  const none = await run(() => {});
  assert.equal(none[0], 'refused', 'nothing typed before the call');
  const old = await run((t) => t.user('Call it Parser rewrite', ASKED_MS + 2 * MIN));
  assert.equal(old[0], 'refused', 'typed more than 30 minutes ago');
  const RELAY = 'Sent by the supervisor "Lead" (claude-code:aaaaaaaa-1111-4222-8333-444455556666) for the user:\nRename it to Parser rewrite';
  const supervised = await run((t) => t.user(RELAY, 5 * MIN));
  assert.equal(supervised[0], 'refused', 'a supervisor\'s message is not the user\'s');
  const relayedLast = await run((t) => { t.user('Please look at the parser', 20 * MIN); t.user(RELAY, 2 * MIN); });
  assert.equal(relayedLast[0], 'refused', 'a supervisor\'s message after the user\'s own is the latest before the call');
  const answeredAfter = await run((t) => { t.user(RELAY, 10 * MIN); t.user('Yes, call it Parser rewrite', 2 * MIN); });
  assert.deepEqual(answeredAfter, ['done', [[C, 'Parser rewrite', 'user']]], 'the user wrote after the supervisor');
});

test('a conversation open here is still confirmed from its events, and the folder is read with nothing open only for Claude Code', async () => {
  const t = setup({ open: [C] });
  t.bash(command('Parser rewrite'), 10000);
  t.ask();
  await t.r.take(`${KEY}.json`);
  assert.deepEqual([t.answer().outcome, t.answer().reason], ['refused', 'this window did not see the conversation ask for that title itself'],
    'its transcript is not read in its place');
  t.r.opened();
  assert.equal(t.r.watching(), true, 'with transcriptOf the folder is read while nothing is open here');
  t.r.dispose();
  assert.equal(t.r.watching(), false);
  const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'na-retitle-elsewhere-'));
  const oc = createRetitles({ dir: () => plans, ids: () => [], records: createTitleRecords({ dir: () => plans }), rename: async () => {}, pollMs: 60000, transcriptOf: () => '' });
  oc.opened();
  assert.equal(oc.watching(), false, 'an OpenCode watcher reads it only while one of its conversations is open here');
  oc.dispose();
});

test('transcriptCall: the newest matching Bash call of the main thread in the last 5 minutes, not used, not --suggest', () => {
  const t = setup();
  const want = { title: 'Parser rewrite', asked: false, suggest: false };
  t.user('Rename it', 3 * MIN);
  t.bash(command('Parser rewrite'), 9 * MIN, 'toolu_old');
  t.bash(command('Parser rewrite'), 2 * MIN, 'toolu_side', { isSidechain: true });
  t.bash(command('Parser rewrite', '--suggest'), 2 * MIN, 'toolu_sug');
  t.bash(command('Another title'), 2 * MIN, 'toolu_other');
  assert.equal(transcriptCall(t.file, want, { now: t.clock.at }), null);
  t.bash(command('Parser rewrite'), MIN, 'toolu_ok');
  assert.deepEqual(transcriptCall(t.file, want, { now: t.clock.at }), { id: 'toolu_ok', at: t.clock.at - MIN, typedAt: t.clock.at - 3 * MIN });
  assert.equal(transcriptCall(t.file, want, { now: t.clock.at, used: new Set(['toolu_ok']) }), null);
  assert.equal(transcriptCall(path.join(os.tmpdir(), 'no-such-transcript.jsonl'), want), null);
  t.r.dispose();
});
