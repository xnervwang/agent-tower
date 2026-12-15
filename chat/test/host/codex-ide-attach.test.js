// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The IDE context of a Codex conversation under agentTower.chat.attachOpenFile and attachSelection
 * (src/host/ide-context.js): each setting keeps its part of the editor's state out of the messages on its own, and
 * with both off nothing of the editor goes and the switch reads as off.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createIdeContext } = require('../../src/host/ide-context');

const SECTION = 'agentTower.chat';

function editor(file, selected = '') {
  return { document: { uri: { scheme: 'file', fsPath: file }, getText: () => selected }, selection: { isEmpty: !selected } };
}

/* A window with README.md in front, lines selected in it, and the two settings as `cfg` holds them. */
function world(cfg, selected = 'line two\nline three') {
  const subs = [];
  const ed = editor('/w/app/README.md', selected);
  const vscode = {
    window: { activeTextEditor: ed, onDidChangeActiveTextEditor: () => ({ dispose() {} }) },
    workspace: {
      getConfiguration: (section) => ({ get: (k, d) => (section === SECTION && Object.prototype.hasOwnProperty.call(cfg, k) ? cfg[k] : d) }),
      onDidChangeConfiguration: (fn) => { subs.push(fn); return { dispose() {} }; },
    },
  };
  const store = new Map();
  const memo = { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } };
  const ide = createIdeContext({ vscode, memo, folders: () => ['/w/app'], section: SECTION });
  const change = (keys) => { for (const fn of subs) fn({ affectsConfiguration: (k) => keys.some((x) => k === `${SECTION}.${x}`) }); };
  return { ide, change };
}

test('with both settings on, the file, its selection and the open tabs go, as Codex\'s panel sends them', () => {
  const { ide } = world({});
  assert.equal(ide.on(), true);
  assert.equal(ide.text('/w/app'),
    '# Context from my IDE setup:\n\n## Active file: README.md\n\n## Active selection of the file:\nline two\nline three\n## Open tabs:\n- README.md: README.md\n');
});

test('attachSelection off alone keeps the selection out; the file and the open tabs still go', () => {
  const { ide } = world({ attachSelection: false });
  assert.equal(ide.on(), true);
  assert.equal(ide.text('/w/app'), '# Context from my IDE setup:\n\n## Active file: README.md\n\n## Open tabs:\n- README.md: README.md\n');
});

test('attachOpenFile off alone sends only selected lines, named by their file, and no open tabs', () => {
  const { ide } = world({ attachOpenFile: false });
  assert.equal(ide.on(), true);
  assert.equal(ide.text('/w/app'), '# Context from my IDE setup:\n\n## Active file: README.md\n\n## Active selection of the file:\nline two\nline three');
  const bare = world({ attachOpenFile: false }, '');
  assert.equal(bare.ide.text('/w/app'), '', 'nothing selected, nothing of the editor goes');
});

test('with both off nothing goes and the switch reads as off; turning a setting back on turns it on, and pages hear both', async () => {
  const { ide, change } = world({ attachOpenFile: false, attachSelection: false });
  const heard = [];
  ide.onDidChange((v) => heard.push(v));
  assert.equal(ide.on(), false, 'off while the settings keep everything out');
  assert.equal(ide.text('/w/app'), '');
  await ide.set(true);
  assert.equal(ide.on(), false, '/ide cannot send what the settings keep out');
  assert.deepEqual(heard, [false], 'the pages are told the state they show');
  change(['attachSelection']);
  assert.deepEqual(heard, [false, false]);
  change(['useCtrlEnterToSend']);
  assert.equal(heard.length, 2, 'another setting is not heard');
  ide.dispose();
});

test('a setting turned on again is heard', () => {
  const cfg = { attachOpenFile: false, attachSelection: false };
  const { ide, change } = world(cfg);
  const heard = [];
  ide.onDidChange((v) => heard.push(v));
  cfg.attachOpenFile = true;
  change(['attachOpenFile']);
  assert.deepEqual([ide.on(), heard], [true, [true]]);
});

test('a page in an editor tab, the active editor while you type in it, sends only the files activated last, as Codex\'s panel in a tab', () => {
  let onActive = null;
  const readme = editor('/w/app/README.md', 'line two');
  const vscode = { window: { activeTextEditor: readme, onDidChangeActiveTextEditor: (fn) => { onActive = fn; return { dispose() {} }; } } };
  /* The file editor the user was in before the chat tab is known to the extension, and is not what Codex's panel reads. */
  const ide = createIdeContext({ vscode, memo: null, selection: { lastEditor: () => readme }, folders: () => ['/w/app'] });
  vscode.window.activeTextEditor = undefined;
  onActive(undefined);
  assert.equal(ide.text('/w/app'), '# Context from my IDE setup:\n\n## Open tabs:\n- README.md: README.md\n');
  vscode.window.activeTextEditor = readme;
  onActive(readme);
  assert.match(ide.text('/w/app'), /## Active file: README\.md\n\n## Active selection of the file:\nline two/, 'beside a page in the sidebar, the editor in front and its selection');
});
