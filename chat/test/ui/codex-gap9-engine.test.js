// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's own pages have that a Codex page here now has too:
 *   - the sidebar's sign-in page while Codex has no credentials and its provider takes an OpenAI sign-in
 *     (media/codex-signin.js): "Codex" over Sign in with ChatGPT, Use API Key and More options with Use device code,
 *     each doing what Codex's does, and the step Codex's page shows after a sign-in;
 *   - the prompt to reconnect an MCP server whose sign-in expired (media/codex-mcp-reauth.js);
 *   - New Codex Conversation in the Sidebar in the right-click menu of the sidebar's Codex page, after Cut, Copy and
 *     Paste, as Codex's New Chat in ChatGPT Sidebar is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const signIn = require('../../media/codex-signin.js');
const reauthPage = require('../../media/codex-mcp-reauth.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

/* ---- a stand-in DOM ---- */

class Node {
  constructor(tag, cls, text) {
    this.tagName = String(tag).toUpperCase(); this.className = cls || ''; this.children = []; this.parentNode = null; this.dataset = {}; this.hidden = false;
    this.disabled = false; this.title = ''; this.type = ''; this.attrs = {}; this.listeners = {}; this.ownText = text == null ? '' : String(text); this.value = '';
    this.placeholder = ''; this.html = '';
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
  set innerHTML(h) { this.children = []; this.html = String(h); }
  get innerHTML() { return this.html; }
  insertAdjacentHTML(_w, h) { this.html += String(h); }
  append(...n) { for (const c of n) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c); c.parentNode = this; this.children.push(c); } }
  prepend(...n) { for (const c of n.reverse()) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c); c.parentNode = this; this.children.unshift(c); } }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  focus() { if (this.doc) this.doc.activeElement = this; }
  select() {}
  click() { if (this.disabled) return; for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, preventDefault() {}, target: this }); }
  fire(type, extra = {}) { for (const fn of this.listeners[type] || []) fn({ preventDefault() {}, stopPropagation() {}, target: this, ...extra }); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.tagName === 'BODY'; }
  all(test, out = []) { if (test(this)) out.push(this); for (const c of this.children) if (c.all) c.all(test, out); return out; }
  find(test) { return this.all(test)[0] || null; }
}
function domOf() {
  const doc = { body: new Node('body'), activeElement: null, createTextNode: (t) => new Node('#text', '', t) };
  doc.createElement = (tag) => { const n = new Node(tag); n.doc = doc; return n; };
  return doc;
}
const button = (root, words) => root.find((n) => n.tagName === 'BUTTON' && n.textContent === words);
/* The words the page shows, in order: each element's own words, then its children's. */
const texts = (root) => root.all((n) => !!n.ownText).map((n) => n.ownText);

/* ---- the sign-in page ---- */

function signInPage() {
  const doc = domOf();
  const sent = [];
  const later = [];
  const part = signIn.create({ api: { postMessage: (m) => sent.push(m) }, doc, setTimeout: (fn, ms) => later.push([fn, ms]) });
  return { part, doc, sent, later, box: () => doc.body.find((n) => n.id === 'cxSignIn') };
}

test('the sign-in page shows only while the host says Codex wants a sign-in, laid over the home page with Codex\'s ways in', () => {
  const { part, box } = signInPage();
  assert.equal(box().hidden, true, 'nothing before the host says');
  part.onMessage({ type: 'homeCodex', on: true });
  assert.equal(box().hidden, true, 'a Codex home page that is signed in has none');
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  assert.equal(box().hidden, false);
  assert.deepEqual(texts(box()).filter((t) => t !== 'Use device code'), ['Codex', 'Sign in with ChatGPT', 'Use API Key', 'More options'], 'Codex\'s page: the title, then its ways in');
  const fold = box().find((n) => /cx-signin-fold/.test(n.className));
  assert.equal(fold.className.includes('open'), false, 'Use device code is folded away until More options');
  part.onMessage({ type: 'homeCodex', on: false });
  assert.equal(box().hidden, true, 'another agent\'s home page has none');
});

test('More options shows Use device code and becomes Less options; the device code sign-in shows the code, copies it, and Open browser opens its page', () => {
  const { part, box, sent, later } = signInPage();
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  button(box(), 'More options').click();
  assert.ok(box().find((n) => /cx-signin-fold open/.test(n.className)));
  assert.ok(button(box(), 'Less options'));
  button(box(), 'Use device code').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'deviceCode' });
  part.onMessage({ type: 'homeSignInState', state: 'device', loginId: 'l1', userCode: 'ABCD-1234', url: 'https://auth.openai.com/codex/device' });
  assert.deepEqual(texts(box()), ['Codex', 'To use a device code to log in, click the open browser button and paste the code below.', 'Device code', 'ABCD-1234', 'Cancel', 'Open browser']);
  box().find((n) => n.className === 'cx-signin-copy').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'copy', text: 'ABCD-1234' });
  assert.equal(box().find((n) => n.className === 'cx-signin-copy').title, 'Copied', 'Copy says Copied for a while');
  assert.equal(later.pop()[1], 2000);
  button(box(), 'Open browser').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'open', url: 'https://auth.openai.com/codex/device' });
  button(box(), 'Cancel').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'cancel', loginId: 'l1' });
  part.onMessage({ type: 'homeSignInState', state: 'idle' });
  assert.ok(button(box(), 'Sign in with ChatGPT'), 'cancelled, the ways in again');
});

test('Sign in with ChatGPT leaves only Cancel Sign-in while Codex waits, and a sign-in that ends well shows the step after it once', () => {
  const { part, box, sent } = signInPage();
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  button(box(), 'Sign in with ChatGPT').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'chatgpt' });
  part.onMessage({ type: 'homeSignInState', state: 'pending', loginId: 'l2' });
  assert.deepEqual(texts(box()), ['Codex', 'Cancel Sign-in']);
  part.onMessage({ type: 'homeSignInState', state: 'done', kind: 'chatgpt', accepted: [] });
  assert.equal(part.state().view, 'legal');
  assert.deepEqual(texts(box()).filter((t) => !/^\s*$/.test(t)), ['Decide how much autonomy you want to grant', 'For more details, see the ', 'Codex docs', 'Codex can make mistakes',
    'Review the code it writes and commands it runs', 'Powered by your ChatGPT account', 'Uses your plan’s rate limits and ', 'training data preferences', 'Continue'], 'Codex\'s three lines and Continue');
  part.onMessage({ type: 'homeCodex', on: true });
  assert.equal(part.state().view, 'legal', 'the home page drawn anew under it keeps the step until Continue');
  button(box(), 'Continue').click();
  assert.deepEqual(sent.slice(-2), [{ type: 'homeSignIn', how: 'accepted', kind: 'chatgpt' }, { type: 'homeSignIn', how: 'refresh' }]);
  assert.equal(box().hidden, true, 'then the home page');
  const again = signInPage();
  again.part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  again.part.onMessage({ type: 'homeSignInState', state: 'done', kind: 'apiKey', accepted: ['apiKey'] });
  assert.deepEqual(again.sent.pop(), { type: 'homeSignIn', how: 'refresh' }, 'a way of signing in whose step was seen goes to the home page at once');
});

test('Use API Key asks for the key OPENAI_API_KEY holds, OK gives the key to Codex only when there is one, and Cancel goes back', () => {
  const { part, box, sent } = signInPage();
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  button(box(), 'Use API Key').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'envKey' });
  assert.deepEqual(texts(box()), ['Codex', 'Enter your OpenAI API key', 'Cloud chats disabled with API key', 'Get API Key', 'Cancel', 'OK']);
  const input = box().find((n) => n.tagName === 'INPUT');
  assert.equal(input.placeholder, 'sk-...');
  assert.equal(button(box(), 'OK').disabled, true, 'OK waits for a key');
  part.onMessage({ type: 'homeSignInKey', value: 'sk-from-env' });
  assert.equal(box().find((n) => n.tagName === 'INPUT').value, 'sk-from-env', 'the key the environment holds is put in');
  const typed = box().find((n) => n.tagName === 'INPUT');
  typed.value = ' sk-typed ';
  typed.fire('input');
  assert.equal(button(box(), 'OK').disabled, false);
  button(box(), 'OK').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'apiKey', apiKey: 'sk-typed' });
  box().find((n) => n.className.includes('cx-signin-getkey')).fire('click');
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'open', url: 'https://platform.openai.com/api-keys' });
  part.onMessage({ type: 'homeSignInState', state: 'idle' });
  button(box(), 'Cancel').click();
  assert.ok(button(box(), 'Sign in with ChatGPT'));
  assert.equal(signIn.keyReady({ key: '   ' }), false);
});

test('the home page embeds the sign-in page and its style, and the sign-in page has no New Chat in its right-click menu', () => {
  const sidebar = require('../../src/host/chat-sidebar');
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.ok(html.includes('root.CodexSignIn = api'), 'media/codex-signin.js is embedded');
  assert.ok(html.includes('.cx-signin {'), 'and media/codex-signin.css');
  assert.match(html, /if \(m\.on && !m\.signIn\) html\.dataset\.vscodeContext = JSON\.stringify\(\{ agentTowerCodexNewChatMenu: true \}\); else delete html\.dataset\.vscodeContext;/);
});

/* ---- the MCP server's prompt ---- */

function reauthWith() {
  const doc = domOf();
  global.document = doc;
  const sent = [];
  const later = [];
  const el = (tag, cls, text) => { const n = new Node(tag, cls, text); n.doc = doc; return n; };
  const icon = (name) => new Node('i', `codicon codicon-${name}`);
  const part = reauthPage.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, document: doc, setTimeout: (fn, ms) => later.push([fn, ms]) });
  const toasts = () => doc.body.all((n) => /^cx-toast /.test(n.className)).map((n) => [n.className.replace('cx-toast ', ''), texts(n).join('|')]);
  return { part, doc, sent, later, toasts };
}

test('each MCP server Codex lists as wanting a new sign-in has Codex\'s warning at the top of the page, with Reconnect and its x', () => {
  const { part, sent, toasts, doc } = reauthWith();
  assert.equal(part.onMessage({ type: 'codexMcpReauth', servers: ['docs'] }), true);
  assert.deepEqual(toasts(), [['warning', 'Reconnect MCP server “docs”|Authentication expired. Reconnect to keep using this MCP server|Reconnect']]);
  const go = button(doc.body, 'Reconnect');
  go.click();
  assert.deepEqual(sent.pop(), { type: 'codexMcpReconnect', server: 'docs' });
  part.onMessage({ type: 'codexMcpReauthBusy', server: 'docs', busy: true });
  const busy = doc.body.find((n) => n.className === 'cx-toast-action');
  assert.deepEqual([busy.disabled, busy.children[0].className], [true, 'codicon codicon-loading codicon-modifier-spin'], 'busy while the sign-in starts');
  part.onMessage({ type: 'codexMcpReauthBusy', server: 'docs', busy: false });
  part.onMessage({ type: 'codexMcpReauth', servers: ['notes', 'docs'] });
  assert.deepEqual(toasts().map((t) => t[1].split('|')[0]), ['Reconnect MCP server “notes”', 'Reconnect MCP server “docs”'], 'the newest first');
  doc.body.find((n) => n.dataset.server === 'notes').find((n) => /cx-toast-x/.test(n.className)).click();
  assert.deepEqual(part.shown(), ['docs'], 'its x closes it on this page');
  part.onMessage({ type: 'codexMcpReauth', servers: ['notes', 'docs'] });
  assert.deepEqual(part.shown(), ['docs'], 'and it is not prompted for again while Codex still lists it');
  part.onMessage({ type: 'codexMcpReauth', servers: ['docs'] });
  part.onMessage({ type: 'codexMcpReauth', servers: ['docs', 'notes'] });
  assert.deepEqual(part.shown(), ['docs', 'notes'], 'listed anew, it is prompted for again');
  part.onMessage({ type: 'codexMcpReauth', servers: [] });
  assert.deepEqual(toasts(), [], 'signed in again, the prompts go');
});

test('Codex\'s red notes show above the prompts for a while', () => {
  const { part, toasts, later, doc } = reauthWith();
  part.onMessage({ type: 'codexMcpReauth', servers: ['tracker'] });
  part.onMessage({ type: 'codexMcpReauthNote', text: 'Authentication for MCP server “tracker” was not completed' });
  assert.deepEqual(toasts().map((t) => t[0]), ['danger', 'warning']);
  const [run, ms] = later.pop();
  assert.equal(ms, 5000, 'Codex\'s toasts stay five seconds');
  const stack = doc.body.find((n) => n.className === 'cx-toasts');
  stack.fire('mouseenter');
  run();
  assert.deepEqual(toasts().map((t) => t[0]), ['danger', 'warning'], 'not while the pointer is on them');
  stack.fire('mouseleave');
  later.pop()[0]();
  assert.deepEqual(toasts().map((t) => t[0]), ['warning'], 'and then for the time it had');
  assert.equal(part.onMessage({ type: 'codexSkills' }), false, 'other messages are the composer\'s');
});

test('the composer makes the prompt and hands it its messages, and a Codex page loads it before the composer', () => {
  const composer = read('media', 'codex-composer.js');
  assert.match(composer, /const reauth = typeof self !== 'undefined' && self\.CodexMcpReauth \? self\.CodexMcpReauth\.create\(deps\) : null;/);
  assert.match(composer, /if \(reauth && reauth\.onMessage\(m\)\) return;/);
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.match(panel, /<script src="\$\{media\('codex-mcp-reauth\.js'\)\}"><\/script>\n<script src="\$\{media\('codex-undo\.js'\)\}"><\/script>/);
  assert.match(panel, /<link rel="stylesheet" href="\$\{media\('codex-mcp-reauth\.css'\)\}">/);
});

/* ---- the right-click menu ---- */

test('the sidebar\'s Codex page has New Codex Conversation in the Sidebar in its right-click menu, after Cut, Copy and Paste, as Codex\'s New Chat', () => {
  const menu = PKG.contributes.menus['webview/context'];
  const item = menu.filter((e) => e.command === 'agentTower.chat.newCodexConversationInSidebar');
  assert.deepEqual(item, [{ command: 'agentTower.chat.newCodexConversationInSidebar',
    when: "(webviewId == 'agentTower.chat.sidebar' || webviewId == 'agentTower.chat.sidebarSecondary') && agentTowerCodexNewChatMenu" }],
  'only in the sidebar\'s view, with no group of its own, so that it comes after the clipboard\'s three as Codex\'s does');
  const cmd = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.newCodexConversationInSidebar');
  assert.equal(cmd.title, 'New Codex Conversation in the Sidebar');
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.match(panel, /<html lang="en"\$\{engine === 'codex' \? ` data-vscode-context='\{"agentTowerCodexNewChatMenu":true\}'` : ''\}>/, 'a Codex conversation\'s page says so on its root, which the page\'s own menu context keeps');
});
