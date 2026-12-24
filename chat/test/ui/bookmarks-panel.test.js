// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Bookmarks panel (media/bookmarks-panel.js), as the Claude Code panel's: the header's Bookmarks opens it on the
 * right of the conversation, which moves out from under it; it lists only the bookmarked replies, each with how long
 * ago it was written, and says what to do when there are none; a click on one shows it under the list, with Show in
 * session and Remove bookmark; × and Esc close it; its edge drags it wider or narrower, and the width it was given is
 * kept in the page's saved state for the next page; in a page 500px wide or less it lies under the conversation.
 *
 * The panel is made on the stand-in DOM of home-dom.js; chat.js and chat-panel.js are read for how the page uses it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const BP = require('../../media/bookmarks-panel.js');
const { Doc } = require('./home-dom');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const T = 1797000000000;
const MIN = 60 * 1000;
/* Each panel made is closed after its test, which stops the timer an open one writes its times again with. */
const made = [];
test.afterEach(() => { for (const p of made.splice(0)) p.hide(); });

/* A page 1200px wide and 800px high whose header is 35px high, with the panel made on it as chat.js makes it: the
   header's Bookmarks, #middle and #bottom, and stand-ins for the page's parts it calls. `saved` is the page's saved
   state; `narrow` makes the page 500px wide or less. */
function page({ saved = {}, narrow = false, items = [], marks = [] } = {}) {
  const doc = new Doc();
  let state = saved;
  const win = {
    innerWidth: narrow ? 480 : 1200, innerHeight: 800, listeners: [],
    addEventListener(type, fn) { this.listeners.push({ type, fn }); },
    matchMedia: (q) => ({ matches: narrow && q === BP.STACKED, addEventListener() {} }),
  };
  global.document = doc;
  global.window = win;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => { const i = el('i', `codicon codicon-${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
  const button = el('button', 'head-btn');
  button.id = 'headMarks';
  const middle = el('div');
  middle.id = 'middle';
  middle.offsetTop = 35;
  const bottom = el('footer');
  bottom.id = 'bottom';
  doc.body.append(button, middle, bottom);
  const calls = { jump: [], unmark: [], render: [] };
  const marked = new Set(marks);
  const api = { getState: () => state, setState: (s) => { state = s; } };
  const panel = BP.create({ api, el, icon, button, middle, bottom, now: () => T, items: () => items, marks: () => marked,
    render: (target, text) => { calls.render.push(text); target.textContent = `md:${text}`; },
    shown: (id) => id !== 'gone', jump: (id) => calls.jump.push(id),
    unmark: (id) => { calls.unmark.push(id); marked.delete(id); panel.paint(); } });
  made.push(panel);
  const box = doc.getElementById('marksPanel');
  const q = (sel) => box.querySelector(sel);
  const texts = (sel) => box.querySelectorAll(sel).map((e) => e.textContent);
  const key = (target, k, more = {}) => { const ev = doc.event('keydown', { key: k, ...more }); target.dispatchEvent(ev); return ev; };
  const pointer = (type, x, y = 0) => box.querySelector('.marks-resize').dispatchEvent(doc.event(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y }));
  return { doc, win, panel, box, button, middle, bottom, calls, marked, q, texts, key, pointer, state: () => state };
}
const reply = (id, text, at) => ({ id, kind: 'text', text, at });
const ITEMS = [{ id: 'u1', kind: 'user', text: 'Why does the build fail?', at: T - 9 * MIN }, reply('r1', '## The cause\nThe linker runs out of memory.', T - 8 * MIN),
  { id: 'u2', kind: 'user', text: 'And now?', at: T - 3 * MIN }, reply('r2', 'It builds: **D-OK-3**', T - 2 * MIN), reply('r3', 'Not bookmarked.', T - MIN)];

test('a bookmarked reply is listed by its first line with words, and how long ago it was written, in the Claude Code panel\'s words', () => {
  assert.equal(BP.firstLine('## The cause\nThe linker runs out of memory.'), 'The cause', 'a heading without its marks');
  assert.equal(BP.firstLine('\n- **First** a `make` step'), 'First a make step', 'no list mark, bold or code ticks');
  assert.equal(BP.firstLine('```mermaid\nflowchart TD\n```\nD-OK-3'), 'D-OK-3', 'past a code block');
  assert.equal(BP.firstLine('```\nonly code\n```'), 'only code', 'or a code block\'s first line when that is all');
  assert.equal(BP.firstLine('---\n\nAfter the rule'), 'After the rule', 'a rule is not words');
  assert.equal(BP.firstLine('x'.repeat(400)).length, 300);
  assert.deepEqual([BP.ago(T - 30 * 1000, T), BP.ago(T - 2 * MIN, T), BP.ago(T - 3 * 60 * MIN, T), BP.ago(T - 50 * 60 * MIN, T)], ['just now', '2m ago', '3h ago', '2d ago']);
  assert.deepEqual(BP.rowsOf(ITEMS, new Set(['r2', 'r1', 'u1'])), [{ id: 'r1', label: 'The cause', at: T - 8 * MIN }, { id: 'r2', label: 'It builds: D-OK-3', at: T - 2 * MIN }],
    'only replies, in the order they were written; a user message is not a bookmark');
  assert.deepEqual(BP.rowsOf([{ ...reply('r9', 'hidden', T), hidden: true }, reply('r8', 'no time')], ['r9', 'r8']), [{ id: 'r8', label: 'no time', at: 0 }], 'an array works too');
});

test('a bookmark\'s row shows a link\'s words, not its Markdown, in the panel and in a sidebar page\'s list of your messages', () => {
  const C = require('../../media/composer.js');
  const cases = [
    ['The notes are in [the earlier conversation](vscode://xnervwang.claude-code-plus/open?source=codex&session=0199b7c6).', 'The notes are in the earlier conversation.'],
    ['See [Foo](https://en.wikipedia.org/wiki/Foo_(bar) "Foo") and [these [two] words](u).', 'See Foo and these [two] words.'],
    ['![The chart](chart.png) shows it, as <https://example.com/a> says', 'The chart shows it, as https://example.com/a says'],
    [`[${'w'.repeat(10)}](https://example.com/${'u'.repeat(400)}) is all`, `${'w'.repeat(10)} is all`],
  ];
  for (const [text, words] of cases) {
    assert.equal(BP.firstLine(text), words, `the panel's row: ${text.slice(0, 40)}`);
    const rows = C.outlineRows([{ id: 'u1', kind: 'user', text: 'Where?', at: T }, reply('r1', text, T)], new Set(['r1']));
    assert.equal(rows[1].label, words.length > 44 ? `${words.slice(0, 44)}…` : words, `the list of your messages: ${text.slice(0, 40)}`);
  }
  assert.equal(BP.firstLine('[**Bold** words](u) first'), 'Bold words first', 'the panel takes the bold marks off a link\'s words too');
  assert.equal(BP.firstLine('Write `[a](b)` for a link'), 'Write [a](b) for a link', 'inside code ticks a link is as it is written');
  assert.equal(BP.firstLine('```\n[a](b)\n```'), '[a](b)', 'and so is a code block\'s line');
  const rule = (file, name) => (fs.readFileSync(path.join(ROOT, 'media', file), 'utf8').match(new RegExp(`const ${name} = (/.*/g);`)) || [])[1];
  assert.ok(rule('bookmarks-panel.js', 'LINKS'));
  assert.equal(rule('composer.js', 'MARK_LINKS'), rule('bookmarks-panel.js', 'LINKS'), 'the list of your messages takes links out as the panel does');
});

test('the header\'s Bookmarks opens the panel on the right of the conversation, which moves out from under it, and closes it again', () => {
  const p = page({ items: ITEMS, marks: ['r1', 'r2'] });
  assert.equal(p.box.hidden, true, 'closed until Bookmarks is pressed');
  assert.deepEqual([p.button.title, p.button.getAttribute('aria-label'), p.button.getAttribute('aria-expanded')], ['Bookmarks', 'Bookmarks', null]);
  p.button.click();
  assert.equal(p.box.hidden, false);
  assert.equal(p.doc.body.classList.contains('marks-open'), true);
  assert.deepEqual([p.box.style.top, p.box.style.width, p.middle.style.marginRight, p.bottom.style.right], ['35px', '360px', '360px', '360px'],
    'from the header down, 30% of the page\'s width (between 240px and 420px), with the log and the message box beside it');
  assert.deepEqual([p.button.getAttribute('aria-expanded'), p.button.getAttribute('aria-pressed')], ['true', 'true']);
  assert.deepEqual([p.q('.marks-title').textContent, p.q('.marks-resize').getAttribute('aria-label'), p.q('.marks-close').getAttribute('aria-label')],
    ['Bookmarks', 'Resize bookmarks panel', 'Close']);
  p.button.click();
  assert.equal(p.box.hidden, true);
  assert.deepEqual([p.middle.style.marginRight, p.bottom.style.right, p.doc.body.classList.contains('marks-open')], ['', '', false], 'the conversation has the page again');
});

test('it lists only the bookmarked replies with how long ago; with none it says how to keep one', () => {
  const none = page({ items: ITEMS, marks: [] });
  none.button.click();
  assert.deepEqual(none.texts('.marks-msg'), ['Bookmark a response with the bookmark button under it to keep it here.']);
  assert.equal(none.q('.marks-list'), null);
  const p = page({ items: ITEMS, marks: ['r1', 'r2', 'u2'] });
  p.button.click();
  assert.deepEqual(p.box.querySelectorAll('.marks-row').map((r) => [r.querySelector('.marks-text').textContent, r.querySelector('.marks-time').textContent]),
    [['The cause', '8m ago'], ['It builds: D-OK-3', '2m ago']]);
  assert.equal(p.q('.marks-list').getAttribute('aria-label'), 'Bookmarked responses');
  assert.deepEqual(p.texts('.marks-msg'), ['Click a bookmark to show it here.'], 'under the list until one is picked');
  p.marked.delete('r1');
  p.marked.delete('r2');
  p.panel.paint();
  assert.deepEqual(p.texts('.marks-msg'), ['Bookmark a response with the bookmark button under it to keep it here.'], 'the last one taken off');
});

test('a click on a bookmark shows its reply under the list, with Show in session, which goes to it, and Remove bookmark', () => {
  const p = page({ items: ITEMS, marks: ['r1', 'r2'] });
  p.button.click();
  const second = p.box.querySelectorAll('.marks-row')[1];
  second.click();
  assert.deepEqual(p.box.querySelectorAll('.marks-row').map((r) => r.getAttribute('aria-current')), ['false', 'true']);
  assert.equal(p.box.querySelectorAll('.marks-row')[1].classList.contains('selected'), true);
  assert.equal(p.q('.marks-pick'), null);
  assert.equal(p.q('.marks-reprint-text').textContent, 'md:It builds: **D-OK-3**', 'the reply drawn as the page draws it');
  assert.equal(p.q('.marks-link').textContent, 'Show in session');
  assert.deepEqual(p.calls.jump, [], 'the click only shows it');
  p.q('.marks-link').click();
  assert.deepEqual(p.calls.jump, ['r2']);
  assert.equal(p.q('.marks-remove').getAttribute('aria-label'), 'Remove bookmark');
  p.q('.marks-remove').click();
  assert.deepEqual(p.calls.unmark, ['r2']);
  assert.deepEqual(p.box.querySelectorAll('.marks-row').map((r) => r.querySelector('.marks-text').textContent), ['The cause']);
  assert.deepEqual(p.texts('.marks-msg'), ['Click a bookmark to show it here.']);
  const gone = page({ items: [reply('gone', 'Rewound away', T)], marks: ['gone'] });
  gone.button.click();
  gone.q('.marks-row').click();
  assert.deepEqual([gone.q('.marks-link'), gone.q('.marks-gone').textContent], [null, 'No longer shown in the session']);
});

test('× and Esc close it, and its Esc does not reach the page, where it would stop the turn', () => {
  const p = page({ items: ITEMS, marks: ['r1'] });
  p.button.click();
  p.q('.marks-close').click();
  assert.equal(p.box.hidden, true);
  p.button.click();
  p.q('.marks-row').focus();
  const esc = p.key(p.q('.marks-row'), 'Escape');
  assert.equal(esc.defaultPrevented, true, 'the page\'s Esc returns on a key already taken');
  assert.equal(p.box.hidden, true);
  assert.equal(p.doc.activeElement, p.button, 'the focus goes back to Bookmarks');
  p.button.click();
  p.key(p.button, 'Escape');
  assert.equal(p.box.hidden, true, 'Esc on Bookmarks closes it too');
  p.button.click();
  assert.equal(p.key(p.q('.marks-row'), 'Escape', { shiftKey: true }).defaultPrevented, false, 'not with a modifier');
  assert.match(PAGE, /document\.addEventListener\('keydown', \(e\) => \{\n {4}if \(e\.defaultPrevented \|\| e\.isComposing\) return;/, 'the page\'s Esc leaves a taken key alone');
});

test('its edge drags it wider or narrower, keeps the width in the page\'s saved state, and a double click gives back the default', () => {
  const p = page({ saved: { draft: 'kept', views: { c1: { bookmarks: ['r1'] } } }, items: ITEMS, marks: ['r1'] });
  p.button.click();
  const edge = p.q('.marks-resize');
  assert.deepEqual([edge.getAttribute('role'), edge.getAttribute('aria-orientation'), edge.getAttribute('aria-valuemin'), edge.getAttribute('aria-valuenow'), edge.getAttribute('aria-valuemax')],
    ['separator', 'vertical', '200', '360', '840']);
  p.box.rect = { left: 840, top: 35, width: 360, height: 765 };
  p.pointer('pointerdown', 840);
  p.pointer('pointermove', 838);
  assert.equal(p.box.style.width, '360px', 'a press that moves 4px or less is no drag');
  p.pointer('pointermove', 740);
  assert.deepEqual([p.box.style.width, p.middle.style.marginRight, p.bottom.style.right], ['460px', '460px', '460px']);
  assert.equal(p.state().panelSize, undefined, 'kept once the drag ends');
  p.pointer('pointerup', 740);
  assert.deepEqual(p.state(), { draft: 'kept', views: { c1: { bookmarks: ['r1'] } }, panelSize: { width: 460 } }, 'beside the rest of the saved state');
  p.box.rect = { left: 740, top: 35, width: 460, height: 765 };
  p.pointer('pointerdown', 740);
  p.pointer('pointermove', 0);
  p.pointer('pointerup', 0);
  assert.deepEqual([p.box.style.width, p.state().panelSize], ['840px', { width: 840 }], 'at most 70% of the page');
  const next = page({ saved: p.state(), items: ITEMS, marks: ['r1'] });
  next.button.click();
  assert.equal(next.box.style.width, '840px', 'a page loaded again opens it at the width it was given');
  next.box.rect = { left: 360, top: 35, width: 840, height: 765 };
  next.key(next.q('.marks-resize'), 'ArrowRight');
  assert.deepEqual([next.box.style.width, next.state().panelSize], ['824px', { width: 824 }], 'an arrow key moves it 16px');
  next.q('.marks-resize').dispatchEvent(next.doc.event('dblclick'));
  assert.deepEqual([next.box.style.width, next.state().panelSize], ['360px', {}], 'a double click: the default width again');
  assert.deepEqual(BP.savedSize({ width: 12, height: 'x' }), { width: 200 }, 'a kept width is read back between 200px and 4000px');
  assert.deepEqual([BP.extent(false, {}, 600), BP.extent(false, {}, 2000), BP.extent(false, { width: 100 }, 1000)], [240, 420, 200]);
});

test('in a page 500px wide or less it lies under the conversation, its edge on its top', () => {
  const p = page({ narrow: true, items: ITEMS, marks: ['r1'] });
  p.button.click();
  assert.equal(p.box.classList.contains('stacked'), true);
  assert.deepEqual([p.box.style.height, p.box.style.width, p.middle.style.marginBottom, p.bottom.style.bottom, p.middle.style.marginRight],
    ['344px', '', '344px', '344px', ''], '45% of the height under the header, between 180px and 360px');
  assert.equal(p.q('.marks-resize').getAttribute('aria-orientation'), 'horizontal');
  assert.match(CSS, /\.marks-panel\.stacked \{\n {2}top: auto;\n {2}left: 0;\n {2}border-left: none;\n {2}border-top: 1px solid var\(--at-hairline\);/);
});

test('the page makes the panel with the header\'s Bookmarks on every agent\'s page in a tab, and paints it with the rest of the side', () => {
  assert.match(PAGE, /const MP = headMarks && window\.BookmarksPanel \? window\.BookmarksPanel\.create\(\{ api, el, icon, button: headMarks, middle: \$\('middle'\), bottom,/);
  assert.match(PAGE, /items: markedItems,\n\s+marks: markedAll, now: hostNow, jump: \(id\) => jumpToId\(id\),/, 'Show in session is the page\'s own jump');
  assert.match(PAGE, /const markedItems = \(\) => \[\.\.\.awayList\.map\(\(a\) => a\.item\), \.\.\.ordered\.map\(\(e\) => e\.item\)\.filter\(Boolean\)\];/,
    'the replies whose turns went back behind Show older messages first');
  assert.match(PAGE, /unmark: \(id\) => \{\n\s*if \(awayOf\(id\)\) \{ bringBack\(id, \(e\) => \{ if \(e && e\.item && marked\.has\(e\.item\.id\)\) toggleMark\(e\); \}\); return; \}\n\s*const e = nodes\.get\(id\);\n\s*if \(e && e\.item && marked\.has\(id\)\) toggleMark\(e\);/, 'Remove bookmark is the reply\'s Bookmark, once its turn is back when it went');
  assert.match(PAGE, /\} else toggleMark\(entry\);/, 'which the reply\'s button runs too');
  assert.match(PAGE, /navBtn\.setAttribute\('aria-pressed', outlineOpen \? 'true' : 'false'\);\n {4}if \(MP\) MP\.paint\(\);/);
  assert.doesNotMatch(PAGE, /headMarks\.(addEventListener|disabled)/, 'the panel takes Bookmarks over');
  assert.match(CSS, /\.marks-panel \{\n {2}position: absolute;\n {2}top: 0;\n {2}right: 0;\n {2}bottom: 0;/);
  assert.match(CSS, /\.marks-resize \{\n {2}position: absolute;\n {2}top: 0;\n {2}bottom: 0;\n {2}left: 0;\n {2}z-index: 1;\n {2}width: 6px;\n {2}cursor: col-resize;/);
  for (const engine of ['claude', 'opencode', 'codex']) {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ engine }), listModels: async () => [], respond() {} });
    const html = panel.webview.html;
    assert.match(html, /<button id="headMarks" class="head-btn" type="button" title="Bookmarks" aria-label="Bookmarks">/, engine);
    assert.ok(html.indexOf('bookmarks-panel.js') > 0 && html.indexOf('bookmarks-panel.js') < html.indexOf('chat.js"'), `${engine}: the panel's script before the page's`);
    chat.dispose();
  }
});
