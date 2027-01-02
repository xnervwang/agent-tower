// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the agent map (chat.js) that a Claude Code or OpenCode conversation draws as the Claude Code panel draws
 * its own:
 *
 *   pillWords()    the background pill's words of a Claude Code conversation, Claude Code's own count first and the
 *                  agent map's own kinds after it
 *   subNumbers()   what the right side of a subagent's card and a background task's card says: how long it has run,
 *   taskNumbers()  and a subagent's tokens
 *   commandOf()    the command line a background task's details show after "$ "
 *   outputPart()   the Output part of a background task's details, from the extension's last answer to 'taskOutput'
 *   outputs()      what asks the extension for that output while the details show
 *
 * The logic is exported for the tests; the page loads the file as window.ChatMapDetail before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapDetail = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  /* An entry of the map that still runs: an ended subagent or claude --bg session does not (composer.js runsNow). */
  const runsNow = (e) => !!e && e.ended !== true && e.dot !== 'stopped';
  const part = (n, one, many) => (n > 0 ? `${n} ${n === 1 ? one : many}` : '');

  /* The second line of the card of a subagent that handed back its report while a command of its own still runs (the
     map's `parked`), in the Claude Code panel's words. */
  const PARKED = 'Waiting on background work';
  /* What a background task's details say when its Stop failed, in the Claude Code panel's words. */
  const STOP_FAILED = 'The task could not be stopped. It may have finished already.';
  const OUTPUT_WORDS = Object.freeze({ label: 'Output', yet: 'No output yet', none: 'No output', gone: 'Output is not available.',
    aria: 'Command output' });
  /* How often the output of a running background task is asked for while its details show, as the Claude Code panel asks. */
  const OUTPUT_MS = 1000;

  /* A span of time as the Claude Code panel writes how long work has run: 42s, 1m 34s, 2h 5m 0s, 1d 3h 0m; '' under a
     second. */
  function clock(ms) {
    if (!(typeof ms === 'number' && Number.isFinite(ms) && ms >= 1000)) return '';
    if (ms < 60000) return `${Math.floor(ms / 1000)}s`;
    let d = Math.floor(ms / 86400000);
    let h = Math.floor((ms % 86400000) / 3600000);
    let m = Math.floor((ms % 3600000) / 60000);
    let s = Math.round((ms % 60000) / 1000);
    if (s === 60) { s = 0; m += 1; }
    if (m === 60) { m = 0; h += 1; }
    if (h === 24) { h = 0; d += 1; }
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
  }

  /* A size as the Claude Code panel writes how much output a command has: 512 bytes, 1.5KB, 2MB. */
  function bytes(n) {
    const v = Math.max(0, Math.floor(Number(n) || 0));
    const one = (x) => x.toFixed(1).replace(/\.0$/, '');
    const kb = v / 1024;
    if (kb < 1) return `${v} bytes`;
    if (Number(kb.toFixed(1)) < 1024) return `${one(kb)}KB`;
    const mb = kb / 1024;
    if (Number(mb.toFixed(1)) < 1024) return `${one(mb)}MB`;
    return `${one(mb / 1024)}GB`;
  }

  /*
   * The words on the background pill of a Claude Code conversation, from its agent map `map`, written over Claude
   * Code's own label. Claude Code's label comes first: the subagents that work ("2 agents"); while none works, the
   * background tasks that run ("1 task"); while neither, every subagent the map holds, finished ones too. The map's own
   * kinds follow in this order, "1 detached · 1 scheduled · 2 tasks · 1 claude -p · 1 claude --bg (1 waiting)", the
   * tasks only when the label did not count them, and the ended claude --bg sessions ("1 claude --bg done") only when
   * no subagent works and nothing else but subagents is named. A subagent that handed back its report while a command of its own still runs
   * (`parked`) does not work, as Claude Code counts it. Subagents that failed since the user's last message
   * (`failures`) are all the pill says, as Claude Code's says them. With only subagents that ended, it says "Agents",
   * as Claude Code's own pill does. `inTurn`, the commands the running turn runs now, count with the tasks.
   */
  function pillWords(map, inTurn = 0, failures = 0) {
    if (!map || map.shown !== true) return '';
    if (failures > 0) return `${failures} ${failures === 1 ? 'agent' : 'agents'} failed`;
    const n = (k) => listOf(map[k]).length;
    const subs = listOf(map.subagents);
    const working = subs.filter((x) => runsNow(x) && x.parked !== true).length;
    const tasks = n('background') + (inTurn > 0 ? Math.floor(inTurn) : 0);
    const sessions = listOf(map.sessions);
    const live = sessions.filter(runsNow);
    const waiting = live.filter((x) => x.state === 'blocked' || x.needs).length;
    /* What is scheduled: the conversation's scheduled prompts and Agent Tower's scheduled tasks that send to it; the
       claude -p workers and claude --bg sessions are named by their commands, as the map's sections name them. */
    const parts = [part(n('detached'), 'detached', 'detached'), part(n('scheduled') + n('schedules'), 'scheduled', 'scheduled'), working ? part(tasks, 'task', 'tasks') : '',
      part(n('workers'), 'claude -p', 'claude -p'), live.length ? `${live.length} claude --bg${waiting ? ` (${waiting} waiting)` : ''}` : ''].filter(Boolean);
    if (!live.length && sessions.length && !working && !tasks && !parts.length) parts.push(part(sessions.length, 'claude --bg done', 'claude --bg done'));
    const lead = working ? part(working, 'agent', 'agents') : tasks ? part(tasks, 'task', 'tasks')
      : subs.length ? (parts.length ? part(subs.length, 'agent', 'agents') : 'Agents') : '';
    return [lead, ...parts].filter(Boolean).join(' · ');
  }

  /* The right side of subagent `e`'s card at `now`: how long it has run, or ran until its end, and its tokens, which
     `tokenText(e)` writes (composer.js). */
  function subNumbers(e, now, tokenText) {
    const t = e && typeof e === 'object' ? e : {};
    const end = t.ended === true && t.endMs > t.startMs ? t.endMs : now;
    /* A subagent's row counts from 0s, as the panel's does; a background task's shows no time under a second. */
    const ran = end - t.startMs;
    return [t.startMs > 0 ? (ran >= 1000 ? clock(ran) : '0s') : '', typeof tokenText === 'function' ? tokenText(t) : ''];
  }
  /* The right side of background task `e`'s card at `now`: how long it has run. */
  const taskNumbers = (e, now) => [e && e.startMs > 0 ? clock(now - e.startMs) : ''];

  /* The command line the details of background task `e` show after "$ ", or '' for none. A shell command shows its line
     where it is known. On a Claude Code page a Monitor that runs a script (taskKind 'monitor') shows its line too, as
     the Claude Code panel counts it as a shell task. A Claude Code task (`agent`) names its card by its description and
     keeps its command line in `commandLine`; another agent's `command` is the line. */
  function commandOf(e, agent) {
    const t = e && typeof e === 'object' ? e : {};
    if (t.kind !== 'command' || (t.taskKind && t.taskKind !== 'shell' && !(agent === 'Claude Code' && t.taskKind === 'monitor'))) return '';
    return String((agent === 'Claude Code' ? t.commandLine : t.commandLine || t.command) || '');
  }

  /* A terminal's codes for colour and the cursor, which the output shows without. */
  const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
  /* A command's output as its details show it: without a terminal's codes, each line as a terminal leaves it after its
     carriage returns, and, when it is the end of a longer output (`truncated`), from its first whole line. */
  function outputText(raw, truncated = false) {
    let s = String(raw || '');
    if (truncated) {
      const nl = s.indexOf('\n');
      s = nl !== -1 && nl < s.length - 1 ? s.slice(nl + 1) : s.replace(/^\uFFFD+/, '');
    }
    return s.replace(ANSI, '').split('\n').map((line) => {
      const l = line.endsWith('\r') ? line.slice(0, -1) : line;
      return l.slice(l.lastIndexOf('\r') + 1);
    }).join('\n').replace(/\s+$/, '');
  }

  /*
   * The Output part of the details of background task `key`, from the extension's last answer `got` ({ output,
   * totalBytes, truncated }, or { error: true }), as the Claude Code panel draws it: a button that opens and shuts it,
   * then the output in a code font, or what to say when there is none, and how much there is when only its end is
   * shown. null before any answer, so that an extension that does not answer shows no part. `running` is whether the
   * task still runs, `open` whether the part is open; `el(tag, cls, text)` and `icon(name)` make the elements.
   */
  function outputPart(got, { el, icon, key = '', running = true, open = true } = {}) {
    if (!got || typeof got !== 'object' || typeof el !== 'function') return null;
    const box = el('div', 'map-out');
    box.dataset.key = key;
    const head = el('button', 'map-out-head');
    head.type = 'button';
    head.dataset.key = key;
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.append(el('span', 'map-out-label', OUTPUT_WORDS.label));
    if (typeof icon === 'function') head.append(icon(open ? 'chevron-down' : 'chevron-right'));
    box.append(head);
    if (!open) return box;
    const text = got.error === true ? '' : outputText(got.output, got.truncated === true);
    if (!text) {
      box.append(el('div', 'map-out-text map-out-empty', got.error === true ? OUTPUT_WORDS.gone : running ? OUTPUT_WORDS.yet : OUTPUT_WORDS.none));
      return box;
    }
    const pre = el('pre', 'map-out-text', text);
    pre.tabIndex = 0;
    pre.setAttribute('role', 'group');
    pre.setAttribute('aria-label', OUTPUT_WORDS.aria);
    box.append(pre);
    if (got.truncated === true) box.append(el('div', 'map-out-meta', `Showing the end of ${bytes(got.totalBytes)} of output.`));
    return box;
  }

  /*
   * Asks the extension for the output of the background task whose details show, as the Claude Code panel asks for it:
   * once they show, and then OUTPUT_MS after each answer while the task runs, when the page can be seen (`seen()`).
   * `post(message)` sends { type: 'taskOutput', key }; `draw(key)` is called once an answer for `key` has come. Nothing
   * more is asked until an answer comes, so an extension that does not answer is asked once.
   */
  function outputs({ post, draw, every = OUTPUT_MS, later = setTimeout, cancel = clearTimeout, seen = () => true } = {}) {
    const got = new Map();
    let key = '';
    let running = false;
    let asking = false;
    let timer = null;
    const ask = () => {
      timer = null;
      if (!key) return;
      if (!seen()) { timer = later(ask, every); return; }
      asking = true;
      post({ type: 'taskOutput', key });
    };
    const halt = () => { if (timer) cancel(timer); timer = null; asking = false; };
    return {
      /* The details of task `k` show while it runs (`live`) or not; '' when no task's details show. */
      follow(k, live) {
        const next = String(k || '');
        if (next !== key) { halt(); key = next; running = !!live; if (key) ask(); return; }
        const was = running;
        running = !!live;
        if (key && running && !was && !asking && !timer) ask();
      },
      /* The extension's answer: { type: 'taskOutput', key, output, totalBytes, truncated } or { key, error: true }. */
      answer(m) {
        if (!m || typeof m !== 'object' || !key || m.key !== key) return;
        got.set(key, m.error === true ? { error: true } : { output: String(m.output || ''), totalBytes: Math.max(0, Number(m.totalBytes) || 0), truncated: m.truncated === true });
        asking = false;
        if (running && !timer) timer = later(ask, every);
        if (typeof draw === 'function') draw(key);
      },
      of: (k) => got.get(String(k || '')) || null,
      following: () => key,
      stop() { halt(); key = ''; },
    };
  }

  return { PARKED, STOP_FAILED, OUTPUT_WORDS, OUTPUT_MS, clock, bytes, pillWords, subNumbers, taskNumbers, commandOf, outputText, outputPart, outputs };
}));
