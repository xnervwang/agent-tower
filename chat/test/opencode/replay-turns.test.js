// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each replayed turn says the model and effort its reply came from, and how it ended, as OpenCode's export records
 * them: session/load replays neither. Recorded on 2.4.1: a conversation of three turns on three models, the last two
 * failing because the model is not enabled; one turn run with effort high; one turn stopped while its command ran.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const times = require('../../src/opencode/times');
const { fakeStarter } = require('./fake-agent');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const TURNS = 'ses_d845e0000ffeFakeSession006';
const EFFORT = 'ses_d845b0000ffeFakeSession005';
const STOPPED = 'ses_d845a0000ffeFakeSession004';
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

async function opened(t, name, id, exported = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-replay-turns-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(`${name}-load.jsonl`);
  const execFile = (file, args, opts, cb) => {
    if (exported && args[0] === 'session' && args[1] === 'export' && args[2] === id) return cb(null, fixture(`${name}-export.json`), '');
    return cb(Object.assign(new Error('Command failed'), { code: 1 }), '', 'Session not found');
  };
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: starter.start, idleStopMs: 0, execFile, isAlive: () => false, exportWaitMs: 2000 });
  t.after(() => oc.dispose());
  const s = await oc.openSession(id, { cwd: CWD });
  return s.history();
}

const of = (events, type) => events.filter((e) => e.type === type);

test('2.x: each replayed turn names the model its reply came from, not the conversation\'s current one', async (t) => {
  const events = await opened(t, 'v2-turns', TURNS);
  assert.deepEqual(of(events, 'turnStart').map((e) => e.modelId), [
    'amazon-bedrock/global.anthropic.claude-haiku-4-5-20251001-v1:0',
    'amazon-bedrock/au.anthropic.claude-sonnet-4-6',
    'amazon-bedrock/in.anthropic.claude-haiku-4-5-20251001-v1:0',
  ]);
  assert.deepEqual(of(events, 'turnStart').map((e) => 'effort' in e), [false, false, false], 'OpenCode\'s default effort is none of its own');
});

test('2.x: a replayed turn that failed ends in its error, drawn as a live failure is', async (t) => {
  const events = await opened(t, 'v2-turns', TURNS);
  const ends = of(events, 'turnEnd');
  assert.deepEqual(ends.map((e) => e.reason), ['endTurn', 'error', 'error']);
  assert.deepEqual(ends[1].error, { kind: 'modelNotEnabled', message: 'The provided model identifier is invalid.' });
  assert.deepEqual(ends[2].error, ends[1].error);
});

test('2.x: a replayed turn names the effort it ran at', async (t) => {
  const events = await opened(t, 'v2-effort', EFFORT);
  assert.deepEqual(of(events, 'turnStart').map((e) => [e.modelId, e.effort]), [['amazon-bedrock/global.anthropic.claude-sonnet-4-6', 'high']]);
  assert.deepEqual(of(events, 'turnEnd').map((e) => e.reason), ['endTurn']);
});

test('2.x: a replayed turn the user stopped ends as stopped, not as failed', async (t) => {
  const events = await opened(t, 'v2-stopped', STOPPED);
  assert.deepEqual(of(events, 'turnEnd').map((e) => [e.reason, 'error' in e]), [['aborted', false]]);
});

test('without the export the replay is drawn as before: no model, no outcome', async (t) => {
  const events = await opened(t, 'v2-turns', TURNS, false);
  assert.deepEqual(of(events, 'turnStart').map((e) => 'modelId' in e), [false, false, false]);
  assert.deepEqual(of(events, 'turnEnd').map((e) => e.reason), ['endTurn', 'endTurn', 'endTurn']);
});

test('1.x: the model, effort and error come from each assistant message\'s info', () => {
  const v1 = JSON.parse(fixture('v1-export.json'));
  const look = times.lookupOf(v1);
  const user = look.users[0].id;
  const turn = [
    { type: 'turnStart', turnId: 'replay-1', at: 1 },
    { type: 'userMessage', text: look.users[0].text, messageId: user, at: 1 },
    { type: 'turnEnd', turnId: 'replay-1', reason: 'endTurn', at: 2 },
  ];
  const ok = times.fillTurns(turn, [{}, { mid: user }, {}], look);
  assert.deepEqual([ok[0].modelId, ok[0].effort, ok[2].reason], ['amazon-bedrock/us.xai.grok-4.7', 'low', 'endTurn']);
  const failed = JSON.parse(JSON.stringify(v1));
  const reply = failed.messages.find((m) => m.info.role === 'assistant').info;
  delete reply.finish;
  reply.error = { name: 'APIError', data: { message: 'Too many requests, please wait before trying again.', statusCode: 429, isRetryable: true } };
  const bad = times.fillTurns(turn, [{}, { mid: user }, {}], times.lookupOf(failed));
  assert.deepEqual([bad[2].reason, bad[2].error], ['error', { kind: 'throttled', message: 'Too many requests, please wait before trying again.' }]);
  reply.error = { name: 'MessageAbortedError', data: { message: 'The operation was aborted.' } };
  const stopped = times.fillTurns(turn, [{}, { mid: user }, {}], times.lookupOf(failed));
  assert.deepEqual([stopped[2].reason, 'error' in stopped[2]], ['aborted', false]);
});
