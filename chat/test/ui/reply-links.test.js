// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the links in a reply that point at files: which links media/chat.js's linkFile() reads as a file and at
 * which line, the click that opens one through 'openFile', and the panel opening a linked file in the conversation's
 * folder at that line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
/* Waits for `ok()` for up to two seconds, so that a loaded machine does not fail the check. */
async function until(ok) {
  for (let i = 0; i < 100 && !ok(); i++) await settle(20);
}

test('a link to a local path, a path with a line, or a file: URI names a file and its line', () => {
  assert.deepEqual(P.linkFile('/w/app/report.py'), { path: '/w/app/report.py', line: 0, col: 0 });
  assert.deepEqual(P.linkFile('src/report.py'), { path: 'src/report.py', line: 0, col: 0 }, 'relative');
  assert.deepEqual(P.linkFile('/w/app/report.py:12'), { path: '/w/app/report.py', line: 12, col: 0 });
  assert.deepEqual(P.linkFile('report.py:12:5'), { path: 'report.py', line: 12, col: 5 });
  assert.deepEqual(P.linkFile('report.py:12-20'), { path: 'report.py', line: 12, col: 0 }, 'a range keeps its first line');
  assert.deepEqual(P.linkFile('/w/app/report.py#L7'), { path: '/w/app/report.py', line: 7, col: 0 });
  assert.deepEqual(P.linkFile('/w/app/report.py#L7-L9'), { path: '/w/app/report.py', line: 7, col: 0 });
  assert.deepEqual(P.linkFile('/w/app/report.py#L7C3'), { path: '/w/app/report.py', line: 7, col: 3 });
  assert.deepEqual(P.linkFile('file:///w/app/report.py'), { path: '/w/app/report.py', line: 0, col: 0 });
  assert.deepEqual(P.linkFile('file:///w/app/my%20report.py#L4'), { path: '/w/app/my report.py', line: 4, col: 0 }, 'decoded, with its line');
  assert.deepEqual(P.linkFile('/w/app/my%20notes.md'), { path: '/w/app/my notes.md', line: 0, col: 0 }, 'markdown-it encodes a space');
  assert.deepEqual(P.linkFile('C:%5Cw%5Capp%5Creport.py:3'), { path: 'C:\\w\\app\\report.py', line: 3, col: 0 }, 'a Windows path is not a scheme');
  assert.deepEqual(P.linkFile('file:///C:/w/app/report.py#L3'), { path: 'c:/w/app/report.py', line: 3, col: 0 },
    'a Windows file: URI, its drive in lower case as VS Code writes it');
  assert.deepEqual(P.linkFile('README.md#usage'), { path: 'README.md', line: 0, col: 0 }, 'a heading opens the file');
});

test('a web address, another scheme, a place in the page and a malformed link are not files', () => {
  for (const href of ['https://example.com/a.py', 'http://x/y', 'mailto:a@b.c', 'vscode:extension/x', 'command:workbench.action.reload', '#top', '#', '', '//cdn.example.com/a.js', '/w/%E0%A4%A', 'javascript:void(0)']) {
    assert.equal(P.linkFile(href), null, href);
  }
  assert.equal(P.linkFile(`/${'a'.repeat(1100)}`), null, 'a path longer than the extension takes');
});

test('a click the page took on a link stops at the document, so VS Code\'s webview, listening on the window, does not open the link again', () => {
  const heard = [];
  const doc = { addEventListener: (type, fn) => heard.push({ type, fn }) };
  P.keepTakenLinks(doc);
  assert.deepEqual(heard.map((l) => l.type), ['click']);
  const link = { closest: (sel) => (sel === 'a[href]' ? link : null) };
  const text = { closest: () => null };
  const click = (target, taken) => {
    const e = { target, defaultPrevented: taken, stopped: false, stopPropagation() { this.stopped = true; } };
    heard[0].fn(e);
    return e.stopped;
  };
  assert.equal(click(link, true), true, 'a taken link');
  assert.equal(click(link, false), false, 'a link the page left alone is VS Code\'s to open');
  assert.equal(click(text, true), false, 'a taken click elsewhere goes on to the window');
  assert.equal(click(null, true), false);
  assert.match(PAGE, /\n\s*P\.keepTakenLinks\(document\);\n/, 'the page puts it on its document');
});

test('a click on a link to a file posts openFile with its line; any other link goes to openLink', () => {
  assert.match(PAGE, /const to = link\.classList\.contains\('image-link'\) && !link\.classList\.contains\('image-file'\) \? null : P\.linkFile\(link\.getAttribute\('href'\)\);\n\s*if \(to\) api\.postMessage\(\{ type: 'openFile', path: to\.path, line: to\.line, col: to\.col \}\);\n\s*else api\.postMessage\(\{ type: 'openLink', href: link\.getAttribute\('href'\) \}\);/);
});

test('the panel opens a linked file in the conversation\'s folder at its line, and an absolute one anywhere', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-links-'));
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-links-abs-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'report.py'), 'a\nb\nc\n');
  fs.writeFileSync(path.join(other, 'notes.md'), '# notes\n');
  const vscode = createFakeVscode();
  vscode.Range = class { constructor(a, b, c, d) { Object.assign(this, { startLine: a, startCharacter: b, endLine: c, endCharacter: d }); } };
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.cwd = root;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    const rel = P.linkFile('src/report.py#L3');
    panel.fromPage({ type: 'openFile', ...rel });
    const abs = P.linkFile(pathToFileURL(path.join(other, 'notes.md')).href);
    panel.fromPage({ type: 'openFile', ...abs });
    await until(() => vscode.rec.commands.filter((c) => c[0] === 'vscode.open').length >= 2);
    const opens = vscode.rec.commands.filter((c) => c[0] === 'vscode.open');
    assert.equal(opens.length, 2);
    /* The page writes a Windows drive in lower case, as VS Code's Uri.file does; the stand-in Uri keeps the path given. */
    const lowDrive = (p) => String(p).replace(/^([A-Z]):/, (_, d) => `${d.toLowerCase()}:`);
    const relOpen = opens.find((c) => lowDrive(c[1].fsPath) === lowDrive(path.join(root, 'src', 'report.py')));
    const absOpen = opens.find((c) => lowDrive(c[1].fsPath) === lowDrive(path.join(other, 'notes.md')));
    assert.ok(relOpen && absOpen);
    assert.deepEqual({ ...relOpen[2].selection }, { startLine: 2, startCharacter: 0, endLine: 2, endCharacter: 0 });
    assert.equal(absOpen[2].selection, undefined, 'no line, no selection');
  } finally {
    chat.dispose();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(other, { recursive: true, force: true });
  }
});
