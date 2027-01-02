// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The notice that a command an OpenCode conversation left detached is no longer running (src/host/detached-ends.js):
   from the lists the window's scan already makes, only for what ended while a page showed the conversation, only for
   commands its own shell calls started, counting a pid the system has given to another process as an end, and one
   notice for ends that come together, through the conversation's gate. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createIdleTurns, SETTLE_MS } = require('../../src/host/idle-turns');
const { createDetachedEnds, noticeText, namedBy, claimer, BATCH_QUIET_MS, RAN_BEFORE_MS, LEFT_KEEP_MS, TOLD_KEEP_MS } = require('../../src/host/detached-ends');
const { NOTICE_HEAD } = require('../../src/opencode/tower-turns');
const { NOTICE_END } = require('../../src/notices');
const mapper = require('../../src/opencode/mapper');
const vm = require('../../src/ui/view-model');

const SID = 'ses_fakeDetachedConv0001';
/* The fake machine booted at this second, and its clock ticks 100 times a second. */
const BOOT = 1_799_990_000;

function clock(start = 1_800_000_000_000) {
  let t = start;
  let seq = 0;
  const due = new Map();
  const timers = {
    setTimeout: (fn, ms) => { const id = ++seq; due.set(id, { at: t + Math.max(0, ms), fn }); return id; },
    clearTimeout: (id) => { due.delete(id); },
  };
  const advance = async (ms) => {
    const end = t + ms;
    for (;;) {
      const next = [...due.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      due.delete(next[0]);
      t = next[1].at;
      next[1].fn();
      await new Promise((r) => setImmediate(r));
    }
    t = end;
    await new Promise((r) => setImmediate(r));
  };
  return { now: () => t, timers, advance, pending: () => due.size };
}

/* A /proc with a boot time and the processes the test puts in it. */
function fakeProc() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-ends-proc-'));
  fs.writeFileSync(path.join(dir, 'stat'), `cpu  1 2 3\nbtime ${BOOT}\n`);
  const startTicks = (ms) => Math.round((ms / 1000 - BOOT) * 100);
  return {
    dir,
    /* A process `pid` that started at epoch ms `startedAt`, in state `state`. */
    run(pid, startedAt, state = 'S') {
      fs.mkdirSync(path.join(dir, String(pid)), { recursive: true });
      const rest = [state, '1', ...Array(17).fill('0'), String(startTicks(startedAt))];
      fs.writeFileSync(path.join(dir, String(pid), 'stat'), `${pid} (cmd) ${rest.join(' ')} 0 0\n`);
    },
    end(pid) { fs.rmSync(path.join(dir, String(pid)), { recursive: true, force: true }); },
  };
}

function conversation(id = SID, saved = []) {
  const subs = new Set();
  const conv = {
    id, status: 'idle', sent: [], saved: { events: saved },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(ev) { for (const fn of [...subs]) fn(ev); },
    send(text) {
      conv.sent.push(text);
      conv.status = 'working';
      conv.emit({ type: 'turnStart' });
      return new Promise((resolve) => { conv.finish = () => { conv.status = 'idle'; const end = { type: 'turnEnd', reason: 'endTurn' }; conv.emit(end); resolve(end); }; });
    },
  };
  return conv;
}

const bash = (command, at) => ({ type: 'toolCall', id: `t${at}`, name: 'bash', input: { command }, at });

function setup({ enabled = () => true, saved, owns, claim } = {}) {
  const c = clock();
  const proc = fakeProc();
  const turns = createIdleTurns({ now: c.now, timers: c.timers });
  const ends = createDetachedEnds({ turns, enabled, proc: proc.dir, now: c.now, timers: c.timers, ...(owns ? { owns } : {}), ...(claim ? { claim } : {}) });
  const started = c.now() - 60e3;
  const conv = conversation(SID, saved || [bash('nohup python3 server.py > out.log 2>&1 &', started - 1000)]);
  const page = turns.open(conv);
  return { c, proc, turns, ends, conv, page, started };
}

test('the end of a command the conversation started is reported once it is gone, after the batch\'s quiet time and the gate', async () => {
  const s = setup();
  const cmd = { pid: 4242, command: 'python3 server.py', startedAt: s.started };
  s.proc.run(4242, s.started);
  assert.deepEqual(s.ends.saw(SID, [cmd]), [], 'the first list after the page opened only says what runs');
  assert.deepEqual(s.ends.saw(SID, [cmd]), []);
  s.proc.end(4242);
  const ended = s.ends.saw(SID, []);
  assert.deepEqual(ended.map((e) => e.pid), [4242]);
  await s.c.advance(BATCH_QUIET_MS - 1);
  assert.deepEqual(s.conv.sent, []);
  await s.c.advance(SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
  const text = s.conv.sent[0];
  /* What happened comes right after the head: the page folds the notice to its first sentence, and a narrow log cuts
     that line at its end. */
  assert.equal(text.startsWith(`${NOTICE_HEAD} No longer running: a command this conversation left running detached. `
    + 'Its exit code cannot be known; look at its output if you need the result.\n'), true, text);
  assert.equal(text.includes('`python3 server.py` (pid 4242'), true);
  assert.equal(text.endsWith(NOTICE_END), true);
  s.ends.saw(SID, []);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'reported once');
});

test('a list that leaves out a command still running reports nothing; a pid the system has given to a new process counts as an end', async () => {
  const s = setup();
  const cmd = { pid: 5151, command: 'python3 server.py', startedAt: s.started };
  s.proc.run(5151, s.started);
  s.ends.saw(SID, [cmd]);
  assert.deepEqual(s.ends.saw(SID, []), [], 'still in /proc with its start time');
  assert.deepEqual(s.ends.saw(SID, [cmd]), []);
  s.proc.run(5151, s.started + 120e3);
  assert.deepEqual(s.ends.saw(SID, []).map((e) => e.pid), [5151], 'same pid, another start: the command ended');
  s.proc.run(6161, s.started, 'Z');
  s.ends.saw(SID, [{ pid: 6161, command: 'python3 server.py --port 2', startedAt: s.started }]);
  assert.deepEqual(s.ends.saw(SID, []).map((e) => e.pid), [6161], 'a zombie has exited');
});

test('a command none of its shell calls named, or a tool\'s helper mode, is not reported', async () => {
  const s = setup();
  const helper = { pid: 7001, command: 'uploader __otel-server', startedAt: s.started };
  const other = { pid: 7002, command: 'gradle-daemon --foreground', startedAt: s.started };
  s.ends.saw(SID, [helper, other]);
  assert.deepEqual(s.ends.saw(SID, []), []);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.deepEqual(s.conv.sent, []);
  /* Named by a call that came while the page was open counts. */
  s.conv.emit(bash('setsid ./watch-build.sh &', s.c.now()));
  const own = { pid: 7003, command: '/bin/bash ./watch-build.sh', startedAt: s.c.now() + 1000 };
  s.ends.saw(SID, [own]);
  assert.deepEqual(s.ends.saw(SID, []).map((e) => e.pid), [7003]);
});

test('a call more than half an hour before the command started does not name it', () => {
  const start = 1_800_000_000_000;
  const entry = { command: 'python3 server.py', startedAt: start };
  assert.equal(namedBy(entry, [{ text: 'python3 server.py &', at: start - RAN_BEFORE_MS - 1 }]), false);
  assert.equal(namedBy(entry, [{ text: 'python3 server.py &', at: start - 1000 }]), true);
  assert.equal(namedBy(entry, [{ text: 'python3 server.py &', at: 0 }]), true, 'a call with no time counts');
});

test('ends close together share one notice; nothing is reported while the notices are off or once the page closed', async () => {
  let on = true;
  const s = setup({ enabled: () => on });
  const a = { pid: 8001, command: 'python3 server.py', startedAt: s.started };
  const b = { pid: 8002, command: 'python3 server.py --other', startedAt: s.started };
  s.ends.saw(SID, [a, b]);
  s.ends.saw(SID, [b]);
  await s.c.advance(5000);
  s.ends.saw(SID, []);
  await s.c.advance(BATCH_QUIET_MS + SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
  assert.equal(s.conv.sent[0].startsWith(`${NOTICE_HEAD} No longer running: 2 commands this conversation left running detached. `
    + 'Their exit codes cannot be known;'), true, s.conv.sent[0]);
  s.conv.finish();
  on = false;
  const c2 = { pid: 8003, command: 'python3 server.py --third', startedAt: s.started };
  s.ends.saw(SID, [c2]);
  assert.deepEqual(s.ends.saw(SID, []), [], 'off: not kept to be reported later either');
  on = true;
  const d = { pid: 8004, command: 'python3 server.py --fourth', startedAt: s.started };
  s.ends.saw(SID, [d]);
  s.ends.saw(SID, []);
  s.page.release();
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'the page closed before it went');
  assert.deepEqual(s.ends.saw(SID, []), [], 'a conversation that no page shows gets no notice');
});

test('a busy conversation gets the notice after its turn, never in it', async () => {
  const s = setup();
  const a = { pid: 9001, command: 'python3 server.py', startedAt: s.started };
  s.ends.saw(SID, [a]);
  s.conv.status = 'working';
  s.conv.emit({ type: 'turnStart' });
  s.ends.saw(SID, []);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.deepEqual(s.conv.sent, []);
  s.conv.status = 'idle';
  s.conv.emit({ type: 'turnEnd', reason: 'endTurn' });
  await s.c.advance(SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
});

test('the notice reaches the chat page as Agent Tower\'s, live and replayed, and is not the user\'s message', () => {
  const text = noticeText([{ pid: 1, command: 'sleep 100', startedAt: 1_800_000_000_000, goneAt: 1_800_000_100_000 }]);
  const m = mapper.createMapper({ now: () => 1_800_000_200_000 });
  const [, msg] = m.begin('t1', text, 1_800_000_200_000);
  assert.equal(msg.synthetic, true, 'the mapper marks it');
  const drawn = (events) => vm.reduceAll(events, vm.initialState()).items.map((it) => [it.kind, it.label || '', it.system === true]);
  assert.deepEqual(drawn(m.begin('t2', text, 1_800_000_200_000)), [['aside', 'Agent Tower notice', true]], 'drawn folded, as Agent Tower\'s');
  /* Replayed from OpenCode's record of the conversation, as a reopened tab reads it. */
  const r = mapper.createMapper({ now: () => 1_800_000_300_000 });
  r.replayStart();
  const replayed = r.update({ sessionUpdate: 'user_message_chunk', messageId: 'msg_1', content: { type: 'text', text } });
  const user = replayed.concat(r.replayEnd()).find((e) => e.type === 'userMessage');
  assert.equal(user && user.synthetic, true, 'replayed, it is marked too');
  /* Before the change the page drew the same message as one the user typed. */
  assert.deepEqual(drawn([{ type: 'turnStart', turnId: 't3', at: 1 }, { type: 'userMessage', text, at: 1 }])[0][0], 'user');
});

test('an end found while another place tells this conversation\'s ends (owns) is left to it, and one told elsewhere already (claim) is not told again', async () => {
  let mine = false;
  const claimed = [];
  /* The other place told 9301, which it was left, and 9302, which this place finds only later. */
  const s = setup({ owns: (id) => { assert.equal(id, SID); return mine; }, claim: (id, e) => { claimed.push([id, e.pid]); return e.pid !== 9301 && e.pid !== 9302; } });
  const a = { pid: 9301, command: 'python3 server.py', startedAt: s.started };
  const b = { pid: 9302, command: 'python3 server.py --second', startedAt: s.started };
  const c = { pid: 9303, command: 'python3 server.py --third', startedAt: s.started };
  s.ends.saw(SID, [a, b, c]);
  assert.deepEqual(s.ends.saw(SID, [b, c]), [], 'found while another place tells them: not this one\'s');
  assert.deepEqual(claimed, [], 'and not claimed');
  mine = true;
  assert.deepEqual(s.ends.saw(SID, []).map((e) => e.pid), [9303], 'once this place tells them: the end it claims, not the ones claimed elsewhere');
  assert.deepEqual(claimed, [[SID, 9301], [SID, 9302], [SID, 9303]]);
  await s.c.advance(BATCH_QUIET_MS + SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
  assert.equal(s.conv.sent[0].includes('(pid 9303'), true);
  assert.equal(/pid 930[12]\b/.test(s.conv.sent[0]), false, 'neither the end the other place told nor the one told there');
});

/* Two places that tell one conversation's ends, as a window and the conversation host do, each with its own gate over
   the same conversation and claims in one shared folder: the window tells the ends found while its page shows the
   conversation; the host those found while no window is attached to it (`attached`), and then those it left to the
   window that no window took. */
function twoPlaces({ windowBatch = BATCH_QUIET_MS } = {}) {
  const c = clock();
  const proc = fakeProc();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-ends-two-'));
  const started = c.now() - 60e3;
  const conv = conversation(SID, [bash('nohup python3 server.py > out.log 2>&1 &', started - 1000)]);
  const place = { attached: true };
  const windowTurns = createIdleTurns({ now: c.now, timers: c.timers });
  const windowEnds = createDetachedEnds({ turns: windowTurns, proc: proc.dir, now: c.now, timers: c.timers, quietMs: windowBatch, maxMs: windowBatch, claim: claimer(dir) });
  const hostTurns = createIdleTurns({ now: c.now, timers: c.timers });
  const hostEnds = createDetachedEnds({ turns: hostTurns, proc: proc.dir, now: c.now, timers: c.timers, owns: () => !place.attached, claim: claimer(dir) });
  hostTurns.open(conv);
  const page = windowTurns.open(conv);
  const cmd = { pid: 4343, command: 'python3 server.py', startedAt: started };
  proc.run(4343, started);
  windowEnds.saw(SID, [cmd]);
  hostEnds.saw(SID, [cmd]);
  /* The window lets go of the conversation once its page closed, as its chat editor does. */
  const closePage = () => { page.release(); place.attached = false; hostEnds.recheck(SID); };
  return { c, proc, dir, conv, place, windowEnds, hostEnds, page, cmd, closePage, claims: () => fs.readdirSync(dir) };
}

test('a page that closes while the notice of an end it claimed waits gives that end back, and the host tells it once; the window does not', async () => {
  const s = twoPlaces();
  s.proc.end(4343);
  assert.deepEqual(s.windowEnds.saw(SID, []).map((e) => e.pid), [4343], 'the window, whose page shows the conversation, takes the end');
  assert.deepEqual(s.hostEnds.saw(SID, []), [], 'the host, with a window attached, leaves it to the window');
  assert.equal(s.claims().length, 1, 'claimed once, by the window');
  await s.c.advance(BATCH_QUIET_MS / 2);
  assert.deepEqual(s.conv.sent, [], 'still in its batch');
  s.closePage();
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'told once, by the host');
  assert.equal(s.conv.sent[0].includes('(pid 4343'), true);
  assert.equal(s.claims().length, 1, 'and claimed again, by the host');
  s.conv.finish();
  s.hostEnds.saw(SID, []);
  s.hostEnds.recheck(SID);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'not told again');
});

test('a window that goes while the notice of an end it claimed waits gives that end back too', async () => {
  const s = twoPlaces();
  s.proc.end(4343);
  s.windowEnds.saw(SID, []);
  s.hostEnds.saw(SID, []);
  s.windowEnds.dispose();
  assert.equal(s.claims().length, 0, 'given back');
  s.place.attached = false;
  s.hostEnds.recheck(SID);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'told once, by the host');
});

test('the end of a notice the window sent before its page closed is not told again by the host', async () => {
  const s = twoPlaces({ windowBatch: 1000 });
  s.proc.end(4343);
  s.windowEnds.saw(SID, []);
  s.hostEnds.saw(SID, []);
  await s.c.advance(1000 + SETTLE_MS);
  assert.equal(s.conv.sent.length, 1, 'the window told it while its page showed the conversation');
  s.conv.finish();
  s.closePage();
  s.hostEnds.saw(SID, []);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'the host does not tell it again');
});

test('an end the host had not found yet when the page gave it back is told once by the host when it finds it', async () => {
  const s = twoPlaces();
  s.proc.end(4343);
  assert.deepEqual(s.windowEnds.saw(SID, []).map((e) => e.pid), [4343]);
  /* The host's reading still lists the command, as one made before it ended. */
  s.hostEnds.saw(SID, [s.cmd]);
  s.closePage();
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.deepEqual(s.conv.sent, [], 'nothing to tell yet: the host has not found the end');
  assert.deepEqual(s.hostEnds.saw(SID, []).map((e) => e.pid), [4343], 'its next reading finds it, no window attached, and takes the claim the window gave back');
  await s.c.advance(BATCH_QUIET_MS + SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
});

test('an end found while a window was attached with no page of the conversation is told by the host once that window lets go of it', async () => {
  const s = twoPlaces();
  /* The window had the conversation open with no page: its gate never opened. */
  s.page.release();
  s.proc.end(4343);
  assert.deepEqual(s.hostEnds.saw(SID, []), [], 'a window is attached: left to it');
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.deepEqual(s.conv.sent, []);
  s.place.attached = false;
  assert.deepEqual(s.hostEnds.recheck(SID).map((e) => e.pid), [4343], 'no window took it: the host does, once none is attached');
  await s.c.advance(BATCH_QUIET_MS + SETTLE_MS);
  assert.equal(s.conv.sent.length, 1);
  s.conv.finish();
  s.hostEnds.recheck(SID);
  await s.c.advance(10 * BATCH_QUIET_MS);
  assert.equal(s.conv.sent.length, 1, 'once');
});

test('an end left to another place whose claim is still held is tried again later, and is let go after LEFT_KEEP_MS', async () => {
  let mine = false;
  const held = new Set([9401, 9402]);
  const s = setup({ owns: () => mine, claim: (id, e) => !held.has(e.pid) });
  const a = { pid: 9401, command: 'python3 server.py', startedAt: s.started };
  const b = { pid: 9402, command: 'python3 server.py --second', startedAt: s.started };
  s.ends.saw(SID, [a, b]);
  s.ends.saw(SID, []);
  mine = true;
  assert.deepEqual(s.ends.recheck(SID), [], 'both claims held elsewhere');
  held.delete(9401);
  assert.deepEqual(s.ends.saw(SID, []).map((e) => e.pid), [9401], 'a claim given back is taken at the next reading');
  await s.c.advance(LEFT_KEEP_MS + 1);
  held.delete(9402);
  assert.deepEqual(s.ends.recheck(SID), [], 'one left for longer than LEFT_KEEP_MS is no longer tried');
  assert.ok(LEFT_KEEP_MS < TOLD_KEEP_MS, 'well before the claims are removed, so that a removed claim is never taken again');
});

test('claimer().release() gives an end back, after which another place can take it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-ends-release-'));
  const here = claimer(dir);
  const there = claimer(dir);
  const end = { pid: 4242, startedAt: 1_799_999_000_000 };
  assert.equal(here(SID, end), true);
  assert.equal(there(SID, end), false);
  assert.equal(typeof here.release, 'function');
  assert.equal(here.release(SID, end), true);
  assert.equal(here.release(SID, end), true, 'giving back one no place holds is no error');
  assert.equal(there(SID, end), true, 'given back, another place takes it');
});

test('claimer(): each end is claimed once across places that share its folder, and old claims are removed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-ends-claims-'));
  /* The files' own times are the system's. */
  let t = Date.now();
  const here = claimer(dir, { now: () => t });
  const there = claimer(dir, { now: () => t });
  const end = { pid: 4242, startedAt: 1_799_999_000_000 };
  assert.equal(here(SID, end), true, 'the first place to find it takes it');
  assert.equal(there(SID, end), false, 'another place that finds the same end does not');
  assert.equal(here(SID, end), false, 'nor does the first again');
  assert.equal(there(SID, { pid: 4242, startedAt: 1_799_999_500_000 }), true, 'a later process with the same pid is another end');
  assert.equal(there('ses_otherConversation01', end), true, 'and so is another conversation\'s');
  const old = path.join(dir, fs.readdirSync(dir)[0]);
  const long = new Date(t - 8 * 24 * 3600e3);
  fs.utimesSync(old, long, long);
  const kept = fs.readdirSync(dir).length;
  t += 1000;
  const third = claimer(dir, { now: () => t });
  assert.equal(third(SID, { pid: 1, startedAt: 2 }), true);
  assert.equal(fs.readdirSync(dir).length, kept, 'a claim older than a week is removed as a new place makes its first claim');
});
