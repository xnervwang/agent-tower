// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation shows of the work it leaves to others and of the turns nobody typed, against the stand-in
 * app-server: a notice turn from sendNotice() (src/engines/codex/conversation.js), live and replayed; and a sub-agent
 * the conversation leaves working after its turn (test/fake-codex/agents.js), its end that Codex reports in that ended
 * turn, and the list of sub-agents for the agent map (src/engines/codex/subagents.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { NOTICE_HEAD, markNotices } = require(path.join(dir, 'conversation.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const log = path.join(tmp('codex-agents'), 'requests.jsonl');
  const extra = path.join(root, 'test', 'fake-codex', 'agents.js');
  const until = async (test) => { for (let i = 0; i < 200 && !(await test()); i++) await wait(10); return test(); };
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  const drawn = (events) => events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()).items
    .filter((it) => it.kind === 'notice' || it.kind === 'aside' || it.kind === 'user').map((it) => [it.kind, it.label || '', String(it.text).slice(0, 40)]);
  try {
    /* ── a notice turn, live ── */
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const told = await conv.sendNotice(`${NOTICE_HEAD} a command ended.`);
    const kinds = events.filter((e) => e.type === 'turnStart' || e.type === 'userMessage').map((e) => [e.type, !!e.unsolicited, !!e.synthetic]);
    eq([told && told.type, kinds], ['turnEnd', [['userMessage', false, true], ['turnStart', true, false]]],
      'a notice turn: the notice comes before the turn it starts, which is unsolicited');
    eq(drawn(events), [['aside', 'Agent Tower notice', 'a command ended.']],
      'the page draws the notice folded and no line saying Codex started the turn for its goal');
    fs.writeFileSync(log, '');

    /* ── the same turn replayed ── */
    const replay = markNotices([{ type: 'turnStart', turnId: 'a', at: 1 }, { type: 'userMessage', text: 'Hi', at: 1 }, { type: 'text', delta: 'Hello', at: 2 }, { type: 'turnEnd', turnId: 'a', at: 3 },
      { type: 'turnStart', turnId: 'b', at: 4 }, { type: 'usage', at: 4 }, { type: 'userMessage', text: `${NOTICE_HEAD} a command ended.`, at: 4 }, { type: 'text', delta: 'Noted.', at: 5 }, { type: 'turnEnd', turnId: 'b', at: 6 }]);
    eq(replay.map((e) => `${e.type}${e.unsolicited ? ':unsolicited' : ''}${e.synthetic ? ':synthetic' : ''}`),
      ['turnStart', 'userMessage', 'text', 'turnEnd', 'userMessage:synthetic', 'turnStart:unsolicited', 'usage', 'text', 'turnEnd'],
      'replayed, a notice moves before the turn it started, as it came live');
    eq(drawn(replay), [['user', '', 'Hi'], ['aside', 'Agent Tower notice', 'a command ended.']],
      'and the page draws it the same way, with no line about a goal');

    /* ── a new conversation's title ── */
    const fresh = await engine.createSession('/fresh', {});
    const untitled = fresh.title;
    await fresh.send('Count the rows\nin the sample statement.');
    eq([untitled, fresh.title], ['', 'Count the rows in the sample statement.'],
      'a new conversation is named by its first message in one line, as Codex\'s page names one (first-title.js)');

    /* ── a sub-agent left working after its turn ── */
    const parent = await engine.createSession('/w', {});
    const pev = [];
    parent.on((ev) => pev.push(ev));
    const changes = [];
    const off = engine.onDidChangeSubagents((ev) => changes.push(ev.sessionId));
    const ended = await parent.send('spawn');
    const kid = (pev.find((e) => e.type === 'subagent') || {}).childId;
    const cards = async () => (await parent.subagents()).map((c) => [c.title, c.dot]);
    eq([ended.reason, await cards(), changes.includes(parent.id)], ['endTurn', [['Verify totals', 'working']], true],
      'a sub-agent still working after the turn is listed by the name Codex\'s background agents panel gives one with an agent path, made from that path, working, and the map is told');
    await parent._server.request('test/childWaits', { threadId: parent.id });
    eq(await until(async () => JSON.stringify(await cards()) === JSON.stringify([['Verify totals', 'waiting']])), true, 'one waiting for an approval is waiting');
    /* Its request names it as the list does, so that the card, the panel and the @ menu agree. */
    const asked = async (conv, evs) => {
      await conv._server.request('test/childAsks', { threadId: conv.id });
      await until(() => evs.some((e) => e.type === 'permission' && e.subagent));
      const ev = evs.find((e) => e.type === 'permission' && e.subagent);
      if (ev) conv.respondPermission(ev.requestId, 'deny');
      return ev ? [ev.subagent.title, ev.request && ev.request.title] : null;
    };
    eq(await asked(parent, pev), ['Verify totals', 'Do you want Verify totals to run this command?'],
      'a request of a sub-agent with an agent path names it as the list does');
    const before = pev.length;
    await parent._server.request('test/childDone', { threadId: parent.id });
    await until(() => pev.slice(before).some((e) => e.type === 'subagent' && e.status === 'done'));
    const late = pev.slice(before).filter((e) => e.type !== 'pending').map((e) => [e.type, e.childId === kid, e.status || '']);
    eq(late, [['subagent', true, 'done']], 'its end, which Codex reports in the turn that already ended, is a subagent event');
    const page = pev.reduce((st, ev) => vm.reduce(st, ev, 1797000400000), vm.initialState());
    const shown = page.items.find((it) => it.kind === 'subagent' || (it.kind === 'tool' && it.child));
    eq([vm.head(page).status, shown && (shown.child || shown).status], ['idle', 'done'], 'and the page shows it done, not running');
    const done = await parent.subagents();
    eq([done.map((c) => [c.title, c.dot]), done[0].lastActiveMs >= 1797000300000], [[['Verify totals', 'stopped']], true],
      'a finished sub-agent stays in the list, stopped, with when it was last active');

    /* A sub-agent of the earlier kind has no agent path: the list and its requests name it by its nickname, not by the
       first line of the prompt that spawned it. */
    const older = await engine.createSession('/w', {});
    const oev = [];
    older.on((ev) => oev.push(ev));
    await older.send('spawn v1');
    eq((await older.subagents()).map((c) => c.title), ['Hume'], 'a sub-agent with no agent path is listed by its nickname');
    eq(await asked(older, oev), ['Hume', 'Do you want Hume to run this command?'], 'and its request names it by that nickname');
    off.dispose();
  } finally {
    await engine.dispose();
  }
};
