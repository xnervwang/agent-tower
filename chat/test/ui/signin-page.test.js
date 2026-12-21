// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sign-in page the kinds of conversation share (media/signin-page.js, media/signin-page.css), laid out as the
 * Claude Code panel's new look lays out its own, on both pages that draw it: Codex's over the sidebar's home page
 * (media/codex-signin.js, whose steps chat/test/ui/codex-panel-signin.test.js checks in full) and Claude Code's over a
 * conversation's page (media/claude-signin.js), with its host's side (chat/src/host/claude-extras.js), the command it
 * signs in with (chat/src/host/sign-in.js), and the way in a forceLoginMethod of the managed settings leaves, as the
 * Claude Code engine reads it (src/engines/claude/account.js forcedLogin). The ids and folders are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Page = require('../../media/signin-page.js');
const Codex = require('../../media/codex-signin.js');
const Claude = require('../../media/claude-signin.js');
const X = require('../../media/claude-extras.js');
const H = require('../../src/host/claude-extras');
const { createSignIn } = require('../../src/host/sign-in');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'signin-page.css');

/* ---- a stand-in DOM ---- */

class Node {
  constructor(doc, tag, text) {
    this.doc = doc; this.tagName = String(tag).toUpperCase(); this.className = ''; this.children = []; this.parentNode = null; this.dataset = {};
    this.hidden = false; this.disabled = false; this.inert = false; this.title = ''; this.type = ''; this.id = ''; this.href = ''; this.attrs = {}; this.listeners = {};
    this.ownText = text == null ? '' : String(text); this.html = ''; this.tabIndex = 0; this.style = {}; this.value = '';
    const self = this;
    const has = (c) => self.className.split(/\s+/).includes(c);
    this.classList = {
      add: (c) => { if (!has(c)) self.className = `${self.className} ${c}`.trim(); },
      remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      toggle: (c, on) => { const want = on === undefined ? !has(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); },
      contains: has,
    };
  }
  set textContent(t) { this.children = []; this.ownText = String(t); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  get childNodes() { return this.children; }
  set innerHTML(h) { this.children = []; this.html = String(h); }
  get innerHTML() { return this.html; }
  insertAdjacentHTML(_w, h) { this.html += String(h); }
  append(...n) { for (const x of n) { const c = typeof x === 'string' ? this.doc.createTextNode(x) : x; c.remove(); c.parentNode = this; this.children.push(c); } }
  insertBefore(n, ref) { n.remove(); const i = this.children.indexOf(ref); n.parentNode = this; this.children.splice(i < 0 ? this.children.length : i, 0, n); return n; }
  after(...n) { const p = this.parentNode; let i = p.children.indexOf(this) + 1; for (const c of n) { c.remove(); c.parentNode = p; p.children.splice(i++, 0, c); } }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  querySelectorAll(sel) { return this.all((n) => n !== this && (sel.startsWith('.') ? cls(n, sel.slice(1)) : n.tagName === sel.toUpperCase())); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest() { return null; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  focus() { this.doc.activeElement = this; }
  select() {}
  click() { if (this.disabled) return; for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, preventDefault() {}, target: this }); }
  key(key) { const ev = { key, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} }; for (let n = this; n; n = n.parentNode) for (const fn of n.listeners.keydown || []) fn(ev); return ev; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.tagName === 'BODY'; }
  all(t, out = []) { if (t(this)) out.push(this); for (const c of this.children) c.all(t, out); return out; }
  find(t) { return this.all(t)[0] || null; }
}
function domOf() {
  const doc = { activeElement: null, addEventListener() {}, removeEventListener() {} };
  doc.createElement = (tag) => new Node(doc, tag);
  doc.createTextNode = (t) => new Node(doc, '#text', t);
  doc.body = new Node(doc, 'body');
  return doc;
}
const texts = (root) => root.all((n) => !!n.ownText).map((n) => n.ownText);
const button = (root, words) => root.find((n) => n.tagName === 'BUTTON' && n.ownText === words);
const cls = (n, c) => n.className.split(/\s+/).includes(c);
const byCls = (root, c) => root.find((n) => cls(n, c));

/* ---- the shared parts ---- */

test('the shared page sets the first sentence of a reason apart, as the panel does: a sentence on a line of its own, a lead that ends in a colon run on', () => {
  assert.deepEqual(Page.leadOf('The last request was refused. Select Cancel to see why.'), { lead: 'The last request was refused.', rest: ' Select Cancel to see why.', sentence: true });
  assert.deepEqual(Page.leadOf('Sign-in failed: access_denied'), { lead: 'Sign-in failed:', rest: ' access_denied', sentence: false });
  assert.deepEqual(Page.leadOf('Timed out.'), { lead: 'Timed out.', rest: '', sentence: true }, 'a reason of one sentence is all lead');
  assert.equal(Page.leadOf('v1.2 is out of date').lead, 'v1.2 is out of date', 'a full stop no space follows starts no sentence');
});

test('the shared ways in: a card each with its line beneath, the first the main one, a way that opens a page outside marked so, a click giving the way', () => {
  const doc = domOf();
  const K = Page.kit(doc);
  const picked = [];
  const list = K.methods([{ id: 'a', label: 'A', note: 'a note', primary: true }, { id: 'b', label: 'B', note: 'b note', external: true }], (m) => picked.push(m.id), 'way');
  assert.deepEqual(list.children.map((n) => n.className), ['signin-method main', 'signin-method']);
  for (const [i, card] of list.children.entries()) {
    assert.deepEqual(card.children.map((n) => n.tagName), ['BUTTON', 'P']);
    assert.equal(card.children[0].getAttribute('aria-describedby'), `way${i}`);
    assert.equal(card.children[1].id, `way${i}`);
  }
  assert.equal(byCls(list.children[0], 'signin-external'), null);
  assert.ok(byCls(list.children[1].children[0], 'signin-external'), 'the mark is in the card\'s button');
  list.children[1].children[0].click();
  assert.deepEqual(picked, ['b']);
});

test('the shared look: over the whole page, under the page\'s dialogs; Cancel after the cards; the outside mark at the card\'s right end; the reason\'s first sentence in the strong ink', () => {
  const rule = (sel) => { const m = CSS.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); assert.ok(m, sel); return m[1]; };
  assert.match(rule('.signin-root'), /position:\s*fixed;[\s\S]*inset:\s*0;[\s\S]*z-index:\s*60;/);
  assert.match(rule('.signin-root'), /justify-content:\s*safe center/);
  assert.match(rule('.signin-head, .signin-page'), /max-width:\s*31em/);
  assert.match(rule('.signin-method + .signin-button'), /margin-top:\s*16px/);
  assert.match(rule('.signin-methods > .signin-button'), /align-self:\s*start/);
  assert.match(rule('.signin-external'), /position:\s*absolute;[\s\S]*right:\s*11px;/);
  assert.match(rule('.signin-error-lead'), /font-weight:\s*500/);
  assert.match(rule('.signin-error-lead.sentence, .signin-error > .signin-link'), /display:\s*block/);
  assert.match(CSS, /\.signin-method:last-of-type, \.signin-method\.main \{ border-bottom-left-radius: 6px;/, 'the last card is rounded with Cancel after it');
  assert.doesNotMatch(CSS, /cx-signin|cl-signin/, 'nothing of one agent\'s page');
});

/* ---- Codex's page ---- */

test('Codex\'s page is the shared page with Codex\'s name and ways in, and asks the host as it did', () => {
  const doc = domOf();
  const sent = [];
  const part = Codex.create({ api: { postMessage: (m) => sent.push(m) }, doc, setTimeout() {} });
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  const box = doc.body.find((n) => n.id === 'cxSignIn');
  assert.ok(cls(box, 'signin-root') && cls(box, 'cx-signin'), 'the shared page, Codex\'s over the home page');
  assert.equal(byCls(box, 'signin-logo').ownText, 'Codex');
  assert.equal(byCls(box, 'signin-question').ownText, 'How do you want to sign in?');
  assert.deepEqual(byCls(box, 'signin-methods').children.map((c) => c.children[0].ownText), ['Sign in with ChatGPT', 'Use API Key', 'Use device code']);
  assert.equal(button(box, 'Cancel'), null, 'no Cancel: the home page has nothing under it to go back to');
  button(box, 'Sign in with ChatGPT').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'chatgpt' });
  assert.deepEqual(texts(box), ['Codex', 'Signing in…', 'Back']);
});

test('the sidebar\'s home page embeds the shared page before Codex\'s, its script and its look, so Codex\'s page sits under the home page\'s notes', () => {
  const sidebar = require('../../src/host/chat-sidebar');
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('root.SignInPage = api') < at('root.CodexSignIn = api'), 'the script');
  assert.ok(at('.signin-root {') < at('.cx-signin { z-index: 20; }'), 'the look, Codex\'s after it');
});

/* ---- Claude Code's page ---- */

function claudePage() {
  const doc = domOf();
  const middle = new Node(doc, 'div');
  const input = new Node(doc, 'textarea');
  middle.append(input);
  doc.body.append(middle);
  const sent = [];
  const links = [];
  const part = Claude.create({ api: { postMessage: (m) => sent.push(m) }, doc, openLink: (u) => links.push(u), input });
  return { doc, part, sent, links, middle, input, box: () => doc.body.find((n) => n.id === 'clSignIn') };
}

test('Claude Code\'s page covers the conversation with the panel\'s name, question and ways in, each with its line, then Cancel', () => {
  const p = claudePage();
  assert.equal(p.box().hidden, true, 'nothing before the host says');
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  const box = p.box();
  assert.equal(box.hidden, false);
  assert.ok(cls(box, 'signin-root'));
  assert.deepEqual(texts(box), ['Claude Code', 'How do you want to sign in?',
    'Claude.ai subscription', 'Individual, Team, or Enterprise',
    'Anthropic Console', 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.',
    'Bedrock, Foundry, or Vertex', 'Setup guide', 'Cancel']);
  const logo = byCls(box, 'signin-logo');
  assert.deepEqual([logo.getAttribute('role'), logo.getAttribute('aria-level'), logo.getAttribute('aria-label')], ['heading', '2', 'Sign in to Claude Code']);
  assert.equal(p.doc.activeElement, logo, 'the heading has the focus');
  p.part.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  assert.equal(p.doc.activeElement, byCls(p.box(), 'signin-logo'), 'and keeps it when the step is drawn again');
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  const cards = byCls(box, 'signin-methods').children.filter((n) => cls(n, 'signin-method'));
  assert.deepEqual(cards.map((n) => n.className), ['signin-method main', 'signin-method', 'signin-method']);
  assert.ok(byCls(cards[2], 'signin-external'), 'the guide is marked as opening outside');
  assert.equal(p.middle.inert, true, 'the conversation under it takes no focus');
});

test("Claude Code's heading is a copy of the official wordmark the page's empty view holds, hidden from screen readers and named Sign in to Claude Code, as in the panel", () => {
  const doc = domOf();
  /* The empty view's wordmark (chat-panel.js wordmarkOf), which the heading copies. */
  const art = new Node(doc, 'svg');
  art.className = 'wordmark-graphic';
  art.setAttribute('role', 'img');
  art.setAttribute('aria-label', 'Claude Code');
  const copies = [];
  art.cloneNode = (deep) => { const c = new Node(doc, 'svg'); c.className = art.className; c.attrs = { ...art.attrs }; c.deep = deep; copies.push(c); return c; };
  const asked = [];
  doc.querySelector = (sel) => { asked.push(sel); return sel === '#welcome .wordmark-graphic' ? art : null; };
  const middle = new Node(doc, 'div');
  const input = new Node(doc, 'textarea');
  middle.append(input);
  doc.body.append(middle);
  const part = Claude.create({ api: { postMessage() {} }, doc, input });
  part.onMessage({ type: 'claudeSignIn', needed: true });
  const box = doc.body.find((n) => n.id === 'clSignIn');
  const logo = byCls(box, 'signin-logo');
  assert.ok(asked.includes('#welcome .wordmark-graphic'), 'it asks the page for the empty view\'s wordmark');
  assert.equal(logo.className, 'signin-logo signin-wordmark');
  assert.deepEqual([logo.getAttribute('role'), logo.getAttribute('aria-level'), logo.getAttribute('aria-label'), logo.tabIndex], ['heading', '2', 'Sign in to Claude Code', -1]);
  assert.equal(logo.ownText, '', 'no name in words beside it');
  assert.equal(logo.children.length, 1);
  const holder = logo.children[0];
  assert.deepEqual([holder.tagName, holder.getAttribute('aria-hidden')], ['DIV', 'true'], 'the drawing hidden from screen readers, with the heading named for it');
  assert.equal(copies.length, 1, 'one copy, made once');
  assert.deepEqual(holder.children, [copies[0]]);
  assert.equal(copies[0].deep, true, 'the whole drawing');
  assert.notEqual(copies[0], art, 'a copy: the empty view keeps its own');
  assert.equal(doc.activeElement, logo, 'the heading has the focus');
  part.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  assert.equal(byCls(doc.body.find((n) => n.id === 'clSignIn'), 'signin-logo'), logo, 'the same heading when the step is drawn again');
  assert.equal(copies.length, 1);
});

test("a heading that is the official wordmark is 1.5 times the page's text size high, at most 11% of the page's width, with the width its drawing gives at that height and 14px under it, as in the panel", () => {
  const rule = (sel) => { const m = CSS.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); assert.ok(m, sel); return m[1]; };
  const decls = (body) => Object.fromEntries(body.split(';').map((x) => /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(x)).filter(Boolean).map((m) => [m[1], m[2]]));
  assert.deepEqual(decls(rule('.signin-wordmark svg')), { display: 'block', width: 'auto', height: 'min(1.5em, 11vw)', 'margin-bottom': '14px' },
    "the panel's [data-look=new] .logo svg");
  assert.deepEqual(decls(rule('.signin-logo.signin-wordmark')), { margin: '0', 'font-size': 'inherit' }, 'at the page\'s text size with no margin of its own, so the space under it is the drawing\'s');
  assert.match(rule('.signin-root'), /font-size: var\(--vscode-chat-font-size, 13px\);/, 'the page at the chat\'s text size');
  assert.match(rule('.signin-logo'), /color: var\(--signin-ink-strong\);/, 'the name in the strong ink, which the drawing\'s letters use as their colour');
});

/* The names a Claude Code page uses for the two files of the Claude Code panel's welcome art (chat-panel.js
   WELCOME_ART). */
const ART = { dark: 'x://chat/images/welcome-art-dark.svg', light: 'x://chat/images/welcome-art-light.svg' };

test("Claude Code's sign-in page has the panel's welcome art over its heading: the dark theme's art unless the page is in a light theme, changing when the theme changes", () => {
  const doc = domOf();
  const kept = new Node(doc, 'template');
  kept.id = 'welcomeArt';
  kept.dataset = { ...ART };
  doc.getElementById = (id) => (id === 'welcomeArt' ? kept : null);
  doc.body.className = 'vscode-dark';
  const watchers = [];
  const was = globalThis.MutationObserver;
  globalThis.MutationObserver = class { constructor(fn) { this.fn = fn; watchers.push(this); } observe(node, opts) { this.node = node; this.opts = opts; } disconnect() {} };
  try {
    const middle = new Node(doc, 'div');
    const input = new Node(doc, 'textarea');
    middle.append(input);
    doc.body.append(middle);
    const part = Claude.create({ api: { postMessage() {} }, doc, input });
    part.onMessage({ type: 'claudeSignIn', needed: true });
    const head = byCls(doc.body.find((n) => n.id === 'clSignIn'), 'signin-head');
    assert.deepEqual(head.children.map((c) => c.className), ['signin-art', 'signin-logo'], 'the art, then the heading, as the panel\'s head');
    const img = head.children[0].children[0];
    assert.deepEqual([head.children[0].children.length, img.tagName, img.alt], [1, 'IMG', 'Welcome to Claude Code'], "one picture, named as the panel's");
    assert.equal(img.getAttribute('src'), ART.dark, 'a dark theme\'s');
    assert.equal(watchers.length, 1, 'the page\'s theme is watched');
    assert.equal(watchers[0].node, doc.body);
    assert.deepEqual(watchers[0].opts, { attributes: true, attributeFilter: ['class'] });
    for (const [theme, want] of [['vscode-light', ART.light], ['vscode-high-contrast-light vscode-high-contrast', ART.light], ['vscode-high-contrast', ART.dark], ['vscode-dark', ART.dark]]) {
      doc.body.className = theme;
      watchers[0].fn();
      assert.equal(img.getAttribute('src'), want, theme);
    }
  } finally { globalThis.MutationObserver = was; }
  const bare = claudePage();
  bare.part.onMessage({ type: 'claudeSignIn', needed: true });
  assert.equal(byCls(bare.box(), 'signin-art'), null, 'none on a page that names no art');
});

test("only a Claude Code page names the welcome art, the Claude Code panel's own two files packed with Agent Tower, in a folder its webview may load from", () => {
  const sha = (f) => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'images', f))).digest('hex');
  assert.equal(sha('welcome-art-dark.svg'), '9d8924739e3a7395a868789319e80e7304a6766a30e6958218cca9390cedd930', "the panel's resources/welcome-art-dark.svg");
  assert.equal(sha('welcome-art-light.svg'), '5d148dc07670e92ea2cec55cf6a1b39215140fddca4c7fc4b35c74dcf2379f61', "the panel's resources/welcome-art-light.svg");
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  const html = (engine) => ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, parentOf: () => null }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
  const named = `<template id="welcomeArt" data-dark="x://${path.join(ROOT, 'images', 'welcome-art-dark.svg')}" data-light="x://${path.join(ROOT, 'images', 'welcome-art-light.svg')}"></template>`;
  assert.ok(html('claude').includes(`\n${named}\n`), 'a Claude Code page names both files');
  for (const engine of ['codex', 'opencode']) assert.doesNotMatch(html(engine), /welcomeArt|welcome-art/, `a ${engine} page names none`);
  const pageFiles = require('../../src/ui/page-files');
  assert.deepEqual(pageFiles.FOLDERS.images, ['images']);
  for (const bundled of [false, true]) assert.ok(pageFiles.roots(bundled).includes('images'), `the page's webview may load from the chat pages' images${bundled ? ' with the bundle' : ''}`);
});

test('Claude.ai subscription and Anthropic Console ask the host and say "Signing in…", then where to finish once the terminal is open; Bedrock, Foundry, or Vertex opens the guide', () => {
  const p = claudePage();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  button(p.box(), 'Claude.ai subscription').click();
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignIn' });
  assert.deepEqual(texts(p.box()), ['Claude Code', 'Signing in…', 'Back']);
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  assert.deepEqual(texts(p.box()), ['Claude Code', 'Signing in…', 'Complete the sign-in in the terminal.', 'Back']);
  p.part.onMessage({ type: 'claudeSignInState', state: 'idle' });
  assert.ok(button(p.box(), 'Anthropic Console'), 'a sign-in that ended without one goes back to the ways in');
  button(p.box(), 'Anthropic Console').click();
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignIn', method: 'console' });
  button(p.box(), 'Back').click();
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  assert.ok(button(p.box(), 'Claude.ai subscription'), 'a terminal that opens after Back leaves the page on the ways in');
  button(p.box(), 'Bedrock, Foundry, or Vertex').click();
  assert.deepEqual(p.links, ['https://code.claude.com/docs/en/vs-code#use-third-party-providers']);
  assert.equal(p.sent.length, 0, 'the guide asks the host for no sign-in');
  assert.ok(button(p.box(), 'Claude.ai subscription'), 'and the page stays');
});

test('after a turn refused for want of a sign-in the page says so over the question, as the panel does, with Troubleshooting', () => {
  const p = claudePage();
  p.part.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  const alert = byCls(p.box(), 'signin-error');
  assert.equal(alert.getAttribute('role'), 'alert');
  assert.deepEqual(alert.children.filter((n) => n.ownText).map((n) => [n.className, n.ownText]), [
    ['signin-error-lead sentence', 'The last request was refused.'], ['', 'Select Cancel to see why. If your sign-in expired, sign in again.'], ['signin-link', 'Troubleshooting']]);
  const t = texts(p.box());
  assert.ok(t.indexOf('Troubleshooting') < t.indexOf('How do you want to sign in?'), 'over the question');
  button(p.box(), 'Claude.ai subscription').click();
  p.part.onMessage({ type: 'claudeSignInState', state: 'idle' });
  byCls(p.box(), 'signin-link').click();
  assert.deepEqual(p.links, ['https://code.claude.com/docs/en/vs-code#troubleshooting']);
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  assert.equal(byCls(p.box(), 'signin-error'), null, 'gone once the host no longer says so');
});

test('Cancel, or Esc on the ways in, shows the conversation and tells the host; Esc while signing in is Back; the host showing it again brings it back', () => {
  const p = claudePage();
  p.part.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  button(p.box(), 'Cancel').click();
  assert.equal(p.box().hidden, true);
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignInClose' });
  assert.equal(p.middle.inert, false, 'the conversation takes the focus again');
  assert.equal(p.doc.activeElement, p.input, 'in the message box');
  p.part.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  assert.equal(p.box().hidden, false, 'shown again when the host says so');
  button(p.box(), 'Claude.ai subscription').click();
  const ev = byCls(p.box(), 'signin-logo').key('Escape');
  assert.equal(ev.defaultPrevented, true);
  assert.ok(button(p.box(), 'Claude.ai subscription'), 'Esc while signing in goes back to the ways in');
  byCls(p.box(), 'signin-logo').key('Escape');
  assert.equal(p.box().hidden, true, 'Esc on the ways in is Cancel');
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignInClose' });
});

test('once a sign-in is found the page goes and the message box has the focus; a later page starts on the ways in', () => {
  const p = claudePage();
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  button(p.box(), 'Claude.ai subscription').click();
  p.part.onMessage({ type: 'claudeSignInState', state: 'pending' });
  p.part.onMessage({ type: 'claudeSignIn', needed: false });
  assert.equal(p.box().hidden, true);
  assert.equal(p.middle.inert, false);
  assert.equal(p.doc.activeElement, p.input);
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  assert.ok(button(p.box(), 'Claude.ai subscription'));
});

test('a Claude Code conversation\'s page draws the sign-in page, not a card over its message box, and loads the shared page', () => {
  const doc = domOf();
  global.document = doc;
  try {
    const el = (tag, c, text) => { const e = doc.createElement(tag); if (c) e.className = c; if (text != null) e.textContent = text; return e; };
    const tools = el('div');
    const spacer = el('span', 'spacer');
    tools.append(spacer);
    const dock = el('div');
    const form = el('form');
    dock.append(form);
    doc.body.append(dock);
    const input = el('textarea');
    const posted = [];
    const cl = X.create({ api: { postMessage: (m) => posted.push(m) }, el, icon: (n) => el('i', `codicon codicon-${n}`), tools, spacer, dock, form, input,
      modelBtn: el('button'), now: () => 0, mode: () => 'default', openLink: () => {}, notice: () => {} });
    assert.equal(cl.handles('claudeSignIn') && cl.handles('claudeSignInState'), true);
    cl.onMessage({ type: 'claudeSignIn', needed: true });
    const box = doc.body.find((n) => n.id === 'clSignIn');
    assert.equal(box.hidden, false);
    assert.equal(dock.children.length, 1, 'nothing over the message box');
    button(box, 'Claude.ai subscription').click();
    assert.deepEqual(posted.pop(), { type: 'claudeSignIn' });
    cl.onMessage({ type: 'claudeSignInState', state: 'pending' });
    assert.ok(texts(box).includes('Complete the sign-in in the terminal.'));
  } finally { delete global.document; }
  for (const f of ['signin-page.css', 'signin-page.js', 'claude-signin.js']) assert.ok(pageAt(f) > 0, f);
  assert.doesNotMatch(read('media', 'claude-export.css'), /cl-sign-in/, 'the card\'s look is gone');
  assert.doesNotMatch(read('media', 'claude-extras.js'), /cl-sign-in|SIGN_IN_WAYS/, 'and so is the card');
});

test('a Codex page draws none of Claude Code\'s sign-in page: only a Claude Code page has this part, and Codex keeps its own sign-in', () => {
  const PAGE_JS = chatText.script();
  assert.match(PAGE_JS, /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \? window\.ClaudeExtras\.create\(/);
  const HOST = read('index.js');
  assert.match(HOST, /const clExtras = conv\.engine === 'claude' \? require\('\.\/src\/host\/claude-extras'\)/, 'nor does a Codex conversation\'s host');
});

/* ---- the host's side ---- */

const settle = () => new Promise((r) => setImmediate(r));
/* The host's part of a Claude Code page; `config()` gives the settings by "<section>.<key>", each as the user's value,
   and changed(key) tells the host one of them changed. */
function host({ channel = 'Work', opens = true, account = null, env = {}, config = () => ({}), terminals = false } = {}) {
  const vscode = createFakeVscode();
  /* With `terminals`, the window has VS Code's terminals: Sign In to an Agent opens one, and closed(i) closes it. */
  const closes = new Set();
  if (terminals) {
    vscode.window.terminals = [{ name: 'bash' }];
    vscode.window.onDidCloseTerminal = (fn) => { closes.add(fn); return { dispose: () => closes.delete(fn) }; };
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(config(), k);
  vscode.workspace.getConfiguration = (section) => ({
    get: (k, d) => (has(`${section}.${k}`) ? config()[`${section}.${k}`] : d),
    inspect: (k) => (has(`${section}.${k}`) ? { globalValue: config()[`${section}.${k}`] } : undefined),
  });
  const changes = new Set();
  vscode.workspace.onDidChangeConfiguration = (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; };
  vscode.commands.executeCommand = async (...args) => {
    vscode.rec.commands.push(args);
    if (opens instanceof Error) throw opens;
    if (opens === true && terminals && args[0] === 'agentTower.chat.signIn') vscode.window.terminals.push({ name: `Claude Code: Sign In (${args[2] || 'Default'})` });
    return opens;
  };
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-sign', cwd: '/w', readSessionChanges: async () => ({ files: [] }) });
  c.options = () => [{ id: 'mode', value: 'default' }, ...(channel ? [{ id: 'channel', value: channel }] : [])];
  const listeners = new Set();
  const e = account ? { accountInfo: () => account(), onDidChangeAccountInfo: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } } : null;
  const posted = [];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => posted.push(m), passesWords: true, env });
  return { vscode, x, posted, read: () => { for (const fn of [...listeners]) fn(); }, of: (type) => posted.filter((m) => m.type === type),
    changed: (key) => { for (const fn of [...changes]) fn({ affectsConfiguration: (k) => k === key }); },
    closed: (i) => { const [t] = vscode.window.terminals.splice(i, 1); for (const fn of [...closes]) fn(t); },
    signIns: () => vscode.rec.commands.filter((a) => a[0] === 'agentTower.chat.signIn') };
}
const SIGN_IN_LINK = Object.freeze([{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }]);

test('the host signs in on the conversation\'s channel, Anthropic Console with its own sign-in, and tells the page whether a terminal opened', async () => {
  const t = host();
  t.x.onMessage({ type: 'claudeSignIn' });
  t.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  t.x.onMessage({ type: 'claudeSignIn', method: 'something-else' });
  await settle();
  assert.deepEqual(t.signIns(), [['agentTower.chat.signIn', 'claude', 'Work'], ['agentTower.chat.signIn', 'claude', 'Work', { method: 'console' }],
    ['agentTower.chat.signIn', 'claude', 'Work']]);
  assert.deepEqual(t.of('claudeSignInState'), [1, 2, 3].map(() => ({ type: 'claudeSignInState', state: 'pending' })));
  const lone = host({ channel: '', opens: false });
  lone.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  lone.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  assert.deepEqual(lone.signIns(), [['agentTower.chat.signIn', 'claude', undefined, { method: 'console' }], ['agentTower.chat.signIn', 'claude']]);
  assert.deepEqual(lone.of('claudeSignInState').pop(), { type: 'claudeSignInState', state: 'idle' }, 'no terminal opened');
  const broken = host({ opens: new Error('no terminal') });
  broken.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  assert.deepEqual(broken.of('claudeSignInState'), [{ type: 'claudeSignInState', state: 'idle' }], 'nor when the command failed');
  for (const h of [t, lone, broken]) h.x.dispose();
});

test('the account read again after the terminal\'s sign-in takes the page away when one was found, and sends it back to its ways in when none was', async () => {
  let links = SIGN_IN_LINK;
  const t = host({ account: () => ({ rows: [], links }) });
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(t.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }]);
  t.read();
  assert.deepEqual(t.of('claudeSignInState'), [], 'a sign-in the page did not start says nothing of one');
  t.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  t.read();
  assert.deepEqual(t.of('claudeSignInState').slice(-2), [{ type: 'claudeSignInState', state: 'pending' }, { type: 'claudeSignInState', state: 'idle' }], 'none found');
  assert.equal(t.of('claudeSignIn').length, 1, 'and the page stays');
  t.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  links = [];
  t.read();
  assert.deepEqual(t.posted.slice(-2), [{ type: 'claudeSignIn', needed: false }, { type: 'claudeSignInState', state: 'idle' }], 'one found: the page goes');
  t.x.dispose();
});

test('where the account is read again only when it changed, the sign-in\'s own terminal closing ends "Signing in…": back to the ways in, or Switch account\'s page put away', async () => {
  const t = host({ terminals: true, account: () => ({ rows: [], links: SIGN_IN_LINK }) });
  t.x.onMessage({ type: 'claudeReady' });
  t.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  await settle();
  assert.deepEqual(t.of('claudeSignInState'), [{ type: 'claudeSignInState', state: 'pending' }]);
  t.read();
  t.closed(0);
  assert.deepEqual(t.of('claudeSignInState'), [{ type: 'claudeSignInState', state: 'pending' }], 'neither an account read nor another terminal closing ends it');
  t.closed(0);
  assert.deepEqual(t.of('claudeSignInState').pop(), { type: 'claudeSignInState', state: 'idle' }, 'its own terminal closing does: none was found');
  assert.deepEqual(t.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }], 'and the page stays');
  t.x.dispose();

  const sw = host({ terminals: true, account: () => ({ rows: [], links: [], details: { signIn: { method: 'claudeAi', label: '', plan: '' } } }) });
  sw.x.onMessage({ type: 'claudeReady' });
  assert.equal(sw.x.run('login', ''), true);
  assert.deepEqual(sw.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }], 'Switch account shows the page');
  sw.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  sw.closed(1);
  assert.deepEqual(sw.posted.slice(-2), [{ type: 'claudeSignIn', needed: false }, { type: 'claudeSignInState', state: 'idle' }], 'its terminal closing puts the page away');
  sw.x.dispose();
});

test('after Cancel the page stays away until a turn is refused for want of a sign-in, even one refused as the last was', () => {
  const t = host({ account: () => ({ rows: [], links: SIGN_IN_LINK }) });
  t.x.onMessage({ type: 'claudeReady' });
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true });
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'again' } });
  assert.equal(t.of('claudeSignIn').length, 2, 'said once while it shows');
  t.x.onMessage({ type: 'claudeSignInClose' });
  t.x.onEvent({ type: 'turnEnd', reason: 'end' });
  assert.equal(t.of('claudeSignIn').length, 2, 'a turn that went through leaves it away, though no sign-in is found');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true }, 'a refused one brings it back');
  t.x.onMessage({ type: 'claudeSignInClose' });
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.equal(t.of('claudeSignIn').length, 4, 'and the next refused one, though the page would say the same');
  t.x.onMessage({ type: 'claudeSignInClose' });
  t.x.onMessage({ type: 'claudeReady' });
  assert.equal(t.of('claudeSignIn').length, 5, 'a page opened again shows it');
  t.x.dispose();
});

test('with CLAUDE_CODE_SKIP_AUTH_LOGIN on, in the environment or among the variables set for Claude Code\'s own extension, the page never shows, as the panel shows none', () => {
  const refused = { type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } };
  const off = host({ env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: '1' }, account: () => ({ rows: [], links: SIGN_IN_LINK }) });
  off.x.onMessage({ type: 'claudeReady' });
  off.x.onEvent(refused);
  assert.deepEqual(off.of('claudeSignIn'), [], 'neither for no sign-in found nor after a refused turn');
  let vars = [{ name: 'CLAUDE_CODE_SKIP_AUTH_LOGIN', value: 'true' }];
  const t = host({ account: () => ({ rows: [], links: SIGN_IN_LINK }), config: () => ({ 'claudeCode.environmentVariables': vars }) });
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(t.of('claudeSignIn'), [], 'nor with it among the official extension\'s variables');
  vars = [];
  t.changed('claudeCode.environmentVariables');
  assert.deepEqual(t.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }], 'the variable taken away, the page shows at once');
  vars = [{ name: 'CLAUDE_CODE_SKIP_AUTH_LOGIN', value: '1' }];
  t.changed('claudeCode.environmentVariables');
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'and goes when it is set again');
  const zero = host({ env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: '0' }, account: () => ({ rows: [], links: SIGN_IN_LINK }) });
  zero.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(zero.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }], 'a variable set to 0 leaves the page');
  for (const h of [off, t, zero]) h.x.dispose();
});

/* ---- the command ---- */

test('Sign In to an Agent, for Claude Code, takes the way of signing in: Anthropic Console adds the program\'s --console, nothing else adds anything', async () => {
  const fake = require('../host/fake-vscode');
  const { vscode } = fake.create();
  const terminals = [];
  vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
  const engine = (id, loginArgs) => ({ id, label: id, loginArgs, program: async () => `/bin/${id}`, channels: () => [{ name: 'Default', program: '', args: [], env: {} }] });
  const signIn = createSignIn({ vscode, engines: () => [engine('claude', ['auth', 'login']), engine('codex', ['login'])] });
  assert.equal(await signIn('claude', 'Default', { method: 'console' }), true);
  assert.equal(await signIn('claude', 'Default'), true);
  assert.equal(await signIn('claude', 'Default', { method: 'toString' }), true);
  assert.equal(await signIn('codex', 'Default', { method: 'console' }), true);
  assert.deepEqual(terminals.map((x) => [x.shellPath, x.shellArgs]), [
    ['/bin/claude', ['auth', 'login', '--console']], ['/bin/claude', ['auth', 'login']], ['/bin/claude', ['auth', 'login']], ['/bin/codex', ['login']]]);
  assert.match(read('index.js'), /registerCommand\(`\$\{brand\.prefix\}\.signIn`, \(engineId, channelName, how\) => signIn\(engineId, channelName, how\)\)/, 'the command passes the way on');
});

/* ---- a way in the managed settings force ---- */

test('a forceLoginMethod of the managed settings is the engine\'s forcedLogin, from a managed settings file or the MDM policy: claudeai or console, nothing for any other value or none', () => {
  const os = require('os');
  const A = require('../../../src/engines/claude/account.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'forced-home-'));
  const channels = () => [{ name: 'Claude Code', program: '', args: [], env: {} }];
  /* The answer of accountInfo() with the managed settings file holding `settings` (none for undefined) and the MDM
     policy `docs`; with and without a conversation in front. */
  const info = (settings, docs = []) => {
    const managed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'forced-managed-')), 'managed-settings.json');
    if (settings !== undefined) fs.writeFileSync(managed, JSON.stringify(settings));
    const a = A.createAccount({ channels, env: {}, home, managed, transcriptOf: () => '', managedSources: { peek: () => docs, onChange: () => ({ dispose() {} }) } });
    const conv = { id: 'b0a1c2d3-0000-4000-8000-00000000f00d', cwd: home, channel: () => 'Claude Code', on: () => () => {}, running: () => false };
    a.track(conv);
    try { return [a.accountInfo(''), a.accountInfo(conv.id)]; } finally { a.dispose(); }
  };
  for (const v of ['claudeai', 'console']) {
    const [none, shown] = info({ forceLoginMethod: v });
    assert.deepEqual([none.forcedLogin, shown.forcedLogin], [v, v], `${v} from the managed settings file`);
  }
  for (const v of ['gateway', 'claude.ai', '', 7]) assert.equal(info({ forceLoginMethod: v })[1].forcedLogin, undefined, `not for ${JSON.stringify(v)}`);
  const [plain] = info(undefined);
  assert.equal('forcedLogin' in plain, false, 'nothing without one');
  assert.equal(info({ env: {} })[1].forcedLogin, undefined, 'nor with managed settings that force nothing');
  const mdm = { id: 'profile', kind: 'mdm', from: 'the configuration profile', present: true, settings: { forceLoginMethod: 'console' } };
  assert.equal(info(undefined, [mdm])[1].forcedLogin, 'console', 'from the MDM policy');
  assert.equal(info({ forceLoginMethod: 'claudeai' }, [mdm])[1].forcedLogin, 'console', 'the MDM policy over the file');
  assert.deepEqual([A.forcedLoginOf({ login: { value: 'console', from: 'x' } }), A.forcedLoginOf({ login: null }), A.forcedLoginOf(null)], ['console', '', '']);
});

test('the host gives the page the way in the engine says is forced, and draws the page again when that changes; only while the page is wanted', () => {
  let forced = 'console';
  let links = SIGN_IN_LINK;
  const t = host({ account: () => ({ rows: [], links, ...(forced === undefined ? {} : { forcedLogin: forced }) }) });
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(t.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true, forced: 'console' }]);
  t.read();
  assert.equal(t.of('claudeSignIn').length, 1, 'said once while it is the same');
  forced = 'claudeai';
  t.read();
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, forced: 'claudeai' }, 'a change draws the page again');
  forced = 'gateway';
  t.read();
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true }, 'a way the panel does not take forces nothing');
  forced = 'console';
  t.read();
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true, forced: 'console' }, 'with the refused turn\'s line');
  links = [];
  t.x.onEvent({ type: 'turnEnd', reason: 'end' });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'no way said once the page goes');
  t.x.dispose();
  const plain = host({ account: () => ({ rows: [], links: SIGN_IN_LINK }) });
  plain.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(plain.of('claudeSignIn'), [{ type: 'claudeSignIn', needed: true }], 'nothing forced, nothing said of it');
  plain.x.dispose();
});

test('with a way in forced, the page lists it alone in the primary colour with the guide, and says it is pre-selected in place of the question, in the panel\'s words', () => {
  const p = claudePage();
  p.part.onMessage({ type: 'claudeSignIn', needed: true, forced: 'console' });
  let box = p.box();
  assert.deepEqual(texts(box), ['Claude Code', 'Sign-in method pre-selected: API usage billing (Anthropic Console)',
    'Anthropic Console', 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.',
    'Bedrock, Foundry, or Vertex', 'Setup guide', 'Cancel']);
  assert.equal(byCls(box, 'signin-question'), null, 'no question');
  assert.equal(byCls(box, 'signin-preselected').tagName, 'P');
  assert.deepEqual(byCls(box, 'signin-methods').children.filter((n) => cls(n, 'signin-method')).map((n) => n.className), ['signin-method main', 'signin-method'],
    'the forced way is the main card');
  button(box, 'Anthropic Console').click();
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignIn', method: 'console' });
  p.part.onMessage({ type: 'claudeSignInState', state: 'idle' });
  p.part.onMessage({ type: 'claudeSignIn', needed: true, failed: true, forced: 'claudeai' });
  box = p.box();
  const t = texts(box);
  assert.deepEqual(t.filter((x) => x !== 'The last request was refused.' && !x.startsWith('Select Cancel') && x !== 'Troubleshooting'),
    ['Claude Code', 'Sign-in method pre-selected: Claude subscription (claude.ai account)', 'Claude.ai subscription', 'Individual, Team, or Enterprise',
      'Bedrock, Foundry, or Vertex', 'Setup guide', 'Cancel']);
  assert.ok(t.indexOf('Sign-in method pre-selected: Claude subscription (claude.ai account)') < t.indexOf('The last request was refused.')
    && t.indexOf('Troubleshooting') < t.indexOf('Claude.ai subscription'), 'the pre-selected way, then why the last turn was refused, then the ways in');
  button(box, 'Claude.ai subscription').click();
  assert.deepEqual(p.sent.pop(), { type: 'claudeSignIn' });
  p.part.onMessage({ type: 'claudeSignInState', state: 'idle' });
  p.part.onMessage({ type: 'claudeSignIn', needed: true, forced: 'gateway' });
  assert.ok(texts(p.box()).includes('How do you want to sign in?') && button(p.box(), 'Anthropic Console'), 'a way the panel does not take: all the ways');
  p.part.onMessage({ type: 'claudeSignIn', needed: true });
  assert.equal(byCls(p.box(), 'signin-preselected'), null, 'and none once nothing is forced');
  assert.deepEqual(Claude.methodsFor('console').map((m) => [m.id, !!m.primary]), [['console', true], ['cloud', false]]);
  assert.equal(Claude.methodsFor('toString'), Claude.METHODS);
});

test('the pre-selected way is in the strong ink at the page\'s size, as the panel\'s new look has its only line', () => {
  const m = CSS.match(/(?:^|\n|\})\s*\.signin-preselected\s*\{([^}]*)\}/);
  assert.ok(m, '.signin-preselected');
  assert.match(m[1], /color:\s*var\(--signin-ink-strong\);[\s\S]*font-weight:\s*600;/);
  assert.doesNotMatch(m[1], /font-size/);
});
