// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's page where Codex's own page differs from the other agents' pages (media/codex-chrome.js,
 * media/codex-chrome.css, media/codex-messages.css):
 *   the toolbar      no button for the folder's other conversations; Esc on a running turn arms the stop button
 *                    first and stops the turn on a second press within two seconds, as Codex's composer does
 *   the hovers       the header's buttons, the approval mode and the model in Codex's tooltip: its look, centred 2px
 *                    under the control or over it where the page has no room under it, the model's key a badge
 *                    after its words
 *   your messages    their words on Codex's relaxed lines, the time right above the bubble, one arrow on Show more
 * A page of elements enough for codex-chrome.js create() drives the parts that are wired on the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'codex-chrome.css');
const MSG_CSS = read('media', 'codex-messages.css');
const ruleIn = (css, sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };
const rule = (sel) => ruleIn(CSS, sel);

/* ---- a page of elements enough for create() ---- */

function matchOne(e, sel) {
  /* An attribute's value, as the page asks for an element's role. */
  const attr = /^\[([\w-]+)="([^"]*)"\]$/.exec(sel.trim());
  if (attr) return e.nodeType === 1 && e.getAttribute(attr[1]) === attr[2];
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
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get childElementCount() { return this.children.filter((c) => c.nodeType === 1).length; }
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

function page({ head = { status: 'idle', contextWindow: 10000, contextUsed: 1000 }, items = [], innerHeight = 800 } = {}) {
  const doc = { listeners: {}, activeElement: null, keys: false };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  const win = { listeners: {}, innerWidth: 1000, innerHeight, setTimeout: () => 0, clearTimeout() {} };
  win.addEventListener = (type, fn) => { (win.listeners[type] = win.listeners[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const middle = mk('div', 'middle');
  const menu = mk('div', 'menu');
  menu.hidden = true;
  const form = mk('form', 'form');
  const mode = mk('select', 'mode');
  const attach = mk('button', 'attach');
  const model = mk('button', 'model');
  const input = mk('textarea', 'input');
  const stop = mk('button', 'stop', 'send-btn');
  stop.hidden = true;
  form.append(attach, mode, model, input, stop);
  doc.body.append(middle, menu, form);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const sent = [];
  const later = [];
  /* `answered`: the requests the page has answered, the host not having said yet that they are over (chat.js);
     `busy`: whether a turn runs (chat.js running()). */
  const state = { head, items, answered: [], busy: false };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = (fn, ms) => { later.push([fn, ms]); return later.length; };
  global.clearTimeout = (id) => { if (later[id - 1]) later[id - 1][0] = () => {}; };
  const chrome = CH.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({}),
    items: () => state.items, answered: (it) => state.answered.includes(it), busy: () => state.busy, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {}, markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  const tips = () => doc.body.children.filter((c) => c.nodeType === 1 && c.classList.contains('cx-tip'));
  /* The hover of `target` once its moment under the pointer is up. */
  const hover = (target) => { target.fire('mouseenter'); later.filter(([, ms]) => ms === 300).pop()[0](); return tips().pop(); };
  /* A key pressed on the page: each of its listeners in turn, until one stops it. */
  const key = (k, more = {}) => {
    const ev = { type: 'keydown', key: k, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() { this.stopped = true; }, ...more };
    for (const fn of doc.listeners.keydown || []) { fn(ev); if (ev.stopped) break; }
    return ev;
  };
  /* A turn running or not, the stop button shown as chat.js shows it then: while it runs with the box empty. */
  const run = (on, { typed = false } = {}) => { state.busy = on; stop.hidden = !on || typed; };
  return { doc, win, chrome, sent, later, state, mode, model, stop, menu, input, form, hear, tips, hover, key, run, restore, el };
}
const withPage = (opts, fn) => { const p = page(opts); try { return fn(p); } finally { p.restore(); } };

/* ---- the empty page and the toolbar ---- */

test('a Codex page\'s toolbar has no button for the folder\'s other conversations', () => {
  assert.match(rule('body.cx-chrome #tools #historyBtn'), /display: none;/, 'the header\'s history button is that list');
});

/* ---- the hovers ---- */

test('the hovers of Codex\'s controls are in its tooltip\'s look: 16px round, 5px by 12px, 12px words on 18px lines, centred', () => {
  const box = rule('.cx-tip.cx-tip-codex');
  assert.match(box, /max-width: min\(320px, calc\(100vw - 16px\)\);/);
  assert.match(box, /padding: 5px 12px;/);
  assert.match(box, /border: 1px solid color-mix\(in oklab, var\(--vscode-foreground\) 5%, transparent\);/);
  assert.match(box, /border-radius: 16px;/);
  assert.match(box, /background: var\(--vscode-dropdown-background,/);
  assert.match(box, /box-shadow: 0 8px 18px rgb\(15 23 42 \/ 20%\);/);
  assert.match(box, /line-height: 18px;\n\s*text-align: center;/);
  assert.ok(CSS.indexOf('.cx-tip.cx-tip-codex {') < CSS.indexOf('.cx-tip.cx-tip-centre {'), 'IDE context\'s closer lines come after it and win');
  assert.match(rule('.cx-tip-codex .cx-tip-key.cx-tip-key-tooltip'), /height: 18px;\n\s*margin-inline-end: -7px;\n\s*border-radius: 10px;\n\s*background: color-mix\(in srgb, var\(--vscode-foreground\) 25%, transparent\);\n\s*font-size: 12px;/);
  assert.match(rule('.cx-tip-codex .cx-tip-key'), /height: 16px;\n\s*padding: 0 6px;\n\s*border: 0;\n\s*border-radius: 8px;/, '/ide drawn as Codex\'s button badge');
  assert.match(rule('.cx-tip-codex .cx-tip-row'), /display: flex;\n\s*align-items: center;\n\s*justify-content: center;\n\s*gap: 8px;/);
});

test('a header button\'s hover is centred 2px under it, and over it where the page has no room under it', () => {
  assert.equal(CH.TIP_GAP_MENU, 2);
  withPage({}, (p) => {
    const btn = p.doc.body.querySelector('.cx-recent');
    const box = p.hover(btn);
    assert.equal(box.className, 'cx-tip cx-tip-codex');
    assert.equal(box.textContent, 'Chat history');
    /* The button is at [100, 400] 120 by 22; the box 160 by 40. */
    assert.equal(box.style.left, `${100 + 60 - 80}px`, 'its middle under the button\'s');
    assert.equal(box.style.top, `${422 + 2}px`, '2px under it');
    assert.equal(box.dataset.side, 'bottom');
  });
  withPage({ innerHeight: 450 }, (p) => {
    const box = p.hover(p.doc.body.querySelector('.cx-recent'));
    assert.equal(box.style.top, `${400 - 2 - 40}px`, 'over it, 2px from it');
    assert.equal(box.dataset.side, 'top');
  });
});

test('the approval mode\'s and the model\'s hovers are Codex\'s: centred 2px from them, the model\'s key a badge after its words', () => withPage({}, (p) => {
  const modeBtn = p.doc.body.querySelector('.cx-mode');
  const box = p.hover(modeBtn);
  assert.equal(box.className, 'cx-tip cx-tip-codex');
  assert.equal(box.textContent, 'Change permissions');
  assert.equal(box.style.top, `${422 + 2}px`);
  assert.equal(box.style.left, `${100 + 60 - 80}px`);
  p.hear({ type: 'models', models: [] });
  const tip = p.hover(p.model);
  const line = tip.children[0];
  assert.equal(line.className, 'cx-tip-main cx-tip-row');
  assert.deepEqual(line.children.map((c) => (c.nodeType === 1 ? `${c.className}:${c.textContent}` : c.textContent)), ['Select effort', 'cx-tip-key cx-tip-key-tooltip:Ctrl+Shift+M']);
  assert.equal(tip.children.length, 1, 'one line, the key in it');
}));

test('the words a click on the meter says keep the look of the meter\'s own box', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /showTip\(target, \[text\], \{ plus: true \}\);/);
  assert.match(own, /tipBox = el\('div', `cx-tip\$\{opts\.plus \? '' : ' cx-tip-codex'\}\$\{opts\.centre \? ' cx-tip-centre' : ''\}`\);/);
});

/* ---- Esc on a running turn ---- */

test('escapeStep: the first Esc on a running turn arms the stop, a second stops it, a held key does not', () => {
  assert.equal(CH.STOP_ARM_MS, 2000);
  const run = { key: 'Escape', running: true };
  assert.equal(CH.escapeStep(run), 'arm');
  assert.equal(CH.escapeStep({ ...run, armed: true }), 'stop');
  assert.equal(CH.escapeStep({ ...run, armed: true, repeat: true }), 'hold');
  assert.equal(CH.escapeStep({ ...run, repeat: true }), 'hold', 'a held key neither arms nor stops it, as Codex\'s composer leaves it alone');
  for (const off of [{ running: false }, { open: true }, { stops: false }, { composing: true }, { key: 'Enter' }]) {
    assert.equal(CH.escapeStep({ ...run, ...off }), '', JSON.stringify(off));
  }
  assert.equal(CH.escapeStep({ ...run, mods: true }), 'hold', 'one with a modifier is taken and does nothing, as Codex\'s composer leaves it alone');
  assert.equal(CH.escapeStep({ ...run, mods: true, stops: false }), '', 'with escapeStops off it is the page\'s, as before');
  /* While an approval the page answered waits for the host to say it is over, Esc is taken and does nothing. */
  assert.equal(CH.escapeStep({ ...run, settling: true }), 'hold');
  assert.equal(CH.escapeStep({ ...run, settling: true, armed: true }), 'hold', 'it does not stop an armed turn either');
  assert.equal(CH.escapeStep({ ...run, settling: true, open: true }), '', 'a list or box open over the page takes Esc first');
  assert.equal(CH.escapeStep({ ...run, settling: true, key: 'Enter' }), '');
});

test('on the page Esc arms the stop button for two seconds, shown as "Esc", and lets the second press through', () => withPage({}, (p) => {
  assert.equal(p.key('Escape').defaultPrevented, false, 'nothing to stop while no turn runs');
  p.run(true);
  const first = p.key('Escape');
  assert.equal(first.defaultPrevented, true);
  assert.equal(first.stopped, true, 'chat.js does not stop the turn on it');
  assert.ok(p.stop.classList.contains('cx-stop-armed'));
  assert.equal(p.later[p.later.length - 1][1], 2000);
  const held = p.key('Escape', { repeat: true });
  assert.equal(held.stopped, true, 'a held key is taken and does nothing');
  const second = p.key('Escape');
  assert.equal(second.stopped, false, 'chat.js stops the turn on the second');
  assert.equal(p.stop.classList.contains('cx-stop-armed'), false);
  p.key('Escape');
  assert.ok(p.stop.classList.contains('cx-stop-armed'));
  p.later[p.later.length - 1][0]();
  assert.equal(p.stop.classList.contains('cx-stop-armed'), false, 'two seconds later it is no longer armed');
  p.key('Escape');
  p.stop.click();
  assert.equal(p.stop.classList.contains('cx-stop-armed'), false, 'a click on it stops the turn and ends the arming');
  assert.match(rule('body.cx-chrome #stop.cx-stop-armed .stop-mark'), /display: none;/);
  assert.match(rule('body.cx-chrome #stop.cx-stop-armed::after'), /content: "Esc";\n\s*font-size: 12px;/);
}));

test('Esc on a running turn still arms the stop and lets the second press through while words in the box hide the stop button, as on Codex\'s own page', () => withPage({}, (p) => {
  p.run(true, { typed: true });
  const first = p.key('Escape');
  assert.equal(first.stopped, true, 'the first press is taken, chat.js not stopping the turn on it');
  assert.ok(p.stop.classList.contains('cx-stop-armed'), 'armed, though the stop button does not show');
  assert.equal(p.key('Escape').stopped, false, 'chat.js stops the turn on the second');
  p.run(false);
  const idle = p.key('Escape');
  assert.equal(idle.defaultPrevented || idle.stopped, false, 'nothing to arm once no turn runs');
  assert.match(read('media', 'chat.js'), /window\.CodexChrome\.create\(\{[^\n]*\n[^\n]*, busy: \(\) => running\(\),/, 'chat.js tells the chrome whether a turn runs');
}));

test('Esc pressed right after an approval is answered on the page does nothing, then arms the stop once the host says it is over, as on Codex\'s own page', () => withPage({}, (p) => {
  p.run(true);
  const asked = { kind: 'permission', turn: 1 };
  p.state.items = [asked];
  assert.equal(p.key('Escape').stopped, false, 'while it waits, Esc is the request\'s, left to chat.js');
  assert.equal(p.stop.classList.contains('cx-stop-armed'), false);
  p.state.answered = [asked];
  for (const n of [1, 2, 3]) {
    const next = p.key('Escape');
    assert.equal(next.stopped, true, `answered here, the host not having said yet that it is over, Esc ${n} does not go on to chat.js, which would stop the turn`);
    assert.equal(next.defaultPrevented, true);
    assert.equal(p.stop.classList.contains('cx-stop-armed'), false, `and Esc ${n} arms nothing`);
  }
  p.state.items = [{ ...asked, decision: 'deny' }];
  p.state.answered = [];
  assert.equal(p.key('Escape').stopped, true, 'once the host has said it is over, Esc arms the stop button, as on any running turn');
  assert.ok(p.stop.classList.contains('cx-stop-armed'));
  assert.equal(p.key('Escape').stopped, false, 'and a second press within two seconds stops the turn');
  /* A question answered here is not an approval, and a question is no reason to leave Esc alone: from the message box
     it arms the stop, as on Codex's page. */
  p.later[p.later.length - 1][0]();
  const question = { kind: 'question', turn: 1 };
  p.state.items = [question];
  p.state.answered = [question];
  assert.equal(p.key('Escape').stopped, true, 'with a question answered here Esc arms the stop, not going on to chat.js');
  assert.ok(p.stop.classList.contains('cx-stop-armed'));
}));

test('chat.js tells a Codex page\'s chrome which requests it has answered, by the card it marked sent', () => {
  const page = read('media', 'chat.js');
  assert.match(page, /window\.CodexChrome\.create\(\{[^\n]*\n\s*items: \(\) => ordered\.map\(\(e\) => e\.item\), answered: \(it\) => !!it && !!\(nodes\.get\(it\.id\) \|\| \{\}\)\.sent,/);
  assert.match(page, /function answer\(entry, decision, opts\) \{\n\s*if \(entry\.approvalCard\) \{ answerApproval\(entry, decision\); return; \}\n\s*entry\.sent = true;/, 'answer() marks the card sent before it tells the host');
});

test('Esc arms nothing while something else is for it to close, a request waits, or escapeStops is off', () => {
  withPage({}, (p) => {
    p.run(true);
    p.menu.hidden = false;
    assert.equal(p.key('Escape').stopped, false, 'the slash or @ list');
    assert.equal(p.stop.classList.contains('cx-stop-armed'), false);
    p.menu.hidden = true;
    p.state.items = [{ kind: 'permission', turn: 1 }];
    assert.equal(p.key('Escape').stopped, false, 'a request waiting for its answer');
    p.state.items = [{ kind: 'permission', turn: 1, decision: 'approve' }];
    assert.equal(p.key('Escape').stopped, true, 'an answered one does not count');
  });
  withPage({}, (p) => {
    p.run(true);
    p.hear({ type: 'composer', escapeStops: false });
    assert.equal(p.key('Escape').stopped, false, 'agentTower.chat.escapeStops off');
    const dialog = p.el('div', '');
    dialog.setAttribute('role', 'dialog');
    p.hear({ type: 'composer', escapeStops: true });
    const inBox = p.el('button', 'x');
    dialog.append(inBox);
    p.doc.body.append(dialog);
    p.doc.activeElement = inBox;
    assert.equal(p.key('Escape').stopped, false, 'the focus in a dialog');
  });
});

/* ---- your messages ---- */

test('a Codex message\'s words are on the lines and its time at the start of its first line as on the other pages, and Show more has no arrow', () => {
  for (const sel of ['body[data-agent="Codex"] .msg.user:not(.queued-msg) .bubble', 'body[data-agent="Codex"] .msg.user:not(.queued-msg) > .meta']) {
    assert.ok(!MSG_CSS.includes(`${sel} {`), `no rule of its own: ${sel}`);
  }
  assert.equal(/\.fold-(more|less)::after/.test(MSG_CSS), false);
  /* The fold counts lines in the bubble's own line height, so the cut stays after the set number of lines. */
  assert.match(read('media', 'chat.js'), /line: parseFloat\(getComputedStyle\(entry\.body\)\.lineHeight\) \|\| 19\.5/);
});
