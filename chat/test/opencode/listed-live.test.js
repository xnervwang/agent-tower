// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * listSessions marks `live` (src/engines/contract.js) the conversations this OpenCode integration has open on the
 * OpenCode process that runs now, against the recording of OpenCode 1.19.6 that fake-agent.js replays.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('./fake-agent');

const V1 = { major: 1, minor: 19, patch: 6, text: '1.19.6' };
const ID = 'ses_df3c71e7dffeqHMoF0MwSdAou5';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-oc-live-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter('v1-load.jsonl');
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V1 }), startAcp: starter.start, idleStopMs: 0 });
  t.after(() => oc.dispose());
  return { oc, agents: starter.agents };
}

const liveOf = async (oc) => ((await oc.listSessions()).find((r) => r.id === ID) || {}).live;

test('a conversation open on the running OpenCode is live; one not open, let go of, or whose OpenCode stopped is not', async (t) => {
  const { oc, agents } = setup(t);
  assert.equal(await liveOf(oc), undefined, 'listed but not open');
  const s = await oc.openSession(ID);
  assert.equal(await liveOf(oc), true, 'open on the OpenCode that runs');
  agents[0].child.kill();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await liveOf(oc), undefined, 'once that OpenCode stopped, until the conversation is loaded on the next one');
  const again = await oc.openSession(ID);
  assert.equal(again, s);
  s.dispose();
  assert.equal(await liveOf(oc), undefined, 'let go of');
});
