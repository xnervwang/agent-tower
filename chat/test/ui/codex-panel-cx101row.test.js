// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the row under a Codex page's message box that codex-panel-cx101bar.test.js does not cover, drawn like
 * Codex's composer footer and the official panel's controls (media/codex-chrome.js, media/codex-chrome.css):
 *
 *   the approval mode's button   the size of Codex's permissions button: 28px tall and round, 6px in from a 1px
 *                                clear edge, its name in 12px words, and 30px wide when it shows only its icon
 *   one line or two              the row fits on one line only while its two groups (either side of its spacer) keep
 *                                at least the official panel's 8px between them (its ROW_KEEP): with less, Codex's
 *                                own buttons give up their words on that line, and only where even that leaves less
 *                                does the row take the line under it
 *   the narrow side bar          the information, Focus view and sound buttons go into the … button's menu where the
 *                                buttons' line has no room for them beside the approval mode's 30px icon
 *                                (media/composer-fit.js); IDE context's words depend on the row's own width, with no
 *                                rule keyed to the window's width
 *   Work locally                 only its icon on a page no wider than 348px, where Codex's footer, 48px narrower
 *                                than its page, is no wider than the 300px at which Codex drops the words of its
 *                                smallest controls
 *   the context ring             followed by the share of the context window in use, as a whole percent, as the
 *                                official panel's meter shows it beside its ring
 *   the model's effort           the colour of the model's name under the pointer and while the model's menu is open,
 *                                as on a Claude Code page
 *   the placeholder              "@ to tag an agent" whenever the background agents panel would show agents, taking
 *                                the host's word on the sub-agents as the panel does
 *
 * The window steps cx-tl-plan, cx-goalpill, cx-composer-page and cx-apprmenu check the same row in a running window.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');
const OWN = read('media', 'codex-chrome.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, at the top level of `css` or indented inside an
   at-rule's body, one after the other in source order, or null when there is none. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` in the declarations `body`, the last one when it is declared more than once; null if none. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* The body of the at-rule that starts with `head`, or null. */
function atRule(css, head) {
  const i = css.indexOf(`\n${head} {\n`);
  if (i < 0) return null;
  const end = css.indexOf('\n}\n', i);
  return css.slice(i + head.length + 4, end < 0 ? css.length : end + 1);
}
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

/* Codex's permissions button as measured on its page in an editor tab (Dark 2026): 30 by 28 with only its icon at
   262 to 440 pixels wide, 111.9 by 28 with "Ask for approval" from 500, 6px of padding either side of a 1px clear
   edge; it is round and its words are 12px. */
const OFFICIAL_BUTTON = Object.freeze({ icon: [30, 28], words: [111.9, 28], radius: '9999px', size: '12px' });

/* ---- a fake page with just enough elements for codex-chrome.js create() ---- */

function matchOne(e, sel) {
  const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)(:not\(:disabled\))?$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  if (m[4] && e.disabled) return false;
  return true;
}
const matches = (e, sel) => sel.split(',').some((s) => matchOne(e, s));
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', _html: '' });
    this.style = { setProperty() {} };
  }
  get classList() {
    const set = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const put = (s) => { this.className = [...s].join(' '); };
    return { add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); put(s); }, remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); put(s); },
      toggle: (c, on) => { const s = set(); const want = on === undefined ? !s.has(c) : !!on; if (want) s.add(c); else s.delete(c); put(s); return want; },
      contains: (c) => set().has(c) };
  }
  adopt(x) { const n = typeof x === 'string' ? new Text(x) : x; if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; return n; }
  append(...xs) { for (const x of xs) if (x != null) this.children.push(this.adopt(x)); }
  appendChild(x) { this.append(x); return x; }
  prepend(...xs) { this.children.unshift(...xs.filter((x) => x != null).map((x) => this.adopt(x))); }
  insertBefore(n, ref) { const k = this.adopt(n); const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); return n; }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChildren(...xs) { for (const c of [...this.children]) c.parentNode = null; this.children = []; this.append(...xs); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  set innerHTML(h) { this.replaceChildren(); this._html = String(h); }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, more = {}) {
    const ev = { type, target: this, currentTarget: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { this.fire('click', { detail: 1 }); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return /focus-visible/.test(sel) ? !!this.ownerDocument.keys : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}

function page({ items = [], head = { status: 'idle', contextWindow: 10000, contextUsed: 1000 } } = {}) {
  const doc = { listeners: {}, activeElement: null, keys: false };
  doc.createElement = (t) => new El(t, doc);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const middle = mk('div', 'middle');
  const form = mk('form', 'form');
  const mode = mk('select', 'mode');
  const attach = mk('button', 'attach');
  const ring = mk('button', 'ring', 'ring tool-btn');
  ring.append(mk('svg', ''));
  const plan = mk('button', 'planToggle');
  plan.append(mk('i', '', 'codicon codicon-checklist'), mk('span', ''));
  const ide = mk('button', 'ideCtx');
  const input = mk('textarea', 'input');
  form.append(attach, ring, mode, plan, ide, input);
  doc.body.append(middle, form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const state = { caps: { compact: true }, head, items, hostCommands: [], effort: 'medium' };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = () => 0;
  global.clearTimeout = () => {};
  const chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => state.caps,
    items: () => state.items, effort: () => state.effort, hostCommands: () => state.hostCommands, closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  return { doc, chrome, state, ring, hear, restore, el };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

/* ---- the approval mode's button ---- */

test("codex-chrome.css: the approval mode's button has the size of Codex's permissions button: 28px tall and round, 6px in from a 1px clear edge, with 12px words", () => {
  const box = rule(CHROME, '.cx-mode');
  assert.ok(box, 'a rule for the button');
  assert.equal(value(box, 'box-sizing'), 'border-box', 'its height and width take its edge in');
  assert.equal(px(value(box, 'height')), OFFICIAL_BUTTON.icon[1], '28px tall, as Codex\'s');
  assert.equal(value(box, 'padding'), '0 6px');
  assert.equal(value(box, 'border'), '1px solid transparent');
  assert.equal(value(box, 'border-radius'), OFFICIAL_BUTTON.radius, 'round, as Codex\'s');
  assert.equal(value(box, 'font-size'), OFFICIAL_BUTTON.size, "Codex's 12px words, not the row's smaller type");
  const icon = px(value(rule(CHROME, '.cx-mode .cx-mode-mark'), 'width'));
  const across = 2 * (px(value(box, 'padding'), 1) + px(value(box, 'border')));
  assert.equal(across + icon, OFFICIAL_BUTTON.icon[0], `as its icon alone ${across + icon}px wide, as Codex's ${OFFICIAL_BUTTON.icon[0]}`);
  /* With its words, the button keeps Codex's room around them: of Codex's 111.9px, 97.9px is left for the words. */
  assert.equal(Math.round((OFFICIAL_BUTTON.words[0] - across) * 10) / 10, 97.9, 'the same room around its words as Codex\'s');
  assert.doesNotMatch(CHROME, /#tools(?:\[data-cx-icons~="mode"\])? \.cx-mode \{\n\s*padding:/, 'the same padding where its words give way');
});

/* ---- one line, or the line under it ---- */

test("codex-chrome.js: the row stays on one line with every word only while its groups keep the official panel's 8px between them, and otherwise gives up words on that line before it takes the line under it", () => {
  assert.equal(CH.ROW_KEEP, 8, "the official panel's ROW_KEEP");
  assert.match(OWN, /const rowFits = \(oneLine, keep = 0\) => \{\n\s*const spacer = keep > 0 \? row\.querySelector\(':scope > \.spacer'\) : null;\n\s*if \(spacer && spacer\.getBoundingClientRect\(\)\.width < keep - GRAIN\) return false;/,
    'the room between the groups is the row\'s spacer, which takes what the parts leave');
  assert.match(OWN, /rowLayout\(\(line, off\) => \{ markLine\(line\); mark\(off\); return rowFits\(true, line \? 0 : keep\); \}, has\);/,
    'only the one-line layout keeps the 8px: with the line under it the row is Codex\'s own');
  assert.match(OWN, /const keep = !guess && !!model && model\.dataset\.cxModelState === 'loading' \? 0 : ROW_KEEP;/,
    'the 8px, but none while the models load and the name is not known, when the loading bar gives up its room instead (codex-model-pill-first-frame.test.js)');
  /* Widths cx-tl-plan measures for a new conversation's row, with the approval mode's words in a 111.9px button like
     Codex's: 522.8px of parts on one line (a 741px row less the 218.2px between its groups), 67.9px less with IDE
     context's words given up and 81.9px less with the approval mode's, and 410.7px with the line under it.
     `lay(row, narrower)` lays out a row `row` pixels wide with the approval mode's button `narrower` pixels narrower
     than Codex's 111.9px. */
  const oneLine = (narrower, off) => 522.8 - narrower - (off.includes('ide') ? 67.9 : 0) - (off.includes('mode') ? 81.9 : 0);
  const lay = (row, narrower = 0) => CH.rowLayout((line, off) => (line ? 410.7 - narrower <= row : row - oneLine(narrower, off) >= CH.ROW_KEEP), (w) => w !== 'plan');
  assert.deepEqual(lay(521), { line: false, off: ['ide'] }, 'a page 566 pixels wide in an editor tab (a 521px row): one line, IDE context its icon');
  assert.deepEqual(lay(519), { line: false, off: ['ide'] }, 'a side bar 566 pixels wide (a 519px row): the same');
  assert.deepEqual(lay(741), { line: false, off: [] }, 'a page 786 pixels wide: one line, every word');
  assert.deepEqual(lay(530), { line: false, off: ['ide'] }, '7.2px to spare with every word: IDE context gives up its words');
  assert.deepEqual(lay(531), { line: false, off: [] }, '8.2px to spare: one line, every word');
  /* With the button 5.9px narrower (its words in the row's smaller type, with the row's padding), a 566px page has
     4.1px to spare with every word, under the 8px, so IDE context still gives up its words. */
  assert.deepEqual(lay(521, 5.9), { line: false, off: ['ide'] }, 'a narrower button does not keep every word on the 566px page');
  assert.deepEqual(lay(360), { line: true, off: ['ide', 'mode'] }, 'a row of 360px, with no room on one line for even their icons: the line under it');
});

/* ---- the narrow side bar ---- */

test("the information, Focus view and sound buttons go into the … button's menu where the buttons' line has no room for them beside the approval mode's 30px icon", () => {
  const side = px(value(rule(CSS, ':root'), '--page-side'));
  const border = 2 * px(value(rule(CSS, '#composer'), 'border'));
  const pad = 2 * px(value(rule(CSS, '#tools'), 'padding'), 1);
  const rowOf = (bar) => bar - 3 - 2 * side - border - pad;
  const gap = px(value(rule(CSS, '#tools'), 'gap'));
  const button = px(value(rule(CSS, '.tool-btn'), 'width'));
  const send = px(value(rule(CSS, '.send-btn'), 'width')) + px(value(rule(CSS, '.send-btn'), 'margin-left'));
  const parts = [button, button, 0, button, button, button, OFFICIAL_BUTTON.icon[0] + gap + send];
  const need = parts.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  assert.doesNotMatch(CHROME, /@container tools \(width < \d/, 'no rule takes them out of the row at a fixed width');
  assert.ok(rowOf(262) >= need && rowOf(289) >= need, '262 and 289 pixels wide they stay');
  assert.ok(rowOf(240) < need, `240 pixels wide they have no room (${rowOf(240)}px of ${need}px)`);
  /* There composer-fit.js puts them into the menu (the fold step), on a Codex page as on the others. */
  assert.match(read('media', 'composer-fit.js'), /const own = \(\) => OWN\.map\(\(id\) => document\.getElementById\(id\)\)\.filter\(\(e\) => e && e\.parentElement === tools\);/);
});

test("codex-chrome.css: IDE context's words depend on the row's own width, with no rule keyed to the window's width", () => {
  assert.doesNotMatch(CHROME, /@media \(max-width: 302px\)/);
  assert.doesNotMatch(CHROME, /@media[^{]*\{\n\s*body\.cx-chrome #ideCtx/);
  assert.equal(value(rule(atRule(CHROME, '@container tools (max-width: 325px)'), 'body.cx-chrome #tools #ideCtx > span:not(.codicon)'), 'display'), 'none');
});

/* ---- Work locally ---- */

test("codex-chrome.css: Work locally shows only its icon on a page no wider than 348px, where Codex's footer drops its smallest controls' words at 300px", () => {
  /* Codex's composer footer is 48px narrower than its page: 518 of 566, 298 of 346, 345 of 393. */
  assert.equal(566 - 518, 48);
  const narrow = atRule(CHROME, `@media (max-width: ${300 + 48}px)`);
  assert.ok(narrow, 'a rule for a page no wider than 348px');
  assert.equal(value(rule(narrow, '.cx-where-btn > span:not(.codicon)'), 'display'), 'none');
  assert.doesNotMatch(CHROME, /@media \(max-width: 440px\) \{\n\s*\.cx-where-btn/, 'not on a page 393 or 440 pixels wide, where Codex writes Work locally');
});

/* ---- the context ring ---- */

test('codex-chrome.js: after the context ring, the share of the context window in use as a whole percent, as the official panel\'s meter shows it', () => {
  assert.equal(CH.ringShareWords(2), '2%');
  assert.equal(CH.ringShareWords(1.4), '1%');
  assert.equal(CH.ringShareWords(0.6), '1%');
  assert.equal(CH.ringShareWords(0), '0%');
  assert.equal(CH.ringShareWords(140), '100%');
  assert.equal(CH.ringShareWords(null), '');
  assert.equal(CH.ringShareWords(undefined), '');
});

test('the ring is followed by the share while the conversation head reports one (contextPct), and by nothing while it does not', () => withPage({ head: { status: 'idle', contextPct: 1.6 } }, (p) => {
  p.chrome.paint();
  const shares = () => p.ring.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-ring-share'));
  assert.equal(shares().length, 1, 'one share');
  assert.equal(shares()[0].textContent, '2%');
  assert.equal(p.ring.children[p.ring.children.length - 1], shares()[0], 'after the ring');
  p.state.head = { status: 'idle', contextPct: 37.2 };
  p.chrome.paint();
  assert.deepEqual(shares().map((s) => s.textContent), ['37%'], 'the same one, its words again');
  p.state.head = { status: 'idle' };
  p.chrome.paint();
  assert.equal(shares().length, 0, 'none while no share is known');
}));

test('codex-chrome.css: the ring with its share is a pill with 12px text as the official panel\'s meter, 4px between them, 6px either side', () => {
  const box = rule(CHROME, 'body.cx-chrome #ring:has(> .cx-ring-share)');
  assert.ok(box, 'a rule for the ring with its share');
  assert.deepEqual(['width', 'gap', 'padding'].map((q) => value(box, q)), ['auto', '4px', '0 6px']);
  assert.equal(value(rule(CHROME, 'body.cx-chrome #ring > .cx-ring-share'), 'font-size'), '12px');
});

/* ---- the approval menu's Full access ---- */

test("codex-chrome.css: Full access uses Codex's warning colour, the theme's chart orange mixed the way Codex's page mixes it, which matches the colours read on Codex's page", () => {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  /* `color-mix(in srgb, <orange> <pct>%, <to>)` as the page works it out, rounded to whole channels. */
  const mix = (orange, pct, to) => hex(orange).map((c) => Math.round(c * pct / 100 + (to === 'white' ? 255 : 0) * (1 - pct / 100)));
  /* Each kind of theme: its body selector, VS Code's default chart orange there (the minimap's find match colour), the
     percentage and colour the rule mixes it with, and what Codex's page reads in a theme of that kind that keeps the default (its approval menu, Dark Modern, Light 2026,
     Default High Contrast, Default High Contrast Light). */
  const kinds = [
    ['body.vscode-dark', '#d18616', 50, 'white', [232, 195, 139]],
    ['body.vscode-light', '#d18616', 52, 'black', [109, 70, 11]],
    ['body.vscode-high-contrast', '#ab5a00', 50, 'white', [213, 173, 128]],
    ['body.vscode-high-contrast-light', '#0f4a85', 52, 'black', [8, 38, 69]],
  ];
  for (const [kind, orange, pct, to, official] of kinds) {
    const got = value(rule(CHROME, `${kind} .cx-pop.cx-modes .cx-pop-item.warn`), 'color');
    assert.equal(got, `color-mix(in srgb, var(--vscode-charts-orange, ${orange}) ${pct}%, ${to})`, kind);
    assert.deepEqual(mix(orange, pct, to), official, `${kind}: Codex's reading`);
  }
});

/* ---- the model's effort ---- */

test("codex-chrome.css: the effort takes the model's colour under the pointer and while the model's menu is open, as on a Claude Code page", () => {
  const hot = 'body[data-agent="Codex"] #tools .model-pill #model:is(:hover, [aria-expanded="true"]) .model-effort';
  assert.equal(value(rule(CHROME, hot), 'color'), 'inherit', "the colour of the model's name");
  assert.equal(value(rule(CHROME, 'body[data-agent="Codex"] #tools .model-pill #model .model-effort'), 'color'), 'var(--at-ink-quiet)', 'the quiet ink at rest');
  const cc = read('media', 'claude-model-pill.css');
  assert.equal(value(rule(cc, 'body:not([data-agent="Codex"]) #tools .model-pill #model:is(:hover, [aria-expanded="true"]) .model-effort'), 'color'), 'var(--cc-primary)', 'as a Claude Code page, whose model\'s name is --cc-primary');
  assert.equal(value(rule(cc, 'body:not([data-agent="Codex"]) #tools .model-pill #model'), 'color'), 'var(--cc-primary)');
  assert.ok(CHROME.indexOf(hot) > CHROME.indexOf('body[data-agent="Codex"] #tools .model-pill #model .model-effort {'), 'after the rule at rest');
});

/* ---- the placeholder ---- */

const MINE = Object.freeze({ id: 'kid', name: 'Halley', status: 'active' });
/* A log whose last turn started the sub-agent, then a row with the sub-agent's latest status. */
const logOf = (status) => [{ kind: 'user', turn: 1 }, { kind: 'tool', turn: 1, child: { childId: MINE.id, status: 'running' } }, { kind: 'subagent', turn: 1, childId: MINE.id, status }];

test("codex-chrome.js: the placeholder offers \"@ to tag an agent\" whenever the panel would show agents, taking the host's word as the panel does", () => {
  /* From the log alone, a stopped sub-agent shows no agent. */
  assert.equal(CH.agentsShown(logOf('running'), null), true);
  assert.equal(CH.agentsShown(logOf('stopped'), null), false);
  /* With the host's word: a sub-agent the host says runs again is shown, and one the host does not list is not. */
  assert.equal(CH.agentsShown(logOf('stopped'), { agents: [MINE], canStop: true }), true, 'the host says it runs again');
  assert.equal(CH.agentsShown(logOf('running'), { agents: [], canStop: false }), false, 'the host lists none');
  const agents = require('../../media/codex-agents.js');
  for (const [log, host] of [[logOf('stopped'), { agents: [MINE], canStop: true }], [logOf('running'), { agents: [], canStop: false }], [logOf('running'), { agents: [{ ...MINE, status: 'done' }], canStop: false }]]) {
    assert.equal(CH.agentsShown(log, host), agents.panelOf(host.agents, log, host.canStop).shown, 'the panel\'s own answer');
  }
  assert.deepEqual(CH.heardAgents({ type: 'codexAgents', agents: [{ id: 'a', name: ' Ada ', status: 'active' }, { id: '', name: 'x' }, { id: 'b', status: 'shutdown' }], canStop: true }),
    { agents: [{ id: 'a', name: 'Ada', status: 'active' }, { id: 'b', name: '', status: 'done' }], canStop: true }, 'read as the panel reads it');
});

test("the page keeps the host's last word on the sub-agents for its placeholder", () => withPage({ items: logOf('stopped') }, (p) => {
  const asks = () => p.chrome.placeholder({ started: true });
  assert.equal(asks(), 'Ask for follow-up changes', 'before the host says anything, the log alone: stopped');
  p.hear({ type: 'codexAgents', agents: [MINE], canStop: true });
  assert.equal(asks(), 'Ask for follow up changes or @ to tag an agent', 'the host says it runs again, as the panel shows it');
  assert.equal(CH.agentsShown(p.state.items), true, 'agentsShown(items), as chat.js calls it, agrees, by the host\'s word');
  p.hear({ type: 'codexAgents', agents: [], canStop: false });
  assert.equal(asks(), 'Ask for follow-up changes');
}));
