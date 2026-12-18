// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a file opened from a Claude Code page as Claude Code's panel opens one: the editor group it opens in
 * (src/host/claude-open-column.js), the lines a Read's file name selects (media/claude-read-lines.js linkLines, the
 * page's link and src/ui/chat-panel.js openFile), and a failed Read's row (media/claude-edit-failure.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OC = require('../../src/host/claude-open-column');
const RL = require('../../media/claude-read-lines.js');
const EF = require('../../media/claude-edit-failure.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-edit-failure.css'), 'utf8');

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
const uri = (p) => ({ path: p, scheme: 'file', toString: () => `file://${p}` });
const chat = () => ({ input: new TabInputCustom(uri('/c3a9'), 'agentTower.chat.chat') });
const text = (p) => ({ input: new TabInputText(uri(p)) });
const webview = () => ({ input: new TabInputWebview('mainThreadWebview-markdown.preview') });
const FILE = uri('/w/alpha.txt');
function windowOf(groups) {
  const all = groups.map((tabs, i) => ({ viewColumn: i + 1, tabs, activeTab: tabs[0] || null }));
  return { TabInputText, TabInputCustom, TabInputWebview, ViewColumn: { Active: -1, Beside: -2 }, window: { tabGroups: { all, activeTabGroup: all[0] } } };
}

test('a file opens in the group showing it, else that of the editor last in front, else the leftmost editor, else beside', () => {
  const own = { viewColumn: 1 };
  assert.equal(OC.openColumn(windowOf([[chat()], [text('/w/other.txt')], [text('/w/alpha.txt')]]), own, FILE, { last: 2 }), 3, 'the group showing the file');
  assert.equal(OC.openColumn(windowOf([[chat()], [text('/w/b.txt')], [text('/w/c.txt')]]), own, FILE, { last: 3 }), 3, 'the editor last in front');
  assert.equal(OC.openColumn(windowOf([[chat()], [text('/w/b.txt')], [text('/w/c.txt')]]), own, FILE, {}), 2, 'the leftmost editor');
  assert.equal(OC.openColumn(windowOf([[chat()], [webview()]]), own, FILE, {}), 2, 'a web view in front');
  assert.equal(OC.openColumn(windowOf([[chat()]]), own, FILE, {}), -2, 'no other group: beside');
  assert.equal(OC.openColumn(windowOf([[text('/w/b.txt')], [chat()]]), { viewColumn: 2 }, FILE, {}), 1, 'a group to the left');
});

test('with other tabs in the chat\'s group, the setting off or the chat in the side bar, the active group', () => {
  assert.equal(OC.openColumn(windowOf([[chat(), text('/w/b.txt')], [text('/w/alpha.txt')]]), { viewColumn: 1 }, FILE, {}), undefined);
  assert.equal(OC.openColumn(windowOf([[chat()], [text('/w/alpha.txt')]]), { viewColumn: 1 }, FILE, { lock: false }), undefined);
  assert.equal(OC.openColumn(windowOf([[chat()], [text('/w/alpha.txt')]]), null, FILE, {}), undefined);
  assert.equal(OC.openColumn({ ViewColumn: { Beside: -2 }, window: {} }, { viewColumn: 1 }, FILE, {}), undefined);
});

test('the host picks the group for a Claude Code page only; any other page opens beside the conversation', () => {
  assert.match(HOST, /if \(this\.state\.engine === 'claude'\) \{\n\s*const column = claudeOpenColumn\.openColumn\(this\.vscode, this\.chatTab\(\), Uri\.file\(file\), \{ lock: this\.groupOptions\(\)\.lock, last: diffGroup\.lastEditorColumn\(\) \}\);\n\s*if \(column !== undefined\) options\.viewColumn = column;\n\s*\} else if \(ViewColumn\) options\.viewColumn = ViewColumn\.Beside;/);
});

test('a Read\'s file name selects the lines its limit asks for; with an offset alone its line, with neither none', () => {
  const read = (input) => ({ kind: 'tool', name: 'Read', input: JSON.stringify(input) });
  assert.deepEqual(RL.linkLines(read({ file_path: '/w/a.js', limit: 5 })), { line: 1, end: 5 });
  assert.deepEqual(RL.linkLines(read({ file_path: '/w/a.js', offset: 10, limit: 4 })), { line: 10, end: 13 });
  assert.deepEqual(RL.linkLines(read({ file_path: '/w/a.js', offset: 10 })), { line: 10 });
  assert.equal(RL.linkLines(read({ file_path: '/w/a.js' })), null);
  assert.equal(RL.linkLines({ kind: 'tool', name: 'Edit', input: '{"limit":5}' }), null);
  assert.match(PAGE, /const span = RL \? RL\.linkLines\(entry\.item\) : null;\n\s*if \(span\) entry\.summary\.dataset\.line = String\(span\.line\);\n\s*if \(span && span\.end !== undefined\) entry\.summary\.dataset\.end = String\(span\.end\); else delete entry\.summary\.dataset\.end;/);
  assert.match(PAGE, /\.\.\.\(file\.dataset\.end \? \{ end: Number\(file\.dataset\.end\) \|\| 0 \} : \{\}\)/);
});

function setup(engine) {
  const vscode = createFakeVscode();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-open-read-'));
  fs.writeFileSync(path.join(root, 'a.js'), Array.from({ length: 20 }, (_, i) => `line ${i + 1}\n`).join(''));
  vscode.workspace.workspaceFolders = [{ uri: Uri.file(root) }];
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  vscode.Range = class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  conversation.cwd = root;
  const view = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, view, root };
}
const rangeOf = (r) => [r.start.line, r.start.character, r.end.line, r.end.character];

test('a Read\'s file name opens its file with the lines it read selected, on a Claude Code page only', async () => {
  for (const [engine, want] of [['claude', [9, 0, 13, 0]], ['opencode', [9, 0, 9, 0]]]) {
    const s = setup(engine);
    try {
      const opened = new Promise((resolve) => {
        const run = s.vscode.commands.executeCommand;
        s.vscode.commands.executeCommand = (...a) => { const r = run.apply(s.vscode.commands, a); if (a[0] === 'vscode.open') resolve(a); return r; };
      });
      s.panel.fromPage({ type: 'ready' });
      s.panel.fromPage({ type: 'openFile', path: path.join(s.root, 'a.js'), line: 10, col: 0, end: 13 });
      const [, , options] = await opened;
      assert.deepEqual(rangeOf(options.selection), want, `${engine}: the selection`);
    } finally { s.panel.dispose(); fs.rmSync(s.root, { recursive: true, force: true }); }
  }
});

test('a failed Read says Failed, its OUT label for a screen reader, the edge of its box in the error colour in high contrast', () => {
  const read = (over = {}) => ({ kind: 'tool', name: 'Read', state: 'error', result: "EACCES: permission denied, open '/w/secret.txt'", ...over });
  assert.equal(EF.failedWord(read()), 'Failed');
  assert.equal(EF.failedWord(read(), 'Codex'), '');
  assert.equal(EF.failedWord(read({ state: 'done' })), '');
  assert.equal(EF.failedWord(read({ outcome: 'declined' })), '');
  assert.equal(EF.failedWord(read({ result: '' })), '');
  assert.equal(EF.failedWord(read({ name: 'read' }), 'OpenCode'), '', 'OpenCode\'s read keeps its row');
  assert.equal(EF.sentenceOf(read({ fileRefusal: { reason: 'is_folder' } })), '', 'its sentence is the one any call gets');
  assert.equal(EF.refusalSentence(read({ fileRefusal: { reason: 'is_folder' } })), 'This is a folder, not a file.');
  const classes = new Set();
  const el = { classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } } };
  const bodyBox = { children: [] };
  const outBox = { parentNode: bodyBox };
  const diffBox = { parentNode: bodyBox, hidden: false };
  bodyBox.children.push(diffBox, outBox);
  bodyBox.insertBefore = () => { throw new Error('a read\'s boxes stay where they are'); };
  EF.paint({ el, bodyBox, diffBox, outBox }, read());
  assert.ok(classes.has('ef-failed'));
  assert.equal(diffBox.hidden, false);
  assert.match(CSS, /\.tool\.ef-failed:not\(\.ef-with-input\) \.tool-out > \.tool-row-label \{\n\s*position: absolute;/);
  assert.match(CSS, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \.tool\.ef-failed > \.tool-body,/);
});
