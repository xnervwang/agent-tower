// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands a Codex conversation's running turn runs, counted for the background pill with no row of their own
 * (src/engines/codex/conversation.js, the runningInTurn event): the turn's unified exec commands from their item/started
 * to their item/completed, each change of that number one event, and 0 just before the turnEnd, with those still
 * running then given as background events; a stopped turn's too; a command of another source is not counted, nor is it
 * background work once its turn is stopped, as Codex runs on only those of its unified exec; nor is a sub-agent's,
 * which is a background event of its own. Against the stand-in app-server with test/fake-codex/in-turn.js
 * and test/fake-codex/subagent-work.js, and a /proc folder of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'in-turn.js'), path.join(root, 'test', 'fake-codex', 'subagent-work.js')].join(path.delimiter);
  const log = path.join(tmp('codex-in-turn'), 'requests.jsonl');
  const until = async (test) => { for (let i = 0; i < 300 && !test(); i++) await wait(10); return test(); };
  const within = (p) => Promise.race([p, wait(3000).then(() => null)]);
  const proc = tmp('codex-in-turn-proc');
  fs.writeFileSync(path.join(proc, 'stat'), 'cpu 0 0 0\nbtime 1797000000\n');
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, proc, codexSettings: () => ({ detachedEndNotices: false }),
    timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} },
    kill: () => {}, wait: async () => {},
  });
  const open = async (text) => {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const sent = conv.send(text);
    await until(() => events.some((e) => e.type === 'turnStart'));
    return { conv, events, sent };
  };
  const counts = (events) => events.filter((e) => e.type === 'runningInTurn').map((e) => e.count);
  const ask = (c, method, params = {}) => c.conv._server.request(method, { threadId: c.conv.id, parent: c.conv.id, ...params });
  const settle = async (c) => { await c.conv._server.request('thread/read', { threadId: c.conv.id }).catch(() => null); await wait(30); };
  const tail = (events, from) => events.slice(from).filter((e) => ['runningInTurn', 'background', 'turnEnd'].includes(e.type))
    .map((e) => (e.type === 'runningInTurn' ? `runningInTurn ${e.count}` : e.type === 'background' ? `background ${e.id} ${e.status}` : `turnEnd ${e.reason}`));
  try {
    /* ── the turn's commands, counted while they run ── */
    const a = await open('in turn');
    await ask(a, 'test/turnCommand', { item: 'c1', processId: 'p1' });
    await ask(a, 'test/turnCommand', { item: 'c2', processId: 'p2' });
    await ask(a, 'test/turnCommand', { item: 'c3', source: 'userShell' });
    await ask(a, 'test/turnCommand', { item: 'c4', source: 'agent' });
    await until(() => counts(a.events).length === 2);
    await settle(a);
    const ev = a.events.find((e) => e.type === 'runningInTurn') || {};
    eq([counts(a.events), typeof ev.at, a.events.filter((e) => e.type === 'background').length, a.conv.backgroundWork()], [[1, 2], 'number', 0, []],
      'while the turn runs, each of its unified exec commands that starts counts one more, with no background work of its own; one of another source does not count');
    await ask(a, 'test/turnCommandEnd', { item: 'c1' });
    await ask(a, 'test/turnCommandEnd', { item: 'c3' });
    await ask(a, 'test/turnCommandEnd', { item: 'c4' });
    await until(() => counts(a.events).length === 3);
    await settle(a);
    eq(counts(a.events), [1, 2, 1], 'a unified exec command that ends counts one less; the end of one of another source changes nothing');
    const before = a.events.length;
    await ask(a, 'test/turnEnd');
    await within(a.sent);
    await settle(a);
    eq(tail(a.events, before), ['runningInTurn 0', 'background c2 running', 'turnEnd endTurn'],
      'the turn\'s end gives 0 first; the command still running is then background work, as before');
    await ask(a, 'test/turnCommandEnd', { item: 'c2' });
    await until(() => a.events.some((e) => e.type === 'background' && e.status === 'done'));
    await settle(a);
    eq([counts(a.events), tail(a.events, before).slice(3)], [[1, 2, 1, 0], ['background c2 done']], 'its end after the turn ends its background work and counts nothing');

    /* ── commands that end inside the turn ── */
    const b = await open('in turn');
    await ask(b, 'test/turnCommand', { item: 'b1', processId: 'q1' });
    await until(() => counts(b.events).length === 1);
    await ask(b, 'test/turnCommandEnd', { item: 'b1' });
    await until(() => counts(b.events).length === 2);
    await ask(b, 'test/turnEnd');
    await within(b.sent);
    await settle(b);
    eq([counts(b.events), b.events.filter((e) => e.type === 'background').length], [[1, 0], 0], 'a command that ends in its turn counts until it ends, and the turn\'s end sends no second 0');

    /* ── a turn the user stops ── */
    const c = await open('in turn');
    await ask(c, 'test/turnCommand', { item: 's1', processId: 'r1' });
    await until(() => counts(c.events).length === 1);
    const stopAt = c.events.length;
    await c.conv.abort();
    await within(c.sent);
    await settle(c);
    eq([tail(c.events, stopAt), c.conv.backgroundWork().map((w) => w.id)], [['runningInTurn 0', 'background s1 running', 'turnEnd aborted'], ['s1']],
      'a stopped turn gives 0 too; Codex leaves its command running, which is then background work');
    await c.conv.stopAllBackground();
    await until(() => c.events.some((e) => e.type === 'background' && e.status === 'done'));
    eq(counts(c.events), [1, 0], 'stopping it after the turn counts nothing');

    /* ── a command of another source still running as the user stops the turn ── */
    const o = await open('in turn');
    await ask(o, 'test/turnCommand', { item: 'o1', source: 'agent' });
    await until(() => o.events.some((e) => e.type === 'toolCall' && e.id === 'o1'));
    const stopO = o.events.length;
    await o.conv.abort();
    await within(o.sent);
    await settle(o);
    eq([tail(o.events, stopO), o.conv.backgroundWork()], [['turnEnd aborted'], []],
      'a stopped turn\'s command that Codex\'s unified exec did not start is not background work: nothing counts it as a terminal after the turn');
    await ask(o, 'test/turnCommandEnd', { item: 'o1' });
    await until(() => o.events.some((e) => e.type === 'toolResult' && e.id === 'o1'));
    await settle(o);
    eq(tail(o.events, stopO), ['turnEnd aborted'], 'and when it ends after the turn, its row gets its result, with no background event');

    /* ── a turn with no unified exec command ── */
    const d = await engine.createSession('/w', {});
    const de = [];
    d.on((e) => de.push(e));
    await within(d.send('Fix the parser'));
    eq([de.some((e) => e.type === 'toolCall'), counts(de)], [true, []], 'a turn whose commands run through no unified exec sends no count');

    /* ── a sub-agent's command ── */
    const s = await open('agent work: hold');
    await until(() => s.events.some((e) => e.type === 'subagent' && e.childId));
    await ask(s, 'test/workCommand', { item: 'k1', command: 'sleep 62', processId: 'pk' });
    await until(() => s.events.some((e) => e.type === 'background'));
    await settle(s);
    eq([counts(s.events), s.events.filter((e) => e.type === 'background').map((e) => e.status)], [[], ['running']],
      'a sub-agent\'s command is background work of the conversation from its start, so the count of the conversation\'s own turn leaves it out');
    await s.conv.abort();
    await within(s.sent);
  } finally {
    await engine.dispose();
  }
};
