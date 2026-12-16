// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex command prints while it runs (src/engines/codex/live-output.js, src/engines/codex/conversation.js): the
 * pieces Codex sends as item/commandExecution/outputDelta come out as the call's toolOutput events
 * (src/engines/contract.js), merged and passed on after a wait, until the call's result; also once the turn was stopped
 * and the command runs on. Against the stand-in app-server with test/fake-codex/live-output.js, and with a schedule of
 * the check's own (ctx.outputSchedule) whose waits run only when the check runs them, so what is passed on together
 * does not hang on how fast this machine is.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { historyEvents } = require(path.join(dir, 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'live-output.js');
  const log = path.join(tmp('codex-live-output'), 'requests.jsonl');
  const until = async (test) => { for (let i = 0; i < 300 && !test(); i++) await wait(10); return test(); };
  /* The waits the engine asked for: due() their lengths, run() runs them. */
  const waits = [];
  const outputSchedule = (fn, ms) => { const w = { fn, ms, off: false }; waits.push(w); return () => { w.off = true; }; };
  const due = () => waits.filter((w) => !w.off).map((w) => w.ms);
  const run = () => { for (const w of waits.splice(0)) if (!w.off) w.fn(); };
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env, outputSchedule,
  });
  try {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const outputs = (id) => events.filter((e) => e.type === 'toolOutput' && e.id === id);
    const passed = (id) => outputs(id).reduce((n, e) => n + e.delta.length, 0);
    /* Each piece goes as its own outputDelta, all of them before the answer: once it comes, the engine has had them. */
    const print = (itemId, deltas) => conv._server.request('test/print', { threadId: conv.id, itemId, deltas });
    const row = (id) => events.reduce((s, ev) => vm.reduce(s, ev, 1797000100000), vm.initialState()).items.find((it) => it.kind === 'tool' && it.toolId === id);
    const shellCalls = () => events.filter((e) => e.type === 'toolCall' && e.name === 'shell');

    /* ── a command of the running turn ── */
    const first = conv.send('run');
    await until(() => shellCalls().length === 1);
    const a = shellCalls()[0];
    await print(a.id, ['tick 1\n', 'tick 2\n', 'tick 3\n']);
    eq([outputs(a.id).length, due()], [0, [50]],
      'what a running command prints is held, not passed on piece by piece: the first piece starts one wait, of 50 ms');
    run();
    eq(outputs(a.id).map((e) => [e.delta, typeof e.at]), [['tick 1\ntick 2\ntick 3\n', 'number']],
      'once it is over, the pieces that came meanwhile go as one toolOutput event of the call, in order');
    eq([row(a.id) && row(a.id).state, row(a.id) && row(a.id).result], ['running', 'tick 1\ntick 2\ntick 3\n'], 'and the call\'s row shows them while it runs');

    await print(a.id, Array.from({ length: 30 }, () => 'x'.repeat(1000)));
    eq(due(), [50], 'while what it passed on is under what a page shows of a result, the next pieces wait 50 ms as well');
    run();
    const big = outputs(a.id)[1];
    eq([big.delta.length, big.delta === 'x'.repeat(20000), big.skipped], [20000, true, 10000],
      'an event carries at most the last 20000 characters that came in its wait, and skipped says how many came before them');
    eq([row(a.id).result.startsWith('[output truncated]\n'), row(a.id).result.endsWith('x'.repeat(20000))], [true, true],
      'and the row shows the end of what was printed, after a line saying its start was cut, as Codex\'s page does');
    await print(a.id, ['y'.repeat(10)]);
    eq(due(), [1000], 'past the 20000 characters a page shows, the pieces wait a second');
    run();
    const small = outputs(a.id)[2];
    eq([small.delta, 'skipped' in small], ['y'.repeat(10), false], 'what came in a wait goes whole when it fits, with no skipped');
    eq(row(a.id).result.endsWith('x'.repeat(19990) + 'y'.repeat(10)), true, 'and the row keeps the end of all of it');
    await conv._server.request('test/finish', { threadId: conv.id, itemId: a.id, output: 'all of it\n' });
    await conv._server.request('test/endTurn', { threadId: conv.id });
    await first;

    /* ── a command still running once its turn was stopped ── */
    const second = conv.send('run');
    await until(() => shellCalls().length === 2);
    const b = shellCalls()[1];
    await print(b.id, ['p1\n']);
    run();
    await print(b.id, ['p2\n']);
    await conv.abort();
    await second;
    const ended = events.findIndex((e) => e.type === 'turnEnd' && e.reason === 'aborted');
    const runningOn = events.findIndex((e) => e.type === 'background' && e.id === b.id && e.status === 'running');
    eq([ended > 0, runningOn >= 0 && runningOn < ended, due()], [true, true, [50]],
      'stopped, the turn ends with the command left running, and what it printed just before is still held');
    run();
    await print(b.id, ['p3\n']);
    run();
    const late = outputs(b.id).filter((e) => events.indexOf(e) > ended);
    eq([late.map((e) => e.delta), row(b.id) && row(b.id).state, row(b.id) && row(b.id).result], [['p2\n', 'p3\n'], 'running', 'p1\np2\np3\n'],
      'what it prints after the stop goes on to its row, which still runs');
    await print(b.id, ['p4\n']);
    eq(due(), [50], 'a piece is held as the command ends');
    await conv._server.request('test/finish', { threadId: conv.id, itemId: b.id, output: 'p1\np2\np3\np4\nend\n' });
    await until(() => events.some((e) => e.type === 'toolResult' && e.id === b.id));
    const count = outputs(b.id).length;
    eq(due(), [], 'its result drops what was held: the result gives all of it');
    run();
    eq([outputs(b.id).length === count, row(b.id) && row(b.id).state, row(b.id) && row(b.id).result], [true, 'done', 'p1\np2\np3\np4\nend\n'],
      'and nothing comes after the result, whose output the row then shows');

    /* ── what no running command printed ── */
    await print('exec-none', ['stray\n']);
    eq([due(), events.filter((e) => e.type === 'toolOutput' && e.id === 'exec-none').length], [[], 0],
      'a piece for a command the conversation does not know as running is left alone');
    conv.dispose();
  } catch (e) {
    bad(`what a running Codex command prints: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* ── a replayed turn ── */
  {
    const replay = historyEvents({ turns: [{ id: 't', status: 'interrupted', startedAt: 1797000000, completedAt: 1797000030, items: [
      { type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Run it', text_elements: [] }] },
      { type: 'commandExecution', id: 'c', command: "/bin/bash -lc 'echo a'", cwd: '/w', status: 'completed', commandActions: [], aggregatedOutput: 'a\n', exitCode: 0, durationMs: 5, processId: null, source: 'agent' },
    ] }] });
    eq([replay.filter((e) => e.type === 'toolOutput').length, replay.filter((e) => e.type === 'toolResult').length], [0, 1],
      'a replayed command gives its whole output as its result, and no toolOutput: only a live command passes on what it prints');
  }

  /* ── the holding itself ── */
  try {
    const { createLiveOutput } = require(path.join(dir, 'live-output.js'));
    const given = [];
    const held = [];
    const lo = createLiveOutput({ emit: (ev) => given.push(ev), now: () => 7, schedule: (fn, ms) => { const w = { fn, ms, off: false }; held.push(w); return () => { w.off = true; }; },
      shown: 4, lateMax: 8, max: 12 });
    const go = () => { for (const w of held.splice(0)) if (!w.off) w.fn(); };
    const due = () => held.filter((w) => !w.off).map((w) => w.ms);
    const last = () => { const e = given[given.length - 1]; return [e.delta, e.skipped]; };
    lo.add('c', 'a😀bcd');
    go();
    eq(last(), ['bcd', 3], 'an event carries the end of what came, not cut inside a character of two code units, and how much came before it');
    lo.add('c', 'e');
    eq(due(), [50], 'under what a page shows, the wait is 50 ms');
    go();
    eq(last(), ['e', undefined], 'what fits goes whole, with no skipped');
    lo.add('c', 'fg');
    eq(due(), [1000], 'past what a page shows, a second');
    go();
    lo.add('c', 'hi');
    go();
    lo.add('c', 'jk');
    eq(due(), [5000], 'past a million, five seconds');
    go();
    lo.add('c', 'lmnop');
    go();
    eq(last(), ['op', 3], 'the last event before the most a call passes on carries only what is left of it');
    lo.add('c', 'q');
    eq([due(), given.length], [[], 6], 'past the most, nothing more is held or passed on: its result gives the rest');
    lo.add('', 'x');
    lo.add('d', '');
    eq([held.length, lo.size], [0, 1], 'nothing is held for no call or no text');
    lo.add('e', 'one');
    lo.clear();
    go();
    eq([given.length, lo.size], [6, 0], 'clear() drops every call and what is held for it');
  } catch (e) {
    bad(`holding what a call prints: ${(e && e.stack) || e}`);
  }
};
