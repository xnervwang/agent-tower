// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Codex conversation's page, matched to a new chat in Codex's composer (openai.chatgpt 26.1215) except where it
 * differs on purpose: for a model Codex does not list, the pill shows the model's own name where Codex's says Custom,
 * cut short past 200px with the whole name on its hover (media/codex-chrome.js pillName, codex-chrome.css); and the
 * first message is held back while Codex reads the settings of the folder, as Codex's composer holds it: the host says
 * so (src/host/codex-composer.js codexFirstHold), the send button is Codex's spinner with its hover "Loading…"
 * (media/codex-composer.js, media/codex-cmds.js), and the message stays in the box and goes once the hold is over.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CH = require(path.join(ROOT, 'media', 'codex-chrome.js'));
const CX = require(path.join(ROOT, 'media', 'codex-composer.js'));
const CC = require(path.join(ROOT, 'media', 'codex-cmds.js'));
const HOST = require(path.join(ROOT, 'src', 'host', 'codex-composer.js'));
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const BOX_SHEET = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const BEDROCK = 'openai.gpt-oss-120b-1:0';

test('for a model Codex does not list, the pill shows its own name where Codex\'s composer says Custom', () => {
  assert.equal(CH.pillName(`codex/${BEDROCK}`, null), BEDROCK, 'a Bedrock model as config.toml writes it');
  assert.equal(CH.pillName('codex/gpt-test', null), 'gpt-test', 'not cut into Codex\'s words for its own models');
  assert.deepEqual(CH.pillWords(`codex/${BEDROCK}`, null, 'low'), { model: BEDROCK, effort: 'Light' }, 'with the effort after it');
  assert.equal(CH.pillName('codex/gpt-5.5', { id: 'codex/gpt-5.5', name: 'GPT-5.5' }), '5.5', 'a listed model as Codex\'s composer names it');
  assert.equal(CH.modelWords(`codex/${BEDROCK}`, null, 'low').model, 'Custom', 'modelWords keeps Codex\'s own naming, Custom');
});

test('the pill paints that name, marks it to be cut short, and its hover shows it whole', () => {
  assert.match(OWN, /const w = pillWords\(current, shown, effort && effort\.value\);/, 'paintModel names the model with pillWords');
  assert.match(OWN, /pillOwn = shown \? '' : w\.model;/, 'and keeps the name of one Codex does not list');
  assert.match(OWN, /if \(name && pillOwn && name\.dataset\.cxOwn === undefined\) name\.dataset\.cxOwn = '';/, 'marking it');
  assert.match(OWN, /return \[\.\.\.\(pillOwn \? \[pillOwn\] : \[\]\), \[words, \{ kbd: key \}\]\];/, 'the hover has the whole name over Codex\'s words');
  const rule = /body\.cx-chrome #model \.model-name\[data-cx-own\] \{([^}]*)\}/.exec(SHEET);
  assert.ok(rule, 'the sheet has a rule for it');
  for (const d of ['max-width: 200px', 'overflow: hidden', 'white-space: nowrap', 'text-overflow: ellipsis']) assert.ok(rule[1].includes(d), `cut short: ${d}`);
});

/* Stand-ins for the page's elements: children, classes, attributes, dataset and listeners. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', id: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', style: {},
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); }, remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        contains: (c) => list().includes(c), toggle: (c, on) => { const want = on === undefined ? !list().includes(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; } };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') k.parent = this; this.children.push(k); } },
    prepend(...kids) { for (const k of kids) { if (k && typeof k === 'object') k.parent = this; this.children.unshift(k); } },
    insertBefore(k, ref) { k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    all() { const out = []; const walk = (n) => { for (const c of n.children) if (c && typeof c === 'object') { out.push(c); walk(c); } }; walk(this); return out; },
    querySelector(sel) {
      if (sel.startsWith('#')) return this.all().find((x) => x.id === sel.slice(1)) || null;
      if (sel.startsWith('.')) return this.all().find((x) => x.classList.contains(sel.slice(1))) || null;
      return null;
    },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e._text = String(text); return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);

function page() {
  global.document = { body: fakeEl('body'), createElement: (t) => fakeEl(t), addEventListener() {} };
  global.self = global;
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const send = el('button', 'send-btn');
  send.id = 'send';
  send.append(icon('arrow-up'));
  form.append(el('textarea'), send);
  dock.append(form);
  let submits = 0;
  form.requestSubmit = () => { submits++; };
  const posted = [];
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false }) };
  const part = CX.create({ api: { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} }, input: el('textarea'), dock, form, el, icon,
    matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {}, stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {},
    openMenu() {}, hasCommand: () => true, entries: () => [] });
  delete self.CodexMcpReauth;
  return { part, send, submits: () => submits };
}

test('while the host holds the first message back, the send button is Codex\'s spinner and a message sent waits in the box', () => {
  const p = page();
  assert.equal(p.part.refuse(), false, 'before the host says so, nothing is held back');
  p.part.onMessage({ type: 'codexFirstHold', on: true });
  const spin = p.send.querySelector('.cx-send-reading');
  assert.deepEqual([p.send.dataset.cxReading, p.send.getAttribute('aria-disabled'), !!spin && spin.classList.contains('codicon-loading') && spin.classList.contains('codicon-modifier-spin')],
    ['', 'true', true], 'the button is marked as reading, with Codex\'s spinning mark');
  assert.equal(p.part.refuse(), true, 'a message sent now is held back');
  assert.equal(p.submits(), 0, 'and does not go');
  p.part.onMessage({ type: 'codexFirstHold', on: true });
  assert.equal(p.send.all().filter((c) => c.classList.contains('cx-send-reading')).length, 1, 'told again, it has one spinner');
  p.part.onMessage({ type: 'codexFirstHold', on: false });
  assert.deepEqual([p.send.dataset.cxReading, p.send.getAttribute('aria-disabled'), !!p.send.querySelector('.cx-send-reading'), p.submits()], [undefined, null, false, 1],
    'once the hold is over the send button is back and the message held back goes by itself, as Codex\'s composer sends it');
  assert.equal(p.part.refuse(), false, 'and messages go again');
  p.part.onMessage({ type: 'codexFirstHold', on: true });
  p.part.onMessage({ type: 'codexFirstHold', on: false });
  assert.equal(p.submits(), 1, 'with nothing held back, nothing is sent when it is over');
});

test('chat.js asks the part before it sends, and the sheet draws the spinner in place of the arrow', () => {
  assert.match(PAGE, /if \(CX && typeof CX\.refuse === 'function' && CX\.refuse\(\)\) return;/, 'submit() asks refuse()');
  assert.match(BOX_SHEET, /#send\[data-cx-reading\] > :not\(\.cx-send-reading\) \{\s*display: none;/, 'the arrow gives way to the spinner');
});

test('the send button\'s hover is Codex\'s "Loading…" while the first message is held back', () => {
  const btn = fakeEl('button');
  const input = fakeEl('textarea');
  global.window = { addEventListener() {} };
  const part = CC.create({ api: { postMessage() {} }, form: null, input, busy: () => false, effort: () => '', entries: () => [], now: () => 0, repaint() {}, goal: () => null });
  part.placeholder(input, btn);
  assert.equal(btn.title, '', 'Codex\'s send button has no hover of its own');
  btn.dataset.cxReading = '';
  part.placeholder(input, btn);
  assert.deepEqual([btn.title, btn.getAttribute('aria-busy')], ['Loading\u2026', 'true'], 'while it reads, Codex\'s words');
  delete btn.dataset.cxReading;
  part.placeholder(input, btn);
  assert.deepEqual([btn.title, btn.getAttribute('aria-busy')], ['', null], 'and none after');
});

test('the host tells the page whether the conversation holds its first message back, and again as its options change', async () => {
  const listeners = [];
  let holds = true;
  const conversation = { id: '01a20000-0000-7000-8000-0000000c0009', cwd: '/w', holdsFirstMessage: () => holds, on: (fn) => { listeners.push(fn); return { dispose() {} }; } };
  const posts = [];
  const c = HOST.createCodexComposer({ conversation, engine: () => ({}), post: (m) => posts.push(m), vscode: { Uri: { file: (p) => ({ fsPath: p }) }, window: {} } });
  c.onMessage({ type: 'codexReady' });
  const said = () => posts.filter((m) => m && m.type === 'codexFirstHold').map((m) => m.on);
  assert.deepEqual(said(), [true], 'once the page is up');
  for (const fn of listeners) fn({ type: 'options', options: [] });
  assert.deepEqual(said(), [true], 'and not again while the hold does not change');
  holds = false;
  for (const fn of listeners) fn({ type: 'options', options: [] });
  assert.deepEqual(said(), [true, false], 'and when it is over');
  if (typeof c.dispose === 'function') c.dispose();
});

test('a warning toast of the engine, as Codex\'s warning that a model has no metadata, reaches the page at the warning level', () => {
  const HOST_CHROME = fs.readFileSync(path.join(ROOT, 'src', 'host', 'codex-chrome.js'), 'utf8');
  assert.match(HOST_CHROME, /say\(\{ type: 'note', text: ev\.text\.slice\(0, 500\), \.\.\.\(ev\.level === 'warning' \? \{ level: 'warning' \} : \{\}\) \}\)/, 'the host keeps the level');
  assert.match(PAGE, /showNote\(typeof m\.text === 'string' \? m\.text : '', m\.level\);/, 'the page draws a note at the level it is given');
  const REAUTH = require(path.join(ROOT, 'media', 'codex-mcp-reauth.js'));
  assert.equal(REAUTH.levelOf('Model metadata for `gpt-test` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.', 'warning'), 'warning',
    'a note given the warning level is drawn as a warning');
});
