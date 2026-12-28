// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Fix button of What's contributing to your limits usage? in a Claude Code page's Account and usage, as Claude
 * Code's panel has it: the engine keeps each window's fix from the program's get_usage answer (src/engines/claude/
 * account.js behaviorsOf), the page words its button as the panel does and draws it under the period's advice unless
 * the conversation cannot take messages from here now (media/claude-extras.js insightsView, drawInsights), and a press
 * closes the dialog and has the host ask get_usage again and send the fix's messages in turn, or say in the panel's
 * warning that the fix was not fully sent (src/host/claude-extras.js usageFix).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-usage-fix-home-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
delete process.env.CLAUDE_CONFIG_DIR;
process.on('exit', () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* left for the system to clear */ } });
const account = require('../../../src/engines/claude/account.js');
const X = require('../../media/claude-extras.js');
const H = require('../../src/host/claude-extras');
const { createFakeVscode } = require('./fake-vscode');
const chatText = require('./page-text');

const NOW = Date.parse('2026-12-15T12:00:00Z');
const settle = () => new Promise((r) => setTimeout(r, 20));

/* The program's get_usage answer of `behaviors`: the day's advice with a fix of one of its two, the week's with none. */
const BEHAVIORS = {
  day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 12 }], skills: [{ name: 'release-notes', pct: 22.6 }],
    fix: { keys: ['cache_miss'], messages: ['/effort high', 'Compact this conversation before you step away.'] } },
  week: { behaviors: [{ key: 'cron', pct: 12 }], skills: [{ name: 'release-notes', pct: 15 }] },
};
const detailsWith = (behaviors) => account.detailsOf({ sessionId: 's1', login: { method: 'claudeAi', value: 'claude.ai' },
  info: { account: { email: 'fix@example.invalid', subscriptionType: 'max' } }, report: { session: {}, subscription_type: 'max', behaviors, at: NOW - 1000 }, now: NOW });

/* ---------- the engine ---------- */

test('the engine keeps each window\'s fix whole, and none it could not send in full', () => {
  const b = account.behaviorsOf(BEHAVIORS);
  assert.deepEqual(b.day.fix, { keys: ['cache_miss'], messages: ['/effort high', 'Compact this conversation before you step away.'] });
  assert.equal(b.week.fix, null, 'a window with no fix');
  const fixOf = (fix) => account.behaviorsOf({ day: { fix } }).day.fix;
  assert.equal(fixOf({ keys: ['cron'], messages: [] }), null, 'one with no message');
  assert.equal(fixOf({ keys: ['cron'], messages: ['ok', 7] }), null, 'one with a message that is not text');
  assert.equal(fixOf({ keys: ['cron'], messages: ['ok', ''] }), null, 'or is empty');
  assert.equal(fixOf({ keys: ['cron'], messages: ['x'.repeat(account.FIX_TEXT + 1)] }), null, 'or is longer than the engine keeps: it would go cut short');
  assert.equal(fixOf({ keys: ['cron'], messages: Array(account.FIX_MESSAGES + 1).fill('ok') }), null, 'or with more messages than the engine keeps');
  assert.deepEqual(fixOf({ messages: ['ok'] }), { keys: [], messages: ['ok'] }, 'one that names no advice still sends');
  assert.deepEqual(detailsWith(BEHAVIORS).behaviors.day.fix.messages, ['/effort high', 'Compact this conversation before you step away.'], 'the dialog gets it');
});

/* ---------- the page's words ---------- */

test('the button is worded as the panel words it, by how much of the period\'s advice the fix acts on', () => {
  assert.deepEqual([[1, 2], [2, 3], [1, 1], [2, 2], [3, 3], [4, 1]].map(([k, n]) => X.fixWords(k, n)),
    ['Fix 1 of 2', 'Fix 2 of 3', 'Fix this', 'Fix both', 'Fix all 3', 'Fix all 4']);
  const v = X.insightsView(account.behaviorsOf(BEHAVIORS));
  assert.deepEqual(v.day.fix, { keys: ['cache_miss'], messages: ['/effort high', 'Compact this conversation before you step away.'], label: 'Fix 1 of 2' },
    'one of the day\'s two pieces of advice');
  assert.equal(v.week.fix, null);
  const both = X.insightsView({ day: { behaviors: [{ key: 'cache_miss', pct: 30 }, { key: 'cron', pct: 20 }], fix: { keys: ['cache_miss', 'cron'], messages: ['/compact'] } } });
  assert.equal(both.day.fix.label, 'Fix both');
});

/* ---------- the page ---------- */

/* A document just large enough for the part. */
function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this.style = {};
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
    get children() { return this.childNodes.filter((c) => c.tagName !== '#TEXT'); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* A Claude Code page's part whose fix is held while `held()` says so (chat.js fixHeld). */
function page({ held = () => false } = {}) {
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
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => NOW,
    mode: () => 'default', openLink: () => {}, notice: () => {}, fixHeld: held });
  return { doc, cl, posted };
}
/* The usage dialog opened and given `details`. */
function opened(p, details) {
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', data: details });
  return p.doc.body.querySelector('.cl-cover');
}
const fixButton = (root) => (root ? root.querySelector('.cl-insight-fix') : null);

test('the period\'s fix is a button under its advice, and pressing it closes the dialog and hands the host its messages', () => {
  const p = page();
  const cover = opened(p, detailsWith(BEHAVIORS));
  const b = fixButton(cover);
  assert.ok(b, 'the day\'s fix');
  assert.equal(b.textContent, 'Fix 1 of 2');
  assert.ok(b.classList.contains('cl-subbutton'), 'a quiet button, as the panel\'s');
  const body = cover.querySelector('.cl-insights-body');
  const order = body.children.map((n) => n.className.split(' ')[1] || n.className);
  assert.deepEqual(order, ['cl-insight-advice', 'cl-insight-advice', 'cl-insight-action', 'cl-insight-uses'], 'after the advice and before the skills');
  b.fire('click');
  assert.equal(p.doc.body.querySelector('.cl-cover'), null, 'the dialog closes');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeUsageFix'),
    [{ type: 'claudeUsageFix', messages: ['/effort high', 'Compact this conversation before you step away.'] }]);
});

test('no button for a period without a fix, nor while the conversation cannot take a message from here', () => {
  const p = page();
  const cover = opened(p, detailsWith(BEHAVIORS));
  cover.querySelectorAll('.cl-insights-choice').find((c) => c.dataset.period === 'week').fire('click');
  assert.equal(fixButton(cover), null, 'the week has none');

  const empty = page();
  const none = opened(empty, detailsWith({ day: { behaviors: [{ key: 'cron', pct: 3 }], fix: { keys: ['cron'], messages: ['/compact'] } }, week: { skills: [{ name: 'deploy', pct: 40 }] } }));
  assert.ok(none.querySelector('.cl-insights-empty'), 'nothing over a tenth that day');
  assert.equal(fixButton(none), null, 'and no fix offered with it, as the panel offers none then');

  const held = page({ held: () => true });
  assert.equal(fixButton(opened(held, detailsWith(BEHAVIORS))), null, 'held: a permission request waits, or another process has the conversation');

  let now = false;
  const late = page({ held: () => now });
  const c = opened(late, detailsWith(BEHAVIORS));
  const b = fixButton(c);
  assert.ok(b);
  now = true;
  b.fire('click');
  assert.ok(late.doc.body.querySelector('.cl-cover'), 'held by the time it is pressed: the dialog stays open');
  assert.equal(fixButton(c), null, 'and the button goes');
  assert.deepEqual(late.posted.filter((m) => m.type === 'claudeUsageFix'), [], 'nothing is sent');
});

test('the page holds the fix while a permission request waits, the page only shows history, or another process has the conversation', () => {
  const chat = chatText.script();
  const at = chat.indexOf('window.ClaudeExtras.create({');
  const deps = chat.slice(at, chat.indexOf('const CR = ', at));
  assert.match(deps, /fixHeld: \(\) => !!openPermission\(\) \|\| document\.body\.classList\.contains\('read-only'\)\s*\|\| !!\(head && head\.sendWait && \(head\.sendWait\.reason === 'elsewhere' \|\| head\.sendWait\.reason === 'left'\)\)/);
});

/* ---------- the host ---------- */

/* The host's part of a Claude Code conversation whose engine's get_usage answers with `behaviors()` and whose messages
   go to `send`, which answers with `taken(text)`. */
function host({ behaviors = () => BEHAVIORS, taken = () => ({ taken: true, how: 'written' }), refresh = true, throws = null } = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async () => {} };
  const conversation = { id: 'conv-fix', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChanges: () => null,
    commands: () => [{ name: 'effort' }], options: () => [] };
  const asked = [];
  const info = () => ({ details: detailsWith(behaviors()) });
  const engine = { accountInfo: (id) => { asked.push(['accountInfo', id]); return info(); } };
  if (refresh) engine.refreshUsage = async (id) => { asked.push(['refreshUsage', id]); return info(); };
  const sent = [];
  const send = async (text) => { sent.push(text); if (throws && throws(text)) throw new Error('the conversation is not open in this window'); return taken(text); };
  const posted = [];
  const extras = H.createClaudeExtras({ vscode, conversation, engine: () => engine, post: (m) => posted.push(m), send, passesWords: true });
  return { vscode, extras, sent, asked, posted };
}
const UNSENT = 'The usage fix wasn\u2019t fully sent. Open usage and try again.';
const FIX = ['/effort high', 'Compact this conversation before you step away.'];

test('the host asks get_usage again and sends the fix\'s messages in their order, /effort as the message box\'s /effort goes', async () => {
  const h = host();
  assert.equal(h.extras.onMessage({ type: 'claudeUsageFix', messages: FIX }), true);
  await settle();
  assert.deepEqual(h.asked, [['refreshUsage', 'conv-fix']], 'get_usage asked again first, as the panel does');
  assert.deepEqual(h.sent, FIX, 'each message as it is, in order');
  assert.deepEqual(h.vscode.rec.warnings, []);
  const box = host();
  box.extras.run('effort', 'high');
  await settle();
  assert.deepEqual(box.sent, ['/effort high'], '/effort high typed in the message box goes the same way, which the engine takes as the effort command');

  const kept = host({ refresh: false });
  kept.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.deepEqual(kept.asked, [['accountInfo', 'conv-fix']], 'what the engine keeps, where it cannot ask again');
  assert.deepEqual(kept.sent, FIX);
});

test('a fix withdrawn by then sends nothing and says so in the panel\'s warning, as does a message not taken', async () => {
  const gone = host({ behaviors: () => ({ day: { ...BEHAVIORS.day, fix: undefined }, week: BEHAVIORS.week }) });
  gone.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.deepEqual(gone.sent, [], 'neither window gives a fix now');
  assert.deepEqual(gone.vscode.rec.warnings.map((w) => w[0]), [UNSENT]);

  const other = host({ behaviors: () => ({ day: { ...BEHAVIORS.day, fix: undefined }, week: { ...BEHAVIORS.week, fix: { keys: ['cron'], messages: ['/loop off'] } } }) });
  other.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.deepEqual(other.sent, FIX, 'while either window still gives one, the one the dialog showed goes, as the panel sends it');

  const refused = host({ taken: (t) => (t.startsWith('/effort') ? { taken: false, reason: 'another process has it' } : { taken: true }) });
  refused.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.deepEqual(refused.sent, ['/effort high'], 'none after a message the conversation did not take');
  assert.deepEqual(refused.vscode.rec.warnings.map((w) => w[0]), [UNSENT]);

  const broke = host({ throws: (t) => !t.startsWith('/effort') });
  broke.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.deepEqual(broke.vscode.rec.warnings.map((w) => w[0]), [UNSENT], 'nor one that failed');

  const twice = host({ behaviors: () => ({ day: {}, week: {} }) });
  twice.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  twice.extras.onMessage({ type: 'claudeUsageFix', messages: FIX });
  await settle();
  assert.equal(twice.vscode.rec.warnings.length, 2, 'said each time');
});

test('the dialog gets the details of an account that uses many skills, with a fix of long messages', async () => {
  const many = (n) => Array.from({ length: account.FIX_MESSAGES * 5 }, (_, i) => ({ name: `${n}-${'x'.repeat(200)}-${i}`, pct: 10 + i / 7 }));
  const big = { day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }], skills: many('skill'), agents: many('agent'), plugins: many('plugin'), mcp_servers: many('mcp'),
    fix: { keys: ['cache_miss'], messages: Array(account.FIX_MESSAGES).fill('y'.repeat(account.FIX_TEXT)) } }, week: { skills: many('skill') } };
  assert.ok(JSON.stringify(detailsWith(big)).length > 50000, 'well over what an error\'s result may carry');
  const h = host({ behaviors: () => big });
  h.extras.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1 });
  await settle();
  const ready = h.posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'usage' && m.state === 'ready');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].error, undefined);
  assert.equal(ready[0].data.behaviors.day.fix.messages.length, account.FIX_MESSAGES, 'the whole of it');
});
