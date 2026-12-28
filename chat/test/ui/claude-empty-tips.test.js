// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On startup, chat.js draws a line under the wordmark on an empty Claude Code page. It is the host's first line until a
 * Claude Code page sends a message. chat.js records the send in storage. After that, the page shows a tip chosen at
 * random from the Claude Code panel's tips (media/claude-empty-tips.js). media/claude-empty-page.css displays the keys
 * in the tip as key caps. While agentTower.chat.dailyTip is on, the day's Agent Tower tip takes that line instead
 * (media/tower-tips.js, tower-tips.test.js); chat.js draws the panel's tips when it does not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const T = require('../../media/claude-empty-tips.js');
const { STYLES, SCRIPTS } = require('../../src/ui/page-files.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const FIRST = 'What to do first? Ask about this codebase or we can start writing code.';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

/* Elements enough for draw() and paint(). */
class Node {
  constructor(tag, text) { this.tagName = tag; this.children = []; this.text = text || ''; this.className = ''; this.dataset = {}; this.cls = new Set(); }
  get classList() { const c = this.cls; return { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x) }; }
  append(n) { this.children.push(n); }
  set textContent(v) { this.children = []; this.text = String(v); }
  get textContent() { return this.tagName === '#text' ? this.text : this.text + this.children.map((c) => c.textContent).join(''); }
}
const doc = (p) => ({
  createTextNode: (t) => new Node('#text', t),
  createElement: (tag) => new Node(tag.toUpperCase()),
  querySelector: (sel) => (sel === '#welcome .welcome-words > p' ? p : null),
});

test('the tips are the Claude Code panel\'s eleven tips, in its order and wording', () => {
  assert.equal(T.TIPS.length, 11);
  const plain = T.TIPS.map((t, i) => T.partsOf(i, false).map((p) => (typeof p === 'string' ? p : p.keys ? `[${p.keys.join('+')}]` : '|')).join(''));
  assert.deepEqual(plain, [
    '// TODO: Everything. Let’s start.',
    'Ready to code?|Let\'s write something worth deploying.',
    'Type /model to pick the right tool for the job.',
    'Make a CLAUDE.md file for instructions Claude will read every single time.',
    'Tired of repeating yourself? Tell Claude to remember what you’ve told it using CLAUDE.md.',
    'Press [Shift+Tab] to switch modes',
    'Highlight any text and press [Alt+K] to chat about it',
    'Type /mcp to add and manage MCP servers.',
    'Use plan mode to talk through big changes before a commit. Press [Shift+Tab] to switch modes.',
    'Type /model to pick the right tool for the job.',
    'You’ve come to the absolutely right place!',
  ]);
  assert.deepEqual(T.partsOf(6, true)[1].keys, ['Option', 'K'], 'on a Mac the key combined with K is shown as Option');
  assert.deepEqual(T.partsOf(99, false), []);
});

test('before a message has been sent the first line stays; after one a tip is picked at random', () => {
  const store = memory();
  assert.equal(T.hasSent(store), false);
  assert.equal(T.pick(store, () => 0.5), -1);
  T.sent(store);
  assert.equal(store.getItem(T.KEY), 'true');
  assert.equal(T.hasSent(store), true);
  assert.equal(T.pick(store, () => 0), 0);
  assert.equal(T.pick(store, () => 0.999999), 10);
  assert.equal(T.pick(store, () => 5.5 / 11), 5);
  assert.equal(T.pick(store, () => NaN), 0);
  assert.equal(T.pick(null, () => 0.5), -1, 'no storage, the first line');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(T.hasSent(broken), false);
  assert.doesNotThrow(() => T.sent(broken));
});

test('paint draws a tip on a Claude Code page and the host\'s line again once the storage is cleared', () => {
  const p = new Node('P', FIRST);
  const d = doc(p);
  const store = memory();
  assert.equal(T.paint({ doc: d, store, agent: 'Claude Code' }), false);
  assert.equal(p.textContent, FIRST);
  T.sent(store);
  assert.equal(T.paint({ doc: d, store, agent: 'OpenCode' }), false, 'an OpenCode page keeps its line');
  assert.equal(T.paint({ doc: d, store, agent: 'Codex' }), false, 'a Codex page keeps its line');
  assert.equal(p.textContent, FIRST);
  assert.equal(T.paint({ doc: d, store, agent: 'Claude Code', random: () => 5.5 / 11 }), true);
  assert.equal(p.textContent, 'Press ShiftTab to switch modes');
  assert.ok(p.classList.contains('empty-tip'));
  const row = p.children[1];
  assert.equal(row.className, 'empty-keys');
  assert.deepEqual(row.children.map((c) => [c.className, c.textContent]), [['empty-key', 'Shift'], ['empty-key', 'Tab']]);
  T.paint({ doc: d, store, agent: 'Claude Code', random: () => 1.5 / 11 });
  assert.deepEqual(p.children.map((c) => c.tagName), ['#text', 'BR', '#text'], 'the line break of "Ready to code?"');
  store.removeItem(T.KEY);
  assert.equal(T.paint({ doc: d, store, agent: 'Claude Code' }), false);
  assert.equal(p.textContent, FIRST);
  assert.ok(!p.classList.contains('empty-tip'));
});

test('the page loads the tips before chat.js, which draws them on start and records the first send in storage', () => {
  const files = SCRIPTS.map((f) => f[1]);
  assert.ok(files.includes('claude-empty-tips.js'));
  assert.ok(files.indexOf('claude-empty-tips.js') < files.indexOf('chat.js'));
  const js = chatText.script();
  assert.match(js, /const TIPS = AGENT === 'Claude Code' \? window\.ClaudeEmptyTips \|\| null : null;/);
  assert.match(js, /const tipMac = \/\^Mac\/\.test\(navigator\.platform \|\| ''\);/);
  assert.match(js, /if \(TIPS\) TIPS\.paint\(\{ doc: document, store: tipStore, agent: AGENT, mac: tipMac \}\);/);
  const send = js.indexOf("const msg = { type: 'send', text };");
  assert.ok(send > 0);
  assert.match(js.slice(send, send + 300), /if \(TIPS\) TIPS\.sent\(tipStore\);/);
  assert.ok(STYLES.some((f) => f[1] === 'claude-empty-page.css'));
});

test('the key caps look as they do in the panel', () => {
  const css = read('media', 'claude-empty-page.css');
  const rule = (sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  const row = rule('body[data-look="panel"][data-agent="Claude Code"] #welcome .welcome-words > p .empty-keys');
  assert.match(row, /display: inline-flex;/);
  assert.match(row, /gap: 6px;/);
  assert.match(row, /height: 1em;/);
  const cap = rule('body[data-look="panel"][data-agent="Claude Code"] #welcome .welcome-words > p .empty-key');
  assert.match(cap, /min-width: 16px;/);
  assert.match(cap, /padding: 0 4px;/);
  assert.match(cap, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) - 2px\);/);
  assert.match(cap, /font-weight: 500;/);
  const frame = rule('body[data-look="panel"][data-agent="Claude Code"] #welcome .welcome-words > p .empty-key::before');
  assert.match(frame, /inset: 1px 0 0;/);
  assert.match(frame, /border: 1px solid currentColor;/);
  assert.match(frame, /border-bottom-width: 2px;/);
  assert.match(frame, /border-radius: 2px;/);
});
