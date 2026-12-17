// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Tab stops and where the focus stays on a page, as on the Claude Code panel: the log is a stop only once the
 * conversation has a row, on a Claude Code or OpenCode page (Codex's keeps it a stop); the send button with nothing
 * to send is disabled there, so that Tab goes past it; Learn more on the auto mode line stays the same button once
 * pressed, Show less, so that the focus stays on it; the MCP servers dialog's Add server opens its form with the focus
 * in the Name box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PM = require('../../media/claude-permission-mode.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const LINE_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-permission-mode.css'), 'utf8');

/* The text of the page's function `name`, from its line to the line that closes it at the same indent. */
function fn(src, name) {
  const at = src.indexOf(`\n  function ${name}(`);
  assert.ok(at > 0, `the page has ${name}()`);
  const end = src.indexOf('\n  }\n', at);
  return src.slice(at + 1, end + 4);
}
/* A class list that keeps its classes. */
const classes = (...start) => {
  const s = new Set(start);
  return { contains: (c) => s.has(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); return s.has(c); } };
};

test('the log is a stop of Tab once the conversation has a row, on a Claude Code or OpenCode page; on Codex\'s throughout', () => {
  const make = new Function('AGENT', 'welcomeEl', 'log', `${fn(PAGE, 'paintLogStop')}\nreturn paintLogStop;`);
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const welcome = { classList: classes() };
    const log = { tabIndex: 0 };
    const paint = make(agent, welcome, log);
    paint();
    assert.equal(log.tabIndex, agent === 'Codex' ? 0 : -1, `${agent}: the empty page`);
    welcome.classList.toggle('log-has-rows', true);
    paint();
    assert.equal(log.tabIndex, 0, `${agent}: a conversation with a row`);
    welcome.classList.toggle('log-has-rows', false);
    paint();
    assert.equal(log.tabIndex, agent === 'Codex' ? 0 : -1, `${agent}: back to the empty page`);
  }
  assert.match(fn(PAGE, 'paintWelcome'), /welcomeEl\.classList\.toggle\('log-has-rows', rows\);\n\s*paintLogStop\(\);/, 'drawn again with the rows');
  assert.match(PAGE, /log\.setAttribute\('aria-label', AGENT === 'Codex' \? 'Conversation' : `\$\{AGENT\} session`\);\n {2}paintLogStop\(\);\n/,
    'once the log is made a region, after its tabIndex 0');
});

test('with nothing to send the send button is disabled on a Claude Code or OpenCode page, not on Codex\'s; it stays the form\'s submit', () => {
  /* paintSend repaints the working line's Esc to stop (paintStopHintNow, b440), which these checks leave out. */
  const make = new Function('AGENT', 'running', 'input', 'attached', 'stopBtn', 'sendBtn', 'caps', 'composerSet', 'paintStopHintNow',
    `${fn(PAGE, 'paintSend')}\nreturn paintSend;`);
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const input = { value: '' };
    const sendBtn = { hidden: false, disabled: false, classList: classes('empty'), setAttribute() {} };
    let busy = false, files = false;
    const paint = make(agent, () => busy, input, () => files, { hidden: true }, sendBtn, { queue: false }, {}, () => {});
    paint();
    assert.deepEqual([sendBtn.disabled, sendBtn.classList.contains('empty')], [agent !== 'Codex', true], `${agent}: empty`);
    input.value = 'hi';
    paint();
    assert.deepEqual([sendBtn.disabled, sendBtn.classList.contains('empty')], [false, false], `${agent}: words typed`);
    input.value = '  ';
    files = true;
    paint();
    assert.equal(sendBtn.disabled, false, `${agent}: an attachment alone`);
    files = false;
    busy = true;
    paint();
    assert.deepEqual([sendBtn.hidden, sendBtn.disabled], [true, agent !== 'Codex'], `${agent}: a turn running with nothing typed`);
  }
  /* Enter in the box sends through submit(), which a disabled button does not stand in the way of. */
  assert.match(PAGE, /if \(act === 'send'\) \{\n\s*e\.preventDefault\(\);\n\s*submit\(\);/);
  assert.match(PAGE, /form\.addEventListener\('submit', \(e\) => \{\n\s*e\.preventDefault\(\);\n\s*submit\(\);/);
});

/* Just enough of a document for the auto mode line, with a setter for a node's words as the page's elements have. */
class Node {
  constructor(tag, text) { this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.text = text || ''; this.dataset = {}; this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...cs) { for (const c of cs) { if (c.parent) c.remove(); c.parent = this; this.kids.push(c); } }
  prepend(c) { c.parent = this; this.kids.unshift(c); }
  replaceChildren(...cs) { for (const k of this.kids) k.parent = null; this.kids = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); }
  fire(k) { for (const f of this.listeners[k] || []) f({ preventDefault() {} }); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; this.text = String(v); }
  /* Whether this node is still in the tree under `root`. */
  under(root) { for (let n = this; n; n = n.parent) if (n === root) return true; return false; }
  all(pred, out = []) { for (const c of this.kids) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
}
const el = (tag, cls, text) => { const n = new Node(tag, text); n.className = cls || ''; return n; };
const one = (root, cls) => root.all((n) => (` ${n.className} `).includes(` ${cls} `))[0];

test('Learn more stays the same button once pressed, Show less, its words and aria-expanded changed, so the focus stays on it', () => {
  const form = el('form', 'composer');
  form.append(el('textarea', 'input'));
  let focused = 0;
  const line = PM.create({ el, icon: (n) => el('i', `codicon codicon-${n}`), form, store: null, mode: () => 'auto', empty: () => true, focus: () => { focused++; } });
  line.onAuto({ auto: { noticeSeen: false, fromDefaultFallback: true }, mode: 'auto' });
  const box = one(form, 'cl-mode-line');
  const more = one(box, 'cl-mode-line-more');
  const close = one(box, 'cl-mode-line-close');
  assert.deepEqual([more.textContent, more.getAttribute('aria-expanded')], ['Learn more', 'false']);
  more.fire('click');
  assert.equal(one(box, 'cl-mode-line-more'), more, 'the same button');
  assert.equal(more.under(form), true, 'never taken out of the page');
  assert.deepEqual([more.textContent, more.getAttribute('aria-expanded')], ['Show less', 'true']);
  assert.equal(one(box, 'cl-mode-line-link').textContent, 'Permission modes');
  assert.equal(one(box, 'cl-mode-line-clause').textContent, PM.WORDS.more);
  more.fire('click');
  assert.equal(one(box, 'cl-mode-line-more'), more);
  assert.deepEqual([more.textContent, more.getAttribute('aria-expanded')], ['Learn more', 'false']);
  assert.equal(one(box, 'cl-mode-line-link'), undefined, 'the link goes with the description');
  assert.equal(one(box, 'cl-mode-line-close'), close, 'the × stays too');
  assert.equal(focused, 0, 'the focus is not sent to the message box');
  close.fire('click');
  assert.equal(one(form, 'cl-mode-line'), undefined);
  assert.equal(focused, 1, 'closed, back to the message box');
  assert.match(LINE_CSS, /\nbody #composer:has\(> \.cl-mode-line:focus-within\) \{\n {2}border-color: var\(--box-at-rest, var\(--at-hairline-strong\)\);\n\}\n/,
    'with the focus in the line the message box keeps its edge at rest');
});

test('Add server opens the MCP form with the focus in its Name box', () => {
  const at = EXTRAS.indexOf('        if (d.mcpAdd === true) {');
  assert.ok(at > 0, 'the dialog has Add server');
  const add = EXTRAS.slice(at, EXTRAS.indexOf('          };\n', at));
  assert.match(add, /dialog\.afterPaint = \(\) => \{ const n = dialog && dialog\.content\.querySelector\('#cl-hook-field-mcp-name'\); if \(n\) n\.focus\(\); \};\n\s*paintDialog\(\);/,
    'before the form is drawn');
  assert.match(EXTRAS, /out\.push\(text\('mcp-name', 'name', 'Name', 'text', 'example-tools'\)\);/, 'the Name box is the field keyed mcp-name');
  assert.match(EXTRAS, /const id = `cl-hook-field-\$\{spec\.key\}`;/, 'whose id is cl-hook-field-mcp-name');
  assert.match(EXTRAS, /const after = dialog\.afterPaint;\n\s*dialog\.afterPaint = null;\n\s*if \(!kept && typeof after === 'function'\) after\(\);/, 'run once the dialog is drawn');
});
