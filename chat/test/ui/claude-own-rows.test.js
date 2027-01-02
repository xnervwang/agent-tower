// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code conversation that the Claude Code panel draws in words of its own, and what Focus view
 * keeps of them: the output of a command typed in a message (src/engines/claude/history.js, mapper.js localCommandOf,
 * view-model.js, media/agent-own.js otherStyle); a todo list, a wake-up, a scheduled job and an MCP call's result in
 * JSON (media/claude-call-says.js); a call auto mode refused (media/claude-extras.js blockOf, media/focus-view.js); and
 * a stopped command's run on Focus view's line. The transcripts are shaped as Claude Code writes them; every word and
 * id is made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const VM = require('../../src/ui/view-model');
const O = require('../../media/agent-own.js');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const CS = require('../../media/claude-call-says.js');
const X = require('../../media/claude-extras.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const SID = 'c0c0c0c0-1111-4222-8333-444444444444';
const at = (s) => new Date(Date.UTC(2026, 11, 10, 9, 0, 0) + s * 1000).toISOString();
let n = 0;
const rec = (s, o) => ({ uuid: `0000000a-0000-4000-8000-${String(++n).padStart(12, '0')}`, timestamp: at(s), sessionId: SID, cwd: '/w', isSidechain: false, ...o });
const user = (s, content, o = {}) => rec(s, { type: 'user', message: { role: 'user', content }, ...o });
const said = (s, content, stop = 'end_turn') => rec(s, { type: 'assistant', message: { model: 'claude-x', id: `m-${n + 1}`, role: 'assistant', content, stop_reason: stop,
  usage: { input_tokens: 9, output_tokens: 3 } } });
const replay = async (records) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-rows-'));
  const file = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const h = await H.historyOf(file, {});
  return Array.isArray(h) ? h : h.events;
};
const view = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], VM.initialState(), Date.parse(at(9999)));

const COST = 'Total cost:            $0.42\nTotal duration (API):  1m 3s';
const typed = (s, name, args) => user(s, `<command-name>/${name}</command-name>\n            <command-message>${name}</command-message>\n            <command-args>${args}</command-args>`);

test('a typed command\'s output is its result: a box of its lines, and the model that /model set is the switch line', async () => {
  const evs = await replay([typed(1, 'cost', ''), user(2, `<local-command-stdout>${COST}</local-command-stdout>`),
    typed(3, 'model', 'sonnet'), user(4, '<local-command-stdout>Set model to claude-sonnet-5-5</local-command-stdout>')]);
  const lines = evs.filter((e) => e.type === 'other' && e.kind === 'localCommand');
  assert.deepEqual(lines.map((e) => [e.text, e.commandResult]), [[COST, true], ['Set model to claude-sonnet-5-5', true]],
    'the transcript\'s records of what each typed command printed are its result');
  const items = view(evs).items.filter((it) => it.kind === 'other');
  assert.deepEqual(items.map((it) => [O.otherStyle(it), it.switchedTo]), [['result', undefined], ['switch', 'claude-sonnet-5-5']],
    'the figures over two lines are a box; the model set is the line across the log');
  /* Any other one-line output is a line across the log too, and an error a command printed is a box. */
  assert.equal(O.otherStyle({ otherKind: 'localCommand', commandResult: true, text: 'Set effort level to high', state: 'done' }), 'switch');
  assert.equal(O.otherStyle({ otherKind: 'localCommand', commandResult: true, text: 'Unknown command', state: 'error' }), 'result');
  assert.equal(O.otherStyle({ otherKind: 'localCommand', noteForm: 'note', text: 'Session renamed to: x' }), 'line');
  /* The page draws the box's lines as printed, and a switch line that names no model shows its whole text, without the
     short "Switched model" label. */
  assert.match(PAGE, /if \(style === 'result'\) \{\n\s*entry\.line = style;\n\s*entry\.el = el\('div', 'command-result'\);/);
  assert.match(PAGE, /if \(entry\.line === 'switch' && !item\.switchedTo\) \{ put\(entry\.lineFull \|\| entry\.lineLabel, String\(item\.text \|\| item\.title \|\| ''\)\.trim\(\)\); return; \}/);
  assert.match(PAGE, /if \(!\('said' in label\.dataset\)\) label\.append\(el\('span', 'switch-short', 'Switched model'\)\);/);
});

test('Focus view keeps what a command printed and the conversation\'s latest todo list, after the line of its run', () => {
  const todos = [{ content: 'a', status: 'completed' }, { content: 'b', status: 'pending' }];
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: '/cost' },
    { id: 'o1', kind: 'other', turn: 't1', otherKind: 'localCommand', commandResult: true, text: COST },
    { id: 'u2', kind: 'user', turn: 't2', text: 'Plan it.' },
    { id: 'c1', kind: 'tool', turn: 't2', name: 'Bash', state: 'done' },
    { id: 'd1', kind: 'tool', turn: 't2', name: 'TodoWrite', state: 'done', todos },
    { id: 'c2', kind: 'tool', turn: 't2', name: 'Read', state: 'done' },
    { id: 'd2', kind: 'tool', turn: 't2', name: 'TodoWrite', state: 'done', todos },
    { id: 'x1', kind: 'text', turn: 't2', text: 'Done.' },
  ];
  const hidden = P.focusHidden(items);
  assert.ok(!hidden.has('o1'), 'what /cost printed stays');
  assert.ok(hidden.has('d1') && !hidden.has('d2'), 'only the latest todo list stays');
  const lines = [...P.focusLines(items, hidden).values()];
  assert.deepEqual(lines.map((l) => [l.before, l.ids]), [['c1', ['c1', 'd1', 'c2']]], 'the todo list kept does not split its run\'s line, which goes before it');
  /* A subagent's list, a failed one or an empty one is not the conversation's. */
  assert.ok(P.focusHidden([{ id: 'e', kind: 'tool', turn: 't', name: 'TodoWrite', state: 'error', todos }]).has('e'));
  assert.ok(P.focusHidden([{ id: 'e', kind: 'tool', turn: 't', name: 'TodoWrite', state: 'done', todos, subagent: { childId: 's' } }]).has('e'));
  assert.ok(P.focusHidden([{ id: 'e', kind: 'tool', turn: 't', name: 'TodoWrite', state: 'done', todos: [] }]).has('e'));
});

test('a todo list, a wake-up and a scheduled job are named in the panel\'s words, with the time or the count at the row\'s right and a job\'s schedule under it', () => {
  const todos = [{ content: 'a', status: 'completed' }, { content: 'b', status: 'pending' }];
  assert.deepEqual(CS.rowOf({ kind: 'tool', name: 'TodoWrite', state: 'done', todos }), { name: 'Update todos', summary: '', end: '1 of 2 done', fields: undefined, opens: false, listsResult: false });
  assert.equal(CS.rowOf({ kind: 'tool', name: 'TodoWrite', state: 'done', todos: [{ content: 'a', status: 'pending' }] }).end, '', 'none done says nothing');
  assert.equal(CS.rowOf({ kind: 'tool', name: 'TodoWrite', state: 'running', todos }).end, '', 'nor while it runs');
  const wake = (result) => CS.rowOf({ kind: 'tool', name: 'ScheduleWakeup', state: 'done', result,
    input: JSON.stringify({ delaySeconds: 600, prompt: 'Check the slow test.', reason: 'waiting for the slow test' }) });
  assert.deepEqual(wake('Next wakeup scheduled for 09:13:00 (in 600s).'), { name: 'Schedule wakeup', summary: 'waiting for the slow test', end: '10m · until 09:13',
    fields: JSON.stringify({ delaySeconds: 600, prompt: 'Check the slow test.' }), opens: false, listsResult: false, delay: '' }, 'a result that says when it comes is the row\'s right; its fields leave the reason out');
  assert.deepEqual([wake('Wake-up scheduled in 600 seconds.').end, wake('Wake-up scheduled in 600 seconds.').opens], ['', true]);
  assert.equal(wake('Loop stopped (no wakeup was pending).').end, 'Loop stopped');
  assert.equal(CS.wakeWords('Next wakeup scheduled for 10:00:00 (in 30s)'), '1m · until 10:00', 'under a minute is a minute');
  /* A job's row, as the Claude Code panel's new look draws a CronCreate call: its name and prompt, nothing at the right,
     and under it, in place of the program's words, one line of when it runs, "session-only" for one its session alone
     keeps, and its id; its input without the fields that line says. `nextRun` is the program's account's next run
     (display.nextRun), which a one-shot task's line writes as the panel does, in UTC here. */
  const job = (result, input = { cron: '0 9 * * *', prompt: 'Summarise the notes.', recurring: true }, nextRun) => CS.rowOf({ kind: 'tool', name: 'CronCreate', state: 'done', result,
    input: JSON.stringify(input), ...(nextRun ? { display: { nextRun } } : {}) }, { timeZone: 'UTC', now: Date.UTC(2027, 0, 1, 8, 0) });
  const recurring = 'Scheduled recurring job c7f3 (Every day at 9:00 AM). Session-only (not written to disk, dies when Claude exits). Auto-expires after 7 days. Use CronDelete to cancel sooner.';
  assert.deepEqual(job(recurring), { name: 'Schedule', summary: 'Summarise the notes.', end: '', fields: '', opens: true, listsResult: false, line: 'Every day at 9:00 AM · session-only · c7f3' },
    'a recurring job says its schedule in the line under its row, with session-only and its id');
  const once = 'Scheduled one-shot task t1 (0 15 18 12 *). Next run: Dec 18 at 3:00 PM. Persisted to .claude/scheduled_tasks.json. It will fire once then auto-delete.';
  assert.equal(job(once, { cron: '0 15 18 12 *', prompt: 'Look again.', recurring: false }).line, 'Dec 18 at 3:00 PM · t1', 'a one-shot task its next run as the program wrote it, and a kept one no session-only');
  const bare = 'Scheduled one-shot task st1 (6 11 1 1 *). Session-only (not written to disk, dies when Claude exits). It will fire once then auto-delete.';
  const input = { cron: '6 11 1 1 *', prompt: 'Check the build again', recurring: false, durable: false };
  const at = Date.UTC(2027, 0, 1, 11, 6, 20);
  assert.deepEqual(job(bare, input, at), { name: 'Schedule', summary: 'Check the build again', end: '', fields: '', opens: true, listsResult: false, line: 'Fri, Jan 1 at 11:06 AM · session-only · st1' },
    'a one-shot task whose words name no next run says the account\'s, to the minute, as the panel writes it, and lists none of the fields that line says');
  assert.equal(job(bare, input, Date.UTC(2028, 0, 3, 15, 30)).line, 'Mon, Jan 3, 2028 at 3:30 PM · session-only · st1', 'a run in another year has its year');
  assert.equal(job(once, { cron: '0 15 18 12 *', prompt: 'Look again.', recurring: false }, Date.UTC(2027, 11, 18, 23, 0)).line, 'Sat, Dec 18 at 11:00 PM · t1',
    'the account\'s next run over the one the words name, as the panel prefers it');
  assert.ok(![job(bare, input, at), job(recurring), job(once, input)].some((r) => /\d+ \d+ \d+ \d+ \*/.test(`${r.line} ${r.fields}`) || /recurring|durable/.test(r.fields)),
    'no row whose job the program named shows its cron expression, nor its recurring and durable fields');
  assert.deepEqual([job(bare, input).line, job(bare, input).fields], ['', JSON.stringify({ cron: '6 11 1 1 *', recurring: false, durable: false })],
    'a one-shot task with no next run in its words or its account lists its fields, with the program\'s words, as the panel does then');
  assert.deepEqual([job('Scheduled job c-7f3 (0 9 * * *).').line, job('Scheduled job c-7f3 (0 9 * * *).').fields], ['', JSON.stringify({ cron: '0 9 * * *', recurring: true })],
    'a result worded otherwise lists every field except the prompt');
  assert.equal(CS.rowOf({ kind: 'tool', name: 'CronCreate', state: 'running', input: JSON.stringify(input), display: { nextRun: at } }).line, '', 'no line before the call is done');
  assert.match(PAGE, /const job = !began && typeof CSAY !== 'undefined' && CSAY && it\.name === 'CronCreate' \? \(CSAY\.rowOf\(it\) \|\| \{\}\)\.line \|\| '' : '';\n\s*if \(job\) result = job;/,
    'the page draws a job\'s line in place of the program\'s words, as the one line the box shows');
  assert.match(PAGE, /entry\.outBox\.classList\.toggle\('started-line', !!began \|\| !!job\);/, 'drawn as the panel\'s notice line, as a started watch\'s is');
  assert.deepEqual(CS.rowOf({ kind: 'tool', name: 'CronDelete', state: 'done', input: '{"id":"c7f3"}' }).name, 'Cancel schedule');
  assert.equal(CS.rowOf({ kind: 'tool', name: 'Bash', state: 'done', input: '{}' }), null);
  assert.match(PAGE, /const says = CSAY \? CSAY\.rowOf\(item, \{ taskTitle \}\) : null;\n\s*if \(says\) return \{ name: says\.name, summary: says\.summary, says \};/);
  assert.match(PAGE, /else if \(own && own\.says && own\.says\.end\) entry\.state\.textContent = own\.says\.end;/);
  assert.match(PAGE, /HD\.fields\(entry\.inPre, own\.says\.fields, document,/);
});

test('an MCP call\'s result in JSON as the program writes it is listed field by field', () => {
  assert.equal(CS.jsonFields('{"version": 3, "entries": 12}'), '{"version":3,"entries":12}');
  assert.equal(CS.jsonFields('[{"version": 3}]'), '{"version":3}', 'a list of one object gives that object');
  assert.equal(CS.jsonFields('[{"a": 1}, {"a": 2}]'), '', 'not a list of many');
  assert.equal(CS.jsonFields('{}'), '', 'nor an object with no field');
  assert.equal(CS.jsonFields('{"a": 1.0}'), '', 'nor JSON that does not read back the same');
  assert.equal(CS.jsonFields('version: 3'), '');
  assert.match(PAGE, /if \(fieldsOut\) HD\.fields\(entry\.outPre, fieldsOut, document,/);
});

test('a call auto mode refused is Blocked: by the classifier\'s words, or by the transcript\'s kind of refusal with other words', async () => {
  const BLOCKED = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: deploying is outside the task. If you have other tasks that don\'t depend on this action, continue working on those. ';
  assert.equal(X.blockOf({ kind: 'tool', state: 'error', result: BLOCKED }), 'deploying is outside the task.');
  const evs = await replay([user(1, 'Deploy it.'), said(2, [{ type: 'tool_use', id: 'tb1', name: 'Bash', input: { command: 'deploy' } }], 'tool_use'),
    user(3, [{ type: 'tool_result', tool_use_id: 'tb1', content: 'Permission for this action has been denied. Reason: not asked for.', is_error: true }], { toolDenialKind: 'automode-blocked' }),
    said(4, [{ type: 'text', text: 'I will not deploy.' }])]);
  const call = view(evs).items.find((it) => it.kind === 'tool');
  assert.equal(call.refusedBy, 'auto_mode');
  assert.equal(X.blockOf(call), 'Permission for this action has been denied. Reason: not asked for.', 'a refusal the transcript marks as auto mode shows its own words');
  assert.equal(X.blockOf({ kind: 'tool', state: 'error', result: 'Exit code 1' }), null, 'an ordinary failure is not a refusal');
  const blocked = (it) => !!X.blockOf(it);
  const calls = [{ id: 'a', name: 'Bash', state: 'error', result: 'Exit code 2' }, { ...call, id: 'b' }, { id: 'c', name: 'Bash', state: 'done' }];
  assert.equal(FV.lineWords(calls, { blocked, exitCode: (it) => /Exit code/.test(it.result || '') }).text, 'Ran 2 commands · 1 failed · 1 blocked', 'Focus view\'s line counts it as blocked, after the failures');
  assert.match(PAGE, /blocked: \(it\) => \(!!CL && !!CL\.blockOf\(it\)\) \|\| \(!!CEW && \(CEW\.heldWord\(it\) \|\| \{\}\)\.word === 'Blocked'\),/);
  assert.match(PAGE, /else if \(blocked\) entry\.state\.textContent = 'Blocked';/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('auto-blocked', !!blocked\);/);
});

test('Focus view\'s line for a command stopped while it ran says it tried to run it', () => {
  const words = (calls) => FV.lineWords(calls, {}).text;
  assert.equal(words([{ id: 'a', name: 'Bash', state: 'aborted' }]), 'Tried to run a command · stopped');
  assert.equal(words([{ id: 'a', name: 'Bash', state: 'error', outcome: 'interrupted' }, { id: 'b', name: 'Bash', state: 'done' }]), 'Ran a command · 1 stopped',
    'with another command that finished, the line says Ran and counts the stop');
});

test('a background subagent the previous session left running ends at the time that session ended', async () => {
  const notice = '<task-notification>\n<task-id>a9f8e7</task-id>\n<tool-use-id>tag1</tool-use-id>\n<status>stopped</status>\n<summary>Background agent "Check save path" didn\'t finish before the previous session ended</summary>\n<note>No completion record was found for it in the previous session.</note>\n</task-notification>';
  const evs = await replay([user(1, 'Check the save path in the background.'),
    said(2, [{ type: 'tool_use', id: 'tag1', name: 'Agent', input: { description: 'Check save path', prompt: 'Read save.js.', run_in_background: true } }], 'tool_use'),
    user(3, [{ type: 'tool_result', tool_use_id: 'tag1', content: 'Async agent launched successfully.\nagentId: a9f8e7 (internal ID)', is_error: false }],
      { toolUseResult: { status: 'async_launched', agentId: 'a9f8e7', isAsync: true, description: 'Check save path' } }),
    said(4, [{ type: 'text', text: 'The helper is running.' }]),
    user(3604, notice, { origin: { kind: 'task-notification' } })]);
  const end = evs.find((e) => e.type === 'subagent' && e.status === 'stopped');
  assert.equal(end && end.at, Date.parse(at(4)), 'the subagent ended at the session\'s last record, not when the program told of it');
  const items = view(evs).items;
  const line = items.find((it) => it.kind === 'notice' && /previous session ended/.test(it.text || ''));
  assert.ok(line, 'its end is a line');
  assert.equal(line.at, Date.parse(at(4)), 'which has that time too');
  /* The end of any other task is timed by its notice. */
  const other = view([{ type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', text: 'go', at: 1000 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 },
    { type: 'userMessage', synthetic: true, origin: 'task-notification', at: 9000, text: '<task-notification>\n<status>completed</status>\n<summary>Background command "x" completed (exit code 0)</summary>\n</task-notification>' }]);
  assert.equal(other.items.find((it) => it.kind === 'notice').at, 9000);
});

test('Focus view keeps the line that a hook blocked a message, so that the message does not look sent and unanswered', () => {
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: 'what is the password' },
    { id: 'b1', kind: 'other', turn: 't1', otherKind: 'promptBlocked', title: 'A UserPromptSubmit hook blocked this message: no.', state: 'failed' },
  ];
  assert.ok(!P.focusHidden(items).has('b1'));
});

test('a TaskStop row reads "Stop task" with the task id and the title of the call that started it; that command\'s row says Stopped, and Focus view\'s line counts it', () => {
  const stop = { kind: 'tool', name: 'TaskStop', state: 'done', input: '{"task_id":"bgslow7"}',
    result: '{"message":"Successfully stopped task: bgslow7 (npm test -- slow)","task_id":"bgslow7","task_type":"local_bash"}' };
  const row = CS.rowOf(stop, { taskTitle: (id) => (id === 'bgslow7' ? 'Run the slow test' : '') });
  assert.deepEqual(row, { name: 'Stop task', summary: 'bgslow7 \u201cRun the slow test\u201d', end: '', fields: '', opens: true, listsResult: true, code: 'bgslow7' });
  assert.equal(CS.rowOf(stop).summary, 'bgslow7', 'with no such call on the page, the task alone');
  assert.equal(CS.rowOf({ ...stop, name: 'KillShell', input: '{"shell_id":"bash_2"}' }).summary, 'bash_2', 'the older names of the tool');
  assert.equal(CS.jsonFields(stop.result), JSON.stringify(JSON.parse(stop.result)), 'its result lists its fields');
  const calls = [{ id: 'c', name: 'Bash', state: 'done', backgroundOutcome: 'stopped' }, { id: 's', name: 'TaskStop', state: 'done' }];
  assert.equal(FV.lineWords(calls, {}).text, 'Ran a command, used a tool · 1 stopped', 'the command ran, and was stopped');
  assert.match(PAGE, /const says = CSAY \? CSAY\.rowOf\(item, \{ taskTitle \}\) : null;/);
  assert.match(PAGE, /const stoppedOf = hook\('backgroundStopped'\);\n\s*const bgStopped = !!stoppedOf && stoppedOf\(item\);/);
  assert.match(PAGE, /function backgroundStopped\(item\) \{\n\s*return P\.isShell\(item\.name\) && item\.state === 'done' && item\.backgroundOutcome === 'stopped';/);
  assert.match(PAGE, /else if \(bgStopped\) entry\.state\.textContent = 'Stopped';/);
  assert.match(PAGE, /const listsOut = HD && CSAY && \(mcp \|\| !!\(own && own\.says && own\.says\.listsResult\)\) && item\.state === 'done' && !declined;/);
  assert.match(PAGE, /const fieldsOut = listsOut && !recordsOut \? CSAY\.jsonFields\(result\) : '';/);
});

test('an MCP call\'s list of records is a table: one column per key while there are few keys, and the first rows with a button for the rest', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, title: `Note ${i + 1} of the loader work`, state: i % 2 ? 'closed' : 'open' }));
  const t = CS.records(JSON.stringify({ items: six, total: 6 }, null, 2));
  assert.deepEqual([t.name, t.columns, t.count, t.first, t.restKeys, t.others], ['items', ['id', 'title', 'state'], 6, 3, 0, [['total', 6]]]);
  assert.deepEqual(t.rows[0], { cells: ['1', 'Note 1 of the loader work', 'open'], rest: [] });
  const short = CS.records('[{"id": 1, "a": "x"}, {"id": 2, "a": "y"}]');
  assert.deepEqual([short.name, short.columns, short.first], ['', ['id', 'a'], 2], 'a short list shows all its rows');
  const wide = CS.records(JSON.stringify(Array.from({ length: 2 }, (_, i) => ({ id: i, title: `Long title number ${i}`, owner: 'someone', created: '2026-12-10T09:00:00Z', state: 'open', body: 'x'.repeat(40) }))));
  assert.ok(wide.columns.length <= 3 && wide.columns.includes('id') && wide.columns.includes('title') && wide.columns.includes('state'), `the few columns that tell records apart: ${wide.columns}`);
  assert.ok(wide.restKeys > 0 && wide.rows[0].rest.length > 0, 'the other keys are each record\'s fields, counted');
  assert.equal(CS.records('{"version": 3}'), null, 'an object is fields, not a table');
  assert.equal(CS.records('[1, 2, 3]'), null, 'a list of numbers is not a table');
  assert.equal(CS.records('[{"a": [[1]]}, {"a": [[2]]}]'), null, 'nor one whose values are lists of lists');
  assert.equal(CS.records(JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ i })))), null, 'nor a short list of more than nine');
  assert.match(PAGE, /const recordsOut = listsOut \? CSAY\.records\(result\) : null;/);
  assert.match(PAGE, /if \(recordsOut\) CSAY\.paintRecords\(entry\.outPre, recordsOut,/);
});

test('a stopped task\'s id is in the code font, and a running wake-up shows how long it waits after its name', () => {
  assert.equal(CS.rowOf({ kind: 'tool', name: 'TaskStop', state: 'done', input: '{"task_id":"bgslow7"}' }).code, 'bgslow7');
  const wake = (state, input) => CS.rowOf({ kind: 'tool', name: 'ScheduleWakeup', state, input: JSON.stringify(input) }).delay;
  assert.equal(wake('running', { delaySeconds: 600, reason: 'r' }), '10m');
  assert.equal(wake('running', { delaySeconds: 7200, reason: 'r' }), '60m', 'counted up to an hour');
  assert.equal(wake('done', { delaySeconds: 600, reason: 'r' }), '', 'not once it is done');
  assert.equal(wake('running', { delaySeconds: 600, stop: true }), '', 'nor for a call that stops the loop');
  assert.match(PAGE, /if \(CSAY\) CSAY\.paintHead\(entry\.name, entry\.summary, own && own\.says, document\);/);
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-call-says.css'), 'utf8');
  assert.match(CSS, /\.tool\.state-running \.tool-name\[data-delay\]::after \{\n\s*content: " \\00b7  " attr\(data-delay\)/);
  assert.match(CSS, /\.tool-summary > \.says-code \{\n\s*font-family: var\(--mono\);/);
});

test('a turn of nothing but a command typed in a message has no figures line', () => {
  const only = /function notesOnly\(turn\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(only, /it\.commandAnswer === true \|\| it\.commandResult === true/);
});
