// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The card a Claude Code page shows over its message box while Claude Code has no sign-in (media/claude-extras.js,
 * chat/src/host/claude-extras.js), as the Claude Code panel asks "How do you want to sign in?": Claude.ai subscription,
 * Anthropic Console, and Bedrock, Foundry, or Vertex, each with the line under it; what each does; and a Codex page,
 * which keeps its own sign-in.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const H = require('../../src/host/claude-extras');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

function makeDocument() {
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.style = {};
      this.dataset = {};
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type) { for (const fn of this.listeners[type] || []) fn({ type, target: this, preventDefault() {}, stopPropagation() {} }); }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

function page() {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  const posted = [];
  const links = [];
  const cl = X.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'),
    now: () => 0, mode: () => 'default', openLink: (u) => links.push(u), notice: () => {} });
  return { doc, cl, dock, form, posted, links };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);

test('the card asks "How do you want to sign in?" with the panel\'s ways in its order, each with the line under it', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeSignIn', needed: true });
  const card = byClass(p.dock, 'cl-sign-in');
  assert.equal(p.dock.childNodes.indexOf(card), p.dock.childNodes.indexOf(p.form) - 1, 'over the message box');
  assert.equal(byClass(card, 'cl-offer-title').textContent, 'Sign in to Claude Code');
  assert.deepEqual(card.querySelectorAll('.cl-offer-text').map((n) => n.textContent), ['How do you want to sign in?']);
  const ways = byClass(card, 'perm-actions').childNodes.map((n) => [n.tagName, n.textContent, n.className]);
  assert.deepEqual(ways, [
    ['BUTTON', 'Claude.ai subscription', 'primary'], ['P', 'Individual, Team, or Enterprise', 'cl-help cl-sign-in-way'],
    ['BUTTON', 'Anthropic Console', ''], ['P', 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.', 'cl-help cl-sign-in-way'],
    ['BUTTON', 'Bedrock, Foundry, or Vertex', ''], ['P', 'Setup guide', 'cl-help cl-sign-in-way'],
  ]);
  const buttons = byClass(card, 'perm-actions').querySelectorAll('BUTTON');
  assert.ok(buttons[2].querySelector('.codicon-link-external') && !buttons[0].querySelector('.codicon-link-external'), 'the guide opens outside, as its mark says');
  assert.equal(p.doc.body.textContent.includes('Sign in in a terminal'), false, 'the old words are gone');
});

test('Claude.ai subscription and Anthropic Console go to the host; Bedrock, Foundry, or Vertex opens the setup guide', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeSignIn', needed: true });
  const [claudeAi, consoleWay, cloud] = byClass(p.dock, 'cl-sign-in').querySelectorAll('BUTTON').filter((b) => !b.classList.contains('cl-icon-btn'));
  claudeAi.fire('click');
  consoleWay.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeSignIn'), [{ type: 'claudeSignIn' }, { type: 'claudeSignIn', method: 'console' }]);
  cloud.fire('click');
  assert.deepEqual(p.links, ['https://code.claude.com/docs/en/vs-code#use-third-party-providers']);
  assert.equal(p.posted.filter((m) => m.type === 'claudeSignIn').length, 2, 'the guide asks the host for no sign-in');
});

test('after a turn that ended for want of a sign-in the card says the request was refused over the question', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  const lines = byClass(p.dock, 'cl-sign-in').querySelectorAll('.cl-offer-text');
  assert.deepEqual(lines.map((n) => n.textContent), ['The last request was refused. If your sign-in expired, sign in again.', 'How do you want to sign in?']);
  assert.equal(lines[0].getAttribute('role'), 'alert');
  p.cl.onMessage({ type: 'claudeSignIn', needed: false });
  assert.equal(byClass(p.dock, 'cl-sign-in'), null);
});

function host({ channel = 'Work' } = {}) {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-sign';
  c.cwd = '/w';
  c.readSessionChanges = async () => ({ files: [] });
  c.options = () => [{ id: 'mode', value: 'default' }, ...(channel ? [{ id: 'channel', value: channel }] : [])];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => null, post: () => {}, passesWords: true });
  return { vscode, x, signIns: () => vscode.rec.commands.filter((a) => a[0] === 'agentTower.chat.signIn') };
}
const settle = () => new Promise((r) => setImmediate(r));

test('the host signs in on the conversation\'s channel; Anthropic Console asks Sign In to Claude Code for its own sign-in', async () => {
  const t = host();
  t.x.onMessage({ type: 'claudeSignIn' });
  t.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  t.x.onMessage({ type: 'claudeSignIn', method: 'something-else' });
  await settle();
  assert.deepEqual(t.signIns(), [['agentTower.chat.signIn', 'claude', 'Work'], ['agentTower.chat.signIn', 'claude', 'Work', { method: 'console' }],
    ['agentTower.chat.signIn', 'claude', 'Work']]);
  const lone = host({ channel: '' });
  lone.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  lone.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  assert.deepEqual(lone.signIns(), [['agentTower.chat.signIn', 'claude', undefined, { method: 'console' }], ['agentTower.chat.signIn', 'claude']]);
  t.x.dispose();
  lone.x.dispose();
});

test('a card shown while no sign-in is found takes the refused line once a turn fails for want of one, and loses it after a turn that does not', () => {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: 'conv-sign2', cwd: '/w', readSessionChanges: async () => ({ files: [] }) });
  const e = { accountInfo: () => ({ rows: [], links: [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }] }), onDidChangeAccountInfo: () => ({ dispose() {} }) };
  const posted = [];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => posted.push(m), passesWords: true });
  const cards = () => posted.filter((m) => m.type === 'claudeSignIn');
  x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(cards(), [{ type: 'claudeSignIn', needed: true }]);
  x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.deepEqual(cards().pop(), { type: 'claudeSignIn', needed: true, failed: true });
  x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'again' } });
  assert.equal(cards().length, 2, 'said once');
  x.onEvent({ type: 'turnEnd', reason: 'end' });
  assert.deepEqual(cards().pop(), { type: 'claudeSignIn', needed: true }, 'still no sign-in: the card stays, without the line');
  x.dispose();
});

test('a Codex page draws none of this card: only a Claude Code page has this part, and Codex keeps its own sign-in', () => {
  const PAGE_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(PAGE_JS, /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \? window\.ClaudeExtras\.create\(/);
  const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(HOST, /const clExtras = conv\.engine === 'claude' \? require\('\.\/src\/host\/claude-extras'\)/, 'nor does a Codex conversation\'s host');
});
