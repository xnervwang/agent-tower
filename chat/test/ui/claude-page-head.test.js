// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a Claude Code or OpenCode conversation in a tab, as the Claude Code panel's new look has it
 * (src/ui/claude-page-head.js, media/claude-page-head.js and .css): the title is a button that renames the
 * conversation, "Untitled" before it has one, with a pencil after it under the pointer and with the keyboard's focus;
 * Bookmarks is a 28px square with its mark drawn in lines, and the header has no button for the folder's other
 * conversations or for a new one (the conversation list and the tab's title bar have those). A Codex page keeps its
 * header (page-frame.test.js).
 *
 * The title button is made on the stand-in DOM of home-dom.js; chat.js and chat/index.js are read for how the page
 * and the host use it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Doc } = require('./home-dom');
const { ChatPanel } = require('../../src/ui/chat-panel');
const head = require('../../src/ui/claude-page-head');
const { STYLES, SCRIPTS } = require('../../src/ui/page-files');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-page-head.css'), 'utf8');
const PAGE = chatText.script();
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

function pageOf(engine) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  const html = panel.webview.html;
  chat.dispose();
  return html;
}

test('a Claude Code page in a tab has the panel\'s header: the title button, then Bookmarks alone', () => {
  const html = pageOf('claude');
  assert.match(html, /<body [^>]*>\n<div id="atSplash"[\s\S]*?<\/div><\/div><header id="pageHead" class="cc-head"><div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session"><span class="title-inner">Untitled<\/span><svg class="title-edit" viewBox="0 0 16 16"[^>]*>/,
    'first on the page after the opening block (src/ui/opening-splash.js), the title a button, "Untitled" before the conversation has a title');
  const buttons = [...html.matchAll(/<button id="(head\w+)" class="head-btn" type="button" title="([^"]+)" aria-label="([^"]+)"><svg class="head-mark" viewBox="([^"]+)"/g)].map((m) => [m[1], m[2], m[3], m[4]]);
  assert.deepEqual(buttons, [['headMarks', 'Bookmarks', 'Bookmarks', '2 2 16 16']], 'no Session history or New session: the conversation list and the tab\'s title bar have those');
  assert.doesNotMatch(html, /id="headHistory"|id="headNew"|title="Session history"|title="New session"/);
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  assert.doesNotMatch(header, /codicon/, 'its marks drawn in lines, not the icon font\'s');
  assert.match(head.MARKS.bookmark, /class="mark-line"[^>]*\/><path class="mark-fill"/, 'a bookmark with a filled one for the open panel');
  const codex = pageOf('codex');
  assert.match(codex, /<header id="pageHead" class="cc-head"><div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session">/, "a Codex page's header has the title button and the same buttons too");
  assert.equal(codex.slice(codex.indexOf('<div class="page-acts">'), codex.indexOf('</header>')), html.slice(html.indexOf('<div class="page-acts">'), html.indexOf('</header>')), 'Bookmarks alone on a Codex page too');
  assert.doesNotMatch(codex, /title="Open another conversation of this folder"/);
  assert.match(CSS, /\nbody\[data-agent\] #pageHead\.cc-head > \.page-title \{\n {2}padding-left: 6px;\n\}/, "its title's words start where the title button's words do");
});

test('an OpenCode page in a tab has the Claude Code page\'s header: the title button that renames the conversation, the same buttons and marks', () => {
  const html = pageOf('opencode');
  const header = (h) => h.slice(h.indexOf('<header'), h.indexOf('</header>') + '</header>'.length);
  assert.match(html, /<body [^>]*>\n<div id="atSplash"[\s\S]*?<\/div><\/div><header id="pageHead" class="cc-head"><div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session">/,
    'first on the page after the opening block (src/ui/opening-splash.js), the title a button, "Untitled" before the conversation has a title');
  assert.equal(header(html), header(pageOf('claude')), 'the title button, the buttons, their words and marks as on a Claude Code page');
  assert.doesNotMatch(header(html), /codicon|Open another conversation|page-title/);
});

test('the header is 35px high, its buttons 3px from its top and 2px apart, each sized to its contents', () => {
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  const h = rule('body[data-agent] #pageHead.cc-head');
  for (const decl of ['--cc-head-button: max(28px, round(var(--vscode-chat-font-size, 13px) * 1.1 + 6px, 2px));',
    '--cc-head-icon: max(16px, min(round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px), round(down, var(--vscode-chat-font-size, 13px), 2px));',
    'min-height: 35px;', 'gap: 2px;',
    'padding: 3px calc(max(var(--chat-edge), (100% - var(--dock)) / 2) - 7px) 3px calc(max(var(--chat-edge), (100% - var(--dock)) / 2) - 6px);']) {
    assert.ok(h.includes(decl), decl);
  }
  assert.match(CSS, /@media \(max-height: 350px\) \{\n {2}body\[data-agent\] #pageHead\.cc-head \{\n {4}height: auto;\n {4}min-height: 31px;\n {4}padding-top: 1px;\n {4}padding-bottom: 1px;/);
  const b = rule('body[data-agent] #pageHead.cc-head .head-btn');
  for (const decl of ['width: var(--cc-head-button);', 'height: var(--cc-head-button);', 'padding: 0;', 'border-radius: 6px;']) assert.ok(b.includes(decl), decl);
  assert.match(rule('body[data-agent] #pageHead.cc-head .page-acts'), /gap: 2px;\n {2}margin-right: 0;/);
  assert.match(rule('body[data-agent] #pageHead.cc-head .head-btn:is(:hover:not(:disabled), :focus-visible, [aria-expanded="true"], [aria-pressed="true"])'),
    /background: var\(--cc-ghost-hover\);\n {2}color: var\(--cc-ink-strong\);/);
  assert.match(rule('#pageHead.cc-head .head-mark'), /width: var\(--cc-head-icon\);\n {2}height: var\(--cc-head-icon\);[^}]*stroke-width: 1\.25;/);
  assert.match(rule('#pageHead.cc-head .head-btn[aria-pressed="true"] .head-mark .mark-fill'), /display: inline;/, 'the bookmark filled while the panel is open');
});

test('"Untitled" shows only under the pointer and with the keyboard\'s focus; a title is bold in the strong ink; the pencil follows under the pointer', () => {
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  assert.match(rule('#pageHead.cc-head .title-text:not([data-named], :hover, :focus-visible)'), /opacity: 0;/);
  assert.match(rule('#pageHead.cc-head .title-text:disabled:not([data-named])'), /visibility: hidden;/);
  assert.match(rule('#pageHead.cc-head .title-text[data-named]'), /color: var\(--cc-ink-strong\);/);
  assert.match(rule('#pageHead.cc-head .title-text[data-named] .title-inner'), /font-weight: 600;/);
  assert.match(rule('#pageHead.cc-head .title-edit'), /display: none;[^}]*color: var\(--cc-quiet\);/);
  assert.match(CSS, /\n#pageHead\.cc-head \.title-group:hover \.title-text:enabled \.title-edit,\n#pageHead\.cc-head \.title-text:focus-visible \.title-edit \{\n {2}display: block;/);
  const t = rule('#pageHead.cc-head .title-text,\n#pageHead.cc-head .title-input');
  for (const decl of ['min-height: 24px;', 'padding: 2px 6px;']) assert.ok(t.includes(decl), decl);
  assert.match(rule('#pageHead.cc-head .title-group'), /max-width: 480px;[^}]*border-radius: 6px;/);
  assert.match(rule('#pageHead.cc-head .title-group.editing'), /flex-grow: 1000;\n {2}background: var\(--cc-well\);\n {2}outline: var\(--at-focus-outline\);\n {2}outline-offset: -2px;/);
});

/* The header as the host writes it, on the stand-in DOM, with the title button made on it. */
function made() {
  const doc = new Doc();
  global.document = doc;
  global.window = {};
  const input = Object.getPrototypeOf(doc.createElement('input'));
  if (typeof input.select !== 'function') input.select = function select() { this.selectionStart = 0; this.selectionEnd = this.value.length; };
  delete require.cache[require.resolve('../../media/claude-page-head.js')];
  require('../../media/claude-page-head.js');
  doc.body.innerHTML = head.html();
  const pageHead = doc.body.querySelector('#pageHead');
  const asked = [];
  const PH = window.ClaudePageHead.create({ head: pageHead, rename: (t) => asked.push(t) });
  return { doc, pageHead, PH, asked, group: pageHead.querySelector('.title-group') };
}
const key = (doc, target, k) => target.dispatchEvent(doc.event('keydown', { key: k }));

test('the title button shows the title, "Untitled" before there is one, and is named once there is', () => {
  const { pageHead, PH } = made();
  const b = pageHead.querySelector('.title-text');
  PH.paint('');
  assert.equal(b.querySelector('.title-inner').textContent, 'Untitled');
  assert.equal(b.title, 'Untitled');
  assert.equal(b.hasAttribute('data-named'), false);
  PH.paint('Fix the parser');
  assert.equal(b.querySelector('.title-inner').textContent, 'Fix the parser');
  assert.equal(b.title, 'Fix the parser');
  assert.equal(b.hasAttribute('data-named'), true);
  assert.equal(window.ClaudePageHead.create({ head: null, rename() {} }), null, 'no header, nothing made');
});

test('a click on the title opens a box with it selected; Enter renames with what it holds, Escape leaves it', () => {
  const { doc, pageHead, PH, asked, group } = made();
  PH.paint('Fix the parser');
  group.rect = { left: 10, top: 5, width: 130, height: 24 };
  pageHead.querySelector('.title-text').click();
  let box = group.querySelector('.title-input');
  assert.ok(box, 'the box in the button\'s place');
  assert.equal(PH.editing(), true);
  assert.equal(box.getAttribute('aria-label'), 'Session name');
  assert.equal(box.value, 'Fix the parser');
  assert.equal(doc.activeElement, box);
  assert.deepEqual([box.selectionStart, box.selectionEnd], [0, 'Fix the parser'.length], 'the whole title selected');
  assert.ok(group.classList.contains('editing'));
  assert.equal(group.style.width, '130px', 'as wide as the button was');
  box.value = '  Parser fix  ';
  key(doc, box, 'Enter');
  assert.deepEqual(asked, ['Parser fix']);
  assert.equal(PH.editing(), false);
  assert.ok(group.querySelector('.title-text'), 'the button back');
  assert.equal(group.classList.contains('editing'), false);
  assert.equal(group.style.width, '');
  assert.equal(group.querySelector('.title-inner').textContent, 'Parser fix', 'the new title at once');

  group.querySelector('.title-text').click();
  box = group.querySelector('.title-input');
  box.value = 'Something else';
  key(doc, box, 'Escape');
  assert.deepEqual(asked, ['Parser fix'], 'Escape renames nothing');
  assert.equal(group.querySelector('.title-inner').textContent, 'Parser fix');
});

test('leaving the box renames; an empty box, the same title or a key of an input method renames nothing', () => {
  const { doc, pageHead, PH, asked, group } = made();
  PH.paint('');
  pageHead.querySelector('.title-text').click();
  let box = group.querySelector('.title-input');
  assert.equal(box.value, 'Untitled', 'a conversation with no title starts from "Untitled"');
  key(doc, box, 'Enter');
  assert.deepEqual(asked, [], '"Untitled" left as it was');
  group.querySelector('.title-text').click();
  box = group.querySelector('.title-input');
  box.value = '   ';
  box.blur();
  assert.deepEqual(asked, [], 'an empty box');
  group.querySelector('.title-text').click();
  box = group.querySelector('.title-input');
  box.value = 'Named by leaving';
  box.dispatchEvent(doc.event('keydown', { key: 'Enter', isComposing: true }));
  assert.equal(PH.editing(), true, 'Enter that ends an input method\'s word keeps the box');
  box.blur();
  assert.deepEqual(asked, ['Named by leaving']);
});

test('the page wires the title button to /rename with the title, and the host renames with it without asking, whatever the agent', () => {
  assert.match(PAGE, /const PH = pageHead && window\.ClaudePageHead \? window\.ClaudePageHead\.create\(\{ head: pageHead, rename: \(title\) => api\.postMessage\(\{ type: 'pageCommand', name: 'rename', text: title \}\) \}\) : null;/);
  assert.match(PAGE, /function paintPageHead\(\) \{\n {4}if \(PH\) \{ PH\.paint\(\(head && head\.title\) \|\| ''\); return; \}/);
  assert.match(HOST, /if \(name === 'rename'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.renameConversation`, entry\.id, typeof text === 'string' \? text : undefined\);/);
  assert.match(HOST, /registerCommand\(`\$\{brand\.prefix\}\.renameConversation`, async \(arg, given\) => \{/);
  assert.match(HOST, /const title = typeof given === 'string' && plainTitle\(given\)\.trim\(\) \? given\n {8}: await vscode\.window\.showInputBox\(/);
  const order = [...STYLES, ...SCRIPTS].map((e) => e[1]);
  assert.ok(order.indexOf('claude-page-head.css') > order.indexOf('claude-row-look.css'), 'after the sheet whose header padding it replaces');
  assert.ok(order.indexOf('claude-page-head.js') >= 0 && order.indexOf('claude-page-head.js') < order.indexOf('chat.js'), 'before the page script that reads it');
});

test('the header\'s marks are the drawings of the Claude Code panel\'s new look', () => {
  /* The bookmark is drawn on the 20px grid and shown through a 16px square at 2,2; the pencil is drawn on the 16px
     grid. The header draws no other mark. */
  assert.match(head.MARKS.bookmark, /class="mark-line" d="M12\.175 3\.625L7\.825 3\.625C6\.705 3\.625 /);
  assert.match(head.MARKS.bookmark, /class="mark-fill" d="M4\.625 6\.825L4\.625 14\.27C/);
  assert.equal(head.VIEWS.bookmark, '2 2 16 16');
  assert.deepEqual(Object.keys(head.MARKS), ['bookmark']);
  const html = pageOf('claude');
  assert.match(html, /<svg class="title-edit" viewBox="0 0 16 16"[^>]*><path fill="none" d="M5\.915 12\.52L3\.825 13\.18C/, 'the rename pencil');
  /* The auto mode's mark in the mode pill: a ring of radius 6.375 around the panel's A. */
  assert.match(PAGE, /auto: \['M8 1\.625a6\.375 6\.375 0 1 1 0 12\.75A6\.375 6\.375 0 0 1 8 1\.625z', 'M5\.5 10\.625L8 4\.875L10\.5 10\.625M6\.375 8\.875L9\.625 8\.875'\],/);
});

test('the handbook says an untitled conversation\'s Untitled shows only under the pointer or with the focus, as the sheet draws it', () => {
  assert.match(CSS, /\.title-text:not\(\[data-named\], :hover, :focus-visible\) \{\s*opacity: 0;/, 'the button of an untitled conversation is drawn only under the pointer and with the keyboard\'s focus');
  const doc = fs.readFileSync(path.join(ROOT, '..', 'docs', 'codex.md'), 'utf8');
  const para = doc.split(/\n\n/).find((p) => p.includes('title button')) || '';
  assert.match(para, /`Untitled`/, 'docs/codex.md names the button\'s Untitled');
  assert.match(para, /\bpoint\b[^.]*\bfocus\b/, 'and says it shows only when you point at it or move the focus to it');
});
