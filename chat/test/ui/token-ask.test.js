// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask for a token mode on the chat pages (src/host/token-ask.js, media/token-ask.js), in place of the notice the
 * first start showed (src/token-choice.js pageAsk): a page tells the core when it sends a message, which puts the ask
 * up on every chat page; the page draws it over its message box, like the banner of Codex's Windows sandbox setup, with
 * Learn More, Not now and Choose a Mode..., which answer it from any page. Every chat page has it, Claude Code's,
 * Codex's and OpenCode's alike, and the window tests turn it off except where they test it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fake = require('../host/fake-vscode');
const tokenAsk = require('../../src/host/token-ask');
const pageFiles = require('../../src/ui/page-files');

const CHAT = path.join(__dirname, '..', '..');
const TITLE = 'Choose which Agent Tower features run';
const DETAIL = 'Some features add text to the agent\'s context and use tokens. You can change this later from the token mode entry in the status bar.';

/* The core's ask as src/host.js hands it (core.tokenAsk), standing in for src/token-choice.js: raise() puts it up once,
   answer(pick) records what the pages answered and 'later' or 'choose' puts it away. */
function core() {
  const changed = new fake.EventEmitter();
  const c = { up: false, busy: false, raised: 0, answers: [] };
  c.ask = {
    now: () => (c.up ? { title: TITLE, detail: DETAIL, busy: c.busy } : null),
    raise: () => { c.raised++; if (c.up) return false; c.up = true; changed.fire(); return true; },
    answer: async (pick) => { c.answers.push(pick); if (pick !== 'more') { c.up = false; changed.fire(); } return pick; },
    onDidChange: changed.event,
  };
  c.change = () => changed.fire();
  return c;
}
/* A chat page of the window: what it was posted, and the page's own messages (`say`). */
function page(c, raises) {
  const heard = new fake.EventEmitter();
  const p = { posted: [], say: (m) => heard.fire(m) };
  p.stop = tokenAsk.page(c.ask, { post: (m) => p.posted.push(m), webview: { onDidReceiveMessage: heard.event }, ...(raises ? { raises } : {}) });
  p.asks = () => p.posted.filter((m) => m.type === 'tokenAsk').map((m) => m.ask);
  p.ask = () => { const a = p.asks(); return a.length ? a[a.length - 1] : undefined; };
  return p;
}
const tick = () => new Promise((r) => setImmediate(r));

test('a page\'s message puts the ask up on every page, and the pages are told at once and again when they load', async () => {
  const c = core();
  const one = page(c), two = page(c);
  assert.deepEqual([one.posted, two.posted], [[], []], 'nothing is asked as the pages open');
  one.say({ type: 'ready' });
  assert.deepEqual(one.posted, [{ type: 'tokenAsk', ask: null }], 'a page that loads is told there is nothing to ask');
  one.say({ type: 'send', text: 'hello' });
  assert.equal(c.raised, 1, 'the first message tells the core');
  const card = { title: TITLE, detail: DETAIL, busy: false };
  assert.deepEqual([one.ask(), two.ask()], [card, card], 'every page draws the card');
  two.say({ type: 'send', text: 'again' });
  assert.deepEqual([c.raised, two.asks().length], [2, 1], 'a later message raises it with the core again; the core asks nothing more, and the pages get no new ask');
  const late = page(c);
  assert.deepEqual(late.asks(), [card], 'a page that opens while it is up is told at once');
  late.say({ type: 'ready' });
  assert.deepEqual(late.asks(), [card, card], 'it is told again once it has loaded, since it may not have been listening yet');
  c.busy = true;
  c.change();
  assert.deepEqual(one.ask(), { ...card, busy: true }, 'while the list of modes is open the pages show the card as busy');
  c.busy = false;
  c.change();
  for (const s of [one, two, late]) s.stop();
});

test('the pages answer it with their buttons, and only with those three', async () => {
  const c = core();
  const one = page(c), two = page(c);
  one.say({ type: 'send', text: 'hello' });
  two.say({ type: 'tokenAskAnswer', pick: 'more' });
  await tick();
  assert.deepEqual([c.answers, one.ask() && one.ask().title], [['more'], TITLE], 'Learn More from any page answers it, and the card stays');
  one.say({ type: 'tokenAskAnswer', pick: 'trust' });
  one.say({ type: 'tokenAskAnswer' });
  one.say({ type: 'codexTrustAnswer', pick: 'later' });
  await tick();
  assert.deepEqual(c.answers, ['more'], 'an answer that is not one of its buttons is not passed on');
  one.say({ type: 'tokenAskAnswer', pick: 'later' });
  await tick();
  assert.deepEqual([c.answers, one.ask(), two.ask()], [['more', 'later'], null, null], 'Not now answers it, and every page drops the card');
  c.up = true;
  c.change();
  two.say({ type: 'tokenAskAnswer', pick: 'choose' });
  await tick();
  assert.deepEqual([c.answers.slice(-1), one.ask()], [['choose'], null], 'Choose a Mode... answers it the same way once a mode is picked, and the card goes');
  one.stop();
  c.up = true;
  c.change();
  assert.equal(one.ask(), null, 'a page that has closed gets no more messages');
  two.stop();
});

test('while the window tests leave it off, a message puts nothing up, and without the core\'s ask or a title there is nothing to ask', async () => {
  const c = core();
  let on = false;
  const p = page(c, () => on);
  p.say({ type: 'send', text: 'hello' });
  assert.deepEqual([c.raised, p.asks()], [0, []], 'with raises() false the core is not told');
  on = true;
  p.say({ type: 'send', text: 'hello' });
  assert.equal(c.raised, 1, 'once raises() is true, the core is told');
  p.stop();
  const none = [];
  const stop = tokenAsk.page(null, { post: (m) => none.push(m), webview: { onDidReceiveMessage: () => ({ dispose() {} }) } });
  stop();
  assert.deepEqual(none, [], 'without the core\'s ask nothing is posted');
  assert.deepEqual([tokenAsk.shape(null), tokenAsk.shape({ detail: 'x' }), tokenAsk.shape({ title: 'T', detail: 7, busy: 'yes' })],
    [null, null, { title: 'T', detail: '', busy: false }], 'the page is sent only an ask that has a title, with its words as strings');
});

/* ---- the page ---- */

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', attrs: {}, _text: '', listeners: {}, disabled: false,
    get parentNode() { return this.parent; },
    get textContent() { return this._text + this.children.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); } };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    replaceWith(k) { const p = this.parent; if (!p) return; p.insertBefore(k, this); this.remove(); },
    get previousElementSibling() { if (!this.parent) return null; const kids = this.parent.children.filter((c) => c && typeof c === 'object'); return kids[kids.indexOf(this) - 1] || null; },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {} }); },
    focus() { e.focused = true; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}

test('the page draws the ask over its message box as Codex\'s sandbox banner is drawn, answers it with its buttons, takes no focus, and puts it away when told', () => {
  const TA = require('../../media/token-ask.js');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const input = el('textarea');
  form.append(input);
  dock.append(form);
  const sent = [];
  const part = TA.create({ api: { postMessage: (m) => sent.push(m) }, el, icon: (name) => el('span', `codicon codicon-${name}`), dock, form });
  assert.deepEqual([part.handles('tokenAsk'), part.handles('codexTrustAsk')], [true, false]);
  const card = () => dock.find((c) => c.classList.contains('tk-ask-wrap'));
  const bit = (cls) => card() && card().find((c) => c.classList.contains(cls));
  part.onMessage({ type: 'tokenAsk', ask: null });
  assert.equal(card(), null, 'nothing asked, nothing drawn');
  part.onMessage({ type: 'tokenAsk', ask: { title: TITLE, detail: DETAIL, busy: false } });
  assert.ok(card() && part.shown(), 'a card is drawn');
  assert.deepEqual([dock.children.indexOf(card()) === dock.children.indexOf(form) - 1, bit('tk-ask').getAttribute('role'), bit('tk-ask').getAttribute('aria-live'),
    !!bit('codicon-dashboard'), bit('tk-ask-title').textContent, bit('tk-ask-desc').textContent],
  [true, 'status', 'polite', true, TITLE, `${DETAIL} Learn More`], 'right over the message box: the token mode\'s icon, the question, its words and Learn More');
  const buttons = [bit('tk-ask-more'), bit('tk-ask-later'), bit('tk-ask-choose')];
  assert.deepEqual(buttons.map((b) => [b.tagName, b.textContent, b.type, b.disabled]),
    [['BUTTON', 'Learn More', 'button', false], ['BUTTON', 'Not now', 'button', false], ['BUTTON', 'Choose a Mode...', 'button', false]],
  'the notice\'s two buttons, and Not now to put it away');
  assert.deepEqual([bit('tk-ask-later').classList.contains('secondary'), bit('tk-ask-choose').classList.contains('primary')], [true, true]);
  assert.equal(input.focused, undefined, 'the message box keeps the focus');
  for (const b of buttons) b.click();
  assert.deepEqual(sent, [{ type: 'tokenAskAnswer', pick: 'more' }, { type: 'tokenAskAnswer', pick: 'later' }, { type: 'tokenAskAnswer', pick: 'choose' }],
    'each button answers');

  part.onMessage({ type: 'tokenAsk', ask: { title: TITLE, detail: DETAIL, busy: true } });
  assert.equal(dock.children.filter((c) => c && c.classList && c.classList.contains('tk-ask-wrap')).length, 1, 'one card, drawn again in place');
  assert.deepEqual([bit('tk-ask').classList.contains('busy'), bit('tk-ask-choose').disabled, bit('tk-ask-later').disabled, bit('tk-ask-more').disabled], [true, true, true, true]);
  const before = sent.length;
  bit('tk-ask-choose').click();
  assert.equal(sent.length, before, 'while the list of modes is open the buttons wait');

  part.onMessage({ type: 'tokenAsk', ask: null });
  assert.deepEqual([card(), part.shown()], [null, false], 'put away when told');
  part.onMessage({ type: 'tokenAsk', ask: 'not an ask' });
  part.onMessage({ type: 'tokenAsk', ask: { detail: DETAIL } });
  assert.equal(card(), null, 'a message that is not an ask draws nothing');

  /* What a page joins to the top of its box as one panel with it: Codex's goal row and Work locally, Claude Code's auto
     mode line. The card goes over them. */
  for (const cls of ['goal-bar', 'cx-where', 'cl-mode-line']) dock.insertBefore(el('div', cls), form);
  const other = el('div', 'cx-winsandbox-wrap');
  dock.insertBefore(other, dock.children[0]);
  part.onMessage({ type: 'tokenAsk', ask: { title: TITLE, detail: DETAIL, busy: false } });
  assert.deepEqual(dock.children.map((c) => (c === card() ? 'ask' : c.className)), ['cx-winsandbox-wrap', 'ask', 'goal-bar', 'cx-where', 'cl-mode-line', 'form'],
    'over the panel joined to the top of the box, under the cards already there');
});

test('its look is the Windows sandbox banner\'s, and every chat page loads and wires it', () => {
  const css = fs.readFileSync(path.join(CHAT, 'media', 'token-ask.css'), 'utf8');
  const codex = fs.readFileSync(path.join(CHAT, 'media', 'codex-composer.css'), 'utf8');
  const rule = (text, sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(text); return m ? m[2] : ''; };
  for (const [a, b] of [['.tk-ask', '.cx-winsandbox'], ['.tk-ask-words', '.cx-winsandbox-words'], ['.tk-ask-title', '.cx-winsandbox-title'],
    ['.tk-ask-desc', '.cx-winsandbox-desc'], ['.tk-ask-wrap', '.cx-winsandbox-wrap'], ['.tk-ask-acts', '.cx-winsandbox-acts']]) {
    assert.ok(rule(css, a), `${a} has a rule`);
    assert.equal(rule(css, a).replace(/tk-ask/g, 'X'), rule(codex, b).replace(/cx-winsandbox/g, 'X'), `${a} is drawn as ${b}`);
  }
  assert.match(css, /@container tk-ask \(max-width: 433\.98px\) \{\n {2}\.tk-ask \{\n {4}flex-wrap: wrap;/, 'in a narrow card the buttons go under the words');

  const styles = pageFiles.STYLES.map((f) => f[1]);
  const scripts = pageFiles.SCRIPTS.map((f) => f[1]);
  assert.ok(styles.includes('token-ask.css') && styles.indexOf('token-ask.css') > styles.indexOf('chat.css'), 'its style sheet comes after chat.css, whose button rules it replaces');
  assert.ok(scripts.includes('token-ask.js') && scripts.indexOf('token-ask.js') < scripts.indexOf('chat.js'), 'its script loads before chat.js, which uses it');

  const chatJs = fs.readFileSync(path.join(CHAT, 'media', 'chat.js'), 'utf8');
  assert.match(chatJs, /const TA = window\.TokenAsk \? window\.TokenAsk\.create\(\{ api, el, icon, dock, form \}\) : null;/, 'chat.js makes it on every page, whatever the agent');
  assert.match(chatJs, /if \(TA && TA\.handles\(m\.type\)\) \{ TA\.onMessage\(m\); return; \}/, 'and passes it the messages it handles');
  const index = fs.readFileSync(path.join(CHAT, 'index.js'), 'utf8');
  const wired = index.indexOf("require('./src/host/token-ask').page(core && core.tokenAsk");
  const codexOnly = index.indexOf('    if (cxComposer) {\n      panel.onDidDispose(codexTrustWait.page(');
  const codexEnd = index.indexOf('\n    }\n', codexOnly);
  assert.ok(wired > 0 && codexOnly > 0 && wired > codexEnd, 'the window attaches it to every chat page, not to Codex\'s alone');
  assert.match(index, /let tokenAskOn = !process\.env\.AGENT_TOWER_CHAT_TEST_CONTROL;/, 'and leaves it off under the window tests until a step turns it on');
  assert.match(index, /start: \(o\) => \{ raiseTokenAsk\(o && o\.text\); return codexCmds\.startInSidebar\(/, 'a message from the side bar\'s home page puts it up as well');
});
