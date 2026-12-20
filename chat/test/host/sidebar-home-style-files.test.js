// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's home page draws the Share feedback dialog, the model popup and a Codex page's green with the rules a
 * conversation's page has for them, each a style sheet of its own that it embeds whole (src/host/chat-sidebar.js
 * HOME_STYLES), after media/palette.css, each agent's colours, which they take theirs from: media/codex-feedback-dialog.css,
 * media/codex-model-popup.css and media/codex-accent.css. A conversation's page loads each next to the sheet it was once
 * part of (src/ui/page-files.js STYLES), so its rules keep their place in the order, and the palette before chat.css. The
 * home page takes no part of a sheet by the words of its comments or rules, and one of the sheets it cannot read is
 * named in the sidebar's log.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sidebarMod = require('../../src/host/chat-sidebar');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PARTS = ['palette.css', 'codex-feedback-dialog.css', 'codex-model-popup.css', 'codex-accent.css'];
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
/* As the page's <style> holds a sheet's text. */
const inStyle = (css) => css.replace(/<\/style/gi, '<\\/style');

test('the home page embeds the palette and the three sheets whole, in their order, before the sign-in page\'s and Sketch\'s', () => {
  assert.deepEqual(sidebarMod.HOME_STYLES, PARTS);
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  for (const f of PARTS) assert.ok(read(f).endsWith('}\n') || read(f).endsWith('*/\n'), `${f} ends with a whole rule or comment and a line break`);
  const signIn = ['signin-page.css', 'codex-signin.css', 'codex-mcp-reauth.css'].map((f) => inStyle(read(f))).join('\n');
  const want = `${PARTS.map((f) => inStyle(read(f))).join('')}${signIn}\n${inStyle(read('sketch.css'))}`;
  assert.ok(style.includes(want), 'the four files one after another, then media/signin-page.css, codex-signin.css, codex-mcp-reauth.css and sketch.css');
});

test('the sidebar takes no part of a style sheet by the words in it', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'host', 'chat-sidebar.js'), 'utf8');
  assert.doesNotMatch(src, /\bpartOf\b/, 'no partOf');
  assert.doesNotMatch(src, /\b(?:DIALOG|PICKER|ACCENT)_(?:START|END)\b/, 'none of the markers it cut by');
  assert.doesNotMatch(src, /\.(?:indexOf|slice)\([^)]*['"`]\\?n?(?:\/\*|body\[)/, 'nothing found in a sheet by a comment or a selector of its rules');
});

test('a conversation\'s page loads each sheet next to the one it was part of, where its rules were in the order', () => {
  const names = pageFiles.STYLES.map((e) => `${e[0]}/${e[1]}`);
  const at = (f) => names.indexOf(`media/${f}`);
  for (const f of [...PARTS, 'codex-composer.css', 'codex-chrome.css', 'chat.css']) assert.ok(at(f) >= 0, `STYLES lists ${f}`);
  assert.equal(at('codex-feedback-dialog.css'), at('codex-composer.css') - 1, 'the Share feedback dialog right before codex-composer.css, whose Chat memories box is built over the dialog\'s box');
  assert.equal(at('codex-model-popup.css'), at('codex-chrome.css') + 1, 'the model popup right after codex-chrome.css');
  const chatLast = pageFiles.chatParts('style').slice(-1)[0][1];
  assert.equal(at('codex-accent.css'), at(chatLast) + 1, 'a Codex page\'s green right after chat.css and the sheets cut from it, over its accent for a light or high contrast theme');
  assert.equal(at('palette.css'), at('chat.css') - 1, 'each agent\'s colours right before chat.css, whose rules take them');
});

test('the sheets they were part of no longer have them', () => {
  for (const [f, marks] of [['codex-composer.css', ['/* ---- Share feedback dialog: start ----', '/* ---- Share feedback dialog: end ---- */']],
    ['codex-chrome.css', ['/* ---- Model popup: start ----', '/* ---- Model popup: end ---- */']],
    ['chat.css', ["/* ---------- a Codex page's accent: the green of the extension's icon ---------- */"]]]) {
    for (const m of marks) assert.ok(!read(f).includes(m), `${f} has no ${m}`);
  }
  for (const [f, rule, own] of [['codex-composer.css', '\n.cx-fb {\n', 'codex-feedback-dialog.css'], ['codex-chrome.css', '\n.home-pop.cx-mp-box {\n', 'codex-model-popup.css'],
    ['chat.css', '\n  --cx-green: var(--palette-codex-icon);\n', 'codex-accent.css']]) {
    assert.ok(!read(f).includes(rule) && read(own).includes(rule), `${JSON.stringify(rule.trim())} is in ${own}, not in ${f}`);
  }
});

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

test('a sheet the home page cannot read is left out and named in the sidebar\'s log', () => {
  const file = require.resolve('../../src/host/chat-sidebar');
  const kept = require.cache[file];
  const readFileSync = fs.readFileSync;
  delete require.cache[file];
  fs.readFileSync = function readFileSyncBut(p, ...rest) {
    if (path.basename(String(p)) === 'codex-accent.css') {
      const e = new Error(`ENOENT: no such file or directory, open '${p}'`);
      e.code = 'ENOENT';
      throw e;
    }
    return readFileSync.call(this, p, ...rest);
  };
  try {
    const fresh = require(file);
    const lines = [];
    const vscode = {
      version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, env: {}, Uri: { parse: (s) => s }, window: {},
      workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: new Emitter().event },
    };
    const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
    const s = fresh.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, log: (l) => lines.push(String(l)) });
    s.provider.resolveWebviewView(view);
    assert.match(view.webview.html, /<style>[\s\S]*\.home-pop\.cx-mp-box \{/, 'the home page is drawn, with the sheets it could read');
    assert.ok(!view.webview.html.includes('--cx-green: var(--palette-codex-icon);'), 'without the one it could not');
    assert.deepEqual(lines.filter((l) => l.includes('codex-accent.css')).length, 1, 'which the sidebar\'s log names once');
  } finally {
    fs.readFileSync = readFileSync;
    delete require.cache[file];
    if (kept) require.cache[file] = kept;
  }
});
