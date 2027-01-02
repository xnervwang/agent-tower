// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the agent map drawn as the Claude Code panel draws them (media/agent-map-detail.js and its wiring in
 * media/chat.js): a Claude Code conversation's pill words, the rows of its subagents and background tasks, a background
 * task's details with its command, its output and its Stop; the host's side (src/host/agent-map.js): the fields the page
 * gets for them, and the end of a task's output it reads for the details; and the line a turn an Agent Tower notice
 * began does not show.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../../media/agent-map-detail');
const agentMap = require('../../src/host/agent-map');
const vm = require('../../src/ui/view-model');
const { el, icon, findIn, findAll } = require('./codex-fake-page');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'agent-map-detail.css'), 'utf8');
const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
const sub = (o = {}) => ({ key: 'subagent:0:t1', kind: 'subagent', id: 't1', title: 'Sleep then report', startMs: 1000, ...o });
const task = (o = {}) => ({ key: 'command:4242:b1', kind: 'command', id: 'b1', pid: 4242, command: 'Sleep 400 seconds then echo', startMs: 1000, stop: 'engine', ...o });

test("the pill of a Claude Code conversation gives the agent count first, then the other kinds", () => {
  const bg = { key: 'session:0:a1c0ffee', kind: 'session', state: 'working', ended: false };
  /* A subagent at work, with its own background sleep and the conversation's: the agents lead, the tasks come after what is scheduled. */
  assert.equal(D.pillWords(map({ subagents: [sub()], background: [task(), task({ key: 'command:1:b2' })], detached: [{}], scheduled: [{}], sessions: [bg] })),
    '1 agent · 1 detached · 1 scheduled · 2 tasks · 1 claude --bg');
  /* The same with the subagent waiting on its own command after its report: Claude Code counts the tasks, first. */
  assert.equal(D.pillWords(map({ subagents: [sub({ parked: true })], background: [task(), task({ key: 'command:1:b2' })], detached: [{}], scheduled: [{}] })),
    '2 tasks · 1 detached · 1 scheduled');
  /* The subagent ended: the task leads and is not counted again. */
  assert.equal(D.pillWords(map({ subagents: [sub({ ended: true, status: 'done' })], background: [task()], detached: [{}], scheduled: [{}], sessions: [bg] })),
    '1 task · 1 detached · 1 scheduled · 1 claude --bg');
  /* All of it over but the scheduled prompt: every subagent the map holds, then the scheduled prompt. */
  assert.equal(D.pillWords(map({ subagents: [sub({ ended: true, status: 'done' })], scheduled: [{}] })), '1 agent · 1 scheduled');
  assert.equal(D.pillWords(map({ subagents: [sub({ ended: true, status: 'done' })] })), 'Agents', 'with nothing else, as Claude Code\'s own pill says it');
  assert.equal(D.pillWords(map({ subagents: [sub({ ended: true })], sessions: [{ ...bg, ended: true, state: 'done' }] })), '1 agent · 1 claude --bg done');
  assert.equal(D.pillWords(map({ sessions: [{ ...bg, state: 'blocked' }, { ...bg, key: 'session:0:2' }] })), '2 claude --bg (1 waiting)');
  assert.equal(D.pillWords(map({ workers: [{}, {}] }), 1), '1 task · 2 claude -p', 'a command the turn runs now counts as a task');
  assert.equal(D.pillWords(map({ subagents: [sub({ ended: true, status: 'failed' })] }), 0, 2), '2 agents failed');
  assert.equal(D.pillWords({ shown: false }), '');
});

test('times and sizes are written as the Claude Code panel writes them', () => {
  assert.deepEqual([999, 1000, 59999, 94000, 3725000, 90061000].map(D.clock), ['', '1s', '59s', '1m 34s', '1h 2m 5s', '1d 1h 1m']);
  assert.deepEqual([0, 512, 1536, 2 * 1024 * 1024, 3.5 * 1024 ** 3].map(D.bytes), ['0 bytes', '512 bytes', '1.5KB', '2MB', '3.5GB']);
  assert.deepEqual(D.subNumbers(sub({ tokens: 13200 }), 33000, (x) => `${(x.tokens / 1000).toFixed(1)}k tokens`), ['32s', '13.2k tokens']);
  assert.deepEqual(D.subNumbers(sub({ ended: true, endMs: 31000 }), 999999, () => ''), ['30s', ''], 'an ended one by how long it ran');
  /* The panel's subagent row counts from 0s; its background task row shows no time under a second. */
  assert.deepEqual(D.subNumbers(sub(), 1400, () => ''), ['0s', ''], 'a subagent started under a second ago says 0s');
  assert.deepEqual(D.subNumbers(sub(), 900, () => ''), ['0s', ''], 'and so does one whose start is a little after the page\'s clock');
  assert.deepEqual(D.subNumbers(sub({ ended: true, endMs: 1500 }), 999999, () => ''), ['0s', ''], 'an ended one that ran under a second');
  assert.deepEqual(D.subNumbers(sub({ startMs: 0 }), 5000, () => ''), ['', ''], 'one with no start has no time');
  assert.deepEqual(D.taskNumbers(task(), 1400), ['']);
  assert.deepEqual(D.taskNumbers(task(), 95000), ['1m 34s']);
  assert.deepEqual(D.taskNumbers(task({ startMs: 0 }), 95000), ['']);
});

test("a background task's details show the command line of a shell command or a Claude Code Monitor, and nothing for another kind or an unknown line", () => {
  assert.equal(D.commandOf(task({ commandLine: 'sleep 400; echo bg-done' }), 'Claude Code'), 'sleep 400; echo bg-done');
  assert.equal(D.commandOf(task(), 'Claude Code'), '', "a Claude Code task's command is its description");
  assert.equal(D.commandOf(task({ command: 'sleep 25; echo bg-done' }), 'OpenCode'), 'sleep 25; echo bg-done');
  assert.equal(D.commandOf(task({ taskKind: 'monitor', commandLine: 'tail -f x' }), 'Claude Code'), 'tail -f x', 'the Claude Code panel treats a Monitor that runs a script as a shell task');
  assert.equal(D.commandOf(task({ taskKind: 'monitor', command: 'tail -f x' }), 'OpenCode'), '');
  assert.equal(D.commandOf(task({ taskKind: 'workflow', commandLine: 'x' }), 'Claude Code'), '');
  assert.equal(D.commandOf(sub(), 'Claude Code'), '');
});

test("a command's output is shown without a terminal's codes, from its first whole line when only its end was read", () => {
  assert.equal(D.outputText('\u001b[32mok\u001b[0m\nstep 1\rstep 2\r\n\n'), 'ok\nstep 2');
  assert.equal(D.outputText('rt of a line\nwhole\n', true), 'whole');
  assert.equal(D.outputText('\uFFFD\uFFFDone line', true), 'one line');
});

test('the Output part shows only once the extension has answered, and says what it has', () => {
  assert.equal(D.outputPart(null, { el, icon }), null, 'nothing before an answer');
  const empty = D.outputPart({ output: '', totalBytes: 0 }, { el, icon, key: 'k' });
  assert.equal(findIn(empty, /map-out-head/).textContent, 'Output');
  assert.equal(findIn(empty, /map-out-empty/).textContent, 'No output yet');
  assert.equal(findIn(D.outputPart({ output: '' }, { el, icon, running: false }), /map-out-empty/).textContent, 'No output');
  assert.equal(findIn(D.outputPart({ error: true }, { el, icon }), /map-out-empty/).textContent, 'Output is not available.');
  const cut = D.outputPart({ output: 'x\nlast line\n', totalBytes: 200 * 1024, truncated: true }, { el, icon, key: 'k' });
  assert.equal(findIn(cut, /map-out-text/).textContent, 'last line');
  assert.equal(findIn(cut, /map-out-meta/).textContent, 'Showing the end of 200KB of output.');
  const shut = D.outputPart({ output: 'x' }, { el, icon, key: 'k', open: false });
  assert.deepEqual([findAll(shut, /map-out-text/).length, findIn(shut, /map-out-head/).getAttribute('aria-expanded')], [0, 'false']);
});

test('the output is asked for once the details show, and again a second after each answer while the task runs', () => {
  const posted = [];
  const timers = [];
  const drawn = [];
  const o = D.outputs({ post: (m) => posted.push(m), draw: (k) => drawn.push(k), later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, cancel: () => {} });
  o.follow('command:1:a', true);
  o.follow('command:1:a', true);
  assert.deepEqual(posted, [{ type: 'taskOutput', key: 'command:1:a' }], 'once, until an answer comes');
  o.answer({ type: 'taskOutput', key: 'command:9:other', output: 'x' });
  assert.equal(timers.length, 0, "another task's answer is not this one's");
  o.answer({ type: 'taskOutput', key: 'command:1:a', output: 'hello', totalBytes: 5 });
  assert.deepEqual([o.of('command:1:a'), drawn, timers.map((t) => t.ms)], [{ output: 'hello', totalBytes: 5, truncated: false }, ['command:1:a'], [1000]]);
  timers.shift().fn();
  assert.equal(posted.length, 2, 'asked again a second later');
  o.stop();
  o.answer({ type: 'taskOutput', key: 'command:1:a', output: 'late' });
  assert.deepEqual([timers.length, o.following()], [0, ''], 'nothing more once the details are gone');
  const hidden = D.outputs({ post: (m) => posted.push(m), later: (fn) => { timers.push({ fn }); return 1; }, cancel: () => {}, seen: () => false });
  hidden.follow('command:2:b', true);
  assert.deepEqual([posted.length, timers.length], [2, 1], 'not while the page cannot be seen');
});

test('the host gives the page the file of a task\'s output and a subagent that waits on its own command, and reads only that file', () => {
  const m = agentMap.mapOf({ title: 'T', activity: 'background', background: [
    { kind: 'command', id: 'b1', pid: 4242, title: 'Sleep', since: 5, command: 'sleep 400', output: '/var/tmp/tasks/b1.output' },
    { kind: 'command', id: 'b2', pid: 4243, title: 'Relative', since: 6, output: 'tasks/b2.output' },
    { kind: 'subagent', id: 't1', title: 'Sleep then report', since: 4, parked: true },
    { kind: 'subagent', id: 't2', title: 'Other', since: 4 },
  ] }, [], { engine: agentMap.BACKGROUND_STOPS });
  assert.deepEqual(m.background.map((b) => b.outputFile), ['/var/tmp/tasks/b1.output', undefined], 'an absolute path only');
  assert.deepEqual(m.subagents.map((s) => s.parked), [true, undefined]);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-map-detail-'));
  try {
    const file = path.join(dir, 'b1.output');
    fs.writeFileSync(file, `first line\n${'x'.repeat(50)}\nlast line\n`);
    const live = agentMap.mapOf({ title: 'T', activity: 'background', background: [{ kind: 'command', id: 'b1', pid: 4242, title: 'Sleep', since: 5, output: file }] }, [],
      { engine: agentMap.BACKGROUND_STOPS });
    const key = live.background[0].key;
    const whole = agentMap.taskOutputOf(live, key);
    assert.deepEqual([whole.type, whole.key, whole.output.startsWith('first line'), whole.truncated], ['taskOutput', key, true, false]);
    const end = agentMap.taskOutputOf(live, key, { max: 12 });
    assert.deepEqual([end.output, end.totalBytes, end.truncated], ['x\nlast line\n', fs.statSync(file).size, true]);
    fs.unlinkSync(file);
    assert.deepEqual(agentMap.taskOutputOf(live, key), { type: 'taskOutput', key, output: '', totalBytes: 0, truncated: false }, 'a file not written yet is empty');
    const asked = [];
    assert.equal(agentMap.taskOutputOf(m, m.subagents[0].key, { read: (f) => { asked.push(f); return { text: 'x', size: 1, read: 1 }; } }).error, true, 'a subagent has no output');
    assert.equal(agentMap.taskOutputOf(m, 'command:1:nope').error, true);
    assert.equal(agentMap.taskOutputOf(m, m.background[1].key).error, true, 'a command with no file named');
    assert.deepEqual(asked, [], 'no file is read for those');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the page draws a Claude Code or OpenCode conversation\'s subagents and background tasks as rows, and a task\'s details hold its Stop', () => {
  assert.match(PAGE, /if \(e\.kind === 'command' && MX && LOOK === 'panel'\) return taskRow\(e, title, notes\);/, "a Codex conversation's keep Codex's card");
  const ROW = PAGE.slice(PAGE.indexOf('  function taskRow(e, title, notes) {'), PAGE.indexOf('  function detailTask(m) {'));
  assert.match(ROW, /c\.dataset\.detail = e\.key;/);
  assert.doesNotMatch(ROW, /withStop|stopButton/, 'no Stop on the row');
  assert.match(PAGE, /if \(MX\) asRow\(c, meta, \(\) => MX\.subNumbers\(e, hostNow\(\), C\.tokenText\), ML \? ML\.rowWord\(e, waiting\) : !e\.ended && !waiting && e\.parked === true \? MX\.PARKED : ''\);/);
  const DETAIL = PAGE.slice(PAGE.indexOf('  function taskDetail(e) {'), PAGE.indexOf('  function paintOutput(key) {'));
  assert.match(DETAIL, /el\('span', 'map-state', stopping\.has\(e\.key\) \? 'Stopping…' : 'Running'\), kindOf\(e\)/);
  assert.match(DETAIL, /if \(cmd\) out\.push\(el\('pre', 'map-cmdline', `\$ \$\{cmd\}`\)\);/);
  assert.match(DETAIL, /if \(e\.outputFile && outputs\) \{/, 'Output only where the extension can read it');
  assert.match(DETAIL, /const stop = stopButton\(e, 'Stop'\);\n\s*stop\.dataset\.busy = 'Stopping…';/);
  assert.match(DETAIL, /const failed = el\('div', 'map-task-fail', MX\.STOP_FAILED\);/);
  assert.match(PAGE, /const task = detailTask\(m\);\n\s*if \(task\) \{/, 'the details take the list\'s place');
  assert.match(PAGE, /const words = AGENT === 'Claude Code' && MX \? MX\.pillWords\(m, inTurn, failures\) : C\.mapSummary\(m, AGENT, inTurn, failures\);/);
  assert.match(PAGE, /if \(m\.type === 'taskOutput' && outputs\) outputs\.answer\(m\);\n\s*else if \(m\.type === 'stopWork' && m\.ok !== true && m\.key\) stopFailed\.add\(String\(m\.key\)\);/);
  assert.ok(PAGE.indexOf("if (m.type === 'taskOutput' && outputs)") < PAGE.indexOf("} else if (m.type === 'stopWork') {"), 'a failed Stop is noted before the page draws the map again');
  assert.equal(D.PARKED, 'Waiting on background work');
  assert.equal(D.STOP_FAILED, 'The task could not be stopped. It may have finished already.');
  assert.match(CSS, /\.map-card\.map-row \{\n\s+display: grid;/);
  assert.match(CSS, /\.map-row > \.map-meta\.map-nums \{[^}]*align-items: flex-end;/);
  assert.ok(pageAt('agent-map-detail.js') > 0 && pageAt('agent-map-detail.js') < pageAt('chat.js'), 'the page loads it before chat.js');
  assert.ok(pageAt('agent-map-detail.css') > pageAt('chat.css'), 'and its style after chat.css');
});

test('a turn an Agent Tower notice of a detached command began does not show the line saying Claude Code began it', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 'n1', at: 1000, unsolicited: true }, 1000);
  s = vm.reduce(s, { type: 'userMessage', text: 'Agent Tower notice, not a message from the user: A command this conversation left running detached is no longer running.',
    at: 1001, synthetic: true, messageId: 'm1' }, 1001);
  const own = s.items.find((i) => i.kind === 'notice' && /started this turn on its own/.test(i.text || ''));
  assert.equal(!!own && own.hidden, true, 'the line is kept hidden');
  assert.match(PAGE, /if \(item\.hidden === true\) entry\.el\.hidden = true;/, 'and its row is drawn hidden');
  assert.match(chatText.style(), /\[hidden\] \{\n\s+display: none !important;/);
});
