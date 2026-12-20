// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page draws the same icons as Codex's own page, with the same SVG paths and viewBoxes:
 *
 *   the approval mode's menu   each mode has the icon of Codex's permissions dropdown (a hand for Ask for approval, a
 *                              shield with a prompt in it for Approve for me, a shield with an exclamation mark for
 *                              Full access, a gear for Custom and for a named profile). The icon is 18px and 5px
 *                              before the words, at 75% opacity until its row is under the pointer or has the focus
 *                              (media/codex-chrome.js approvalRows and its menu, media/codex-chrome.css)
 *   the change card            a 24px square with a plus over a minus in it; Undo has an arrow turning back to the
 *                              left and Reapply two arrows going round, both 14px (media/codex-timeline.css, drawn
 *                              over the codicons the card is made with)
 *   a hook's feedback          a 16px hook before Hook feedback (media/codex-timeline.js ANCHOR_SVG)
 *
 * The file also tests the message box's placeholder, which asks to tag an agent only while the background agents
 * panel shows one. Once a sub-agent is stopped (Stop all) the panel leaves it out, and the placeholder goes back to the
 * idle words every page uses (media/codex-chrome.js agentsShown, which reads a stopped sub-agent the way the panel does
 * through media/codex-agents.js cutShort; media/chat.js uses Codex's words only while agentsShown is true).
 *
 * Each icon is checked against Codex's viewBox, the number of its paths and a digest of their data
 * (test/vscode/chat/lib/cx-icons.js, which the window steps also use to check the page).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const AG = require('../../media/codex-agents.js');
const vm = require('../../src/ui/view-model.js');
const { OFFICIAL, MODE_KEYS: MODE_OF, drawing, digest, maskSvg, against } = require('../../../test/vscode/chat/lib/cx-icons.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');
const TL = read('media', 'codex-timeline.css');
const TLJS = read('media', 'codex-timeline.js');
const PAGE = chatText.script();

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.ok(d.paths.every(([p]) => typeof p === 'string' && p.length > 20), `${what}: no path is empty or a stub of 20 characters or fewer`);
  assert.equal(digest(d.paths), want.digest, `${what}: the same paths as Codex's page`);
  assert.equal(against(svg, key).same, true);
  return d;
}

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}

/* ---- a page of elements enough for create() ---- */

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

function page({ items = [] } = {}) {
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
  const plan = mk('button', 'planToggle');
  plan.append(mk('i', '', 'codicon codicon-checklist'), mk('span', ''));
  const ide = mk('button', 'ideCtx');
  const input = mk('textarea', 'input');
  form.append(attach, mode, plan, ide, input);
  doc.body.append(middle, form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const state = { caps: { compact: true }, head: { status: 'idle', contextWindow: 10000, contextUsed: 1000 }, items, hostCommands: [], effort: 'medium' };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = () => 0;
  global.clearTimeout = () => {};
  const chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => state.caps,
    items: () => state.items, effort: () => state.effort, hostCommands: () => state.hostCommands, closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  const pops = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-pop'));
  return { doc, chrome, state, mode, hear, pops, restore, el };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

/* ---- the approval mode's menu ---- */

const MODES = [
  { value: 'ask', name: 'Ask for approval', description: 'Always ask to edit external files and use the internet' },
  { value: 'auto-review', name: 'Approve for me', description: 'Only ask for actions detected as potentially unsafe' },
  { value: 'full-access', name: 'Full access', description: 'Unrestricted access to the internet and any file on your computer' },
  { value: 'custom', name: 'Custom (config.toml)' },
  { value: 'profile:team', name: 'team', kind: 'profile' },
];
const MODE_KEYS = { ...MODE_OF, 'profile:team': 'profile' };

test('each approval mode has the icon Codex\'s permissions dropdown draws for it, 18px', () => {
  const rows = CH.approvalRows(MODES, 'ask');
  assert.deepEqual(rows.map((r) => r.value), MODES.map((m) => m.value));
  for (const r of rows) {
    const d = isOfficial(r.mark, MODE_KEYS[r.value], r.value);
    assert.deepEqual([d.width, d.height], ['18', '18'], `${r.value}: 18px`);
    assert.match(r.mark, /^<svg [^>]*aria-hidden="true"/, `${r.value}: hidden from a screen reader`);
    assert.ok(drawing(r.mark).paths.length && !/stroke=/.test(r.mark), `${r.value}: filled, as Codex's`);
  }
  assert.equal(CH.approvalRows([{ value: 'other', name: 'Other' }], '')[0].mark, '', 'a mode Codex has no icon for gets no drawn icon, so its row keeps the fallback codicon');
});

test('the opened menu draws each row\'s icon in place of a codicon, before its words', () => withPage({}, (p) => {
  for (const m of MODES.slice(0, 4)) { const o = p.el('option'); o.value = m.value; o.textContent = m.name; o.title = m.description || ''; p.mode.append(o); }
  p.mode.value = 'ask';
  p.hear({ type: 'options', options: [{ id: 'mode', value: 'ask', values: MODES.slice(0, 4).map((m) => ({ value: m.value })) }] });
  p.chrome.paint();
  p.doc.body.querySelector('.cx-mode').click();
  const menu = p.pops()[0];
  assert.ok(menu && menu.classList.contains('cx-modes'), 'the approval mode\'s menu is open');
  const items = menu.querySelectorAll('.cx-pop-item');
  assert.equal(items.length, 4);
  items.forEach((b, i) => {
    const first = b.firstElementChild;
    assert.equal(first.className, 'cx-pop-mark', `${MODES[i].value}: the drawn icon first`);
    isOfficial(first.innerHTML, MODE_KEYS[MODES[i].value], `${MODES[i].value} in the menu`);
    assert.equal(b.querySelectorAll('.codicon').length, 0, `${MODES[i].value}: no codicon in its place`);
    assert.equal(b.children[1].className, 'cx-pop-words');
  });
  assert.ok(items[0].querySelector('.cx-pop-tick'), 'the mode in use keeps Codex\'s check at the right (codex-panel-cx101icon2.test.js)');
}));

test('codex-chrome.css: a row\'s icon is 18px and 5px before the words, at 75% opacity until the row is under the pointer or has the focus, and sits where Codex\'s does', () => {
  const MENU = '.cx-pop.cx-modes';
  const mark = rule(CHROME, `${MENU} .cx-pop-mark`);
  assert.ok(mark, 'a rule for the icon in the approval mode menu');
  assert.equal(value(mark, 'width'), '18px');
  assert.equal(value(mark, 'height'), '18px');
  assert.equal(value(mark, 'opacity'), '0.75');
  assert.equal(value(mark, 'flex'), 'none');
  assert.equal(value(mark, 'margin-left'), '-1px', '11px in from the menu\'s edge, as Codex\'s');
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-mark svg`), 'display'), 'block');
  const lit = rule(CHROME, `${MENU} .cx-pop-item:hover:not(:disabled) .cx-pop-mark, ${MENU} .cx-pop-item:focus-visible .cx-pop-mark`);
  assert.equal(value(lit, 'opacity'), '1');
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-item`), 'gap'), '5px', 'the words 5px after the icon');
});

/* ---- the change card ---- */

const CARD = 'body.cx-tl #log .changes-card';

test('the change card\'s icon is Codex\'s square with a plus over a minus, 24px, in the card icon\'s colour', () => {
  const before = rule(TL, `${CARD} .changes-icon .codicon-diff::before`);
  assert.ok(before, 'a rule drawing over the card\'s codicon');
  assert.equal(value(before, 'content'), "''", 'the codicon\'s glyph is removed');
  assert.equal(value(before, 'display'), 'block');
  assert.equal(value(before, 'width'), '24px');
  assert.equal(value(before, 'height'), '24px');
  assert.equal(value(before, 'background-color'), 'currentColor', 'in the icon\'s colour (the words\' at 65%)');
  isOfficial(maskSvg(value(before, 'mask')), 'changes', 'the card\'s icon');
  isOfficial(maskSvg(value(before, '-webkit-mask')), 'changes', 'the card\'s icon (-webkit-mask)');
  assert.match(value(before, 'mask'), /\) center \/ 24px 24px no-repeat$/);
});

test('Undo\'s arrow turns back to the left and Reapply\'s two arrows go round, both 14px, as on Codex\'s card', () => {
  for (const [glyph, key] of [['discard', 'undo'], ['sync', 'reapply']]) {
    const before = rule(TL, `${CARD} .changes-undo .codicon-${glyph}::before`);
    assert.ok(before, `a rule drawing over ${glyph}`);
    assert.equal(value(before, 'content'), "''");
    assert.equal(value(before, 'display'), 'block');
    assert.equal(value(before, 'width'), '14px');
    assert.equal(value(before, 'height'), '14px');
    assert.equal(value(before, 'background-color'), 'currentColor');
    isOfficial(maskSvg(value(before, 'mask')), key, `${key}'s arrow`);
    isOfficial(maskSvg(value(before, '-webkit-mask')), key, `${key}'s arrow (-webkit-mask)`);
  }
  isOfficial(maskSvg(value(rule(TL, `${CARD} .changes-undo .codicon-loading::before`), 'mask')), 'spinner', 'the spinner while a press of Undo or Reapply is under way (codex-panel-cx101timeline.test.js)');
});

/* ---- a hook's feedback ---- */

test('the icon before Hook feedback is Codex\'s hook, 16px', () => {
  const m = /const ANCHOR_SVG = ((?:'[^']*'(?:\s*\+\s*)?)+);/.exec(TLJS);
  assert.ok(m, 'ANCHOR_SVG');
  const svg = Function(`return ${m[1]};`)();
  const d = isOfficial(svg, 'hook', 'Hook feedback\'s icon');
  assert.deepEqual([d.width, d.height], ['16', '16']);
  assert.ok(!/stroke=/.test(svg), 'filled, as Codex\'s');
});

/* ---- the placeholder after Stop all ---- */

const CHILD = '01a2bbbb-0000-7000-8000-0000000000c7';
const TURN = 'turn-bgask-1';
const SPAWN = [
  { type: 'userMessage', text: 'Start a sub-agent that sleeps for 40 seconds, then says done.' },
  { type: 'turnStart', turnId: TURN, modelId: 'codex/gpt-test', effort: 'medium' },
  { type: 'toolCall', id: 'collab-bg', name: 'task', input: { description: 'Sleep for 40 seconds, then say done.', prompt: 'Sleep for 40 seconds, then say done.' } },
  { type: 'subagent', childId: CHILD, title: 'Sleep for 40 seconds, then say done.', status: 'running', toolId: 'collab-bg' },
  { type: 'toolResult', id: 'collab-bg', content: CHILD, isError: false },
  { type: 'subagent', childId: CHILD, title: 'Sleep task', status: 'running' },
  { type: 'text', delta: 'A sub-agent is sleeping.' },
  { type: 'turnEnd', turnId: TURN, reason: 'endTurn' },
];
const STOPPED = { type: 'subagent', childId: CHILD, title: 'Sleep task', status: 'stopped', noLine: true };
const AGAIN = { type: 'subagent', childId: CHILD, title: 'Sleep task', status: 'running', noLine: true };
/* Folds the engine's events into the log items the page draws, the same way the window steps do. */
function itemsOf(events) {
  const now = Date.now();
  const s = vm.reduceAll(events.map((e, i) => ({ ...e, at: now - 60000 + i * 1000 })), vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), now);
  return vm.toView(s).items;
}
const shownBy = (items, status) => AG.panelOf([{ id: CHILD, name: 'Hume', status }], items, true);

test('after Stop all the message box stops asking to tag an agent, because the panel shows none', () => withPage({}, (p) => {
  const before = itemsOf(SPAWN);
  assert.equal(shownBy(before, 'active').rows.length, 1, 'the panel lists the sub-agent the turn started');
  assert.equal(CH.agentsShown(before), true);
  p.state.items = before;
  assert.equal(p.chrome.placeholder({ started: true, plan: false }), 'Ask for follow up changes or @ to tag an agent', 'while the panel shows it, the placeholder has Codex\'s words for tagging one');

  const after = itemsOf([...SPAWN, STOPPED]);
  assert.deepEqual([...AG.cutShort(after)], [CHILD], 'the log has it stopped');
  assert.equal(shownBy(after, 'done').shown, false, 'and the panel is hidden');
  assert.equal(CH.agentsShown(after), false);
  p.state.items = after;
  assert.equal(p.chrome.placeholder({ started: true, plan: false }), 'Ask for follow-up changes', 'once it shows none, Codex\'s words for a follow-up');
  assert.match(PAGE, /if \(CH\) \{\n\s*input\.placeholder = CH\.placeholder\(\{ plan: T\.planOn\(lastOptions\), started:/,
    'chat.js gives a Codex page\'s box the words of CH.placeholder, which reads agentsShown');

  const again = itemsOf([...SPAWN, STOPPED, AGAIN]);
  assert.equal(CH.agentsShown(again), true, 'a stopped sub-agent that starts running again is back in the panel');
}));

test('a stopped, interrupted or failed sub-agent of the latest turn is left out, whether on the call that started it or on a row of its own', () => {
  const user = { kind: 'user', turn: 't1' };
  for (const status of ['stopped', 'interrupted', 'failed']) {
    assert.equal(CH.agentsShown([user, { kind: 'tool', turn: 't2', child: { childId: 'sub-1', status } }]), false, `${status} on its call`);
    assert.equal(CH.agentsShown([user, { kind: 'subagent', turn: 't2', childId: 'sub-1', status }]), false, `${status} on its own row`);
  }
  assert.equal(CH.agentsShown([user, { kind: 'tool', turn: 't2', child: { childId: 'sub-1', status: 'stopped' } }, { kind: 'subagent', turn: 't2', childId: 'sub-2', status: 'running' }]), true,
    'one of two stopped, the other still shows');
  assert.equal(CH.agentsShown([user, { kind: 'tool', turn: 't2', child: { childId: 'sub-1', status: 'running' } }]), true);
});
