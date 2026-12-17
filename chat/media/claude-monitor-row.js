// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Monitor's row on a Claude Code page, as the Claude Code panel's new look draws it:
 *
 *   the row      "Monitor" and the words that say what it watches (said()): the first of SAID_KEYS in its input that is
 *                one line of SAID_MOST characters at most, its description as a rule
 *   its box      open from the start, also while its request waits: its command after "$ ", as a Bash row's (command()),
 *                and under it the input's other fields (fields()), its timeout_ms as "timeout" and a duration ("5m")
 *   once started what it printed is the one line the panel writes for a watch that runs on in the background
 *                (started()): "Started in the background", how long it watches ("5m timeout") and its task's id; the
 *                fields then leave out the timeout that line gives
 *
 * A command with a character that draws nothing or is not text keeps the input's fields alone, as the panel keeps it.
 * It has no DOM, so the tests can require it; the page loads it as window.ClaudeMonitorRow before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeMonitorRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SAID_KEYS = Object.freeze(['subject', 'summary', 'reason', 'description', 'name', 'operation', 'action', 'prompt', 'message']);
  const SAID_MOST = 80;
  /* A character that is a control (a tab and a line end aside), a format character or one that draws nothing. */
  const HIDDEN = /(?![\t\n])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
  const SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`);
  /* The fields a started watch's line says, which its box then leaves out. */
  const SAID_ON_START = Object.freeze(['timeout_ms', 'persistent']);
  const STARTED = /^Monitor started \(.{1,300}\)\. You will be notified .{1,300} reply\.$/s;
  const TASK = /^Monitor started \(task ([\w-]{1,40})[,\n]/;
  const HOW_LONG = /^Monitor started \(task \S+, (expires in [\dhms ]+?(?= unless)|persistent|timeout \d+ms)/;

  /* The call's input, an object, from the JSON its row keeps; null for any other. */
  function inputOf(raw) {
    let v = raw;
    if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch (_) { return null; } }
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  }

  /* { key, text }: the field whose words the row shows after "Monitor", or null for none. */
  function said(raw) {
    const input = inputOf(raw);
    if (!input) return null;
    for (const key of SAID_KEYS) {
      const v = input[key];
      if (typeof v === 'string' && v.trim() && !v.includes('\n') && v.length <= SAID_MOST) return { key, text: v };
    }
    return null;
  }

  /* The command the box shows after "$ ", or '' for one it does not: none, blank, or with a hidden character. */
  function command(raw) {
    const input = inputOf(raw);
    const c = input && input.command;
    return typeof c === 'string' && c.trim() && !HIDDEN.test(c) && !SEPARATORS.test(c) ? c : '';
  }

  /* A number of milliseconds as the panel writes a duration with no zero parts at its end: "45s", "5m", "1h 30m". */
  function duration(ms) {
    if (ms < 60000) return ms <= 0 ? '0s' : `${Math.floor(ms / 1000)}s`;
    let d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.round((ms % 60000) / 1000);
    if (s === 60) { s = 0; m++; }
    if (m === 60) { m = 0; h++; }
    if (h === 24) { h = 0; d++; }
    if (d > 0) return !h && !m ? `${d}d` : !m ? `${d}d ${h}h` : `${d}d ${h}h ${m}m`;
    if (h > 0) return !m && !s ? `${h}h` : !s ? `${h}h ${m}m` : `${h}h ${m}m ${s}s`;
    if (m > 0) return !s ? `${m}m` : `${m}m ${s}s`;
    return `${s}s`;
  }

  /* What a watch's result says of it once it started, { taskId, note }, `note` how long it watches; null for any
     other result. */
  function started(result, state) {
    const text = typeof result === 'string' ? result : '';
    if (state === 'error' || !STARTED.test(text) || text.includes(' after your reply).')) return null;
    const task = TASK.exec(text);
    if (!task) return null;
    const how = HOW_LONG.exec(text);
    const note = how ? how[1].replace(/^expires in (.+)/, '$1 timeout') : '';
    return { taskId: task[1], note };
  }

  /* The input's fields the box shows under the command, [[name, value]], each value as words: all but the command and
     the field the row shows (said()), and, once the watch started (`began`), what its line says. */
  function fields(raw, began) {
    const input = inputOf(raw);
    if (!input) return [];
    const head = said(input);
    const out = [];
    for (const [k, v] of Object.entries(input)) {
      if (k === 'command' || (head && k === head.key) || (began && SAID_ON_START.includes(k))) continue;
      if (k === 'timeout_ms' && !('timeout' in input) && typeof v === 'number' && v > 0 && Number.isSafeInteger(v / 1000)) out.push(['timeout', duration(v)]);
      else out.push([k, typeof v === 'string' ? v : JSON.stringify(v)]);
    }
    return out;
  }

  /* The line a started watch's box shows for what it printed. */
  function startedLine(s) {
    return ['Started in the background', s.note, s.taskId].filter(Boolean).join(' · ');
  }

  /* Whether the box's command takes one row of it, as a shell call's (claude-shell-box.js, looked up when asked: the
     page loads it after this file). */
  function oneRow(text) {
    const box = typeof module === 'object' && module.exports ? require('./claude-shell-box.js') : (typeof self !== 'undefined' ? self.ClaudeShellBox : null);
    return !!box && box.oneRow(text);
  }

  return { said, command, duration, started, fields, startedLine, oneRow, SAID_KEYS, SAID_MOST };
}));
