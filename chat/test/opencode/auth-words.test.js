// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn OpenCode fails with no more than "provider authentication required" (its ACP's words for any refused sign-in,
 * packages/cli/src/acp/translate.ts) ends with the words the provider gave, read from the session's export, as a
 * reopened conversation shows them: a model the account may not use is a model not enabled, an expired token a sign-in
 * to renew. When the export has none, the turn ends with OpenCode's words.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter, loadScript } = require('./fake-agent');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const SID = 'ses_df3450000ffeFakeSession025';
const REFUSED = { code: -32000, message: 'provider authentication required', data: {} };

function setup(t, exported) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-auth-words-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = [...loadScript('v2-retry.jsonl').filter((e) => e.on !== 'session/prompt'), { on: 'session/prompt', error: REFUSED }];
  const starter = fakeStarter(script);
  const calls = [];
  const execFile = (file, args, opts, cb) => {
    calls.push(args);
    if (args[0] === 'session' && args[1] === 'export' && args[2] === SID && exported) return cb(null, JSON.stringify(exported), '');
    return cb(Object.assign(new Error('Command failed'), { code: 1 }), '', 'Session not found');
  };
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: starter.start, idleStopMs: 0, execFile, isAlive: () => false });
  t.after(() => oc.dispose());
  return { oc, calls };
}

const failedWith = (error) => ({ info: { id: SID }, messages: [
  { id: 'msg_fake_u1', type: 'user', time: { created: 1797370530000 }, content: [{ type: 'text', text: 'Say OK.' }] },
  { id: 'msg_fake_i1', type: 'idle', time: { created: 1797370531000 }, outcome: 'failed', error },
] });

async function turnEnd(t, exported) {
  const { oc, calls } = setup(t, exported);
  const s = await oc.createSession(CWD, {});
  const ends = [];
  s.on((e) => { if (e && e.type === 'turnEnd') ends.push(e); });
  await s.send('Say OK.');
  const until = Date.now() + 5000;
  while (!ends.length && Date.now() < until) await new Promise((r) => setTimeout(r, 5));
  assert.equal(ends.length, 1, 'the turn ended');
  return { end: ends[0], calls };
}

test("a model the account may not use: the provider's words, as a model not enabled", async (t) => {
  const words = "You don't have access to the model with the specified model ID.";
  const { end, calls } = await turnEnd(t, failedWith({ type: 'provider.auth', message: words, status: 403 }));
  assert.ok(calls.some((a) => a[0] === 'session' && a[1] === 'export' && a[2] === SID), 'the export was read');
  assert.deepEqual([end.reason, end.error.kind, end.error.message], ['error', 'modelNotEnabled', words]);
});

test("an expired token: the provider's words, as a sign-in", async (t) => {
  const words = 'The security token included in the request is expired';
  const { end } = await turnEnd(t, failedWith({ type: 'provider.auth', message: words, status: 403 }));
  assert.deepEqual([end.error.kind, end.error.message], ['auth', words]);
});

test("with no export to read, OpenCode's own words", async (t) => {
  const { end } = await turnEnd(t, null);
  assert.deepEqual([end.error.kind, end.error.message], ['auth', 'provider authentication required']);
});
