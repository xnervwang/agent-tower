// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The IDE context a Codex conversation's messages carry (src/host/ide-context.js): its words, and what it reads. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createIdeContext, ideContextText, MAX_SELECTION } = require('../../src/host/ide-context');

test('the text is written as Codex\'s panel writes it', () => {
  assert.equal(ideContextText({ active: 'src/a.js', selection: 'const a = 1;', tabs: [{ label: 'a.js', path: 'src/a.js' }, { label: 'b.md', path: 'docs/b.md' }] }),
    '# Context from my IDE setup:\n\n## Active file: src/a.js\n\n## Active selection of the file:\nconst a = 1;\n## Open tabs:\n- a.js: src/a.js\n- b.md: docs/b.md\n');
  assert.equal(ideContextText({ active: 'src/a.js', tabs: [] }), '# Context from my IDE setup:\n\n## Active file: src/a.js\n', 'no selection, no section for it');
  assert.equal(ideContextText({ tabs: [{ label: 'b.md', path: 'docs/b.md' }] }), '# Context from my IDE setup:\n\n## Open tabs:\n- b.md: docs/b.md\n');
  assert.equal(ideContextText({}), '', 'nothing to say, nothing sent');
  const many = Array.from({ length: 8 }, (_, i) => ({ label: `f${i}`, path: `f${i}` }));
  assert.equal(ideContextText({ tabs: many }).split('\n').filter((l) => l.startsWith('- ')).length, 5, 'at most five tabs');
  assert.equal(ideContextText({ active: 'a', selection: 'x'.repeat(MAX_SELECTION + 10) }).split('\n')[5].length, MAX_SELECTION);
});

function editor(file, selected = '') {
  return { document: { uri: { scheme: 'file', fsPath: file }, getText: () => selected }, selection: { isEmpty: !selected } };
}

test('it reads the text editor in front, its selection and the files activated last, relative to the folders', async () => {
  const changed = [];
  let onActive = null;
  const a = editor('/w/app/src/a.js', 'let x;');
  const vscode = { window: { activeTextEditor: editor('/w/app/README.md'), onDidChangeActiveTextEditor: (fn) => { onActive = fn; return { dispose() {} }; } } };
  const store = new Map();
  const memo = { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } };
  const ide = createIdeContext({ vscode, memo, folders: () => ['/w/app'] });
  ide.onDidChange((v) => changed.push(v));
  onActive(editor('/elsewhere/notes.txt'));
  vscode.window.activeTextEditor = a;
  onActive(a);
  assert.equal(ide.on(), true, 'on until turned off');
  assert.equal(ide.text('/w/app'),
    '# Context from my IDE setup:\n\n## Active file: src/a.js\n\n## Active selection of the file:\nlet x;\n## Open tabs:\n- a.js: src/a.js\n- notes.txt: /elsewhere/notes.txt\n- README.md: README.md\n');
  /* A chat tab in front, as while you type in it: no text editor is active, so only the files activated last go, as
     Codex's panel in an editor tab sends them. */
  vscode.window.activeTextEditor = undefined;
  onActive(undefined);
  assert.equal(ide.text('/w/app'), '# Context from my IDE setup:\n\n## Open tabs:\n- a.js: src/a.js\n- notes.txt: /elsewhere/notes.txt\n- README.md: README.md\n');
  await ide.set(false);
  assert.deepEqual([ide.on(), changed], [false, [false]]);
  await ide.set(true);
  assert.equal(ide.on(), true);
  ide.dispose();
});

test('a switch another window changed reaches this window\'s pages when it comes to the front', async () => {
  let onState = null;
  let tick = null;
  const vscode = { window: { state: { focused: false }, onDidChangeWindowState: (fn) => { onState = fn; return { dispose() {} }; } } };
  const every = (fn) => { tick = fn; return 1; };
  /* One global state for both windows, as VS Code keeps it; only the window that writes is told of its own change. */
  const store = new Map();
  const memo = { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } };
  const here = createIdeContext({ vscode, memo, every, stop: () => {} });
  const there = createIdeContext({ vscode: { window: {} }, memo });
  const told = [];
  here.onDidChange((v) => told.push(v));
  await there.set(false);
  assert.deepEqual(told, [], 'nothing is heard here while the other window has the focus');
  onState({ focused: false });
  assert.deepEqual(told, [], 'losing the focus sends the pages nothing');
  onState({ focused: true });
  assert.deepEqual(told, [false], 'when the window comes to the front, its pages are told the switch is off');
  onState({ focused: true });
  assert.deepEqual(told, [false], 'only once, while the switch stays the same');
  await here.set(true);
  onState({ focused: true });
  assert.deepEqual(told, [false, true], 'a change made here reaches the pages at once, and not again on the focus');
  /* The other window's change reaches this window's copy of the state after its focus event: read again while it has
     the focus. */
  vscode.window.state.focused = true;
  store.set('agentTower.chat.ideContext', false);
  tick();
  assert.deepEqual(told, [false, true, false], 'a change that arrives while the window has the focus reaches the pages at the next poll');
  vscode.window.state.focused = false;
  store.set('agentTower.chat.ideContext', true);
  tick();
  assert.deepEqual(told, [false, true, false], 'and none while the window does not have the focus');
  here.dispose();
  there.dispose();
});
