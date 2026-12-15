// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a tool call's IN or OUT opened in an editor, as the Claude Code panel opens one: a read-only document named
 * after the call, a line of text or a command in a plain text whose lines wrap, and the page's box that opens it only
 * while it shows part of its text.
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

function fakeVscode() {
  const seen = { providers: [], opened: [], language: [], shown: [] };
  let provide = null;
  const vscode = {
    Uri: { from: (o) => ({ ...o, toString: () => `${o.scheme}:${o.path}?${o.query}` }) },
    workspace: {
      registerTextDocumentContentProvider: (scheme, p) => { seen.providers.push(scheme); provide = p; return { dispose() {} }; },
      openTextDocument: async (uri) => { seen.opened.push(uri); return { uri, languageId: 'plaintext', text: provide.provideTextDocumentContent(uri) }; },
    },
    languages: { setTextDocumentLanguage: async (doc, id) => { seen.language.push(id); return { ...doc, languageId: id }; } },
    window: { showTextDocument: async (doc, opts) => { seen.shown.push([doc.languageId, doc.text, opts]); } },
  };
  return { vscode, seen };
}

test('a line of text or a command wraps; text of several lines does not', () => {
  assert.equal(wraps('ls -la /tmp'), true);
  assert.equal(wraps('one\ntwo'), false);
  assert.equal(wraps('one\ntwo', true), true, 'a command wraps whatever its lines');
  assert.equal(wraps('one\n\n'), true, 'blank lines at its end do not count');
});

test('it opens a read-only document named after the call, in the wrapped plain text when it wraps', async () => {
  const { vscode, seen } = fakeVscode();
  const subs = [];
  assert.equal(await openContent(vscode, { title: 'Bash IN', text: '{"command":"ls"}', subscriptions: subs }), true);
  assert.equal(await openContent(vscode, { title: 'Read OUT', text: 'a\nb\nc' }), true);
  assert.deepEqual(seen.providers, [SCHEME], 'one provider, for every document');
  assert.equal(subs.length, 1);
  assert.match(seen.opened[0].path, /^\/Bash IN \([a-z0-9]{1,6}\)$/);
  assert.deepEqual(seen.shown.map((s) => [s[0], s[1], s[2].preview]), [[WRAPPED_TEXT, '{"command":"ls"}', true], ['plaintext', 'a\nb\nc', true]]);
  assert.equal(await openContent(vscode, { title: 'x', text: '' }), false, 'nothing to open');
  assert.equal(await openContent(vscode, { title: 'a/b', text: 'z' }), true);
  assert.match(seen.opened[2].path, /^\/a b \(/, 'a slash in the title is no folder');
});

test('the wrapped plain text is a language of the extension whose lines wrap, as the panel\'s claude-wrapped-text', () => {
  assert.ok(PKG.contributes.languages.some((l) => l.id === 'agentTower.wrappedText' && l.aliases.includes('Plain Text (wrapped)')));
  assert.deepEqual(PKG.contributes.configurationDefaults['[agentTower.wrappedText]'],
    { 'editor.wordWrap': 'on', 'editor.unicodeHighlight.ambiguousCharacters': false, 'editor.unicodeHighlight.invisibleCharacters': false });
});

test('the page opens a box that shows part of its text, and the panel opens the call\'s input or output', () => {
  const pre = (sh, ch, sw, cw) => ({ scrollHeight: sh, clientHeight: ch, scrollWidth: sw, clientWidth: cw });
  assert.equal(P.partCut([pre(100, 100, 50, 50)], false), false, 'all of it shows');
  assert.equal(P.partCut([pre(600, 300, 50, 50)], false), true, 'cut by its height');
  assert.equal(P.partCut([pre(100, 100, 900, 400)], false), true, 'or a line wider than it');
  assert.equal(P.partCut([pre(100, 100, 50, 50)], true), true, 'or a long output folded');
  assert.match(PAGE, /partOpens\(entry, entry\.inBox, 'input'\);\n\s*partOpens\(entry, entry\.outBox, 'output'\);/);
  assert.match(PAGE, /if \(!pre \|\| !box\.contains\(pre\) \|\| e\.offsetX > pre\.clientWidth \|\| e\.offsetY > pre\.clientHeight \|\| !cut\(\)\) return;/, 'not a click on its scroll bar');
  assert.match(PAGE, /if \(sel && !sel\.isCollapsed && box\.contains\(sel\.anchorNode\)\) return;\n\s*if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part \}\);/, 'nor one that ends a selection');
  assert.match(CSS, /\.tool-row\.opens pre \{\n\s*cursor: pointer;/);
  assert.match(PANEL, /case 'openToolPart': \{\n\s*const item = this\.state\.items\.find\(\(it\) => it\.id === String\(msg\.itemId \|\| ''\) && it\.kind === 'tool'\);/);
  assert.match(PANEL, /if \(text\) openContent\(this\.vscode, \{ title: `\$\{item\.name \|\| 'Tool'\} \$\{part === 'input' \? 'IN' : 'OUT'\}`, text,/);
});
