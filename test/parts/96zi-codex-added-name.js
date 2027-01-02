// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that comes into the Codex engine's sight from elsewhere with no name is named as Codex's own page names
 * one it adds to its list (src/engines/codex/added-title.js), against the stand-in app-server with test/fake-codex/agents.js
 * and test/fake-codex/added.js:
 *
 * - one Codex reports started that has words in it already is named from its preview, by the rule of a first message
 *   (thread/name/set); one with nothing in it yet, one that has a name, a fork, one open here and one Codex reports
 *   renamed first are not;
 * - a sub-agent a turn spawns with a call that gives its prompt is named from that prompt, and the agent map still shows
 *   it by the name Codex's background agents panel gives it, made from its agent path; one Codex reports only by its activity, as its multi-agent v2 sub-agents come, has
 *   no prompt to be named by and is not read for one;
 * - a sub-agent a call names that Codex never reports started is read and named the same way.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const ELSEWHERE = '01a2f100-0000-7000-8000-0000000000e1';
const BLANK = '01a2f100-0000-7000-8000-0000000000e2';
const NAMED = '01a2f100-0000-7000-8000-0000000000e3';
const FORK = '01a2f100-0000-7000-8000-0000000000e4';
const RENAMED = '01a2f100-0000-7000-8000-0000000000e5';
const EPHEMERAL = '01a2f100-0000-7000-8000-0000000000e6';
const V2 = '01a2f100-0000-7000-8000-0000000000e7';
const UNREPORTED = '01a2f100-0000-7000-8000-0000000000e8';
const LAST = '01a2f100-0000-7000-8000-0000000000e9';

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'agents.js'), path.join(root, 'test', 'fake-codex', 'added.js')].join(path.delimiter);
  const { createEngine } = require(path.join(dir, 'index.js'));
  let rules = null;
  try { rules = require(path.join(dir, 'added-title.js')); } catch (e) { bad(`the rule of a name for a conversation added from elsewhere is not there: ${e.message.split('\n')[0]}`); }
  const log = path.join(tmp('codex-added-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const named = () => requests().filter((r) => r.method === 'thread/name/set').map((r) => [r.params.threadId, r.params.name]);
  const reads = (id) => requests().filter((r) => r.method === 'thread/read' && r.params.threadId === id).length;
  const until = async (test, n = 400) => { for (let i = 0; i < n && !(await test()); i++) await wait(10); return test(); };
  const thread = (id, more) => ({ id, sessionId: id, name: null, preview: '', cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, status: { type: 'idle' },
    model: 'gpt-test', modelProvider: 'test', source: 'appServer', path: null, ephemeral: false, parentThreadId: null, forkedFromId: null, turns: [], ...more });
  const started = (t) => ({ method: 'thread/started', params: { thread: t } });

  /* ── the rules alone ── */
  if (rules) {
    eq([rules.blank(thread(BLANK)), rules.blank(thread(BLANK, { preview: 'Hi' })), rules.blank(thread(BLANK, { ephemeral: true })), rules.blank(thread(BLANK, { forkedFromId: NAMED })),
      rules.blank(thread(BLANK, { source: { subAgent: { thread_spawn: { parent_thread_id: NAMED } } } }))],
    [true, false, false, false, false], 'a thread just started with nothing in it is left alone, as Codex\'s page leaves it; one with words, an ephemeral one, a fork and a sub-agent are not');
    eq([rules.parentOf(thread(V2, { parentThreadId: NAMED })), rules.parentOf(thread(V2, { source: { subAgent: { thread_spawn: { parent_thread_id: FORK } } } })), rules.parentOf(thread(V2))],
      [NAMED, FORK, ''], 'a sub-agent\'s parent from the thread or from its source');
  }

  const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extras } }], env: process.env });
  try {
    const parent = await engine.createSession('/w', {});
    const notify = (notes) => parent._server.request('test/notify', { notes });

    /* ── threads Codex reports started ── */
    await notify([
      started(thread(BLANK)),
      started(thread(NAMED, { name: 'Kept name', preview: 'Something else' })),
      started(thread(FORK, { preview: 'Look into the failing import', forkedFromId: NAMED })),
      started(thread(EPHEMERAL, { ephemeral: true })),
      started(thread(parent.id, { preview: 'Look into the failing import' })),
      { method: 'thread/name/updated', params: { threadId: RENAMED, threadName: 'Picked by the user' } },
      started(thread(RENAMED, { preview: 'Look into the failing import' })),
      started(thread(ELSEWHERE, { preview: 'Look into the failing import\nof the October statement.' })),
    ]);
    eq(await until(() => named().some(([id]) => id === ELSEWHERE)), true, 'one started elsewhere with words in it gets a name');
    eq(named(), [[ELSEWHERE, 'Look into the failing import of the October statement.']],
      'named from its preview in one line by the rule of a first message, and none of the others is: one with nothing in it yet, one with a name, a fork, an ephemeral one with no words, one open here, one renamed first');

    /* ── a sub-agent spawned with a call that gives its prompt ── */
    fs.writeFileSync(log, '');
    const pev = [];
    parent.on((ev) => pev.push(ev));
    await parent.send('spawn');
    const kid = (pev.find((e) => e.type === 'subagent') || {}).childId;
    eq(await until(() => named().some(([id]) => id === kid)), true, 'the sub-agent gets a name');
    eq(named().filter(([id]) => id !== parent.id), [[kid, 'Check that the October totals add up.']], 'from the prompt of the call that spawned it');
    eq((await parent.subagents()).map((c) => c.title), ['Verify totals'], 'and the agent map shows it by the name Codex\'s background agents panel makes of its agent path all the same');
    const { sessionInfoOf } = require(path.join(dir, 'mapper.js'));
    const row = sessionInfoOf(thread(kid, { name: 'Check that the October totals add up.', agentNickname: 'Boyle', parentThreadId: parent.id,
      source: { subAgent: { thread_spawn: { parent_thread_id: parent.id, agent_nickname: 'Boyle' } } } }));
    eq([row && row.kind, row && row.title], ['subagent', 'Boyle'], 'as the session list does once Codex has the name');

    /* ── one reported only by its activity, and one a call names that Codex never reports started ── */
    fs.writeFileSync(log, '');
    await parent._server.request('test/readable', { thread: thread(UNREPORTED, { source: { subAgent: { thread_spawn: { parent_thread_id: parent.id, agent_nickname: 'Noether' } } }, agentNickname: 'Noether' }) });
    await notify([
      { method: 'item/completed', params: { threadId: parent.id, turnId: 'turn-x', item: { type: 'subAgentActivity', id: 'act-v2', kind: 'started', agentThreadId: V2, agentPath: '/root/sum' } } },
      { method: 'item/completed', params: { threadId: parent.id, turnId: 'turn-x', item: { type: 'collabAgentToolCall', id: 'collab-9', tool: 'spawnAgent', status: 'completed',
        senderThreadId: parent.id, receiverThreadIds: [UNREPORTED], prompt: '  Sum the November rows.  ' } } },
      started(thread(LAST, { preview: 'Last one' })),
    ]);
    eq(await until(() => named().some(([id]) => id === UNREPORTED) && named().some(([id]) => id === LAST)), true, 'the one a call names is read and named');
    eq([named().filter(([id]) => id !== LAST), reads(V2), reads(UNREPORTED)], [[[UNREPORTED, 'Sum the November rows.']], 0, 1],
      'from that call\'s prompt; the one Codex reports only by its activity has no prompt, is not read and gets no name');
  } finally {
    await engine.dispose();
  }
};
