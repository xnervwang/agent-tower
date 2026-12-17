// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The section the Codex Settings tab opens on (src/host/codex-settings-panel.js open). Each Settings entry of Codex's
 * page goes to the General section whatever the page showed before: opened with no section, the tab shows General,
 * even after Hook feedback left it on Hooks, and whether or not that tab was closed in between. Opened with a
 * section, it shows that section.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('../host/fake-vscode');
const { createCodexSettings } = require('../../src/host/codex-settings-panel');

/* The host's tab: the panels it made, and the section named by each 'show' message it posted, in order. */
function host() {
  const { vscode } = fake.create();
  const shown = [];
  const made = [];
  vscode.window.createWebviewPanel = () => {
    const gone = [];
    const p = {
      webview: { html: '', postMessage: async (m) => { if (m && m.type === 'show') shown.push(m.section); return true; }, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
      onDidDispose: (fn) => { gone.push(fn); return { dispose() {} }; }, reveal() {}, dispose() { for (const fn of gone) fn(); },
    };
    made.push(p);
    return p;
  };
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => null, channels: () => [], conversation: () => null, folder: () => '/w',
    openConfig: async () => {} });
  return { s, shown, made };
}

test('opened with no section after Hook feedback left it on Hooks and the tab was closed, a new tab opens on General', () => {
  const t = host();
  t.s.open({ sessionId: 'cx-a', section: 'hooks' });
  assert.deepEqual(t.shown, ['hooks'], 'Hook feedback opens it on Hooks');
  t.made[0].dispose();
  t.s.open({});
  assert.equal(t.made.length, 2, 'a new tab');
  assert.deepEqual(t.shown, ['hooks', 'general'], 'on General, not on the section the closed tab showed');
});

test('opened with no section while the tab is open on Hooks, it comes to the front on General', () => {
  const t = host();
  t.s.open({ section: 'hooks' });
  t.s.open({});
  assert.equal(t.made.length, 1, 'the same tab');
  assert.deepEqual(t.shown, ['hooks', 'general']);
});

test('a section asked for is shown, and an unknown section name counts as none', () => {
  const t = host();
  t.s.open({ section: 'plugins' });
  t.s.open({ section: 'mcp' });
  t.s.open({ section: 'nothing' });
  assert.deepEqual(t.shown, ['plugins', 'mcp', 'general']);
});
