// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A `claude --bg` session a conversation stopped or removed itself is no end it has yet to see, whatever state it
 * ended in: neither the conversation's own notice (src/engines/claude/notices.js, and src/engines/codex/background.js
 * for a Codex conversation) nor its lead's (src/supervisors/turn-ends.js `endedWork`) names it. That holds for a session
 * that finished first and was removed after, for an id the command took from a variable or a file (the CLI's
 * `stopped <id>` or `removed <id>` line in the call's output says so), for an end heard before that output, and after
 * a reload or another conversation host, which read what an earlier one heard from the engine's folder. A session the
 * agent map, another conversation or the system stopped, one that failed of itself, and one whose stop a wrapper on
 * PATH answered with a question instead are told as before.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const S = '64aa0000-0000-4000-8000-0000000000a1';
const S2 = '64aa0000-0000-4000-8000-0000000000a2';
const T0 = Date.UTC(2026, 11, 14, 3, 19, 0);

const checks = async ({ eq, tmp, root }) => {
  const N = require(path.join(root, 'src', 'engines', 'claude', 'notices.js'));
  const { createTurnEnds, createEndedWork } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));

  /* ── The conversation's own notice (Claude Code) ── */
  {
    let clock = T0;
    const now = () => clock;
    const timers = [];
    const setTimer = (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; };
    const clearTimer = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    const run = async (ms) => {
      const end = clock + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        clock = t.at;
        await t.fn();
      }
      clock = end;
    };
    const told = tmp('own-stops-told');
    const convOf = (id, sent) => {
      const fns = new Set();
      const c = { id, status: 'idle', letGo: false, on(fn) { fns.add(fn); return () => fns.delete(fn); }, async send(text) { sent.push(text); } };
      c.emit = (ev) => { for (const fn of [...fns]) fn({ at: clock, ...ev }); };
      return c;
    };
    const running = (id) => ({ type: 'background', kind: 'session', id, title: `job ${id}`, status: 'running', state: 'working' });
    const ended = (id, outcome, extra) => ({ type: 'background', kind: 'session', id, title: `job ${id}`, status: 'done', outcome, endedAt: clock, ...extra });
    const named = (sent) => sent.join('\n').match(/\(([0-9a-f]{8})\)/g) || [];

    const sent = [];
    const conv = convOf(S, sent);
    const n = N.createNotices({ now, setTimer, clearTimer, toldDir: told, stoppedDir: '' });
    n.follow(conv);
    const other = [];
    const conv2 = convOf(S2, other);
    const n2 = N.createNotices({ now, setTimer, clearTimer, toldDir: told, stoppedDir: '' });
    n2.follow(conv2);
    for (const id of ['a1a1a1a1', 'b2b2b2b2', 'c3c3c3c3', 'd4d4d4d4', 'e5e5e5e5', 'f6f6f6f6', 'a7a7a7a7', 'b8b8b8b8', 'c9c9c9c9']) conv.emit(running(id));
    await run(1000);
    conv.status = 'working';
    conv.emit({ type: 'turnStart', turnId: 't1' });
    /* It finished; the conversation read its report and removed it, the id in a variable. */
    conv.emit(ended('a1a1a1a1', 'done', { result: 'All 12 pass.' }));
    conv.emit({ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'J=a1a1a1a1\n"$CC" rm "$J"' } });
    conv.emit({ type: 'toolResult', id: 'c1', content: 'removed a1a1a1a1', isError: false });
    /* Stopped with an id read from a file: its end is heard before the call's output. */
    conv.emit({ type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'J=$(jq -r .job state.json); "$CC" stop $J' } });
    conv.emit(ended('b2b2b2b2', 'stopped'));
    conv.emit({ type: 'toolResult', id: 'c2', content: 'stopped b2b2b2b2\n', isError: false });
    /* Removed by its id from a file; its record is gone, so it ends as one whose process died. */
    conv.emit({ type: 'toolCall', id: 'c3', name: 'PowerShell', input: { command: '& $env:CC rm (Get-Content job.id)' } });
    conv.emit({ type: 'toolResult', id: 'c3', content: '\u001b[2mremoved c3c3c3c3\u001b[0m\r\n', isError: false });
    conv.emit(ended('c3c3c3c3', 'died'));
    /* A wrapper on PATH took the stop for a question: the session was not stopped, and the agent map stopped it later. */
    conv.emit({ type: 'toolCall', id: 'c4', name: 'Bash', input: { command: 'claude stop d4d4d4d4' } });
    conv.emit({ type: 'toolResult', id: 'c4', content: 'Do you want me to stop the session d4d4d4d4 now?', isError: false });
    conv.emit(ended('d4d4d4d4', 'stopped'));
    /* Another conversation stopped this one's session. */
    conv2.emit({ type: 'toolCall', id: 'x1', name: 'Bash', input: { command: 'claude stop e5e5e5e5' } });
    conv2.emit({ type: 'toolResult', id: 'x1', content: 'stopped e5e5e5e5', isError: false });
    conv.emit(ended('e5e5e5e5', 'stopped'));
    /* A command that only shows a log naming it is no stop. */
    conv.emit({ type: 'toolCall', id: 'c6', name: 'Bash', input: { command: 'grep -h stopped logs/*.txt' } });
    conv.emit({ type: 'toolResult', id: 'c6', content: 'stopped f6f6f6f6', isError: false });
    conv.emit(ended('f6f6f6f6', 'stopped'));
    /* Failed of itself; stopped by no one the conversation heard of. */
    conv.emit(ended('a7a7a7a7', 'failed', { result: 'exit 2' }));
    conv.emit(ended('b8b8b8b8', 'stopped'));
    /* A stop whose output went elsewhere still counts. */
    conv.emit({ type: 'toolCall', id: 'c9', name: 'Bash', input: { command: '"$CC" stop c9c9c9c9 >/dev/null 2>&1' } });
    conv.emit({ type: 'toolResult', id: 'c9', content: '(Bash completed with no output)', isError: false });
    conv.emit(ended('c9c9c9c9', 'stopped'));
    conv.status = 'idle';
    conv.emit({ type: 'turnEnd', turnId: 't1' });
    await run(70000);
    eq(named(sent).sort(), ['(a7a7a7a7)', '(b8b8b8b8)', '(d4d4d4d4)', '(e5e5e5e5)', '(f6f6f6f6)'],
      'the notice names the sessions others stopped, the one that failed, one whose stop a wrapper only asked about and one a log merely names; '
      + 'not one that finished and was removed after, one stopped or removed by an id from a variable or a file, or one whose stop printed nothing');
    eq(other, [], 'the conversation that stopped another\'s session is told nothing of it');

    /* A reload: the next follower of the conversation, in a window reloaded or another conversation host, knows the
       stop an earlier one heard. */
    sent.length = 0;
    conv.emit(running('d0d0d0d0'));
    conv.emit({ type: 'toolCall', id: 'c10', name: 'Bash', input: { command: 'for j in $(cat jobs.txt); do "$CC" stop $j; done' } });
    conv.emit({ type: 'toolResult', id: 'c10', content: 'stopped d0d0d0d0', isError: false });
    n.dispose();
    const sent2 = [];
    const again = convOf(S, sent2);
    const n3 = N.createNotices({ now, setTimer, clearTimer, toldDir: told, stoppedDir: '' });
    n3.follow(again);
    again.emit(running('d0d0d0d0'));
    again.emit(running('e1e1e1e1'));
    await run(1000);
    again.emit(ended('d0d0d0d0', 'stopped'));
    again.emit(ended('e1e1e1e1', 'stopped'));
    await run(70000);
    eq(named(sent2), ['(e1e1e1e1)'], 'after a reload a session the conversation stopped before it is still not told; another one is');
    n2.dispose();
    n3.dispose();
  }

  /* ── The lead's notice: the ended work a place keeps for the session table ── */
  {
    const dir = tmp('own-stops-engine');
    const listeners = new Set();
    const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => 5000, dir });
    const key = `claude:${S}`;
    const emit = (ev) => { for (const fn of listeners) fn({ key, ev }); };
    const bgEv = (id, status, outcome) => Object.assign({ type: 'background', kind: 'session', id, title: id, status }, outcome ? { outcome } : {});
    const work = () => (ends.annotate([{}], () => key)[0].endedWork || []).map((w) => w.key);
    for (const id of ['1a1a1a1a', '2b2b2b2b', '3c3c3c3c', '4d4d4d4d', '5e5e5e5e']) emit(bgEv(id, 'running'));
    emit({ type: 'toolCall', id: 'k1', name: 'Bash', input: { command: 'J=1a1a1a1a; "$CC" rm $J' } });
    emit(bgEv('1a1a1a1a', 'done', 'died'));
    emit({ type: 'toolResult', id: 'k1', content: 'removed 1a1a1a1a', isError: false });
    emit({ type: 'toolCall', id: 'k2', name: 'Bash', input: { command: 'claude stop 2b2b2b2b' } });
    emit({ type: 'toolResult', id: 'k2', content: 'Stop session 2b2b2b2b? I can do that once you confirm.', isError: false });
    emit(bgEv('2b2b2b2b', 'done', 'stopped'));
    emit(bgEv('3c3c3c3c', 'done', 'stopped'));
    emit(bgEv('4d4d4d4d', 'done', 'failed'));
    emit({ type: 'toolCall', id: 'k5', name: 'Bash', input: { command: '"$CC" stop "$(cat last.id)"' } });
    emit({ type: 'toolResult', id: 'k5', content: 'stopped 5e5e5e5e', isError: false });
    emit(bgEv('5e5e5e5e', 'done', 'stopped'));
    eq(work(), ['job:2b2b2b2b', 'job:3c3c3c3c', 'job:4d4d4d4d'],
      'the lead is told of a session another stopped, one that failed and one whose stop a wrapper only asked about; not of one the conversation '
      + 'removed or stopped by an id from a variable or a file, its end heard before the output or after it');
    ends.dispose();

    /* Another conversation host, or the window's chat pages, which name the conversation by its session id alone. */
    const ended2 = createEndedWork({ dir });
    ended2.event(S, bgEv('5e5e5e5e', 'running'));
    ended2.event(S, bgEv('5e5e5e5e', 'done', 'stopped'));
    ended2.event(S, bgEv('6f6f6f6f', 'running'));
    ended2.event(S, bgEv('6f6f6f6f', 'done', 'stopped'));
    ended2.event(S2, bgEv('5e5e5e5e', 'running'));
    ended2.event(S2, bgEv('5e5e5e5e', 'done', 'stopped'));
    eq([ended2.of(S).map((w) => w.key), ended2.of(S2).map((w) => w.key)], [['job:6f6f6f6f'], ['job:5e5e5e5e']],
      'a place that did not hear the stop knows it from the engine\'s folder, for that conversation alone');
  }

  /* ── A Codex conversation's own notice of the claude --bg sessions it started ── */
  {
    const bg = require(path.join(root, 'src', 'engines', 'codex', 'background.js'));
    const FP = fakePid;
    const BOOT = 1797000000;
    const flush = () => new Promise((r) => setImmediate(r));
    const iso = (ms) => new Date(ms).toISOString();
    const proc = tmp('own-stops-proc');
    fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
    const put = (pid, { comm, start, argv }) => {
      const d = path.join(proc, String(pid));
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S 1 ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
      fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
      fs.writeFileSync(path.join(d, 'environ'), 'PATH=/usr/bin\0');
    };
    const drop = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
    const claudeHome = tmp('own-stops-claude');
    fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
    const record = (pid, d) => fs.writeFileSync(path.join(claudeHome, 'sessions', `${pid}.json`), JSON.stringify({ pid, ...d }));
    const job = (id, d) => { fs.mkdirSync(path.join(claudeHome, 'jobs', id), { recursive: true }); fs.writeFileSync(path.join(claudeHome, 'jobs', id, 'state.json'), JSON.stringify(d)); };
    const T = '01a2dddd-0000-7000-8000-000000000001';
    const rollout = path.join(tmp('own-stops-rollouts'), `rollout-${T}.jsonl`);
    const line = (at, payload) => `${JSON.stringify({ timestamp: iso(at), type: 'response_item', payload })}\n`;
    let clock = BOOT * 1000 + 3600e3;
    const jobs = ['0a0b0c0d', '1a1b1c1d', '2a2b2c2d', '3a3b3c3d', '4a4b4c4d'];
    const calls = [];
    jobs.forEach((id, i) => {
      calls.push(line(clock - 60e3 + i, { type: 'function_call', name: 'exec_command', call_id: `l${i}`, arguments: JSON.stringify({ cmd: `claude --bg 'task ${i}'` }) }));
      calls.push(line(clock - 59e3 + i, { type: 'function_call_output', call_id: `l${i}`, output: `backgrounded · ${id}\n` }));
    });
    fs.writeFileSync(rollout, calls.join(''));
    const notices = [];
    const fns = new Set();
    const t = { id: T, title: 'Codex lead', status: 'idle', turnRunning: false, on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, backgroundWork: () => [],
      rolloutPath: () => rollout, hasThread: () => true, sendNotice: async (text) => { notices.push(text); return { type: 'turnEnd' }; } };
    const part = bg.create({
      ctx: { proc, now: () => clock, storageDir: tmp('own-stops-storage'), claudeHome, codexSettings: () => ({ detachedEndNotices: true }),
        timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} }, kill: () => {}, run: async () => ({ code: 0, stdout: '', stderr: '' }) },
      log: () => {}, open: new Map([[T, t]]), ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
    part.conversation(t);
    const scan = async () => { await part.engine.scanLeftRunning(); await flush(); await flush(); };
    try {
      jobs.forEach((id, i) => {
        put(FP(300 + i), { comm: 'claude', start: 3000 + i, argv: ['claude', 'daemon-session'] });
        record(FP(300 + i), { procStart: String(3000 + i), kind: 'bg', status: 'busy', jobId: id, name: `task ${i}` });
        job(id, { state: 'working', name: `task ${i}`, createdAt: iso(clock - 60e3), updatedAt: iso(i === 3 ? clock - 5 * 60e3 : clock) });
      });
      await scan();
      clock += 1000;
      const out = (at, call, cmd, output) => [line(at, { type: 'function_call', name: 'exec_command', call_id: call, arguments: JSON.stringify({ cmd }) }),
        line(at + 1, { type: 'function_call_output', call_id: call, output })].join('');
      /* 0: finished, then removed by the conversation, the id in a variable, before its notice went out. */
      job(jobs[0], { state: 'done', name: 'task 0', createdAt: iso(clock - 60e3), updatedAt: iso(clock), lastTerminalAt: iso(clock), output: { result: 'Done.' } });
      /* 1: stopped by an id read from a file. */
      fs.appendFileSync(rollout, out(clock, 's1', 'J=$(cat job1.id); claude stop "$J"', 'Chunk ID: 1\nWall time: 0.4 seconds\nProcess exited with code 0\nOutput:\nstopped 1a1b1c1d\n'));
      job(jobs[1], { state: 'stopped', name: 'task 1', createdAt: iso(clock - 60e3), updatedAt: iso(clock), lastTerminalAt: iso(clock) });
      /* 2: stopped by someone else. */
      job(jobs[2], { state: 'stopped', name: 'task 2', createdAt: iso(clock - 60e3), updatedAt: iso(clock), lastTerminalAt: iso(clock) });
      /* 3: removed by its id; its process went, and its record still says it works. */
      fs.appendFileSync(rollout, out(clock, 's3', 'claude rm 3a3b3c3d', 'removed 3a3b3c3d\n'));
      drop(FP(303));
      fs.rmSync(path.join(claudeHome, 'sessions', `${FP(303)}.json`), { force: true });
      /* 4: a wrapper answered the stop with a question; the session finished later. */
      fs.appendFileSync(rollout, out(clock, 's4', 'claude stop 4a4b4c4d', 'Output:\nShall I stop 4a4b4c4d? Say yes to go on.\n'));
      job(jobs[4], { state: 'done', name: 'task 4', createdAt: iso(clock - 60e3), updatedAt: iso(clock), lastTerminalAt: iso(clock), output: { result: 'Late.' } });
      await scan();
      fs.appendFileSync(rollout, out(clock + 500, 's0', 'J=0a0b0c0d\nclaude rm "$J"', 'removed 0a0b0c0d\n'));
      clock += bg.BATCH_QUIET_MS + 1000;
      await scan();
      const told = notices.filter((x) => x.includes('claude --bg')).join('\n');
      eq((told.match(/\(([0-9a-f]{8})\)/g) || []).sort(), ['(2a2b2c2d)', '(4a4b4c4d)'],
        'a Codex conversation is told of the session someone else stopped and of one that finished after a wrapper only asked about stopping it; '
        + 'not of one it removed after it finished, stopped by an id from a file, or removed by its id before its process went');
    } finally {
      part.dispose();
    }
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
