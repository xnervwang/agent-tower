// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The block a chat page shows while it opens (src/ui/opening-splash.js): the agent's official logo, from the same files
 * as the logo beside its conversations (src/host/logo.js logoFiles), its name with the conversation's title, and
 * Opening…, in the theme's colours. The logo slowly fades in and out, and stays still where motion is reduced; there is
 * no spinner. The chat page puts the block first in its body and shows it while the body is hidden, and media/chat.js
 * takes it away once the page shows the whole conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const splash = require('../../src/ui/opening-splash');
const { logoFiles } = require('../../src/host/logo');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

/* The `d` attributes of an SVG file's paths. */
const pathsOf = (svg) => [...String(svg).matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);

test("each agent's block draws the same official logo files as the logo beside its conversations, one for each theme where there are two", () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const files = logoFiles(ROOT, engine);
    const html = splash.markup({ engine });
    const logos = [...html.matchAll(/<svg class="at-splash-logo([^"]*)"[\s\S]*?<\/svg>/g)];
    if (files.light === files.dark) {
      assert.equal(logos.length, 1, engine);
      assert.deepEqual(pathsOf(logos[0][0]), pathsOf(fs.readFileSync(files.light, 'utf8')), `${engine}: the same paths as the file`);
    } else {
      assert.deepEqual(logos.map((m) => m[1].trim()), ['at-splash-light', 'at-splash-dark'], engine);
      assert.deepEqual(pathsOf(logos[0][0]), pathsOf(fs.readFileSync(files.light, 'utf8')), `${engine}: the light theme's file`);
      assert.deepEqual(pathsOf(logos[1][0]), pathsOf(fs.readFileSync(files.dark, 'utf8')), `${engine}: the dark theme's file`);
    }
    assert.doesNotMatch(html, /<title>/, 'no title to show on hover');
    assert.match(html, /<svg class="at-splash-logo[^"]*" width="40" height="40" viewBox="[^"]+" fill="none" aria-hidden="true" focusable="false">/);
  }
  const codex = splash.markup({ engine: 'codex' });
  assert.match(codex, /at-splash-dark"[\s\S]*?fill="white"/, "Codex's logo is white in a dark theme");
});

test('the block names the agent, then the title (escaped) when there is one, then Opening…', () => {
  const words = (html) => [...html.matchAll(/<div class="at-splash-(?:name|state|why)"[^>]*>([^<]*)<\/div>/g)].map((m) => m[1]);
  assert.deepEqual(words(splash.markup({ engine: 'claude', title: 'Fix the parser' })), ['Claude Code · Fix the parser', 'Opening…']);
  assert.deepEqual(words(splash.markup({ engine: 'opencode' })), ['OpenCode', 'Opening…'], 'a new conversation: the agent alone');
  assert.deepEqual(words(splash.markup({ engine: 'codex', title: 'Codex' })), ['Codex', 'Opening…'], 'a title that is only the agent\'s name is not said twice');
  assert.deepEqual(words(splash.markup({ engine: 'codex', title: '<img src=x onerror=1> & "q"' })), ['Codex · &lt;img src=x onerror=1&gt; &amp; &quot;q&quot;', 'Opening…'], 'escaped');
  assert.deepEqual(words(splash.markup({ engine: '', title: 'Notes' })), ['Agent Tower · Notes', 'Opening…'], 'an agent not known yet');
  assert.match(splash.markup({ engine: '' }), /<svg class="at-splash-logo"[^>]*viewBox="0 0 1024 1024"[\s\S]*id="at-splash-g"[\s\S]*url\(#at-splash-g\)/, "Agent Tower's mark, with ids of its own");
  assert.deepEqual(words(splash.markup({ engine: 'claude', why: 'Waiting for its history' })), ['Claude Code', 'Opening…', 'Waiting for its history']);
  const late = splash.markup({ engine: 'claude', pageLate: true });
  assert.match(late, /<div class="at-splash-why" data-late="" data-drawing="Drawing the conversation">Loading the page's files<\/div>/,
    "a chat page's line, shown only after a delay");
  assert.match(splash.markup({ engine: 'claude' }), /^<div id="atSplash" role="status" aria-live="polite" data-engine="claude">/, 'a screen reader hears it');
});

test("its colours are the theme's and its background the page's; the logo fades in and out and nothing spins", () => {
  const css = splash.style();
  assert.match(css, /#atSplash \{[^}]*position: fixed; inset: 0;[^}]*visibility: visible;[^}]*background: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);[^}]*color: var\(--vscode-foreground\);/);
  assert.match(css, /:root\[data-place="sidebar"\] #atSplash \{ background: var\(--vscode-sideBar-background, var\(--vscode-editor-background\)\); \}/);
  assert.match(css, /#atSplash \.at-splash-state, #atSplash \.at-splash-why \{ color: var\(--vscode-descriptionForeground/);
  assert.match(css, /#atSplash \{[^}]*font-family: var\(--vscode-font-family[^}]*font-size: var\(--vscode-font-size[^}]*line-height: 1\.4;/, 'its own font and size, which the page\'s style sheets do not change');
  assert.match(css, /@keyframes at-splash-breathe \{ from \{ opacity: 1; \} to \{ opacity: 0\.45; \} \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ #atSplash \.at-splash-logo \{ animation: none; \} \}/);
  assert.match(css, /body\.vscode-reduce-motion #atSplash \.at-splash-logo \{ animation: none; \}/);
  assert.doesNotMatch(css, /rotate|transform|spin/, 'no spinner');
  assert.match(css, /body\.vscode-dark #atSplash \.at-splash-light, body\.vscode-high-contrast:not\(\.vscode-high-contrast-light\) #atSplash \.at-splash-light,\s*body:not\(\.vscode-dark\):not\(\.vscode-high-contrast\) #atSplash \.at-splash-dark, body\.vscode-high-contrast-light #atSplash \.at-splash-dark \{ display: none; \}/,
    'the dark logo in dark and high-contrast themes, the light logo in light themes');
  assert.match(css, new RegExp(`#atSplash \\.at-splash-why\\[data-late\\] \\{ opacity: 0; animation: at-splash-late 0s linear ${splash.LATE_MS}ms forwards; \\}`), "a chat page's line shows after a while, motion reduced or not");
  const page = splash.page({ engine: 'codex', place: 'sidebar', nonce: 'N1' });
  assert.match(page, /^<!DOCTYPE html><html lang="en" data-place="sidebar">/);
  assert.match(page, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-N1';">\n<style nonce="N1">/);
  assert.doesNotMatch(page, /<script|<img|<link/, 'nothing to load or run');
});

function htmlOf(engine, extra = {}) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, ...extra });
  try { return panel.webview.html; } finally { chat.dispose(); }
}

test("the chat page has the block first in its body, styled before the page's style sheets", () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const html = htmlOf(engine, { openingTitle: () => 'Fix the parser' });
    const names = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
    assert.match(html, new RegExp(`<body [^>]*>\\n<div id="atSplash" role="status" aria-live="polite" data-engine="${engine}">`), `${engine}: first in the body`);
    assert.match(html, new RegExp(`<div class="at-splash-name">${names[engine]} · Fix the parser</div><div class="at-splash-state">Opening…</div><div class="at-splash-why" data-late=""`));
    const hide = html.indexOf('<style>body { visibility: hidden; }</style>');
    const own = html.indexOf('<style>#atSplash {');
    const sheet = html.indexOf('<link rel="stylesheet"');
    assert.ok(hide > 0 && own > hide && sheet > own, `${engine}: its style comes right after the page's first style and before its style sheets`);
    assert.match(html, /style-src [^;]*'unsafe-inline'/, 'the page\'s content security policy allows inline styles');
  }
  assert.match(htmlOf('opencode'), /<div class="at-splash-name">OpenCode<\/div>/, 'no title: the agent alone');
  const side = Object.assign(createFakePanel(), { inSidebar: true });
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: side, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try { assert.match(side.webview.html, /<html lang="en" data-place="sidebar" data-page-id="[\w-]+">[\s\S]*<div id="atSplash"/, "in the sidebar, on its background"); } finally { chat.dispose(); }
});

/* Runs chat.js's `opening` block on a body that holds `parts` back, with a setTimeout the test fires by hand, as
   page-opening.test.js does. */
function openingBlock(parts) {
  const start = PAGE.indexOf('\n  const OPENING_MS = ');
  const end = PAGE.indexOf('OPENING_MS);\n', start) + 'OPENING_MS);\n'.length;
  assert.ok(start > 0 && end > start, 'the block is where it was');
  const timers = [];
  const body = { dataset: { opening: parts } };
  const sandbox = { document: { body }, Set, setTimeout: (f, ms) => timers.push({ f, ms }) };
  vm.runInNewContext(`${PAGE.slice(start, end)}\nthis.opened = opened; this.rowsDrawn = rowsDrawn; this.onWhole = onWhole;`, sandbox);
  return { ...sandbox, body, timers };
}

test('the page removes the block when the whole conversation first shows', () => {
  const p = openingBlock('tools');
  let gone = 0;
  p.onWhole.push(() => gone++);
  p.opened('tools');
  assert.equal(gone, 0, 'the row of buttons alone is not the conversation');
  p.timers[0].f();
  assert.equal(gone, 0, 'nor the parts shown after a while with no rows drawn');
  p.rowsDrawn();
  assert.equal(gone, 1, 'once the first rows are drawn');
  p.rowsDrawn();
  assert.equal(gone, 1, 'once only');

  const q = openingBlock('tools rows');
  let qGone = 0;
  q.onWhole.push(() => qGone++);
  q.rowsDrawn();
  assert.equal(qGone, 0, 'a Codex page that holds the whole page back keeps the block until the row of buttons shows too');
  q.opened('tools');
  assert.equal(qGone, 1, 'and removes it once the whole page shows');

  const r = openingBlock('tools rows');
  let rGone = 0;
  r.onWhole.push(() => rGone++);
  r.timers[0].f();
  assert.equal(rGone, 0, 'a page shown after a while with no rows keeps it until they are drawn');
  r.rowsDrawn();
  assert.equal(rGone, 1);

  const at = PAGE.indexOf("const splashEl = document.getElementById('atSplash');");
  assert.ok(at > PAGE.indexOf('OPENING_MS);\n'), 'the block is found once the opening block has run');
  const code = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(code, /late\.textContent = late\.dataset\.drawing/, 'its late line says the conversation is being drawn once the script runs');
  assert.match(code, /onWhole\.push\(function dropSplash\(\) \{ splashEl\.remove\(\); \}\)/, 'and is removed from the page');
  const reset = PAGE.slice(PAGE.indexOf("if (m.type === 'reset') {"), PAGE.indexOf("} else if (m.type === 'update') {"));
  assert.match(reset, /log\.replaceChildren\(\);[\s\S]*?rowsDrawn\(\);/, 'in the task in which the rows go into the log');
});

test("a page keeps the block until its message box's row of buttons shows", () => {
  const p = openingBlock('tools');
  let gone = 0;
  p.onWhole.push(() => gone++);
  p.rowsDrawn();
  assert.equal(gone, 0, 'a page whose rows are drawn waits for the row of buttons, a new conversation\'s empty page as well as one with messages');
  p.opened('tools');
  assert.equal(gone, 1, 'and shows with it');

  const q = openingBlock('tools');
  let qGone = 0;
  q.onWhole.push(() => qGone++);
  q.rowsDrawn();
  q.timers[0].f();
  assert.equal(qGone, 1, 'or once the parts are shown after a while, whatever came');

  /* A page that VS Code loads again from the HTML it was first given: a new conversation's page that held back only the
     row of buttons, and that is then sent the conversation's messages. */
  const r = openingBlock('tools recent');
  let rGone = 0;
  r.onWhole.push(() => rGone++);
  r.opened('recent');
  r.rowsDrawn();
  assert.equal(rGone, 0, 'a page whose HTML does not hold it back as a whole still waits for the row of buttons');
  r.opened('tools');
  assert.equal(rGone, 1, 'and shows the conversation with it');
});
