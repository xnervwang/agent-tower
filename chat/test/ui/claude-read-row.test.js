// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code Read's row on a Claude Code page, as the Claude Code panel's new look draws it (media/claude-read-row.js,
 * claude-read-row.css, wired in media/chat.js): a line that opens nothing, whatever the read gave. Its head is no
 * button, takes no focus, says nothing of being open or shut, has no hover title and no arrow, and a click on it does
 * nothing; the call's input is never under it. Its file's name is a link in the tab order, which Enter opens. A failed
 * read shows only why: the panel's sentence with the program's words folded under it (claude-tool-notes.js), or those
 * words in their box. An OpenCode read on an OpenCode page is drawn the same. Any other call, and a read on a Codex
 * page, is as it was. The rows come from the
 * view model as the engine's events make them (src/ui/view-model.js). Ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const RR = require('../../media/claude-read-row.js');
const HR = require('../../media/claude-row-waits.js');
const N = require('../../media/claude-tool-notes.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-read-row.css'), 'utf8');

const FILE = '/w/proj/ledger/accounts.txt';

/* ---------- a document just large enough for a row ---------- */

class FakeNode {
  constructor(tag, cls = '') {
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = {};
    this.listeners = {};
    this.className = cls;
    this.hidden = false;
    this.textContent = '';
    this.type = '';
    this.clicks = 0;
    const self = this;
    this.classList = {
      toggle(c, on) { const set = new Set(self.className.split(/\s+/).filter(Boolean)); if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c); self.className = [...set].join(' '); },
      add(c) { this.toggle(c, true); },
      remove(c) { this.toggle(c, false); },
      contains(c) { return self.className.split(/\s+/).includes(c); },
    };
  }
  get children() { return this.childNodes; }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return p.childNodes[i + 1] || null; }
  detach() { if (this.parentNode) { const p = this.parentNode.childNodes; p.splice(p.indexOf(this), 1); this.parentNode = null; } }
  append(...nodes) { for (const n of nodes) { n.detach(); n.parentNode = this; this.childNodes.push(n); } }
  insertBefore(n, ref) {
    n.detach();
    n.parentNode = this;
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
    return n;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  get tabIndex() { return 'tabindex' in this.attrs ? Number(this.attrs.tabindex) : -1; }
  set tabIndex(v) { this.attrs.tabindex = String(v); }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = String(v); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { this.clicks++; for (const fn of this.listeners.click || []) fn({ target: this }); }
  /* The compound selectors the files under test use: classes ('.tool.read-row'), and one child step ('a > b'). */
  is(compound) { return compound.split('.').filter(Boolean).every((c) => this.classList.contains(c)); }
  closest(sel) {
    const [up, own] = sel.includes(' > ') ? sel.split(' > ') : [null, sel];
    for (let n = this; n; n = n.parentNode) if (n.is(own) && (!up || (n.parentNode && n.parentNode.is(up)))) return n;
    return null;
  }
}
const doc = { createElement: (t) => new FakeNode(t) };

/* A tool row as chat.js builds it: its head a button in the tab order with its arrow, the call's name, its file's name,
   its state and its arrow in it; then the box with the call's IN and OUT. */
function row() {
  const n = (cls, tag = 'div') => new FakeNode(tag, cls);
  const entry = { el: n('tool tl'), head: n('tool-head'), name: n('tool-name', 'span'), summary: n('tool-summary', 'span'), state: n('tool-state', 'span'),
    chev: n('chev', 'span'), bodyBox: n('tool-body'), inBox: n('tool-row tool-in'), outBox: n('tool-row tool-out') };
  entry.head.setAttribute('role', 'button');
  entry.head.tabIndex = 0;
  entry.head.setAttribute('aria-expanded', 'false');
  entry.head.title = 'Show the input and result';
  entry.head.append(entry.name, entry.summary, entry.state, entry.chev);
  entry.bodyBox.append(entry.inBox, entry.outBox);
  entry.el.append(entry.head, entry.bodyBox);
  return entry;
}
/* What chat.js's fill() leaves on a row before the part paints it: the IN box shown for a call with input, the OUT box
   for one with a result, aria-expanded and the title written, the row's arrow given back by claude-row-waits.js, the
   file's name linked (paintToolFile). */
function filled(entry, item, agent) {
  entry.item = item;
  entry.summary.classList.toggle('file-link', !!item.file);
  entry.inBox.hidden = !item.input;
  entry.outBox.hidden = !item.result;
  entry.head.setAttribute('aria-expanded', entry.el.classList.contains('open') ? 'true' : 'false');
  entry.head.title = entry.el.classList.contains('open') ? 'Hide the input and result' : 'Show the input and result';
  HR.paint(entry, false, false);
  RR.paint(entry, item, agent);
}

/* The view model of an `engine` page through one call of `tool` with `input` and the result `content`. */
function callOf(engine, tool, input, result) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-107' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'c-107', name: tool, input }, 2);
  const running = s.items.find((it) => it.kind === 'tool');
  if (result) s = vm.reduce(s, { type: 'toolResult', id: 'c-107', ...result }, 3);
  return { running, item: s.items.find((it) => it.kind === 'tool') };
}
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}\tentry ${from + i}`).join('\n');

test('a Read on a Claude Code page is drawn so, from its call to its end; any other call, and a Read on another page, is not', () => {
  const read = callOf('claude', 'Read', { file_path: FILE, limit: 5 }, { content: numbered(1, 5), isError: false });
  assert.equal(RR.fixed(read.running, 'Claude Code'), true, 'while it runs');
  assert.equal(RR.fixed(read.item, 'Claude Code'), true, 'once it has read');
  const whole = callOf('claude', 'Read', { file_path: FILE }, { content: numbered(1, 3), isError: false });
  assert.equal(RR.fixed(whole.item, 'Claude Code'), true, 'a read of the whole file');
  const empty = callOf('claude', 'Read', { file_path: FILE }, { content: '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>', isError: false });
  assert.equal(RR.fixed(empty.item, 'Claude Code'), true, 'an empty file');
  const failed = callOf('claude', 'Read', { file_path: FILE }, { content: '<tool_use_error>File does not exist.</tool_use_error>', isError: true, fileRefusal: { reason: 'file_not_found' } });
  assert.equal(failed.item.state, 'error');
  assert.equal(RR.fixed(failed.item, 'Claude Code'), true, 'a read that failed');
  assert.equal(RR.fixed(read.item, 'OpenCode'), false, "an OpenCode page draws its own read so, not Claude Code's");
  const ocRead = callOf('opencode', 'read', { filePath: FILE, limit: 5 }, { content: numbered(1, 5), isError: false });
  assert.equal(RR.fixed(ocRead.running, 'OpenCode'), true, 'an OpenCode read while it runs');
  assert.equal(RR.fixed(ocRead.item, 'OpenCode'), true, 'an OpenCode read once it has read');
  const ocFailed = callOf('opencode', 'read', { filePath: FILE }, { content: 'File not found', isError: true });
  assert.equal(ocFailed.item.state, 'error');
  assert.equal(RR.fixed(ocFailed.item, 'OpenCode'), true, 'an OpenCode read that failed');
  for (const name of ['Read', 'edit', 'grep', 'bash']) assert.equal(RR.fixed({ ...ocRead.item, name }, 'OpenCode'), false, `OpenCode ${name} keeps its row`);
  assert.equal(RR.fixed(ocRead.item, 'Codex'), false, 'nor on a Codex page');
  for (const agent of ['Claude Code', 'constructor', '', undefined]) assert.equal(RR.fixed(ocRead.item, agent), false, String(agent));
  assert.equal(RR.fixed(read.item, 'Codex'), false, "Codex's page keeps its own");
  for (const name of ['Edit', 'Write', 'Grep', 'Bash', 'read']) assert.equal(RR.fixed({ ...read.item, name }, 'Claude Code'), false, `${name} keeps its row`);
  assert.equal(RR.fixed({ kind: 'text', name: 'Read' }, 'Claude Code'), false, 'only a call');
  assert.equal(RR.fixed(null, 'Claude Code'), false);
});

test("a Read's head is no button, takes no focus, says nothing of opening and has no arrow; the call's input is not under it", () => {
  const entry = row();
  const { item } = callOf('claude', 'Read', { file_path: FILE, limit: 5 }, { content: numbered(1, 5), isError: false });
  filled(entry, { ...item, file: { path: FILE } }, 'Claude Code');
  assert.ok(entry.el.classList.contains(RR.LINE), 'the row is marked');
  assert.equal(entry.head.getAttribute('role'), null, 'no button role');
  assert.equal(entry.head.hasAttribute('tabindex'), false, 'out of the tab order');
  assert.equal(entry.head.tabIndex, -1);
  assert.equal(entry.head.getAttribute('aria-expanded'), null, 'neither open nor shut to a screen reader');
  assert.equal(entry.head.getAttribute('title'), null, 'no hover title saying what a click shows');
  assert.equal(entry.chev.hidden, true, 'no arrow, before its state words or anywhere else');
  assert.equal(entry.inBox.hidden, true, "no call's input");
  assert.equal(entry.summary.getAttribute('role'), 'link', "the file's name is a link");
  assert.equal(entry.summary.tabIndex, 0, 'in the tab order');
  assert.ok(entry.summary.hasAttribute(RR.LINKED));
  filled(entry, { ...item, file: { path: FILE } }, 'Claude Code');
  assert.equal(entry.head.getAttribute('role'), null, 'drawn again, it stays so though claude-row-waits.js gave the head its button back');
  assert.equal(entry.chev.hidden, true);
  assert.equal(entry.summary.tabIndex, 0);
});

test("a Read whose file's name is not a link has no link of its own; a row that stops being a Read gets its button back", () => {
  const entry = row();
  const { running } = callOf('claude', 'Read', { file_path: FILE }, null);
  assert.equal(running.file.path, FILE, 'the view model names the file from the call');
  filled(entry, { ...running, file: undefined }, 'Claude Code');
  assert.equal(entry.summary.getAttribute('role'), null, 'a name the page has not linked');
  assert.equal(entry.summary.hasAttribute('tabindex'), false);
  filled(entry, { ...running, file: { path: FILE } }, 'Claude Code');
  assert.equal(entry.summary.getAttribute('role'), 'link', 'once the page links it');
  filled(entry, { ...running, name: 'Grep' }, 'Claude Code');
  assert.ok(!entry.el.classList.contains(RR.LINE));
  assert.equal(entry.head.getAttribute('role'), 'button', 'a button again');
  assert.equal(entry.head.tabIndex, 0, 'in the tab order again');
  assert.equal(entry.chev.hidden, false, 'with its arrow');
  assert.equal(entry.summary.getAttribute('role'), null, 'its name is no link of this part');
  assert.equal(entry.summary.hasAttribute('tabindex'), false);
  assert.equal(entry.summary.hasAttribute(RR.LINKED), false);
});

test('any other row, and a Read on another page, is left as it was', () => {
  for (const [name, agent] of [['Grep', 'Claude Code'], ['Read', 'OpenCode'], ['grep', 'OpenCode'], ['Read', 'Codex'], ['read', 'Codex']]) {
    const entry = row();
    filled(entry, { kind: 'tool', id: 'i1', name, state: 'done', input: '{"file_path":"/w/a.txt"}', result: 'x', file: { path: '/w/a.txt' } }, agent);
    assert.ok(!entry.el.classList.contains(RR.LINE), `${name} on ${agent}`);
    assert.equal(entry.head.getAttribute('role'), 'button');
    assert.equal(entry.head.tabIndex, 0);
    assert.equal(entry.head.getAttribute('aria-expanded'), 'false');
    assert.equal(entry.head.getAttribute('title'), 'Show the input and result');
    assert.equal(entry.chev.hidden, false);
    assert.equal(entry.inBox.hidden, false, 'its input is there to open');
    assert.equal(entry.summary.getAttribute('role'), null);
  }
  assert.doesNotThrow(() => RR.paint({ el: row().el }, { kind: 'tool', name: 'Read' }, 'Claude Code'), 'a row without a head is left alone');
  assert.doesNotThrow(() => RR.paint(null, null, 'Claude Code'));
});

test('a click on the head of a Read opens nothing; a click anywhere else in the log goes on as before', () => {
  const entry = row();
  filled(entry, { kind: 'tool', id: 'i1', name: 'Read', state: 'done', input: '{}', result: '1\ta', file: { path: FILE } }, 'Claude Code');
  const range = new FakeNode('span', 'tool-range');
  entry.head.append(range);
  for (const t of [entry.head, entry.name, entry.state, range, entry.summary]) assert.equal(RR.inHead(t), true, `${t.className || 'head'} is in the head`);
  assert.equal(RR.inHead(entry.outBox), false, "the row's box is not its head");
  assert.equal(RR.inHead(entry.el), false);
  const other = row();
  filled(other, { kind: 'tool', id: 'i2', name: 'Bash', state: 'done', input: '{"command":"ls"}', result: 'a' }, 'Claude Code');
  assert.equal(RR.inHead(other.name), false, "another call's head opens as before");
  assert.equal(RR.inHead(null), false);
  assert.equal(RR.inHead({}), false, 'a target that is no element');
});

test("Enter on a Read's file name opens it as a click does; Space is left to the page, and other targets to the row", () => {
  const entry = row();
  filled(entry, { kind: 'tool', id: 'i1', name: 'Read', state: 'done', input: '{}', result: '1\ta', file: { path: FILE } }, 'Claude Code');
  const key = (target, k) => { const e = { target, key: k, prevented: false, preventDefault() { this.prevented = true; } }; return { handled: RR.linkKey(e), e }; };
  const enter = key(entry.summary, 'Enter');
  assert.equal(enter.handled, true);
  assert.equal(enter.e.prevented, true);
  assert.equal(entry.summary.clicks, 1, 'a click, which the page turns into opening the file');
  const space = key(entry.summary, ' ');
  assert.equal(space.handled, true, 'it does not go on to the row');
  assert.equal(space.e.prevented, false, 'the log scrolls, as under a link');
  assert.equal(entry.summary.clicks, 1);
  assert.equal(key(entry.head, 'Enter').handled, false, 'the head is not a target of this');
  const other = row();
  filled(other, { kind: 'tool', id: 'i2', name: 'Grep', state: 'done', input: '{}', result: 'a', file: { path: FILE } }, 'Claude Code');
  assert.equal(key(other.summary, 'Enter').handled, false, "another row's name");
  assert.equal(key(null, 'Enter').handled, false);
});

test('a Read that failed shows only why: the sentence with the words folded under it, never its input; or the words alone', () => {
  const entry = row();
  /* The page opens a failed row once (chat.js setOpen), which no click on its head shuts. */
  entry.el.classList.add('open');
  const { item } = callOf('claude', 'Read', { file_path: FILE }, { content: '<tool_use_error>File does not exist.</tool_use_error>', isError: true, fileRefusal: { reason: 'file_not_found' } });
  const fill = () => { filled(entry, { ...item, file: { path: FILE } }, 'Claude Code'); N.paint(entry, entry.item, { refill: fill, doc }); };
  fill();
  assert.equal(entry.cnWords.textContent, 'The file doesn’t exist.', "the panel's sentence");
  assert.equal(entry.inBox.hidden, true, 'no input');
  assert.equal(entry.outBox.hidden, true, 'the words are folded');
  assert.ok(entry.el.classList.contains('cn-empty'), 'nothing else in the box, which is not drawn while they are folded');
  entry.cnBtn.click();
  assert.equal(entry.outBox.hidden, false, 'unfolded, the words');
  assert.equal(entry.inBox.hidden, true, 'and still no input');
  assert.ok(!entry.el.classList.contains('cn-empty'));
  const plain = row();
  plain.el.classList.add('open');
  const denied = callOf('claude', 'Read', { file_path: FILE }, { content: `EACCES: permission denied, open '${FILE}'`, isError: true }).item;
  filled(plain, { ...denied, file: { path: FILE } }, 'Claude Code');
  N.paint(plain, plain.item, { doc });
  assert.equal(N.sentenceOf(denied), '', 'a failure the panel has no sentence for');
  assert.equal(plain.outBox.hidden, false, 'its words in their box');
  assert.equal(plain.inBox.hidden, true, 'without the input');
});

test('the page paints a call row with it after claude-row-waits.js and before the failure line, on a Claude Code or OpenCode page', () => {
  assert.match(PAGE, /const RR = AGENT !== 'Codex' && window\.ClaudeReadRow \? window\.ClaudeReadRow : null;/, 'on a Claude Code or OpenCode page, not on Codex\'s');
  const paintAt = PAGE.indexOf('if (RR) RR.paint(entry, item, AGENT);');
  assert.ok(paintAt > 0, "a call's row is painted");
  const hrAt = PAGE.indexOf('if (HR) HR.paint(entry, HR.holds(item, card), freed);');
  const efoldAt = PAGE.indexOf('if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds(');
  const notesAt = PAGE.indexOf('window.ClaudeToolNotes.paint(entry, item');
  const inAt = PAGE.indexOf("if (!paintRequest(entry, item, mcp)) entry.inBox.hidden = true;");
  const fileAt = PAGE.indexOf('paintToolFile(entry, !!prev', PAGE.indexOf("case 'tool': {", PAGE.indexOf('function fill(entry, item)')));
  assert.ok(hrAt > 0 && efoldAt > hrAt && paintAt > efoldAt, 'after claude-row-waits.js and claude-ended-fold.js, which give a head its button and arrow back');
  assert.ok(inAt > 0 && paintAt > inAt, 'after the page decides whether the input shows');
  assert.ok(fileAt > 0 && paintAt > fileAt, "after the file's name is linked");
  assert.ok(notesAt > paintAt, 'before the failure line, which reads which boxes are in sight');
  assert.ok(paintAt < PAGE.indexOf("case 'subagent':", paintAt), "in the call's part of fill");
});

test('a click on the head of a Read reaches nothing, after its links have had theirs; Enter on its name is its own', () => {
  const guardAt = PAGE.indexOf('if (RR && RR.inHead(target)) return;');
  assert.ok(guardAt > 0, 'the log asks the part');
  const fileAt = PAGE.indexOf("const file = target.closest('.file-link');");
  const headAt = PAGE.indexOf("const toolHead = target.closest('.tool-head');", guardAt);
  assert.ok(fileAt > 0 && fileAt < guardAt, "after a file's link, which opens the file");
  assert.equal(headAt, PAGE.indexOf("const toolHead = target.closest('.tool-head');"), 'before the row\'s head opens or shuts its row');
  assert.ok(headAt > guardAt);
  const keyAt = PAGE.indexOf('if (RR && RR.linkKey(e)) return;');
  const keyHeadAt = PAGE.indexOf("const toolHead = e.target.closest && e.target.closest('.tool-head');");
  assert.ok(keyAt > 0 && keyHeadAt > keyAt, 'a key on the name goes no further, to the head that Enter or Space clicks');
});

test("its style: the pointer over the head is the page's own, not the hand, and the name's focus ring is the panel's link's, on a Claude Code page", () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.read-row > \.tool-head \{\s*cursor: auto;\s*\}/, 'as over the text around it');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.read-row > \.tool-head \.tool-summary\.file-link\[data-read-link\]:focus-visible \{\s*outline: var\(--at-focus-outline\);\s*outline-offset: -1px;\s*border-radius: 4px;\s*text-decoration: underline;\s*\}/,
    "the page's ring on the name's own edge, with a link's corners, the name underlined");
  assert.equal(RR.LINE, 'read-row', 'the class the style sheet names');
  assert.equal(RR.LINKED, 'data-read-link', 'the attribute the style sheet names');
  assert.ok(at('claude-read-row.css') > at('chat.css'), "after chat.css, whose pointer for a call's head it replaces");
  assert.ok(at('claude-read-row.css') > at('claude-file-name-link.css'), 'after the link\'s own sheet');
  assert.ok(at('claude-read-row.js') >= 0 && at('claude-read-row.js') < at('chat.js'), 'the page loads the script before chat.js');
});
