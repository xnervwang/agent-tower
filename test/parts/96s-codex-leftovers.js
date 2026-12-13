// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation tells the page beyond its turns, against the stand-in app-server with
 * test/fake-codex/leftovers.js: the approval policy and sandbox it runs with, a model or effort picked here kept in the
 * conversation's own settings and one changed elsewhere followed, the four answers of a file change, how a question
 * waits (one Codex answers by itself, an MCP tool's call to approve), a sub-agent's request shown in the conversation
 * that started it, a conversation unarchived elsewhere, a rename Codex cannot keep, a replay read a page of turns at a
 * time, and a listed row's goal on its first listing.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'leftovers.js');
  const goalsExtra = path.join(root, 'test', 'fake-codex', 'goals.js');
  const { CHILD, EPHEMERAL, UNARCHIVED } = require(extra);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-leftovers-log'), 'requests.jsonl');
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const channel = (env = {}) => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, ...env } });
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');

  const engine = createEngine({ channels: () => [channel()], env: process.env });
  try {
    await section('the approval policy and sandbox', async () => {
      const conv = await engine.createSession('/w');
      const sandbox = { type: 'readOnly', networkAccess: false };
      eq(conv.policy(), { approvalPolicy: 'on-request', sandbox }, 'policy() is the approval policy and sandbox Codex reported when the conversation started');
      const mode = conv.options().find((o) => o.id === 'mode');
      eq(mode.values.find((v) => v.value === 'default').description, 'Uses Codex\'s own approval and sandbox settings: on-request, read only',
        'and the Codex settings mode says what they are');
      await conv.setOption('mode', 'full-access');
      eq(conv.policy(), { approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } }, 'a mode of its own gives its own policy and sandbox');
      conv.dispose();
    });

    await section('a model or effort picked here, and one changed elsewhere', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.setModel('codex/gpt-mini');
      await conv.setOption('effort', 'low');
      await until(() => sent('thread/settings/update').filter((p) => p.threadId === conv.id).length >= 2);
      eq(sent('thread/settings/update').filter((p) => p.threadId === conv.id), [{ threadId: conv.id, model: 'gpt-mini', effort: 'medium' }, { threadId: conv.id, model: 'gpt-mini', effort: 'low' }],
        'a model or effort picked here goes into the conversation\'s own settings at once, so a reload before the next message keeps it');
      await conv.setModel('codex/gpt-test');
      const before = evs.filter((e) => e.type === 'options').length;
      await conv.send('settings-elsewhere');
      eq([conv.getModel(), conv.options().find((o) => o.id === 'effort').value, evs.filter((e) => e.type === 'options').length > before],
        ['codex/gpt-mini', 'low', true], 'a model and effort another client sets become the conversation\'s, and its options are sent again');
      conv.dispose();
    });

    await section('a file change\'s answers', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('edit-choice');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq([ask.request.choices.map((c) => c.id), /under \/w\/src for the rest of the conversation/.test(ask.request.detail)],
        [['accept', 'acceptForSession', 'decline', 'cancel'], true], 'a file change offers Codex\'s four answers, and says when Codex asks to write anywhere under a folder');
      conv.respondPermission(ask.requestId, 'cancel');
      await end;
      eq([replyOf(evs), evs.find((e) => e.type === 'permissionSettled')], ['The file change was told cancel.', { type: 'permissionSettled', requestId: ask.requestId, decision: 'deny', choice: 'cancel' }],
        'No, and stop the turn reaches Codex as its cancel');
      conv.dispose();
    });

    await section('how a question waits', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      let end = conv.send('nonblocking');
      await until(() => evs.some((e) => e.type === 'question'));
      const q = evs.find((e) => e.type === 'question');
      eq([q.blocking, q.autoResolveMs, conv.status], [false, 30000, 'working'],
        'a question Codex answers by itself when nobody does says so, with its countdown, and leaves the conversation working');
      conv.respondQuestion(q.requestId, { action: 'accept', content: { pick: 'b' } });
      await end;
      eq(replyOf(evs), 'Picked b.', 'it can still be answered');

      evs.length = 0;
      end = conv.send('mcp-approval');
      await until(() => evs.some((e) => e.type === 'question'));
      const m = evs.find((e) => e.type === 'question');
      eq([m.approval, m.blocking, conv.status, conv.waitingKind, conv.waitingTool], [{ tool: 'mcp__docs__search' }, undefined, 'waiting', 'permission', 'mcp__docs__search'],
        'Codex asking to approve an MCP tool\'s call is waiting for a permission, named as Codex\'s hooks name the tool');
      conv.respondQuestion(m.requestId, { action: 'accept', content: {} });
      await end;
      eq(replyOf(evs), 'The tool call was accept.', 'and accepting it approves the call');
      conv.dispose();
    });

    await section('a sub-agent\'s request', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('subagent');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq([ask.subagent, ask.request.command, conv.status], [{ childId: CHILD, title: 'Check the tests' }, 'make test', 'waiting'],
        'an approval a sub-agent asks for is shown in the conversation that started it, naming the sub-agent');
      conv.respondPermission(ask.requestId, 'allowOnce');
      await end;
      eq(replyOf(evs), 'The sub-agent was told accept.', 'and the answer reaches the sub-agent');
      conv.dispose();
    });

    await section('a conversation unarchived elsewhere', async () => {
      const conv = await engine.createSession('/w');
      const heard = [];
      const sub = engine.onDidChangeSessions((ev) => heard.push(ev));
      await conv.send('unarchived');
      await until(() => heard.some((ev) => ev.sessionId === UNARCHIVED));
      sub.dispose();
      eq(heard.some((ev) => ev.sessionId === UNARCHIVED), true, 'a conversation taken out of Codex\'s archive elsewhere has the list read again');
      conv.dispose();
    });

    await section('a rename Codex cannot keep', async () => {
      let err = null;
      try { await engine.renameSession(EPHEMERAL, 'New name'); } catch (e) { err = e; }
      eq(err && [err.code, err.message], ['unsupported', 'This conversation cannot be renamed: Codex keeps no record of it to hold the name.'],
        'renaming a conversation Codex keeps nothing of is refused in words the user can read');
    });

    await section('a replay', async () => {
      const id = '01a2bbbb-0000-7000-8000-0000000000b1';
      const conv = await engine.session(id, { cwd: '/w' });
      const events = await conv.history();
      const lists = sent('thread/turns/list').filter((p) => p.threadId === id);
      eq([events.filter((e) => e.type === 'userMessage').map((e) => e.text), events.filter((e) => e.type === 'text').map((e) => e.delta)], [['Earlier question'], ['Earlier answer']],
        'a conversation opened again replays its turns');
      eq([lists.length > 0 && lists.every((p) => p.itemsView === 'full' && p.sortDirection === 'asc'), sent('thread/read').filter((p) => p.threadId === id && p.includeTurns === true).length],
        [true, 0], 'read a page of turns at a time, oldest first with every item, not with the thread/read that Codex marks deprecated');
      eq((await engine.userMessages(id)).map((m) => m.text), ['Earlier question'], 'the user\'s messages are read the same way');
      conv.dispose();
      const old = createEngine({ channels: () => [{ ...channel(), env: { FAKE_CODEX_LOG: log } }], env: process.env });
      try {
        const replay = await old.readHistory(id);
        eq([replay.filter((e) => e.type === 'userMessage').map((e) => e.text), sent('thread/read').filter((p) => p.threadId === id && p.includeTurns === true).length > 0],
          [[], true], 'an app-server without thread/turns/list is read the old way');
      } finally { await old.dispose(); }
    });
  } finally {
    await engine.dispose();
  }

  await section('a listed row\'s goal, the first time it is listed', async () => {
    const goalsFile = path.join(tmp('codex-leftovers-goals'), 'goals.json');
    const listedId = '01a2ffff-0000-7000-8000-000000000001';
    fs.writeFileSync(goalsFile, JSON.stringify({ [listedId]: { threadId: listedId, objective: 'Keep the build green', status: 'paused', tokenBudget: null, tokensUsed: 10,
      timeUsedSeconds: 1, createdAt: 1797000000, updatedAt: 1797000050 } }));
    const withGoals = createEngine({ channels: () => [channel({ FAKE_CODEX_EXTRA: [extra, goalsExtra].join(path.delimiter), FAKE_CODEX_GOALS: goalsFile })], env: process.env });
    try {
      const row = (await withGoals.listSessions()).find((r) => r.id === listedId);
      eq(row && row.goal && [row.goal.status, row.goal.objective], ['paused', 'Keep the build green'], 'a row never listed before carries its goal on its first listing');
    } finally { await withGoals.dispose(); }
  });
};
