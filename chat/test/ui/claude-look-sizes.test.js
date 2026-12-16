// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three sizes and places as the Claude Code panel's new look has them, worked out from the page's own rules at the
 * usual 13px font size in a view 786px wide and 799px high:
 *   the model popup        a model's row with its line under its name 43px high, one without 26px; the popup 60% of
 *                          the view high, at least 34em and at most 44em; the list of models, "Model" at its top on a
 *                          page with no box to filter it, takes what the efforts and switches under it leave
 *                          (media/chat.css #modelMenu, media/chat.js modelTitle)
 *   an MCP call's box      its text in 12px, any other call's in .85em (media/chat.css .tool.mcp-call, chat.js)
 *   the dialogs' places    Export session and Switch to bypass permissions? in the middle of the page, near its top
 *                          in a view less than 600px high; Status, Slash commands and the others sharing the cover
 *                          near its top (media/claude-export.css, claude-extras.css, claude-extras.js)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const CSS = read('chat.css');
const PAGE = read('chat.js');

/* The declarations of the rule for exactly `sel` in `css` that starts a line, or null. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
/* The value `prop` has in the rule for `sel`, or null. */
function value(css, sel, prop) {
  const body = rule(css, sel);
  const m = body && new RegExp(`(?:^|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
}
/* A length of the rules, in px, at font size `em` in a view `vh` high: numbers, px, em, vh, + - * /, calc(), min(),
   max() and var(--vscode-chat-font-size, 13px), which is the font size. */
function px(expr, { em = 13, vh = 799 } = {}) {
  const js = String(expr)
    .replace(/var\(--vscode-chat-font-size, 13px\)/g, `${em}px`)
    .replace(/(\d*\.?\d+)em\b/g, `($1*${em})`)
    .replace(/(\d*\.?\d+)vh\b/g, `($1*${vh}/100)`)
    .replace(/(\d*\.?\d+)px\b/g, '$1')
    .replace(/\bcalc\(/g, '(')
    .replace(/\b(min|max)\(/g, 'Math.$1(');
  assert.match(js, /^(?:[\d\s.()+\-*/,]|Math\.(?:min|max))*$/, `a length the test can work out: ${expr}`);
  return Math.round(Function(`return (${js});`)() * 10) / 10;
}

/* ---------- the model popup ---------- */

test("a model's row is as high as the Claude Code panel's: 43px with its line under its name, 26px without", () => {
  const line = px(value(CSS, '#modelMenu', 'line-height'));
  assert.equal(line, 18, 'its lines 1em + 5px high');
  const described = px(value(CSS, '#modelMenu .menu-item.model-row.described', 'padding-block'));
  const under = px(value(CSS, '#modelMenu .menu-item.model-row.described .menu-desc', 'line-height'));
  assert.equal(described, 5);
  assert.equal(under, 15, 'its line 2px higher than the font');
  assert.equal(described + line + under + described, 43);
  const plain = px(value(CSS, '#modelMenu .menu-item', 'padding-block'));
  assert.equal(plain + line + plain, 26);
  assert.equal(px(value(CSS, '#modelMenu .menu-item', 'padding-block'), { em: 10 }), 4.5, 'the smaller the font, the more padding');
});

test('the popup is 60% of the view high, at least 34em, at most 44em, within the room above the box', () => {
  const max = value(CSS, '#modelMenu', 'max-height');
  assert.equal(px(max), 479.4, 'in a view 799px high');
  assert.equal(px(max, { vh: 600 }), 420, 'in a view 600px high, within the room above the box');
  assert.equal(px(max, { vh: 1200 }), 572, 'at most 44em');
  assert.equal(value(CSS, '#modelMenu', 'display'), 'flex');
  assert.equal(value(CSS, '#modelMenu', 'flex-direction'), 'column');
  assert.equal(value(CSS, '#modelMenu', 'padding'), '0');
  assert.equal(value(CSS, '#modelMenu > *', 'flex'), 'none', 'its other parts keep their height');
  assert.equal(value(CSS, '#modelMenu > .model-list', 'flex'), '0 1 auto', 'the list gives way');
  assert.equal(px(value(CSS, '#modelMenu > .model-list', 'min-height')), 78, 'at least 6em');
  assert.equal(value(CSS, '.model-list', 'max-height'), null, 'no height of its own');
});

test('the list takes what the efforts and the switches leave: 415px of a popup 479px high, "Model" at its top', () => {
  const line = 18;
  /* Effort: the line over it, 8px, its row, 4px; a switch's row 4px, the row, 4px; 5px under the last. */
  const effort = 1 + parseFloat(value(CSS, '.model-effort-box', 'padding')) + line + 4;
  assert.equal(value(CSS, '.model-effort-box', 'padding'), '8px 12px 4px');
  assert.equal(value(CSS, '#modelMenu > .model-effort-box', 'margin-top'), '0');
  assert.equal(value(CSS, '.model-switch', 'padding'), '4px 8px');
  const switches = 0 + (4 + line + 4) + px(value(CSS, '#modelMenu > .model-switch-box', 'padding-bottom'));
  assert.equal(value(CSS, '#modelMenu > .model-switch-box', 'padding-top'), '0');
  assert.equal(effort + switches, 62, 'as high as the section under the panel\'s list');
  assert.equal(px(value(CSS, '#modelMenu > .model-effort-box:has(+ .model-switch-box[hidden])', 'padding-bottom')), 9,
    'with no switch, 5px under the Effort row');
  const list = Math.round((px(value(CSS, '#modelMenu', 'max-height')) - 2 - effort - switches) * 10) / 10;
  assert.equal(list, 415.4);
  assert.equal(value(CSS, '.model-list', 'padding-block'), '4px 5px');
  assert.equal(value(CSS, '.model-menu-title', 'padding'), '4px 12px 3px', '"Model" 25px high');
  /* The first name 35px under the popup's top: its edge, the list's 4px, "Model", the row's 5px. */
  assert.equal(1 + 4 + (4 + line + 3) + 5, 35);
});

test('"Model" heads the list on a page with no box to filter it, and the list shows it again at its first row', () => {
  assert.match(PAGE, /\n {2}const modelTitle = el\('div', 'model-menu-title', 'Model'\);\n {2}const titled = \(rows\) => \(modelFilter\.hidden \? \[modelTitle, \.\.\.rows\] : rows\);/);
  assert.match(PAGE, /\n {2}if \(!modelFilter\.hidden\) modelMenu\.prepend\(modelTitle\);\n {2}function openModels\(\) \{/, 'over the filter box on a page with one');
  assert.match(PAGE, /modelList\.replaceChildren\(\.\.\.titled\(CH\.listRows\(/, "a Codex page's list");
  assert.match(PAGE, /modelList\.replaceChildren\(\.\.\.titled\(out\)\);/, "any other page's list");
  assert.doesNotMatch(PAGE, /modelMenu\.prepend\(el\('div', 'model-menu-title'/, 'no second "Model"');
  assert.match(PAGE, /const top = a === rows\[0\] \? 0 : a\.offsetTop;/, 'the first row lit scrolls the list to its top');
  assert.ok(PAGE.indexOf('const modelTitle = ') < PAGE.indexOf('function renderModelMenu() {'), 'made before the list is drawn');
});

/* ---------- an MCP call's box ---------- */

test("an MCP call's box is in 12px at the usual font size, the editor's problems' too, any other call's in .85em", () => {
  const sel = 'body .tool.mcp-call .tool-row-label,\nbody .tool.mcp-call .tool-row pre,\nbody .tool.mcp-call .tool-row code';
  const size = value(CSS, sel, 'font-size');
  assert.equal(size, 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(px(size), 12);
  assert.equal(px(size, { em: 14 }), 12.9, 'as the font size grows');
  const other = value(CSS, '.tool-row pre, .perm-detail', 'font-size');
  assert.equal(other, 'var(--small)');
  assert.match(CSS, /\n {2}--small: 0\.85em;/);
  assert.equal(value(CSS, '.tool-row pre, .perm-detail', 'font-family'), 'var(--mono)', "in the editor's font, as the panel's");
  assert.match(CSS, /\n {2}--mono: var\(--vscode-editor-font-family, monospace\);/);
});

test("a Claude Code page marks every call whose tool's name starts with mcp__, and only those", () => {
  const m = /entry\.el\.classList\.toggle\('mcp-call', NEW_LOOK && AGENT === 'Claude Code' && (\/\^mcp__\/)\.test\(String\(item\.name \|\| ''\)\)\);/.exec(PAGE);
  assert.ok(m, 'chat.js marks the row');
  const isMcp = (name) => /^mcp__/.test(String(name || ''));
  assert.ok(isMcp('mcp__claude-vscode__getDiagnostics'), "the editor's problems");
  assert.ok(isMcp('mcp__ide__getDiagnostics'), "a terminal's server for the editor");
  assert.ok(isMcp('mcp__importer__import_details'));
  assert.ok(!isMcp('Bash') && !isMcp('Read') && !isMcp('WebFetch') && !isMcp(''), 'no other call');
  const at = PAGE.indexOf("entry.el.classList.toggle('mcp-call'");
  assert.ok(at > PAGE.indexOf('entry.el.className = `tool tl state-'), 'marked after the row\'s classes are set again');
});

/* ---------- the dialogs' places ---------- */

test('Export session and Switch to bypass permissions? stand in the middle of the page, near its top in a low view', () => {
  const ex = read('claude-export.css');
  const extras = read('claude-extras.css');
  assert.equal(value(ex, '.cl-cover.cl-export-cover', 'align-items'), 'center');
  assert.equal(value(extras, '.cl-cover.cl-switch-cover', 'align-items'), 'center');
  assert.match(ex, /\n@media \(max-height: 599px\) \{\n {2}\.cl-cover\.cl-export-cover \{\n {4}align-items: flex-start;\n {2}\}\n\}/);
  assert.match(extras, /\n@media \(max-height: 599px\) \{\n {2}\.cl-cover\.cl-switch-cover \{\n {4}align-items: flex-start;\n {2}\}\n\}/);
  assert.equal(value(extras, '.cl-cover', 'align-items'), 'flex-start', 'the cover the others share keeps them near the top');
});

test('the dialogs ending in no answers keep the shared cover; the bypass question has its own', () => {
  assert.match(read('claude-slash-dialog.js'), /const cover = el\('div', 'cl-cover'\);/, 'Slash commands');
  assert.match(read('context-usage.js'), /const cover = el\('div', 'cl-cover cu-cover'\);/, 'Context usage');
  assert.match(read('claude-chrome.js'), /const cover = el\('div', 'cl-cover'\);/, 'Claude in Chrome');
  const extras = read('claude-extras.js');
  assert.match(extras, /function openDialog\(kind, page, m = \{\}\) \{[\s\S]{0,400}const cover = el\('div', 'cl-cover'\);/, 'Status and the others');
  assert.match(extras, /const cover = el\('div', 'cl-cover cl-switch-cover'\);\n {6}const box = el\('div', 'cl-dialog-box cl-switch-box'\);/);
});

/* A document just large enough for the part to open the question on. */
function makeDocument() {
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    all(match, out = []) { for (const c of this.childNodes) { if (match(c)) out.push(c); c.all(match, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener() {},
    removeEventListener() {},
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

test('Switch to bypass permissions? opens on its own cover, over the whole page', () => {
  const was = global.document;
  const doc = makeDocument();
  global.document = doc;
  try {
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const icon = (name) => el('i', `codicon codicon-${name}`);
    const tools = el('div');
    const spacer = el('span', 'spacer');
    tools.append(spacer, el('button', 'tool-btn'));
    const dock = el('div');
    const form = el('form');
    dock.append(form);
    doc.body.append(dock);
    doc.body.dataset.cwd = '/w';
    const modelBtn = el('button');
    const cl = X.create({ api: { postMessage() {} }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn, now: () => 0,
      mode: () => 'acceptEdits', openLink() {}, notice() {} });
    cl.onMessage({ type: 'claudeAuto', auto: { bypassSwitch: { pauseDays: 7, choices: [
      { id: 'auto', label: 'Switch to auto mode', mode: 'auto' },
      { id: 'stay', label: 'Stay in accept edits mode' },
      { id: 'bypass_now', label: 'Use bypass permissions for 7 days', mode: 'bypassPermissions' },
    ] } } });
    assert.equal(cl.askBypassSwitch(false), true, 'the question asked');
    const cover = doc.body.childNodes.find((n) => n.classList.contains('cl-cover'));
    assert.ok(cover, 'over the page');
    assert.deepEqual(cover.className.split(' '), ['cl-cover', 'cl-switch-cover']);
    assert.equal(cover.childNodes[0].getAttribute('aria-label'), 'Switch to bypass permissions?');
  } finally {
    global.document = was;
  }
});
