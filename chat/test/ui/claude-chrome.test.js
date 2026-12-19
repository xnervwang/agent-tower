// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude in Chrome on a Claude Code page (media/claude-chrome.js), as Claude Code's panel has it: "+"'s Browse the web
 * (media/composer.js addMenu) putting @browser in the box, the banner over the message box, and the Claude in Chrome
 * dialog of /chrome, drawn from the engine's dialog answer, with its switch, links and browsers; made against a small
 * stand-in document.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/claude-chrome.js');
const C = require('../../media/composer.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const DIALOG = (o = {}) => ({ allowed: true, subscriber: true, wsl: false, installed: true, connected: false, enabledByDefault: false, atStartup: false, pairedBrowser: '',
  urls: { install: 'https://claude.ai/chrome', reconnect: 'https://clau.de/chrome/reconnect', permissions: 'https://clau.de/chrome/permissions' }, unavailable: '', ...o });

/* Just enough of a document for the dialog and the banner. */
function stand() {
  class Node {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this.listeners = {}; this._text = ''; this.className = '';
      this.classList = { add: (c) => { if (!this.cls().includes(c)) this.className = `${this.className} ${c}`.trim(); },
        toggle: (c, on) => { const has = this.cls().includes(c); if (on && !has) this.classList.add(c); else if (!on && has) this.className = this.cls().filter((x) => x !== c).join(' '); },
        contains: (c) => this.cls().includes(c) }; }
    cls() { return this.className.split(/\s+/).filter(Boolean); }
    append(...n) { for (const c of n) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); } }
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, c); }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    set textContent(v) { this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() {}
    click() { this.fire('click'); }
    fire(type, extra = {}) {
      const ev = { type, target: this, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...extra };
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      return ev;
    }
    all(test, out = []) { for (const c of this.children) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    find(cls) { return this.all((c) => c.cls().includes(cls))[0] || null; }
    byText(t) { return this.all((c) => c.tagName === 'BUTTON' && c.textContent === t)[0] || null; }
  }
  const listeners = {};
  const document = { body: new Node('body'), createElement: (t) => new Node(t), createElementNS: (ns, t) => new Node(t),
    addEventListener: (k, fn) => { (listeners[k] = listeners[k] || []).push(fn); }, removeEventListener: (k, fn) => { listeners[k] = (listeners[k] || []).filter((x) => x !== fn); },
    key: (key) => { for (const fn of listeners.keydown || []) fn({ key, preventDefault() {}, stopPropagation() {} }); } };
  return { document, Node };
}

function page() {
  const { document, Node } = stand();
  global.document = document;
  global.Event = class { constructor(type) { this.type = type; } };
  const posted = [];
  const el = (tag, cls, text) => { const e = new Node(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const dock = el('div', 'dock');
  const form = el('form', 'composer');
  dock.append(form);
  const input = el('textarea', 'input');
  input.value = '';
  input.selectionStart = 0; input.selectionEnd = 0;
  input.setSelectionRange = (a, b) => { input.selectionStart = a; input.selectionEnd = b; };
  input.dispatchEvent = (ev) => { input.dispatched = ev.type; };
  const cr = R.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, dock, form, input });
  return { cr, posted, document, dock, form, input };
}

test('"+" offers Browse the web after Mention file, only where the conversation offers Claude in Chrome', () => {
  assert.deepEqual(C.addMenu({ images: true, files: true, browser: true }).map((i) => [i.id, i.name, i.hint]),
    [['upload', 'Attach file', 'From your computer'], ['files', 'Mention file', 'From this project'], ['browser', 'Browse the web', 'With Claude in Chrome']]);
  assert.deepEqual(C.addMenu({ images: true, files: true }).map((i) => i.id), ['upload', 'files'], 'not offered: no row');
  assert.deepEqual(C.addMenu({ images: true, browser: true }).map((i) => i.id), ['upload'], 'an agent that reads no files mentions no browser either');
  assert.equal(C.addMenu({ files: true, browser: true })[2].icon, 'globe');
});

test('the page makes its part on a Claude Code page and wires "+", the messages and Browse the web', () => {
  assert.match(PAGE, /const CR = AGENT === 'Claude Code' && window\.ClaudeChrome \? window\.ClaudeChrome\.create\(\{ api, el, icon, dock, form, input \}\) : null;/);
  assert.match(PAGE, /const items = C\.addMenu\(\{ \.\.\.takes\(\), browser: !!CR && CR\.offered\(\), sketch: [^\n]*\}\);/);
  assert.match(PAGE, /if \(menu\.kind === 'add' && it\.id === 'browser' && CR\) \{ closeMenu\(\); CR\.insertMention\(\); return; \}/);
  assert.match(PAGE, /if \(CR && CR\.handles\(m\.type\)\) \{ CR\.onMessage\(m\); return; \}\n\s*if \(CL && CL\.handles\(m\.type\)\)/);
});

test('Browse the web puts @browser at the caret, a space before it after a word and one after it', () => {
  assert.deepEqual(R.withMention('', 0, 0), { text: '@browser ', caret: 9 });
  assert.deepEqual(R.withMention('check', 5, 5), { text: 'check @browser ', caret: 15 });
  assert.deepEqual(R.withMention('go  there', 3, 3), { text: 'go @browser there', caret: 12 });
  assert.deepEqual(R.withMention('replace ME please', 8, 10), { text: 'replace @browser please', caret: 17 });
  const p = page();
  p.input.value = 'open';
  p.input.selectionStart = p.input.selectionEnd = 4;
  p.cr.insertMention();
  assert.deepEqual([p.input.value, p.input.selectionStart, p.input.dispatched], ['open @browser ', 14, 'input'], 'and the box hears it as typed');
});

test('the dialog is drawn as the panel draws it, from the program\'s answer', () => {
  assert.equal(R.dialogView(null), null, 'loading');
  const v = R.dialogView({ dialog: DIALOG({ installed: false }), browsers: null });
  assert.deepEqual(v.status, [{ label: 'This session', value: 'Disabled', good: false }, { label: 'Extension', value: 'Not detected', good: false }]);
  assert.deepEqual(v.buttons.map((b) => [b.label, b.primary]), [['Install Chrome extension', true], ['Manage permissions', false], ['Reconnect extension', false]]);
  assert.equal(v.intro, true, 'the introduction while no extension is installed');
  assert.equal(v.hint, 'Once installed, choose "Reconnect extension" to connect.');
  const asked = R.dialogView({ dialog: DIALOG({ installed: false }) }, { installAsked: true });
  assert.deepEqual(asked.buttons.map((b) => [b.label, b.primary]), [['Install Chrome extension', false], ['Manage permissions', false], ['Reconnect extension', true]],
    'after Install, Reconnect is the one to press');
  const on = R.dialogView({ dialog: DIALOG({ connected: true, enabledByDefault: true }), browsers: [{ deviceId: 'a', name: 'Chrome', osPlatform: 'Linux', current: true }] });
  assert.deepEqual([on.status[0].value, on.setting, on.browsers.line, on.browsers.list.length, on.intro, on.hint],
    ['Enabled', { on: true, locked: false }, 'One browser is connected:', 1, false, '']);
  const off = R.dialogView({ dialog: DIALOG({ subscriber: false, unavailable: 'Claude in Chrome requires a claude.ai subscription.' }) });
  assert.deepEqual([off.unavailable, off.buttons, off.setting.locked, off.browsers], ['Claude in Chrome requires a claude.ai subscription.', [], true, null], 'why it cannot be used, and the switch locked');
  assert.equal(R.browsersLine([]), "No browsers are connected. Open Chrome with the Claude extension and make sure you're signed in to the same claude.ai account.");
  assert.equal(R.browsersLine([{}, {}, {}]), 'Choose which browser to use (3 connected):');
});

test('the banner shows while @browser connects and once connected, and where no browser joined or it failed', () => {
  assert.equal(R.bannerView({ status: 'disconnected' }), null);
  assert.deepEqual(R.bannerView({ offered: true, status: 'connecting' }), { text: 'Connecting to browser…', busy: true, action: 'disconnect', closes: 'hide' });
  assert.deepEqual(R.bannerView({ offered: true, status: 'connected' }), { text: 'Browser connected', busy: false, action: 'disconnect', closes: 'hide' });
  assert.equal(R.bannerView({ offered: true, status: 'connected', bySetting: true }), null, 'Enabled by default connected it: no banner');
  assert.equal(R.bannerView({ offered: true, status: 'connected', bySetting: true, noBrowsers: true }).action, 'setUp', 'unless no browser joined');
  assert.deepEqual(R.bannerView({ offered: true, status: 'error', error: 'claude-in-chrome: spawn ENOENT' }), { text: 'Browser error: spawn ENOENT', busy: false, action: '', closes: 'disconnect' });

  const p = page();
  assert.deepEqual(p.posted, [{ type: 'claudeChromeReady' }], 'the page asks for the state as it loads');
  p.cr.onMessage({ type: 'claudeChrome', state: { supported: true, offered: true, status: 'connecting', error: '', noBrowsers: false, bySetting: false } });
  const b = p.dock.find('cl-chrome-banner');
  assert.ok(b, 'drawn');
  assert.equal(p.dock.children.indexOf(b) < p.dock.children.indexOf(p.form), true, 'over the message box');
  assert.match(b.textContent, /Connecting to browser…/);
  assert.equal(p.cr.offered(), true);
  b.byText('Disconnect').click();
  const asked = p.posted.pop();
  assert.deepEqual([asked.type, asked.op, b.byText('Disconnect').getAttribute('aria-label')], ['claudeChromeOp', 'disconnect', 'Disconnect browser'], 'its Disconnect');
  p.cr.onMessage({ type: 'claudeChrome', state: { supported: true, offered: true, status: 'connected', error: '', noBrowsers: false, bySetting: false } });
  const hide = p.dock.find('cl-chrome-close');
  assert.equal(hide.getAttribute('aria-label'), 'Hide banner');
  hide.click();
  assert.equal(p.dock.find('cl-chrome-banner'), null, 'hidden');
  p.cr.onMessage({ type: 'claudeChrome', state: { supported: true, offered: true, status: 'connected', error: '', noBrowsers: true, bySetting: false } });
  assert.match(p.dock.find('cl-chrome-banner').textContent, /No browsers are connected/, 'back once the state changes');
  p.cr.onMessage({ type: 'claudeChrome', state: { supported: true, offered: true, status: 'disconnected', error: '', noBrowsers: false, bySetting: false } });
  assert.equal(p.dock.find('cl-chrome-banner'), null, 'gone once disconnected');
});

test('Disconnect on the banner asks the host to take the browser out of the session', () => {
  const p = page();
  p.cr.onMessage({ type: 'claudeChrome', state: { supported: true, offered: true, status: 'connected', error: '', noBrowsers: false, bySetting: false } });
  p.posted.length = 0;
  p.dock.find('cl-chrome-banner').byText('Disconnect').click();
  assert.equal(p.posted.length, 1);
  assert.deepEqual([p.posted[0].type, p.posted[0].op], ['claudeChromeOp', 'disconnect']);
});

test('/chrome opens the dialog, which asks for its data, draws it and changes the setting', () => {
  const p = page();
  p.posted.length = 0;
  p.cr.onMessage({ type: 'claudeChromeOpen' });
  assert.equal(p.cr.isOpen(), true);
  const ask = p.posted.find((m) => m.type === 'claudeChromeDialog');
  assert.ok(ask && ask.seq > 0, 'it asks for what fills it');
  const box = p.document.body.find('cl-chrome-box');
  assert.equal(box.getAttribute('aria-label'), 'Claude in Chrome');
  assert.match(box.textContent, /Loading…/);
  p.cr.onMessage({ type: 'claudeChromeDialog', seq: ask.seq, data: { dialog: DIALOG({ connected: true }), browsers: [{ deviceId: 'dev-a', name: 'Chrome', osPlatform: 'macOS', current: true },
    { deviceId: 'dev-b', name: 'Edge', osPlatform: 'Windows', current: false }] } });
  assert.match(box.textContent, /This session.*Enabled/);
  assert.match(box.textContent, /Extension.*Installed/);
  assert.match(box.textContent, /When on, Claude in Chrome connects in the sessions open in this window and in every new session, here and outside this editor\. When off, it connects here only when you use @browser\./);
  assert.match(box.textContent, /Choose which browser to use \(2 connected\):/);
  assert.match(box.textContent, /Learn more about Claude in Chrome/);
  p.posted.length = 0;
  box.byText('Manage permissions').click();
  assert.deepEqual(p.posted.pop(), { type: 'claudeChromeLink', url: 'https://clau.de/chrome/permissions' }, 'its links go to the host to open');
  const sw = box.find('cl-switch');
  assert.equal(sw.getAttribute('aria-checked'), 'false');
  sw.click();
  const set = p.posted.find((m) => m.type === 'claudeChromeOp');
  assert.deepEqual([set.op, set.on], ['setting', true], 'the switch asks to turn Enabled by default on');
  assert.equal(box.find('cl-switch').getAttribute('aria-busy'), 'true', 'busy while it saves');
  p.cr.onMessage({ type: 'claudeChromeOpDone', seq: set.seq, op: 'setting', ok: true, data: { dialog: DIALOG({ connected: true, enabledByDefault: true }), browsers: [{ deviceId: 'dev-a', name: 'Chrome', osPlatform: 'macOS', current: true },
    { deviceId: 'dev-b', name: 'Edge', osPlatform: 'Windows', current: false }], pending: true,
    notice: 'Saved, but this session still shows the previous value.' } });
  assert.equal(box.find('cl-switch').getAttribute('aria-checked'), 'true');
  assert.match(box.textContent, /Saved, but this session still shows the previous value\./, 'the notice of a change the session does not show yet');
  p.posted.length = 0;
  const edge = box.all((c) => c.tagName === 'BUTTON' && c.cls().includes('cl-option') && /Edge/.test(c.textContent))[0];
  assert.ok(edge, 'each browser connected is a choice');
  edge.click();
  const sel = p.posted.find((m) => m.type === 'claudeChromeOp');
  assert.deepEqual([sel.op, sel.deviceId], ['select', 'dev-b'], 'picking one asks the program to use it');
  assert.match(box.textContent, /switching…/);
  p.document.key('Escape');
  assert.equal(p.cr.isOpen(), false, 'Esc closes it');
});

test('a failed change is said in the dialog', () => {
  const p = page();
  p.cr.openDialog();
  const ask = p.posted.find((m) => m.type === 'claudeChromeDialog');
  p.cr.onMessage({ type: 'claudeChromeDialog', seq: ask.seq, data: { dialog: DIALOG({ connected: true }), browsers: [] } });
  const box = p.document.body.find('cl-chrome-box');
  box.find('cl-switch').click();
  const set = p.posted.find((m) => m.type === 'claudeChromeOp');
  p.cr.onMessage({ type: 'claudeChromeOpDone', seq: set.seq, op: 'setting', ok: false, error: { message: 'Claude Code could not save the Claude in Chrome setting (exit code 1).' } });
  assert.match(box.textContent, /Couldn’t change the setting: Claude Code could not save the Claude in Chrome setting \(exit code 1\)\./);
  p.cr.onMessage({ type: 'claudeChromeDialog', seq: 999, data: { dialog: DIALOG({ installed: false }) } });
  assert.doesNotMatch(box.textContent, /Not detected/, 'an answer for another opening is not drawn');
});
