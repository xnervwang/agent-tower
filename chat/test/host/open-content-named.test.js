// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A write's text opened from its row on a Claude Code page, labelled as the Claude Code panel's new look labels it
 * (src/host/open-content.js `named`, freeName): the title alone, the letters that tell two documents apart in the
 * folder of its path, a space after the name, and " (2)", " (3)"... while a tab of that label stays open. Other pages
 * keep the letters after the title.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openContent, freeName } = require('../../src/host/open-content');

const ROOT = path.join(__dirname, '..', '..');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputCustom { constructor(viewType) { this.viewType = viewType; } }
/* A conversation's tab, as src/host/diff-group.js isChatTab knows it. */
const CHAT = `${require('../../src/brand').prefix}.chat`;

/* A stand-in VS Code whose window has groups `groups` ([{ isActive, tabs: [{ label, isPreview, input }] }]), the
   active tab of the active group the one marked `front`. */
function fakeVscode(groups = []) {
  const opened = [];
  const all = groups.map((g) => ({ ...g, activeTab: g.tabs.find((t) => t.front) || g.tabs[0] }));
  const vscode = {
    TabInputText,
    TabInputCustom,
    Uri: { from: (o) => ({ ...o, toString: () => `${o.scheme}:${o.path}?${o.query}` }) },
    workspace: {
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      openTextDocument: async (uri) => { opened.push(uri); return { uri, languageId: 'plaintext' }; },
    },
    languages: { setTextDocumentLanguage: async (doc, id) => ({ ...doc, languageId: id }) },
    window: { showTextDocument: async () => {}, tabGroups: { all, activeTabGroup: all.find((g) => g.isActive) || null } },
  };
  return { vscode, opened };
}
const text = (label, more = {}) => ({ label, isPreview: false, input: new TabInputText({ path: `/${label}` }), ...more });
const chat = (more = {}) => ({ label: 'Claude Code', isPreview: false, input: new TabInputCustom(`mainThreadWebview-${CHAT}`), ...more });

test('named: the title alone labels the tab, the letters in its folder and a space after it', async () => {
  const { vscode, opened } = fakeVscode();
  assert.equal(await openContent(vscode, { title: 'Write report.py', text: 'print(1)\n', named: true }), true);
  assert.match(opened[0].path, /^\/[a-z0-9]{1,6}\/Write report\.py $/);
  assert.equal(opened[0].path.split('/')[1], opened[0].query, 'the folder is the letters that find its text');
  await openContent(vscode, { title: 'Write a/b.py', text: 'x', named: true });
  assert.match(opened[1].path, /^\/[a-z0-9]{1,6}\/Write a b\.py $/, 'a slash in the title is no folder');
  await openContent(vscode, { title: 'Write report.py', text: 'x' });
  assert.match(opened[2].path, /^\/Write report\.py \([a-z0-9]{1,6}\)$/, 'not named: the letters after the title, as before');
});

test('a tab of the same label that stays open gives the next number; one the document takes the place of does not', () => {
  const name = 'Write report.py';
  assert.equal(freeName(fakeVscode().vscode, name), name, 'no tabs');
  assert.equal(freeName(fakeVscode([{ isActive: true, tabs: [text('Write report.py ')] }]).vscode, name), 'Write report.py (2)', 'its label trimmed');
  assert.equal(freeName(fakeVscode([{ isActive: true, tabs: [text('Write report.py '), text('Write report.py (2) ')] }]).vscode, name), 'Write report.py (3)');
  assert.equal(freeName(fakeVscode([{ isActive: true, tabs: [text('Write report.py ', { isPreview: true })] }]).vscode, name), name,
    'a preview tab in the group in front is taken over');
  const elsewhere = [{ isActive: true, tabs: [text('main.js', { front: true })] }, { isActive: false, tabs: [text('Write report.py ', { isPreview: true })] }];
  assert.equal(freeName(fakeVscode(elsewhere).vscode, name), 'Write report.py (2)', 'a preview tab in another group stays while an editor is in front');
  const chatFront = [{ isActive: true, tabs: [chat({ front: true })] }, { isActive: false, tabs: [text('Write report.py ', { isPreview: true })] }];
  assert.equal(freeName(fakeVscode(chatFront).vscode, name), name, "any preview tab is taken over while a conversation's tab is in front");
  const chatFrontKept = [{ isActive: true, tabs: [chat({ front: true })] }, { isActive: false, tabs: [text('Write report.py ')] }];
  assert.equal(freeName(fakeVscode(chatFrontKept).vscode, name), 'Write report.py (2)', 'a tab that is not a preview stays');
});

test("the text a message carried opens in an editor named Attachment, as the panel's new look names it, not with a code after the name", () => {
  assert.match(PANEL, /case 'openAttachment':[\s\S]*?openContent\(this\.vscode, \{ title: 'Attachment', text: msg\.text, named: true \}\)/);
  assert.match(PANEL, /case 'openPasted': \{[\s\S]*?openContent\(this\.vscode, \{ title: 'Attachment', text, named: true \}\)/);
});

test("the panel names a write's text so on a Claude Code page alone", () => {
  assert.match(PANEL, /await openContent\(this\.vscode, \{ \.\.\.open, named: this\.state\.engine === 'claude' \}\);/);
});
