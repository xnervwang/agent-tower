// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96s-codex-leftovers.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   turn/start "subagent"            a turn that starts sub-agent CHILD, which then asks to run a command; the turn's reply
 *                                    names the decision it got
 *   turn/start "edit-choice"         a file change approval that asks to write under /w/src; the reply names the decision
 *   turn/start "nonblocking"         an input request Codex answers by itself in 30 s (isBlocking false)
 *   turn/start "mcp-approval"        Codex asking, through an elicitation, to approve the docs server's search tool
 *   turn/start "settings-elsewhere"  another client changes the thread's settings during the turn; with
 *                                    FAKE_CODEX_ONE_WRITE=1 the answer and all of the turn go out in one write
 *   turn/start "unarchived"          another client takes UNARCHIVED out of the archive
 *   thread/settings/update           answered, and written to the request log like every request; refused with
 *                                    FAKE_CODEX_SETTINGS_REFUSE=1, an error other than a missing method; with
 *                                    FAKE_CODEX_SETTINGS_THEN, the JSON of the settings another client sets right after
 *                                    (thread/settings/updated), then thread/name/updated naming the thread THEN_READ,
 *                                    all in the answer's write, as a reader that was busy reads them together
 *   thread/name/set of EPHEMERAL     refused as Codex refuses a thread it keeps nothing of
 *   thread/turns/list                the turns of a thread the stand-in started or resumed, oldest first for "asc"
 *   skills/list                      the JSON of FAKE_CODEX_SKILL_LIST, as Codex's answer for the folder asked
 *   config/read                      the JSON of FAKE_CODEX_CONFIG as the config, when it is set
 *   thread/read                      with the rollout path FAKE_CODEX_ROLLOUT, when it is set
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const CHILD = '01a2cccc-0000-7000-8000-0000000000c1';
const EPHEMERAL = '01a2eeee-0000-7000-8000-0000000000e9';
const UNARCHIVED = '01a2aaaa-0000-7000-8000-0000000000a1';
/* The name a thread/settings/update's FAKE_CODEX_SETTINGS_THEN lines end with: once the page has it, all of them are read. */
const THEN_READ = 'Settings read';

/* Runs fn with what it writes held, and writes it all at once at its end. */
function inOneWrite(fn) {
  const write = process.stdout.write;
  const parts = [];
  process.stdout.write = (s) => { parts.push(String(s)); return true; };
  try { fn(); } finally { process.stdout.write = write; }
  if (parts.length) process.stdout.write(parts.join(''));
}

const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (t) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: t }, completedAtMs: Date.now() });
  const end = () => n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'subagent') {
    n('item/completed', { item: { type: 'collabAgentToolCall', id: 'sp1', tool: 'spawnAgent', prompt: 'Check the tests', receiverThreadIds: [CHILD],
      agentsStates: { [CHILD]: { status: 'running', message: null } }, status: 'completed' }, completedAtMs: Date.now() });
    const r = await fake.ask('item/commandExecution/requestApproval', { threadId: CHILD, turnId: 'child-turn', itemId: 'cc1', startedAtMs: Date.now(),
      command: 'make test', cwd: '/w', reason: 'runs the tests' });
    reply(`The sub-agent was told ${r && r.decision}.`);
  } else if (text === 'edit-choice') {
    const change = { path: '/w/src/a.js', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-a\n+b' };
    n('item/started', { item: { type: 'fileChange', id: 'f3', status: 'inProgress', changes: [change] }, startedAtMs: Date.now() });
    const r = await fake.ask('item/fileChange/requestApproval', { threadId, turnId, itemId: 'f3', startedAtMs: Date.now(), reason: 'fixes the bug', grantRoot: '/w/src' });
    reply(`The file change was told ${r && r.decision}.`);
  } else if (text === 'nonblocking') {
    const r = await fake.ask('item/tool/requestUserInput', { threadId, turnId, itemId: 'q2', isBlocking: false, autoResolutionMs: 30000,
      questions: [{ id: 'pick', header: 'Pick', question: 'Which one?', isOther: false, isSecret: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }] });
    reply(`Picked ${r && r.answers && r.answers.pick ? r.answers.pick.answers.join(',') : 'nothing'}.`);
  } else if (text === 'mcp-approval') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'docs', mode: 'form', message: 'Allow the docs server to run search?',
      requestedSchema: { type: 'object', properties: {} }, _meta: { codex_approval_kind: 'mcp_tool_call', tool_name: 'search' } });
    reply(`The tool call was ${r && r.action}.`);
  } else if (text === 'settings-elsewhere') {
    fake.send({ method: 'thread/settings/updated', params: { threadId, threadSettings: { model: 'gpt-mini', effort: 'low', modelProvider: PROVIDER } } });
    reply('Settings changed elsewhere.');
  } else if (text === 'unarchived') {
    fake.send({ method: 'thread/unarchived', params: { threadId: UNARCHIVED } });
    reply('Unarchived elsewhere.');
  }
  end();
}

const TEXTS = new Set(['subagent', 'edit-choice', 'nonblocking', 'mcp-approval', 'settings-elsewhere', 'unarchived']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    const answer = () => fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    /* Only a turn that asks nothing runs to its end at once. */
    if (process.env.FAKE_CODEX_ONE_WRITE === '1') inOneWrite(() => { answer(); run(params.threadId, turnId, textOf(params), fake); });
    else { answer(); setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); }); }
    return true;
  }
  if (method === 'thread/settings/update') {
    const then = process.env.FAKE_CODEX_SETTINGS_THEN ? JSON.parse(process.env.FAKE_CODEX_SETTINGS_THEN) : null;
    inOneWrite(() => {
      if (process.env.FAKE_CODEX_SETTINGS_REFUSE === '1') fake.fail('thread/settings/update failed: the thread is busy');
      else fake.reply({});
      if (then) {
        fake.send({ method: 'thread/settings/updated', params: { threadId: params.threadId, threadSettings: { modelProvider: PROVIDER, ...then } } });
        fake.send({ method: 'thread/name/updated', params: { threadId: params.threadId, threadName: THEN_READ } });
      }
    });
    return true;
  }
  if (method === 'skills/list' && process.env.FAKE_CODEX_SKILL_LIST) {
    fake.reply({ data: [{ cwd: (params.cwds || [])[0] || '/w', skills: JSON.parse(process.env.FAKE_CODEX_SKILL_LIST), errors: [] }] });
    return true;
  }
  if (method === 'config/read' && process.env.FAKE_CODEX_CONFIG) { fake.reply({ config: JSON.parse(process.env.FAKE_CODEX_CONFIG) }); return true; }
  if (method === 'thread/read' && process.env.FAKE_CODEX_ROLLOUT && !params.includeTurns) {
    fake.reply({ thread: { ...(fake.threads.get(params.threadId) || fake.thread(params.threadId, '/w')), turns: [], path: process.env.FAKE_CODEX_ROLLOUT } });
    return true;
  }
  if (method === 'thread/name/set' && params.threadId === EPHEMERAL) {
    fake.fail(`ephemeral thread does not support metadata updates: ${EPHEMERAL}`);
    return true;
  }
  if (method === 'thread/turns/list') {
    const t = fake.threads.get(params.threadId);
    if (!t) { fake.fail(`no rollout found for thread id ${params.threadId}`); return true; }
    const turns = (t.turns || []).slice();
    if (params.sortDirection !== 'asc') turns.reverse();
    fake.reply({ data: turns.map((x) => ({ ...x, items: params.itemsView === 'full' ? x.items : [], itemsView: params.itemsView || 'summary' })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle, CHILD, EPHEMERAL, UNARCHIVED, THEN_READ };
