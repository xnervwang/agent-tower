// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's sign-in page (media/claude-signin.js) in the colours of the Claude Code panel's new look
 * (media/claude-signin.css over media/signin-page.css): the first way in in Claude's clay a shade darker with white
 * words, the quiet ink under the other ways from the foreground and the page, the focus ring in the page's accent; and
 * its keys: the heading keeps the focus while a step is drawn again, and Esc works with the focus on nothing, Back while
 * signing in and Cancel on the ways in. Codex's sign-in page keeps the shared colours. While the sign-in page covers the
 * conversation the page has no Find in session bar (media/claude-find.js), as the panel then shows its sign-in page
 * alone: Ctrl+F is VS Code's, and the host's context key for Find in Conversation (src/host/find-bar-tab.js) is off, as
 * the host part (src/host/claude-extras.js signInUp) says.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const Claude = require('../../media/claude-signin.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const SHARED = read('media', 'signin-page.css');
const OWN = read('media', 'claude-signin.css');
const PAGE = chatText.style();

const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of each rule whose selector is exactly `sel` in `css`, comments taken out. */
function rules(css, sel) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [...bare.matchAll(new RegExp(`(?:^|\\n|\\})\\s*${quote(sel)}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]);
  assert.ok(out.length, sel);
  return out;
}
const rule = (css, sel) => rules(css, sel).join('\n');
/* The value `css` gives property `prop` in a rule `sel`. */
function value(css, sel, prop) {
  const re = new RegExp(`(?:^|[;{\\s])${quote(prop)}:\\s*([^;]+);`);
  const m = rules(css, sel).map((r) => re.exec(r)).find(Boolean);
  assert.ok(m, `${sel} ${prop}`);
  return m[1].trim();
}

test("the welcome art above the heading is laid out as the Claude Code panel's new look lays out its own art", () => {
  const bare = OWN.replace(/\/\*[\s\S]*?\*\//g, '');
  const decls = (body) => Object.fromEntries(body.split(';').map((x) => /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(x)).filter(Boolean).map((m) => [m[1], m[2].replace(/\s+/g, ' ')]));
  /* The declarations of the rule for `sel` inside the at-rule `at`, or outside any at-rule when `at` is ''. */
  const inside = (at, sel) => {
    const body = at ? (() => { const i = bare.indexOf(`${at} {`); assert.ok(i >= 0, at); let depth = 0, j = bare.indexOf('{', i); const from = j + 1;
      for (; j < bare.length; j++) { if (bare[j] === '{') depth++; else if (bare[j] === '}' && --depth === 0) break; } return bare.slice(from, j); })() : bare;
    const m = new RegExp(`(?:^|\\n|\\})\\s*${quote(sel)}\\s*\\{([^}]*)\\}`).exec(body);
    assert.ok(m, `${at} ${sel}`);
    return decls(m[1]);
  };
  const box = '.cl-signin .signin-art', img = '.cl-signin .signin-art img';
  /* The rules for [data-look=new] .asciiArtContainer and its img, and the old look's img rule, which gives the picture
     its width. */
  assert.deepEqual(inside('', box), { 'container-type': 'size', 'aspect-ratio': '440 / 189', 'min-height': 'min(5.2em, 16.8vw - 5px)', margin: '0 0 8px' });
  assert.deepEqual(inside('', img), { display: 'block', width: '100%', height: '100%', 'object-fit': 'cover', 'object-position': 'bottom', 'user-select': 'none' });
  assert.deepEqual(inside('', '.cl-signin .signin-art img:not([src]), .cl-signin .signin-art img[src=""]'), { opacity: '0' }, 'nothing drawn before the page shows');
  /* In the panel's --size-limits, :where([data-size-12]) is (max-height:600px) and :where([data-size-7]) is
     (max-height:400px). */
  assert.deepEqual(inside('@media (max-height: 600px)', box), { 'aspect-ratio': '440 / 74' }, 'only a strip of it shows on a page 600px high or less');
  assert.deepEqual(inside('@media (max-height: 400px)', box), { display: 'none' }, 'no art on a page 400px high or less');
  assert.deepEqual(inside('@container (aspect-ratio > 440 / 184)', img), { '--head': 'calc(100% - 16.8cqw)', '--ground': 'calc(100% - 3.33cqw)',
    'clip-path': 'polygon(0 var(--head), 38% var(--head), 38% var(--ground), 100% var(--ground), 100% 100%, 0 100%)' }, 'the strip is clipped to the figure and the ground');
  assert.deepEqual(inside('', 'body.vscode-light .cl-signin .signin-art img, body.vscode-high-contrast-light .cl-signin .signin-art img'), { '--ground': 'calc(100% - 4.59cqw)' },
    "in a light theme the ground sits a little higher");
  assert.ok(bare.indexOf('@media (max-height: 400px)') > bare.indexOf('@media (max-height: 600px)'), 'the rule for the shorter page comes after the other, as in the panel');
});

test('the first way in on a Claude Code page is the clay of its send button a shade darker, with white words, in every theme', () => {
  const main = '.cl-signin .signin-method.main';
  assert.equal(resolve(value(OWN, main, 'background-color')), `color-mix(in srgb, var(--cc-clay, ${colour('claude-code', 'deep')}) 92%, black)`);
  assert.equal(value(OWN, main, '--signin-ink-strong'), 'white');
  assert.equal(value(OWN, main, '--signin-quiet'), 'white');
  const clay = resolve(value(PAGE, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)', '--cc-clay'));
  assert.equal(clay, colour('claude-code', 'deep'), 'the deeper orange the page\'s send button is filled with');
  assert.equal(value(PAGE, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) .send-btn', 'background'), 'var(--cc-clay)');
  /* 92% of the deeper orange and 8% black, as the panel's main card: about RGB 179, 77, 31. */
  const rgb = [1, 3, 5].map((i) => Math.round(parseInt(clay.slice(i, i + 2), 16) * 0.92));
  assert.deepEqual(rgb, [179, 77, 31]);
  /* No theme puts the clay back to the shared card's button colour; a high contrast theme frames it in its contrast
     border, and in its focus colour while the pointer is on it. */
  assert.doesNotMatch(OWN, /vscode-button-background/);
  const hc = 'body.vscode-high-contrast .cl-signin .signin-method.main, body.vscode-high-contrast-light .cl-signin .signin-method.main';
  assert.equal(value(OWN, hc, 'border-color'), 'var(--vscode-contrastBorder)');
  assert.doesNotMatch(rule(OWN, hc), /background/);
  assert.equal(value(OWN, 'body.vscode-high-contrast .cl-signin .signin-method.main:hover, body.vscode-high-contrast-light .cl-signin .signin-method.main:hover', 'border-color'), 'var(--vscode-focusBorder)');
  /* Codex's page keeps the theme's button colours. */
  assert.equal(value(SHARED, '.signin-method.main', 'background-color'), 'var(--vscode-button-background)');
});

test('pointed at, the first way in is a tenth darker, as the panel\'s, its words still white; there is no colour of its own for a press', () => {
  assert.equal(value(SHARED, '.signin-method.main', '--signin-fill-hover'), '#0000001a');
  assert.equal(value(SHARED, '.signin-method:hover', 'background-image'), 'linear-gradient(var(--signin-fill-hover) 0 0)');
  assert.doesNotMatch(rule(OWN, '.cl-signin .signin-method.main'), /fill-hover/, 'the shared tenth');
  assert.equal(value(OWN, '.cl-signin .signin-method.main:hover', '--signin-quiet'), 'white');
  assert.doesNotMatch(SHARED + OWN, /\.signin-(?:method|way)[^{]*:active/);
});

test('the focus ring on a Claude Code page is the page\'s accent, 2px wide in a high contrast theme, outside the first way in', () => {
  assert.equal(value(OWN, '.signin-root.cl-signin', '--signin-focus-outline'), '1px solid var(--at-accent, var(--vscode-focusBorder))');
  const hc = 'body.vscode-high-contrast .signin-root.cl-signin, body.vscode-high-contrast-light .signin-root.cl-signin';
  assert.equal(value(OWN, hc, '--signin-focus-outline'), '2px solid var(--at-accent, var(--vscode-focusBorder))');
  assert.match(value(PAGE, ':root', '--at-accent'), /^oklab\(from var\(--vscode-focusBorder, var\(--vscode-button-background\)\) clamp\(0\.64, l, 0\.8\) a b \/ var\(--at-accent-alpha\)\)$/);
  assert.equal(value(OWN, '.cl-signin .signin-way:focus-visible::after', 'outline'), 'var(--signin-focus-outline)');
  assert.equal(value(OWN, '.cl-signin .signin-button:focus-visible, .cl-signin .signin-link:focus-visible', 'outline'), 'var(--signin-focus-outline)');
  assert.equal(value(SHARED, '.signin-method.main .signin-way:focus-visible::after', 'outline-offset'), '2px');
});

test('the quiet ink under the other ways is the panel\'s, from the foreground and the page; a light theme holds it near .5, a high contrast theme keeps its description colour', () => {
  const sel = '.signin-root.cl-signin';
  assert.equal(value(OWN, sel, '--signin-primary-ink'), 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)');
  assert.equal(value(OWN, sel, '--signin-faded'), 'color-mix(in oklab, var(--signin-primary-ink) 80%, var(--signin-bg))');
  assert.equal(value(OWN, sel, '--signin-lift'), 'oklch(from var(--signin-bg) 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))');
  assert.equal(value(OWN, sel, '--signin-quiet'), 'rgb(from color-mix(in srgb, oklab(from var(--signin-faded) min(l, .72) a b / 1) 67%, var(--signin-lift)) r g b / 1)');
  assert.equal(value(OWN, 'body.vscode-light .signin-root.cl-signin', '--signin-primary-ink'), 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)');
  assert.equal(value(OWN, 'body.vscode-light .signin-root.cl-signin', '--signin-quiet'), 'oklab(from var(--signin-faded) clamp(.49, l, .51) a b / 1)');
  const hc = 'body.vscode-high-contrast .signin-root.cl-signin, body.vscode-high-contrast-light .signin-root.cl-signin';
  assert.equal(value(OWN, hc, '--signin-quiet'), 'var(--vscode-descriptionForeground)');
  assert.equal(value(OWN, '.cl-signin .signin-method:hover', '--signin-quiet'), 'var(--signin-primary-ink)', 'under a way the pointer is on');
  /* The lines under the ways, and Back and Cancel, are drawn in it; the shared page's is the theme's description colour. */
  assert.equal(value(SHARED, '.signin-note', 'color'), 'var(--signin-quiet)');
  assert.equal(value(SHARED, '.signin-button', 'color'), 'var(--signin-quiet)');
  assert.equal(value(SHARED, '.signin-root', '--signin-quiet'), 'var(--vscode-descriptionForeground)');
});

test('a Claude Code page loads these colours after the shared page\'s; the sidebar\'s Codex page does not', () => {
  const PANEL = read('src', 'ui', 'chat-panel.js');
  assert.ok(pageAt('signin-page.css') > 0 && pageAt('signin-page.css') < pageAt('claude-signin.css'));
  assert.doesNotMatch(SHARED, /cl-signin/);
  const sidebar = require('../../src/host/chat-sidebar');
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.ok(html.includes('.signin-root {'), 'the sidebar has the shared look');
  assert.ok(!html.includes('cl-signin'), 'and none of Claude Code\'s');
});

/* ---- the keys, on a stand-in DOM whose focus falls to the body when the element that has it leaves the page, and
   whose document may not have the focus (as while the sign-in's terminal has the keyboard): then focus() does
   nothing ---- */

class El {
  constructor(doc, tag, text) {
    this.doc = doc; this.tagName = String(tag).toUpperCase(); this.className = ''; this.children = []; this.parentNode = null;
    this.dataset = {}; this.hidden = false; this.inert = false; this.id = ''; this.attrs = {}; this.listeners = {};
    this.ownText = text == null ? '' : String(text); this.tabIndex = 0; this.type = ''; this.href = ''; this.title = '';
  }
  set textContent(t) { this.children = []; this.ownText = String(t); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(_h) { this.children = []; }
  get childNodes() { return this.children; }
  append(...n) { for (const x of n) { const c = typeof x === 'string' ? new El(this.doc, '#text', x) : x; c.remove(); c.parentNode = this; this.children.push(c); } }
  replaceChildren(...n) { for (const c of [...this.children]) c.remove(); this.append(...n); }
  remove() {
    if (!this.parentNode) return;
    if (this.doc.activeElement && this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body;
    this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
    this.parentNode = null;
  }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  focus() { if (this.doc.focused) this.doc.activeElement = this; }
  click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {}, target: this }); }
  all(t, out = []) { if (t(this)) out.push(this); for (const c of this.children) c.all(t, out); return out; }
  find(t) { return this.all(t)[0] || null; }
}
function page() {
  const doc = { activeElement: null, focused: true };
  doc.createElement = (tag) => new El(doc, tag);
  doc.createTextNode = (t) => new El(doc, '#text', t);
  doc.body = new El(doc, 'body');
  doc.activeElement = doc.body;
  const middle = new El(doc, 'div');
  const input = new El(doc, 'textarea');
  middle.append(input);
  doc.body.append(middle);
  const dialog = new El(doc, 'div');
  doc.body.append(dialog);
  const sent = [];
  const part = Claude.create({ api: { postMessage: (m) => sent.push(m) }, doc, input });
  const box = doc.body.find((n) => n.id === 'clSignIn');
  const has = (n, c) => String(n.className).split(/\s+/).includes(c);
  const logo = () => box.find((n) => has(n, 'signin-logo'));
  const button = (text) => box.find((n) => n.tagName === 'BUTTON' && n.textContent.replace(/\s+/g, ' ').trim().startsWith(text));
  /* A key pressed with the focus where the document has it: from that element up to the body, as it bubbles. */
  const press = (key, more = {}) => {
    const target = more.target || doc.activeElement || doc.body;
    let stopped = false;
    const ev = { type: 'keydown', key, target, defaultPrevented: false, repeat: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      ...more, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; } };
    for (let n = target; n && !stopped; n = n.parentNode) for (const fn of n.listeners.keydown || []) fn(ev);
    return { ev, stopped };
  };
  return { doc, part, sent, box, logo, button, press, input, middle, dialog };
}

test('signing in, the heading keeps the focus when the host says the terminal is open, though the document has lost it to that terminal', () => {
  const p = page();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  const heading = p.logo();
  assert.equal(p.doc.activeElement, heading, 'the heading has the focus on the ways in');
  p.button('Claude.ai subscription').click();
  assert.equal(p.part.state().view, 'pending');
  assert.equal(p.logo(), heading, 'the same heading over "Signing in…"');
  assert.equal(p.doc.activeElement, heading, 'with the focus');
  p.doc.focused = false;
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  assert.ok(p.box.textContent.includes('Complete the sign-in in the terminal.'));
  assert.equal(p.logo(), heading, 'the step drawn again keeps its heading');
  assert.equal(p.doc.activeElement, heading, 'and the focus stays on it');
  p.doc.focused = true;
  const { ev } = p.press('Escape');
  assert.equal(ev.defaultPrevented, true);
  assert.equal(p.part.state().view, 'start', 'Esc there is Back');
  assert.equal(p.doc.activeElement, heading, 'the heading has the focus on the ways in again');
});

test('with the focus on nothing, as after a click on an empty part of the page, Esc while signing in is Back and on the ways in Cancel', () => {
  const p = page();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  p.button('Anthropic Console').click();
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  p.doc.activeElement = p.doc.body;
  const first = p.press('Escape');
  assert.equal(first.ev.target, p.doc.body);
  assert.equal(first.ev.defaultPrevented, true, 'the page takes the key');
  assert.equal(first.stopped, true, 'and nothing under it hears it');
  assert.equal(p.part.state().view, 'start', 'Back: the ways in');
  assert.equal(p.part.state().step, 'start');
  assert.deepEqual(p.sent, [{ type: 'claudeSignIn', method: 'console' }], 'Back asks the host for nothing');
  p.doc.activeElement = p.doc.body;
  p.press('Escape');
  assert.equal(p.box.hidden, true, 'Cancel: the conversation');
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignInClose' });
  assert.equal(p.doc.activeElement, p.input, 'with the message box focused');
  const after = p.press('Escape', { target: p.input });
  assert.equal(after.ev.defaultPrevented, false, 'with the page put away Esc is the conversation\'s');
  assert.equal(p.sent.length, 1);
});

test('Esc is left alone in a dialog over the page, with a modifier, held down, while composing, or once something took it', () => {
  const p = page();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  p.button('Claude.ai subscription').click();
  for (const more of [{ target: p.dialog }, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }, { isComposing: true }, { defaultPrevented: true }]) {
    p.press('Escape', { target: p.doc.body, ...more });
    assert.equal(p.part.state().view, 'pending', JSON.stringify(Object.keys(more)));
  }
  p.press('Escape', { target: p.button('Back') });
  assert.equal(p.part.state().view, 'start', 'on the page itself it is Back');
});

/* ---- Ctrl+F while the sign-in page covers the conversation: the page has no Find in session bar then, as the Claude
   Code panel shows its sign-in page alone, and the key is VS Code's; the host's context key says so too ---- */

const ClaudeFind = require('../../media/claude-find.js');
const HomeDom = require('./home-dom');
const H = require('../../src/host/claude-extras');
const { findBarTab } = require('../../src/host/find-bar-tab');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

/* A conversation's page with its Find in session bar and its Claude Code sign-in page, on the stand-in DOM, whose
   window's keys are heard on the document first, as a listener on the window in the capture phase hears them. */
function findPage() {
  if (typeof HomeDom.El.prototype.select !== 'function') HomeDom.El.prototype.select = function select() {};
  const doc = new HomeDom.Doc();
  const said = [];
  /* Each MutationObserver made, with what it observes; deliver(node) has those that observe `node` hear a change of it,
     as the browser has them hear it after the script that made it. */
  const observers = [];
  const win = {
    navigator: { platform: 'Linux x86_64' },
    CSS: { highlights: new Map() },
    Highlight: class { constructor(...r) { this.ranges = r; } },
    StaticRange: class { constructor(o) { Object.assign(this, o); } },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; this.targets = []; observers.push(this); }
      observe(t) { if (!this.targets.includes(t)) this.targets.push(t); }
      disconnect() { this.targets = []; }
      takeRecords() { return []; }
    },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', clipPath: 'none' }),
    getSelection: () => ({ isCollapsed: true, rangeCount: 0 }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    performance: { now: () => 0 },
    addEventListener(type, fn, capture) { if (type === 'message') said.push(fn); else doc.addEventListener(type, fn, capture); },
  };
  const middle = doc.createElement('div');
  middle.id = 'middle';
  const log = doc.createElement('main');
  log.id = 'log';
  middle.append(log);
  const input = doc.createElement('textarea');
  input.id = 'input';
  doc.body.append(middle, input);
  const find = ClaudeFind.create({ log, doc, win, back: () => input.focus() });
  const sent = [];
  const signIn = Claude.create({ api: { postMessage: (m) => sent.push(m) }, doc, input });
  input.focus();
  const ctrlF = (target = doc.activeElement) => target.dispatchEvent(doc.event('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, keyCode: 70, timeStamp: 0 }));
  const hostFind = () => { for (const fn of said) fn({ data: { type: 'find' } }); };
  const deliver = (node) => { for (const o of observers.slice()) if (o.targets.includes(node)) o.fn([{ type: 'attributes', target: node, attributeName: 'hidden' }]); };
  return { doc, find, signIn, sent, input, ctrlF, hostFind, deliver, bar: () => doc.getElementById('claudeFind'), root: () => doc.getElementById('clSignIn') };
}

test('while the sign-in page covers the conversation, Ctrl+F is left to VS Code and opens no Find in session bar; before and after, the page takes it', () => {
  const p = findPage();
  assert.ok(p.find, 'the page has its bar');
  assert.equal(p.ctrlF(), false, 'the page takes the key while the conversation shows');
  assert.equal(p.find.isOpen, true);
  p.find.close();
  assert.equal(p.find.isOpen, false);
  p.signIn.onMessage({ type: 'claudeSignIn', needed: true });
  assert.equal(p.signIn.state().view, 'start');
  assert.equal(p.ctrlF(), true, 'on the sign-in page the key is not taken: VS Code gets it');
  assert.equal(p.find.isOpen, false, 'and no bar opens under the sign-in page');
  assert.equal(p.bar().hidden, true);
  assert.equal(p.ctrlF(p.doc.body), true, 'nor with the focus on nothing');
  p.hostFind();
  assert.equal(p.find.isOpen, false, 'the host\'s Find opens none either');
  p.signIn.onMessage({ type: 'claudeSignInState', state: 'pending' });
  assert.equal(p.ctrlF(), true, 'nor while signing in');
  assert.equal(p.find.isOpen, false);
  p.signIn.onMessage({ type: 'claudeSignIn', needed: false });
  assert.equal(p.signIn.state().view, 'none');
  assert.equal(p.ctrlF(), false, 'once the page goes the key is the page\'s again');
  assert.equal(p.find.isOpen, true);
});

/* The host's part of a Claude Code page whose engine reads the account from `account()`; `read()` has it read again. */
function host(account, onSignIn) {
  const vscode = createFakeVscode();
  vscode.workspace.getConfiguration = () => ({ get: (_k, d) => d, inspect: () => undefined });
  vscode.workspace.onDidChangeConfiguration = () => ({ dispose() {} });
  vscode.commands.executeCommand = async () => true;
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-find', cwd: '/w', readSessionChanges: async () => ({ files: [] }) });
  c.options = () => [{ id: 'mode', value: 'default' }];
  const listeners = new Set();
  const e = { accountInfo: () => account(), onDidChangeAccountInfo: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } };
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: () => {}, passesWords: true, env: {}, onSignIn });
  return { x, read: () => { for (const fn of [...listeners]) fn(); } };
}

test('the host says while the sign-in page covers the conversation and tells each change, and the tab\'s Find key is then VS Code\'s', () => {
  let links = [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }];
  const told = [];
  const t = host(() => ({ rows: [], links }), (on) => told.push(on));
  const tab = { panel: { inSidebar: false }, conversation: { id: 'conv-find', engine: 'claude' }, claudeExtras: t.x };
  assert.equal(t.x.signInUp(), false, 'nothing before the page is ready');
  assert.equal(findBarTab('conv-find', [tab]), true);
  t.x.onMessage({ type: 'claudeReady' });
  assert.equal(t.x.signInUp(), true, 'no sign-in found: the page shows it');
  assert.deepEqual(told, [true]);
  assert.equal(findBarTab('conv-find', [tab]), false, 'the tab in front has no Find in session bar, so Find in Conversation does not take Ctrl+F');
  t.x.onMessage({ type: 'claudeSignInClose' });
  assert.equal(t.x.signInUp(), false, 'Cancel puts it away');
  assert.deepEqual(told, [true, false]);
  assert.equal(findBarTab('conv-find', [tab]), true, 'and the bar is the tab\'s again');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth' }, at: 1 });
  assert.equal(t.x.signInUp(), true, 'a turn refused for want of a sign-in brings it back');
  links = [];
  t.read();
  t.x.onEvent({ type: 'turnEnd', reason: 'endTurn', at: 2 });
  assert.equal(t.x.signInUp(), false, 'a sign-in found and a turn that ends well take it away');
  assert.deepEqual(told, [true, false, true, false], 'each change told once');
  assert.equal(findBarTab('conv-find', [{ ...tab, claudeExtras: { signInUp: () => { throw new Error('gone'); } } }]), true, 'a part that cannot say leaves the bar');
  t.x.dispose();
  const INDEX = read('index.js');
  assert.match(INDEX, /onSignIn: \(\) => noteRename\(\),/, 'the extension reads the context key again on each change');
});

test('a Find in session bar open when the sign-in page comes over the conversation closes, leaving the keyboard on the sign-in page, and stays closed after its Cancel', () => {
  const p = findPage();
  p.ctrlF();
  assert.equal(p.find.isOpen, true, 'the bar is open over the conversation');
  p.deliver(p.root());
  assert.equal(p.find.isOpen, true, 'a change of the sign-in page that leaves it hidden leaves the bar');
  p.signIn.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  const heading = p.root().querySelector('.signin-logo');
  assert.equal(p.doc.activeElement, heading, 'the sign-in page has the keyboard');
  p.deliver(p.root());
  assert.equal(p.find.isOpen, false, 'the bar closes once the sign-in page shows');
  assert.equal(p.bar().hidden, true);
  assert.equal(p.doc.activeElement, heading, 'and the keyboard stays on the sign-in page, not back in the message box under it');
  p.find.open();
  assert.equal(p.find.isOpen, false, 'nothing opens the bar under the sign-in page');
  p.root().querySelector('.signin-button').click();
  assert.equal(p.signIn.state().view, 'none', 'Cancel shows the conversation');
  p.deliver(p.root());
  assert.equal(p.find.isOpen, false, 'with the bar still closed');
  assert.equal(p.bar().hidden, true);
  assert.equal(p.ctrlF(), false, 'and Ctrl+F opens it again');
  assert.equal(p.find.isOpen, true);
});

test('the ring before "Signing in…" on a Claude Code page is the panel\'s working mark: the page\'s edge mixed half and half with the faint light, the page\'s orange or its deeper orange in a high contrast theme', () => {
  assert.equal(resolve(value(OWN, '.signin-root.cl-signin', '--signin-working-mark')), `rgb(from color-mix(in srgb, var(--cc-edge, ${colour('claude-code', 'icon')}), var(--signin-lift)) r g b / 1)`);
  const hc = 'body.vscode-high-contrast .signin-root.cl-signin, body.vscode-high-contrast-light .signin-root.cl-signin';
  assert.equal(resolve(value(OWN, hc, '--signin-working-mark')), `var(--cc-mark, ${colour('claude-code', 'icon')})`);
  assert.equal(resolve(value(OWN, 'body.vscode-high-contrast-light .signin-root.cl-signin', '--signin-working-mark')), `var(--cc-clay, ${colour('claude-code', 'deep')})`);
  assert.ok(OWN.indexOf('body.vscode-high-contrast-light .signin-root.cl-signin {') > OWN.indexOf(hc), 'a high contrast light theme\'s after the high contrast one');
  assert.equal(value(OWN, '.cl-signin .signin-signing .signin-busy::before', 'border-color'), 'var(--signin-working-mark)');
  assert.equal(value(OWN, '.cl-signin .signin-signing .signin-busy::before', 'border-top-color'), 'transparent', 'the gap that turns');
  /* The edge: Claude's orange, its clay in a light theme, as the panel's brand edge. */
  const cc = 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)';
  assert.equal(resolve(value(PAGE, cc, '--cc-orange')), colour('claude-code', 'orange'));
  assert.equal(value(PAGE, cc, '--cc-edge'), 'var(--cc-mark)');
  assert.equal(value(PAGE, 'body.vscode-light[data-agent="Claude Code"]', '--cc-edge'), 'var(--cc-clay)');
  /* The shared ring keeps the quiet ink, for Codex's page. */
  assert.match(rule(SHARED, '.signin-busy::before'), /border:\s*1\.5px solid var\(--signin-quiet\)/);
});
