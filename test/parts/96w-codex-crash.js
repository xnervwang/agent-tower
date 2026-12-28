// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's app-server taken on by the next conversation host after the host before stopped without handing
 * over (src/engines/codex/index.js adopt(), checkpoint.js): the checkpoint written as that host went, the mark of the
 * conversation host's journal kept in it (ctx.journalMark), and resumesAt, the mark a conversation with no turn running
 * comes back from. The journal is a stand-in that numbers each conversation's events, as the conversation host does,
 * and keeps of them what the host keeps when it is given resumesAt: those up to the mark. The next host then tells
 * again what came after it.
 */
const path = require('path');
const fs = require('fs');

module.exports = async ({ eq, bad, wait, root, tmp }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createFakeRunners } = require(path.join(root, 'test', 'lib', 'fake-runner.js'));
  const { readJsonLines } = require(path.join(root, 'test', 'lib', 'jsonl.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const adoptFake = path.join(root, 'test', 'fake-codex', 'adopt.js');
  const convFake = path.join(root, 'test', 'fake-codex', 'conv.js');
  /* Polls `fn` every 10 ms until it holds; one that still does not after `n` polls fails its section. */
  const until = async (fn, n = 1000) => {
    for (let i = 0; i < n; i++) { if (fn()) return true; await wait(10); }
    if (fn()) return true;
    throw new Error(`timed out waiting for ${String(fn).replace(/\s+/g, ' ').slice(0, 300)}`);
  };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };

  /* The conversation host's journal: each conversation's events numbered from 1 in epoch e1. mark(id) answers as
     ctx.journalMark does, null for a conversation it has no record of. */
  const journal = () => {
    const of = new Map();
    return {
      listen(conv) { const j = { epoch: 'e1', seq: 0, entries: [] }; of.set(String(conv.id), j); conv.on((ev) => { j.seq += 1; j.entries.push({ seq: j.seq, ev }); }); },
      mark: (id) => { const j = of.get(String(id)); return j ? { epoch: j.epoch, seq: j.seq } : null; },
      seq: (id) => (of.get(String(id)) || { seq: 0 }).seq,
      /* The journal of `id` as it stands now: [{ seq, ev }]. */
      entries: (id) => (of.get(String(id)) || { entries: [] }).entries.slice(),
    };
  };
  /* What the next host keeps of journal `entries` (of epoch e1) for the conversation adopt() gave back as `back`: the
     events up to resumesAt when the mark is of this journal, else all of them. */
  const keptOf = (entries, back) => {
    const m = back && back.resumesAt;
    const last = entries.length ? entries[entries.length - 1].seq : 0;
    const cut = !!m && m.epoch === 'e1' && Number.isInteger(m.seq) && m.seq >= 0 && m.seq <= last;
    return entries.filter((e) => !cut || e.seq <= m.seq).map((e) => e.ev);
  };
  /* Events as two hosts tell them alike: without their times and the bookkeeping a host gives as it reads on (the slash
     commands, the options, the queue), with their fields in one order. */
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const noAt = (evs) => evs.filter((e) => !['commands', 'options', 'queue'].includes(e.type)).map((e) => { const { at, ...rest } = e; return sorted(rest); });

  /* Two engines on the stand-in with Codex's queue (conv.js) and requests asked at will (adopt.js), the second taking
     over from the first through `runners`. */
  const setup = () => {
    const runners = createFakeRunners();
    const log = path.join(tmp('codex-crash-log'), 'requests.jsonl');
    const state = path.join(tmp('codex-crash-state'), 'state.json');
    fs.writeFileSync(state, '{}');
    fs.writeFileSync(log, '');
    const env = { FAKE_CODEX_EXTRA: [adoptFake, convFake].join(path.delimiter), FAKE_CONV_STATE: state, FAKE_CODEX_LOG: log };
    const dataDir = tmp('codex-crash-data');
    const make = (extra = {}) => createEngine({ home: tmp('codex-crash-home'), dataDir, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }],
      env: process.env, spawn: runners.spawn, serverIdleMs: 0, ...extra });
    return { runners, log, make };
  };
  /* The host before stops without handing over, `conv` one of its conversations: its handle of the app-server reads,
     writes and stops nothing more, nor does the runner's child it held, and the next host's child has `kept`, the last
     checkpoint that host wrote. */
  const gone = (runners, prog, kept, conv) => {
    conv._server.detach();
    const child = runners.takeOver(prog);
    child.kept = clone(kept);
    child.handedOver = false;
    return child;
  };
  /* The checkpoint of conversation `id` once it is written past the journal's last event, no turn running. */
  const settled = (prog, j, id) => until(() => {
    const t = prog.state && prog.state.threads && prog.state.threads[id];
    return !!t && !t.turn && !!t.mark && t.mark.seq === j.seq(id);
  });
  const readOn = (conv) => conv._server.request('fake/pid', {});
  const titles = (evs) => evs.filter((e) => e.type === 'title').map((e) => e.title);
  /* Whether events `evs` have a pending event after their last turnEnd. */
  const pendingAfterTurn = (evs) => { const i = evs.map((e) => e.type).lastIndexOf('turnEnd'); return i >= 0 && evs.slice(i + 1).some((e) => e.type === 'pending'); };

  /* At most how long after it was asked an answer lateLists() holds comes in. */
  const LATE_MS = 500;
  /*
   * As a turn ends the host asks the app-server which commands still run (pending.js, conversation.js
   * checkBackground()), and gives what the conversation still waits for as a pending event once the answer comes. On a
   * busy machine that answer can come after the test has gone on to its next steps. Here, once `armed()` holds, each
   * answer to thread/backgroundTerminals/list that conversation `conv` asks for comes in only as the test sends its
   * first request after withNext(), or LATE_MS after it was asked when that is sooner; the answer to that request of the
   * test's is handed on a turn of the event loop after it comes. The stand-in answers its requests in order, so each
   * answer held comes before that one, and the host gives what it reads from them first.
   * undo() puts the requests back as they were.
   */
  const lateLists = (conv, armed) => {
    const s = conv._server;
    const request = s.request;
    const held = new Set();
    let next = false;
    const letGo = () => { for (const go of [...held]) go(); };
    s.request = (method, params, o) => {
      const answer = request(method, params, o);
      if (method === 'thread/backgroundTerminals/list' && armed()) {
        answer.catch(() => {});
        return new Promise((resolve, reject) => {
          const go = () => { if (!held.delete(go)) return; clearTimeout(t); answer.then(resolve, reject); };
          const t = setTimeout(go, LATE_MS);
          held.add(go);
        });
      }
      if (!next || !String(method).startsWith('fake/')) return answer;
      next = false;
      queueMicrotask(letGo);
      const handOn = (v, ok) => new Promise((resolve, reject) => setImmediate(() => (ok ? resolve(v) : reject(v))));
      return answer.then((v) => handOn(v, true), (e) => handOn(e, false));
    };
    return { withNext: () => { next = true; }, undo: () => { s.request = request; letGo(); } };
  };

  await section('a host gone without handing over between turns: the conversation comes back from the mark of its last checkpoint', async () => {
    const { runners, make } = setup();
    const ja = journal();
    const jb = journal();
    const a = make({ journalMark: ja.mark });
    let b = null;
    let late = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      ja.listen(x);
      late = lateLists(x, () => ja.entries(x.id).some((e) => e.ev.type === 'turnEnd'));
      const prog = runners.programs[0];
      eq((await x.send('hi')).reason, 'endTurn', 'a turn runs and ends');
      /* As the turn ends the host reads from the app-server what the conversation still waits for and gives it as a
         pending event (pending.js): the checkpoint the next host takes on is one written after that event. */
      await until(() => pendingAfterTurn(ja.entries(x.id).map((e) => e.ev)));
      await settled(prog, ja, x.id);
      const kept = clone(prog.state);
      late.withNext();
      eq([kept.suspended, kept.threads[x.id].mark], [false, ja.mark(x.id)],
        'the checkpoint the host writes as it goes, not as it hands over, has the journal\'s mark past the last event of the turn');
      /* Codex names the conversation twice after that checkpoint; the host gives both and stops before it writes the
         next one. A title is followed by a checkpoint within the saver's SOON_MS (checkpoint.js saveSoon), which this
         host may or may not reach before it goes: the next host takes on `kept` (gone() below), the checkpoint written
         before both names, whatever was written after it. */
      await x._server.request('fake/notify', { notifications: [
        { method: 'thread/name/updated', params: { threadId: x.id, threadName: 'Renamed' } },
        { method: 'thread/name/updated', params: { threadId: x.id, threadName: 'Renamed again' } },
      ] });
      const told = ja.entries(x.id);
      const after = told.filter((e) => e.seq > kept.threads[x.id].mark.seq).map((e) => e.ev);
      eq([titles(told.map((e) => e.ev)).slice(-2), titles(after)], [['Renamed', 'Renamed again'], ['Renamed', 'Renamed again']],
        'the host gave both names, after the mark of the checkpoint the next host takes on');
      const child = gone(runners, prog, kept, x);
      b = make({ journalMark: jb.mark });
      const r = await b.adopt([child]);
      const back = r.conversations.find((c) => c.conv.id === x.id);
      eq([r.conversations.length, back && back.resumesAt, back && 'replaysTurn' in back], [1, kept.threads[x.id].mark, false],
        'the next host gives the conversation back from the mark of the checkpoint it took on, with no turn to tell again');
      const x2 = back.conv;
      jb.listen(x2);
      const tb = watch(x2);
      r.start();
      await until(() => titles(tb).length === 2);
      await readOn(x2);
      const shown = [...keptOf(told, back), ...tb];
      eq(noAt(shown), noAt(told.map((e) => e.ev)), 'what the host keeps up to the mark and what the next host tells after it are the events the host before gave, one for one');
      eq([titles(shown), titles([...told.map((e) => e.ev), ...tb]).length], [['Renamed', 'Renamed again'], 4],
        'each name shows once, where the journal kept whole would show it twice');
      const end = await x2.send('go on');
      eq(end.reason, 'endTurn', 'a message sent then runs its turn in the same app-server');
    } finally { if (late) late.undo(); await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });

  await section('a host that keeps no journal: no mark, and nothing to cut', async () => {
    const { runners, make } = setup();
    const a = make();
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      const xa = watch(x);
      const prog = runners.programs[0];
      await x.send('hi');
      await until(() => prog.state && prog.state.threads[x.id] && !prog.state.threads[x.id].turn);
      await x._server.request('fake/notify', { notifications: [{ method: 'thread/name/updated', params: { threadId: x.id, threadName: 'Renamed' } }] });
      const kept = clone(prog.state);
      b = make();
      const r = await b.adopt([gone(runners, prog, kept, x)]);
      const back = r.conversations[0];
      eq([Object.values(kept.threads).some((t) => 'mark' in t), back.replaysTurn, 'resumesAt' in back], [false, '', false],
        'its checkpoint has no mark, and the conversation comes back as before: no turn to tell again, and no mark to cut its journal at');
      const tb = watch(back.conv);
      r.start();
      await until(() => titles(tb).length === 1);
      eq(titles([...xa, ...tb]).length, 2, 'the name given after that checkpoint is told again, as before');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });

  await section('a host gone without handing over while a turn runs: the turn is told again from its start', async () => {
    const { runners, log, make } = setup();
    const ja = journal();
    const a = make({ journalMark: ja.mark });
    let b = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      ja.listen(x);
      const xa = watch(x);
      x.send('hold');
      await until(() => x.status === 'working' && xa.some((e) => e.type === 'turnStart'));
      const ask = (await x._server.request('fake/ask', { threadId: x.id, kind: 'form' })).id;
      await until(() => xa.some((e) => e.type === 'question' && e.requestId === String(ask)));
      const prog = runners.programs[0];
      await until(() => prog.state.threads[x.id].asks.some((q) => String(q.rpcId) === String(ask)));
      const kept = clone(prog.state);
      const start = xa.find((e) => e.type === 'turnStart');
      eq([kept.suspended, kept.threads[x.id].turn && kept.threads[x.id].turn.turnId], [false, start.turnId], 'the checkpoint written as the host went has the turn that runs');
      const told = ja.entries(x.id).map((e) => e.ev);
      b = make({ journalMark: journal().mark });
      const r = await b.adopt([gone(runners, prog, kept, x)]);
      const back = r.conversations[0];
      const x2 = back.conv;
      eq([back.replaysTurn, 'resumesAt' in back, x2.turnRunning], [start.turnId, false, true], 'the next host is told which turn runs and given no mark, the conversation running');
      const tb = watch(x2);
      r.start();
      const fromStart = told.slice(told.findIndex((e) => e.type === 'turnStart'));
      await until(() => noAt(tb).length >= noAt(fromStart).length);
      eq(noAt(tb), noAt(fromStart), 'the turn is told again from its first event, the question with it, as the host before told it');
      eq(x2.respondQuestion(String(ask), { action: 'accept', content: { name: 'Ann' } }), true, 'the question still open is answered in the next host');
      await until(() => readJsonLines(log).filter((l) => l.answer === ask).length === 1);
      await x2._server.request('fake/release', {});
      await until(() => tb.some((e) => e.type === 'turnEnd'));
      await readOn(x2);
      eq([tb.filter((e) => e.type === 'turnEnd').length, x2.turnRunning, prog.exited], [1, false, null], 'and the turn ends there once, in the same app-server');
    } finally { await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });

  await section('a checkpoint written while a line of the output is taken has no mark; the one written after the line has it', async () => {
    const { runners, make } = setup();
    const ja = journal();
    const a = make({ journalMark: ja.mark });
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      ja.listen(x);
      const prog = runners.programs[0];
      const child = prog.view;
      const writes = [];
      const put = child.checkpoint;
      child.checkpoint = (st) => { writes.push({ inLine: !!(x._server.rpc && x._server.rpc.inLine), seq: ja.seq(x.id), st: clone(st) }); return put(st); };
      await x.send('hi');
      await settled(prog, ja, x.id);
      const inLine = writes.filter((w) => w.inLine);
      eq([inLine.length >= 2, inLine.every((w) => Object.values(w.st.threads).every((t) => !('mark' in t)))], [true, true],
        'the checkpoints written as the turn\'s start and end are read have no mark: the events of those lines may not all have been given yet');
      const ended = writes.findIndex((w) => w.inLine && w.st.threads[x.id] && !w.st.threads[x.id].turn);
      const after = writes.slice(ended + 1).filter((w) => !w.inLine);
      eq([ended >= 0, after.length > 0, after.every((w) => w.st.threads[x.id].mark && w.st.threads[x.id].mark.seq === w.seq)], [true, true, true],
        'one follows once the line is handled, and each written then has the mark the journal stood at');
      const upTo = ja.entries(x.id).filter((e) => e.seq <= after[0].st.threads[x.id].mark.seq).map((e) => e.ev.type);
      eq(upTo.includes('turnEnd'), true, 'that mark is past the turn\'s end');
    } finally { await a.dispose().catch(() => {}); runners.stopAll(); }
  });

  await section('an event the engine gives of its own between turns is followed by a checkpoint at once', async () => {
    const { runners, log, make } = setup();
    const ja = journal();
    const a = make({ journalMark: ja.mark });
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      ja.listen(x);
      const prog = runners.programs[0];
      await x.send('hi');
      await settled(prog, ja, x.id);
      const going = x.send('second');
      const last = ja.entries(x.id).pop();
      eq([last && last.ev.type, last && last.ev.text, prog.state.threads[x.id].mark], ['userMessage', 'second', ja.mark(x.id)],
        'the message shown as it is sent is followed at once by a checkpoint whose mark is past it: it comes from no line of the output');
      await going;
      await settled(prog, ja, x.id);
      const ask = (await x._server.request('fake/ask', { threadId: x.id, kind: 'form' })).id;
      await until(() => ja.entries(x.id).some((e) => e.ev.type === 'question'));
      await settled(prog, ja, x.id);
      x.respondQuestion(String(ask), { action: 'accept', content: { name: 'Ann' } });
      const open = (prog.state.threads[x.id].asks || []).filter((q) => String(q.rpcId) === String(ask) && q.params);
      eq([ja.entries(x.id).pop().ev.type, open.length], ['questionSettled', 1],
        'an answer on its way to Codex is not followed by a checkpoint at once: written then, it would no longer have the request the answer is for');
      await until(() => readJsonLines(log).some((l) => l.answer === ask));
      await settled(prog, ja, x.id);
      eq((prog.state.threads[x.id].asks || []).length, 0, 'once the answer has gone out, the checkpoint has the mark past its settling and no longer the request');
    } finally { await a.dispose().catch(() => {}); runners.stopAll(); }
  });

  await section('what a command left running prints between turns, and its end after the last checkpoint', async () => {
    const { runners, make } = setup();
    const ja = journal();
    const flushes = [];
    const schedule = (fn) => { flushes.push(fn); return () => { const i = flushes.indexOf(fn); if (i >= 0) flushes.splice(i, 1); }; };
    const a = make({ journalMark: ja.mark, outputSchedule: schedule });
    let b = null;
    let late = null;
    try {
      const x = await a.createSession('/w', { model: 'codex/gpt-test' });
      ja.listen(x);
      const xa = watch(x);
      late = lateLists(x, () => xa.some((e) => e.type === 'turnEnd'));
      const prog = runners.programs[0];
      x.send('hold');
      await until(() => xa.some((e) => e.type === 'turnStart'));
      const turnId = xa.find((e) => e.type === 'turnStart').turnId;
      const cmd = { type: 'commandExecution', id: 'bg-1', command: 'npm run dev', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null,
        durationMs: null, processId: 'p-1', source: 'unifiedExecStartup' };
      await x._server.request('fake/notify', { notifications: [{ method: 'item/started', params: { threadId: x.id, turnId, item: cmd, startedAtMs: 1797000000000 } }] });
      await x._server.request('fake/release', {});
      /* The pending event the host gives once it has read what the conversation still waits for after the turn comes
         before the checkpoint the next host takes on, as in the section above. */
      await until(() => pendingAfterTurn(xa) && xa.some((e) => e.type === 'background' && e.id === 'bg-1' && e.status === 'running'));
      await settled(prog, ja, x.id);
      await x._server.request('fake/notify', { notifications: [{ method: 'item/commandExecution/outputDelta', params: { threadId: x.id, turnId, itemId: 'bg-1', delta: 'ready\n' } }] });
      eq(flushes.length, 1, 'what the command left running prints is held for a later event');
      x._emit({ type: 'toast', level: 'info', text: 'held', at: 1 });
      eq([ja.entries(x.id).pop().ev.text, 'mark' in prog.state.threads[x.id]], ['held', false],
        'a checkpoint written while it is held has no mark for the conversation: the event it is held for comes from a line before the checkpoint\'s place in the output');
      flushes.shift()();
      eq(ja.entries(x.id).pop().ev.type, 'toolOutput', 'it is given');
      x._emit({ type: 'toast', level: 'info', text: 'given', at: 2 });
      eq(prog.state.threads[x.id].mark, ja.mark(x.id), 'and the next checkpoint has the mark again');
      const kept = clone(prog.state);
      late.withNext();
      await x._server.request('fake/notify', { notifications: [{ method: 'item/completed', params: { threadId: x.id, turnId,
        item: { ...cmd, status: 'completed', aggregatedOutput: 'ready\n', exitCode: 0, durationMs: 5 }, completedAtMs: 1797000005000 } }] });
      const told = ja.entries(x.id);
      eq(told.slice(-2).map((e) => [e.ev.type, e.ev.id, e.ev.status]), [['toolResult', 'bg-1', undefined], ['background', 'bg-1', 'done']],
        'the command ends after that checkpoint: its result and the end of its background work');
      b = make({ journalMark: journal().mark });
      const r = await b.adopt([gone(runners, prog, kept, x)]);
      const back = r.conversations[0];
      eq(back.resumesAt, kept.threads[x.id].mark, 'the next host gives the conversation back from the checkpoint\'s mark');
      const tb = watch(back.conv);
      r.start();
      await until(() => tb.some((e) => e.type === 'background' && e.status === 'done'));
      await readOn(back.conv);
      eq(noAt([...keptOf(told, back), ...tb]), noAt(told.map((e) => e.ev)), 'and tells its end again, once, as the host before told it');
      eq(back.conv.backgroundWork(), [], 'with nothing left running');
    } finally { if (late) late.undo(); await a.dispose().catch(() => {}); if (b) await b.dispose().catch(() => {}); runners.stopAll(); }
  });
};
