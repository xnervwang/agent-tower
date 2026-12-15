// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log as Codex's own page draws it (media/codex-timeline.js and the page around it): each
 * call's row in Codex's words, a turn's time as Worked for writes it, what a turn's Worked for holds, the groups of
 * calls next to each other and their words, the runs of calls to one MCP tool, the lines between messages far apart in
 * time and the time under a reply; and that the page loads the file and calls it on a Codex page only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const COMPOSER = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
const tools = (items) => items.filter((it) => it.kind === 'tool');
const shell = (id, command, actions, at = 2) => ({ type: 'toolCall', id, name: 'shell', input: { command, ...(actions ? { commandActions: actions } : {}) }, at });
const done = (id, at = 3, content = 'ok') => ({ type: 'toolResult', id, content, isError: false, at });
const mcp = (id, tool = 'change_row', at = 2) => ({ type: 'toolCall', id, name: `work_plan_${tool}`, input: { row: '1' }, at,
  mcp: { server: 'work_plan', tool, serverTitle: 'Work Plan', toolTitle: tool === 'change_row' ? 'Change a work plan row' : 'Add a work plan row' } });

test('a turn\'s time is written as Codex writes how long it worked: whole seconds rounded down, units that are not zero', () => {
  assert.deepEqual([0, 999, 1000, 59999, 126800, 120000, 3605000, 90061000].map(CT.durationText),
    ['0s', '0s', '1s', '59s', '2m 6s', '2m', '1h 5s', '1d 1h 1m 1s']);
});

test('a command is named without the shell it was handed to: Codex\'s own parse first, else the line unwrapped', () => {
  assert.equal(CT.unwrapShell("/bin/bash -lc 'ls -la'"), 'ls -la');
  assert.equal(CT.unwrapShell('bash -c "echo \\"hi\\""'), 'echo "hi"');
  assert.equal(CT.unwrapShell("/bin/zsh -lc 'echo '\\''x'\\'''"), "echo 'x'");
  assert.equal(CT.unwrapShell('python3 x.py'), 'python3 x.py');
  assert.equal(CT.shellCommand(JSON.stringify({ command: "/bin/bash -lc 'touch a'", commandActions: [{ type: 'unknown', command: 'touch a' }] })), 'touch a');
  assert.equal(CT.shellCommand({ command: 'x', commandActions: [{ type: 'unknown', command: 'git status' }, { type: 'unknown', command: 'git diff' }] }), 'git status && git diff');
  assert.equal(CT.shellCommand({ command: "/bin/bash -lc 'sleep 30; echo imported'" }), 'sleep 30; echo imported');
});

test('a command\'s row says Ran, Running … for, Started background terminal with or Stopped, as Codex\'s page does', () => {
  const items = itemsOf([
    { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', `/bin/bash -lc 'python3 -c "print(1)"'`, [{ type: 'unknown', command: 'python3 -c "print(1)"' }]), done('c1'),
    shell('c2', "/bin/bash -lc 'touch a'", [{ type: 'unknown', command: 'touch a' }], 4),
    shell('c3', "/bin/bash -lc 'sleep 30; echo imported'", [{ type: 'unknown', command: 'sleep 30; echo imported' }], 5),
  ]);
  const [ran, waiting, left] = tools(items);
  assert.deepEqual(CT.callWords(ran), { name: 'Ran', summary: 'python3 -c "print(1)"', icon: 'terminal' });
  assert.deepEqual(CT.callWords(waiting, { now: 7400 }), { name: 'Running', summary: 'touch a', icon: 'terminal', after: 'for 7s' }, 'counted from the call\'s start, rounded down');
  assert.deepEqual(CT.callWords(left, { background: true }), { name: 'Started background terminal with', summary: 'sleep 30; echo imported', icon: 'terminal' });
  assert.equal(CT.callWords({ ...ran, state: 'aborted' }).name, 'Stopped');
  assert.deepEqual(CT.callWords({ ...ran, state: 'error' }), { name: 'Command failed', summary: '(python3 -c "print(1)")', icon: 'terminal' },
    "a failed command says so, with what it ran, as Codex's page names it in its log");
  assert.equal(CT.clockName('shell'), 'exec_command', 'the working line names a command as Codex does');
  assert.equal(CT.clockName('apply_patch'), 'apply_patch');
});

test('reading, listing and searching commands, web searches and file changes are named in Codex\'s words', () => {
  const items = itemsOf([
    { type: 'turnStart', turnId: 't1', at: 1 },
    shell('r1', 'cat report.py', [{ type: 'read', command: 'cat report.py', name: 'report.py', path: 'report.py' }]), done('r1'),
    shell('l1', 'ls no-such-folder-here', [{ type: 'listFiles', command: 'ls no-such-folder-here', path: 'no-such-folder-here' }]),
    shell('s1', 'rg total src', [{ type: 'search', command: 'rg total src', query: 'total', path: 'src' }]),
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'python decimal quantize' }, at: 4 }, done('w1', 5),
    { type: 'toolCall', id: 'w2', name: 'websearch', input: { query: 'rounding' }, at: 6 },
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: budget.py\n+def over_budget():\n*** End Patch', path: 'budget.py' }, at: 7 }, done('p1', 7),
    { type: 'toolCall', id: 'p2', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Update File: report.py\n@@\n-a\n+b\n*** End Patch', path: 'report.py' }, at: 8 }, done('p2', 8),
  ]);
  const words = tools(items).map((it) => { const w = CT.callWords(it); return `${w.name}|${w.summary}`; });
  /* The listing and the search have no result yet: they still run, as Codex's page says of them. */
  assert.deepEqual(words, ['Read|report.py', 'Listing|files in no-such-folder-here', 'Searching|for total in src',
    'Searched the web|for python decimal quantize', 'Searching the web|for rounding', 'Created file|', 'Edited file|']);
  assert.equal(CT.callWords(tools(itemsOf([mcp('m1')]))[0]), null, 'an MCP call keeps its server and tool words');
});

test('a reasoning row is titled by its summary\'s own heading', () => {
  assert.equal(CT.reasoningTitle('**Writing the summary**\n\nThe file goes next to the project.'), 'Writing the summary');
  assert.equal(CT.reasoningTitle('No heading here.'), 'Thinking');
});

const TURN = [
  { type: 'userMessage', text: 'Add a budget check.', at: 1000 },
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'reasoning', delta: '**Reading the report code**', at: 1100 },
  { type: 'toolCall', id: 'u1', name: 'todowrite', input: { todos: [{ content: 'Read report.py', status: 'in_progress' }] }, at: 1200 }, done('u1', 1200),
  { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'python decimal quantize rounding half up' }, at: 1300 }, done('w1', 1400),
  shell('r1', 'cat report.py', [{ type: 'read', command: 'cat report.py', name: 'report.py', path: 'report.py' }], 1500), done('r1', 1600),
  { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: budget.py\n+x\n*** End Patch', path: 'budget.py' }, at: 1700 }, done('p1', 1800, 'budget.py'),
  { type: 'text', delta: 'Added budget.py.', at: 1900 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 127800 },
];

test('a turn a hook made go on keeps the reply before the hook\'s feedback out of its Worked for', () => {
  const items = itemsOf([
    { type: 'userMessage', text: 'Go', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', 'a', null, 2), done('c1', 3), { type: 'text', delta: 'Added budget.py.', at: 4 },
    { type: 'userMessage', text: 'Stop hook: run the tests.', synthetic: true, hook: true, at: 5 },
    shell('c2', 'b', null, 6), done('c2', 7), { type: 'text', delta: 'The check works.', at: 8 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9 },
  ]);
  const f = [...CT.workFolds(items).values()][0];
  const shown = items.filter((it) => it.kind === 'text' && !f.ids.includes(it.id)).map((it) => it.text);
  assert.deepEqual(shown, ['Added budget.py.', 'The check works.']);
  assert.equal(f.ids.length, 2, 'the two commands');
});

test('an ended turn folds its work under Worked for, its reply and what it proposes or changed left out', () => {
  const items = itemsOf(TURN);
  const folds = CT.workFolds(items);
  assert.equal(folds.size, 1);
  const f = folds.get(items.find((it) => it.kind === 'figures').turn);
  const names = f.ids.map((id) => items.find((it) => it.id === id).name);
  assert.deepEqual(names, ['websearch', 'shell', 'apply_patch'],
    "the calls; not your message, the reply or the figures, nor the reasoning summary and the plan update Codex's page does not draw");
  assert.equal(f.before, items.find((it) => it.name === 'websearch').id, 'the line stands over the first row it holds that is drawn');
  assert.equal(CT.workedWords(f).label, 'Worked for 2m 6s');
  const running = itemsOf(TURN.slice(0, -1));
  assert.equal(CT.workFolds(running).size, 0, 'a turn still running shows its rows');
  const plan = itemsOf([...TURN.slice(0, -2), { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:1', status: 'done', text: '1. x', at: 1850 }, ...TURN.slice(-2)]);
  const pf = [...CT.workFolds(plan).values()][0];
  assert.ok(!pf.ids.some((id) => plan.find((it) => it.id === id).kind === 'other'), 'a proposed plan stays out of the fold');
  const reviewed = itemsOf([...TURN.slice(0, -2), { type: 'other', kind: 'item/autoApprovalReview/completed', title: 'Command declined by auto-review: rm -rf build', id: 'rev:1', status: 'failed', detail: '{"action":"x"}', at: 1850 }, ...TURN.slice(-2)]);
  const rf = [...CT.workFolds(reviewed).values()][0];
  assert.equal(rf.denied, 1);
  assert.equal(CT.workedWords(rf).denied, '1 denied action');
  assert.ok(rf.ids.includes(reviewed.find((it) => it.kind === 'other').id), "automatic review's row folds into the turn's Worked for");
  assert.equal(CT.otherDetailShown(reviewed.find((it) => it.kind === 'other')), false, "automatic review's record is not shown");
  assert.equal(CT.otherDetailShown({ otherKind: 'warning' }), true);
});

test('calls next to each other are one group, named as Codex names what they did; a reasoning row or a plan update does not part them', () => {
  const items = itemsOf(TURN);
  const groups = CT.activityGroups(items);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, 'Edited a file, read files, searched the web');
  assert.deepEqual(groups[0].calls.map((id) => items.find((it) => it.id === id).name), ['websearch', 'shell', 'apply_patch']);
  assert.ok(groups[0].ids.includes(items.find((it) => it.name === 'todowrite').id) === false, 'a plan update before the first call is not in the group');
  const one = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, shell('c1', 'python3 x.py'), done('c1')]);
  assert.deepEqual(CT.activityGroups(one), [], 'one command stands by itself');
  const read = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, shell('r1', 'cat SKILL.md', [{ type: 'read', command: 'cat SKILL.md', name: 'SKILL.md', path: '/c/plugins/cache/openai-curated/work-plan/1.0.0/skills/maintain/SKILL.md' }]), done('r1'),
    { type: 'reasoning', delta: '**Next**', at: 4 }, { type: 'other', kind: 'reasoning', title: 'Raw reasoning', id: 'raw:1', status: 'done', text: 'raw', at: 4 }]);
  assert.deepEqual(CT.activityGroups(read), [], 'so does one read, a reasoning row after it held by nothing');
  assert.deepEqual(CT.callWords(tools(read)[0]), { name: 'Read', summary: 'Maintain skill', icon: 'tools' }, "a skill's definition is named by the skill, and drawn with the wrench");
  const mcpOnly = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, mcp('m1'), done('m1')]);
  assert.deepEqual(CT.activityGroups(mcpOnly), [], "one MCP call that has ended stands by itself too, live or reopened, as on Codex's page");
  const mixed = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, mcp('m1'), done('m1'), shell('c1', 'ls -la x', null, 3), done('c1', 4), shell('c2', 'git status', null, 5), done('c2', 6)]);
  assert.equal(CT.activityGroups(mixed)[0].label, 'Used Work Plan integration, ran commands');
  const raw = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, shell('c1', 'a'), done('c1'), { type: 'other', kind: 'reasoning', title: 'Raw reasoning', id: 'raw:1', status: 'done', text: 'x', at: 4 }, shell('c2', 'b', null, 5), done('c2', 6)]);
  assert.equal(CT.activityGroups(raw).length, 1, "raw reasoning does not part a group, as Codex's page shows none");
  const parted = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, shell('c1', 'a'), done('c1'), { type: 'text', delta: 'Next.', at: 4, phase: 'commentary' }, shell('c2', 'b', null, 5), done('c2', 6)]);
  assert.deepEqual(CT.activityGroups(parted), [], 'a reply between two commands leaves each by itself');
});

test('calls to one MCP tool one after another are one line with their count', () => {
  const items = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, mcp('m1'), done('m1'), mcp('m2', 'change_row', 4), done('m2', 5), mcp('m3', 'change_row', 6), done('m3', 7), mcp('m4', 'add_row', 8), done('m4', 9)]);
  const runs = CT.repeatRuns(items);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].label, 'Change a work plan row');
  assert.equal(runs[0].count, 3);
  assert.equal(runs[0].ids.length, 3);
  assert.equal(CT.activityGroups(items)[0].label, 'Used Work Plan integration');
});

test('the line between messages far apart in time and the time under a reply read as Codex\'s page writes them', () => {
  const now = new Date(2026, 11, 13, 22, 30).getTime();
  const parts = (d) => { const p = CT.dayParts(d.getTime(), now); return p.day + p.rest; };
  assert.equal(parts(new Date(2026, 11, 13, 9, 5)), 'Today 9:05 AM');
  assert.equal(parts(new Date(2026, 11, 12, 22, 10)), 'Yesterday 10:10 PM');
  assert.equal(parts(new Date(2026, 11, 9, 0, 1)), 'Wednesday 12:01 AM');
  assert.equal(parts(new Date(2026, 10, 10, 1, 45)), 'Tue, Nov 10 at 1:45 AM');
  assert.equal(parts(new Date(2025, 10, 10, 13, 45)), 'Nov 10, 2025 at 1:45 PM');
  assert.equal(CT.replyTime(new Date(2026, 11, 13, 5, 8).getTime(), now), '5:08 AM');
  assert.equal(CT.replyTime(new Date(2026, 10, 19, 18, 3).getTime(), now), 'Nov 19, 6:03 PM');
  const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
  const items = [
    { id: 'u1', kind: 'user', at: at(12, 22, 10) },
    { id: 'x1', kind: 'text', at: at(12, 22, 11) },
    { id: 'u2', kind: 'user', at: at(12, 22, 40) },
    { id: 'x2', kind: 'text', at: at(12, 22, 41) },
    { id: 'u3', kind: 'user', at: at(13, 9, 0) },
    { id: 'x3', kind: 'text', at: at(13, 9, 30) },
    { id: 'x4', kind: 'text', at: at(13, 9, 45) },
  ];
  const lines = CT.daySeparators(items, now);
  assert.deepEqual([...lines.keys()], ['u1', 'u3', 'x4'], 'the first message, one an hour after a reply, and a reply over ten minutes after the reply before it');
  assert.equal(lines.get('u1').day, 'Yesterday');
});

test('the page loads codex-timeline.js and its styles, and draws with it on a Codex page only', () => {
  const conv = { id: 'thr-1', engine: 'codex', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  const html = chat.panel.webview.html;
  chat.dispose();
  assert.match(html, /<link rel="stylesheet" href="[^"]*media\/codex-timeline\.css">/);
  assert.ok(html.indexOf('media/codex-timeline.js') > 0 && html.indexOf('media/codex-timeline.js') < html.indexOf('media/chat.js'), 'before chat.js');
  assert.match(PAGE, /const CT = AGENT === 'Codex' && window\.CodexTimeline \? window\.CodexTimeline\.create\(/);
  assert.match(PAGE, /if \(CT\) CT\.paintTool\(entry, item\);\n        break;/);
  assert.match(PAGE, /if \(CT\) CT\.paintTimeline\(\);/);
  assert.match(PAGE, /if \(CT\) CT\.paintOther\(entry, item\);/);
  assert.match(PAGE, /name: CT \? CT\.clockName\(e\.item\.name\) : e\.item\.name/);
  assert.match(PAGE, /ownFolds: \(\) => !!CT/);
  assert.match(COMPOSER, /placeFolds\(typeof deps\.ownFolds === 'function' && deps\.ownFolds\(\) \? \[\] : entries\);/, "the automatic review fold gives way to the turn's");
  assert.match(CSS, /^body\.cx-tl #log \.tl::before,\nbody\.cx-tl #log \.tl::after \{\n  display: none;/m);
  assert.match(CSS, /\.cx-work-out,\n\.cx-group-out,\n\.cx-rep-out \{\n  display: none !important;/);
});

test("a request's answers are laid out as on Codex's page: Deny, Allow once, and under its ⌄ Allow once and the request's own scoped answer, unnumbered", () => {
  const b = CT.requestButtons([{ id: 'accept', label: 'Allow once' }, { id: 'acceptWithExecpolicyAmendment', label: 'Allow similar commands' }, { id: 'decline', label: 'Deny' }, { id: 'cancel', label: 'Deny and stop the turn' }], { heading: 'Terminal' });
  assert.equal(b.allow.id, 'accept');
  assert.equal(b.deny.id, 'decline');
  assert.deepEqual(b.menu.map((c) => [c.key, c.label]), [[undefined, 'Allow once'], [undefined, 'Allow similar commands'], [undefined, 'Deny and stop the turn']], 'none of them numbered');
  const common = CT.requestButtons([{ id: 'allowOnce', label: 'Allow once' }, { id: 'allowSession', label: 'Allow in this project' }, { id: 'deny', label: 'Deny' }]);
  assert.deepEqual([common.allow.id, common.deny.id], ['allowOnce', 'deny']);
  assert.equal(CT.headedRequest({ heading: 'Internet access', title: 'Connect to the internet?', summary: 'network' }), true, 'a request headed by its heading and question draws no summary');
  assert.equal(CT.headedRequest({ heading: 'Terminal', title: 'Write the summary next to the project.', command: 'touch a' }), false, "a command's request shows its command");
});

test('a model change and a rerouted request are lines across the log with their tip', () => {
  assert.deepEqual(CT.dividerOf({ otherKind: 'modelChanged', title: 'Model changed from GPT-6.2 Sol to GPT-5.5.' }), { text: 'Model changed from GPT-6.2 Sol to GPT-5.5.', tip: CT.MODEL_CHANGE_TIP });
  assert.equal(CT.MODEL_CHANGE_TIP, 'Switching models mid-chat may affect response quality and compact context');
  assert.deepEqual(CT.dividerOf({ otherKind: 'model/rerouted', title: 'Your request was routed to GPT-5.2.', text: 'Heads up, your request was re-routed.' }),
    { text: 'Your request was routed to GPT-5.2.', tip: 'Heads up, your request was re-routed.' });
  assert.equal(CT.dividerOf({ otherKind: 'warning', title: 'x' }), null);
});

test('on a Codex page a waiting request takes the message box\'s place, and its keys are Codex\'s', () => {
  assert.match(PAGE, /if \(CT\) CT\.paintItem\(entry, item\);\n {4}const share = C\.subagentShare\(item\);/);
  assert.match(PAGE, /menuOpen: \(\) => !!menu/);
  assert.match(CSS, /body\.cx-tl\.cx-request-open #composer \{\n  display: none;/);
  assert.match(CSS, /body\.cx-tl \.cx-asking \.q-self,/, 'the line counting down to the agent answering by itself is not drawn');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action: 'decline', values: \{\} \}\);/, 'Skip answers with nothing');
  assert.match(SRC, /if \(entry\.cxDeny && !entry\.cxDeny\.hidden\) \{ e\.preventDefault\(\); entry\.cxDeny\.click\(\); return; \}/, 'Esc denies');
});

test("a plan's Open shows it in an editor tab, and Implement this plan? offers Codex's page's three answers", async () => {
  const H = require('../../src/host/codex-timeline');
  const opened = [];
  const fake = { workspace: { openTextDocument: async (o) => ({ ...o, uri: 'untitled:1' }) }, window: { showTextDocument: async (doc, o) => { opened.push([doc.language, doc.content, o.preview]); } } };
  assert.equal(await H.openPlan(fake, '# Dry-run\n1. Add a flag'), true);
  assert.deepEqual(opened, [['markdown', '# Dry-run\n1. Add a flag', true]]);
  assert.equal(await H.openPlan(fake, '  '), false, 'an empty plan opens nothing');
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /case 'openPlan':\n {8}codexTimeline\.openPlan\(this\.vscode, msg\.text\)\.catch\(\(err\) => this\.showError\(err\)\);/);
  assert.deepEqual(CT.IMPLEMENT_WORDS, { question: 'Implement this plan?', yes: 'Yes, implement this plan', no: 'No, and tell ChatGPT what to do differently', skip: 'Skip' },
    "the words of Codex's page, which names ChatGPT in the box");
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /yes\.addEventListener\('click', \(\) => yesOld\.click\(\)\);/, 'Yes answers through the question\'s own Yes');
  assert.match(SRC, /noOld\.click\(\);\n {8}const input = document\.getElementById\('input'\);/, 'the words go as the next message once the plan is declined');
  assert.match(CSS, /body\.cx-tl #implementAsk > \.implement-q,\nbody\.cx-tl #implementAsk > \.implement-yes,\nbody\.cx-tl #implementAsk > \.implement-no \{\n  display: none;/);
});

test("a sub-agent stopped once its parent's turn is over keeps its line's words, as Codex's page draws no line for that end", () => {
  const start = [{ type: 'userMessage', text: 'Go', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'subagent', childId: 'c1', title: 'Verify totals', status: 'running', at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 3 }];
  const childOf = (items) => items.find((it) => it.kind === 'subagent' && it.childId === 'c1');
  const quiet = childOf(itemsOf([...start, { type: 'subagent', childId: 'c1', title: '', status: 'stopped', noLine: true, at: 4 }]));
  assert.deepEqual([quiet.status, quiet.said, quiet.ended > 0, CT.childLine(quiet)], ['stopped', 'running', true, 'Verify totals started working']);
  const said = childOf(itemsOf([...start, { type: 'subagent', childId: 'c1', title: '', status: 'stopped', at: 4 }]));
  assert.deepEqual([said.status, said.said, CT.childLine(said)], ['stopped', 'stopped', 'Verify totals stopped'], 'an end Codex reports an item of says it');
});

test("a compaction, a sub-agent and what a Codex conversation left running are named in Codex's words", () => {
  assert.deepEqual(['running', 'completed', 'failed'].map((status) => CT.compactionWords({ status })), ['Compacting context', 'Context automatically compacted', 'Compaction interrupted']);
  assert.equal(CT.compactionWords({ status: 'completed', trigger: 'manual' }), 'Context compacted');
  assert.deepEqual(['running', 'done', 'failed', 'stopped'].map((status) => CT.childLine({ title: 'Verify totals', status })),
    ['Verify totals started working', 'Verify totals finished', 'Verify totals failed', 'Verify totals stopped']);
  assert.equal(CT.childLine({ status: 'done' }), 'Agent finished');
  const items = itemsOf([{ type: 'userMessage', text: 'Go', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, shell('c1', 'a', null, 2), done('c1', 3),
    { type: 'compaction', status: 'completed', trigger: 'auto', at: 4 }, { type: 'text', delta: 'Done.', at: 5 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }]);
  const compaction = items.find((it) => it.kind === 'compaction');
  if (compaction && compaction.turn != null) assert.ok([...CT.workFolds(items).values()][0].ids.includes(compaction.id), "a compaction folds into the turn's Worked for, as Codex's page lists it");
  assert.match(PAGE, /command: AGENT === 'Codex' \? 'background terminal' : 'background command'/);
  assert.match(PAGE, /if \(CT\) CT\.pillTip\(bgSum, PILL_TITLE\[dot\]\);/);
  const CMP = require('../../media/composer.js');
  const map = (o) => ({ shown: true, subagents: [], detached: [], background: [], runs: [], codexExec: [], wakeups: [], ...o });
  assert.equal(CMP.mapSummary(map({ background: [{}, {}] }), 'Codex'), '2 terminals');
  assert.equal(CMP.mapSummary(map({ background: [{}] })), '1 command', "the other agents' pill reads as before");
});

test("a review's prompt is drawn as the message of yours it answers, and a hook's feedback on the right with its label under it", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /entry\.el\.classList\.toggle\('cx-review-bubble', !!prompt\);/);
  assert.match(SRC, /const hook = String\(item\.label \|\| ''\) === 'Hook feedback';/);
  assert.match(CSS, /body\.cx-tl #log \.review-start\.cx-review-bubble > \.compaction-line,/, "the review's line gives way to its prompt");
  assert.match(CSS, /body\.cx-tl #log details\.aside\.cx-hook \{\n  padding: 6px 0;\n  text-align: right;/);
});

test("a file change's card numbers its lines from each hunk, by file, and highlights them in the file's language", () => {
  const items = itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 'p1', name: 'apply_patch', at: 2,
    input: { patchText: '*** Begin Patch\n*** Update File: report.py\n@@ -10,3 +10,4 @@\n a\n-b\n+c\n+d\n e\n*** Add File: budget.py\n+x\n+y\n*** End Patch' } }]);
  const files = CT.diffFiles(tools(items)[0].change);
  assert.deepEqual(files.map((f) => [f.name, f.added, f.removed, f.rows.map((r) => `${r.k}${r.n}`).join(' ')]),
    [['report.py', 2, 1, ' 10 -11 +11 +12  13'], ['budget.py', 2, 0, '+1 +2']], "an added or kept line has its new number, a removed one its old");
  assert.deepEqual(['src/budget.py', 'Makefile', 'a/b.tsx', 'x.unknown'].map(CT.langOf), ['python', 'makefile', 'typescript', '']);
});

test("View changes opens the turn's files in a tab titled as Codex's page heads its diff, each against what it was before the turn", async () => {
  const H = require('../../src/host/codex-timeline');
  const diff = ['diff --git a/r.py b/r.py', '--- a/r.py', '+++ b/r.py', '@@ -2,3 +2,4 @@', ' b', '-c', ' d', '+e', '+f',
    'diff --git a/n.py b/n.py', 'new file mode 100644', '--- /dev/null', '+++ b/n.py', '@@ -0,0 +1,2 @@', '+x', '+y'].join('\n');
  assert.deepEqual(H.parseDiff(diff).map((f) => [f.from, f.to, f.kind, f.hunks.length]), [['r.py', 'r.py', 'update', 1], ['n.py', 'n.py', 'add', 1]]);
  const disk = { '/w/r.py': 'a\nb\nd\ne\nf\ng', '/w/n.py': 'x\ny' };
  assert.deepEqual(H.changesOf(diff, '/w', (f) => (f in disk ? disk[f] : null)), [{ label: '/w/r.py', before: 'a\nb\nc\nd\ng', after: null }, { label: '/w/n.py', before: undefined, after: null }],
    'a file is shown on disk against what the diff undoes from it; one the turn added has no left side');
  assert.deepEqual(H.changesOf(diff, '/w', (f) => (f === '/w/r.py' ? 'changed\nsince' : disk[f]))[0], { label: '/w/r.py', before: 'b\nc\nd', after: 'b\nd\ne\nf' },
    "once the file changed since, both sides are the diff's own lines");
  const calls = [];
  const providers = [];
  const fake = {
    Uri: { file: (p) => ({ scheme: 'file', path: p }), from: (o) => ({ ...o }) },
    workspace: { registerTextDocumentContentProvider: (scheme, p) => { providers.push([scheme, p]); return { dispose() {} }; } },
    commands: { executeCommand: async (...a) => { calls.push(a); } },
  };
  assert.equal(await H.openChanges(fake, { diff: 'diff --git a/gone.py b/gone.py\ndeleted file mode 100644\n--- a/gone.py\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-z', cwd: '/w' }), true);
  assert.equal(calls[0][0], 'vscode.changes');
  assert.equal(calls[0][1], '1 file changed +0 -1', "titled with the files and the lines added and removed, as Codex's page heads its diff");
  const native = require('../../../src/engines/codex/native.js');
  const O = require('../../media/agent-own.js');
  const card = O.changesCard({ files: native.diffFiles(diff) }, true);
  assert.deepEqual([H.diffTitle(diff), card.added, card.removed, card.rows.length], ['2 files changed +4 -1', 4, 1, 2], "the title's figures are the change card's, from the same diff");
  assert.equal(H.diffTitle('diff --git a/x b/x\nold mode 100644\nnew mode 100755'), '1 file changed', 'no lines, no figures');
  const [[label, left, right]] = calls[0][2];
  assert.deepEqual([label.path, left.scheme, left.path, right], ['/w/gone.py', H.SCHEME, '/w/gone.py', undefined], 'a deleted file has no right side, and its left is named as the file itself');
  assert.equal(providers[0][1].provideTextDocumentContent(left), 'z', "the left side's text is served from the diff");
  assert.equal(await H.openChanges(fake, { diff: '', cwd: '/w' }), false, 'nothing to show opens nothing');
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /case 'openChanges': \{\n {8}const item = this\.state\.items\.find\(\(it\) => it\.id === String\(msg\.itemId \|\| ''\) && it\.kind === 'other'\);/);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'openChanges', itemId: entry\.item\.id \}\);\n {6}\}, true\);/, 'View changes is caught before the card opens its own diff');
});

test("the rows a Codex page draws in Codex's words have their tips drawn over the page, not the browser's", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /function tip\(node, text\) \{\n {6}if \(!node\) return;\n {6}node\.removeAttribute\('title'\);/);
  assert.ok((SRC.match(/tip\(entry\.head, entry\.head\.getAttribute\('title'\)/g) || []).length >= 2, "a call's row and an other row move their tips");
  assert.match(SRC, /document\.addEventListener\('mouseover', \(e\) => \{/);
  assert.match(CSS, /\.cx-tip \{\n  position: fixed;/);
  assert.match(PAGE, /parentBar\.querySelector\('\.parent-title'\)\.textContent = p\.title \|\| '';\n {4}if \(CT\) CT\.paintParent\(parentBar, p\);/, "a sub-agent's tab heads its log with its own name, as Codex's page");
});

test("Codex's page draws no plan update and no reasoning summary, but the one a running turn is on", () => {
  const ended = itemsOf(TURN);
  const reasoning = ended.find((it) => it.kind === 'reasoning');
  const plan = ended.find((it) => it.name === 'todowrite');
  assert.equal(CT.liveReasoning(ended), '', 'an ended turn is on no summary');
  assert.deepEqual([CT.unshown(reasoning), CT.unshown(plan)], [true, true], 'neither is drawn');
  assert.equal(CT.unshown(ended.find((it) => it.name === 'websearch')), false, 'a call is');
  const thinking = itemsOf(TURN.slice(0, 5));
  const live = CT.liveReasoning(thinking);
  assert.equal(live, thinking.find((it) => it.kind === 'reasoning').id, "the summary a running turn is on, a plan update after it not counted");
  assert.equal(CT.unshown(thinking.find((it) => it.kind === 'reasoning'), live), false, "which stays, its heading the working line's words");
  assert.equal(CT.liveReasoning(itemsOf(TURN.slice(0, 6))), '', 'once a call comes after it, it is done');
  const quiet = itemsOf([{ type: 'userMessage', text: 'Hi', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'reasoning', delta: '**Greeting**', at: 2 },
    { type: 'toolCall', id: 'u1', name: 'todowrite', input: { todos: [{ content: 'Say hello', status: 'completed' }] }, at: 3 }, done('u1', 3),
    { type: 'text', delta: 'Hello.', at: 4 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5 }]);
  assert.equal(CT.workFolds(quiet).size, 0, "a turn whose only work Codex's page does not draw has no Worked for line");
  assert.match(CSS, /body\.cx-tl #log \.cx-unshown \{\n  display: none !important;/);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /mark\(e\.el, 'cx-unshown', unshown\(e\.item, kept\)\);/, 'the page hides them');
});

test("a call still running alone is a group of one headed by its own words, folded, and once done it stands by itself, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const web = { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'march grocery prices' }, at: 2 };
  const edit = { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Update File: a.py\n@@\n-a\n+b\n*** End Patch' }, at: 2 };
  const read = shell('r1', 'cat report.py', [{ type: 'read', command: 'cat report.py', name: 'report.py', path: 'report.py' }]);
  const search = shell('s1', 'rg total', [{ type: 'search', command: 'rg total', query: 'total' }]);
  const list = shell('l1', 'ls src', [{ type: 'listFiles', command: 'ls src', path: 'src' }]);
  const running = (ev) => CT.activityGroups(itemsOf([start, ev])).map((g) => [g.label, g.calls.length, g.single, g.running]);
  assert.deepEqual(running(mcp('m1')), [['Change a work plan row', 1, true, true]], "an MCP call running alone is a group named by its tool's words");
  assert.deepEqual(running({ ...mcp('m1'), mcp: { server: 'ledger', tool: 'get_totals', serverTitle: 'Ledger', toolTitle: 'Get totals', invoking: 'Reading the ledger' } }),
    [['Reading the ledger', 1, true, true]], 'what the tool says it is doing comes first, as its row says it');
  assert.deepEqual(running(web), [['Searching the web for march grocery prices', 1, true, true]]);
  assert.deepEqual(running(edit), [['Editing files', 1, true, true]]);
  assert.deepEqual([read, search, list].map((ev) => running(ev)[0][0]), ['Reading report.py', 'Searching for total', 'Listing files in src folder'],
    'a command that reads, searches or lists says so while it runs');
  assert.deepEqual(running(shell('c1', 'sleep 5')), [], "a command running alone stays its own row, which heads its group on Codex's page");
  assert.deepEqual([mcp('m1'), web, edit, read].map((ev) => CT.activityGroups(itemsOf([start, ev, done(ev.id)])).length), [0, 0, 0, 0], 'once done, each stands by itself');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /r\.open = groupOpen\.has\(g\.key\) \? groupOpen\.get\(g\.key\) : false;/, 'a group starts folded, one running too');
  assert.match(CSS, /body\.cx-tl #log \.tool\.cx-mcp \.tool-name \{\n  display: none;/, 'an MCP call by itself is named by its tool, as in a group');
});

/* The first element under `node` (or `node` itself) whose class matches `re`. */
function findIn(node, re) {
  if (!node) return undefined;
  if (re.test(node.className || '')) return node;
  for (const c of node.children || []) { const f = findIn(c, re); if (f) return f; }
  return undefined;
}
/* A small stand-in for the elements the page draws: children, classes, attributes and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '',
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}

test("any other tool still running alone is a group of one headed by the words its row says, folded, and once done it stands by itself, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const call = { type: 'toolCall', id: 'd1', name: 'lookup_order', input: { order: '1042' }, at: 2 };
  const running = itemsOf([start, call]);
  assert.deepEqual(CT.activityGroups(running).map((g) => [g.calls.length, g.single, g.running, g.ownWords]), [[1, true, true, true]],
    "a call of a tool Codex's page has no words of its own for is a group of one while it runs");
  assert.deepEqual(CT.activityGroups(itemsOf([start, call, done('d1')])), [], 'once done it stands by itself');
  const image = { type: 'toolCall', id: 'v1', name: 'read', input: { path: 'chart.png' }, at: 2 };
  const child = { type: 'toolCall', id: 'a1', name: 'task', input: { description: 'Verify totals', prompt: 'Verify totals' }, at: 2 };
  assert.deepEqual([image, child].map((ev) => CT.activityGroups(itemsOf([start, ev])).length), [0, 0],
    "a look at an image and a sub-agent's call stand by themselves while they run, as Codex's page never groups them");

  /* The page: the group's line says what the call's row says, as chat.js drew it, and holds the row folded. */
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const row = { el: el('div', 'tool'), head: el('div', 'head'), name: el('span', 'tool-name', 'lookup_order'), summary: el('span', 'tool-summary', '1042'), dir: el('span', 'dir') };
  row.dir.hidden = true;
  row.head.append(row.name, row.summary, row.dir);
  row.el.append(row.head);
  log.append(row.el);
  const toolRow = tools(running)[0];
  row.item = toolRow;
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [row], head: () => null, now: () => 5000 });
  page.paintTool(row, toolRow);
  page.paintTimeline();
  const line = () => log.children.find((c) => /\bcx-group-line\b/.test(c.className));
  assert.ok(line(), 'a line heads the call');
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['Lookup order', ''], "the row says the tool's name in Codex's words, and nothing after it");
  assert.equal(findIn(line(), /\bcx-line-label\b/).textContent, 'Lookup order', "the line says the row's words");
  assert.equal(line().getAttribute('aria-expanded'), 'false', 'and starts folded');
  assert.ok(row.el.classList.contains('cx-group-out'), 'the row is folded under it');
  row.item = tools(itemsOf([start, call, done('d1')]))[0];
  page.paintTimeline();
  assert.equal(line(), undefined, 'once the call is done its line goes');
  assert.ok(!row.el.classList.contains('cx-group-out'), 'and the row stands by itself');
});

test("calls group as on Codex's page with its default detail: a lone command stands by itself, one change to several files does not", () => {
  const patch = (id, files, at) => ({ type: 'toolCall', id, name: 'apply_patch', at,
    input: { patchText: `*** Begin Patch\n${files.map((f) => `*** Update File: ${f}\n@@\n-a\n+b`).join('\n')}\n*** End Patch` } });
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  assert.deepEqual(CT.activityGroups(itemsOf([start, shell('c1', 'sleep 5')])), [], 'a lone command still running is its own row');
  assert.deepEqual(CT.activityGroups(itemsOf([start, shell('c1', 'sleep 5'), done('c1')])), [], 'and so it stays once done');
  assert.deepEqual(CT.activityGroups(itemsOf([start, patch('p1', ['a.py'], 2), done('p1', 3)])), [], 'a change to one file stands by itself');
  const both = CT.activityGroups(itemsOf([start, patch('p1', ['a.py', 'b.py'], 2), done('p1', 3)]));
  assert.deepEqual(both.map((g) => [g.label, g.calls.length]), [['Edited files', 1]], 'a change to two files is a group of one, which says it edited files');
  const twice = CT.activityGroups(itemsOf([start, patch('p1', ['a.py'], 2), done('p1', 3), patch('p2', ['a.py'], 4), done('p2', 5)]));
  assert.equal(twice[0].label, 'Edited a file', "two changes to one file edited a file: Codex's page counts files, not changes");
  assert.deepEqual([...CT.patchFiles({ input: { patchText: '*** Add File: n.py\n+x\n*** Delete File: o.py\n*** Update File: n.py' } })], ['n.py', 'o.py']);
  const applying = itemsOf([start, patch('p1', ['a.py'], 2)]);
  assert.equal(CT.runningLabel(tools(applying)[0]), 'Editing files', "while a change applies, its line says Editing files");
  assert.deepEqual(CT.callWords(tools(applying)[0]), { name: 'Editing', summary: 'a.py', icon: 'edit', link: { text: 'a.py', path: 'a.py', tip: 'a.py', line: 1 } },
    'and its row what it does to which file, its link opening it at the first line it changed');
});

test("an MCP server's form is laid out as Codex's page lays it out: its words with a ×, then Cancel, Deny and Accept", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  const schema = { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] };
  const ask = (ev) => itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', schema, ...ev }]).find((it) => it.kind === 'question');
  const q = ask({ message: 'ledger: Which currency?', server: 'ledger' });
  assert.equal(q.server, 'ledger', 'the view model keeps the server the engine names');
  assert.deepEqual(CT.mcpForm(q), { server: 'ledger', name: 'ledger', message: 'Which currency?', cancel: false }, "the server's words head it, without its name in front");
  assert.deepEqual(CT.mcpForm(ask({ message: 'ledger: ', server: 'ledger' })), { server: 'ledger', name: 'ledger', message: '', cancel: true }, 'without words, Cancel is among its buttons');
  assert.equal(CT.mcpForm(ask({ message: 'Pick one' })), null, "Codex's own question is no MCP form");
  assert.equal(CT.mcpForm(ask({ message: 'ledger: Allow?', server: 'ledger', approval: {} })), null, "nor is Codex asking to approve an MCP tool's call");
  const f = CT.mcpForm(q);
  assert.deepEqual(CT.formWords(f), { title: 'Which currency?', line: 'ledger requests information', result: '' });
  assert.equal(CT.formWords(CT.mcpForm(ask({ message: 'ledger:', server: 'ledger' }))).title, 'ledger requests information');
  assert.deepEqual(['answered', 'dismissed', 'dismissed', 'dismissed', 'answered'].map((decision, i) => CT.formWords(f, { decision, action: ['accept', 'decline', 'cancel', '', ''][i] })),
    [['Accepted'], ['Declined'], ['Cancelled'], ['Completed'], ['Accepted']].map(([result]) => ({ title: 'Which currency?', line: 'ledger requested information', result })),
    "once answered its row names the server that asked, and opened, its words and how it was answered, Completed when nothing says how");
  assert.equal(CT.mcpForm(ask({ message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books' })).name, 'Ledger Books',
    "a server is named by the title it gives itself, as Codex's page names it");
  const answered = (action) => itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', schema, message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books' },
    { type: 'questionSettled', requestId: 'q1', action }]).find((it) => it.kind === 'question');
  assert.deepEqual(['accept', 'decline', 'cancel'].map((a) => { const it = answered(a); return [it.decision, it.action, it.serverTitle]; }),
    [['answered', 'accept', 'Ledger Books'], ['dismissed', 'decline', 'Ledger Books'], ['dismissed', 'cancel', 'Ledger Books']],
    'the view model keeps how the form was answered, and the title the server gives itself');
  assert.deepEqual(['decline', 'cancel'].map((a) => CT.formWords(CT.mcpForm(answered(a)), { decision: answered(a).decision, action: answered(a).action }).result), ['Declined', 'Cancelled'],
    'so a form answered by a page drawn since says Declined or Cancelled, not Completed');
  assert.equal(ask({ message: 'ledger: x', server: 'ledger', settled: 'decline' }).action, 'decline', 'one that comes already answered keeps how');
  assert.match(SRC, /entry\.el\.classList\.toggle\('cx-form-done', done\);/, 'answered, the form is its row alone');
  assert.match(CSS, /body\.cx-tl #log \.question\.cx-form-done > :not\(\.cx-form-row\):not\(\.cx-form-qa\) \{\n  display: none !important;/);
  assert.match(SRC, /entry\.actions\.replaceChildren\(entry\.cancel, entry\.cxFormDeny, entry\.submit\);/, 'Cancel, Deny, Accept, in that order');
  assert.match(SRC, /entry\.submit\.replaceChildren\(el\('span', 'cx-req-label', 'Accept'\), key\('⏎'\)\);/, "Accept is chat.js's own Submit, which sends the answers");
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action, values: \{\} \}\);/, 'Deny and the × send nothing in it');
  assert.match(SRC, /answerForm\(entry, e\.key === 'Escape' \? 'cancel' : 'accept'\);/, 'Esc cancels and Enter accepts');
  assert.match(SRC, /if \(form\) \{ paintForm\(entry, item, form, open\); return; \}/, 'and it has no Skip');
});

test("a command still running once its turn was stopped ends its card as Codex's page ends it: No output, then Background terminal status unknown; once it ends, as chat.js ends it", () => {
  const mk = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let evs = [{ type: 'userMessage', text: 'Sleep.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', "/bin/bash -lc 'sleep 120; echo late'", [{ type: 'unknown', command: 'sleep 120; echo late' }], 2),
    /* Codex runs it on as a background terminal past the turn's end. */
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 120; echo late', status: 'running', at: 3 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5 }];
  const f = fakeLog(() => itemsOf(evs), { now: () => 50 });
  f.entries();
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  /* The card chat.js draws: its output box, and the line under it, a tick and its words. */
  row.outBox = mk('div', 'tool-row tool-out');
  row.outBox.hidden = true;
  row.outPre = mk('pre');
  row.outBox.append(row.outPre);
  const tick = mk('span', 'codicon codicon-check');
  row.endWords = mk('span', '', '');
  row.endLine = mk('div', 'tool-end');
  row.endLine.append(tick, row.endWords);
  row.endLine.hidden = true;
  row.el.append(row.outBox, row.endLine);
  f.paint();
  assert.equal(row.item.state, 'running', 'Codex has not said it ended');
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['Background terminal status unknown', ''], 'its row, as it was');
  assert.deepEqual([row.outBox.hidden, row.outBox.classList.contains('no-output'), row.outPre.textContent], [false, true, 'No output'], 'its card: No output');
  assert.deepEqual([row.endLine.hidden, tick.hidden, row.endWords.textContent, row.endLine.classList.contains('cx-unknown')], [false, true, 'Background terminal status unknown', true],
    'and under it, Background terminal status unknown, with no tick');
  /* Codex says it ended: the card ends as chat.js ends it. */
  evs = [...evs, done('c1', 130, 'late')];
  row.endWords.textContent = 'Success';
  tick.hidden = false;
  f.paint();
  assert.deepEqual([row.endLine.classList.contains('cx-unknown'), row.endWords.textContent, tick.hidden], [false, 'Success', false]);
  assert.equal(CT.UNKNOWN_END, 'Background terminal status unknown');
  assert.match(CSS, /body\.cx-tl #log \.tool-end\.cx-unknown \{\n  justify-content: flex-start;\n  padding: 2px 10px 4px;\n  border-top: 0;/, 'on the left, as Codex\'s page writes it');
  assert.match(CSS, /body\.cx-tl #log \.tool-out\.no-output pre \{\n  font-family: var\(--vscode-editor-font-family, monospace\);\n  font-weight: 500;/, "No output in the card's own type");
});

test("a question Codex asked, once answered, is one folded row of the turn's work, Asked N questions, and opened each question with its answer or No answer provided, as Codex's page draws it", () => {
  const mk = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const Q = 'Which colour should the chart use?';
  const schema = { type: 'object', properties: { color: { type: 'string', title: 'Colour', description: Q, oneOf: [{ const: 'Red', title: 'Red' }, { const: 'Blue', title: 'Blue' }] } }, required: ['color'] };
  const asked = (more) => itemsOf([{ type: 'userMessage', text: 'Draw.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'question', requestId: 'q1', schema, message: Q, at: 2 }, ...more])
    .find((it) => it.kind === 'question');
  const skipped = asked([{ type: 'questionSettled', requestId: 'q1', action: 'decline' }]);
  assert.deepEqual(CT.askedAnswers(skipped, null), [{ question: Q, answer: null }], 'skipped: no answer');
  assert.deepEqual(CT.askedAnswers({ ...skipped, decision: 'answered' }, { color: 'Blue' }), [{ question: Q, answer: 'Blue' }], 'answered: the option picked');
  assert.deepEqual(CT.askedAnswers({ ...skipped, decision: 'answered' }, null), [{ question: Q, answer: undefined }], 'answered with answers not known: the question alone');
  assert.deepEqual([CT.askedWords(1), CT.askedWords(2), CT.NO_ANSWER], ['Asked 1 question', 'Asked 2 questions', 'No answer provided']);
  /* The page: chat.js's card of the skipped question. */
  const page = CT.create({ el: mk, icon: (n) => mk('span', `codicon codicon-${n}`), entries: () => [], head: () => null, now: () => 50 });
  const entry = { el: mk('div', 'question settled tl decision-dismissed'), cancel: mk('button'), actions: mk('div'), submit: mk('button'), values: () => ({}) };
  entry.el.append(mk('div', 'perm-title', Q), entry.actions);
  entry.item = skipped;
  page.paintRequest(entry, skipped);
  const line = findIn(entry.el, /\bcx-asked-row\b/);
  const qa = findIn(entry.el, /\bcx-asked-qa\b/);
  assert.ok(entry.el.classList.contains('cx-asked'), "chat.js's card put away under the row");
  assert.deepEqual([findIn(line, /cx-line-label/).textContent, line.getAttribute('aria-expanded'), qa.hidden], ['Asked 1 question', 'false', true], 'one folded row');
  line.listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual([line.getAttribute('aria-expanded'), qa.hidden], ['true', false], 'opened');
  const pair = qa.children[0];
  assert.deepEqual(pair.children.map((c) => [c.className, c.textContent]), [['cx-asked-q', Q], ['cx-asked-a cx-asked-none', 'No answer provided']], 'the question, and No answer provided');
  /* Answered through its form: the option picked. */
  const answered = { ...skipped, decision: 'answered', action: 'accept' };
  const two = { el: mk('div', 'question'), cancel: mk('button'), actions: mk('div'), submit: mk('button'), values: () => ({ color: 'Blue' }), answerText: 'Colour: Blue', item: answered };
  page.paintRequest(two, answered);
  findIn(two.el, /\bcx-asked-row\b/).listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual(findIn(two.el, /\bcx-asked-qa\b/).children[0].children.map((c) => [c.className, c.textContent]), [['cx-asked-q', Q], ['cx-asked-a', 'Blue']]);
  /* Reopened, answered before with answers its history does not give: the question alone, not No answer provided. */
  const again = { el: mk('div', 'question'), cancel: mk('button'), actions: mk('div'), submit: mk('button'), values: () => ({}), item: answered };
  page.paintRequest(again, answered);
  findIn(again.el, /\bcx-asked-row\b/).listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual(findIn(again.el, /\bcx-asked-qa\b/).children[0].children.map((c) => [c.className, c.textContent]), [['cx-asked-q', Q]]);
  /* While it waits, no row. */
  const open = { el: mk('div', 'question'), cancel: mk('button'), actions: mk('div'), submit: mk('button'), values: () => ({}), item: asked([]) };
  page.paintRequest(open, open.item);
  assert.equal(findIn(open.el, /\bcx-asked-row\b/), undefined);
  assert.match(CSS, /body\.cx-tl #log \.question\.cx-asked > :not\(\.cx-asked-row\):not\(\.cx-asked-qa\) \{\n  display: none !important;/);
  assert.match(CSS, /\.cx-asked-q,\n\.cx-asked-a\.cx-asked-none \{\n  color: color-mix\(in srgb, var\(--vscode-foreground\) 65%, transparent\);/, 'the question and No answer provided at 65%');
});

test("while an MCP server's form waits, the call that asked for it is drawn neither in a group nor as a row, and once the form is answered it is, as Codex's page shows it", () => {
  const schema = { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] };
  const call = { type: 'toolCall', id: 'm1', name: 'ledger_import_statement', input: { file: 'march.csv' }, at: 2,
    mcp: { server: 'ledger', tool: 'import_statement', serverTitle: 'Ledger Books', toolTitle: 'Import statement' } };
  const form = { type: 'question', requestId: 'q1', schema, message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books', at: 3 };
  let evs = [{ type: 'userMessage', text: 'Import march.csv.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, call, form];
  const state = () => vm.reduceAll(evs, codex(), 1000);
  const id = tools(state().items)[0].id;
  assert.deepEqual([...CT.heldCalls(state().items)], [id], 'the call the form waits on');
  const f = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => 10 });
  f.paint();
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  assert.equal(f.line(/\bcx-group-line\b/), undefined, 'no group line for it');
  assert.ok(row.el.classList.contains('cx-unshown'), 'nor its row');
  evs = [...evs, { type: 'questionSettled', requestId: 'q1', action: 'decline' }];
  assert.equal(CT.heldCalls(state().items).size, 0, 'answered, nothing waits');
  f.paint();
  assert.ok(!row.el.classList.contains('cx-unshown'), 'the call is drawn again');
  evs = [...evs, { type: 'toolResult', id: 'm1', content: 'declined', isError: false, at: 5 }];
  f.paint();
  assert.ok(!row.el.classList.contains('cx-unshown') && !row.el.classList.contains('cx-group-out'), 'done, a row of its own');
  /* Only the call that waits: not another server's, nor one done. */
  const other = itemsOf([{ type: 'turnStart', turnId: 't1', at: 1 }, { ...call, mcp: { ...call.mcp, server: 'books' } }, form]);
  assert.equal(CT.heldCalls(other).size, 0, "another server's call is drawn");
  const ended = itemsOf([{ type: 'turnStart', turnId: 't1', at: 1 }, call, { type: 'toolResult', id: 'm1', content: 'ok', isError: false, at: 2 }, form]);
  assert.equal(CT.heldCalls(ended).size, 0, 'and a call done is drawn');
});

test("a sub-agent's page is headed by the name of its agent path, as Codex's page heads it", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(PAGE, /if \(CT\) CT\.paintParent\(parentBar, p\);/, 'the page hands the parent line its parent, with the sub-agent\'s own name');
  assert.match(SRC, /const own = parentOwn \|\| \(h && typeof h\.title === 'string' \? h\.title\.trim\(\) : ''\);/, 'that name first, else the title');
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /\.\.\.\(own \? \{ agentName: own \} : \{\}\) \} : null;/, 'the host passes it on from the conversation\'s parent()');
});

test("each call's row has the icon Codex's page draws before it, or none where it draws none", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const icons = (evs) => tools(itemsOf([start, ...evs])).map((it) => CT.rowIcon(it));
  const cmd = (id, line, actions) => shell(id, line, actions);
  assert.deepEqual(icons([cmd('c1', 'python3 x.py'), done('c1'), cmd('c2', 'sleep 5')]), ['terminal', 'terminal'], 'a command, run or running, has the terminal');
  assert.deepEqual(icons([cmd('c1', 'curl -s https://example.com/prices'), done('c1'), cmd('c2', 'curl http://localhost:8080/x'), done('c2'), cmd('c3', 'curl -X POST https://example.com/x'), done('c3')]),
    ['globe', 'terminal', 'terminal'], 'a command that fetches a page from the web with curl has the globe; one of this machine or one that sends does not');
  const read = (id, p) => cmd(id, `cat ${p}`, [{ type: 'read', command: `cat ${p}`, name: p.split('/').pop(), path: p }]);
  assert.deepEqual(icons([read('r1', 'report.py'), done('r1'), read('r2', '/c/.codex/skills/maintain/SKILL.md'), done('r2'), read('r3', '/c/.codex/skills/.system/internal-knowledge/SKILL.md'), done('r3'),
    cmd('s1', 'rg total', [{ type: 'search', command: 'rg total', query: 'total' }]), done('s1'), cmd('l1', 'ls src', [{ type: 'listFiles', command: 'ls src', path: 'src' }]), done('l1'),
    cmd('m1', 'rg x; cat a.py', [{ type: 'search', command: 'rg x', query: 'x' }, { type: 'read', command: 'cat a.py', name: 'a.py', path: 'a.py' }]), done('m1')]),
  ['book', 'tools', 'library', 'search', 'folder', 'search'], "a read has the open book, a skill's definition the wrench, a search the magnifier, a listing the folder; one of several things, its first's");
  const items = itemsOf([start, cmd('c1', 'sleep 30'), { type: 'turnEnd', turnId: 't', reason: 'aborted', at: 9 }]);
  assert.equal(CT.rowIcon(tools(items)[0]), 'debug-stop', 'a command stopped part way has the stop');
  assert.deepEqual(icons([{ type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'x' }, at: 2 }, done('w1'),
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: a.py\n+x\n*** End Patch' }, at: 3 }, done('p1'),
    mcp('m1'), done('m1'), { type: 'toolCall', id: 'v1', name: 'read', input: { path: 'chart.png' }, at: 4 }, done('v1'),
    { type: 'toolCall', id: 'a1', name: 'task', input: { description: 'Verify totals', prompt: 'Verify totals' }, at: 5 }, done('a1')]),
  ['search', 'edit', 'extensions', CT.PHOTOS, 'hubot'], "a web search, a file change, an MCP call, a look at an image and a sub-agent's call");
  assert.deepEqual(icons([{ type: 'toolCall', id: 'd1', name: 'lookup_order', input: { order: '1042' }, at: 2 }, done('d1'),
    { type: 'toolCall', id: 'z1', name: 'sleep', input: { durationMs: 6000 }, at: 3 }, done('z1'),
    { type: 'toolCall', id: 'i1', name: 'imageGeneration', input: { prompt: 'a chart' }, at: 4 }, done('i1')]),
  ['', '', ''], "no icon for any other tool's call, a sleep, or an image Codex made, which Codex's page draws as the image alone");
  const failed = itemsOf([start, { type: 'toolCall', id: 'i1', name: 'imageGeneration', input: { prompt: 'a chart' }, at: 2 }, { type: 'toolResult', id: 'i1', content: 'Image generation failed', isError: true, at: 3 }]);
  assert.equal(CT.rowIcon(tools(failed)[0]), CT.PHOTOS, 'one it could not make says so beside the picture');
});

test("a group's line has the icon Codex's page heads it with: the call running last while it runs, then the first of the kind its line names first", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const head = (evs) => { const items = itemsOf([start, ...evs]); const g = CT.activityGroups(items)[0]; return g ? CT.groupIcon(g.calls.map((id) => items.find((it) => it.id === id))) : null; };
  assert.equal(head(TURN.slice(1, -1)), 'edit', '"Edited a file, read files, searched the web" has the pencil, not the web search that came first');
  assert.equal(head([shell('c1', 'ls'), done('c1'), mcp('m1', 'change_row', 3), done('m1', 4), shell('c2', 'git status', null, 5), done('c2', 6)]), 'extensions', '"Used Work Plan integration, ran commands" has the MCP grid');
  const skill = shell('r1', 'cat SKILL.md', [{ type: 'read', command: 'cat SKILL.md', name: 'SKILL.md', path: '/c/.codex/skills/maintain/SKILL.md' }]);
  assert.equal(head([shell('c1', 'ls'), done('c1'), skill, done('r1', 4)]), 'tools', 'a skill loaded comes before a command');
  assert.equal(head([shell('c1', 'ls'), done('c1'), mcp('m1', 'change_row', 3)]), 'extensions', 'while the MCP call after the command runs, its icon');
  assert.equal(head([mcp('m1'), done('m1'), shell('c1', 'sleep 9', null, 4)]), 'terminal', 'and while a command runs after it, the terminal');
  assert.equal(head([{ type: 'toolCall', id: 'd1', name: 'lookup_order', input: { order: '1042' }, at: 2 }]), '', 'another tool running alone heads its line without an icon');
  assert.equal(head([{ type: 'toolCall', id: 'd1', name: 'lookup_order', input: {}, at: 2 }, done('d1'), shell('c1', 'ls', null, 4), done('c1', 5)]), 'terminal', "another tool comes last among the kinds");
});

test("Codex's page leaves a sleep out of its log: no row, the calls either side of it one group under the turn's Worked for, and none over a turn that only slept", () => {
  const start = { type: 'turnStart', turnId: 't1', at: 1 };
  const web = (id, q, at) => [{ type: 'toolCall', id, name: 'websearch', input: { query: q }, at }, done(id, at + 1)];
  const sleepCall = (id, at, ms = 8000) => [{ type: 'toolCall', id, name: 'sleep', input: { durationMs: ms }, at }, done(id, at + ms)];
  const turn = [{ type: 'userMessage', text: 'Check twice.', at: 1 }, start, ...web('w1', 'march', 2), ...sleepCall('z1', 4), ...web('w2', 'april', 9000), { type: 'text', delta: 'Prices rose.', at: 9100 }];
  const ended = itemsOf([...turn, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9200 }]);
  const z = ended.find((it) => it.name === 'sleep');
  assert.equal(CT.groupRole(z), 'skip');
  assert.equal(CT.unshown(z), true, 'no row');
  const groups = CT.activityGroups(ended);
  assert.deepEqual(groups.map((g) => [g.label, g.calls.length]), [['Searched the web', 2]], 'the two searches are one group');
  assert.ok(groups[0].ids.includes(z.id), 'which holds the sleep out of sight');
  const fold = [...CT.workFolds(ended).values()][0];
  assert.ok(fold && fold.ids.includes(groups[0].calls[0]) && !fold.ids.includes(z.id), "the turn's Worked for holds the searches, not the sleep");
  const slept = itemsOf([{ type: 'userMessage', text: 'Wait.', at: 1 }, start, ...sleepCall('z1', 2, 4000), { type: 'text', delta: 'Waited.', at: 4100 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4200 }]);
  assert.equal(CT.workFolds(slept).size, 0, 'a turn that only slept has no Worked for, as nothing of it is drawn');
  const stopped = itemsOf([...turn.slice(0, 5), { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5000 }]);
  assert.equal(CT.workFolds(stopped).size, 0, "a turn stopped while it slept has none either, as Codex's page draws none over a stopped turn");
  const plain = itemsOf([...turn.filter((ev) => ev.id !== 'z1' && !(ev.type === 'toolResult' && ev.id === 'z1')), { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 9200 }]);
  assert.equal(CT.workFolds(plain).size, 1, 'and a turn without a sleep has one');
  const thinking = itemsOf([{ type: 'userMessage', text: 'Wait.', at: 1 }, start, { type: 'reasoning', delta: '**Waiting for the build**', at: 2 }, { type: 'toolCall', id: 'z1', name: 'sleep', input: { durationMs: 8000 }, at: 3 }]);
  assert.equal(CT.liveReasoning(thinking), thinking.find((it) => it.kind === 'reasoning').id, "while it sleeps, the reasoning before it is still the working line's words");
});

test("the lines of the log draw those icons, none where there is none, and a running line's words shimmer as on Codex's page", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const rowOf = (item, name, summary) => {
    const r = { el: el('div', 'tool'), head: el('div', 'head'), name: el('span', 'tool-name', name), summary: el('span', 'tool-summary', summary || ''), dir: el('span', 'dir'), item };
    r.dir.hidden = true;
    r.head.append(r.name, r.summary, r.dir);
    r.el.append(r.head);
    log.append(r.el);
    return r;
  };
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const evs = [start, { type: 'toolCall', id: 'd1', name: 'lookup_order', input: { order: '1042' }, at: 2 }];
  let rows = [rowOf(tools(itemsOf(evs))[0], 'lookup_order', '1042')];
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => null, now: () => 5000 });
  for (const r of rows) page.paintTool(r, r.item);
  page.paintTimeline();
  const line = () => log.children.find((c) => /\bcx-group-line\b/.test(c.className));
  const mark = (node) => node.children.find((c) => c.className === 'cx-row-icon');
  assert.equal(mark(rows[0].head).hidden, true, "another tool's row has no icon");
  assert.equal(mark(line()).hidden, true, 'nor has the line of its group');
  const label = () => findIn(line(), /cx-line-label/);
  assert.ok(label().classList.contains('cx-shimmer'), "the running group's words shimmer");
  rows[0].item = tools(itemsOf([...evs, done('d1')]))[0];
  page.paintTimeline();
  assert.equal(line(), undefined, 'once done the line goes, and its shimmer with it');
  /* A command running by itself shimmers on its own row; once its turn is over it does not. */
  log.children.length = 0;
  const cmdEvs = [start, shell('c1', 'sleep 9', null, 2)];
  rows = [rowOf(tools(itemsOf(cmdEvs))[0], 'Running', 'sleep 9')];
  page.paintTool(rows[0], rows[0].item);
  page.paintTimeline();
  assert.ok(rows[0].head.classList.contains('cx-shimmer'), 'a command running by itself shimmers');
  assert.equal(mark(rows[0].head).children[0].className, 'codicon codicon-terminal');
  const after = itemsOf([...cmdEvs, { type: 'turnEnd', turnId: 't', reason: 'aborted', at: 9 }]);
  rows[0].item = tools(after)[0];
  page.paintTool(rows[0], rows[0].item);
  page.paintTimeline();
  assert.ok(!rows[0].head.classList.contains('cx-shimmer'), 'stopped, it does not');
  assert.equal(mark(rows[0].head).children[0].className, 'codicon codicon-debug-stop');
  /* A run of calls to one MCP tool has the tool's icon on its line. */
  log.children.length = 0;
  const runItems = itemsOf([start, mcp('m1'), done('m1'), mcp('m2', 'change_row', 4), done('m2', 5)]);
  rows = tools(runItems).map((it) => rowOf(it, 'Work Plan', 'Change a work plan row'));
  for (const r of rows) page.paintTool(r, r.item);
  page.paintTimeline();
  const rep = log.children.find((c) => /\bcx-rep-line\b/.test(c.className));
  assert.ok(rep, 'the run has its line');
  assert.equal(mark(rep).children[0].className, 'codicon codicon-extensions', "with the MCP grid, as Codex's page draws it");
  assert.match(CSS, /\.cx-row-icon\[hidden\] \{\n  display: none;/, 'a row without an icon starts its words where the icon would stand');
  assert.match(CSS, /\.cx-row-icon \{\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  align-self: center;\n  width: 16px;\n  margin-right: 2px;/,
    "the icon in the middle of its 16px cell, 8px before the words, as on Codex's page");
  assert.match(CSS, /@keyframes cx-sweep \{\n  0% \{ background-position-x: 87\.5%; \}\n  33\.333% \{ background-position-x: 0%; \}\n  100% \{ background-position-x: 0%; \}\n\}/,
    'the band passes in the first second of every three');
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\n  body:not\(\.vscode-reduce-motion\) \.cx-shimmer \{/, 'not where motion is reduced');
  assert.match(CSS, /animation: cx-sweep 3s steps\(48, end\) infinite;/, "in Codex's 48 steps");
  assert.match(CSS, /--cx-shine: color-mix\(in srgb, var\(--muted\) 25%, #fff\);/, "whitened as Codex's light at 75% whitens it");
});

test("a turn the user stopped is drawn as Codex's page draws it: its rows as they are, no Worked for, no note that it stopped, no figures of its own", () => {
  const evs = [{ type: 'userMessage', text: 'Search for May prices.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'may grocery prices' }, at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5000 }];
  const items = itemsOf(evs);
  assert.equal(CT.workFolds(items).size, 0, 'no Worked for');
  const stopped = CT.stoppedTurns(items);
  const note = items.find((it) => it.kind === 'notice');
  const figures = items.find((it) => it.kind === 'figures');
  assert.ok(note && note.text === 'Stopped.', 'the view model notes the stop');
  assert.deepEqual([CT.stopNote(note, stopped), CT.stopNote(figures, stopped), CT.stopNote(items.find((it) => it.kind === 'tool'), stopped)], [true, true, false],
    'the note and the figures are not drawn; the call is');
  const left = { ...tools(itemsOf([evs[1], shell('c1', 'sleep 40; echo late', null, 2)]))[0], turn: items.find((it) => it.kind === 'tool').turn };
  assert.deepEqual(CT.callWords(left, { stopped: true }), { name: 'Background terminal status unknown', summary: '', icon: 'debug-stop' },
    "a command still running once its turn was stopped is a background terminal whose end is not known, as Codex's page names it");
  assert.equal(CT.rowIcon(left, undefined, stopped), 'debug-stop');
  assert.equal(CT.callWords(left).name, 'Running', 'one whose turn was not stopped runs on as before');
  const ended = itemsOf([...evs.slice(0, 3), done('w1', 3), { type: 'text', delta: 'May was cheaper.', at: 4 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5 }]);
  assert.equal(CT.stoppedTurns(ended).size, 0, 'a turn that ended as it should is no stopped turn');
  /* The page: the note is put away, and the figures' row of their own. */
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const rows = items.filter((it) => it.kind !== 'user').map((it) => {
    const r = { el: el('div', it.kind), item: it };
    if (it.kind === 'tool') { r.head = el('div', 'head'); r.name = el('span', 'tool-name', 'Searched the web'); r.summary = el('span', 'tool-summary', 'for may grocery prices'); r.head.append(r.name, r.summary); r.el.append(r.head); }
    if (it.kind === 'figures') { r.el = el('span', 'figures'); r.row = el('div', 'figures-row'); r.row.append(r.el); log.append(r.row); } else log.append(r.el);
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => null, now: () => 6000 });
  for (const r of rows) if (r.item.kind === 'tool') page.paintTool(r, r.item);
  page.paintTimeline();
  const of = (kind) => rows.find((r) => r.item.kind === kind);
  assert.ok(of('notice').el.classList.contains('cx-unshown'), 'the note is not drawn');
  assert.ok(of('figures').row.classList.contains('cx-unshown'), 'nor the figures on a row of their own');
  assert.ok(!of('tool').el.classList.contains('cx-unshown'), 'the call stands');
  assert.equal(log.children.find((c) => /cx-work-line/.test(c.className)), undefined, 'under no Worked for');
});

test("a turn without a Worked for line has its time over its reply, in the words of Codex's page", () => {
  assert.deepEqual([400, 4000, 59600, 126800, 120000, 3905000].map(CT.replyDuration), ['0s', '4s', '1m', '2m7s', '2m', '1h5m']);
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const turn = (id, evs) => [{ type: 'userMessage', text: 'Go', at: 1 }, { type: 'turnStart', turnId: id, at: 1 }, ...evs, { type: 'text', delta: 'Done.', at: 4000 }, { type: 'turnEnd', turnId: id, reason: 'endTurn', at: 126800 }];
  const items = itemsOf([...turn('t1', [shell('c1', 'ls', null, 2), done('c1', 3)]), ...turn('t2', [{ type: 'toolCall', id: 'z1', name: 'sleep', input: { durationMs: 4000 }, at: 2 }, done('z1', 4002)])]);
  const rows = items.map((it) => {
    const r = { el: el(it.kind === 'figures' ? 'span' : 'div', it.kind), item: it };
    if (it.kind === 'figures') {
      r.dur = el('span', 'dur', '2m07s');
      r.el.append(r.dur);
      r.el.querySelector = (sel) => (sel === '.dur' ? r.dur : null);
    }
    log.append(r.el);
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => null, now: () => 200000 });
  page.paintTimeline();
  const [first, second] = rows.filter((r) => r.item.kind === 'figures');
  assert.ok(!first.el.classList.contains('cx-own-dur'), 'a turn with a Worked for line leaves its time to it');
  assert.ok(second.el.classList.contains('cx-own-dur'), 'one without has it over its reply');
  assert.equal(second.dur.textContent, '2m7s', "written as Codex's page writes it");
  assert.match(CSS, /body\.cx-tl #log \.figures:not\(\.cx-own-dur\) \.dur,\nbody\.cx-tl #log \.figures:not\(\.cx-own-dur\) \.dur-sep \{/);
});

test("a command that failed or was declined says so, in a group or by itself, as Codex's page names a command in its log", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const failed = (id, line, at) => [shell(id, `/bin/bash -lc "${line}"`, [{ type: 'unknown', command: line }], at), { type: 'toolResult', id, content: 'Exit code 3', isError: true, at: at + 1, display: { exitCode: 3 } }];
  const declined = (id, line, actions, at) => [shell(id, `/bin/bash -lc '${line}'`, actions || [{ type: 'unknown', command: line }], at),
    { type: 'toolResult', id, content: 'The command was declined.', isError: true, at: at + 1, display: { exitCode: null } }];
  const items = itemsOf([start, shell('c1', 'echo first', [{ type: 'unknown', command: 'echo first' }]), done('c1'), ...failed('c2', "sh -c 'exit 3'", 4), ...failed('c3', "sh -c 'exit 4'", 6),
    ...declined('d1', 'touch made.txt', null, 8), ...declined('d2', 'cat secret.txt', [{ type: 'read', command: 'cat secret.txt', name: 'secret.txt', path: 'secret.txt' }], 10)]);
  const [ok, inGroup, alone, refused, refusedRead] = tools(items);
  assert.deepEqual(CT.callWords(ok), { name: 'Ran', summary: 'echo first', icon: 'terminal' });
  assert.deepEqual([CT.callWords(inGroup), CT.callWords(alone)].map((w) => `${w.name} ${w.summary}`), ["Command failed (sh -c 'exit 3')", "Command failed (sh -c 'exit 4')"],
    'a command that ended with another exit code says it failed, with what it ran');
  assert.equal(CT.declinedCommand(refused), true, "the engine's words say it was declined");
  assert.deepEqual(CT.callWords(refused), { name: 'Declined', summary: "/bin/bash -lc 'touch made.txt'", icon: 'terminal' }, 'a declined command, by the line it was handed to its shell as');
  assert.deepEqual(CT.callWords(refusedRead), { name: 'Declined', summary: "/bin/bash -lc 'cat secret.txt'", icon: 'terminal' }, 'whatever Codex read it as');
  assert.equal(CT.groupRole(refusedRead), 'command', 'and counted as a command');
  assert.equal(CT.callParts({ ...refusedRead, input: JSON.stringify({ command: 'x', commandActions: [{ type: 'read', path: 'a' }, { type: 'read', path: 'b' }] }) }), null, 'it is one row');
  assert.equal(CT.callWords({ ...inGroup, state: 'aborted' }).name, 'Stopped', 'one stopped part way says so');
});

test("a command Codex read as doing several things is a row for each, each in its own words and with its own icon, as Codex's page draws it", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const acts = [{ type: 'read', command: 'cat README.md', name: 'README.md', path: 'README.md' }, { type: 'search', command: 'rg -n total expenses/report.py', query: 'total', path: 'report.py' }];
  const evs = [{ type: 'userMessage', text: 'Look.', at: 1 }, start, shell('c1', 'cat README.md && rg -n total expenses/report.py', acts), done('c1')];
  const items = itemsOf(evs);
  const parts = CT.callParts(tools(items)[0]);
  assert.deepEqual(parts.map((p) => p.id), [`${tools(items)[0].id}:0`, `${tools(items)[0].id}:1`], "each part is the call's id and its place, as Codex's page names it");
  assert.deepEqual(parts.map((p) => { const w = CT.callWords(p); return [w.name, w.summary, w.icon]; }), [['Read', 'README.md', 'book'], ['Searched', 'for total in report.py', 'search']]);
  const rows = CT.expandCalls(items);
  assert.deepEqual(CT.activityGroups(rows).map((g) => [g.label, g.calls.length]), [['Read files', 2]], 'so it is a group of its rows');
  assert.equal(CT.callWords({ ...tools(itemsOf([start, shell('r1', 'cat expenses/models.py', [{ type: 'read', command: 'cat expenses/models.py', name: 'models.py', path: 'expenses/models.py' }])]))[0], state: 'done' }).summary,
    'models.py', 'a read names the file by its name, as Codex reads it out of the command');
  assert.equal(CT.callParts(tools(itemsOf([start, shell('c2', 'cat pyproject.toml && echo built', [{ type: 'unknown', command: 'cat pyproject.toml && echo built' }]), done('c2')]))[0]), null,
    'a command Codex read as one thing is one row');

  /* The page: chat.js's row stands for the first part, a row of this page's for the second goes after it, both under the group's line. */
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const row = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name', 'Explored'), summary: el('span', 'tool-summary', ''), dir: el('span', 'dir'), item: tools(items)[0] };
  row.dir.hidden = true;
  row.head.append(row.name, row.summary, row.dir);
  row.el.append(row.head);
  log.append(row.el);
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [row], head: () => null, now: () => 5000 });
  page.paintTool(row, row.item);
  page.paintTimeline();
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['Read', 'README.md'], "chat.js's row says its part's words");
  const mine = log.children[log.children.indexOf(row.el) + 1];
  assert.ok(mine && /\bcx-part\b/.test(mine.className), "the other part's row is the next");
  assert.equal(findIn(mine, /\btool-head\b/), undefined, "its head is not chat.js's, so chat.js's clicks pass it by");
  assert.deepEqual([findIn(mine, /\btool-name\b/).textContent, findIn(mine, /\btool-summary\b/).textContent], ['Searched', 'for total in report.py']);
  assert.equal(findIn(mine, /\bcx-row-icon\b/).children[0].className, 'codicon codicon-search', 'with its own icon');
  const line = log.children.find((c) => /\bcx-group-line\b/.test(c.className));
  assert.equal(findIn(line, /cx-line-label/).textContent, 'Read files');
  assert.ok(row.el.classList.contains('cx-group-out') && mine.classList.contains('cx-group-out'), 'both fold under it');
});

test("a group's line names any other tool by its own words, last, and counts a skill read as a tool loaded, as Codex's page does", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const skill = (id, name) => shell(id, `cat .agents/skills/${name}/SKILL.md`, [{ type: 'read', command: 'cat', name: 'SKILL.md', path: `.agents/skills/${name}/SKILL.md` }]);
  const order = (id) => ({ type: 'toolCall', id, name: 'lookup_order', input: { order: id }, at: 2 });
  const label = (evs) => { const items = itemsOf([start, ...evs]); return CT.activityGroups(items).map((g) => g.label); };
  assert.deepEqual(label([skill('r1', 'demo-notes'), done('r1'), order('d1'), done('d1'), shell('c1', 'echo after'), done('c1')]), ['Loaded a tool, ran a command, lookup order']);
  assert.deepEqual(label([order('d1'), done('d1'), shell('c1', 'echo later'), done('c1')]), ['Ran a command, lookup order'], 'another tool comes last, in lower case after the first part');
  assert.deepEqual(label([order('d1'), done('d1'), order('d2'), done('d2')]), ['Lookup order'], 'each tool once');
  assert.deepEqual(label([skill('r1', 'a'), done('r1'), skill('r2', 'b'), done('r2'), shell('r3', 'cat x.py', [{ type: 'read', command: 'cat x.py', name: 'x.py', path: 'x.py' }]), done('r3')]),
    ['Loaded tools, read files'], 'skills loaded, then the files read');
  assert.deepEqual([CT.toolName('lookup_order'), CT.toolName('lookupOrder'), CT.toolName('get_HTTPResponse2', false)], ['Lookup order', 'Lookup order', 'get http response 2']);
  assert.deepEqual(CT.callWords(tools(itemsOf([start, order('d1')]))[0]), { name: 'Lookup order', summary: '', icon: '' }, "the call's own row says the same");
  assert.equal(CT.callWords({ ...tools(itemsOf([start, skill('r1', 'gh-fix-ci')]))[0], state: 'done' }).summary, 'GH Fix CI skill', "a skill's name as Codex's page writes it");
  assert.equal(CT.callWords({ ...tools(itemsOf([start, skill('r1', 'set-up-with-api')]))[0], state: 'done' }).summary, 'Set up with API skill');
});

test("calls fold under one line only in a group, only once each ended well; a command run again is a run of it, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const ledger = (id, at, fail) => [{ type: 'toolCall', id, name: 'ledger_get_totals', input: { month: id }, at, mcp: { server: 'ledger', tool: 'get_totals', serverTitle: 'Ledger', toolTitle: 'Get totals' } },
    { type: 'toolResult', id, content: fail ? 'No totals.' : 'ok', isError: !!fail, at: at + 1 }];
  const items = itemsOf([start, ...ledger('m1', 2), ...ledger('m2', 4), ...ledger('m3', 6, true), ...ledger('m4', 8)]);
  const runs = CT.repeatRuns(items);
  assert.deepEqual(runs.map((x) => [x.label, x.count, x.unit]), [['Get totals', 2, 'calls']], 'the one that failed parts the run, and the one after it stands by itself');
  const ran = (id, line, at, code = 0) => [shell(id, line, [{ type: 'unknown', command: line }], at), { type: 'toolResult', id, content: 'ok', isError: code !== 0, at: at + 1, display: { exitCode: code } }];
  const cmds = itemsOf([start, ...ran('c1', 'echo same', 2), ...ran('c2', 'echo same', 4), ...ran('c3', 'echo other', 6)]);
  assert.deepEqual(CT.repeatRuns(cmds).map((x) => [x.label, x.count, x.unit]), [['echo same', 2, 'runs']], 'a command run twice that ended with 0');
  assert.deepEqual(CT.repeatRuns(itemsOf([start, ...ran('c1', 'false', 2, 1), ...ran('c2', 'false', 4, 1)])), [], 'not one that failed');
  const apart = itemsOf([start, ...ledger('m1', 2), { type: 'text', delta: 'Now April.', at: 3, phase: 'commentary' }, ...ledger('m2', 4)]);
  assert.deepEqual(CT.repeatRuns(apart), [], 'two calls each by itself are no run');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /put\(r\.count, `\\u00b7 \$\{x\.count\} \$\{x\.unit \|\| 'calls'\}`\);/, 'the line says calls or runs');
});

test("a running turn's live line says Thinking, then what it is on, and its words come in from the left as on Codex's page", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  let t = 0;
  let status = 'working';
  let evs = [{ type: 'userMessage', text: 'Search.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }];
  const rows = new Map();
  const entries = () => itemsOf(evs).map((it) => {
    let r = rows.get(it.id);
    if (!r) {
      r = { el: el('div', it.kind) };
      if (it.kind === 'tool') { r.head = el('div', 'tool-head'); r.name = el('span', 'tool-name'); r.summary = el('span', 'tool-summary'); r.dir = el('span', 'dir'); r.dir.hidden = true; r.head.append(r.name, r.summary, r.dir); r.el.append(r.head); }
      log.append(r.el);
      rows.set(it.id, r);
    }
    r.item = it;
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries, head: () => ({ status }), now: () => t, clock: () => t });
  const paint = () => { for (const r of entries()) if (r.item.kind === 'tool') page.paintTool(r, r.item); page.paintTimeline(); };
  const think = () => log.children.find((c) => /\bcx-think-line\b/.test(c.className));
  const group = () => log.children.find((c) => /\bcx-group-line\b/.test(c.className));
  paint();
  assert.ok(think(), 'at once, with your message');
  assert.equal(findIn(think(), /cx-line-label/).textContent, 'Starting chat', "the conversation's first turn says Starting chat first");
  assert.ok(findIn(think(), /cx-line-label/).classList.contains('cx-shimmer'), 'shimmering');
  assert.equal(log.children[log.children.length - 1], think(), 'at the end of the log');
  t = 300;
  paint();
  assert.equal(findIn(think(), /cx-line-label/).textContent, 'Starting chat', 'for about half a second');
  t = 500;
  paint();
  assert.equal(findIn(think(), /cx-line-label/).textContent, 'Thinking', 'then Thinking');
  assert.ok(!findIn(think(), /cx-slot/).classList.contains('cx-handoff'), 'in its place, with no handoff');
  /* A web search starts: the group's line takes over from Thinking. */
  t = 2000;
  evs = [...evs, { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'march grocery prices' }, at: 2000 }];
  paint();
  assert.equal(think(), undefined, 'the Thinking line gives way');
  const line = group();
  assert.equal(findIn(line, /cx-line-label/).textContent, 'Searching the web for march grocery prices');
  const out = findIn(line, /cx-outgoing/);
  assert.deepEqual([out.hidden, out.textContent], [false, 'Thinking'], 'Thinking fading out under the new words');
  assert.ok(findIn(line, /cx-slot/).classList.contains('cx-handoff'), 'which come in from the left');
  assert.ok(findIn(line, /cx-row-icon/).classList.contains('cx-receive'), 'its icon fading in');
  /* Done, the turn still running: the group stays, its words as they were. */
  t = 6000;
  evs = [...evs, done('w1', 6000)];
  paint();
  assert.equal(group(), line, 'the group stays between calls');
  assert.equal(findIn(line, /cx-line-label/).textContent, 'Searching the web for march grocery prices', 'saying what it said');
  assert.ok(findIn(line, /cx-line-label/).classList.contains('cx-shimmer'), 'and shimmering');
  /* A command starts while the band passes: its words wait for the band, then come in from the left (another kind). */
  t = 6100;
  evs = [...evs, shell('c1', 'sleep 3; echo z', [{ type: 'unknown', command: 'sleep 3; echo z' }], 6100)];
  paint();
  const label = () => findIn(group(), /cx-line-label/).textContent;
  const sweepStart = 2000;
  const inSweep = (6100 - sweepStart) % 3000 < 1000;
  if (inSweep) assert.equal(label(), 'Searching the web for march grocery prices', 'not while the band passes');
  t = sweepStart + 6000 + 1100;
  paint();
  assert.equal(label(), 'Running sleep 3; echo z', "then the command's words");
  assert.equal(findIn(group(), /cx-outgoing/).textContent, 'Searching the web for march grocery prices', 'the old fading out');
  /* An MCP call next: words of a kind without an action of its own simply replace the old. */
  t += 3000 * 2;
  evs = [...evs, done('c1', t), { type: 'toolCall', id: 'm1', name: 'ledger_get_totals', input: {}, at: t, mcp: { server: 'ledger', tool: 'get_totals', serverTitle: 'Ledger', toolTitle: 'Get totals' } }];
  t += 1500;
  findIn(group(), /cx-slot/).classList.remove('cx-handoff');
  paint();
  assert.equal(label(), 'Get totals');
  assert.ok(!findIn(group(), /cx-slot/).classList.contains('cx-handoff'), 'with no handoff');
  /* The turn ends: what the group did, still. */
  status = 'idle';
  evs = [...evs, done('m1', t + 10), { type: 'text', delta: 'Done.', at: t + 20 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: t + 30 }];
  paint();
  assert.equal(findIn(group(), /cx-line-label/).textContent, 'Used Ledger integration, ran a command, searched the web');
  assert.ok(!findIn(group(), /cx-line-label/).classList.contains('cx-shimmer'), 'no longer shimmering');
});

test("the summary of reasoning a running turn is on is what its live line says, in place of the summary's row, as Codex's page heads it", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const evs = [{ type: 'userMessage', text: 'Think.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'reasoning', delta: '**Checking the prices**\n\nI will search.', at: 200 }];
  const rows = itemsOf(evs).map((it) => { const r = { el: el('div', it.kind), item: it }; log.append(r.el); return r; });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => ({ status: 'working' }), now: () => 300, clock: () => 300 });
  page.paintTimeline();
  const think = log.children.find((c) => /\bcx-think-line\b/.test(c.className));
  assert.ok(think, 'at once, with the summary to say');
  assert.equal(findIn(think, /cx-line-label/).textContent, 'Checking the prices');
  assert.ok(rows.find((r) => r.item.kind === 'reasoning').el.classList.contains('cx-unshown'), "the summary's row is not drawn as well");
  const after = itemsOf([...evs, { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'may grocery prices' }, at: 300 }]);
  assert.equal(CT.liveHeading(after.slice(1)), 'Checking the prices', 'with a call after it, the summary still heads what the turn does now');
  assert.equal(CT.liveHeading([...after.slice(1), ...itemsOf([{ type: 'text', delta: 'Found it.', at: 400 }])]), '', 'until a message comes');
  rows.push(...after.filter((it) => it.kind === 'tool').map((it) => {
    const r = { el: el('div', 'tool'), item: it, head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), dir: el('span', 'dir') };
    r.head.append(r.name, r.summary, r.dir); r.el.append(r.head); log.append(r.el); return r;
  }));
  page.paintTimeline();
  const line = log.children.find((c) => /\bcx-group-line\b/.test(c.className));
  assert.equal(findIn(line, /cx-line-label/).textContent, 'Checking the prices', "the running group's line says the summary's heading over the search's words, as Codex's page prefers it");
  assert.match(CSS, /@keyframes cx-reveal \{\n  0% \{ transform: translateX\(var\(--cx-handoff\)\); \}\n  74%, 100% \{ transform: translateX\(0\); \}\n\}/, 'the words come in over 74% of the band');
  assert.match(CSS, /body:not\(\.vscode-reduce-motion\) \.cx-handoff > \.cx-outgoing \{\n    animation: cx-release 0\.2s ease-out both;/, 'the old words fade in 0.2 s');
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\n  \.cx-outgoing \{\n    visibility: hidden;/, 'and none of it where motion is reduced');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /if \(!live \|\| r\.shown === undefined \|\| reducedMotion\(\)\) \{ r\.shown = text;/, 'where motion is reduced the words change at once');
});

/* A log of fake rows the page part draws into: each item a row, a call's with its head, an image's with its box. */
function fakeLog(itemsNow, { head = () => null, now = () => 0, clock = now } = {}) {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const rows = new Map();
  const entries = () => itemsNow().map((it) => {
    let r = rows.get(it.id);
    if (!r) {
      r = { el: el('div', it.kind) };
      if (it.kind === 'tool') {
        r.head = el('div', 'tool-head'); r.name = el('span', 'tool-name'); r.summary = el('span', 'tool-summary'); r.dir = el('span', 'dir'); r.dir.hidden = true;
        r.head.append(r.name, r.summary, r.dir); r.el.append(r.head);
        if (it.name === 'read') { r.madeBox = el('div', 'md tool-image'); r.el.append(r.madeBox); }
      }
      log.append(r.el);
      rows.set(it.id, r);
    }
    r.item = it;
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries, head, now, clock });
  const paint = () => { for (const r of entries()) if (r.item.kind === 'tool') page.paintTool(r, r.item); page.paintTimeline(); };
  return { log, rows, entries, page, paint, line: (re) => log.children.find((c) => re.test(c.className)) };
}

test("only a conversation's first turn says Starting chat before Thinking, as Codex's page does while it creates the chat", () => {
  let t = 5000;
  const evs = [{ type: 'userMessage', text: 'First.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'Done.', at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 }, { type: 'userMessage', text: 'Again.', at: 5000 }, { type: 'turnStart', turnId: 't2', at: 5000 }];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status: 'working' }), now: () => t });
  f.paint();
  t = 6100;
  f.paint();
  const think = f.line(/\bcx-think-line\b/);
  assert.equal(findIn(think, /cx-line-label/).textContent, 'Thinking', 'a later turn says Thinking at once');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /const STARTING_MS = 425;/, "Starting chat for about 425 ms, as Codex's page shows it");
});

test("a later turn says Thinking the moment it starts, with no time of its own, as Codex's page shows a turn in progress", () => {
  let t = 5000;
  let evs = [{ type: 'userMessage', text: 'First.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'Done.', at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 }, { type: 'userMessage', text: 'Again.', at: 5000 }];
  const state = () => vm.reduceAll(evs, codex(), 1000);
  const f = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  f.paint();
  assert.equal(f.line(/\bcx-think-line\b/), undefined, 'not while the message waits for its turn to start');
  t = 5040;
  evs = [...evs, { type: 'turnStart', turnId: 't2', at: 5040 }];
  f.paint();
  const think = f.line(/\bcx-think-line\b/);
  assert.ok(think, 'at once once the turn has started (its turnStart)');
  assert.equal(findIn(think, /cx-line-label/).textContent, 'Thinking');
  assert.ok(findIn(think, /cx-line-label/).classList.contains('cx-shimmer'), 'shimmering');
  /* The conversation's first turn says Starting chat in its place. */
  const first = fakeLog(() => itemsOf([{ type: 'userMessage', text: 'First.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }]), { head: () => ({ status: 'working' }), now: () => 100 });
  first.paint();
  assert.equal(findIn(first.line(/\bcx-think-line\b/), /cx-line-label/).textContent, 'Starting chat');
});

test("a conversation's first message says Starting chat the moment it shows, until its turn is in progress and 425 ms have passed, then Thinking, as Codex's page says it with the message while it creates the chat", () => {
  let t = 1000;
  let evs = [{ type: 'userMessage', text: 'First.', at: 1000 }];
  const state = () => vm.reduceAll(evs, codex(), 1000);
  const f = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  const label = (log) => { const l = log.line(/\bcx-think-line\b/); return l ? findIn(l, /cx-line-label/).textContent : null; };
  f.paint();
  assert.equal(vm.head(state()).status, 'idle', 'the message waits for its turn');
  assert.equal(label(f), 'Starting chat', 'with the message, its turn not started yet');
  assert.ok(findIn(f.line(/\bcx-think-line\b/), /cx-line-label/).classList.contains('cx-shimmer'), 'shimmering');
  t = 1040;
  evs = [...evs, { type: 'turnStart', turnId: 't1', at: 1040 }];
  f.paint();
  assert.equal(label(f), 'Starting chat', 'its turn started');
  t = 1300;
  f.paint();
  assert.equal(label(f), 'Starting chat', 'for 425 ms from the message');
  /* The log drawn again meanwhile keeps the time from the message. */
  const again = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  again.paint();
  assert.equal(label(again), 'Starting chat', 'drawn again, still Starting chat');
  t = 1460;
  f.paint();
  again.paint();
  assert.deepEqual([label(f), label(again)], ['Thinking', 'Thinking'], 'then Thinking in its place, in both');
  t = 2000;
  const late = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  late.paint();
  assert.equal(label(late), 'Thinking', 'a log first drawn later says Thinking at once');
  /* A turn slow to start: Starting chat until it is in progress, then Thinking at once. */
  t = 5000;
  let slow = [{ type: 'userMessage', text: 'First.', at: 5000 }];
  const sState = () => vm.reduceAll(slow, codex(), 1000);
  const s = fakeLog(() => sState().items, { head: () => vm.head(sState()), now: () => t });
  s.paint();
  t = 7000;
  s.paint();
  assert.equal(label(s), 'Starting chat', 'two seconds on, the turn not started');
  slow = [...slow, { type: 'turnStart', turnId: 't1', at: 7000 }];
  s.paint();
  assert.equal(label(s), 'Thinking', 'started, Thinking at once');
  /* A message whose turn ended before it began, with no error, stays the log's last row: not for good. */
  t = 9000;
  const stopped = [{ type: 'userMessage', text: 'First.', at: 9000 }, { type: 'turnEnd', reason: 'aborted', at: 9010 }];
  const st = () => vm.reduceAll(stopped, codex(), 1000);
  const k = fakeLog(() => st().items, { head: () => vm.head(st()), now: () => t });
  k.paint();
  assert.equal(label(k), 'Starting chat', 'the page cannot tell it from one waiting');
  t = 9000 + 60000;
  k.paint();
  assert.equal(label(k), null, 'a minute on, the line goes');
  /* A later message waiting for its turn has no line (Codex's page shows Thinking once that turn is in progress). */
  const later = fakeLog(() => itemsOf([{ type: 'userMessage', text: 'First.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'Done.', at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 }, { type: 'userMessage', text: 'Again.', at: 5000 }]), { head: () => ({ status: 'idle' }), now: () => 5010 });
  later.paint();
  assert.equal(label(later), null);
  /* The line taken away for a moment (a drawing that found the turn not running) and drawn again: it goes on counting
     from when it first came. */
  let gst = 'working';
  let glt = 100;
  const gone = fakeLog(() => vm.reduceAll([{ type: 'userMessage', text: 'First.', at: 30000 }, { type: 'turnStart', turnId: 't1', at: 30010 }], codex(), 1000).items,
    { head: () => ({ status: gst }), now: () => 30000, clock: () => glt });
  gone.paint();
  assert.equal(label(gone), 'Starting chat');
  glt = 300;
  gst = 'idle';
  gone.paint();
  assert.equal(label(gone), null, 'taken away');
  gst = 'working';
  glt = 540;
  gone.paint();
  assert.equal(label(gone), 'Thinking', 'drawn again 440 ms on, Thinking, not Starting chat over again');
  /* Its time up, each frame finds it so and draws the log again, with no other drawing and whatever its timer does: the
     browser may hold a page's timers back to once a second while it still draws every frame. */
  const frames = [];
  const hadRaf = Object.prototype.hasOwnProperty.call(global, 'requestAnimationFrame');
  const rafWas = global.requestAnimationFrame;
  global.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  try {
    let fc = 100;
    const framed = fakeLog(() => vm.reduceAll([{ type: 'userMessage', text: 'First.', at: 40000 }, { type: 'turnStart', turnId: 't1', at: 40010 }], codex(), 1000).items,
      { head: () => ({ status: 'working' }), now: () => 40000, clock: () => fc });
    framed.paint();
    assert.equal(label(framed), 'Starting chat');
    fc = 300;
    frames.splice(0).forEach((fn) => fn());
    assert.equal(label(framed), 'Starting chat', 'a frame before its time, still Starting chat');
    fc = 530;
    frames.splice(0).forEach((fn) => fn());
    assert.equal(label(framed), 'Thinking', 'the first frame after it, Thinking');
    assert.equal(frames.length, 0, 'and no more frames asked for');
  } finally { if (hadRaf) global.requestAnimationFrame = rafWas; else delete global.requestAnimationFrame; }
  /* The host's time as the page reckons it falls back 700 ms meanwhile (it moves with each message the host sends): the
     line counts on the page's own clock. */
  let host = 20000;
  let local = 100;
  const lagged = fakeLog(() => vm.reduceAll([{ type: 'userMessage', text: 'First.', at: 20000 }, { type: 'turnStart', turnId: 't1', at: 20010 }], codex(), 1000).items,
    { head: () => ({ status: 'working' }), now: () => host, clock: () => local });
  lagged.paint();
  assert.equal(label(lagged), 'Starting chat');
  host = 20000 - 700 + 440;
  local = 100 + 440;
  lagged.paint();
  assert.equal(label(lagged), 'Thinking', "425 ms on by the page, whatever the host's time says");
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.doesNotMatch(SRC, /FIRST_WAIT_MS/, 'no wait of its own before the line');
  assert.match(SRC, /if \(waiting\) thinkTimer = later\(paintTimeline, \(clock\(\) - thinkLine\.since < STARTING_MS \? thinkLine\.since \+ STARTING_MS : thinkLine\.since \+ WAIT_MAX_MS\) - clock\(\) \+ 20\);/,
    'while it waits, it looks again once Starting chat would give way, in case the turn started with nothing drawn since');
});

test("a new conversation's first message drawn as it is sent says Starting chat from that moment, Codex giving it back keeping the time; one that did not go says nothing", () => {
  let t = 1000;
  let evs = [{ type: 'ui.sending', text: 'First.', at: 1000 }];
  const state = () => vm.reduceAll(evs, codex(), t);
  const f = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  const label = (log) => { const l = log.line(/\bcx-think-line\b/); return l ? findIn(l, /cx-line-label/).textContent : null; };
  f.paint();
  assert.deepEqual(state().items.filter((it) => it.kind === 'user').map((it) => [it.text, it.sending]), [['First.', true]], 'the page shows it as it sends it');
  assert.equal(label(f), 'Starting chat', 'with it, before Codex gives it back');
  t = 1100;
  evs = [...evs, { type: 'userMessage', text: 'First.', at: 1100 }];
  f.paint();
  assert.deepEqual(state().items.filter((it) => it.kind === 'user').map((it) => [it.text, !!it.sending, it.at]), [['First.', false, 1000]], 'given back in its row, at its time');
  assert.equal(label(f), 'Starting chat');
  t = 1300;
  evs = [...evs, { type: 'turnStart', turnId: 't1', at: 1150 }];
  f.paint();
  const again = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => t });
  again.paint();
  assert.deepEqual([label(f), label(again)], ['Starting chat', 'Starting chat'], 'its turn started, 300 ms from the sending');
  t = 1430;
  f.paint();
  again.paint();
  assert.deepEqual([label(f), label(again)], ['Thinking', 'Thinking'], '425 ms from when it was sent, not from when Codex gave it back');
  /* One the page could not send goes back to the box, its row hidden: nothing waits. */
  t = 2000;
  const unsent = [{ type: 'ui.sending', text: 'First.', at: 2000 }, { type: 'ui.unsent', text: 'First.', at: 2010 }];
  const u = fakeLog(() => vm.reduceAll(unsent, codex(), t).items, { head: () => vm.head(vm.reduceAll(unsent, codex(), t)), now: () => t });
  u.paint();
  assert.equal(label(u), null, 'no Starting chat for a message that did not go');
});

test("a row of images looked at has Codex's page's icon, a photo over a tilted card, for one image and several alike, drawn by this page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  assert.ok(CT.PHOTOS && CT.PHOTOS !== 'file-media', 'not the codicon of a picture file');
  for (const n of [1, 3]) {
    const items = itemsOf([{ type: 'userMessage', text: 'Look.', at: 0 }, start, ...Array.from({ length: n }, (_, i) => view(`v${i}`, `p${i}.png`, 2 + i * 2)).flat(),
      { type: 'text', delta: 'Done.', at: 20 }, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 21 }]);
    const f = fakeLog(() => items, { now: () => 50 });
    for (const r of f.entries()) if (r.madeBox) r.madeBox.hidden = false;
    f.paint();
    const head = [...f.rows.values()].find((r) => r.el.classList.contains('cx-gallery'));
    const mark = findIn(head.el, /\bcx-row-icon\b/);
    assert.equal(head.name.textContent, n === 1 ? 'Viewed an image' : `Viewed ${n} images`);
    const glyph = mark.children[0];
    assert.ok(glyph && /\bcx-photos\b/.test(glyph.className) && /^<svg [^>]*viewBox="0 0 16 16"/.test(glyph.innerHTML), `${n} image(s): the photos icon, an svg of its own`);
    assert.equal(glyph.getAttribute('aria-hidden'), 'true');
  }
  assert.match(CSS, /\.cx-photos \{\n  display: inline-flex;\n  width: 16px;\n  height: 16px;/, "16px, as Codex's page draws it");
});

test("a gallery folds and unfolds in 0.2 s, and while its turn runs each image comes in from its top left over 0.58 s once loaded, as Codex's page has it", () => {
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  let evs = [{ type: 'userMessage', text: 'Look.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, ...view('v1', 'a.png', 2)];
  let status = 'working';
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status }), now: () => 50 });
  const row = (n) => [...f.rows.values()].find((r) => r.item.toolId === n);
  f.entries();
  row('v1').madeBox.hidden = false;
  f.paint();
  const disc = findIn(row('v1').el, /\bcx-gallery-disc\b/);
  assert.ok(disc.classList.contains('cx-reveal'), 'a gallery whose turn runs reveals its images');
  assert.ok(row('v1').madeBox.classList.contains('cx-ready') && disc.classList.contains('cx-ready'), 'an image with its picture there is ready at once, and the line with it');
  /* A second image whose picture has not loaded yet waits for it. */
  evs = [...evs, ...view('v2', 'b.png', 4)];
  f.entries();
  const box = row('v2').madeBox;
  const img = { complete: false, naturalWidth: 0, on: {}, addEventListener(t, fn) { this.on[t] = fn; } };
  box.querySelector = (sel) => (sel === 'img' ? img : null);
  box.hidden = true;
  f.paint();
  assert.ok(!box.classList.contains('cx-ready'), 'not while it is not shown');
  box.hidden = false;
  f.paint();
  assert.ok(!box.classList.contains('cx-ready'), 'nor while its picture loads');
  img.on.load();
  assert.ok(box.classList.contains('cx-ready'), 'then it comes in');
  /* Folded and unfolded. */
  row('v1').head.listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual([disc.getAttribute('aria-hidden'), disc.getAttribute('inert'), disc.hidden], ['true', '', false], 'folded: hidden, and out of reach, its box still there');
  row('v1').head.listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual([disc.getAttribute('aria-hidden'), disc.getAttribute('inert')], ['false', null], 'unfolded');
  /* One drawn once its turn is over, as when the conversation is reopened, shows its images at once. */
  status = 'idle';
  evs = [...evs, { type: 'text', delta: 'Done.', at: 20 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 21 }];
  const again = fakeLog(() => itemsOf(evs), { now: () => 50 });
  for (const r of again.entries()) if (r.madeBox) r.madeBox.hidden = false;
  again.paint();
  const shut = [...again.rows.values()].find((r) => r.el.classList.contains('cx-gallery'));
  assert.ok(!findIn(shut.el, /\bcx-gallery-disc\b/).classList.contains('cx-reveal'), 'no reveal for a gallery drawn after its turn');
  assert.match(CSS, /\.cx-gallery-disc\[aria-hidden="true"\] \{\n  grid-template-rows: 0fr;\n  visibility: hidden;/, 'folded to nothing, hidden at once');
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\n  body:not\(\.vscode-reduce-motion\) \.cx-gallery-disc \{\n    transition: grid-template-rows 0\.2s ease-out;/, 'over 0.2 s, but where motion is reduced');
  assert.match(CSS, /transition: --cx-viewed 0\.58s cubic-bezier\(0\.34, 0\.06, 0\.26, 1\);/, 'an image comes in over 0.58 s');
  assert.match(CSS, /@property --cx-viewed \{\n  syntax: '<number>';\n  inherits: true;\n  initial-value: 1;/);
  assert.match(CSS, /mask-image: radial-gradient\(circle farthest-corner at top left,/, 'from its top left');
  assert.match(CSS, /mask-image: linear-gradient\(to bottom, #000 calc\(var\(--cx-tip\) - 18%\), transparent var\(--cx-tip\)\);/, 'the line growing down');
});

test("a gallery's count rolls as it grows while its turn runs, the plural's ending growing in, as Codex's page rolls it; drawn after its turn or where motion is reduced it simply stands", () => {
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  let evs = [{ type: 'userMessage', text: 'Look.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, ...view('v1', 'a.png', 2)];
  let status = 'working';
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status }), now: () => 50 });
  const row = (n) => [...f.rows.values()].find((r) => r.item.toolId === n);
  const show = (log) => { for (const r of log.entries()) if (r.madeBox) r.madeBox.hidden = false; };
  show(f);
  f.paint();
  const name = () => row('v1').name;
  assert.deepEqual([name().textContent, name().children.length], ['Viewed an image', 0], 'one image: the words as they are');
  evs = [...evs, ...view('v2', 'b.png', 4)];
  show(f);
  f.paint();
  assert.equal(name().textContent, 'Viewed 2 images');
  assert.deepEqual(name().children.map((c) => c.className), ['cx-count-lead', 'cx-num', 'cx-count-rest', 'cx-ending cx-arrive'],
    'the count in a box of its own, then the words the row said and the ending, growing in');
  const num = name().children[1];
  assert.equal(num.getAttribute('aria-label'), '2', 'the box read out as the count');
  const two = num.children[0];
  assert.deepEqual([two.className, two.getAttribute('data-from'), two.getAttribute('data-word'), two.textContent], ['cx-place', 'an', 'true', '2'], 'the first count comes in where "an" was');
  assert.deepEqual([name().children[0].textContent, name().children[2].textContent, name().children[3].textContent], ['Viewed ', ' image', 's']);
  const ending = name().children[3];
  evs = [...evs, ...view('v3', 'c.png', 6)];
  show(f);
  f.paint();
  assert.equal(name().textContent, 'Viewed 3 images');
  const three = name().children[1].children[0];
  assert.deepEqual([three.getAttribute('data-from'), three.getAttribute('data-word'), three.textContent], ['2', null, '3'], 'a digit rolls from the one before it');
  assert.equal(name().children[3], ending, 'the ending stays as it came, not growing again');
  /* chat.js writes the row's name again: the words are put back as they stood, nothing moving. */
  name().textContent = 'Viewed';
  f.page.paintTool(row('v1'), row('v1').item);
  assert.equal(name().textContent, 'Viewed 3 images');
  assert.deepEqual([name().children[1].children[0].getAttribute('data-from'), name().children[3].className], [null, 'cx-ending'], 'drawn again, no digit moving nor the ending');
  /* To ten: a place of its own grows for the new digit, the 3 rolls to 0. */
  evs = [...evs, ...[4, 5, 6, 7, 8, 9, 10].flatMap((i) => view(`v${i}`, `p${i}.png`, 6 + i * 2))];
  show(f);
  f.paint();
  assert.equal(name().textContent, 'Viewed 10 images');
  assert.deepEqual(name().children[1].children.map((p) => [p.getAttribute('data-from'), p.textContent]), [['', '1'], ['3', '0']]);
  const tens = name().children[1].children[0];
  evs = [...evs, ...view('v11', 'p11.png', 30)];
  show(f);
  f.paint();
  assert.equal(name().textContent, 'Viewed 11 images');
  assert.equal(name().children[1].children[0], tens, 'the 1 that stays in its place is the same, not drawn again');
  assert.deepEqual(name().children[1].children.map((p) => [p.getAttribute('data-from'), p.textContent]), [['', '1'], ['0', '1']]);
  /* Drawn after its turn, as when reopened: nothing moves. */
  status = 'idle';
  evs = [...evs, { type: 'text', delta: 'Done.', at: 40 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 41 }];
  const again = fakeLog(() => itemsOf(evs), { now: () => 50 });
  show(again);
  again.paint();
  const head = [...again.rows.values()].find((r) => r.el.classList.contains('cx-gallery'));
  assert.equal(head.name.textContent, 'Viewed 11 images');
  assert.ok(!findIn(head.name, /\bcx-arrive\b/) && head.name.children[1].children.every((p) => p.getAttribute('data-from') == null), 'reopened, nothing moves');
  /* Where motion is reduced, the words simply change. */
  let still = [{ type: 'userMessage', text: 'Look.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, ...view('w1', 'a.png', 2)];
  const r = fakeLog(() => itemsOf(still), { head: () => ({ status: 'working' }), now: () => 50 });
  const was = global.window;
  global.window = { matchMedia: () => ({ matches: true }) };
  try {
    show(r);
    r.paint();
    still = [...still, ...view('w2', 'b.png', 4)];
    show(r);
    r.paint();
    const first = [...r.rows.values()].find((x) => x.item.toolId === 'w1');
    assert.deepEqual([first.name.textContent, first.name.children.length], ['Viewed 2 images', 0]);
  } finally { if (was === undefined) delete global.window; else global.window = was; }
  assert.match(CSS, /body\.cx-tl #log \.cx-num \{\n  display: inline-block;\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;/, 'digits of even width');
  assert.match(CSS, /\.cx-place\[data-from\] \{\n    animation: cx-soften 0\.2s ease-in-out;/, 'blurring as they cross');
  assert.match(CSS, /\.cx-place\[data-from\] \.cx-digit \{\n    animation: cx-digit-in 0\.3s ease-out;/, 'the new digit coming in over 0.3 s');
  assert.match(CSS, /\.cx-place\[data-from\]::before \{\n    content: attr\(data-from\);\n    position: absolute;\n    inset-inline-start: 0;\n    opacity: 0;\n    animation: cx-digit-out 0\.15s ease-in-out;/, 'the old leaving in 0.15 s');
  assert.match(CSS, /inline-size: 1ch;\n    animation: cx-narrow 0\.15s cubic-bezier\(0\.19, 1, 0\.22, 1\), cx-soften 0\.2s ease-in-out;/, 'the word narrowing to a digit');
  assert.match(CSS, /\.cx-ending\.cx-arrive \{\n    animation: cx-ending-grow 0\.15s cubic-bezier\(0\.19, 1, 0\.22, 1\), cx-ending-fade 0\.15s ease 0\.15s backwards;/, 'the ending growing, then fading in');
  assert.match(CSS, /@keyframes cx-digit-in \{\n  0% \{ opacity: 0; translate: 0 0\.46em; \}\n  65% \{ opacity: 1; translate: 0 -0\.055em; \}/);
  assert.match(CSS, /@keyframes cx-digit-out \{\n  0% \{ opacity: 1; \}\n  100% \{ translate: 0 -0\.37em; scale: 0\.7; \}/);
  assert.match(CSS, /@keyframes cx-ending-grow \{\n  0% \{ font-size: 0; \}/);
});

test("each image of a gallery stands in a frame as Codex's page frames it: a 1px border in the text's colour at 12%, the side bar's background, 10px corners, the image's own 8px", () => {
  assert.match(CSS, /body\.cx-tl #log \.cx-gallery-strip > \.md\.tool-image \{\n  flex: none;\n  margin: 0;\n  max-width: min\(20rem, 100%\);\n  overflow: clip;\n  border: 1px solid color-mix\(in oklab, var\(--vscode-foreground\) 12%, transparent\);\n  border-radius: 10px;\n  background-color: var\(--vscode-sideBar-background\);/);
  assert.match(CSS, /\.cx-gallery-strip > \.md\.tool-image\.viewed img\.reply-image \{\n  display: block;\n  max-width: 100%;\n  max-height: 80px;\n  margin: 0;\n  border-radius: 8px;\n  object-fit: cover;/);
  assert.match(CSS, /\.cx-gallery-disc\.cx-reveal \.cx-gallery-strip > \.md\.tool-image \{\n  --cx-edge:/, 'the frame comes in as a whole');
  assert.match(CSS, /\.cx-gallery-line::before \{[^}]*border-left: 1px solid color-mix\(in oklab, var\(--vscode-foreground\) 8%, transparent\);/, "the line down the gallery's left in the text's colour at 8%");
});

test("an image takes no room until it has loaded and one that could not load none at all, nor a gallery before its first image has, as Codex's page keeps them out of the way", () => {
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  const evs = [{ type: 'userMessage', text: 'Look.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, ...view('v1', 'a.png', 2), ...view('v2', 'b.png', 4), ...view('v3', 'c.png', 6)];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status: 'working' }), now: () => 50 });
  const row = (n) => [...f.rows.values()].find((r) => r.item.toolId === n);
  f.entries();
  const picture = (box) => { const img = { complete: false, naturalWidth: 0, on: {}, addEventListener(t, fn) { this.on[t] = fn; } }; box.querySelector = (sel) => (sel === 'img' ? img : null); return img; };
  const one = picture(row('v1').madeBox);
  /* The second's picture could not be had: chat.js put a blank in its place. */
  const blank = fakeEl('span');
  blank.className = 'image-blank';
  row('v2').madeBox.querySelector = (sel) => (sel === '.image-blank' ? blank : null);
  for (const n of ['v1', 'v2', 'v3']) row(n).madeBox.hidden = true;
  row('v1').madeBox.hidden = false;
  row('v2').madeBox.hidden = false;
  f.paint();
  const disc = findIn(row('v1').el, /\bcx-gallery-disc\b/);
  assert.ok(!row('v1').madeBox.classList.contains('cx-ready') && !disc.classList.contains('cx-ready'), 'while its picture loads, neither the image nor the gallery takes room');
  assert.ok(!('error' in one.on), 'a picture that fails is not taken as loaded');
  assert.ok(!row('v2').madeBox.classList.contains('cx-ready'), 'nor one chat.js could not get');
  /* chat.js draws the first picture again: the new one is waited for, the old one no longer. */
  const again = picture(row('v1').madeBox);
  f.paint();
  one.on.load();
  assert.ok(!row('v1').madeBox.classList.contains('cx-ready'), 'the picture it replaced loading counts for nothing');
  again.on.load();
  assert.ok(row('v1').madeBox.classList.contains('cx-ready') && disc.classList.contains('cx-ready'), 'once loaded it takes its room, and the gallery its own');
  /* A box with words in place of its picture (images turned off) shows them. */
  row('v3').madeBox.hidden = false;
  f.paint();
  assert.ok(row('v3').madeBox.classList.contains('cx-ready'));
  assert.match(CSS, /body\.cx-tl #log \.cx-gallery-strip > \.md\.tool-image:not\(\.cx-ready\) \{\n  position: absolute;\n  visibility: hidden;/, 'an image not loaded takes no room');
  assert.match(CSS, /\.cx-gallery-disc:not\(\.cx-ready\) \{\n  height: 1lh;\n  margin-top: -1lh;/, 'nor the gallery before its first');
  assert.match(CSS, /\.cx-gallery-disc:not\(\.cx-ready\) \.cx-gallery-line,/, 'its line not drawn before it');
});

test("a running group's line that changes its icon swaps it as Codex's page does: the old one fades out over the new one as that fades in", () => {
  let t = 100;
  let evs = [{ type: 'userMessage', text: 'Search, then get totals.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'july grocery prices' }, at: 100 }];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status: 'working' }), now: () => t });
  f.paint();
  const group = () => f.line(/\bcx-group-line\b/);
  const mark = () => group().children.find((c) => /\bcx-row-icon\b/.test(c.className));
  assert.deepEqual(mark().children.map((c) => c.className), ['codicon codicon-search']);
  t = 1500;
  evs = [...evs, done('w1', 1400), { type: 'toolCall', id: 'm1', name: 'ledger_get_totals', input: { month: 'July' }, at: 1400,
    mcp: { server: 'ledger', tool: 'get_totals', serverTitle: 'Ledger', toolTitle: 'Get totals' } }];
  f.paint();
  assert.equal(findIn(group(), /cx-line-label/).textContent, 'Get totals', 'the MCP call\'s words, in place');
  assert.ok(!findIn(group(), /cx-slot/).classList.contains('cx-handoff'), 'with no handoff of the words');
  assert.deepEqual(mark().children.map((c) => c.className), ['codicon codicon-search cx-icon-out', 'codicon codicon-extensions cx-receive'],
    'the web search\'s icon fading out over the MCP grid fading in');
  assert.match(CSS, /\.cx-row-icon > \.cx-icon-out \{\n  position: absolute;/, 'over it, in the same place');
  assert.match(CSS, /body:not\(\.vscode-reduce-motion\) \.cx-icon-out \{\n    animation: cx-release 0\.2s ease-out both;/, 'in 0.2 s, not where motion is reduced');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /const going = runs && r\.shown !== undefined && was && !reducedMotion\(\)/, 'where motion is reduced the icon simply changes');
});

test("a read, search or listing still running in a group while its turn runs says the command it runs, as Codex's page writes that row", () => {
  let status = 'working';
  const slow = [{ type: 'read', command: 'cat slow.txt', name: 'slow.txt', path: 'slow.txt' }];
  let evs = [{ type: 'userMessage', text: 'Read a slow file.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, shell('c1', 'echo start', [{ type: 'unknown', command: 'echo start' }], 2), done('c1', 3),
    shell('r1', "/bin/bash -lc 'cat slow.txt'", slow, 4)];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status }), now: () => 5000 });
  f.paint();
  const row = () => [...f.rows.values()].find((r) => r.item.toolId === 'r1');
  assert.deepEqual([row().name.textContent, row().summary.textContent], ['cat slow.txt', ''], 'the command, not Read slow.txt');
  assert.equal(findIn(row().head, /\bcx-row-icon\b/).children[0].className, 'codicon codicon-book', 'with the read\'s icon');
  assert.equal(findIn(f.line(/\bcx-group-line\b/), /cx-line-label/).textContent, 'Reading slow.txt', "the group's line says what it reads");
  status = 'idle';
  f.paint();
  assert.deepEqual([row().name.textContent, row().summary.textContent], ['Read', 'slow.txt'], 'with no turn running, the read\'s own words');
  const [, read] = tools(itemsOf(evs));
  const parts = CT.callParts({ ...read, input: JSON.stringify({ command: 'x', commandActions: [{ type: 'read', command: 'cat a.py', name: 'a.py', path: 'a.py' }, { type: 'search', command: 'rg total', query: 'total' }] }) });
  assert.deepEqual(parts.map((p) => CT.callWords(p, { exploring: true }).name), ['cat a.py', 'rg total'], 'each part, the command Codex read it out of');
  assert.equal(CT.callWords({ ...read, state: 'done' }, { exploring: true }).name, 'Read', 'once done, its words');
  /* A read that failed says it read the file, with no exit code, as Codex's page writes it in a conversation without
     an activity phase of its own. */
  status = 'working';
  evs = [...evs, { type: 'toolResult', id: 'r1', content: 'cat: slow.txt: No such file or directory\nExit code 1', isError: true, at: 6, display: { exitCode: 1 } }];
  f.paint();
  assert.deepEqual([row().name.textContent, row().summary.textContent], ['Read', 'slow.txt']);
});

test("a dynamic tool is named by its own name with its namespace beside it, as Codex's page names it", () => {
  const mapper = require('../../../src/engines/codex/mapper.js');
  const item = { type: 'dynamicToolCall', id: 'd1', namespace: 'orders', tool: 'find_order', arguments: { order: '9' }, status: 'completed', success: true, contentItems: [{ type: 'inputText', text: 'Shipped.' }] };
  const call = mapper.toolCallOf(item);
  assert.deepEqual([call.name, call.namespace, call.input], ['find_order', 'orders', { order: '9' }]);
  assert.equal('namespace' in mapper.toolCallOf({ ...item, namespace: null, tool: 'lookup_order' }), false, 'a tool with no namespace has none');
  const got = [];
  const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
  m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
  m.handle('item/started', { threadId: 'th', turnId: 't1', item: { ...item, status: 'inProgress', contentItems: null } });
  const live = got.find((e) => e.type === 'toolCall');
  const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [item] }] }).find((e) => e.type === 'toolCall');
  assert.deepEqual([live && live.name, live && live.namespace, replay && replay.name, replay && replay.namespace], ['find_order', 'orders', 'find_order', 'orders'], 'live and replayed');
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const items = itemsOf([start, { type: 'toolCall', id: 'd1', name: 'find_order', namespace: 'orders', input: { order: '9' }, at: 2 }, done('d1'), shell('c1', 'echo after', null, 4), done('c1', 5)]);
  assert.deepEqual(CT.activityGroups(items).map((g) => g.label), ['Ran a command, find order']);
  assert.deepEqual(CT.callWords(tools(items)[0]), { name: 'Find order', summary: '', icon: '' });
  const tool = (namespace) => ({ kind: 'tool', id: namespace, name: 'find_order', namespace, turn: 't' });
  assert.equal(CT.groupLabel([tool('a'), tool('b'), tool('a')]), 'Find order, find order', 'two tools of one name in two namespaces are two tools');
});

test("the images a turn looked at are one gallery after the group they came in, which they do not part, as Codex's page shows them", () => {
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  const evs = [{ type: 'userMessage', text: 'Look at two pictures.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, shell('c1', 'echo one', null, 2), done('c1', 3),
    ...view('v1', 'pic.png', 4), shell('c2', 'echo two', null, 6), done('c2', 7), ...view('v2', 'pic2.png', 8), { type: 'text', delta: 'Done.', at: 10 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 11 }];
  const items = itemsOf(evs);
  const ids = (names) => names.map((n) => tools(items).find((it) => it.toolId === n).id);
  assert.deepEqual(CT.activityGroups(items).map((g) => [g.label, g.calls]), [['Ran commands', ids(['c1', 'c2'])]], 'the images part no group');
  assert.deepEqual(CT.imageGalleries(items).map((g) => [g.ids, g.after]), [[ids(['v1', 'v2']), ids(['c2'])[0]]], 'one gallery, after the group');
  const again = itemsOf([...evs, { type: 'userMessage', text: 'One more.', at: 20 }, { type: 'turnStart', turnId: 't2', at: 20 }, ...view('v3', 'pic3.png', 21)]);
  assert.equal(CT.imageGalleries(again).length, 2, 'a gallery of its own after your next message');
  const f = fakeLog(() => items, { now: () => 50 });
  for (const r of f.entries()) if (r.madeBox) r.madeBox.hidden = false;
  f.paint();
  const order = f.log.children.map((c) => { const r = [...f.rows.values()].find((x) => x.el === c); return r && r.item.kind === 'tool' ? r.item.toolId : null; }).filter(Boolean);
  assert.deepEqual(order, ['c1', 'c2', 'v1', 'v2'], 'the gallery after both commands');
  const row = (n) => [...f.rows.values()].find((r) => r.item.toolId === n);
  assert.equal(row('v1').name.textContent, 'Viewed 2 images', 'its first row says how many');
  const strip = findIn(row('v1').el, /\bcx-gallery-strip\b/);
  assert.deepEqual(strip && strip.children, [row('v1').madeBox, row('v2').madeBox], 'under it, both images side by side');
  const disc = findIn(row('v1').el, /\bcx-gallery-disc\b/);
  assert.equal(disc.getAttribute('aria-hidden'), 'false', 'open at first');
  assert.ok(row('v2').el.classList.contains('cx-gallery-more') && !row('v1').el.classList.contains('cx-gallery-more'), "the other image's row put away");
  let stopped = false;
  row('v1').head.listeners.click[0]({ stopPropagation: () => { stopped = true; } });
  assert.equal(disc.getAttribute('aria-hidden'), 'true', 'a click on the row folds the images');
  assert.equal(stopped, true, "and goes no further, so chat.js does not open the row's input and result");
  assert.match(CSS, /body\.cx-tl #log \.tool\.cx-gallery-more \{\n  display: none !important;/);
  assert.match(CSS, /\.cx-gallery-strip \{\n  display: flex;\n  align-items: flex-start;\n  gap: 4px;/, '4px apart');
  assert.match(CSS, /max-height: 80px;\n  margin: 0;\n  border-radius: 8px;/, 'at most 80px high, with round corners');
  assert.match(CSS, /\.cx-gallery-line \{\n  position: relative;\n  min-width: 0;\n  margin: 12px 0 0 7px;/, '12px under the row');
});

test("a skill is a folder under .codex/skills, .agents/skills or a plugin's, as Codex's page finds it; any other SKILL.md is a file read", () => {
  const pick = (s) => (s ? { id: s.skillId, plugin: s.pluginId, market: s.marketplace, system: s.isSystem, definition: s.definition } : null);
  const S = (p, cwd) => pick(CT.skillInfo(p, cwd));
  assert.deepEqual(S('.codex/skills/demo-notes/SKILL.md'), { id: 'demo-notes', plugin: null, market: null, system: false, definition: true });
  assert.deepEqual(S('/h/.agents/skills/group/inner/SKILL.md'), { id: 'inner', plugin: null, market: null, system: false, definition: true }, 'the folder holding SKILL.md');
  assert.deepEqual(S('/h/.codex/skills/.system/internal-knowledge/SKILL.md'), { id: 'internal-knowledge', plugin: null, market: null, system: true, definition: true });
  assert.deepEqual(S('/h/.codex/skills/_import/x/SKILL.md'), { id: 'x', plugin: null, market: null, system: false, definition: true });
  assert.deepEqual(S('plugins/acme/skills/fmt/SKILL.md'), { id: 'fmt', plugin: 'acme', market: null, system: false, definition: true });
  assert.deepEqual(S('/h/.codex/plugins/cache/openai-curated/acme/1.2.0/skills/fmt/SKILL.md'), { id: 'fmt', plugin: 'acme', market: 'openai-curated', system: false, definition: true });
  assert.deepEqual(S('plugins/acme/SKILL.md'), { id: 'acme', plugin: 'acme', market: null, system: false, definition: true }, "a plugin's own SKILL.md");
  assert.deepEqual(S('SKILL.md', '/h/.codex/skills/demo'), { id: 'demo', plugin: null, market: null, system: false, definition: true }, 'read against the folder the command ran in');
  assert.equal(S('.codex/skills/demo/scripts/run.sh').definition, false, 'a file of a skill other than its SKILL.md');
  assert.deepEqual([S('skills/demo/SKILL.md'), S('/w/proj/skills/demo/SKILL.md'), S('/w/proj/README.md')], [null, null, null], 'a SKILL.md anywhere else is no skill');
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const cat = (id, p, at) => [shell(id, `cat ${p}`, [{ type: 'read', command: `cat ${p}`, name: 'SKILL.md', path: p }], at), done(id, at + 1)];
  const items = itemsOf([start, ...cat('r1', 'skills/demo/SKILL.md', 2), ...cat('r2', '.codex/skills/demo-notes/SKILL.md', 4), ...cat('r3', 'plugins/acme/skills/fmt/SKILL.md', 6)]);
  assert.deepEqual(CT.activityGroups(items).map((g) => g.label), ['Loaded tools, read files'], "two skills loaded and one file read");
  assert.deepEqual(tools(items).map((it) => { const w = CT.callWords(it); return `${w.name} ${w.summary} ${w.icon}`; }), ['Read SKILL.md book', 'Read Demo Notes skill tools', 'Read Fmt skill tools']);
  const factory = itemsOf([start, ...cat('r9', '/h/.codex/plugins/cache/openai-curated/defense-factory/1.0/skills/open-defense-factory/SKILL.md', 2)]);
  assert.equal(CT.callWords(tools(factory)[0]).summary, 'Daybreak Defense Factory skill', "one of Codex's own plugins' skills by the name Codex's page gives it");
  assert.equal(CT.rowIcon(tools(itemsOf([start, ...cat('k1', 'internal/.system/internal-knowledge/SKILL.md', 2)]))[0]), 'book', 'the knowledge skill only where Codex keeps it');
});

test("on a Codex page the line over the message box saying a turn works is put away but for Sleeping, as Codex's page has no such line", () => {
  assert.match(CSS, /body\.cx-tl\[data-agent="Codex"\] #status\.working:not\(\.cx-sleeping\) \{\n  display: none;\n\}/);
  const status = fakeEl('div');
  const body = fakeEl('body');
  let watch = null;
  const saved = { document: global.document, MutationObserver: global.MutationObserver };
  global.document = { body, getElementById: (id) => (id === 'status' ? status : null), addEventListener() {} };
  global.MutationObserver = class { constructor(fn) { watch = fn; } observe() {} };
  try {
    CT.create({ el: (tag, cls) => { const e = fakeEl(tag); if (cls) e.className = cls; return e; }, icon: () => fakeEl('i'), entries: () => [], head: () => null });
    status.className = 'working';
    status.textContent = 'Working · 3s';
    watch();
    assert.ok(!status.classList.contains('cx-sleeping'), 'a working line is put away');
    status.textContent = 'Sleeping 18s';
    watch();
    assert.ok(status.classList.contains('cx-sleeping'), "Sleeping stays, as Codex's page writes it there");
    status.textContent = 'Working · 4s';
    watch();
    assert.ok(!status.classList.contains('cx-sleeping'));
  } finally {
    global.document = saved.document;
    global.MutationObserver = saved.MutationObserver;
  }
  assert.match(PAGE, /statusEl\.className = 'working';/, "chat.js's working line has the class this puts away");
});

/* ---------- the conversation detail mode ---------- */

const echo = (id, line, at) => shell(id, `/bin/bash -lc '${line}'`, [{ type: 'unknown', command: line }], at);
const failedAs = (id, at, code = 3) => ({ type: 'toolResult', id, content: `Exit code ${code}`, isError: true, at, display: { exitCode: code } });

test("the detail mode is Codex's three, STEPS_EXECUTION drawn as STEPS_COMMANDS and anything else the default, as Codex's page reads its setting", () => {
  assert.deepEqual(CT.DETAIL_MODES, ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  assert.deepEqual(['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION', undefined, 'everyday', ''].map(CT.detailLevel),
    ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS']);
});

test("in the everyday detail mode a command is named only as one, however it ended, as Codex's page names it there; other rows say the same as in the default", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const items = itemsOf([start, echo('c1', 'echo one', 2), done('c1', 3), echo('c2', "sh -c 'exit 3'", 4), failedAs('c2', 5),
    shell('d1', "/bin/bash -lc 'touch made.txt'", [{ type: 'unknown', command: 'touch made.txt' }], 6),
    { type: 'toolResult', id: 'd1', content: 'The command was declined.', isError: true, at: 7, display: { exitCode: null } },
    shell('r1', 'cat README.md', [{ type: 'read', command: 'cat README.md', name: 'README.md', path: 'README.md' }], 8), done('r1', 9),
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'march grocery prices' }, at: 10 }, done('w1', 11),
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: notes.txt\n+first\n*** End Patch', path: 'notes.txt' }, at: 12 }, done('p1', 12),
    echo('s1', 'sleep 30; echo late', 13)]);
  const [ok, failed, declined, read, web, patch, running] = tools(items);
  const both = (it, o = {}) => [CT.callWords(it, o), CT.callWords(it, { ...o, prose: true })].map((w) => `${w.name}|${w.summary}`);
  assert.deepEqual(both(ok), ['Ran|echo one', 'Ran command|']);
  assert.deepEqual(both(failed), ["Command failed|(sh -c 'exit 3')", 'Ran command|'], "one that failed is Ran command too, as Codex's page writes it there");
  assert.deepEqual(both(declined), ["Declined|/bin/bash -lc 'touch made.txt'", 'Ran command|'], 'and one that was declined');
  assert.deepEqual(both(running, { now: 16000 }), ['Running|sleep 30; echo late', 'Running command|']);
  assert.equal(CT.callWords(running, { now: 16000, prose: true }).after, undefined, 'without how long it has run');
  assert.deepEqual(both(running, { background: true }), ['Started background terminal with|sleep 30; echo late', 'Started background terminal|']);
  assert.deepEqual(both({ ...ok, state: 'aborted' }), ['Stopped|echo one', 'Stopped command|']);
  assert.deepEqual(both(running, { stopped: true }), [`${CT.UNKNOWN_END}|`, `${CT.UNKNOWN_END}|`], 'a command whose turn was stopped while it ran says the same in both');
  assert.equal(CT.callWords(ok, { prose: true }).icon, 'terminal', 'with the same icon');
  for (const it of [read, web]) assert.deepEqual(CT.callWords(it, { prose: true }), CT.callWords(it), 'a read and a web search say the same in both');
  assert.deepEqual(both(patch), ['Created file|', 'Created|notes.txt'], "a file change names its file, as Codex's page does where the diff does not show");
});

test("in the everyday detail mode a file change is a row for each file it touches, each saying what was done to it, as Codex's page draws a change whose diff does not show", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const patch = (id, body, at) => ({ type: 'toolCall', id, name: 'apply_patch', input: { patchText: `*** Begin Patch\n${body}\n*** End Patch` }, at });
  const items = itemsOf([start, patch('p1', '*** Add File: a.txt\n+alpha\n*** Add File: docs/b.txt\n+beta', 2), done('p1', 2),
    patch('p2', '*** Update File: report.py\n@@\n-a\n+b\n*** Delete File: old.txt', 3), done('p2', 3)]);
  const [two, mixed] = tools(items);
  assert.deepEqual(CT.callParts(two).map((p) => p.cxFile.path), ['a.txt', 'docs/b.txt'], 'in the default too, each file its row');
  const parts = CT.callParts(two, { prose: true });
  assert.deepEqual(parts.map((p) => [p.id, p.cxOf, p.cxFile.path, p.cxFile.kind]), [[`${two.id}:0`, two.id, 'a.txt', 'add'], [`${two.id}:1`, two.id, 'docs/b.txt', 'add']]);
  assert.deepEqual(parts.map((p) => CT.callWords(p, { prose: true })).map((w) => `${w.name} ${w.summary} ${w.icon}`), ['Created a.txt edit', 'Created b.txt edit'], 'each by its name');
  assert.deepEqual(CT.callParts(mixed, { prose: true }).map((p) => `${CT.callWords(p, { prose: true }).name} ${CT.callWords(p, { prose: true }).summary}`), ['Edited report.py', 'Deleted old.txt']);
  const file = CT.callParts(two, { prose: true })[0];
  assert.deepEqual(['running', 'error', 'aborted'].map((state) => CT.callWords({ ...file, state }, { prose: true }).name), ['Creating', 'Rejected', 'Stopped creating']);
  const groups = CT.activityGroups(CT.expandCalls(items, { prose: true }), { prose: true });
  assert.deepEqual(groups.map((g) => [g.label, g.calls.length]), [['Edited files', 4]], "the files' rows are one group, Edited files, as before");
  assert.deepEqual(CT.activityGroups(items).map((g) => g.label), ['Edited files'], 'and in the default');
});

test("a turn's change card, which comes in where the turn first changed a file, does not part the turn's calls into two groups, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const items = itemsOf([start, echo('c1', 'echo start', 2), done('c1', 3),
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: c.txt\n+gamma\n*** End Patch' }, at: 4 }, done('p1', 4),
    { type: 'other', kind: 'turn/diff/updated', id: 'diff:t', text: 'diff --git a/c.txt b/c.txt\nnew file mode 100644\n--- /dev/null\n+++ b/c.txt\n@@ -0,0 +1 @@\n+gamma', detail: { files: [{ path: 'c.txt', kind: 'add', added: 1, removed: 0 }] }, at: 5 },
    shell('r1', 'cat README.md', [{ type: 'read', command: 'cat README.md', name: 'README.md', path: 'README.md' }], 6), done('r1', 7),
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'march grocery prices' }, at: 8 }, done('w1', 9)]);
  const card = items.find((it) => it.otherKind === 'turn/diff/updated');
  assert.equal(CT.groupRole(card), 'card');
  const groups = CT.activityGroups(items);
  assert.deepEqual(groups.map((g) => g.label), ['Edited a file, read files, ran a command, searched the web']);
  assert.ok(!groups[0].ids.includes(card.id), 'the card is not in the group');
  const image = { type: 'toolCall', id: 'v1', name: 'read', input: { path: 'chart.png' }, at: 10 };
  const shown = itemsOf([start, echo('c1', 'echo one', 2), done('c1', 3), { type: 'other', kind: 'turn/diff/updated', id: 'diff:t', text: 'x', detail: { files: [] }, at: 4 },
    echo('c2', 'echo two', 5), done('c2', 6), image, done('v1', 11)]);
  assert.deepEqual(CT.imageGalleries(shown).map((g) => [g.ids.length, !!g.after]), [[1, true]], 'nor does it part the group a gallery follows');
});

test("in the everyday detail mode a running line speaks of a command only as one, and of a search with its words in quotes, as Codex's page writes them there", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const search = (id, query) => shell(id, `rg -n '${query}'`, [{ type: 'search', command: `rg -n '${query}'`, query }], 4);
  const [first, sleeper, slow, words, three, pattern] = tools(itemsOf([start, echo('c1', 'echo first', 2), done('c1', 3), echo('c2', 'sleep 6; echo second', 4),
    shell('r1', 'cat slow.txt', [{ type: 'read', command: 'cat slow.txt', name: 'slow.txt', path: 'slow.txt' }], 5), search('s1', 'total|rent'), search('s2', 'a|b|c'), search('s3', 'tot.*l')]));
  assert.equal(CT.runningLabel(sleeper), 'Running sleep 6; echo second');
  assert.equal(CT.runningLabel(sleeper, { prose: true }), 'Running command');
  assert.equal(CT.runningLabel(slow, { prose: true }), 'Reading slow.txt', 'a read says what it reads in both');
  assert.deepEqual([words, three, pattern].map((it) => CT.runningLabel(it, { prose: true })), ['Searching for “total” and “rent”', 'Searching for “a”, “b”, and “c”', 'Searching for “tot.*l”']);
  assert.equal(CT.runningLabel(words), 'Searching for total|rent', 'as it stands in the default');
  assert.deepEqual(['total', "'total'", 'to\\.tal', 'a\\db', 'x|y.z'].map(CT.quotedTerms), ['“total”', '“total”', '“to.tal”', '“a\\db”', '“x|y.z”']);
  const running = itemsOf([start, echo('c1', 'echo first', 2), done('c1', 3), echo('c2', 'sleep 6; echo second', 4)]);
  assert.deepEqual(CT.activityGroups(running, { prose: true }).map((g) => g.label), ['Running command'], "a group's line while its command runs");
  assert.deepEqual(CT.activityGroups(running).map((g) => g.label), ['Running sleep 6; echo second']);
  const exploring = itemsOf([start, echo('c1', 'echo first', 2), done('c1', 3), shell('r1', 'cat slow.txt', [{ type: 'read', command: 'cat slow.txt', name: 'slow.txt', path: 'slow.txt' }], 5)]);
  const slowRead = tools(exploring)[1];
  assert.equal(CT.callWords(slowRead, { exploring: true }).name, 'cat slow.txt', 'a read running in a group says the command it runs');
  assert.equal(CT.callWords(slowRead, { exploring: true, prose: true }).name, 'Reading slow.txt', 'and in the everyday mode what it reads');
  void first;
});

test("in the everyday detail mode a run of a command is Ran command · N runs, and a compaction speaks of optimizing the conversation, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const exp = (items) => CT.expandCalls(items);
  const ran = (id, at) => ({ type: 'toolResult', id, content: 'ok', isError: false, at, display: { exitCode: 0 } });
  const items = exp(itemsOf([start, echo('c1', 'echo same', 2), ran('c1', 3), echo('c2', 'echo same', 4), ran('c2', 5), echo('c3', 'echo other', 6), ran('c3', 7)]));
  assert.deepEqual(CT.repeatRuns(items).map((r) => `${r.label} · ${r.count} ${r.unit}`), ['echo same · 2 runs']);
  assert.deepEqual(CT.repeatRuns(items, { prose: true }).map((r) => `${r.label} · ${r.count} ${r.unit}`), ['Ran command · 2 runs']);
  const c = (status, trigger) => ({ kind: 'compaction', status, trigger });
  assert.deepEqual([c('running'), c('completed', 'auto'), c('completed', 'manual'), c('failed')].map((it) => CT.compactionWords(it, { prose: true })),
    ['Optimizing the conversation', 'Optimized the conversation', 'Context compacted', 'Optimization interrupted']);
  assert.deepEqual([c('running'), c('completed', 'auto'), c('completed', 'manual'), c('failed')].map((it) => CT.compactionWords(it)),
    ['Compacting context', 'Context automatically compacted', 'Context compacted', 'Compaction interrupted'], 'and as they stand in the default');
});

test("a change of the detail mode draws the log again, rows drawn so far as well: in the everyday mode a command's and a file change's rows do not open and a turn's change card is not drawn", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const evs = [{ type: 'userMessage', text: 'Do it.', at: 1 }, { type: 'turnStart', turnId: 't', at: 1 }, echo('c1', 'echo one', 2), done('c1', 3),
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: notes.txt\n+first\n*** End Patch', path: 'notes.txt' }, at: 4 }, done('p1', 4),
    { type: 'turnEnd', reason: 'done', at: 5 }];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status: 'idle' }), now: () => 6000 });
  const card = { el: el('div', 'changes-card tl'), item: { id: 'diff:1', kind: 'other', otherKind: 'turn/diff/updated', files: ['notes.txt'], turn: 't' }, changes: true };
  f.log.append(card.el);
  const fold = { el: el('div', 'compaction'), label: el('span', 'label'), item: { id: 'cmp:1', kind: 'compaction', status: 'completed', trigger: 'auto' } };
  fold.el.append(fold.label);
  f.log.append(fold.el);
  const entries = f.entries;
  let posted = [];
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [...entries(), card, fold], head: () => ({ status: 'idle' }), now: () => 6000,
    api: { postMessage: (m) => posted.push(m) } });
  assert.deepEqual(posted, [{ type: 'cxTimelineReady' }], 'the page tells the host it is there, which sends it the mode');
  const draw = () => { for (const r of entries()) if (r.item.kind === 'tool') page.paintTool(r, r.item); page.paintItem(fold, fold.item); page.paintTimeline(); };
  draw();
  const row = (id) => [...f.rows.values()].find((r) => r.item.toolId === id);
  row('c1').open = true;
  row('c1').el.classList.add('open');
  /* chat.js opens a file change's row once it went through. */
  row('p1').open = true;
  row('p1').el.classList.add('open');
  draw();
  assert.equal(page.detail(), 'STEPS_COMMANDS', 'the default until the host says otherwise');
  assert.deepEqual([row('c1').name.textContent, row('c1').summary.textContent], ['Ran', 'echo one']);
  assert.ok(!card.el.classList.contains('cx-prose-out'), 'the change card is drawn');
  assert.equal(fold.label.textContent, 'Context automatically compacted');
  assert.equal(page.setDetail('STEPS_EXECUTION'), false, 'STEPS_EXECUTION draws nothing anew');
  assert.equal(page.setDetail('STEPS_PROSE'), true);
  assert.equal(page.detail(), 'STEPS_PROSE');
  assert.deepEqual([row('c1').name.textContent, row('c1').summary.textContent], ['Ran command', ''], 'a row drawn before says it anew');
  assert.ok(row('c1').el.classList.contains('cx-noopen') && !row('c1').el.classList.contains('open') && row('c1').open === false, 'and its open card closes, not to open');
  assert.ok(row('p1').el.classList.contains('cx-noopen'), "nor does a file change's row");
  assert.deepEqual([row('p1').name.textContent, row('p1').summary.textContent], ['Created', 'notes.txt'], 'which names its file');
  assert.ok(card.el.classList.contains('cx-prose-out'), "the turn's change card is not drawn");
  assert.equal(fold.label.textContent, 'Optimized the conversation');
  /* chat.js opens a row on a click on its head, which reaches the log; in the everyday mode the click stops at the head. */
  const click = (r, type = 'click', key) => { let stopped = false; for (const fn of r.head.listeners[type] || []) fn({ type, key, stopPropagation() { stopped = true; }, preventDefault() {} }); return stopped; };
  assert.equal(click(row('c1')), true, "a click on the row's head goes no further");
  assert.equal(click(row('c1'), 'keydown', 'Enter'), true, 'nor Enter on it');
  page.setDetail('STEPS_COMMANDS');
  assert.deepEqual([row('c1').name.textContent, row('c1').summary.textContent], ['Ran', 'echo one'], 'back in the default, the words it had');
  assert.deepEqual([row('p1').name.textContent, row('p1').summary.textContent], ['Created file', ''], 'the change opens on its diff again, as Codex keeps its fold');
  assert.ok(row('p1').open && row('c1').open, 'and the command its card');
  assert.ok(!row('c1').el.classList.contains('cx-noopen') && !card.el.classList.contains('cx-prose-out'));
  assert.equal(click(row('c1')), false, 'and its clicks reach chat.js again');
  assert.equal(fold.label.textContent, 'Context automatically compacted');
  posted = [];
  void posted;
});

test("in the everyday detail mode a command's request is headed Ask permission, its reason standing without the command, with no rule for similar commands, as Codex's page asks there", () => {
  assert.deepEqual(CT.everydayRequest({ heading: 'Terminal', title: "`/bin/bash -lc 'touch made.txt'` requires approval by policy", command: 'touch made.txt' }, true), { command: true, reason: true, edit: false });
  assert.deepEqual(CT.everydayRequest({ heading: 'Terminal', title: 'Allow Codex to run this command?', command: 'touch made.txt' }, true), { command: true, reason: false, edit: false },
    "the engine's own question is no reason: the command stays under it");
  assert.deepEqual(CT.everydayRequest({ heading: 'Terminal', title: 'Do you want Verify totals to run this command?' }, true).reason, false);
  assert.deepEqual(CT.everydayRequest({ heading: 'Edit files', title: 'Allow Codex to edit the following file?' }, true), { command: false, reason: false, edit: true });
  assert.deepEqual(CT.everydayRequest({ heading: 'Terminal', title: 'x' }, false), { command: false, reason: false, edit: false }, 'nothing in the default');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), what: el('div', 'perm-what', 'touch made.txt'), actions: el('div', 'perm-actions'), cardDiff: el('div', 'tool-diff perm-diff', '+a') };
  const label = el('span', 'perm-label', 'Terminal');
  entry.heading.append(label, el('span', 'tool-name', "`/bin/bash -lc 'touch made.txt'` requires approval by policy"));
  entry.heading.querySelector = (sel) => (sel === '.perm-label' ? label : null);
  const button = (id, words) => { const b = el('button', '', words); b.dataset.decision = id; return b; };
  entry.decide = [button('accept', 'Allow once'), button('acceptForSession', 'Allow this conversation'), button('acceptWithExecpolicyAmendment', 'Allow similar commands'), button('decline', 'Deny'), button('cancel', 'Deny and stop the turn')];
  entry.el.append(entry.heading, entry.what, entry.cardDiff, entry.actions);
  log.append(entry.el);
  const item = { id: 'p1', kind: 'permission', requestId: 'r1', request: { heading: 'Terminal', title: "`/bin/bash -lc 'touch made.txt'` requires approval by policy", command: 'touch made.txt' } };
  entry.item = item;
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [entry], head: () => null, now: () => 0 });
  const menu = () => entry.cxMenu.children.map((c) => findIn(c, /cx-req-label/).textContent);
  page.paintRequest(entry, item);
  assert.deepEqual([label.textContent, entry.what.hidden, menu()], ['Terminal', false, ['Allow once', 'Allow similar commands', 'Deny and stop the turn']], 'in the default as before');
  page.setDetail('STEPS_PROSE');
  assert.deepEqual([label.textContent, entry.what.hidden, menu()], ['Ask permission', true, ['Allow once', 'Deny and stop the turn']]);
  assert.equal(entry.cardDiff.hidden, false, "a command's request has no diff to put away");
  page.setDetail('STEPS_COMMANDS');
  assert.deepEqual([label.textContent, entry.what.hidden, menu()], ['Terminal', false, ['Allow once', 'Allow similar commands', 'Deny and stop the turn']], 'back in the default, as before');
});

test("the page takes the detail mode the host sends it ('cxTimelineDetail'), and its stylesheet keeps the everyday mode's rows from opening", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const evs = [{ type: 'turnStart', turnId: 't', at: 1 }, echo('c1', 'echo one', 2), done('c1', 3)];
  const heard = {};
  const saved = global.window;
  global.window = { addEventListener: (type, fn) => { (heard[type] = heard[type] || []).push(fn); } };
  let f;
  try { f = fakeLog(() => itemsOf(evs)); } finally { global.window = saved; }
  f.paint();
  const row = [...f.rows.values()][0];
  assert.equal(row.name.textContent, 'Ran');
  for (const fn of heard.message || []) fn({ data: { type: 'cxTimelineDetail', mode: 'STEPS_PROSE' } });
  assert.equal(f.page.detail(), 'STEPS_PROSE');
  assert.equal(row.name.textContent, 'Ran command', 'the log is drawn again in it');
  for (const fn of heard.message || []) fn({ data: { type: 'somethingElse', mode: 'STEPS_COMMANDS' } });
  assert.equal(f.page.detail(), 'STEPS_PROSE', 'other messages are not its');
  void el;
  assert.match(CSS, /body\.cx-tl #log \.tool\.cx-noopen > \.tool-head \.chev,\nbody\.cx-tl #log \.tool\.cx-noopen > \.tool-body \{\n  display: none;\n\}/);
  assert.match(CSS, /body\.cx-tl #log \.cx-prose-out \{\n  display: none !important;\n\}/);
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.code > \.wrap-code \{\n  display: none;\n\}/, "a reply's code block has no Wrap button there");
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.code pre \{\n  white-space: pre-wrap;/, 'and breaks its long lines');
  assert.match(CSS, /body\.cx-tl\.cx-prose \.cx-where \{\n  display: none !important;\n\}/, 'nor is Work locally over the message box');
  assert.match(PAGE, /addWrapButton\(wrap, wrappedBlocks\.has\(block\+\+\)\);/, "chat.js's Wrap button the stylesheet puts away");
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.plan-card \.code \{\n  display: none;\n\}/, "nor a proposed plan's code blocks");
  assert.match(PAGE, /entry\.el = el\('div', 'plan-card tl'\);/, "the plan's card chat.js draws");
});

test("while Codex reads its own internal knowledge skill, the line it heads says Reading Internal Knowledge; once read, its row says Read Internal Knowledge skill, as Codex's page writes them", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const kb = '/home/u/.codex/skills/.system/internal-knowledge/SKILL.md';
  const other = '/home/u/.codex/skills/demo-notes/SKILL.md';
  const read = (id, p) => shell(id, `cat ${p}`, [{ type: 'read', command: `cat ${p}`, name: 'SKILL.md', path: p }], 2);
  const [knowledge] = tools(itemsOf([start, read('k1', kb)]));
  const [notes] = tools(itemsOf([start, read('n1', other)]));
  assert.equal(CT.runningLabel(knowledge), 'Reading Internal Knowledge', 'without "skill"');
  assert.equal(CT.runningLabel(knowledge, { prose: true }), 'Reading Internal Knowledge', 'in either detail mode');
  assert.equal(CT.runningLabel(notes), 'Reading Demo Notes skill', 'any other skill keeps "skill"');
  assert.equal(CT.callWords(knowledge, { exploring: true, prose: true }).name, 'Reading Internal Knowledge', 'a row running in a group in the everyday mode says what its line says');
  assert.equal(CT.callWords(knowledge, { exploring: true }).name, `cat ${kb}`, 'and in the default the command it runs');
  assert.deepEqual(CT.activityGroups(itemsOf([start, read('k1', kb)])).map((g) => g.label), ['Reading Internal Knowledge'], "a group of one heads it so");
  const [ended] = tools(itemsOf([start, read('k1', kb), done('k1')]));
  const w = CT.callWords(ended);
  assert.deepEqual([w.name, w.summary, w.icon, w.link], ['Read', 'Internal Knowledge skill', 'library', undefined], 'once read, its row names the skill, with no link');
  const [plugin] = tools(itemsOf([start, read('p1', '/home/u/.codex/plugins/cache/m/p/1/skills/internal-knowledge/SKILL.md')]));
  assert.equal(CT.runningLabel(plugin), 'Reading Internal Knowledge skill', "a plugin's skill of that name is not Codex's own");
});

test("a compaction that has run 10 s says This can take a few minutes after its words, in either detail mode, as Codex's page reassures the user", () => {
  const c = (status, at) => ({ kind: 'compaction', status, at, trigger: 'auto' });
  assert.equal(CT.LONG_COMPACTION, 10000);
  assert.equal(CT.compactionWords(c('running', 1000), { now: 10999 }), 'Compacting context');
  assert.equal(CT.compactionWords(c('running', 1000), { now: 11000 }), 'Compacting context · This can take a few minutes');
  assert.equal(CT.compactionWords(c('running', 1000), { now: 11000, prose: true }), 'Optimizing the conversation · This can take a few minutes');
  assert.equal(CT.compactionWords(c('completed', 1000), { now: 99000 }), 'Context automatically compacted', 'once done, nothing after its words');
  assert.equal(CT.compactionWords(c('running'), { now: 99000 }), 'Compacting context', 'nor without its start');
  /* The page: the row's words change once the time comes, with the time the host's. */
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let t = 5000;
  const fold = { el: el('div', 'compaction'), label: el('span', 'label') };
  fold.el.append(fold.label);
  const item = { id: 'cmp:1', kind: 'compaction', status: 'running', at: 1000 };
  fold.item = item;
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [fold], head: () => ({ status: 'working' }), now: () => t });
  page.paintItem(fold, item);
  assert.equal(fold.label.textContent, 'Compacting context');
  t = 11000;
  page.tick();
  assert.equal(fold.label.textContent, 'Compacting context · This can take a few minutes', 'drawn again each second while it runs');
  fold.item = { ...item, status: 'completed', at: 16000 };
  page.paintItem(fold, fold.item);
  assert.equal(fold.label.textContent, 'Context automatically compacted');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /entry\.cxLongTimer = later\(/, 'and at the moment it comes, by a timer of its own');
});

test("the account's usage limit is a line across the log, its words after an ⓘ between two rules, as Codex's page draws it", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const words = "You've hit your usage limit. Try again later.";
  const entry = { el: el('div', 'notice level-info', words) };
  const item = { id: 'n1', kind: 'notice', level: 'info', errorKind: 'usageLimit', text: words };
  assert.equal(CT.usageLimitNotice(item), true);
  assert.equal(CT.usageLimitNotice({ ...item, errorKind: undefined }), false);
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [entry], head: () => null, now: () => 0 });
  page.paintItem(entry, item);
  assert.ok(entry.el.classList.contains('cx-limit'));
  assert.deepEqual(entry.el.children.map((c) => c.className), ['cx-limit-rule', 'cx-limit-label', 'cx-limit-rule']);
  assert.deepEqual(entry.el.children[1].children.map((c) => c.className), ['cx-limit-icon', 'cx-limit-text']);
  assert.ok(findIn(entry.el, /codicon-info/), 'with an ⓘ');
  assert.equal(entry.el.textContent, words, 'its words as they were, which chat.js writes again as they are');
  const before = entry.el.children[1];
  page.paintItem(entry, item);
  assert.equal(entry.el.children[1], before, 'drawn again, it stays');
  const plain = { el: el('div', 'notice level-error', 'Something failed.') };
  page.paintItem(plain, { id: 'n2', kind: 'notice', level: 'error', text: 'Something failed.' });
  assert.ok(!plain.el.classList.contains('cx-limit') && plain.el.children.length === 0, 'any other notice is left as it is');
  assert.match(CSS, /body\.cx-tl #log \.notice\.cx-limit \{\n  container: cx-limit \/ inline-size;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  column-gap: 32px;/);
  assert.match(CSS, /color: color-mix\(in srgb, var\(--vscode-foreground\) 65%, transparent\);/, "in the text's colour at 65%");
  assert.match(CSS, /\.cx-limit-rule \{\n  display: none;\n  flex: 1;\n  min-width: 8px;\n  border-top: 1px solid color-mix\(in oklab, var\(--vscode-foreground\) 8%, transparent\);/);
  assert.match(CSS, /\.cx-limit-label \{\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n  margin: 16px 32px;/);
  assert.match(CSS, /@container cx-limit \(width >= 32rem\) \{\n  \.cx-limit-rule \{\n    display: block;\n  \}\n  \.cx-limit-icon \{\n    display: inline-flex;\n  \}\n  \.cx-limit-label \{\n    margin-inline: 0;/,
    'the rules and the ⓘ only where the log is 32rem wide or more');
});

test("a waiting request is headed by the icon Codex's page heads it with: a terminal, a hand in the everyday detail mode, a pencil for a file change", () => {
  assert.equal(CT.requestIcon({ heading: 'Terminal' }, false), 'terminal');
  assert.equal(CT.requestIcon({ heading: 'Terminal' }, true), CT.HAND);
  assert.equal(CT.requestIcon({ heading: 'Edit files' }, true), 'edit');
  assert.equal(CT.requestIcon({ heading: 'Network' }, false), '');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const card = (heading) => {
    const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), what: el('div', 'perm-what', 'touch made.txt'), actions: el('div', 'perm-actions'), cardDiff: el('div', 'tool-diff') };
    const label = el('span', 'perm-label', heading);
    entry.heading.append(label);
    entry.heading.querySelector = (sel) => (sel === '.perm-label' ? label : null);
    const b = el('button', '', 'Allow once');
    b.dataset.decision = 'accept';
    const d = el('button', '', 'Deny');
    d.dataset.decision = 'decline';
    entry.decide = [b, d];
    entry.el.append(entry.heading, entry.what, entry.actions);
    return { entry, label };
  };
  const cmd = card('Terminal');
  const edit = card('Edit files');
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [cmd.entry, edit.entry], head: () => null, now: () => 0 });
  const req = (heading) => ({ id: `p-${heading}`, kind: 'permission', requestId: heading, request: { heading, title: 'x requires approval by policy', command: 'touch made.txt' } });
  cmd.entry.item = req('Terminal');
  edit.entry.item = req('Edit files');
  page.paintRequest(cmd.entry, cmd.entry.item);
  page.paintRequest(edit.entry, edit.entry.item);
  const iconOf = (label) => { const m = findIn(label, /\bcx-req-icon\b/); return m ? (findIn(m, /codicon-|cx-hand/) || {}).className : null; };
  assert.equal(iconOf(cmd.label), 'codicon codicon-terminal');
  assert.equal(cmd.label.textContent, 'Terminal', 'before its words');
  assert.equal(iconOf(edit.label), 'codicon codicon-edit');
  page.setDetail('STEPS_PROSE');
  assert.equal(iconOf(cmd.label), 'cx-hand', 'a hand there, drawn by this page');
  assert.equal(cmd.label.textContent, 'Ask permission');
  page.setDetail('STEPS_COMMANDS');
  cmd.entry.item = { ...req('Terminal'), decision: 'accept' };
  page.paintRequest(cmd.entry, cmd.entry.item);
  assert.equal(iconOf(cmd.label), null, 'none once answered');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.doesNotMatch(SRC, /M12\.6683 4\.16699/, "the hand is this page's own drawing");
  assert.match(CSS, /\.cx-req-icon \{\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 18px;\n  height: 18px;\n  color: inherit;/, "in an 18px cell, in its words' colour");
  assert.match(CSS, /body\.cx-tl \.permission\.cx-asking \.perm-title \.perm-label \{\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;/, '8px before them');
});

test("a row's file is a link, as Codex's page links it: the file a read is of, and the file a change touched where its diff does not show; a click opens it and goes no further", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const read = shell('r1', 'cat README.md', [{ type: 'read', command: 'cat README.md', name: 'README.md', path: 'README.md' }], 2);
  read.input.cwd = '/w/expense-tracker';
  const [r] = tools(itemsOf([start, read, done('r1')]));
  assert.deepEqual(CT.callWords(r).link, { text: 'README.md', path: '/w/expense-tracker/README.md', tip: 'README.md' }, 'its name, the path Codex gave in its tip, opened in the folder it ran in');
  const abs = shell('r2', 'cat /w/a.py', [{ type: 'read', command: 'cat /w/a.py', name: 'a.py', path: '/w/a.py' }], 2);
  assert.deepEqual(CT.callWords(tools(itemsOf([start, abs, done('r2')]))[0]).link, { text: 'a.py', path: '/w/a.py', tip: '/w/a.py' });
  const searched = shell('s1', 'rg total', [{ type: 'search', command: 'rg total', query: 'total', path: 'src' }], 2);
  assert.equal(CT.callWords(tools(itemsOf([start, searched, done('s1')]))[0]).link, undefined, 'a search links nothing');
  const patch = { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: /w/notes.txt\n+first\n*** End Patch' }, at: 3 };
  const [p] = tools(itemsOf([start, patch, done('p1', 4)]));
  const words = (o) => { const w = CT.callWords(p, o); return [w.name, w.summary, w.link ? w.link.path : null]; };
  assert.deepEqual(words({ open: true }), ['Created file', '', null], 'open on its diff, the row says what was done, the diff naming the file');
  assert.deepEqual(words({ open: false }), ['Created', 'notes.txt', '/w/notes.txt'], 'folded, what was done and the file');
  assert.deepEqual(words({ prose: true }), ['Created', 'notes.txt', '/w/notes.txt'], 'and in the everyday mode');
  assert.deepEqual(CT.callWords({ ...p, state: 'running' }, { open: true }).name, 'Creating', 'while it applies');
  /* The page: the link in the row, its tip, and its click. */
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const row = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary file-link', 'README.md'), dir: el('span', 'dir') };
  row.summary.dataset.path = '/w/expense-tracker/README.md';
  row.head.append(row.name, row.summary, row.dir);
  row.el.append(row.head);
  log.append(row.el);
  row.item = r;
  const posted = [];
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [row], head: () => null, now: () => 0, api: { postMessage: (m) => posted.push(m) } });
  page.paintTool(row, r);
  const link = findIn(row.summary, /\bcx-file-link\b/);
  assert.ok(link, 'the name is a link');
  assert.deepEqual([row.name.textContent, row.summary.textContent, link.getAttribute('role'), link.tabIndex], ['Read', 'README.md', 'link', 0]);
  assert.deepEqual([link.dataset.tip, link.dataset.tipMono], ['README.md', 'true'], 'its tip the path, in the editor font');
  assert.ok(!row.summary.classList.contains('file-link') && row.summary.dataset.path === undefined, "chat.js's link over all the row's words gives way to it");
  page.paintTool(row, r);
  assert.equal(findIn(row.summary, /\bcx-file-link\b/), link, 'drawn again, the same link stays');
  const fire = (type, key) => { let stopped = false; for (const fn of link.listeners[type] || []) fn({ type, key, target: link, stopPropagation() { stopped = true; }, preventDefault() {} }); return stopped; };
  assert.equal(fire('click'), true, 'a click stops at the link, not opening the row');
  assert.deepEqual(posted.pop(), { type: 'openFile', path: '/w/expense-tracker/README.md', line: 0, col: 0 }, 'and opens the file');
  fire('keydown', 'Enter');
  assert.equal(posted.pop().type, 'openFile', 'as Enter does');
  assert.match(CSS, /body\.cx-tl #log \.cx-file-link \{\n  color: var\(--muted\);\n  text-decoration-line: underline;\n  text-decoration-style: dotted;\n  text-decoration-thickness: 0\.5px;\n  text-underline-offset: 2px;\n  cursor: pointer;/);
  assert.match(CSS, /body\.cx-tl #log \.cx-file-link:hover,\nbody\.cx-tl #log \.cx-file-link:focus-visible \{\n  color: var\(--vscode-foreground\);/);
  assert.match(CSS, /\.cx-tip\.cx-tip-mono \{[^}]*font-family: var\(--vscode-editor-font-family, monospace\);/);
});

test("in the everyday detail mode a click on a file's link opens it, though the row itself does not open", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const evs = [start, { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: /w/notes.txt\n+first\n*** End Patch' }, at: 3 }, done('p1', 4)];
  const f = fakeLog(() => itemsOf(evs));
  f.page.setDetail('STEPS_PROSE');
  f.paint();
  const row = [...f.rows.values()].find((x) => x.item.kind === 'tool');
  const link = findIn(row.summary, /\bcx-file-link\b/);
  assert.ok(link && row.el.classList.contains('cx-noopen'));
  let stopped = false;
  for (const fn of row.head.listeners.click || []) fn({ type: 'click', target: { closest: (s) => (s === '.cx-file-link' ? link : null) }, stopPropagation() { stopped = true; }, preventDefault() {} });
  assert.equal(stopped, false, "the row's head lets a click on the link through to it");
});

test("in the default detail mode a change to several files is a row for each, each open on its own file's diff, folding apart, its counts at its end once folded", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const evs = [{ type: 'userMessage', text: 'Create two files.', at: 1 }, { type: 'turnStart', turnId: 't', at: 1 },
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: /w/a.txt\n+alpha\n*** Add File: /w/b.txt\n+beta\n+gamma\n*** End Patch' }, at: 2 }, done('p1', 3)];
  const items = itemsOf(evs);
  const p = tools(items)[0];
  const [a, b] = CT.callParts(p);
  assert.deepEqual(CT.diffFiles(CT.fileChange(p.change, a.cxFile, a.cxPart)).map((x) => [x.name, x.added]), [['a.txt', 1]], "the first file's part of the change");
  assert.deepEqual(CT.diffFiles(CT.fileChange(p.change, b.cxFile, b.cxPart)).map((x) => [x.name, x.added]), [['b.txt', 2]]);
  assert.deepEqual(CT.fileCounts(p.change, b.cxFile, b.cxPart), { added: 2, removed: 0 });
  /* The page: chat.js's row is the first file's, open (as chat.js opens a change once it went through), with a box for
     its diff; this page draws a row for the second. */
  const f = fakeLog(() => itemsOf(evs));
  const row = f.entries().find((x) => x.item.kind === 'tool');
  row.diffBox = el('div', 'tool-diff');
  row.el.append(row.diffBox);
  row.open = true;
  row.el.classList.add('open');
  const saved = global.document;
  global.document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; }, getElementById: () => null };
  try { f.paint(); } finally { global.document = saved; }
  const second = f.log.children.find((c) => /\bcx-part\b/.test(c.className));
  assert.ok(second, "the second file's row follows chat.js's");
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['Created file', ''], 'the first open on its diff');
  assert.deepEqual(findIn(row.diffBox, /\bcx-diff-name\b/).textContent, 'a.txt', "which is the first file's alone");
  assert.equal(row.diffBox.children.filter((c) => /cx-diff-file/.test(c.className)).length, 1);
  assert.deepEqual([findIn(second, /\btool-name\b/).textContent, findIn(second, /\btool-summary\b/).textContent], ['Created file', ''], 'the second open as well');
  assert.ok(/\bopen\b/.test(second.className));
  assert.deepEqual(findIn(findIn(second, /\btool-diff\b/), /\bcx-diff-name\b/).textContent, 'b.txt', 'on its own diff');
  /* Folding the second: a click on its head. */
  const head = findIn(second, /\bcx-part-head\b/);
  for (const fn of head.listeners.click || []) fn({ type: 'click', target: head, stopPropagation() {}, preventDefault() {} });
  assert.ok(!/\bopen\b/.test(second.className), 'it folds');
  assert.deepEqual([findIn(second, /\btool-name\b/).textContent, findIn(second, /\btool-summary\b/).textContent], ['Created', 'b.txt'], 'naming its file');
  const stats = findIn(second, /\bcx-file-stats\b/);
  assert.ok(stats && !stats.hidden);
  assert.deepEqual([findIn(stats, /\bn-add\b/).textContent, findIn(stats, /\bn-del\b/).textContent, findIn(stats, /\bcx-file-dot\b/).className], ['+2', '-0', 'cx-file-dot cx-file-added'], 'and its counts, a blue dot for a file it created');
  assert.ok(/\bopen\b/.test(row.el.className) && row.name.textContent === 'Created file', 'the first stays open');
  assert.deepEqual(CT.activityGroups(CT.expandCalls(items)).map((g) => [g.label, g.calls.length]), [['Edited files', 2]], 'the two are one group, Edited files');
});

test("a row in a group stays in it when chat.js draws it anew on a click that opens or folds it, before the log is drawn again", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const evs = [start, echo('c1', 'echo a', 2), done('c1', 3), echo('c2', 'echo b', 4), done('c2', 5)];
  const f = fakeLog(() => itemsOf(evs));
  f.paint();
  const row = [...f.rows.values()].find((r) => r.item.toolId === 'c1');
  assert.ok(row.el.classList.contains('cx-in-group') && row.el.classList.contains('cx-group-out'), 'in its group, folded under its line');
  row.el.className = 'tool tl state-done open';
  f.page.paintTool(row, row.item);
  assert.ok(row.el.classList.contains('cx-in-group') && row.el.classList.contains('cx-group-out'), "chat.js's own classes written anew, the row keeps its place");
});

test("a turn whose only work is the model's answered question has no Worked for, as Codex's page leaves the question in the log", () => {
  const ask = { id: 'q1', kind: 'other', otherKind: 'agentMessage', answered: true, turn: 't1' };
  const figures = { id: 'f1', kind: 'figures', turn: 't1', durationMs: 3000 };
  const asked = [{ id: 'u1', kind: 'user', turn: 't1' }, ask, figures];
  assert.equal(CT.workFolds(asked).size, 0, 'the answered question stands in the log');
  const worked = [{ id: 'u1', kind: 'user', turn: 't1' }, ask, { id: 'c1', kind: 'tool', name: 'shell', turn: 't1' }, figures];
  assert.deepEqual([...CT.workFolds(worked).values()][0].ids, ['q1', 'c1'], 'with other work in the turn it folds with that work');
  const open = [{ id: 'u1', kind: 'user', turn: 't1' }, { ...ask, answered: false }, figures];
  assert.equal(CT.workFolds(open).size, 0, 'an unanswered question stays out of the fold');
});
