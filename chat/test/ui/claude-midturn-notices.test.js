// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A task's notice the program took up while a turn ran (a queued_command attachment of a <task-notification>), replayed
 * from a Claude Code transcript (src/engines/claude/history.js SPOKEN): the Claude Code panel draws each where the model
 * read it as a line of its own, a background command's end as `Command "…" Finished` and a monitor's event as its
 * summary, `Monitor event: "…"`, and its rail runs past that line when steps come before and after it. On the page
 * the line is a notice of the program's (view-model.js taskRows, `.notice.sys-line`), which markLines lets the line run
 * past (`through`). The transcript is shaped as Claude Code writes it; every word and id is made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const VM = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const { el } = require('./codex-fake-page');
const { logRows } = require('./log-rows');
const chatText = require('./page-text');

const PAGE = chatText.script();
const SID = 'c0c0c0c0-1111-4222-8333-555555555555';
const at = (s) => new Date(Date.UTC(2026, 11, 10, 9, 0, 0) + s * 1000).toISOString();
let n = 0;
const rec = (s, o) => ({ uuid: `0000000b-0000-4000-8000-${String(++n).padStart(12, '0')}`, timestamp: at(s), sessionId: SID, cwd: '/w', isSidechain: false, ...o });
const user = (s, content, o = {}) => rec(s, { type: 'user', message: { role: 'user', content }, ...o });
const said = (s, content, stop = 'tool_use') => rec(s, { type: 'assistant', message: { model: 'claude-x', id: `m-${n + 1}`, role: 'assistant', content, stop_reason: stop,
  usage: { input_tokens: 9, output_tokens: 3 } } });
const bash = (s, id, command, background) => said(s, [{ type: 'tool_use', id, name: 'Bash', input: { command, description: command, ...(background ? { run_in_background: true } : {}) } }]);
const result = (s, id, text, extra = {}) => user(s, [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }], { toolUseResult: { stdout: text, stderr: '', ...extra } });
const queued = (s, prompt) => rec(s, { type: 'attachment', attachment: { type: 'queued_command', prompt, commandMode: 'task-notification', origin: { kind: 'task-notification' }, timestamp: at(s) } });
const notice = ({ task, tool = '', status = '', summary, event = '' }) => ['<task-notification>', `<task-id>${task}</task-id>`, tool && `<tool-use-id>${tool}</tool-use-id>`,
  status && `<status>${status}</status>`, `<summary>${summary}</summary>`, event && `<event>${event}</event>`, '</task-notification>'].filter(Boolean).join('\n');

/* A turn that starts a command in the background, runs a call, takes up the command's end, runs a call, takes up a
   monitor's event, runs a call and answers. */
const TURN = [user(1, 'Go.'),
  bash(2, 'toolu_bg', 'sleep 30', true), result(3, 'toolu_bg', 'Command running in background with ID: bk1', { backgroundTaskId: 'bk1' }),
  bash(4, 'toolu_ls', 'ls'), result(5, 'toolu_ls', 'a'),
  queued(6, notice({ task: 'bk1', tool: 'toolu_bg', status: 'completed', summary: 'Background command "sleep 30" completed (exit code 0)' })),
  bash(7, 'toolu_pwd', 'pwd'), result(8, 'toolu_pwd', '/w'),
  queued(9, notice({ task: 'mon1', summary: 'Monitor event: "reads finishing"', event: 'done 33/180' })),
  bash(10, 'toolu_date', 'date'), result(11, 'toolu_date', 'now'),
  said(12, [{ type: 'text', text: 'Done.' }], 'end_turn')];

async function itemsOf(records) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'midturn-notices-'));
  const file = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const h = await H.historyOf(file, {});
  const evs = Array.isArray(h) ? h : h.events;
  return VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], VM.initialState(), Date.parse(at(9999))).items.filter((it) => !it.hidden && it.kind !== 'figures');
}

/* markLines run on its own over a stand-in log of a Claude Code page; each row's place on its turn's line. */
function stepsOf(rows) {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from) + 4);
  const statusEl = el('div', '');
  statusEl.hidden = true;
  const queuedEl = el('div', '');
  const log = el('main', '');
  log.root = true;
  log.append(...rows, statusEl, queuedEl);
  for (const r of log.children) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  const document = { body: el('body', '') };
  new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = 'panel';\n${body}\nreturn markLines;`)(document, log, null, statusEl, queuedEl, 'Claude Code', P, new WeakMap(), () => new Set(), logRows(log))();
  return rows.map((r) => r.dataset.steps || '');
}
/* The row the page makes of an item, by its classes: a call, a notice of the program's, your message, a reply. */
const rowOf = (it) => el('div', it.kind === 'tool' ? 'tool tl' : it.kind === 'notice' ? `notice level-${it.level || 'info'}${it.system === true ? ' sys-line' : ''}`
  : it.kind === 'user' ? 'msg user' : 'msg reply');

test("a background command's end and a monitor's event taken up while the turn ran are each a line where the model read them", async () => {
  const items = await itemsOf(TURN);
  assert.deepEqual(items.map((it) => it.kind), ['user', 'tool', 'tool', 'notice', 'tool', 'notice', 'tool', 'text'], 'one line each, between the calls');
  const [end, event] = items.filter((it) => it.kind === 'notice');
  assert.deepEqual(end.task, { kind: 'Command', name: 'sleep 30', end: 'Finished', failed: false }, 'the command\'s end is drawn as "Command “sleep 30” Finished"');
  assert.equal(end.system, true, "a line of the program's");
  assert.equal(event.text, 'Monitor event: "reads finishing"', "the monitor's event is its summary");
  assert.equal(event.system, true, "a line of the program's");
  assert.equal(items[1].state, 'done', 'the command the notice ends is done');
});

test('the line of the turn runs past each of them, from the first call to the last', async () => {
  const items = await itemsOf(TURN);
  assert.deepEqual(stepsOf(items.map(rowOf)), ['', 'first', 'mid', 'through', 'mid', 'through', 'last', '']);
});

/* What the program sends while a turn runs, as Claude Code 2.1.357 sends it: a command in the background and a monitor,
   whose ends come as task_notification while a call runs; after that call's result, each notice it takes up into the
   turn replayed as a user message of origin task-notification, the monitor's two events and the end of its stream
   under one task id. */
const LIVE = (() => {
  const base = { session_id: SID };
  const call = (id, name, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `msg-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use',
    usage: { input_tokens: 9, output_tokens: 3 } }, parent_tool_use_id: null, ...base });
  const done = (id, content, extra = {}) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: false }] }, parent_tool_use_id: null,
    tool_use_result: { stdout: content, stderr: '', ...extra }, ...base });
  const replay = (uuid, text) => ({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, uuid, isReplay: true,
    origin: { kind: 'task-notification', producer: 'session-task' }, ...base });
  const sys = (subtype, o) => ({ type: 'system', subtype, ...o, ...base });
  const monitorEvent = (e) => notice({ task: 'mon1', summary: 'Monitor event: "app errors"', event: e });
  return [
    call('toolu_bg', 'Bash', { command: 'sleep 30', description: 'Sleep', run_in_background: true }),
    sys('task_started', { task_id: 'bk1', tool_use_id: 'toolu_bg', description: 'Sleep', is_backgrounded: true, task_type: 'local_bash' }),
    done('toolu_bg', 'Command running in background with ID: bk1', { backgroundTaskId: 'bk1' }),
    call('toolu_mon', 'Monitor', { command: 'tail -f app.log', description: 'app errors' }),
    sys('task_started', { task_id: 'mon1', tool_use_id: 'toolu_mon', description: 'app errors', is_backgrounded: true, task_type: 'local_bash' }),
    done('toolu_mon', 'Monitor started (task mon1)'),
    sys('task_notification', { task_id: 'bk1', tool_use_id: 'toolu_bg', status: 'completed', summary: 'Background command "Sleep" completed (exit code 0)' }),
    call('toolu_wait', 'Bash', { command: 'npm test', description: 'Run the tests' }),
    sys('task_notification', { task_id: 'mon1', tool_use_id: 'toolu_mon', status: 'completed', summary: 'Monitor "app errors" stream ended' }),
    done('toolu_wait', 'All passed.'),
    replay('11111111-0000-4000-8000-000000000001', notice({ task: 'bk1', tool: 'toolu_bg', status: 'completed', summary: 'Background command "Sleep" completed (exit code 0)' })),
    replay('11111111-0000-4000-8000-000000000002', monitorEvent('ERROR one')),
    replay('11111111-0000-4000-8000-000000000003', monitorEvent('ERROR two')),
    replay('11111111-0000-4000-8000-000000000003', monitorEvent('ERROR two')),
    replay('11111111-0000-4000-8000-000000000004', notice({ task: 'mon1', tool: 'toolu_mon', status: 'completed', summary: 'Monitor "app errors" stream ended', event: 'ERROR three' })),
    call('toolu_after', 'Bash', { command: 'git status', description: 'Show the changes' }),
    done('toolu_after', ' M a.js'),
  ];
})();

test('while the conversation runs, each notice the program replays in the turn is a line, the events of one monitor each', () => {
  const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
  const m = M.createMapper({ now: () => Date.parse(at(5)), jobs: null, durable: () => [] });
  m.startTurn('turn-live');
  const evs = [{ type: 'turnStart', turnId: 'turn-live', at: Date.parse(at(1)) }, { type: 'userMessage', text: 'Go.', at: Date.parse(at(1)) }];
  for (const msg of LIVE) { const out = m.feed(msg); if (Array.isArray(out)) evs.push(...out); }
  const items = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], VM.initialState(), Date.parse(at(9999))).items.filter((it) => !it.hidden);
  assert.deepEqual(items.map((it) => (it.kind === 'tool' ? it.name : it.kind === 'notice' ? it.text : it.kind)),
    ['user', 'Bash', 'Monitor', 'Bash', 'Background command "Sleep" completed (exit code 0)', 'Monitor event: "app errors"', 'Monitor event: "app errors"', 'Monitor "app errors" stream ended', 'Bash'],
    'a line each, where the model read them, a replay sent twice shown once');
  assert.deepEqual(items.filter((it) => it.kind === 'notice').map((it) => it.event || ''), ['', 'ERROR one', 'ERROR two', ''], "each monitor event's lines, and none for the end of its stream");
});

test("a task's notice other than a command's or a subagent's end is drawn as the same line with its words, a monitor's event with what it saw in a box", async () => {
  const doc = { createElement: (tag) => el(tag, '') };
  const line = el('summary', '');
  line.ownerDocument = doc;
  P.noticeInto(line, { kind: 'notice', origin: 'task-notification', system: true, at: 1, text: 'Monitor event: "reads finishing"', event: 'done 33/180' }, () => '09:00');
  const shown = line.children.map((c) => c.className);
  assert.deepEqual(shown, ['time', 'task-line'], 'the time, which the line hides, then the line');
  assert.equal(line.children[1].children[0].className, 'task-words');
  assert.equal(line.children[1].children[0].textContent, 'Monitor event: "reads finishing"');
  const [, event] = (await itemsOf(TURN)).filter((it) => it.kind === 'notice');
  assert.equal(event.event, 'done 33/180', "the monitor's event is what it saw");
  assert.match(PAGE, /const seen = String\(item\.event \|\| ''\);\n\s*if \(seen && !entry\.sys\.event\) \{ entry\.sys\.event = el\('div', 'task-event'\); entry\.el\.append\(entry\.sys\.event\); \}/,
    'the page puts it in a box under the line');
  const css = fs.readFileSync(path.join(ROOT, 'chat', 'media', 'claude-running-rows.css'), 'utf8');
  assert.match(css, /#log \.notice\.sys-line > \.task-event \{[^}]*background: var\(--cc-well\);[^}]*white-space: pre-wrap;/, 'a well, each line as it came');
});
