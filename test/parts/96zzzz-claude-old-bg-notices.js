// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation is told of the `claude --bg` sessions it started when it is opened again
 * (src/engines/claude/notices.js, follow.js recall(), background.js createJobs()), on records in a Claude Code folder
 * of the check's own as Claude Code 2.1.351 writes them (times as ISO strings; once as numbers, as a test corpus has
 * them):
 *   - opening an old conversation tells it nothing, whatever its session's record says: finished days ago, still
 *     working with its process long gone, waiting for an answer with its process alive, finished half a minute ago;
 *     nor does opening it again after its tab let it go;
 *   - a session seen running while the conversation is open that then ends is told once: not again by a follower of
 *     another window or process that saw it too, nor when the tab takes the conversation up again;
 *   - a session the conversation launches while it is open that has already failed by its first event is told;
 *   - a session that ends while no tab has the conversation is not told when one takes it up again.
 * Ids, pids and times are made up; the live process of a session is this check's own.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;
const iso = (ms) => new Date(ms).toISOString();
const sidOf = (n) => `0c2e${String(n).padStart(4, '0')}-5b7d-4f19-8a3c-${String(n).padStart(12, '0')}`;
const jobOf = (n) => `c2e0${String(n).padStart(4, '0')}`;

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const B = require(path.join(C, 'background.js'));
  const F = require(path.join(C, 'follow.js'));
  const N = require(path.join(C, 'notices.js'));
  const T0 = Date.parse('2026-12-18T08:00:00.000Z');
  let clock = T0;
  const now = () => clock;
  const timers = [];
  const setTimer = (fn, ms) => { const t = { fn, at: clock + ms, unref() {} }; timers.push(t); return t; };
  const clearTimer = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  const run = async (ms) => {
    const end = clock + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      clock = Math.max(clock, t.at);
      await t.fn();
    }
    clock = end;
  };

  const home = tmp('old-bg-claude');
  const told = tmp('old-bg-told');
  const cwd = '/work/demo';
  const project = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(project, { recursive: true });
  const record = (job, fields) => {
    fs.mkdirSync(path.join(home, 'jobs', job), { recursive: true });
    fs.writeFileSync(path.join(home, 'jobs', job, 'state.json'), JSON.stringify({ name: `docs ${job}`, intent: 'Check the docs links', tokens: 900, ...fields }));
  };
  /* The session's process: this check's own, which runs. */
  const live = (job) => {
    fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, 'sessions', `${process.pid}.json`), JSON.stringify({ pid: process.pid, kind: 'bg', jobId: job, status: 'busy' }));
  };
  /* A transcript whose one Bash call launched `job` (none for a conversation that launched nothing). */
  const transcript = (sid, job) => {
    const rows = [{ type: 'user', sessionId: sid, cwd, message: { role: 'user', content: 'Check the links in the background.' }, timestamp: iso(T0 - 4 * DAY) }];
    if (job) {
      const call = `toolu_${job}`;
      const out = `backgrounded · ${job}\n  claude attach ${job}   open in this terminal`;
      rows.push({ type: 'assistant', sessionId: sid, cwd, message: { role: 'assistant', content: [{ type: 'tool_use', id: call, name: 'Bash', input: { command: 'claude --bg "Check the links"' } }] } },
        { type: 'user', sessionId: sid, cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: out }] }, toolUseResult: { stdout: out } });
    }
    fs.writeFileSync(path.join(project, `${sid}.jsonl`), `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
  };

  /* A conversation as the engine hands one out, followed as follow.js follows it: its `claude --bg` sessions found
     again (recall), then the notices. dispose() lets it go as a chat tab does, and open() takes it up again. */
  const opened = (sid, { follower = null, dir = told } = {}) => {
    const listeners = new Set();
    const sent = [];
    const c = { id: sid, status: 'idle', letGo: false, running: () => false, on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      dispose() { listeners.clear(); }, async sendNotice(text) { sent.push(text); return {}; }, emit(ev) { for (const fn of [...listeners]) fn(ev); } };
    const n = follower || N.createNotices({ now, setTimer, clearTimer, toldDir: dir });
    const take = () => { F.recall(c, { home, setTimer, clearTimer, jobsOf: (d) => B.createJobs({ dir: d, now }) }); n.follow(c); };
    take();
    return { c, n, sent, close() { c.letGo = true; c.dispose(); }, open() { c.letGo = false; take(); } };
  };

  /* ── Opening old conversations ── */
  const kinds = [
    ['finished days ago', (j) => record(j, { state: 'done', output: { result: 'All links work.' }, createdAt: iso(T0 - 3 * DAY - 60e3), updatedAt: iso(T0 - 3 * DAY),
      firstTerminalAt: iso(T0 - 3 * DAY), lastTerminalAt: iso(T0 - 3 * DAY) })],
    ['finished days ago, its times in milliseconds', (j) => record(j, { state: 'done', output: { result: 'All links work.' }, createdAt: T0 - 3 * DAY - 60e3,
      updatedAt: T0 - 3 * DAY, firstTerminalAt: T0 - 3 * DAY, lastTerminalAt: T0 - 3 * DAY })],
    ['still working by its record, its process long gone', (j) => record(j, { state: 'working', detail: 'Reading', createdAt: iso(T0 - 2 * DAY - 60e3),
      updatedAt: iso(T0 - 2 * DAY), firstTerminalAt: null })],
    ['waiting for an answer, its process alive', (j) => { record(j, { state: 'blocked', needs: 'login required — run /login', createdAt: iso(T0 - 600e3),
      updatedAt: iso(T0 - 590e3), firstTerminalAt: null }); live(j); }],
    ['finished half a minute ago', (j) => record(j, { state: 'done', output: { result: 'All links work.' }, createdAt: iso(T0 - 300e3), updatedAt: iso(T0 - 30e3),
      firstTerminalAt: iso(T0 - 30e3), lastTerminalAt: iso(T0 - 30e3) })],
    ['a plain one, which launched nothing', null],
  ];
  const old = [];
  for (const [i, [what, write]] of kinds.entries()) {
    const sid = sidOf(i + 1), job = jobOf(i + 1);
    transcript(sid, write ? job : '');
    if (write) write(job);
    old.push({ what, job, ...opened(sid) });
  }
  await run(70000);
  for (const o of old) eq(o.sent, [], `opening an old conversation whose claude --bg session is ${o.what} tells it nothing`);
  const seen = old.find((o) => o.what.startsWith('finished days ago'));
  eq(!!seen && seen.n.rows().map((r) => r.value), ['1 · no cost yet'], 'the session found again is still counted in the Detached sessions row');
  for (const o of old) { o.close(); o.open(); }
  await run(70000);
  for (const o of old) eq(o.sent, [], `nor does opening it again: ${o.what}`);
  fs.rmSync(path.join(home, 'sessions'), { recursive: true, force: true });

  /* ── A session that ends while the conversation is open ── */
  {
    const sid = sidOf(20), job = jobOf(20);
    transcript(sid, job);
    record(job, { state: 'working', detail: 'Reading', createdAt: iso(clock - 60e3), updatedAt: iso(clock) });
    live(job);
    const a = opened(sid);
    /* Another window, its own follower and its own claims' folder view of the same machine. */
    const b = opened(sid, { dir: told });
    await run(1000);
    record(job, { state: 'done', output: { result: 'All 40 links work.' }, createdAt: iso(clock - 120e3), updatedAt: iso(clock), firstTerminalAt: iso(clock), lastTerminalAt: iso(clock) });
    await run(70000);
    const news = [...a.sent, ...b.sent].filter((t) => t.includes(`(${job}) finished`));
    eq(news.length, 1, 'a session seen running while the conversation is open that then ends is told once, though two windows saw it end');
    eq(news[0] && news[0].startsWith(`${N.NOTICE_HEAD} News of a \`claude --bg\` session this conversation started.`), true, 'in a notice of the engine\'s own');
    eq(fs.readdirSync(path.join(told, N.TOLD_DIR)).filter((n) => n.includes(job)).length, 1, 'its claim is a file in the folder the windows share');
    a.close(); a.open();
    await run(70000);
    eq([...a.sent, ...b.sent].filter((t) => t.includes(`(${job})`)).length, 1, 'and it is not told again when the tab takes the conversation up again');
    const later = opened(sid);
    await run(70000);
    eq(later.sent, [], 'nor by a follower that starts afresh, as after a reload');
    fs.rmSync(path.join(home, 'sessions'), { recursive: true, force: true });
  }

  /* ── A session launched while the conversation is open that has failed by its first event ── */
  {
    const sid = sidOf(30), job = jobOf(30);
    transcript(sid, '');
    const a = opened(sid);
    await run(1000);
    a.c.emit({ type: 'background', kind: 'session', id: job, title: 'quick', status: 'done', outcome: 'failed', result: 'No docs folder.', endedAt: clock, at: clock });
    await run(70000);
    eq(a.sent.map((t) => t.includes(`(${job}) failed`)), [true], 'a session launched while the conversation is open that has failed by its first event is told');
  }

  /* ── A session that ends while no tab has the conversation ── */
  {
    const sid = sidOf(40), job = jobOf(40);
    transcript(sid, job);
    record(job, { state: 'working', detail: 'Reading', createdAt: iso(clock - 60e3), updatedAt: iso(clock) });
    live(job);
    const a = opened(sid);
    await run(6000);
    a.close();
    record(job, { state: 'done', output: { result: 'Done.' }, createdAt: iso(clock - 120e3), updatedAt: iso(clock), firstTerminalAt: iso(clock), lastTerminalAt: iso(clock) });
    await run(20000);
    a.open();
    await run(70000);
    eq(a.sent, [], 'a session that ended while no tab had the conversation is not told when one takes it up again');
    fs.rmSync(path.join(home, 'sessions'), { recursive: true, force: true });
  }

  /* ── The record's times ── */
  {
    const dir = tmp('old-bg-times');
    fs.mkdirSync(path.join(dir, 'jobs', 'c2e00050'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'jobs', 'c2e00050', 'state.json'), JSON.stringify({ state: 'done', createdAt: T0 - 60e3, lastTerminalAt: T0 - 30e3 }));
    const ev = B.createJobs({ dir, now: () => T0 + 1000 }).add('c2e00050');
    eq([ev.endedAt, ev.startedAt], [T0 - 30e3, T0 - 60e3], 'a record\'s times given in milliseconds are read as such');
  }
};
