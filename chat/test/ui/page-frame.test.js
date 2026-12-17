// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The frame of a Claude Code or OpenCode page, as Claude Code's panel draws its own: the background of where the page
 * is, the header over the conversation and the title of its tab.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const MODEL = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };

function setup({ engine = 'claude', inSidebar = false } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [MODEL], model: MODEL,
    respond: () => {} });
  return { panel, chat };
}

test('a Claude Code or OpenCode page takes the background of where it is: the editor\'s in a tab, the side bar\'s in the sidebar', () => {
  for (const [inSidebar, place] of [[false, 'tab'], [true, 'sidebar']]) {
    for (const engine of ['claude', 'opencode', 'codex']) {
      const { panel, chat } = setup({ engine, inSidebar });
      assert.match(panel.webview.html, new RegExp(`<html lang="en" data-place="${place}"[ >]`), `${engine} in the ${place}`);
      chat.dispose();
    }
  }
  assert.match(CSS, /:root \{\n {2}--page-bg: var\(--vscode-sideBar-background, var\(--vscode-editor-background\)\);/, 'the side bar\'s by default');
  assert.match(CSS, /\n:root\[data-place="tab"\]:has\(> body:not\(\[data-agent="Codex"\]\)\) \{\n {2}--page-bg: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);\n\}/,
    'the editor\'s in a tab, set on the root so that the colours worked out from it follow');
  assert.match(CSS, /\n {2}--at-bg: var\(--page-bg\);/, 'such as the surface of menus and dialogs');
  assert.match(CSS, /:root\[data-place="tab"\] \{\n {2}--tab-well: rgb\(255 255 255 \/ 0\.043\);\n\}\n:root\[data-place="tab"\]:has\(> body\.vscode-light\) \{\n {2}--tab-well: rgb\(0 0 0 \/ 0\.031\);\n\}/,
    'the faint fill of the Claude Code panel\'s boxes on the editor\'s background');
  assert.match(CSS, /:root\[data-place="tab"\] body:not\(\.vscode-high-contrast\) :is\(\.tool-body, \.changes-box, \.child:not\(\.tool\.has-prompt > \.child\), \.question\.settled \.q-form:not\(\.q-box > \.q-form\), \.plan-box, \.md pre\) \{\n {2}background: var\(--tab-well\);\n\}/,
    'in a tab the boxes that take the editor\'s background elsewhere take that fill, so that they stand out from the page, on every page');
});

const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HISTORY = fs.readFileSync(path.join(ROOT, 'media', 'history-list.js'), 'utf8');

test('a page in a tab has a header over the conversation with its title, Bookmarks, history and New conversation', () => {
  /* A Claude Code page's is the panel's new look's, and an OpenCode page's has its buttons (claude-page-head.test.js). */
  for (const engine of ['codex']) {
    const { panel, chat } = setup({ engine });
    const html = panel.webview.html;
    assert.match(html, /<body [^>]*>\n<header id="pageHead"><h1 class="page-title"><\/h1><div class="page-acts">(<button id="\w+" class="head-btn" type="button" title="[^"]+" aria-label="[^"]+"( hidden)?><i class="codicon codicon-[\w-]+" aria-hidden="true"><\/i><\/button>){3}<\/div><\/header>\n<div id="worktreeBar"/,
      `${engine}: first on the page, before the bar of another working tree`);
    const buttons = [...html.matchAll(/<button id="(head\w+)" class="head-btn" type="button" title="([^"]+)"[^>]*><i class="codicon codicon-([\w-]+)"/g)].map((m) => [m[1], m[2], m[3]]);
    assert.deepEqual(buttons, [['headMarks', 'Bookmarks', 'bookmark'], ['headHistory', 'Open another conversation of this folder', 'history'], ['headNew', 'New conversation', 'add']]);
    chat.dispose();
  }
  /* In the sidebar a Claude Code or OpenCode page has the panel's header there, the title and Bookmarks
     (claude-side-head.test.js). */
  for (const engine of ['codex']) {
    const { panel, chat } = setup({ engine, inSidebar: true });
    assert.doesNotMatch(panel.webview.html, /id="pageHead"/, `${engine} in the sidebar, whose title bar has those buttons, and where a Codex page draws Codex's own`);
    chat.dispose();
  }
});

test('the header shows the conversation\'s title, and its buttons open the Bookmarks panel, the history list under it and /new', () => {
  assert.match(PAGE, /document\.title = h\.title \|\| 'New conversation';\n {4}paintPageHead\(\);/, 'the title as the page learns it');
  assert.match(PAGE, /function paintPageHead\(\) \{\n {4}if \(PH\) \{ PH\.paint\(\(head && head\.title\) \|\| ''\); return; \}\n {4}if \(!headTitle\) return;\n {4}const t = \(head && head\.title\) \|\| '';\n {4}if \(headTitle\.textContent !== t\) \{ headTitle\.textContent = t; headTitle\.title = t; \}/,
    'none before the conversation has one, and whole in its hover');
  assert.match(PAGE, /function toggleOutline\(\) \{ outlineOpen = !outlineOpen; keep\(\{ outline: outlineOpen \}\); renderSide\(\); if \(outlineOpen\) outlineFilter\.focus\(\); \}\n {2}navBtn\.addEventListener\('click', toggleOutline\);/);
  assert.doesNotMatch(PAGE, /headMarks\.addEventListener\('click', toggleOutline\);/, 'Bookmarks does not open the rail\'s list');
  assert.match(PAGE, /const MP = headMarks && window\.BookmarksPanel \? window\.BookmarksPanel\.create\(\{ api, el, icon, button: headMarks,/,
    'Bookmarks opens the Bookmarks panel (bookmarks-panel.test.js)');
  assert.match(PAGE, /if \(outlineOpen && !outlineEl\.contains\(e\.target\) && !navBtn\.contains\(e\.target\)\) closeOutline\(\);/,
    'a click on it is a click elsewhere that closes the list');
  assert.match(PAGE, /if \(!H\) \{ api\.postMessage\(\{ type: 'pageCommand', name: 'history' \}\); return; \}\n {6}if \(H\.isOpen\(\)\) \{ H\.close\(\); return; \}/, 'the history button opens and closes the list, or has the host open it');
  assert.match(PAGE, /H\.open\('top', \{ top: Math\.round\(pageHead\.getBoundingClientRect\(\)\.bottom \+ 4\), right: Math\.max\(8, Math\.round\(window\.innerWidth - acts\.right\)\) \}\);/, 'under the header, its right edge at the buttons\'');
  assert.match(PAGE, /\$\('headNew'\)\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'pageCommand', name: 'new' \}\)\);/);
  assert.match(HISTORY, /e\.target\.closest\('#historyBtn, #headHistory'\)\)\) return;/, 'a press on the button that opened the list leaves the closing to it');
  assert.match(HISTORY, /box\.style\.top = top > 0 && \(recent \|\| where !== 'bottom'\) \? `\$\{top\}px` : '';/);
  assert.match(HISTORY, /where !== 'bottom' \? edgeAt : 0;/);
});

test('the header is 34px over a hairline, its title in bold from the column\'s left edge and its buttons ending at the message box\'s right edge', () => {
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  const head = rule('#pageHead');
  for (const decl of ['flex: none;', 'height: 35px;', 'padding: 0 max(var(--page-side), calc((100% - var(--dock)) / 2));', 'border-bottom: 1px solid var(--at-hairline);', 'background: var(--page-bg);']) {
    assert.ok(head.includes(decl), decl);
  }
  const title = rule('#pageHead .page-title');
  for (const decl of ['font-weight: 600;', 'text-overflow: ellipsis;', 'white-space: nowrap;', 'color: var(--at-ink-strong);']) assert.ok(title.includes(decl), decl);
  assert.match(rule('#pageHead .page-acts'), /gap: 6px;\n {2}margin-right: -6px;/, '24px buttons, their icons 30px apart');
  assert.match(rule('#pageHead .head-btn'), /width: 24px;\n {2}height: 24px;/);
  assert.match(rule('#pageHead ~ #bottom #tools #historyBtn'), /display: none;/, 'no history button under the message box then, as the Claude Code panel has none there');
  assert.match(CSS, /\n#pinned::before \{[^}]*top: -9px;\s*height: 8px;/, 'the strip over the pinned message is laid out for its 1px top border');
  assert.match(CSS, /\nbody #pinned \{\n {2}border-top-width: 0;\n {2}border-right-width: 0;\n {2}border-bottom-width: 0;/, 'which every agent\'s page takes away');
  assert.match(CSS, /\n#pinned::before \{\n {2}top: -8px;\n\}/, 'so it starts at the box\'s edge, under the header\'s hairline');
  assert.match(CSS, /\n#pinned::after \{\n {2}top: 100%;\n\}/);
  assert.match(CSS, /\nbody #log \{\n {2}padding-left: max\(var\(--page-side\), calc\(\(100% - var\(--dock\)\) \/ 2\)\);/, 'the column\'s left edge, as the header\'s padding');
});

test('the button back to the end shows once the log leaves its end, round over the middle of the message box, with a dot while rows came in below', () => {
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  const b = rule('body #toBottom');
  for (const decl of ['right: auto;', 'left: 50%;', 'bottom: calc(var(--float-h, var(--fade)) - var(--fade) + 8px);', 'width: 28px;', 'height: 28px;', 'transform: translateX(-50%);',
    'background: var(--at-raised);']) assert.ok(b.includes(decl), decl);
  const dot = rule('body #toBottom.has-new::after');
  for (const decl of ['width: 7px;', 'height: 7px;', 'border-radius: 50%;', 'background: #d97757;', 'box-shadow: 0 0 0 2px var(--page-bg);']) assert.ok(dot.includes(decl), decl);
  assert.match(PAGE, /toBottom\.hidden = atBottom\(\);/, 'away from the end however short the log, not only from a log half a page taller than the panel');
  assert.match(PAGE, /if \(atBottom\(\)\) newBelow = false;\n {4}const news = newBelow && !toBottom\.hidden;\n {4}toBottom\.classList\.toggle\('has-new', news\);\n {4}toBottom\.title = news \? 'Jump to bottom: new messages' : 'Jump to bottom';/);
  assert.match(PAGE, /const noteBelow = \(\) => \{\n {4}if \(stick\) return;\n {4}newBelow = true;/, 'on every agent\'s page');
  assert.match(PAGE, /if \(wasAtBottom\) scheduleEnd\(\);\n {6}else if \(\(m\.items \|\| \[\]\)\.length\) noteBelow\(\);/, 'rows of an update that came while the log did not follow its end');
  assert.match(PAGE, /log\.addEventListener\('toggle', \(\) => paintToBottom\(\), true\);\n {2}log\.addEventListener\('click', \(\) => requestAnimationFrame\(paintToBottom\)\);/,
    'and again when a row opened or closed moves the log off its end with no scroll');
});

test('the rail of a Claude Code or OpenCode page is in the middle of the whole panel, clear of the bottom bar and the log\'s top', () => {
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) #rail \{\n {2}top: max\(calc\(var\(--rail-h\) \/ 2 \+ 4px\), min\(calc\(50% - var\(--mid-top, 0px\) \/ 2\),\n {4}calc\(100% - var\(--float-h, var\(--fade\)\) \+ var\(--fade\) - 4px - var\(--rail-h\) \/ 2\)\)\);\n\}/);
  for (const words of ["const midTop = mid ? `${mid.offsetTop}px` : '';", "if (midTop) putVar(e, '--mid-top', midTop);",
    "const floatParts = [welcomeEl, $('rail'), $('outline'), toBottom].filter(Boolean);"]) {
    assert.ok(PAGE.includes(words), `how far under the page's top the log's part starts, on the rail itself: ${words}`);
  }
  assert.ok(PAGE.includes('if (log.style.paddingBottom !== h) { log.style.paddingBottom = h; log.style.scrollPaddingBottom = h; }'),
    "the log's room under its last row on the log, not as a custom property every row inherits");
  /* The rule's top in #middle, for a panel of `page` under a header of `head`, a bottom bar of `float`, its fade 24px. */
  const top = (page, head, float) => Math.max(166 / 2 + 4, Math.min((page - head) / 2 - head / 2, page - head - float + 24 - 4 - 166 / 2));
  assert.equal(top(799, 35, 120) + 35, 799 / 2, 'the middle of a panel 799px high, where Claude Code Plus puts it');
  assert.equal(top(400, 35, 140), 400 - 35 - 140 + 24 - 4 - 83, 'in a short panel it keeps 4px over the bottom bar');
  assert.equal(top(250, 35, 140), 87, 'and in one too short for both, 4px under the log\'s top');
});
