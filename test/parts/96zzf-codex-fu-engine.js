// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine against what Codex's own panel does, with the stand-in app-server and test/fake-codex/fu-engine.js:
 *
 *   the model's questions (requestUserInput) require none of their answers, so that one skipped while another is
 *   answered is still an answer;
 *   Retry of a reply held for a safety check stops the turn, takes it back and sends its message again on the faster
 *   model, at the conversation's effort where that model has it and at low otherwise, with the message's context, or
 *   as Codex keeps the message of a turn another client started; with the turn over it only sets the next turn's
 *   model and effort; it fails when the turn cannot be stopped;
 *   a turn read back keeps the memories its reply cited, and the Auto-review stats of a turn this process saw end;
 *   the apps a conversation can use, for `$`, are those Codex says are accessible and enabled, page after page;
 *   the conversation stops its sub-agents on its own, and each reaches the window through the conversation host;
 *   a sub-agent's card gives its role, the model it was spawned with and its latest turn's lines;
 *   the agent map's Stop of a claude -p worker or a claude --bg session the conversation started goes to the engine.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'fu-engine.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const native = require(path.join(dir, 'native.js'));
  const { historyEvents } = require(path.join(dir, 'mapper.js'));
  const { formFields, formContent } = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
  const has = (file) => fs.existsSync(path.join(dir, file));
  const log = path.join(tmp('codex-fu-engine-log'), 'requests.jsonl');
  const sent = (method) => (fs.existsSync(log) ? readJsonLines(log) : []).filter((r) => r.method === method).map((r) => r.params);
  const channel = () => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } });
  const until = async (fn, tries = 500) => { for (let i = 0; i < tries && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const of = (list, threadId) => list.filter((p) => p.threadId === threadId);

  await section('the questions of request_user_input', async () => {
    const form = native.userInputFormOf([
      { id: 'db', header: 'Database', question: 'Which database?', isOther: true, options: [{ label: 'Postgres', description: '' }, { label: 'SQLite', description: '' }] },
      { id: 'why', header: 'Reason', question: 'Why that one?', isOther: false, options: [] }]);
    eq(form.schema.required, undefined, 'the form names no question as required: Codex\'s panel lets each one be skipped');
    const fields = formFields(form.schema);
    eq(fields.filter((f) => !/_custom$/.test(f.key)).map((f) => [f.key, f.required]), [['db', false], ['why', false]], 'so the page draws none of them as required');
    const { content, errors } = formContent(fields, { db: 'SQLite', why: '' });
    eq(errors, [], 'one answered and one skipped is an answer the page sends, not one refused as needing an answer');
    eq(content.db, 'SQLite', 'with the question answered');
  });

  const engine = createEngine({ channels: () => [channel()], env: process.env });
  try {
    await section('Retry of a held reply while its turn runs', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.setOption('effort', 'high');
      conv.send('buffer');
      await until(() => evs.some((e) => e.type === 'turnStart'));
      const turnId = evs.find((e) => e.type === 'turnStart').turnId;
      const first = of(sent('turn/start'), conv.id).pop();
      eq(typeof conv.retrySafetyBuffered, 'function', 'the conversation retries a held reply');
      const end = await conv.retrySafetyBuffered({ turnId, model: 'gpt-mini' });
      eq(of(sent('turn/interrupt'), conv.id).map((p) => p.turnId), [turnId], 'the held turn is stopped');
      eq(of(sent('thread/revert'), conv.id).map((p) => p.beforeTurnId), [turnId], 'and taken back, it and nothing before it');
      const again = of(sent('turn/start'), conv.id).pop();
      eq([again.turnTrigger, again.model, again.effort], ['safety_buffer_retry', 'gpt-mini', 'low'],
        'its message goes again as a turn of trigger safety_buffer_retry on the faster model, at low where that model has not the conversation\'s effort');
      eq([again.input, again.additionalContext], [first.input, first.additionalContext], 'with the same input and context as the turn it takes the place of');
      const lists = sent('model/list').filter((p) => p.includeHidden === true);
      eq(lists.length > 0, true, 'the faster model\'s efforts are read with the hidden models too');
      eq([end && end.type, end && end.reason, end && end.turnId !== turnId], ['turnEnd', 'endTurn', true], 'and it resolves with the end of the turn that ran again');
      eq(evs.filter((e) => e.type === 'userMessage').length, 1, 'the message is not given a second time: the held turn\'s rows stay');
      eq(conv.getModel(), 'codex/gpt-mini', 'and the conversation goes on with the faster model');
    });

    await section('Retry keeps an effort the faster model has, and with the turn over only sets the next one', async () => {
      const conv = await engine.createSession('/w');
      await conv.setOption('effort', 'medium');
      const done = await conv.send('plain');
      const before = of(sent('turn/start'), conv.id).length;
      const r = await conv.retrySafetyBuffered({ turnId: done.turnId, model: 'gpt-mini' });
      eq(r, null, 'a turn that is over is not run again');
      eq(of(sent('turn/start'), conv.id).length, before, 'no turn starts');
      eq(of(sent('thread/settings/update'), conv.id).filter((p) => p.model).pop(), { threadId: conv.id, model: 'gpt-mini', effort: 'medium' },
        'the next turn\'s model and effort are set, the effort kept where the faster model has it');
      await conv.retrySafetyBuffered({ turnId: done.turnId, model: 'gpt-other' });
      eq(of(sent('thread/settings/update'), conv.id).filter((p) => p.model).pop(), { threadId: conv.id, model: 'gpt-other', effort: 'low' },
        'and at low on a model that has no efforts to pick from');
    });

    await section('Retry of a turn another client started', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.send('elsewhere');
      await until(() => evs.filter((e) => e.type === 'turnStart').length >= 2);
      const turnId = evs.filter((e) => e.type === 'turnStart')[1].turnId;
      await conv.retrySafetyBuffered({ turnId, model: 'gpt-mini' });
      const again = of(sent('turn/start'), conv.id).pop();
      eq([again.turnTrigger, again.input, again.additionalContext], ['safety_buffer_retry', [{ type: 'text', text: 'From another window.', text_elements: [] }], undefined],
        'its message goes again as Codex keeps it, with the context Codex holds');
    });

    await section('Retry where Codex has no revert', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      conv.send('buffer-old');
      await until(() => evs.some((e) => e.type === 'turnStart'));
      const turnId = evs.find((e) => e.type === 'turnStart').turnId;
      await conv.retrySafetyBuffered({ turnId, model: 'gpt-mini' });
      eq(of(sent('thread/rollback'), conv.id).map((p) => p.numTurns), [1], 'the turn is rolled back, one turn, as Codex\'s panel does without a revert');
    });

    await section('Retry that cannot stop the turn', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      conv.send('buffer-stuck');
      await until(() => evs.some((e) => e.type === 'turnStart'));
      const turnId = evs.find((e) => e.type === 'turnStart').turnId;
      let refused = null;
      try { await conv.retrySafetyBuffered({ turnId, model: 'gpt-mini' }); } catch (e) { refused = e; }
      eq([!!refused, of(sent('thread/revert'), conv.id).length], [true, 0], 'it rejects, taking nothing back, for the page to say it could not retry');
    });

    await section('a turn read back', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const live = await conv.send('figures');
      const stats = { acceptedCount: 1, rejectedCount: 1, totalDurationMs: 800, commands: [
        { command: 'cat README.md', decision: 'accepted', durationMs: 300, rationale: 'Reading is fine.' },
        { command: 'rm -rf /w/out', decision: 'rejected', durationMs: 500, rationale: null }] };
      const cited = [{ path: '/m/notes.md', lineStart: 2, lineEnd: 4, note: 'Small commits.' }];
      eq([live.autoReviewStats, live.memoryCitations], [stats, cited], 'the live turn ends with its reviews and the memories its reply cited');
      const replay = await conv.reload();
      const end = replay.find((e) => e.type === 'turnEnd' && e.turnId === live.turnId);
      eq(end && end.memoryCitations, cited, 'read back, it keeps the memories its reply cited, as Codex keeps them on the reply');
      eq(end && end.autoReviewStats, stats, 'and the Auto-review stats it had when it ended in this process, which Codex keeps nowhere');
      eq(evs.filter((e) => e.type === 'turnEnd').length, 1, 'the live turn ended once');
      const read = historyEvents({ id: 'thread-before', turns: [{ id: 'old', status: 'completed', startedAt: 1797000000, completedAt: 1797000010,
        items: [{ type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Hi', text_elements: [] }] },
          { type: 'agentMessage', id: 'a', text: 'Hello', memoryCitation: { entries: [{ path: '/m/a.md', lineStart: 1, lineEnd: 1, note: 'n' }], threadIds: [] } }] }] });
      const old = read.find((e) => e.type === 'turnEnd');
      eq([old.memoryCitations, old.autoReviewStats], [[{ path: '/m/a.md', lineStart: 1, lineEnd: 1, note: 'n' }], undefined],
        'a turn from before has its memory citations and no Auto-review stats, as Codex\'s panel has none for it');
      if (has('turn-figures.js')) {
        const tf = require(path.join(dir, 'turn-figures.js'));
        tf.keep('t-x', { type: 'turnEnd', turnId: 'k', autoReviewStats: stats });
        eq([tf.filled('t-x', { type: 'turnEnd', turnId: 'k' }).autoReviewStats, tf.filled('t-y', { type: 'turnEnd', turnId: 'k' }).autoReviewStats], [stats, undefined],
          'the stats are those of the same turn of the same conversation');
      } else bad('src/engines/codex/turn-figures.js keeps the stats of the turns that ended live');
    });

    await section('the apps for $', async () => {
      const conv = await engine.createSession('/w');
      eq(typeof engine.appList, 'function', 'the engine lists the apps a conversation can use');
      const r = await engine.appList({ sessionId: conv.id, cwd: '/w' });
      eq(r && r.apps, [
        { id: 'drive', name: 'Drive', description: 'Files in Drive', developer: 'Drive Inc.', mention: { kind: 'app', name: 'Drive', path: 'app://drive' } },
        { id: 'calendar', name: 'Calendar', description: '', developer: 'Cal Co.', mention: { kind: 'app', name: 'Calendar', path: 'app://calendar' } }],
      'the accessible and enabled ones, every page, the developer from the app\'s metadata or else its branding');
      eq(sent('app/list').map((p) => [p.threadId, p.cursor, p.limit, p.forceRefetch]), [[conv.id, null, 100, false], [conv.id, 'page-2', 100, false]],
        'for the conversation\'s thread, as Codex\'s page reads them');
      eq((engine.remoteCalls || []).includes('appList'), true, 'and a window reaches it through the conversation host');
      await conv.send('plain', { mentions: [{ kind: 'app', name: 'Drive', path: 'app://drive' }] });
      eq(of(sent('turn/start'), conv.id).pop().input.filter((c) => c.type === 'mention'), [{ type: 'mention', name: 'Drive', path: 'app://drive' }],
        'a picked app goes with the message as a mention');
    });

    await section('stopping the sub-agents', async () => {
      const conv = await engine.createSession('/w');
      eq(typeof conv.stopSubagents, 'function', 'the conversation stops its sub-agents on their own');
      const before = sent('thread/list').filter((p) => p.ancestorThreadId === conv.id).length;
      await conv.stopSubagents();
      eq(sent('thread/list').filter((p) => p.ancestorThreadId === conv.id).length > before, true, 'looking for them under it, at any depth');
      eq(['retrySafetyBuffered', 'stopSubagents'].map((k) => (conv.remoteCalls || []).includes(k)), [true, true], 'both reach a window through the conversation host');
      const f = withModelChoice(conv, { needsChoice: false, choose: async () => null, tell: () => {} });
      eq([typeof f.retrySafetyBuffered, typeof f.stopSubagents], ['function', 'function'], 'and the window\'s wrapper of the conversation passes them on');
    });

    await section('a sub-agent\'s card', async () => {
      const conv = await engine.createSession('/w');
      const changed = [];
      const sub = engine.onDidChangeSubagents((e) => changed.push(e.sessionId));
      await conv.send('spawn');
      const child = `${conv.id}-child`;
      await until(() => changed.includes(conv.id));
      const diff = ['diff --git a/x.js b/x.js', '--- a/x.js', '+++ b/x.js', '@@ -1,4 +1,5 @@', ' keep', '-old', '--- not a header', '+new1', '+new2', '+new3', ' keep2',
        '\\ No newline at end of file', ''].join('\n');
      const heard = changed.length;
      await conv._server.request('fake/child', { threadId: child, turnId: 'ct1', diff });
      eq(changed.length > heard, true, 'a sub-agent\'s diff tells the page its card changed');
      const card = (await conv.subagents()).find((c) => c.id === child);
      eq(card && [card.role, card.model, card.linesAdded, card.linesRemoved], ['explorer', 'gpt-mini', 3, 2],
        'its card gives its role, the model it was spawned with and the lines its latest turn added and removed');
      await conv._server.request('fake/child', { threadId: child, turnId: 'ct2' });
      const next = (await conv.subagents()).find((c) => c.id === child);
      eq(next && [next.linesAdded, next.linesRemoved], [undefined, undefined], 'a turn of it that starts has no lines until its diff comes');
      await conv.send('spawn-plain');
      const plain = (await conv.subagents()).find((c) => c.id === `${conv.id}-plain`);
      eq(plain && ['role' in plain, 'model' in plain], [false, false], 'a sub-agent of the default role spawned without a model gives neither');
      sub.dispose();
    });

    await section('Stop on the agent map of a claude -p worker and a claude --bg session', async () => {
      const { codexMap } = require(path.join(root, 'chat', 'src', 'host', 'codex-map.js'));
      const calls = [];
      const conv = { id: '01a27100-0000-7000-8000-00000000abcd', engine: 'codex',
        stopDetached: async (e) => { calls.push(e); return { ok: true, signalled: [], killed: [], said: '' }; } };
      const { stop } = codexMap({ conversation: conv, engine: null });
      const worker = await stop({ kind: 'claudeWorker', id: '', pid: 931, startMs: 4, command: 'claude -p "Fix it"' });
      const bg = await stop({ kind: 'claudeBg', id: '', pid: 932, startMs: 6, job: '0a1b2c3d' });
      const nojob = await stop({ kind: 'claudeBg', id: '', pid: 933, startMs: 6 });
      eq(calls, [{ pid: 931, startedAt: 4 }, { pid: 932, job: '0a1b2c3d' }],
        'a claude -p worker is stopped by its pid and start time, a claude --bg session by its pid and job, through the engine');
      eq([worker.ok, bg.ok, nojob.ok], [true, true, false], 'and a session whose job is not known is not stopped');
      const bare = codexMap({ conversation: { id: conv.id, engine: 'codex', stopBackground: async () => ({ ok: true }) }, engine: null });
      eq((await bare.stop({ kind: 'claudeWorker', pid: 1, startMs: 1 })).ok, false, 'a conversation that cannot stop processes says so');
    });

    await section('the counts and the reading of a conversation opened again', async () => {
      if (!has('subagent-cards.js')) { bad('src/engines/codex/subagent-cards.js gives a sub-agent card\'s role, model and lines'); return; }
      const cards = require(path.join(dir, 'subagent-cards.js'));
      eq([cards.diffStatsOf(''), cards.diffStatsOf('diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n')], [null, { linesAdded: 1, linesRemoved: 1 }],
        'no lines are none, and a file\'s header is no line of it');
      eq([cards.roleOf(' default '), cards.roleOf(''), cards.roleOf(' reviewer ')], [null, null, 'reviewer'], 'the default role is no role to show');
      const asked = [];
      const part = cards.create({ log: () => {}, open: new Map() });
      const conv = { id: 'p', _server: { request: async (m, p) => { asked.push([m, p]); return { data: [
        { id: 't2', items: [{ type: 'collabAgentToolCall', id: 's2', tool: 'spawnAgent', receiverThreadIds: ['c1'], model: 'gpt-late', agentsStates: {} }] },
        { id: 't1', items: [{ type: 'collabAgentToolCall', id: 's1', tool: 'spawnAgent', receiverThreadIds: ['c1', 'c2'], model: 'gpt-early', agentsStates: {} }] }] }; } } };
      await part.ready(conv, ['c1', 'c2']);
      await part.ready(conv, ['c1', 'c2', 'c3']);
      eq(asked, [['thread/turns/list', { threadId: 'p', limit: 10, itemsView: 'full' }]], 'a conversation opened again is read once, its latest turns');
      eq([part.cardExtras('c1').model, part.cardExtras('c2').model], ['gpt-late', 'gpt-early'], 'for the model each sub-agent was last spawned with');
    });
  } finally {
    await engine.dispose();
  }
};
