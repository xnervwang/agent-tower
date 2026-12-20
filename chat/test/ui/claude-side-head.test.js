// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a Claude Code or OpenCode conversation in the sidebar, drawn as in the Claude Code panel's new look
 * (src/ui/claude-page-head.js with sideBar, media/claude-side-head.css). It holds the title button that renames the
 * conversation and Bookmarks, as in a tab; the view's title bar has the folder's other conversations and a new one.
 * The header has no hairline under it and is at least 28px high, and its buttons are 24px squares at the default
 * size. While the conversation has no title and is not being renamed, the header is hidden but keeps its room. A
 * Codex page has no header there. claude-page-head.test.js tests the header in a tab.
 *
 * The tests build the title button on the stand-in DOM of home-dom.js and read chat.js for how the page wires the
 * header.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Doc } = require('./home-dom');
const { ChatPanel } = require('../../src/ui/chat-panel');
const head = require('../../src/ui/claude-page-head');
const { at } = require('./page-order');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-side-head.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

function pageOf(engine, inSidebar) {
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  const html = panel.webview.html;
  chat.dispose();
  return html;
}
const headOf = (html) => html.slice(html.indexOf('<header'), html.indexOf('</header>') + '</header>'.length);
const buttonsOf = (html) => [...headOf(html).matchAll(/<button id="(head\w+)" class="head-btn" type="button" title="([^"]+)"/g)].map((m) => [m[1], m[2]]);

test('a Claude Code page in the sidebar has the panel\'s header there: the title button, then Bookmarks alone', () => {
  const html = pageOf('claude', true);
  assert.match(html, /<html lang="en" data-place="sidebar"/);
  assert.match(html, /<body [^>]*>\n<div id="atSplash"[\s\S]*?<\/div><\/div><header id="pageHead" class="cc-head" data-side-bar><div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session"><span class="title-inner">Untitled<\/span><svg class="title-edit" viewBox="0 0 16 16"[^>]*>/,
    'first on the page after the opening block, marked as the sidebar\'s, its title the button that renames the conversation');
  assert.deepEqual(buttonsOf(html), [['headMarks', 'Bookmarks']], 'Session history and New session are the view\'s title bar\'s');
  assert.doesNotMatch(headOf(html), /codicon/, 'its mark drawn in lines, as in a tab');
  assert.equal(headOf(html).replace(' data-side-bar', ''), headOf(pageOf('claude', false)), 'the same title button and Bookmarks as in a tab');
  assert.deepEqual(buttonsOf(pageOf('claude', false)), [['headMarks', 'Bookmarks']], 'a tab has Bookmarks alone too');
  assert.doesNotMatch(headOf(pageOf('claude', false)), /data-side-bar/);
});

test('an OpenCode page in the sidebar has its title that renames the conversation and Bookmarks, as a Claude Code page there; a Codex page there has no header', () => {
  const html = pageOf('opencode', true);
  assert.match(html, /<body [^>]*>\n<div id="atSplash"[\s\S]*?<\/div><\/div><header id="pageHead" class="cc-head" data-side-bar><div class="title-group"><button class="title-text" type="button" title="Untitled" aria-description="Rename session">/);
  assert.doesNotMatch(html, /class="page-title"/, 'no heading in place of the title button');
  assert.deepEqual(buttonsOf(html), [['headMarks', 'Bookmarks']]);
  assert.doesNotMatch(pageOf('codex', true), /id="pageHead"/, 'a Codex page in the sidebar draws Codex\'s own header');
  assert.match(head.html({ sideBar: true }), /^<header id="pageHead" class="cc-head" data-side-bar>/);
  assert.equal(head.html(), head.html({ sideBar: false }), 'a tab\'s by default');
});

test('in the sidebar the header has no hairline, is at least 28px high with nothing over or under its 24px buttons', () => {
  const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {\n`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('\n}', i)); };
  const h = rule('body:not([data-agent="Codex"]) #pageHead.cc-head[data-side-bar]');
  for (const decl of ['--cc-head-button: max(24px, round(var(--vscode-chat-font-size, 13px) + 10px, 2px));', 'min-height: 28px;',
    'padding-top: 0;', 'padding-bottom: 0;', 'border-bottom: 0;']) {
    assert.ok(h.includes(decl), decl);
  }
  assert.doesNotMatch(h, /padding-(left|right)|padding:/, 'its sides as in a tab, the title\'s words at the column\'s left edge');
});

test('in the sidebar the header is hidden but keeps its room until the conversation has a title or is being renamed', () => {
  assert.match(CSS, /\nbody:not\(\[data-agent="Codex"\]\) #pageHead\.cc-head\[data-side-bar\]:not\(:has\(> \.title-group > \.title-text\[data-named\], > \.title-group\.editing, > \.page-title:not\(:empty\)\)\) \{\n {2}visibility: hidden;\n\}/,
    'visibility: hidden, so the page below does not shift when the first message gives the conversation its title');
  assert.doesNotMatch(CSS, /#pageHead[^{]*\{[^}]*display: none/, 'no rule takes it out of the layout');
});

test("a Codex page's own sidebar header is also hidden before the first message and keeps its room", () => {
  const CX_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
  const CX = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
  assert.match(CX_CSS, /\n\.cx-head\[data-fresh\] \{\n {2}visibility: hidden;\n\}/);
  const paint = CX.slice(CX.indexOf('function paintTitle() {'), CX.indexOf('function paintTitle() {') + 1200);
  assert.match(paint, /const fresh = [^\n]+\n\s*if \(bar\.hasAttribute\('data-fresh'\) !== fresh\)/, 'a new conversation marks it fresh');
  assert.doesNotMatch(paint, /bar\.hidden = fresh/, 'and is not given the hidden attribute, which would drop it from the layout');
});

test('the open title box ends 8px before the buttons where it does not reach its 480px: the panel\'s 4px spacer and a second 2px gap', () => {
  const TAB = fs.readFileSync(path.join(ROOT, 'media', 'claude-page-head.css'), 'utf8');
  const at = TAB.indexOf('\n#pageHead.cc-head .title-group.editing {\n');
  assert.ok(at >= 0);
  const rule = TAB.slice(at, TAB.indexOf('\n}', at));
  assert.match(rule, /\n {2}margin-inline-end: 6px;/);
  assert.match(TAB, /\n#pageHead\.cc-head \.title-group \{\n {2}display: flex;[^}]*max-width: 480px;/, 'its 480px, past which the spacer takes the rest');
  assert.match(TAB, /\n {2}gap: 2px;\n/, 'the header\'s gap');
});

test('the sheet comes after the tab\'s header sheet whose rules it changes, and before the sheet that is the page\'s last', () => {
  assert.ok(at('claude-side-head.css') > at('claude-page-head.css'), 'after claude-page-head.css');
  assert.ok(at('claude-side-head.css') < at('claude-view-under.css'), 'before claude-view-under.css');
});

test('the page wires Bookmarks and the title wherever it has the header, and no Session history or New session', () => {
  assert.doesNotMatch(PAGE, /headHistory|headNew/, 'no header has those buttons to wire');
  assert.match(PAGE, /const MP = headMarks && window\.BookmarksPanel \? window\.BookmarksPanel\.create\(\{ api, el, icon, button: headMarks,/, 'Bookmarks opens the Bookmarks panel');
  assert.match(PAGE, /const PH = pageHead && window\.ClaudePageHead \? window\.ClaudePageHead\.create\(\{ head: pageHead, rename: \(title\) => api\.postMessage\(\{ type: 'pageCommand', name: 'rename', text: title \}\) \}\) : null;/,
    'the title renames through the page\'s /rename, as in a tab');
});

/* The sidebar's header as the host writes it, on the stand-in DOM, with the title button made on it. */
function made() {
  const doc = new Doc();
  global.document = doc;
  global.window = {};
  const input = Object.getPrototypeOf(doc.createElement('input'));
  if (typeof input.select !== 'function') input.select = function select() { this.selectionStart = 0; this.selectionEnd = this.value.length; };
  delete require.cache[require.resolve('../../media/claude-page-head.js')];
  require('../../media/claude-page-head.js');
  doc.body.innerHTML = head.html({ sideBar: true });
  const pageHead = doc.body.querySelector('#pageHead');
  const asked = [];
  const PH = window.ClaudePageHead.create({ head: pageHead, rename: (t) => asked.push(t) });
  return { doc, pageHead, PH, asked, group: pageHead.querySelector('.title-group') };
}
const key = (doc, target, k) => target.dispatchEvent(doc.event('keydown', { key: k }));

test('in the sidebar a click on the title opens the box in its place; Enter or leaving renames, Escape leaves it', () => {
  const { doc, pageHead, PH, asked, group } = made();
  assert.ok(PH, 'the title button is made on the sidebar\'s header');
  PH.paint('Side bar title');
  assert.equal(pageHead.querySelector('.title-text').hasAttribute('data-named'), true, 'named, so the header is drawn');
  pageHead.querySelector('.title-text').click();
  let box = group.querySelector('.title-input');
  assert.ok(box && PH.editing() && group.classList.contains('editing'), 'the box in the button\'s place, the group marked editing');
  assert.equal(box.getAttribute('aria-label'), 'Session name');
  assert.equal(box.value, 'Side bar title');
  assert.equal(doc.activeElement, box);
  assert.deepEqual([box.selectionStart, box.selectionEnd], [0, 'Side bar title'.length], 'the whole title selected');
  box.value = 'Kept out';
  key(doc, box, 'Escape');
  assert.deepEqual(asked, [], 'Escape renames nothing');
  assert.equal(group.querySelector('.title-inner').textContent, 'Side bar title');
  group.querySelector('.title-text').click();
  box = group.querySelector('.title-input');
  box.value = 'Renamed in the side bar';
  key(doc, box, 'Enter');
  assert.deepEqual(asked, ['Renamed in the side bar']);
  assert.equal(group.querySelector('.title-inner').textContent, 'Renamed in the side bar', 'the new title at once');
  group.querySelector('.title-text').click();
  box = group.querySelector('.title-input');
  box.value = 'Left the box';
  box.blur();
  assert.deepEqual(asked, ['Renamed in the side bar', 'Left the box'], 'leaving the box renames too');
  assert.equal(PH.editing(), false);
});
