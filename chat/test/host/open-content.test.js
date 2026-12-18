// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a tool call's IN or OUT opened in an editor, as the Claude Code panel opens one: a read-only document named
 * after the call, in the panel's Plain Text (wrapped) when it is a line of text or asks to wrap, and the page's box that
 * opens it only while it shows part of its text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openContent, wraps, SCHEME, WRAPPED_TEXT } = require('../../src/host/open-content');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function fakeVscode(guessed = 'plaintext') {
  const seen = { providers: [], opened: [], shown: [], set: [] };
  let provide = null;
  const vscode = {
    Uri: { from: (o) => ({ ...o, toString: () => `${o.scheme}:${o.path}?${o.query}` }) },
    workspace: {
      registerTextDocumentContentProvider: (scheme, p) => { seen.providers.push(scheme); provide = p; return { dispose() {} }; },
      openTextDocument: async (uri) => { seen.opened.push(uri); return { uri, languageId: guessed, text: provide ? provide.provideTextDocumentContent(uri) : '' }; },
    },
    languages: { setTextDocumentLanguage: async (doc, id) => { seen.set.push([doc.text, id]); return { ...doc, languageId: id }; } },
    window: { showTextDocument: async (doc, opts) => { seen.shown.push([doc.text, doc.languageId, opts]); } },
  };
  return { vscode, seen };
}

test('a line of text, or a text asked to wrap, wraps; text of several lines does not', () => {
  assert.equal(wraps('ls -la /tmp'), true);
  assert.equal(wraps('one\ntwo'), false);
  assert.equal(wraps('one\ntwo', true), true, 'asked to wrap, it wraps whatever its lines');
  assert.equal(wraps('one\n\n'), true, 'blank lines at its end do not count');
});

test('it opens a read-only document named after the call, in Plain Text (wrapped) when it wraps', async () => {
  const { vscode, seen } = fakeVscode();
  const subs = [];
  assert.equal(await openContent(vscode, { title: 'Bash input', text: '{"command":"ls"}', subscriptions: subs }), true);
  assert.equal(await openContent(vscode, { title: 'Read output', text: 'a\nb\nc' }), true);
  assert.equal(await openContent(vscode, { title: 'Agent output', text: 'a\nb', wraps: true }), true);
  assert.deepEqual(seen.providers, [SCHEME], 'one provider, for every document');
  assert.equal(subs.length, 1);
  assert.match(seen.opened[0].path, /^\/Bash input \([a-z0-9]{1,6}\)$/);
  assert.deepEqual(seen.shown.map((s) => [s[0], s[1], s[2].preview]),
    [['{"command":"ls"}', WRAPPED_TEXT, true], ['a\nb\nc', 'plaintext', true], ['a\nb', WRAPPED_TEXT, true]],
    'the one line and the text asked to wrap in the wrapped language before they show; the lines as plain text');
  const guessed = fakeVscode('python');
  await openContent(guessed.vscode, { title: 'x', text: '#!/usr/bin/env python', wraps: true });
  assert.deepEqual(guessed.seen.set, [], 'a text the editor took for another language keeps it');
  assert.equal(await openContent(vscode, { title: 'x', text: '' }), false, 'nothing to open');
  assert.equal(await openContent(vscode, { title: 'a/b', text: 'z' }), true);
  assert.match(seen.opened[3].path, /^\/a b \(/, 'a slash in the title is no folder');
});

test('the extension contributes the Claude Code panel\'s two languages and their defaults, under the panel\'s ids', () => {
  assert.deepEqual(PKG.contributes.languages.filter((l) => l.id.startsWith('claude-')),
    [{ id: 'claude-wrapped-text', aliases: ['Plain Text (wrapped)'] }, { id: 'claude-changed-parts', aliases: [] }]);
  assert.deepEqual(PKG.contributes.configurationDefaults, {
    '[claude-wrapped-text]': { 'editor.wordWrap': 'on', 'editor.unicodeHighlight.ambiguousCharacters': false, 'editor.unicodeHighlight.invisibleCharacters': false },
    '[claude-changed-parts]': { 'editor.lineNumbers': 'off' },
  });
});

test('the page opens a box that shows part of its text, and the panel opens the call\'s input or output', () => {
  const pre = (sh, ch, sw, cw) => ({ scrollHeight: sh, clientHeight: ch, scrollWidth: sw, clientWidth: cw });
  assert.equal(P.partCut([pre(100, 100, 50, 50)], false), false, 'all of it shows');
  assert.equal(P.partCut([pre(600, 300, 50, 50)], false), true, 'cut by its height');
  assert.equal(P.partCut([pre(100, 100, 900, 400)], false), true, 'or a line wider than it');
  assert.equal(P.partCut([pre(100, 100, 50, 50)], true), true, 'or a long output folded');
  assert.match(PAGE, /partOpens\(entry, entry\.inBox, 'input'\);\n\s*partOpens\(entry, entry\.outBox, 'output'\);/);
  assert.match(PAGE, /if \(!pre \|\| !box\.contains\(pre\) \|\| e\.offsetX > pre\.clientWidth \|\| e\.offsetY > pre\.clientHeight \|\| !cut\(\)\) return;/, 'not a click on its scroll bar');
  assert.match(PAGE, /if \(sel && !sel\.isCollapsed && box\.contains\(sel\.anchorNode\)\) return;\n(?:\s*\/\*[^*]*\*\/\n)?\s*if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: part === 'input' && CFD && CFD\.folds\(entry\) \? 'command' : part \}\);/,
    'nor one that ends a selection; a folded command\'s box opens the command (claude-command-fold.js)');
  assert.match(CSS, /\.tool-row\.opens pre \{\n\s*cursor: pointer;/);
  assert.match(PANEL, /case 'openToolPart': \{\n\s*const item = this\.state\.items\.find\(\(it\) => it\.id === String\(msg\.itemId \|\| ''\) && it\.kind === 'tool'\);/);
  assert.match(PANEL, /if \(text\) openContent\(this\.vscode, \{ title: partTitle\(item\.name, part, engine\), text, wraps: partWraps\(\{ tool: item\.name, part, text \}\), named: true \}\)/);
});
