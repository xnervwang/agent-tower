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
 *                     TaskStop's is; `code`, the words the summary starts with that are in the code font (a stopped
 *                     task's id); `delay`, for a wake-up while it runs, how long it waits ("10m"), which follows its
 *                     name.
 *   jsonFields(text)  the result of an MCP call as an object to list field by field, as the panel lists a result that is
 *                     JSON: JSON of the object (that of the one object of a list of one), or '' for a result that is not
 *                     such JSON as the program writes it, with no field, or past RESULT_MAX characters.
 *   records(text)     the result of an MCP call as a table of records, as the panel draws a list of objects (the whole
 *                     result, or the one field of an object that holds most of it): { name, columns, rows, count, first,
 *                     restKeys, others }, `columns` the keys the table shows (all of them while they are few and narrow,
 *                     else the few that tell the records apart), `rows` each drawn record's cells and the fields the
 *                     columns leave out (`rest`), `first` how many rows show before the rest are folded, `restKeys` how
 *                     many keys no column shows, `others` the object's other fields, listed under the table; null for a
 *                     result that is no such list.
 *   paintRecords(pre, model, d)
 *                     draws records() in `pre` (an MCP call's OUT box): a caption with the list's field name, a head row
 *                     of the columns, a row per record and, while rows or fields are folded, a button that says how many
 *                     ("2 more rows, 1 more field") and shows them, each record's other fields under its row, and then
 *                     reads Show less; the object's other fields under the table (`d.fields(pre, json)`). Marks `pre`
 *                     data-records; draws nothing again for the same model.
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
      /* While it runs its name says how long it waits, as the panel's does: " · 10m". */
      const wait = Number(input.delaySeconds);
      const delay = it.state === 'running' && wait > 0 && input.stop !== true ? minutes(wait) : '';
      return { name: NAMES[name][0], summary: reason ? reason.replace(/\s+/g, ' ').trim() : '', end, fields: fieldsBut(input, reason !== null ? ['reason'] : []), opens: !end, listsResult: false, delay };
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
      /* The task's id is in the code font, as the panel writes it (`code`, the start of the summary). */
      return { name: NAMES[name][0], summary: words ? `${id} \u201c${words}\u201d` : id || summary, end: '', fields: fieldsBut(input, id ? [own] : [key]), opens: true, listsResult: true, code: id };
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

  /* The panel's limits for a table of records: the object holding the list has at most TOP_FIELDS fields besides it;
     a record has at most KEYS_MAX keys; a short result (up to SHORT_JSON characters of JSON) is a table only with up to
     SHORT_ROWS records; rows are drawn up to ROWS_DRAWN and then while the keys and the JSON drawn stay under KEYS_DRAWN
     and JSON_DRAWN; all of them show while there are up to ROWS_WHOLE with no field left out, else ROWS_SHOWN, or all
     of up to ROWS_SHOWN + 1. The columns are all the keys while there are up to COLUMNS_ALL, or while three times their
     number and the room they take stay within COLUMN_ROOM characters; else up to COLUMNS_ALL, chosen as the panel
     chooses them. */
  const TOP_FIELDS = 5;
  const KEYS_MAX = 60;
  const SHORT_JSON = 300;
  const SHORT_ROWS = 9;
  const ROWS_DRAWN = 5;
  const KEYS_DRAWN = 300;
  const JSON_DRAWN = 60000;
  const ROWS_WHOLE = 5;
  const ROWS_SHOWN = 3;
  const COLUMNS_ALL = 3;
  const COLUMN_ROOM = 34;
  const ID_KEYS = ['number', 'key', 'identifier', 'id'];
  const TITLE_KEYS = ['title', 'name', 'subject', 'summary', 'label'];
  const STATE_KEYS = ['status', 'state', 'conclusion'];
  const SECRET = /passw|pwd|token|secret|key$/i;
  const EMPTY = ['', 'null', '""', '[]', '{}'];

  /* A value as a cell shows it: text that is not blank as it is, anything else as its JSON. */
  const cellOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v : String(JSON.stringify(v)));
  const cell = (rec, k) => (Object.prototype.hasOwnProperty.call(rec, k) ? cellOf(rec[k]) : '');
  const keyed = (list, k) => list.every((r) => Object.prototype.hasOwnProperty.call(r, k) && Object(r[k]) !== r[k]);
  const norm = (k) => k.toLowerCase().replace('_', '');
  const ranked = (keys, order) => order.flatMap((o) => keys.filter((k) => norm(k) === o));

  /* The columns of `list`, the records drawn. */
  function columnsOf(list) {
    const keys = [...new Set(list.flatMap((r) => Object.keys(r)))];
    const width = (k) => Math.max(k.length, ...list.map((r) => cell(r, k).length));
    if (keys.length <= COLUMNS_ALL || (keys.length * 3 <= COLUMN_ROOM && keys.reduce((n, k) => n + width(k) + 2, 0) <= COLUMN_ROOM)) return keys;
    const every = keys.filter((k) => keyed(list, k));
    const id = ranked(every, ID_KEYS).find((k) => width(k) <= 12);
    const title = ranked(every, TITLE_KEYS)[0];
    const state = ranked(keys, STATE_KEYS).find((k) => list.some((r) => !EMPTY.includes(cell(r, k))));
    const varying = every.filter((k) => !SECRET.test(k) && new Set(list.map((r) => cell(r, k))).size > 1);
    const out = [...new Set([id, title, ...varying, ...every.filter((k) => !SECRET.test(k)), ...keys].filter((k) => k && k !== state))]
      .slice(0, Math.max(1, COLUMNS_ALL - (state ? 1 : 0)));
    return state ? [...out, state] : out;
  }

  function records(text) {
    const t = typeof text === 'string' ? text : '';
    if (!/^\s{0,80}[{[]/.test(t) || t.length > RESULT_MAX) return null;
    let v;
    try { v = JSON.parse(t); } catch (_) { return null; }
    const whole = tight(t);
    if (JSON.stringify(v) !== whole) return null;
    const top = plain(v) ? Object.entries(v) : Array.isArray(v) && v.length === 1 && plain(v[0]) ? Object.entries(v[0]) : [];
    if (top.length > TOP_FIELDS + 1) return null;
    const [name, list] = !top.length ? [undefined, v] : top.find(([, x]) => JSON.stringify(x).length * 2 > whole.length) || [];
    if (!Array.isArray(list) || list.length < 2 || !list.every((r) => plain(r) && Object.keys(r).length <= KEYS_MAX)) return null;
    const keys0 = Object.keys(list[0] || {});
    if (!keys0.some((k) => keyed(list, k)) || list.some((r) => Object.values(r).some((x) => Array.isArray(x) && Array.isArray(x[0])))) return null;
    const short = whole.length <= SHORT_JSON;
    if (short && list.length > SHORT_ROWS) return null;
    const drawn = [];
    let keysIn = 0, jsonIn = 0;
    for (const r of list) {
      keysIn += Object.keys(r).length;
      jsonIn += JSON.stringify(r).length;
      if (drawn.length >= ROWS_DRAWN && (keysIn > KEYS_DRAWN || jsonIn > JSON_DRAWN)) break;
      drawn.push(r);
    }
    const columns = columnsOf(drawn);
    const rows = drawn.map((r) => ({ cells: columns.map((k) => cell(r, k)), rest: Object.keys(r).filter((k) => !columns.includes(k)).map((k) => [k, cellOf(r[k])]) }));
    const left = rows.flatMap((r) => r.rest);
    const isWhole = short ? list.length + left.length <= SHORT_ROWS : !left.length && list.length <= ROWS_WHOLE;
    const first = short || isWhole || list.length <= ROWS_SHOWN + 1 ? list.length : ROWS_SHOWN;
    const restKeys = new Set(left.map(([k]) => k)).size;
    return { name: name === undefined ? '' : String(name), columns, rows, count: list.length, first: Math.min(first, rows.length), restKeys,
      others: top.filter(([k]) => k !== name).map(([k, x]) => [k, x]) };
  }

  const counted = (n, one) => `${n.toLocaleString('en-US')} more ${one}${n === 1 ? '' : 's'}`;
  function paintRecords(pre, model, d) {
    const key = JSON.stringify(model);
    if (pre.dataset.records === key && pre.firstChild && pre.firstChild === pre.recordsFirst) return;
    const doc = d.doc;
    const make = (tag, cls, words) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; };
    const table = make('table', 'rec-table');
    if (model.name) table.append(make('caption', 'rec-name', model.name));
    const head = make('tr', 'rec-row rec-head');
    for (const c of model.columns) head.append(make('th', '', c));
    const thead = make('thead');
    thead.append(head);
    const body = make('tbody');
    const folds = [];
    model.rows.forEach((r, i) => {
      const tr = make('tr', 'rec-row');
      for (const c of r.cells) { const td = make('td'); td.append(make('span', 'rec-cell', c)); tr.append(td); }
      if (i >= model.first) { tr.hidden = true; folds.push(tr); }
      body.append(tr);
      if (r.rest.length) {
        const more = make('tr', 'rec-rest');
        const td = make('td');
        td.colSpan = model.columns.length;
        td.append(...r.rest.map(([k, x]) => { const f = make('span', 'rec-field'); f.append(make('span', 'rec-field-name', k), ` ${x}`); return f; }));
        more.append(td);
        more.hidden = true;
        folds.push(more);
        body.append(more);
      }
    });
    if (model.rows.length < model.count) {
      const cut = make('tr', 'rec-row rec-cut');
      const td = make('td', '', `\u2026 ${counted(model.count - model.rows.length, 'row')}`);
      td.colSpan = model.columns.length;
      cut.append(td);
      cut.hidden = true;
      folds.push(cut);
      body.append(cut);
    }
    table.append(thead, body);
    const parts = [table];
    const hidden = model.count - model.first;
    const words = [hidden > 0 && counted(hidden, 'row'), model.restKeys > 0 && counted(model.restKeys, 'field')].filter(Boolean).join(', ');
    if (words) {
      const btn = make('button', 'rec-more', words);
      btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = !pre.hasAttribute('data-unfolded');
        pre.toggleAttribute('data-unfolded', open);
        for (const n of folds) n.hidden = !open;
        btn.textContent = open ? 'Show less' : words;
      });
      parts.push(btn);
    }
    if (model.others.length && typeof d.fields === 'function') {
      const rest = make('pre', 'rec-others');
      parts.push(rest);
      pre.replaceChildren(...parts);
      d.fields(rest, JSON.stringify(Object.fromEntries(model.others)));
    } else pre.replaceChildren(...parts);
    pre.removeAttribute('data-unfolded');
    pre.dataset.records = key;
    pre.recordsFirst = pre.firstChild;
  }

  /* Marks the row's name and summary for `says` (rowOf): the wait after a wake-up's name in data-delay while it runs,
     and the summary's first words that are code (`code`) in a span.says-code, once its words are written. */
  function paintHead(name, summary, says, doc) {
    const delay = says && says.delay ? says.delay : '';
    if (name) { if (delay) name.dataset.delay = delay; else if ('delay' in name.dataset) delete name.dataset.delay; }
    const code = says && says.code ? says.code : '';
    const first = summary && summary.firstChild;
    if (!code || !first || first.nodeType !== 3 || !first.nodeValue.startsWith(code)) return;
    first.nodeValue = first.nodeValue.slice(code.length);
    const span = doc.createElement('span');
    span.className = 'says-code';
    span.textContent = code;
    summary.insertBefore(span, first);
  }

  return { rowOf, jsonFields, records, paintRecords, paintHead, wakeWords, jobWords, NAMES, SUMMARY_KEYS };
}));
