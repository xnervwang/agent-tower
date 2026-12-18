// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the row of a Claude Code call says for the tools the Claude Code panel's new look names in words of its own, and
 * how an MCP call's result in JSON is listed, for the chat page (media/chat.js ownRow, fill):
 *
 *   rowOf(item, opts) for a ScheduleWakeup, CronCreate, CronDelete, CronList, TaskStop or TodoWrite call: { name,
 *                     summary, end, fields, opens, listsResult }, null for any other. `name` is the panel's name of the
 *                     tool ("Schedule wakeup", "Schedule", "Stop task", "Update todos"); `summary` the words after it, a
 *                     wake-up's reason, a job's prompt, or the task a TaskStop stopped and, in quotes, the words of the
 *                     call that started it (`opts.taskTitle(id)`, '' where the page has none);
 *                     `end` the words at the row's right once the call is done: when a wake-up comes ("10m · until
 *                     09:13"), when a job runs (the schedule the program wrote for it), how many todos are done ("1 of
 *                     2 done"); `fields` the input's fields its box lists, as JSON of an object, without the one the
 *                     summary shows and those `end` says, '' for none, undefined for a row that lists no fields; and
 *                     `opens` whether the row shows its box from the start: a wake-up whose time the result does not
 *                     give, a job and a stopped task, show their fields and the result, as the panel shows them under
 *                     the row; `listsResult` that a result in JSON is listed field by field (jsonFields), as a
 *                     TaskStop's is.
 *   jsonFields(text)  the result of an MCP call as an object to list field by field, as the panel lists a result that is
 *                     JSON: JSON of the object (that of the one object of a list of one), or '' for a result that is not
 *                     such JSON as the program writes it, with no field, or past RESULT_MAX characters.
 *
 * The functions read the item alone, so the tests can require this file; the page loads it as window.ClaudeCallSays
 * before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCallSays = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The panel's names of the tools, and the field whose words follow the name when it has one of its own. */
  const NAMES = Object.freeze({
    ScheduleWakeup: ['Schedule wakeup'],
    CronCreate: ['Schedule'],
    CronDelete: ['Cancel schedule', 'id'],
    CronList: ['List schedules'],
    TaskStop: ['Stop task', 'task_id'],
    KillShell: ['Stop task', 'shell_id'],
    KillBash: ['Stop task', 'shell_id'],
  });
  /* The tools that stop a background task. */
  const STOPS = new Set(['TaskStop', 'KillShell', 'KillBash']);
  /* The fields the panel looks in, in order, for the words after a tool's name: the first that is one line of up to
     SUMMARY_MAX characters. */
  const SUMMARY_KEYS = Object.freeze(['subject', 'summary', 'reason', 'description', 'name', 'operation', 'action', 'prompt', 'message']);
  const SUMMARY_MAX = 80;
  /* A job's fields the words at the row's right say. */
  const JOB_FIELDS = Object.freeze(['cron', 'recurring', 'durable']);
  /* The longest wake-up the panel counts, and the longest result line it reads a wake-up's time from. */
  const WAKE_MAX_S = 3600;
  const LINE_MAX = 700;
  const WOKE = /^Next wakeup scheduled for (\d\d:\d\d):\d\d \(in (\d{1,6})s\)/;
  const STOPPED = /^Loop stopped (?!.* NOT stopped)/s;
  /* What CronCreate says it scheduled: a recurring job's schedule in words, or a one-shot task's next run. */
  const SCHEDULED = /^Scheduled (recurring job|one-shot task) (\w{1,40}) \((.{1,80})\)\.(?: Next run: (.{1,40}?)\.)? (Session-only \(not written to disk, dies when Claude exits\)|Persisted to \.claude\/scheduled_tasks\.json)\. (?:Auto-expires after \d{1,4} days\. Use CronDelete to cancel sooner|It will fire once then auto-delete)\.$/;
  /* The longest MCP result listed field by field. */
  const RESULT_MAX = 200000;

  const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function inputOf(item) {
    if (plain(item && item.input)) return item.input;
    try { const v = JSON.parse(String((item && item.input) || '')); return plain(v) ? v : null; } catch (_) { return null; }
  }
  const oneLine = (v) => typeof v === 'string' && v.trim() !== '' && !v.includes('\n') && v.trim().length <= SUMMARY_MAX;
  /* The field whose words follow the tool's name, or '' for none. */
  function summaryKey(name, input) {
    const own = NAMES[name] && NAMES[name][1];
    return [...(own ? [own] : []), ...SUMMARY_KEYS].find((k) => oneLine(input[k])) || '';
  }
  /* The input's fields but `skip`, as JSON of an object, or '' for none left. */
  function fieldsBut(input, skip) {
    const left = Object.entries(input).filter(([k]) => !skip.includes(k));
    return left.length ? JSON.stringify(Object.fromEntries(left)) : '';
  }
  const minutes = (s) => `${Math.max(1, Math.round(Math.min(s, WAKE_MAX_S) / 60))}m`;

  /* When the wake-up a ScheduleWakeup set comes, as the panel reads the result's one line: "10m · until 09:13", "Loop
     stopped", or '' when the result does not say. */
  function wakeWords(result) {
    const r = String(result || '');
    if (!r || r.length > LINE_MAX || r.includes('\n')) return '';
    const m = WOKE.exec(r);
    if (m) return `${minutes(Number(m[2]))} · until ${m[1]}`;
    return STOPPED.test(r) ? 'Loop stopped' : '';
  }
  /* When a CronCreate's job runs, as the program says it scheduled it: a recurring job's schedule, a one-shot task's
     next run; '' when the result does not say. */
  function jobWords(result) {
    const m = SCHEDULED.exec(String(result || '').trim());
    if (!m) return '';
    return m[1] === 'recurring job' ? m[3] : m[4] || '';
  }

  function rowOf(item, opts = {}) {
    const it = item && typeof item === 'object' ? item : null;
    if (!it || it.kind !== 'tool') return null;
    const name = String(it.name || '');
    const done = it.state === 'done';
    if (name === 'TodoWrite') {
      const list = Array.isArray(it.todos) ? it.todos : [];
      const n = list.filter((t) => t && t.status === 'completed').length;
      const end = !done ? '' : n > 0 ? `${n} of ${list.length} done` : list.length ? '' : 'Empty list';
      return { name: 'Update todos', summary: '', end, fields: undefined, opens: false, listsResult: false };
    }
    if (!NAMES[name]) return null;
    const input = inputOf(it) || {};
    /* A wake-up is named by its reason alone, which its fields then leave out. */
    if (name === 'ScheduleWakeup') {
      const reason = typeof input.reason === 'string' ? input.reason : null;
      const end = done ? wakeWords(it.result) : '';
      return { name: NAMES[name][0], summary: reason ? reason.replace(/\s+/g, ' ').trim() : '', end, fields: fieldsBut(input, reason !== null ? ['reason'] : []), opens: !end, listsResult: false };
    }
    const key = summaryKey(name, input);
    const summary = key ? input[key].trim() : '';
    if (name === 'CronCreate') {
      const end = done ? jobWords(it.result) : '';
      return { name: NAMES[name][0], summary, end, fields: fieldsBut(input, end ? [key, ...JOB_FIELDS] : [key]), opens: true, listsResult: false };
    }
    if (STOPS.has(name)) {
      const own = NAMES[name][1];
      const id = typeof input[own] === 'string' ? input[own].trim() : '';
      const words = id && typeof opts.taskTitle === 'function' ? String(opts.taskTitle(id) || '').trim() : '';
      return { name: NAMES[name][0], summary: words ? `${id} \u201c${words}\u201d` : id || summary, end: '', fields: fieldsBut(input, id ? [own] : [key]), opens: true, listsResult: true };
    }
    return { name: NAMES[name][0], summary, end: '', fields: fieldsBut(input, [key]), opens: false, listsResult: false };
  }

  /* JSON as the program writes it, which reads back the same: no spaces but in its strings. */
  const tight = (text) => text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, '$1');
  function jsonFields(text) {
    const t = typeof text === 'string' ? text : '';
    if (!/^\s{0,80}[{[]/.test(t) || t.length > RESULT_MAX) return '';
    let v;
    try { v = JSON.parse(t); } catch (_) { return ''; }
    if (JSON.stringify(v) !== tight(t)) return '';
    const one = Array.isArray(v) && v.length === 1 ? v[0] : v;
    return plain(one) && Object.keys(one).length ? JSON.stringify(one) : '';
  }

  return { rowOf, jsonFields, wakeWords, jobWords, NAMES, SUMMARY_KEYS };
}));
