// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ℹ and ♪ buttons under the message box, and the information box, on every page: the buttons' words and how a muted
 * ♪ looks; the box, 400 pixels wide and 6 pixels above ℹ, with a line for each row, and Copy all under them on an
 * OpenCode page only, copying each row as a "<label>: <value>" line, and a value or Copy all that shows Copied for a
 * moment after a click copies it.
 *
 * The page's code for the box (media/chat.js, from "the info box" to the document's click handler) runs here on
 * stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const INFO_WORDS = 'About this conversation: its session id, process id, the directory it started in, where its transcripts are kept, their size, and the token mode';

test("the information button's hover text", () => {
  assert.equal(C.INFO_TITLE, INFO_WORDS);
});

test("the chime button's hover text names the agent", () => {
  assert.equal(C.chimeTitle(true, 'Claude Code'), 'A chime when a turn finishes, and when Claude is waiting for you - click to mute');
  assert.equal(C.chimeTitle(true, 'Codex'), 'A chime when a turn finishes, and when Codex is waiting for you - click to mute');
  assert.equal(C.chimeTitle(true, 'OpenCode'), 'A chime when a turn finishes, and when OpenCode is waiting for you - click to mute');
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) assert.equal(C.chimeTitle(false, agent), 'Chimes are muted - click to hear a chime when a turn finishes');
  assert.match(PAGE, /soundBtn\.title = C\.chimeTitle\(sound\.on, AGENT\);/, 'the page names the chime button so');
});

test('a muted chime button has opacity 0.4 and a line through it', () => {
  assert.match(CSS, /\n#sound\.muted \{\n\s*opacity: 0\.4;\n\s*text-decoration: line-through;\n\}/);
  const home = require('../../src/host/chat-sidebar').emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(home, /#homeSound\.muted \{ opacity: 0\.4; text-decoration: line-through; \}/, "and on Codex's home page");
});

test('every page names the ℹ button so', async () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, info: async () => [] });
    try {
      await settle();
      const tag = /<button id="infoBtn"[^>]*>/.exec(panel.webview.html);
      assert.ok(tag, engine);
      assert.match(tag[0], new RegExp(`title="${INFO_WORDS}"`), engine);
    } finally { chat.dispose(); }
  }
});

test('the box goes 6px above the button, from its left edge, kept 8px inside the page', () => {
  const dock = { left: 20, bottom: 900 };
  assert.deepEqual(C.infoPlace({ left: 100, top: 860 }, dock, 422, 1200), { bottom: 46, left: 80 }, 'room to the right: at the button');
  assert.deepEqual(C.infoPlace({ left: 900, top: 860 }, dock, 422, 1082), { bottom: 46, left: 632 }, 'no room: its right edge 8px inside the page');
  assert.deepEqual(C.infoPlace({ left: 4, top: 860 }, dock, 422, 300), { bottom: 46, left: -12 }, 'never past 8px from the left either');
  assert.equal(C.INFO_COPIED_MS, 900);
});

/* An element as much as the box's part of the page uses of one. */
function node(tag, cls, text) {
  const classes = new Set(String(cls || '').split(/\s+/).filter(Boolean));
  const on = {};
  const e = {
    tagName: String(tag).toUpperCase(), children: [], hidden: true, title: '', type: '', dataset: {}, style: {}, textContent: text === undefined ? '' : String(text),
    rect: { left: 0, top: 0, right: 0, bottom: 0 }, offsetWidth: 0,
    get className() { return [...classes].join(' '); },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    append: (...c) => { e.children.push(...c); },
    replaceChildren: (...c) => { e.children = c; },
    addEventListener: (type, fn) => { on[type] = fn; },
    fire: (type, ev) => on[type](ev),
    getBoundingClientRect: () => e.rect,
    /* Laid out, as a shown button is, unless the test takes it out of the row. */
    getClientRects: () => (e.unlaid ? [] : [e.rect]),
    closest: (sel) => (sel === 'button[data-copy]' && e.tagName === 'BUTTON' && e.dataset.copy !== undefined ? e : null),
  };
  return e;
}

function boxPart(agent = 'Claude Code') {
  const from = PAGE.indexOf('/* ---------- the info box ---------- */');
  const to = PAGE.indexOf("document.addEventListener('click', (e) => {\n    if (!infoBox.hidden) closeInfo();", from);
  assert.ok(from > 0 && to > from, 'the page has that part');
  const infoBox = node('div');
  const infoBtn = node('button');
  const dock = node('div');
  const more = node('button');
  const posted = [];
  const timers = [];
  const make = new Function('infoBox', 'infoBtn', 'dock', 'el', 'api', 'C', 'window', 'setTimeout', 'AGENT', '$', `${PAGE.slice(from, to)}\nreturn { showInfo, closeInfo };`);
  const part = make(infoBox, infoBtn, dock, node, { postMessage: (m) => posted.push(m) }, C, { innerWidth: 1082 }, (fn, ms) => timers.push({ fn, ms }), agent,
    (id) => (id === 'toolsMore' ? more : null));
  return { ...part, infoBox, infoBtn, dock, more, posted, timers };
}

const lines = (box) => box.children.map((l) => l.children.map((c) => [c.className, c.textContent]));

test('the box: a line for each row, label and value, no Copy all; placed when it opens', () => {
  const p = boxPart();
  p.infoBtn.rect = { left: 875, top: 751 };
  p.dock.rect = { left: 16, bottom: 797 };
  p.infoBox.offsetWidth = 422;
  p.showInfo({ type: 'info', rows: [{ label: 'Session', value: 's-1' }, { label: 'Process', value: '812' }, { label: 'Token mode', value: '' }] });
  assert.equal(p.infoBox.hidden, false);
  assert.deepEqual(lines(p.infoBox), [[['info-label', 'Session'], ['info-value', 's-1']], [['info-label', 'Process'], ['info-value', '812']],
    [['info-label', 'Token mode'], ['info-value', '-']]]);
  assert.ok(p.infoBox.children.every((l) => l.tagName === 'DIV' && l.className === 'info-row'), 'a line is no button: only the value copies');
  assert.ok(p.infoBox.children.every((l) => l.children[1].tagName === 'BUTTON' && l.children[1].title === 'Click to copy'));
  assert.ok(!JSON.stringify(lines(p.infoBox)).includes('Copy all'));
  assert.deepEqual([p.infoBox.style.bottom, p.infoBox.style.left], ['52px', '636px'], 'C.infoPlace, relative to the dock');
  p.showInfo({ type: 'info', rows: [], error: 'gone' });
  assert.deepEqual(lines(p.infoBox), [[]]);
  assert.equal(p.infoBox.children[0].className, 'info-error');
});

test('with the ℹ button in the … button\'s menu, out of the row, the box opens over the … button', () => {
  const p = boxPart();
  p.infoBtn.unlaid = true;
  p.infoBtn.rect = { left: 0, top: 0 };
  p.more.rect = { left: 875, top: 751 };
  p.dock.rect = { left: 16, bottom: 797 };
  p.infoBox.offsetWidth = 422;
  p.showInfo({ type: 'info', rows: [{ label: 'Session', value: 's-1' }] });
  assert.deepEqual([p.infoBox.style.bottom, p.infoBox.style.left], ['52px', '636px'], 'placed from the … button as it is from the ℹ button');
});

test("a click on a value copies it and the value says 'copied' for 900 ms; a click on the label copies nothing", () => {
  const p = boxPart();
  p.showInfo({ type: 'info', rows: [{ label: 'Session', value: 's-1' }] });
  const [label, value] = p.infoBox.children[0].children;
  let stopped = false;
  p.infoBox.fire('click', { target: label, stopPropagation: () => { stopped = true; } });
  assert.deepEqual(p.posted, []);
  assert.ok(stopped, 'a click in the box does not close it');
  p.infoBox.fire('click', { target: value, stopPropagation: () => {} });
  assert.deepEqual(p.posted, [{ type: 'copy', text: 's-1' }]);
  assert.equal(value.textContent, 'copied');
  assert.ok(value.classList.contains('copied'));
  assert.deepEqual(p.timers.map((t) => t.ms), [900]);
  p.timers[0].fn();
  assert.equal(value.textContent, 's-1');
  assert.ok(!value.classList.contains('copied'));
  assert.doesNotMatch(PAGE, /CH \? CH\.infoRows/, "a Codex page's box has the rows it is given too");
});

test("the information box is 400px wide with 11px text, its labels are 72px wide, and a copied value is dimmed", () => {
  const rule = (sel) => {
    const m = new RegExp(`\\n${sel.replace(/[.#]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`).exec(CSS);
    assert.ok(m, sel);
    return m[1];
  };
  const box = rule('#infoBox');
  for (const d of ['width: 400px;', 'max-width: calc(100vw - 32px);', 'box-sizing: content-box;', 'padding: 8px 10px;', 'font-size: 11px;', 'line-height: 1.5;', 'border-radius: 5px;']) {
    assert.ok(box.includes(d), d);
  }
  assert.equal((CSS.match(/\n#infoBox \{/g) || []).length, 1, 'one rule for the box');
  for (const d of ['display: flex;', 'align-items: baseline;', 'gap: 10px;', 'padding: 2px 0;']) assert.ok(rule('.info-row').includes(d), d);
  assert.ok(rule('.info-label').includes('flex: 0 0 72px;'));
  for (const d of ['word-break: break-all;', 'font-family: var(--mono);', 'cursor: pointer;']) assert.ok(rule('.info-value').includes(d), d);
  assert.ok(rule('.info-value.copied').includes('opacity: 0.6;'));
  assert.doesNotMatch(CSS, /\.info-row:hover|\.info-row\.copied/);
  for (const d of ['display: block;', 'margin: 6px 0 0 auto;']) assert.ok(rule('#infoBox .info-all').includes(d), d);
});

test('on an OpenCode page Copy all under the rows copies each row as a "<label>: <value>" line, and shows Copied for 900 ms', () => {
  assert.equal(C.infoCopyAll([{ label: 'Session', value: 's-1' }, { label: 'Process', value: '812' }, { label: 'Token mode', value: '' }]),
    'Session: s-1\nProcess: 812\nToken mode: ', 'as OpenCode Agent Plus copies them, with an empty value left empty');
  assert.equal(C.infoCopyAll([]), '');
  const p = boxPart('OpenCode');
  p.showInfo({ type: 'info', rows: [{ label: 'Session', value: 's-1' }, { label: 'Process', value: '812' }] });
  const all = p.infoBox.children[p.infoBox.children.length - 1];
  assert.equal(p.infoBox.children.length, 3, 'two lines, then Copy all');
  assert.equal(all.tagName, 'BUTTON');
  assert.equal(all.className, 'secondary info-all');
  assert.equal(all.textContent, 'Copy all');
  p.infoBox.fire('click', { target: all, stopPropagation: () => {} });
  assert.deepEqual(p.posted, [{ type: 'copy', text: 'Session: s-1\nProcess: 812' }]);
  assert.equal(all.textContent, 'Copied');
  p.timers[0].fn();
  assert.equal(all.textContent, 'Copy all');
  p.showInfo({ type: 'info', rows: [], error: 'gone' });
  assert.ok(!JSON.stringify(lines(p.infoBox)).includes('Copy all') && p.infoBox.children.every((c) => c.className !== 'secondary info-all'), 'with no rows there is no Copy all');
  for (const agent of ['Claude Code', 'Codex']) {
    const q = boxPart(agent);
    q.showInfo({ type: 'info', rows: [{ label: 'Session', value: 's-1' }] });
    assert.ok(q.infoBox.children.every((c) => c.className === 'info-row'), `no Copy all on a ${agent} page`);
  }
});
