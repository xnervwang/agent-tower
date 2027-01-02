// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log (media/codex-timeline.js and the page around it): that its calls, a turn's work and a
 * reasoning summary are drawn as the Claude Code panel's new look draws them, each call a row of its own with no line
 * gathering them and no Worked for line folding a turn; what only Codex has over those rows (the galleries of images,
 * a stopped command's Stopped end, the everyday detail mode, the time under a reply); and that the page loads the file
 * and calls it on a Codex page only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const COMPOSER = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
const tools = (items) => items.filter((it) => it.kind === 'tool');
const shell = (id, command, actions, at = 2) => ({ type: 'toolCall', id, name: 'shell', input: { command, ...(actions ? { commandActions: actions } : {}) }, at });
const done = (id, at = 3, content = 'ok') => ({ type: 'toolResult', id, content, isError: false, at });
const mcp = (id, tool = 'change_row', at = 2) => ({ type: 'toolCall', id, name: `work_plan_${tool}`, input: { row: '1' }, at,
  mcp: { server: 'work_plan', tool, serverTitle: 'Work Plan', toolTitle: tool === 'change_row' ? 'Change a work plan row' : 'Add a work plan row' } });

test('a command is named without the shell it was handed to: Codex\'s own parse first, else the line unwrapped', () => {
  assert.equal(CT.unwrapShell("/bin/bash -lc 'ls -la'"), 'ls -la');
  assert.equal(CT.unwrapShell('bash -c "echo \\"hi\\""'), 'echo "hi"');
  assert.equal(CT.unwrapShell("/bin/zsh -lc 'echo '\\''x'\\'''"), "echo 'x'");
  assert.equal(CT.unwrapShell('python3 x.py'), 'python3 x.py');
  assert.equal(CT.shellCommand(JSON.stringify({ command: "/bin/bash -lc 'touch a'", commandActions: [{ type: 'unknown', command: 'touch a' }] })), 'touch a');
  assert.equal(CT.shellCommand({ command: 'x', commandActions: [{ type: 'unknown', command: 'git status' }, { type: 'unknown', command: 'git diff' }] }), 'git status && git diff');
  assert.equal(CT.shellCommand({ command: "/bin/bash -lc 'sleep 30; echo imported'" }), 'sleep 30; echo imported');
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

test('an ended turn leaves its work in the log, under no Worked for line, as the Claude Code panel\'s new look draws a turn', () => {
  const items = itemsOf(TURN);
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  const rows = items.map((it) => {
    const r = { el: el('div', it.kind), item: it };
    if (it.kind === 'tool') { r.head = el('div', 'tool-head'); r.name = el('span', 'tool-name'); r.summary = el('span', 'tool-summary'); r.dir = el('span', 'dir'); r.dir.hidden = true; r.head.append(r.name, r.summary, r.dir); r.el.append(r.head); }
    log.append(r.el);
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => null, now: () => 200000 });
  for (const r of rows) if (r.item.kind === 'tool') page.paintTool(r, r.item);
  page.paintTimeline();
  assert.equal(log.children.find((c) => /\bcx-work-line\b/.test(c.className)), undefined, 'no Worked for line');
  assert.equal(rows.filter((r) => r.el.classList.contains('cx-work-out') || r.el.classList.contains('cx-group-out')).length, 0, 'nothing folded under one');
  assert.equal(log.children.find((c) => /\bcx-group-line\b/.test(c.className)), undefined, 'no line gathers its calls: each is a row of its own');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.ok(!SRC.includes('workFolds') && !SRC.includes('activityGroups'), 'the page draws no fold of a turn\'s work, nor groups of calls');
});

test('the time under a reply reads as Codex\'s page writes it, and no line of Codex\'s goes between messages far apart in time', () => {
  const now = new Date(2026, 11, 13, 22, 30).getTime();
  assert.equal(CT.replyTime(new Date(2026, 11, 13, 5, 8).getTime(), now), '5:08 AM');
  assert.equal(CT.replyTime(new Date(2026, 10, 19, 18, 3).getTime(), now), 'Nov 19, 6:03 PM');
  assert.equal(CT.daySeparators, undefined, "the page's own date line goes where the day changes");
  assert.equal(CT.dayParts, undefined);
});

test("the working line names a command still running out of view Shell, as the command's own row is named, and any other call by its name", () => {
  assert.deepEqual(['shell', 'exec_command', 'bash', 'local_shell'].map(CT.clockName), ['Shell', 'Shell', 'Shell', 'Shell']);
  assert.equal(CT.clockName('apply_patch'), 'apply_patch');
  assert.equal(CT.clockName(''), 'tool');
});

test('the page loads codex-timeline.js and its styles, and draws with it on a Codex page only', () => {
  const conv = { id: 'thr-1', engine: 'codex', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  const html = chat.panel.webview.html;
  chat.dispose();
  assert.match(html, /<link rel="stylesheet" href="[^"]*media\/codex-timeline\.css">/);
  assert.ok(html.indexOf('media/codex-timeline.js') > 0 && html.indexOf('media/codex-timeline.js') < html.indexOf('media/chat.js'), 'before chat.js');
  assert.match(PAGE, /const CT = LOOK === 'codex' && window\.CodexTimeline \? window\.CodexTimeline\.create\(/);
  assert.match(PAGE, /if \(CT\) CT\.paintTool\(entry, item\);\n        break;/);
  assert.match(PAGE, /if \(CT\) CT\.paintTimeline\(\);/);
  assert.match(PAGE, /if \(CT\) CT\.paintOther\(entry, item\);/);
  assert.match(PAGE, /name: CT \? CT\.clockName\(e\.item\.name\) : e\.item\.name/);
  assert.match(PAGE, /ownFolds: \(\) => !!CT/);
  assert.match(COMPOSER, /placeFolds\(typeof deps\.ownFolds === 'function' && deps\.ownFolds\(\) \? \[\] : entries\);/, "the automatic review fold gives way to the turn's");
  assert.ok(!/body\.cx-tl #log \.tl::before/.test(CSS), "a row keeps the new look's dot and line down the left");
  assert.ok(!/cx-work-out|cx-group-out|cx-rep-out/.test(CSS), 'nothing folds rows away');
});

test('a model change and a rerouted request are lines across the log with their tip', () => {
  assert.deepEqual(CT.dividerOf({ otherKind: 'modelChanged', title: 'Model changed from GPT-6.2 Sol to GPT-5.5.' }), { text: 'Model changed from GPT-6.2 Sol to GPT-5.5.', tip: CT.MODEL_CHANGE_TIP });
  assert.equal(CT.MODEL_CHANGE_TIP, 'Switching models mid-chat may affect response quality and compact context');
  assert.deepEqual(CT.dividerOf({ otherKind: 'model/rerouted', title: 'Your request was routed to GPT-5.2.', text: 'Heads up, your request was re-routed.' }),
    { text: 'Your request was routed to GPT-5.2.', tip: 'Heads up, your request was re-routed.' });
  assert.equal(CT.dividerOf({ otherKind: 'warning', title: 'x' }), null);
});

test("on a Codex page a waiting request stays over the message box, as on the other agents' pages, and Codex adds its keys", () => {
  assert.match(PAGE, /if \(CT\) CT\.paintItem\(entry, item\);\n {4}else if \(RO && [^\n]*\n {4}const share = C\.subagentShare\(item\);/);
  assert.match(PAGE, /menuOpen: \(\) => !!menu/);
  assert.doesNotMatch(CSS, /cx-request-open #composer/, 'the message box stays');
  assert.doesNotMatch(CSS, /\.cx-asking \.q-self/, 'the line counting down to the agent answering by itself is drawn');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action, values: \{\} \}\);/, 'Decline and Esc on a form send nothing in it');
  assert.match(SRC, /const no = \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b && b\.dataset && b\.dataset\.decision === 'decline'/, 'Esc declines a permission request');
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
  assert.deepEqual(CT.IMPLEMENT_WORDS, { question: 'Implement this plan?', yes: 'Yes, implement this plan', no: 'No, and tell Codex what to do differently', skip: 'Skip' },
    "the words of Codex's plan card, which names Codex in the box");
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
  assert.match(PAGE, /command: LOOK === 'codex' \? 'background terminal' : 'background command'/);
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

test("the rows of Codex's own have their tips drawn over the page; a call's row keeps the shared one", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /function tip\(node, text\) \{\n {6}if \(!node\) return;\n {6}node\.removeAttribute\('title'\);/);
  assert.ok((SRC.match(/tip\(entry\.head, entry\.head\.getAttribute\('title'\)/g) || []).length >= 1, 'an other row moves its tip');
  const tool = /    function paintTool\(entry, item\) \{([\s\S]*?)\n    \}\n/.exec(SRC)[1];
  assert.ok(!/\btip\(entry\.(head|summary)/.test(tool), "a call's row keeps the browser's tip, as on the other pages");
  assert.match(SRC, /document\.addEventListener\('mouseover', \(e\) => \{/);
  assert.match(CSS, /\.cx-tip \{\n  position: fixed;/);
  assert.match(PAGE, /parentBar\.querySelector\('\.parent-title'\)\.textContent = p\.title \|\| '';\n {4}if \(CT\) CT\.paintParent\(parentBar, p\);/, "a sub-agent's tab heads its log with its own name, as Codex's page");
});

test('a Codex page draws a plan update as a row with its list and a reasoning summary as a thinking row, as the Claude Code panel\'s new look draws them; a sleep it leaves out', () => {
  const ended = itemsOf(TURN);
  const reasoning = ended.find((it) => it.kind === 'reasoning');
  const plan = ended.find((it) => it.name === 'todowrite');
  assert.deepEqual([CT.unshown(reasoning), CT.unshown(plan)], [false, false], 'the summary and the plan update are drawn');
  assert.equal(CT.unshown(ended.find((it) => it.name === 'websearch')), false, 'a call is');
  assert.equal(CT.unshown({ kind: 'tool', name: 'sleep' }), true, 'a sleep is not');
  assert.equal(CT.liveReasoning, undefined, 'no summary a running turn is on stands for the working line');
  assert.match(CSS, /body\.cx-tl #log \.cx-unshown \{\n  display: none !important;/);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /mark\(e\.el, 'cx-unshown', unshown\(e\.item\)( \|\| alone)?\);/, 'the page hides what it does not draw');
  assert.ok(!/body\.cx-tl #log [^{]*\.tl::before[^{]*\{\s*display: none;/.test(CSS), "a thinking row keeps the new look's dot");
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

test("an MCP server's form is laid out as the Claude Code panel lays one out: MCP server \u201c<name>\u201d asks for your input, its words, Send and Decline", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  const schema = { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] };
  const ask = (ev) => itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', schema, ...ev }]).find((it) => it.kind === 'question');
  const q = ask({ message: 'ledger: Which currency?', server: 'ledger' });
  assert.equal(q.server, 'ledger', 'the view model keeps the server the engine names');
  assert.deepEqual(CT.mcpForm(q), { server: 'ledger', name: 'ledger', message: 'Which currency?', cancel: false }, "the server's words head it, without its name in front");
  assert.deepEqual(CT.mcpForm(ask({ message: 'ledger: ', server: 'ledger' })), { server: 'ledger', name: 'ledger', message: '', cancel: true }, 'without words, Cancel is among its buttons');
  assert.equal(CT.mcpForm(ask({ message: 'Pick one' })), null, "Codex's own question is no MCP form");
  assert.equal(CT.mcpForm(ask({ message: 'ledger: Allow?', server: 'ledger', approval: {} })), null, "nor is Codex asking to approve an MCP tool's call");
  assert.equal(CT.mcpForm(ask({ message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books' })).name, 'Ledger Books',
    "a server is named by the title it gives itself, as Codex's page names it");
  const answered = (action) => itemsOf([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', schema, message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books' },
    { type: 'questionSettled', requestId: 'q1', action }]).find((it) => it.kind === 'question');
  assert.deepEqual(['accept', 'decline', 'cancel'].map((a) => { const it = answered(a); return [it.decision, it.action, it.serverTitle]; }),
    [['answered', 'accept', 'Ledger Books'], ['dismissed', 'decline', 'Ledger Books'], ['dismissed', 'cancel', 'Ledger Books']],
    'the view model keeps how the form was answered, and the title the server gives itself');
  assert.equal(ask({ message: 'ledger: x', server: 'ledger', settled: 'decline' }).action, 'decline', 'one that comes already answered keeps how');
  assert.match(SRC, /entry\.heading\.replaceChildren\(el\('span', 'perm-label perm-heading', `MCP server \\u201c\$\{form\.server\}\\u201d asks for your input`\)\);/, "headed by the server's name, as the Claude Code panel heads a server's form");
  assert.match(SRC, /put\(entry\.submit, 'Send'\);/, "Send is chat.js's own Submit, which sends the answers");
  assert.match(SRC, /entry\.actions\.replaceChildren\(entry\.submit, entry\.cxFormDecline, entry\.cancel\);/, 'Send, then Decline');
  assert.match(SRC, /if \(item\.decision\) entry\.el\.hidden = true;/, "answered, chat.js's card is put away; its one row is paintFormLine's");
  assert.match(SRC, /deps\.api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action, values: \{\} \}\);/, 'Decline and Esc send nothing in it');
  assert.match(SRC, /answerForm\(entry, e\.key === 'Escape' \? 'cancel' : 'accept'\);/, 'Esc cancels and Enter accepts');
  assert.match(SRC, /if \(form\) \{ paintForm\(entry, item, form, open\); return; \}/, 'and it has no Skip');
});

test("a command still running once its turn was stopped ends its card with Stopped, as Codex's page ends a command it interrupted, without saying it printed nothing; once it ends, as chat.js ends it", () => {
  const mk = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let evs = [{ type: 'userMessage', text: 'Sleep.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', "/bin/bash -lc 'sleep 120; echo late'", [{ type: 'unknown', command: 'sleep 120; echo late' }], 2),
    /* Codex runs it on as a background terminal past the turn's end. */
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 120; echo late', status: 'running', at: 3 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5 }];
  const f = fakeLog(() => itemsOf(evs), { now: () => 50 });
  f.entries();
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  /* The card chat.js draws: its output box, and the line under it for its words. */
  row.outBox = mk('div', 'tool-row tool-out');
  row.outBox.hidden = true;
  row.outPre = mk('pre');
  row.outBox.append(row.outPre);
  row.endWords = mk('span', '', '');
  row.endLine = mk('div', 'tool-end');
  row.endLine.append(row.endWords);
  row.endLine.hidden = true;
  row.el.append(row.outBox, row.endLine);
  f.paint();
  assert.equal(row.item.state, 'running', 'Codex has not said it ended');
  assert.deepEqual([row.name.textContent, row.summary.textContent], ['', ''], "its row stays as chat.js drew it");
  /* The page has none of its output before Codex says it ended (the command may well have printed): the output box
     stays as chat.js left it, with no No output in it. */
  assert.deepEqual([row.outBox.hidden, row.outBox.classList.contains('no-output'), row.outPre.textContent], [true, false, ''], 'its card claims no output it does not know');
  assert.deepEqual([row.endLine.hidden, row.endWords.textContent, row.endLine.classList.contains('cx-stopped')], [false, 'Stopped', true],
    'and under it, Stopped, as Codex\'s page ends the card of a command it interrupted');
  assert.ok(!/status unknown/.test(row.endWords.textContent), 'not the words Codex\'s page leaves unused here');
  /* Codex says it ended: the card ends as chat.js ends it, nothing under it. */
  evs = [...evs, done('c1', 130, 'late')];
  f.paint();
  assert.deepEqual([row.endLine.classList.contains('cx-stopped'), row.endLine.hidden], [false, true]);
  assert.equal(CT.STOPPED_END, 'Stopped');
  assert.match(CSS, /body\.cx-tl #log \.tool-end\.cx-stopped \{\n  justify-content: flex-end;\n  padding: 2px 10px 4px;\n  border-top: 0;/, 'on the right, where Codex\'s page writes it');
  assert.match(CSS, /body\.cx-tl #log \.tool-out\.no-output pre \{\n  font-family: var\(--vscode-editor-font-family, monospace\);\n  font-weight: 500;/, "No output in the card's own type");
});

/* A command's card as chat.js draws it, open, with its output box, the count of a long output's rest and Open in editor
   under it, and the line for its end words; `draw()` writes the box as chat.js's showOutput does (its first lines and
   a count of the rest, through its record of the text last written, entry.outShown), before the page paints the row.
   The output box scrolls: its height and where it is scrolled to are set by the check. */
function shellCard(f) {
  const P = require('../../media/chat.js');
  const mk = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  row.open = true;
  row.outBox = mk('div', 'tool-row tool-out');
  row.outPre = mk('pre');
  Object.assign(row.outPre, { scrollTop: 0, scrollHeight: 0, clientHeight: 144 });
  row.outMore = mk('button', 'out-more');
  row.outOpen = mk('button', 'out-open', 'Open in editor');
  row.outBox.append(row.outPre, row.outMore, row.outOpen);
  row.endWords = mk('span', '', '');
  row.endLine = mk('div', 'tool-end');
  row.endLine.append(row.endWords);
  row.endLine.hidden = true;
  row.el.append(row.outBox, row.endLine);
  const draw = () => {
    const result = String(row.item.result || '');
    row.outBox.hidden = !result;
    if (!row.open || !result) return;
    const fold = P.headFold(result);
    const text = fold ? fold.head : result;
    /* Shorter text brings the box to its top. */
    if (row.outShown !== text) { row.outShown = text; row.outPre.textContent = text; row.outPre.scrollTop = 0; }
    row.outMore.hidden = !fold;
    row.outOpen.hidden = !fold;
    if (fold) row.outMore.textContent = `${fold.hidden} more lines`;
  };
  const scrolled = (top) => { row.outPre.scrollTop = top; for (const fn of row.outPre.listeners.scroll || []) fn({ target: row.outPre }); };
  return { row, draw, paint: () => { f.entries(); draw(); f.paint(); }, scrolled, headFold: P.headFold };
}

test("a command still running shows all it printed so far in a box that keeps to its last line, as Codex's page shows a running command's output; once it ends, as chat.js ends it", () => {
  const ticks = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `tick ${from + i}\n`).join('');
  let evs = [{ type: 'userMessage', text: 'Count.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', "/bin/bash -lc 'for i in $(seq 1 60); do echo tick $i; sleep 1; done'", [{ type: 'unknown', command: 'for i in $(seq 1 60); do echo tick $i; sleep 1; done' }], 2),
    { type: 'toolOutput', id: 'c1', delta: ticks(1, 12), at: 3 }];
  const f = fakeLog(() => itemsOf(evs), { now: () => 50 });
  f.entries();
  const card = shellCard(f);
  const { row } = card;
  row.outPre.scrollHeight = 12 * 18;
  card.paint();
  assert.equal(row.item.state, 'running', 'the view model has what it printed, and the command runs on');
  assert.deepEqual([row.outBox.hidden, row.outPre.textContent, row.outShown], [false, ticks(1, 12), ticks(1, 12)],
    'all it printed so far, not its first lines: the record of what the box holds is what was written there');
  assert.deepEqual([row.outMore.hidden, row.outOpen.hidden], [true, true], 'no count of the rest, and no Open in editor, while it runs');
  assert.deepEqual([row.outBox.classList.contains('cx-live'), row.outPre.scrollTop], [true, 12 * 18 - 144], 'in a box of its own height that is at its last line');
  assert.deepEqual([row.outBox.classList.contains('cx-fade-top'), row.outBox.classList.contains('cx-fade-bottom')], [true, false], 'its top fading where lines ran on past it');
  assert.deepEqual([row.endLine.hidden, row.endLine.classList.contains('cx-stopped')], [true, false], 'and no end words while it runs');

  /* The user scrolls up in it: more output does not pull it back down. chat.js writes the box again first, which
     brings it to its top. */
  card.scrolled(20);
  evs = [...evs, { type: 'toolOutput', id: 'c1', delta: ticks(13, 20), at: 4 }];
  row.outPre.scrollHeight = 20 * 18;
  card.paint();
  assert.deepEqual([row.outPre.textContent, row.outPre.scrollTop], [ticks(1, 20), 20], 'it grows, and stays where the user scrolled to');
  assert.deepEqual([row.outBox.classList.contains('cx-fade-top'), row.outBox.classList.contains('cx-fade-bottom')], [true, true], 'both its edges fading');
  /* Back at its end, it keeps to it again. */
  card.scrolled(20 * 18 - 144);
  evs = [...evs, { type: 'toolOutput', id: 'c1', delta: ticks(21, 30), at: 5 }];
  row.outPre.scrollHeight = 30 * 18;
  card.paint();
  assert.deepEqual([row.outPre.textContent, row.outPre.scrollTop, row.outBox.classList.contains('cx-fade-bottom')], [ticks(1, 30), 30 * 18 - 144, false], 'and follows its last line');
  /* A repaint with nothing new writes nothing. */
  row.outPre.textContent = 'untouched';
  row.outShown = ticks(1, 30);
  f.paint();
  assert.equal(row.outPre.textContent, 'untouched', 'the same text is not written again');
  row.outPre.textContent = ticks(1, 30);

  /* Its turn stopped while Codex runs it on: the same box, growing, and Stopped under it. */
  evs = [...evs, { type: 'background', id: 'c1', kind: 'shell', title: 'for i in $(seq 1 60); do echo tick $i; sleep 1; done', status: 'running', at: 6 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 7 }, { type: 'toolOutput', id: 'c1', delta: ticks(31, 38), at: 8 }];
  row.outPre.scrollHeight = 38 * 18;
  card.paint();
  assert.deepEqual([row.item.state, row.outPre.textContent, row.outPre.scrollTop, row.outMore.hidden], ['running', ticks(1, 38), 38 * 18 - 144, true],
    'a command still running once its turn was stopped grows in the same box');
  assert.deepEqual([row.endLine.hidden, row.endWords.textContent], [false, 'Stopped'], 'with Stopped under it');

  /* Folded, it shows nothing of its output, as Codex's page folds a running command to its line. */
  row.open = false;
  evs = [...evs, { type: 'toolOutput', id: 'c1', delta: ticks(39, 40), at: 9 }];
  card.paint();
  assert.deepEqual([row.outPre.textContent, row.outBox.classList.contains('cx-live')], [ticks(1, 38), false], 'nothing is written to a folded card');
  row.open = true;
  row.outPre.scrollHeight = 40 * 18;
  row.outPre.scrollTop = 0;
  card.paint();
  assert.deepEqual([row.outPre.textContent, row.outPre.scrollTop], [ticks(1, 40), 40 * 18 - 144], 'opened again, it is at its last line');

  /* Past what a result shows, the end of it, as Codex's page keeps it. */
  evs = [...evs, { type: 'toolOutput', id: 'c1', delta: 'x'.repeat(20000), at: 10 }];
  card.paint();
  assert.deepEqual([row.outPre.textContent.startsWith('[output truncated]\n'), row.outPre.textContent.endsWith('x'.repeat(100)), row.outPre.textContent.length],
    [true, true, '[output truncated]\n'.length + 20000], 'past what a result shows, its last characters after a line that says its start was cut, as on Codex\'s page');

  /* Codex says it ended: the card ends as chat.js ends it, its first lines and a count of the rest. */
  evs = [...evs, done('c1', 70, ticks(1, 60))];
  card.paint();
  const fold = card.headFold(ticks(1, 60));
  assert.deepEqual([row.outPre.textContent, row.outMore.hidden, row.outOpen.hidden], [fold.head, false, false], 'chat.js writes it again as it ends');
  assert.deepEqual(['cx-live', 'cx-fade-top', 'cx-fade-bottom'].map((c) => row.outBox.classList.contains(c)), [false, false, false], 'nothing of the running box is left on it');
  assert.equal(row.endLine.hidden, true);
  assert.match(CSS, /body\.cx-tl #log \.tool-out\.cx-live pre \{[^}]*max-height: 9rem;[^}]*overflow-y: auto;/, "at most 9rem high, as Codex's page has it, scrolling");
  assert.match(CSS, /body\.cx-tl #log \.tool-out\.cx-live\.cx-fade-top pre \{\n  --cx-fade-top: 2rem;/, 'its edge fading over 2rem');
});

test("a command that has ended and whose output shows whole keeps it in the same box at its last line, as Codex's page keeps a command's output once it ends: a failed command's last lines are in sight", () => {
  const printed = ['step one', 'step two', 'error: the build stopped'].map((l) => `${l} ${'x'.repeat(120)}`).join('\n');
  const evs = [{ type: 'userMessage', text: 'Build.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', "/bin/bash -lc 'sh fail-rows.sh'", [{ type: 'unknown', command: 'sh fail-rows.sh' }], 2),
    { type: 'toolResult', id: 'c1', content: printed, isError: true, at: 3, display: { exitCode: 1 } }];
  const f = fakeLog(() => itemsOf(evs), { now: () => 50 });
  f.entries();
  const card = shellCard(f);
  const { row } = card;
  row.outPre.scrollHeight = 400;
  card.paint();
  assert.equal(row.item.state, 'error', 'the command failed');
  assert.deepEqual([row.outPre.textContent, row.outMore.hidden], [printed, true], 'chat.js shows it whole, with no count of the rest');
  assert.deepEqual([row.outBox.classList.contains('cx-live'), row.outPre.scrollTop], [true, 400 - 144], 'in the box at most 9rem high, at its last line');
  assert.deepEqual([row.outBox.classList.contains('cx-fade-top'), row.outBox.classList.contains('cx-fade-bottom')], [true, false], 'its top fading over the lines above');

  /* What chat.js drew there (a failed command's output a line at a time) is left as it is. */
  row.outPre.textContent = 'drawn by chat.js';
  f.paint();
  assert.equal(row.outPre.textContent, 'drawn by chat.js', 'nothing is written over it');
  row.outPre.textContent = printed;

  /* The user scrolls up in it: it stays there. Folded and opened again, it is at its last line. */
  card.scrolled(30);
  f.paint();
  assert.equal(row.outPre.scrollTop, 30, 'it stays where the user scrolled to');
  row.open = false;
  f.paint();
  assert.equal(row.outBox.classList.contains('cx-live'), false, 'a folded card keeps nothing of the box');
  row.open = true;
  row.outPre.scrollTop = 0;
  card.paint();
  assert.deepEqual([row.outBox.classList.contains('cx-live'), row.outPre.scrollTop], [true, 400 - 144], 'opened again, it is at its last line');

  /* Once its count is pressed, the whole output the user asked for is drawn as chat.js draws it, from its top. */
  row.outAll = true;
  row.outPre.scrollTop = 0;
  f.paint();
  assert.deepEqual([row.outBox.classList.contains('cx-live'), row.outPre.scrollTop], [false, 0], 'not in the box once the user pressed its count');
});

test("a command's box painted before the page lays it out goes to its last line once it is laid out, as a log drawn at once has its rows laid out a frame later", () => {
  const printed = ['step one', 'step two', 'error: the build stopped'].map((l) => `${l} ${'x'.repeat(120)}`).join('\n');
  const evs = [{ type: 'userMessage', text: 'Build.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    shell('c1', "/bin/bash -lc 'sh fail-rows.sh'", [{ type: 'unknown', command: 'sh fail-rows.sh' }], 2),
    { type: 'toolResult', id: 'c1', content: printed, isError: true, at: 3, display: { exitCode: 1 } }];
  const f = fakeLog(() => itemsOf(evs), { now: () => 50 });
  f.entries();
  const card = shellCard(f);
  const { row } = card;
  let measure = null;
  const observed = [];
  row.outPre.ownerDocument = { defaultView: { ResizeObserver: class { constructor(fn) { measure = fn; } observe(target) { observed.push(target); } } } };
  /* Not laid out yet: no height to scroll. */
  Object.assign(row.outPre, { scrollHeight: 0, clientHeight: 0 });
  card.paint();
  assert.deepEqual([row.outBox.classList.contains('cx-live'), row.outPre.scrollTop], [true, 0], 'in the box, with nothing to scroll yet');
  assert.ok(measure && observed.includes(row.outPre), 'the box is watched for its size');
  /* Laid out: the observer reports it, and the box goes to its last line. */
  Object.assign(row.outPre, { scrollHeight: 400, clientHeight: 144 });
  measure([{ target: row.outPre }]);
  assert.equal(row.outPre.scrollTop, 400 - 144, 'at its last line once laid out');
  assert.deepEqual([row.outBox.classList.contains('cx-fade-top'), row.outBox.classList.contains('cx-fade-bottom')], [true, false], 'its top fading');
  /* Scrolled up by the user, a later change of size leaves it there. */
  card.scrolled(40);
  Object.assign(row.outPre, { clientHeight: 120 });
  measure([{ target: row.outPre }]);
  assert.equal(row.outPre.scrollTop, 40, 'where the user scrolled to');
});

test("while an MCP server's form waits, the call that asked for it is drawn, as the Claude Code panel shows it", () => {
  const schema = { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] };
  const call = { type: 'toolCall', id: 'm1', name: 'ledger_import_statement', input: { file: 'march.csv' }, at: 2,
    mcp: { server: 'ledger', tool: 'import_statement', serverTitle: 'Ledger Books', toolTitle: 'Import statement' } };
  const form = { type: 'question', requestId: 'q1', schema, message: 'ledger: Which currency?', server: 'ledger', serverTitle: 'Ledger Books', at: 3 };
  const evs = [{ type: 'userMessage', text: 'Import march.csv.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, call, form];
  const state = () => vm.reduceAll(evs, codex(), 1000);
  assert.ok(!('heldCalls' in CT), 'no call is held back: the page has nothing that holds one');
  const f = fakeLog(() => state().items, { head: () => vm.head(state()), now: () => 10 });
  f.paint();
  const row = [...f.rows.values()].find((r) => r.item.kind === 'tool');
  assert.ok(!row.el.classList.contains('cx-unshown'), 'its row is drawn while the form waits');
});
test("a sub-agent's page is headed by the name of its agent path, as Codex's page heads it", () => {
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(PAGE, /if \(CT\) CT\.paintParent\(parentBar, p\);/, 'the page hands the parent line its parent, with the sub-agent\'s own name');
  assert.match(SRC, /const own = parentOwn \|\| \(h && typeof h\.title === 'string' \? h\.title\.trim\(\) : ''\);/, 'that name first, else the title');
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /\.\.\.\(own \? \{ agentName: own \} : \{\}\) \} : null;/, 'the host passes it on from the conversation\'s parent()');
});

test("a turn the user stopped is drawn as Codex's page draws it: its rows as they are, no note that it stopped, no figures of its own", () => {
  const evs = [{ type: 'userMessage', text: 'Search for May prices.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'may grocery prices' }, at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 5000 }];
  const items = itemsOf(evs);
  const stopped = CT.stoppedTurns(items);
  const note = items.find((it) => it.kind === 'notice');
  const figures = items.find((it) => it.kind === 'figures');
  assert.ok(note && note.text === 'Stopped.', 'the view model notes the stop');
  assert.deepEqual([CT.stopNote(note, stopped), CT.stopNote(figures, stopped), CT.stopNote(items.find((it) => it.kind === 'tool'), stopped)], [true, true, false],
    'the note and the figures are not drawn; the call is');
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

test('a turn with nothing else in the log, such as one whose prompt a hook blocked, has no figures either, as on Codex\'s page', () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const items = [{ kind: 'user', id: 'u1', turn: 't1', text: 'Where is it?' }, { kind: 'text', id: 'x1', turn: 't1', text: 'Here.' },
    { kind: 'figures', id: 'f1', turn: 't1', reason: 'endTurn', text: '9s' }, { kind: 'figures', id: 'f2', turn: 't2', reason: 'endTurn', text: '9s' }];
  const log = el('div', 'log');
  log.root = true;
  const rows = items.map((it) => {
    const r = { el: el('div', it.kind), item: it };
    if (it.kind === 'figures') { r.el = el('span', 'figures'); r.row = el('div', 'figures-row'); r.row.append(r.el); log.append(r.row); } else log.append(r.el);
    return r;
  });
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => rows, head: () => null, now: () => 6000 });
  page.paintTimeline();
  const fig = (id) => rows.find((r) => r.item.id === id);
  assert.ok(!fig('f1').row.classList.contains('cx-unshown') && !fig('f1').el.classList.contains('cx-unshown'), 'a turn with a message and a reply keeps its figures');
  assert.ok(fig('f2').row.classList.contains('cx-unshown') && fig('f2').el.classList.contains('cx-unshown'), 'the empty one has none');
});

test("every turn has its time over its reply as the other agents' pages write it, nothing of Codex's own in its place", () => {
  assert.equal(CT.replyDuration, undefined);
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
  const figs = rows.filter((r) => r.item.kind === 'figures');
  assert.deepEqual(figs.map((r) => r.el.classList.contains('cx-own-dur')), [false, false], 'no mark of its own');
  assert.deepEqual(figs.map((r) => r.dur.textContent), ['2m07s', '2m07s'], 'the time as the figures write it');
  assert.ok(!CSS.includes('cx-own-dur'));
});

test("a running turn has no Thinking line of Codex's, nor a line of its group: the page's working line says the turn works, each call a row of its own", () => {
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div', 'log');
  log.root = true;
  let t = 0;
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
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries, head: () => ({ status: 'working' }), now: () => t, clock: () => t });
  const paint = () => { for (const r of entries()) if (r.item.kind === 'tool') page.paintTool(r, r.item); page.paintTimeline(); };
  const line = (re) => log.children.find((c) => re.test(c.className));
  paint();
  assert.equal(line(/\bcx-think-line\b/), undefined, 'no Thinking line: the page\'s working line at the log\'s end says the turn works (chat.js paintWorking)');
  t = 2000;
  evs = [...evs, { type: 'toolCall', id: 'w1', name: 'websearch', input: { query: 'march grocery prices' }, at: 2000 }];
  paint();
  assert.equal(line(/\bcx-group-line\b/), undefined, 'no line heads its call');
  const w = [...rows.values()].find((r) => r.item.kind === 'tool');
  assert.ok(!w.head.classList.contains('cx-shimmer'), 'nor does its row shimmer');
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

test("a row of images looked at says how many, for one image and several alike, after Codex's icon of a photo over a tilted card", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  for (const n of [1, 3]) {
    const items = itemsOf([{ type: 'userMessage', text: 'Look.', at: 0 }, start, ...Array.from({ length: n }, (_, i) => view(`v${i}`, `p${i}.png`, 2 + i * 2)).flat(),
      { type: 'text', delta: 'Done.', at: 20 }, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 21 }]);
    const f = fakeLog(() => items, { now: () => 50 });
    for (const r of f.entries()) if (r.madeBox) r.madeBox.hidden = false;
    f.paint();
    const head = [...f.rows.values()].find((r) => r.el.classList.contains('cx-gallery'));
    assert.equal(head.name.textContent, n === 1 ? 'Viewed an image' : `Viewed ${n} images`);
    assert.ok(!findIn(head.el, /\bcx-row-icon\b/), `${n} image(s): the row's own dot, as any row's`);
    const photos = head.name.parentNode && head.name.parentNode.children.find((c) => /\bcx-photos\b/.test(c.className || ''));
    assert.ok(photos, `${n} image(s): the photo icon in the row's head`);
    const kids = head.name.parentNode.children;
    assert.equal(kids.indexOf(photos) + 1, kids.indexOf(head.name), '  just before the words');
    assert.equal(photos.getAttribute('aria-hidden'), 'true', '  and not read out');
    f.paint();
    assert.equal(head.name.parentNode.children.filter((c) => /\bcx-photos\b/.test(c.className || '')).length, 1, '  drawn again, still one');
  }
  assert.ok(/\.cx-photos \{[^}]*width: 16px;[^}]*height: 16px;[^}]*margin-right: 2px;/.test(CSS), 'drawn at 16px, 8px before the words with the row\'s 6px gap, as Codex\'s page draws it');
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

test("the images a turn looked at are one gallery where the first of them is, the rows between them staying where they are, as Codex's page gathers them", () => {
  const view = (id, file, at) => [{ type: 'toolCall', id, name: 'read', input: { path: file }, at }, done(id, at + 1)];
  const evs = [{ type: 'userMessage', text: 'Look at two pictures.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }, shell('c1', 'echo one', null, 2), done('c1', 3),
    ...view('v1', 'pic.png', 4), shell('c2', 'echo two', null, 6), done('c2', 7), ...view('v2', 'pic2.png', 8), { type: 'text', delta: 'Done.', at: 10 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 11 }];
  const items = itemsOf(evs);
  const ids = (names) => names.map((n) => tools(items).find((it) => it.toolId === n).id);
  assert.deepEqual(CT.imageGalleries(items).map((g) => g.ids), [ids(['v1', 'v2'])], 'one gallery');
  const again = itemsOf([...evs, { type: 'userMessage', text: 'One more.', at: 20 }, { type: 'turnStart', turnId: 't2', at: 20 }, ...view('v3', 'pic3.png', 21)]);
  assert.equal(CT.imageGalleries(again).length, 2, 'a gallery of its own after your next message');
  const f = fakeLog(() => items, { now: () => 50 });
  for (const r of f.entries()) if (r.madeBox) r.madeBox.hidden = false;
  f.paint();
  const order = f.log.children.map((c) => { const r = [...f.rows.values()].find((x) => x.el === c); return r && r.item.kind === 'tool' ? r.item.toolId : null; }).filter(Boolean);
  assert.deepEqual(order, ['c1', 'v1', 'v2', 'c2'], 'the gallery where the first image is, the later image put away after it');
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

test("a Codex page's working line is the page's own at the log's end, as on the other agents' pages: nothing puts it away", () => {
  assert.ok(!CSS.includes('#status.working'), 'no rule of the Codex timeline over it');
  assert.ok(!CSS.includes('cx-sleeping'));
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.ok(!SRC.includes('cx-sleeping'), 'nothing marks it');
  assert.match(PAGE, /statusEl\.className = 'working';/);
});

/* ---------- the conversation detail mode ---------- */

const echo = (id, line, at) => shell(id, `/bin/bash -lc '${line}'`, [{ type: 'unknown', command: line }], at);
const failedAs = (id, at, code = 3) => ({ type: 'toolResult', id, content: `Exit code ${code}`, isError: true, at, display: { exitCode: code } });

test("the detail mode is Codex's three, STEPS_EXECUTION drawn as STEPS_COMMANDS and anything else the default, as Codex's page reads its setting", () => {
  assert.deepEqual(CT.DETAIL_MODES, ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  assert.deepEqual(['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION', undefined, 'everyday', ''].map(CT.detailLevel),
    ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS', 'STEPS_COMMANDS']);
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
  assert.ok(!card.el.classList.contains('cx-prose-out'), 'the change card is drawn');
  assert.equal(fold.label.textContent, 'Context automatically compacted');
  assert.equal(page.setDetail('STEPS_EXECUTION'), false, 'STEPS_EXECUTION draws nothing anew');
  assert.equal(page.setDetail('STEPS_PROSE'), true);
  assert.equal(page.detail(), 'STEPS_PROSE');
  assert.ok(row('c1').el.classList.contains('cx-noopen') && !row('c1').el.classList.contains('open') && row('c1').open === false, 'a row drawn before: its open card closes, not to open');
  assert.ok(row('p1').el.classList.contains('cx-noopen'), "nor does a file change's row");
  assert.ok(card.el.classList.contains('cx-prose-out'), "the turn's change card is not drawn");
  assert.equal(fold.label.textContent, 'Optimized the conversation');
  /* chat.js opens a row on a click on its head, which reaches the log; in the everyday mode the click stops at the head. */
  const click = (r, type = 'click', key) => { let stopped = false; for (const fn of r.head.listeners[type] || []) fn({ type, key, stopPropagation() { stopped = true; }, preventDefault() {} }); return stopped; };
  assert.equal(click(row('c1')), true, "a click on the row's head goes no further");
  assert.equal(click(row('c1'), 'keydown', 'Enter'), true, 'nor Enter on it');
  page.setDetail('STEPS_COMMANDS');
  assert.ok(row('p1').open && row('c1').open, 'back in the default, the change opens on its diff again and the command its card, as Codex keeps their folds');
  assert.ok(!row('c1').el.classList.contains('cx-noopen') && !card.el.classList.contains('cx-prose-out'));
  assert.equal(click(row('c1')), false, 'and its clicks reach chat.js again');
  assert.equal(fold.label.textContent, 'Context automatically compacted');
  posted = [];
  void posted;
});

test("in the everyday detail mode a row that does not open is not a button, as on Codex's page; in the default mode it is a button", () => {
  const evs = [{ type: 'userMessage', text: 'Do it.', at: 1 }, { type: 'turnStart', turnId: 't', at: 1 }, echo('c1', 'echo one', 2), done('c1', 3),
    { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: '*** Begin Patch\n*** Add File: notes.txt\n+first\n*** End Patch', path: 'notes.txt' }, at: 4 }, done('p1', 4),
    { type: 'turnEnd', reason: 'done', at: 5 }];
  const f = fakeLog(() => itemsOf(evs), { head: () => ({ status: 'idle' }), now: () => 6000 });
  const rows = () => [...f.rows.values()].filter((r) => r.item.kind === 'tool');
  const removed = new Map();
  /* chat.js makes every call's head a button, with its tip and its open state, each time it draws the row. */
  const asChat = () => {
    for (const r of rows()) {
      r.head.setAttribute('role', 'button');
      r.head.tabIndex = 0;
      r.head.setAttribute('tabindex', '0');
      r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false');
      r.head.title = r.open ? 'Hide the input and result' : 'Show the input and result';
      if (!r.head.cxSpied) {
        r.head.cxSpied = true;
        const was = r.head.removeAttribute.bind(r.head);
        r.head.removeAttribute = (k) => { removed.set(r.item.toolId, [...(removed.get(r.item.toolId) || []), k]); was(k); };
      }
    }
  };
  const draw = () => { asChat(); for (const r of rows()) f.page.paintTool(r, r.item); f.page.paintTimeline(); };
  draw();
  const row = (id) => rows().find((r) => r.item.toolId === id);
  row('c1').open = true;
  row('c1').el.classList.add('open');
  draw();
  assert.equal(row('c1').head.getAttribute('role'), 'button', 'in the default the head is a button');
  assert.equal(row('c1').head.getAttribute('aria-expanded'), 'true');
  f.page.setDetail('STEPS_PROSE');
  for (const id of ['c1', 'p1']) {
    const h = row(id).head;
    assert.deepEqual([h.getAttribute('role'), h.getAttribute('tabindex'), h.getAttribute('aria-expanded'), h.title], [null, null, null, ''], `${id}: no button in the everyday mode`);
    assert.ok((removed.get(id) || []).includes('tabindex'), `${id}: out of the Tab order`);
  }
  draw();
  assert.deepEqual([row('c1').head.getAttribute('role'), row('c1').head.getAttribute('aria-expanded'), row('c1').head.title], [null, null, ''], 'drawn again, still no button');
  f.page.setDetail('STEPS_COMMANDS');
  const h = row('c1').head;
  assert.deepEqual([h.getAttribute('role'), h.tabIndex, h.getAttribute('aria-expanded'), h.title], ['button', 0, 'true', 'Show the input and result'],
    "a button again, open as before, with chat.js's tip until the row is next drawn");
});

test("a click on a command or in its output opens nothing, like on Codex's page, but Open in editor under a long output still opens it", () => {
  assert.match(PAGE, /const cut = \(\) => !\(CT && entry\.item && P\.isShell\(entry\.item\.name\)\)\n/,
    "on a Codex page the command and its output never count as cut, at any length or page width");
  assert.match(PAGE, /entry\.outOpen\.addEventListener\('click', \(e\) => \{\n\s+e\.stopPropagation\(\);\n\s+if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: 'output' \}\);/,
    'Open in editor under a long output opens it');
});

test("in the everyday detail mode a command's request offers no rule for similar commands, and a file change's shows no diff, as Codex's page asks there", () => {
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
  const shown = () => entry.decide.filter((b) => !b.hidden).map((b) => b.textContent);
  page.paintRequest(entry, item);
  assert.deepEqual([label.textContent, entry.what.hidden, shown()], ['Terminal', false, ['Allow once', 'Allow this conversation', 'Allow similar commands', 'Deny', 'Deny and stop the turn']], 'in the default every answer');
  page.setDetail('STEPS_PROSE');
  page.paintRequest(entry, item);
  assert.deepEqual([label.textContent, shown()], ['Terminal', ['Allow once', 'Allow this conversation', 'Deny', 'Deny and stop the turn']], 'no rule for similar commands');
  assert.equal(entry.cardDiff.hidden, false, "a command's request has no diff to put away");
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
  assert.ok(!row.el.classList.contains('cx-noopen'));
  for (const fn of heard.message || []) fn({ data: { type: 'cxTimelineDetail', mode: 'STEPS_PROSE' } });
  assert.equal(f.page.detail(), 'STEPS_PROSE');
  assert.ok(row.el.classList.contains('cx-noopen'), 'the log is drawn again in it');
  for (const fn of heard.message || []) fn({ data: { type: 'somethingElse', mode: 'STEPS_COMMANDS' } });
  assert.equal(f.page.detail(), 'STEPS_PROSE', 'other messages are not its');
  void el;
  assert.match(CSS, /body\.cx-tl #log \.tool\.cx-noopen > \.tool-head \.chev,\nbody\.cx-tl #log \.tool\.cx-noopen > \.tool-body \{\n  display: none;\n\}/);
  assert.match(CSS, /body\.cx-tl #log \.cx-prose-out \{\n  display: none !important;\n\}/);
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.code > \.wrap-code \{\n  display: none;\n\}/, "a reply's code block has no Wrap button there");
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.code pre \{\n  white-space: pre-wrap;/, 'and breaks its long lines');
  assert.match(CSS, /body\.cx-tl\.cx-prose \.cx-where \{\n  display: none !important;\n\}/, 'nor is Work locally over the message box');
  assert.match(PAGE, /addWrapButton\(wrap, !unwrappedBlocks\.has\(block\+\+\)\);/, "chat.js's Wrap button the stylesheet puts away");
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.plan-card \.code \{\n  display: none;\n\}/, "nor a proposed plan's code blocks");
  assert.match(PAGE, /entry\.el = el\('div', 'plan-card tl'\);/, "the plan's card chat.js draws");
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


test("while Codex compacts, its row in Codex's words is the only line: no working line under it saying the same, as on Codex's page", () => {
  assert.match(PAGE, /const compactRow = LOOK === 'codex' && !!lastEntry\(\(e\) => e\.item && e\.item\.kind === 'compaction' && e\.item\.status === 'running' && !e\.el\.hidden\);[\s\S]{0,240}?\n\s*const wait = r \? null : P\.waitingLine\(head, LOOK\);\n\s*statusEl\.hidden = \(!!wait && !wait\.shown\) \|\| compactRow;/,
    'the working line hidden while a shown compaction row runs, on a Codex page only');
  assert.match(PAGE, /\n\s*if \(compactRow\) return;\n/, 'and not drawn');
  const now = Date.now();
  assert.equal(CT.compactionWords({ kind: 'compaction', status: 'running', at: now }, { now }), 'Compacting context', "Codex's words for the row");
});
