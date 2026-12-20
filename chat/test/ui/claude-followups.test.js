// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code follow-ups on the window's and the page's side:
 *   - claudeCode.environmentVariables read as Claude Code's extension reads it: the user's and the remote machine's value
 *     only, and not at all in a remote window without that extension (src/host/official-env.js);
 *   - a background command's output file kept in the session manager's snapshot and the page's 'taskOutput' answered
 *     from it (src/host/session-manager.js, src/ui/chat-panel.js);
 *   - a subagent that handed back and waits on a command of its own (`parked`) kept in the snapshot and not counted as
 *     at work in the pill's hover (src/host/session-manager.js, media/composer.js);
 *   - Focus view's folded row: "Thinking…" while the model thinks between two calls, "Started a command" or "Started an
 *     agent" while what a call started runs on in the background, and why Run in background did not move a call beside
 *     its button (media/focus-view.js, media/chat.js, src/ui/chat-panel.js);
 *   - the command menu's Claude in Chrome row under Settings, there while the host offers its /chrome command, which
 *     opens the Claude in Chrome dialog (media/composer.js, src/host/claude-chrome.js).
 * The ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { officialEnv, overOfficialEnv } = require('../../src/host/official-env');
const { createSessionManager } = require('../../src/host/session-manager');
const { createLocks } = require('../../src/host/locks');
const { ChatPanel } = require('../../src/ui/chat-panel');
const agentMap = require('../../src/host/agent-map');
const C = require('../../media/composer');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const FV = require('../../media/focus-view.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const SID = '7d1c0000-0000-4000-8000-00000000a0b1';
const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-followups-')); dirs.push(d); return d; };
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const VARS = [{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' }, { name: 'AWS_REGION', value: 'us-west-2' }];

/* A vscode whose claudeCode.environmentVariables has `levels` ({ globalValue, workspaceValue, workspaceFolderValue }),
   with Claude Code's extension in the window or not (withOfficial()). */
function fakeVscode({ levels = {}, remoteName } = {}) {
  const listeners = { config: new Set(), extensions: new Set() };
  const merged = () => (levels.workspaceFolderValue !== undefined ? levels.workspaceFolderValue : levels.workspaceValue !== undefined ? levels.workspaceValue : levels.globalValue);
  return withOfficial({
    listeners,
    env: remoteName ? { remoteName } : {},
    extensions: { onDidChange: (fn) => { listeners.extensions.add(fn); return { dispose: () => listeners.extensions.delete(fn) }; } },
    workspace: {
      getConfiguration: (section) => ({
        get: (name, d) => (section === 'claudeCode' && name === 'environmentVariables' && merged() !== undefined ? merged() : d),
        inspect: (name) => (section === 'claudeCode' && name === 'environmentVariables' ? { key: 'claudeCode.environmentVariables', defaultValue: [], ...levels } : undefined),
      }),
      onDidChangeConfiguration: (fn) => { listeners.config.add(fn); return { dispose: () => listeners.config.delete(fn) }; },
    },
  }, false);
}

function withOfficial(vscode, on) {
  vscode.extensions.getExtension = (id) => (id === 'anthropic.claude-code' && on ? { extensionPath: '/ext/anthropic.claude-code' } : undefined);
  return vscode;
}

test('claudeCode.environmentVariables counts from the user\'s settings, not from a workspace\'s', () => {
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS } })), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' });
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'a workspace\'s .vscode/settings.json gives the program no variables');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceFolderValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'nor does a folder\'s');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS, workspaceValue: [{ name: 'AWS_REGION', value: 'eu-west-1' }] } })),
    { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' }, 'the user\'s value stands even where a workspace sets another');
  assert.deepEqual(officialEnv(fakeVscode({})), {}, 'nothing set');
});

test('in a remote window it is read only while Claude Code\'s extension is there, which makes it a machine setting', () => {
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false)), {},
    'without the extension the value would be the local machine\'s, so none');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), true)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'with it, the remote machine\'s value');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS } }), false)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'a local window reads it without the extension');
});

test('an extension installed or removed is a change of the channels', () => {
  const vscode = withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false);
  const ch = overOfficialEnv(vscode, { channels: () => [{ name: 'Claude Code', env: { X: '1' } }], onDidChangeChannels: () => ({ dispose() {} }) });
  assert.deepEqual(ch.channels()[0].env, { X: '1' });
  let heard = 0;
  const sub = ch.onDidChangeChannels(() => { heard += 1; });
  withOfficial(vscode, true);
  for (const fn of [...vscode.listeners.extensions]) fn();
  assert.equal(heard, 1);
  assert.deepEqual(ch.channels()[0].env, { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', X: '1' });
  sub.dispose();
  assert.equal(vscode.listeners.extensions.size + vscode.listeners.config.size, 0, 'disposing stops the watches');
});

function fakeConversation() {
  const listeners = new Set();
  return {
    id: SID, engine: 'claude', sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }),
    dispose() {},
  };
}

async function managed() {
  const dir = tmpDir();
  const made = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => true }),
    info: async (id) => ({ id, cwd: '/w', status: 'idle', title: 'Checker' }),
    makeConversation: async () => { const c = fakeConversation(); made.push(c); return c; },
    isLooking: () => true,
    now: () => 5000,
  });
  await manager.open(SID);
  return { manager, c: made[0] };
}

test('a background command keeps the file of its output in the snapshot, and the agent map names it', async () => {
  const { manager, c } = await managed();
  const file = '/made-up/tasks/b1.output';
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400' });
  assert.equal('output' in manager.snapshot(SID).background[0], false, 'none before the engine names it');
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400', output: file });
  assert.equal(manager.snapshot(SID).background[0].output, file);
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400' });
  assert.equal(manager.snapshot(SID).background[0].output, file, 'a later event without it keeps it');
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).background[0].outputFile, file);
});

test('a subagent waiting on its own command is parked in the snapshot until it works again', async () => {
  const { manager, c } = await managed();
  let changes = 0;
  manager.onDidChange(() => { changes += 1; });
  const sub = (o = {}) => ({ type: 'subagent', childId: 'ag1', title: 'Background checker', status: 'running', toolId: 'ag1', ...o });
  c.fire(sub());
  const entry = () => manager.snapshot(SID).background.find((b) => b.kind === 'subagent');
  assert.equal(entry().parked, undefined);
  const before = changes;
  c.fire(sub({ parked: true }));
  assert.deepEqual([entry().parked, changes > before], [true, true], 'being parked is a change');
  const parkedAt = changes;
  c.fire(sub({ parked: true }));
  assert.equal(changes, parkedAt, 'the same again is not');
  c.fire(sub());
  assert.equal(entry().parked, undefined, 'started again it is not parked');
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).subagents[0].parked, undefined);
  c.fire(sub({ parked: true }));
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).subagents[0].parked, true, 'the agent map passes it on');
});

test("the pill's hover does not count a parked subagent as at work", () => {
  const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
  const sub = (o = {}) => ({ key: 'subagent:0:ag1', kind: 'subagent', id: 'ag1', title: 'Checker', startMs: 1000, ...o });
  const task = { key: 'command:0:tb', kind: 'command', id: 'tb', pid: 0, command: 'sleep 30', startMs: 1000, stop: 'engine' };
  assert.equal(C.claudePillTip(map({ subagents: [sub({ parked: true })], background: [task] })), 'A background task is running · Click to open the agent map');
  assert.equal(C.claudePillTip(map({ subagents: [sub()], background: [task] })), 'Agents are working · Click to open the agent map');
});

test("the page's 'taskOutput' gets the end of the file the agent map names for that command, and nothing for another", async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'b1.output');
  fs.writeFileSync(file, 'first line\nbg-done\n');
  const snap = { sessionId: SID, title: 'Checker', activity: 'stopped', background: [{ kind: 'command', id: 'tu1', title: 'Sleep then echo', pid: 0, since: 1000, command: 'sleep 400', output: file }] };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: fakeConversation(), listModels: async () => [], respond() {}, snapshot: () => snap });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const key = chat.map.background[0].key;
    panel.fromPage({ type: 'taskOutput', key });
    const got = { ...panel.posted.filter((m) => m.type === 'taskOutput').pop() };
    delete got.now;
    assert.deepEqual(got, { type: 'taskOutput', key, output: 'first line\nbg-done\n', totalBytes: 19, truncated: false });
    panel.fromPage({ type: 'taskOutput', key: 'command:0:other' });
    assert.equal(panel.posted.filter((m) => m.type === 'taskOutput').pop().error, true, 'a key the map does not have reads nothing');
  } finally {
    chat.dispose();
  }
});

/* ---------- Focus view's folded row ---------- */

let callN = 0;
const call = (name, more = {}) => ({ id: `c${++callN}`, kind: 'tool', turn: 't1', toolId: `tool${callN}`, name, state: 'done', at: 1000 + callN, doneAt: 2000 + callN, ...more });
const plain = (t) => t.replace(/\u00a0/g, ' ');

test('while the model thinks between two calls the row says Thinking… and the count, as the panel writes it', () => {
  const done = call('Bash');
  const w = FV.lineWords([done], { thinking: true });
  assert.deepEqual([w.live, w.rest, w.state, w.text, w.collapse], ['Thinking…', '1 tool call', 'running', 'Thinking… 1 tool call', 'Collapse 1 tool call']);
  const failed = call('Read', { state: 'error' });
  assert.equal(FV.lineWords([done, failed], { thinking: true }).text, 'Thinking… 2 tool calls · 1 failed');
  assert.equal(FV.lineWords([done, call('Bash', { state: 'running' })], { thinking: true }).live, 'Running a command…', 'a call running is said first');
  assert.equal(FV.lineWords([done], { thinking: false }).text, 'Ran a command', 'and once the model no longer thinks, what the calls did');
});

test('a command or an agent still running in the background was started, not done', () => {
  const cmd = call('Bash');
  const agent = call('Agent');
  const read = call('Read', { file: { path: '/w/a.txt' } });
  const on = (...its) => new Set(its.map((it) => it.id));
  assert.equal(FV.lineWords([cmd], { goOn: on(cmd) }).text, 'Started a command');
  assert.equal(FV.lineWords([agent], { goOn: on(agent) }).text, 'Started an agent');
  assert.equal(FV.lineWords([read, cmd], { goOn: on(cmd) }).text, 'Read a file, started a command');
  const cmd2 = call('Bash');
  assert.equal(FV.lineWords([cmd, cmd2], { goOn: on(cmd) }).text, 'Ran 2 commands', 'only while every one of them still runs');
  assert.equal(FV.lineWords([cmd, cmd2], { goOn: on(cmd, cmd2) }).text, 'Started 2 commands');
  assert.equal(FV.lineWords([read], { goOn: on(read) }).text, 'Read a file', 'a read does not go on');
  assert.deepEqual([FV.lineWords([cmd], { goOn: on(cmd) }).goesOn, FV.lineWords([agent], { goOn: on(agent) }).goesOn, FV.lineWords([cmd], {}).goesOn], [true, false, false],
    'a command running on gives the row its ring');
  assert.equal(FV.lineWords([cmd]).text, 'Ran a command', 'and with nothing said of the background, what it did');
});

/* A turn's rows as the page draws them, with what the page says of the turn in progress. */
function focusStand(items, more = {}) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of items) { rows[it.id] = { el: fakeEl('div'), item: it }; log.append(rows[it.id].el); }
  const posted = [];
  const live = { thinking: null, goOn: new Set() };
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: () => false, toggle() {}, post: (m) => posted.push(m),
    thinking: (turn) => live.thinking === turn, goOn: () => live.goOn, ...more });
  const calls = items.filter((it) => it.kind === 'tool');
  const map = () => new Map([['t1', { before: calls[0].id, last: calls[calls.length - 1].id, ids: calls.map((c) => c.id) }]]);
  lines.place(map());
  const line = log.children.find((c) => /^focus-line /.test(c.className));
  const bg = log.children.find((c) => /^focus-bg /.test(c.className));
  return { log, rows, posted, live, lines, map, line, bg, btn: bg.children.find((c) => c.className === 'focus-bg-btn'), note: bg.children.find((c) => c.className === 'focus-bg-note') };
}

test('the rows say Thinking… and Started as the turn goes on, painted again all at once', () => {
  const a = call('Read', { file: { path: '/w/a' } });
  const b = call('Bash');
  const s = focusStand([a, b]);
  assert.equal(plain(s.line.textContent), 'Read a file, ran a command');
  s.live.thinking = 't1';
  s.lines.paintAll();
  assert.equal(s.line.textContent, 'Thinking…2 tool calls');
  assert.match(s.line.className, /state-running live/);
  s.live.thinking = null;
  s.live.goOn = new Set([b.id]);
  s.lines.paintAll();
  assert.equal(plain(s.line.textContent), 'Read a file, started a command');
  assert.match(s.line.className, /\bgoes-on\b/);
  s.live.goOn = new Set();
  s.lines.paintAll();
  assert.equal(plain(s.line.textContent), 'Read a file, ran a command');
  assert.doesNotMatch(s.line.className, /goes-on/);
});

test("Run in background says beside its button why the calls did not move, in the panel's words", () => {
  const b = call('Bash', { state: 'running', movable: true });
  const s = focusStand([b]);
  assert.equal(s.bg.hidden, false);
  assert.equal(s.bg.children.indexOf(s.note) < s.bg.children.indexOf(s.btn), true, 'the words come before the button');
  assert.equal(s.note.getAttribute('role'), 'status');
  s.btn.click();
  assert.deepEqual(s.posted, [{ type: 'runInBackground', toolId: b.toolId, from: 'focus' }]);
  s.lines.answer('elsewhere', 'notFound');
  assert.equal(s.note.textContent, '', 'an answer for another call says nothing');
  s.lines.answer(b.toolId, 'notFound');
  assert.equal(s.note.textContent, 'Couldn’t move this to the background. It may have just finished or already be running in the background.');
  assert.deepEqual([s.btn.hidden, s.btn.disabled], [true, false], 'and the button goes');
  s.rows[b.id].item = { ...b, toolId: 'tool-later', id: b.id };
  s.lines.paint('t1');
  assert.deepEqual([s.note.textContent, s.btn.hidden], ['', false], 'calls that changed start afresh');

  s.btn.click();
  s.lines.answer('tool-later', 'failed');
  assert.deepEqual([s.note.textContent, s.btn.hidden, s.btn.disabled], ['Couldn’t move this to the background. Try again.', false, false], 'after a failure the button stays, to try again');
  s.btn.click();
  assert.equal(s.note.textContent, '', 'a new try clears the words');
  s.lines.answer('tool-later', 'disabled');
  assert.equal(s.note.textContent, 'Moving to the background is turned off for this session.');

  const c = call('Bash', { state: 'running', movable: true });
  const t = focusStand([c]);
  t.btn.click();
  t.lines.answer(c.toolId, 'moved');
  assert.deepEqual([t.note.textContent, t.bg.hidden], ['', true], 'a call that moved says nothing, and the row goes, as the panel draws none');
});

test('two calls moved at once say why only once both answered, and nothing if either moved', () => {
  const b1 = call('Bash', { state: 'running', movable: true });
  const b2 = call('Bash', { state: 'running', movable: true });
  const s = focusStand([b1, b2]);
  s.btn.click();
  assert.deepEqual(s.posted.map((m) => m.toolId), [b1.toolId, b2.toolId]);
  s.lines.answer(b1.toolId, 'notFound');
  assert.equal(s.note.textContent, '');
  s.lines.answer(b2.toolId, 'moved');
  assert.equal(s.note.textContent, '');
});

test("the page wires the rows to what the turn in progress does and to the host's answers", () => {
  assert.match(PAGE, /thinking: \(key\) => \{ const turn = focusThinkingTurn\(\); return turn != null && focusLastRun\.get\(turn\) === key; \},\n\s*goOn: \(\) => focusGoOn\(\),/);
  assert.match(PAGE, /function applyHead\(h\) \{\n\s*h = withPictures\(h\);\n\s*head = h;\n\s*paintFocusLive\(\);/, 'each new head may change who thinks and what runs on');
  assert.match(PAGE, /if \(m && m\.type === 'runInBackground' && m\.toolId\) focusLineOf\.answer\(m\.toolId, m\.outcome\);/);
  assert.match(PAGE, /return \(it\.kind === 'reasoning' && !narrationSaid\(it\)\) \|\| Number\.isInteger\(head\.thinkingTokens\) \? it\.turn : null;/, 'the turn whose last row is a thought thinks');
  assert.match(PAGE, /new Set\(\(\(head && head\.background\) \|\| \[\]\)\.map\(\(b\) => b && b\.itemId\)\.filter\(Boolean\)\)/, 'what runs on is what the head lists in the background');
  assert.match(CSS, /\.focus-line\.tl\.goes-on::before \{\n\s*box-sizing: border-box;\n\s*background: transparent;\n\s*border: 1\.5px solid/);
  assert.match(CSS, /\.focus-bg-note:empty \{\n\s*display: none;/);
});

test("the panel answers Run in background with each call's outcome, Focus view's and the card's alike", async () => {
  const conv = fakeConversation();
  const answers = { c1: 'notFound', c2: 'moved' };
  conv.runInBackground = async (toolId) => { if (toolId === 'boom') throw new Error('gone'); return answers[toolId] || 'failed'; };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const before = panel.posted.length;
    panel.fromPage({ type: 'runInBackground', toolId: 'c1', from: 'focus' });
    panel.fromPage({ type: 'runInBackground', toolId: 'c2', from: 'focus' });
    panel.fromPage({ type: 'runInBackground', toolId: 'boom', from: 'focus' });
    await settle();
    const got = panel.posted.slice(before).filter((m) => m.type === 'runInBackground' || m.type === 'note').map((m) => [m.type, m.toolId, m.outcome]);
    assert.deepEqual(got, [['runInBackground', 'c1', 'notFound'], ['runInBackground', 'c2', 'moved'], ['runInBackground', 'boom', 'failed']]);
    const mid = panel.posted.length;
    panel.fromPage({ type: 'runInBackground', toolId: 'c1', from: 'card' });
    await settle();
    assert.deepEqual(panel.posted.slice(mid).filter((m) => m.type === 'runInBackground' || m.type === 'note').map((m) => [m.type, m.toolId, m.outcome]), [['runInBackground', 'c1', 'notFound']],
      "the card's button gets the outcome too, and no note");
  } finally {
    chat.dispose();
  }
});

/* ---------- the command menu's Claude in Chrome ---------- */

test('the command menu lists Claude in Chrome under Settings while the page has /chrome, as the panel lists it', () => {
  const how = { agentName: 'Claude Code' };
  const chrome = { name: 'chrome', description: 'Open Claude in Chrome settings', icon: 'globe', over: true };
  const page = [{ name: 'extension-settings', description: 'Open extension settings' }, { name: 'focus', label: 'Focus view', toggle: false, description: 'Show only your messages' }, chrome];
  const agent = [{ name: 'chrome', description: 'Claude in Chrome (Beta) settings' }, { name: 'compact', description: 'Clear conversation history but keep a summary in context' }];
  const shown = (q, p = page) => C.slashItems(agent, p, q, how).map((c) => `${c.section}:${c.action ? c.label : `/${c.name}`}`);
  assert.deepEqual(shown('').filter((x) => x.startsWith('Settings:')), ['Settings:Extension settings', 'Settings:Focus view', 'Settings:Claude in Chrome']);
  assert.equal(shown('').includes('Slash Commands:/chrome'), true, 'the program\'s own /chrome is listed beside it, as the panel lists it');
  const row = C.slashItems(agent, page, '', how).find((c) => c.action === 'chrome-settings');
  assert.deepEqual([row.name, row.page, row.label, row.description], ['chrome', true, 'Claude in Chrome', 'Open Claude in Chrome settings']);
  assert.ok(shown('chrome').includes('Settings:Claude in Chrome'), 'words find it');
  const typed = C.slashItems(agent, page, 'chrome', how);
  assert.deepEqual([typed[0].name, typed[0].page], ['chrome', false], "the program's /chrome, typed in full, first; sent, the page opens the dialog (chat.js bareOver)");
  assert.equal(typed[C.slashEnter({ items: typed, index: -1, query: 'chrome', moved: false }).pick].action, 'chrome-settings', '/chrome typed in full with no row lit picks it');
  assert.equal(shown('', page.slice(0, 2)).some((x) => /Chrome/.test(x)), false, 'without /chrome on the page there is no row');
  assert.deepEqual(shown('', page.slice(0, 2)).filter((x) => x.startsWith('Slash Commands:')), ['Slash Commands:/chrome', 'Slash Commands:/compact'], 'and the program\'s own stays');
});

test("the host offers /chrome only while the program offers Claude in Chrome, and running it opens the page's dialog", () => {
  const H = require('../../src/host/claude-chrome');
  let st = { supported: false, offered: false, status: 'disconnected', error: '', noBrowsers: false, bySetting: false };
  const posted = [];
  const conv = { chromeState: () => st, chromeProbe: async () => st, chromeInfo: async () => ({ dialog: null, browsers: null }), setChromeSetting: async () => ({}),
    selectChromeBrowser: async () => ({}), disconnectChrome: async () => st, connectChrome: async () => st };
  const vscode = { Uri: { parse: (u) => ({ toString: () => u }) }, env: { openExternal: async () => true }, window: { showInformationMessage: async () => undefined } };
  const part = H.createClaudeChrome({ vscode, conversation: conv, post: (m) => posted.push(m), memo: { get: (k, d) => d, update: async () => {} } });
  try {
    assert.deepEqual([part.pageCommands(), part.runs('chrome')], [[], false], 'not with Bedrock, an API key or no claude.ai sign-in');
    st = { ...st, supported: true };
    assert.deepEqual(part.pageCommands().map((c) => c.name), ['chrome']);
    assert.equal(part.run('chrome'), true);
    assert.deepEqual(posted.pop(), { type: 'claudeChromeOpen' });
  } finally {
    part.dispose();
  }
});
