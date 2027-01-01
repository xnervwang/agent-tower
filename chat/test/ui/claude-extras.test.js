// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page adds as Claude Code's own panel has it (media/claude-extras.js): the session's changes
 * button, the prompt cache's clock and words, the Status, Sandbox and Plugins dialogs with the changes the last
 * two make, the words for a skill's state and the panel's boxes when one fails, the offer of auto mode as
 * the default, the Continue / Stop card and the words of a call auto mode refused; the view model's items for the last
 * two; and how chat.js and the panel load the part.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const vm = require('../../src/ui/view-model');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.css'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

/* ---------- a document just large enough for the part ---------- */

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
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(test, out = []) { for (const c of this.childNodes) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    /* Fires an event at this node: the document's capture listeners, then this node and its parents, then the
       document's bubbling ones, as a browser does. */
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

/* The part on a page of its own: the tools row with its spacer, the dock with the form, and what it posted. */
function page({ mode = 'default', now = () => Date.now() } = {}) {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  const info = el('button', 'tool-btn');
  tools.append(spacer, info);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const modelBtn = el('button');
  modelBtn.title = 'Model: opus';
  modelBtn.dataset.tipBase = 'Model: opus';
  const input = el('textarea');
  const posted = [];
  const notes = [];
  const links = [];
  let m = mode;
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn, now,
    mode: () => m, openLink: (u) => links.push(u), notice: (t) => notes.push(t) });
  return { doc, cl, tools, spacer, info, dock, form, modelBtn, input, posted, notes, links, setMode: (x) => { m = x; } };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const texts = (root, cls) => root.querySelectorAll(`.${cls}`).map((n) => n.textContent);

/* ---------- the prompt cache ---------- */

test('the cache is warm until its record\'s time runs out, then cold for being idle, and cold at once after a compaction', () => {
  const r = { anchorAt: 1000, ttl: '5m', ttlMs: 300000, recacheTokens: 22000 };
  assert.deepEqual(X.cacheWindow(r, 1000 + 61000), { kind: 'warm', ttl: '5m', msLeft: 239000, minutesLeft: 4 });
  const cold = X.cacheWindow(r, 1000 + 9 * 60000);
  assert.deepEqual(cold, { kind: 'cold', reason: 'expired', idleMs: 540000, recacheTokens: 22000 });
  assert.equal(X.cacheWindow({ ttl: '1h', anchorAt: 0 }, 59 * 60000).minutesLeft, 1, 'an hour long without ttlMs, by its ttl');
  assert.deepEqual(X.cacheWindow({ ...r, compactedAt: 5000 }, 9000), { kind: 'cold', reason: 'compacted', idleMs: 4000 });
  assert.deepEqual(X.cacheWindow(null, 1), { kind: 'unknown' });
  assert.deepEqual(X.cacheWindow({ anchorAt: 1 }, 2), { kind: 'unknown' }, 'no ttl, nothing known');
});

test('its words are Claude Code\'s panel\'s', () => {
  const r = { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 21724 };
  const cold = X.cacheWindow(r, 9 * 60000);
  assert.equal(X.cacheTip(cold), 'This session has been idle for 9m.');
  assert.equal(X.cacheHint(cold), 'Your next message can be slower and cost more (about 22k tokens).');
  assert.equal(X.cacheHint(X.cacheWindow({ anchorAt: 0, ttl: '5m' }, 9 * 60000)), 'Your next message can be slower and cost more.');
  const warm = X.cacheWindow(r, 60000);
  assert.equal(X.cacheTip(warm), 'Prompt cache expires in about 4 min.');
  assert.equal(X.cacheHint(warm), 'After that, your next message can be slower and cost more.');
  assert.equal(X.cacheTimeLeft(warm), 'Prompt cache expires in about 4 min.');
  assert.equal(X.cacheTimeLeft(cold), '');
  assert.equal(X.cacheTip(X.cacheWindow({ ...r, compactedAt: 1 }, 2)), 'This session was compacted, so your next message can be slower.');
  assert.equal(X.cacheHint(X.cacheWindow({ ...r, compactedAt: 1 }, 2)), '');
  assert.deepEqual([X.idleText(59 * 60000), X.idleText(125 * 60000), X.idleText((50 * 60 + 5) * 60000)], ['59m', '2h 5m', '2d 2h']);
  assert.deepEqual([X.tokensText(950), X.tokensText(1500), X.tokensText(2.5e6)], ['950', '2k', '2.5M']);
  assert.equal(X.resumeNote(cold), '', 'no line under 100k tokens');
  assert.equal(X.resumeNote(X.cacheWindow({ ...r, recacheTokens: 120000 }, 9 * 60000)), 'Idle 9m. Your next message can be slower and cost more (about 120k tokens).');
});

test('the clock says the minutes left while the cache is warm and shows alone once it is cold, with the words on hover; while warm the model pill\'s tooltip says how long is left', () => {
  let now = 60000;
  const p = page({ now: () => now });
  const clock = byClass(p.tools, 'cl-cache');
  assert.equal(p.spacer.parentNode.childNodes.indexOf(clock), 2, 'after the spacer and the changes button');
  p.cl.onMessage({ type: 'claudeCache', record: { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 21724 } });
  assert.equal(clock.hidden, false);
  assert.deepEqual(texts(clock, 'cl-cache-left'), ['4m'], 'the minutes left, as the Claude Code panel\'s new look writes them');
  assert.equal(byClass(clock, 'cl-cache-left').hidden, false);
  assert.equal(clock.classList.contains('cold'), false);
  assert.equal(p.modelBtn.title, 'Model: opus\nPrompt cache expires in about 4 min.');
  now = 9 * 60000;
  p.cl.onMessage({ type: 'claudeCache', record: { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 21724 } });
  assert.equal(clock.hidden, false);
  assert.equal(clock.dataset.cacheWindow, 'cold');
  assert.equal(clock.classList.contains('cold'), true);
  assert.equal(byClass(clock, 'cl-cache-left').hidden, true, 'no minutes once cold');
  assert.equal(clock.getAttribute('aria-label'), 'This session has been idle for 9m. Your next message can be slower and cost more (about 22k tokens).');
  assert.equal(p.modelBtn.title, 'Model: opus', 'the pill\'s line goes');
  const tip = byClass(clock, 'cl-cache-tip');
  clock.fire('mouseenter');
  assert.equal(tip.hidden, false);
  assert.deepEqual([texts(tip, 'cl-cache-text')[0], texts(tip, 'cl-cache-hint')[0]], ['This session has been idle for 9m.', 'Your next message can be slower and cost more (about 22k tokens).']);
  clock.fire('mouseleave');
  assert.equal(tip.hidden, true);
  p.cl.onMessage({ type: 'claudeCache', record: null });
  assert.equal(clock.hidden, true);
});

test('the clock\'s words go when the clock is hidden, and do not show again with it until the pointer comes back onto it', () => {
  let now = 60000;
  const p = page({ now: () => now });
  const clock = byClass(p.tools, 'cl-cache');
  const tip = byClass(clock, 'cl-cache-tip');
  p.cl.paintModel({ key: 'opus\nmedium\n', picked: false });
  p.cl.onMessage({ type: 'claudeCache', record: { messageId: 'm1', anchorAt: 0, ttl: '5m', ttlMs: 300000 } });
  clock.fire('mouseenter');
  assert.equal(tip.hidden, false, 'the words show with the pointer on the clock');
  p.cl.paintModel({ key: 'opus\nhigh\n', picked: false });
  assert.equal(clock.hidden, true, 'a change of effort hides the warm clock');
  assert.equal(tip.hidden, true, 'and its words with it, as the Claude Code panel drops the clock and its words together');
  now = 80000;
  p.cl.onMessage({ type: 'claudeCache', record: { messageId: 'm2', anchorAt: 70000, ttl: '5m', ttlMs: 300000 } });
  assert.equal(clock.hidden, false, 'the clock is back after a call made after the change');
  assert.equal(tip.hidden, true, 'without its words, the pointer not having come onto it since');
  clock.fire('mouseenter');
  assert.equal(tip.hidden, false);
});

test('a record that comes with the page, before any reply here, leaves the clock and the pill\'s line out while warm, as the Claude Code panel does not trust it', () => {
  const p = page({ now: () => 60000 });
  const clock = byClass(p.tools, 'cl-cache');
  const record = { anchorAt: 0, ttl: '5m', ttlMs: 300000 };
  p.cl.onMessage({ type: 'claudeCache', record, opened: true });
  assert.equal(clock.hidden, true);
  assert.equal(p.modelBtn.title, 'Model: opus');
  p.cl.onMessage({ type: 'claudeCache', record });
  assert.equal(clock.hidden, false, 'after a reply');
});

test('a change of model, effort or thinking, or a model picked, leaves the warm clock and the pill\'s line out until a call made after it, as the Claude Code panel holds its cache in doubt; a cold clock stays', () => {
  let now = 60000;
  const p = page({ now: () => now });
  const clock = byClass(p.tools, 'cl-cache');
  p.cl.paintModel({ key: 'opus\nmedium\n', picked: false });
  p.cl.onMessage({ type: 'claudeCache', record: { messageId: 'm1', anchorAt: 0, ttl: '5m', ttlMs: 300000 } });
  assert.equal(clock.hidden, false);
  assert.equal(clock.getAttribute('aria-label'), 'Prompt cache expires in about 4 min. After that, your next message can be slower and cost more.');
  p.cl.paintModel({ key: 'opus\nmedium\n', picked: false });
  assert.equal(clock.hidden, false, 'the same settings painted again');
  p.cl.paintModel({ key: 'opus\nhigh\n', picked: false });
  assert.equal(clock.hidden, true, 'effort changed');
  assert.equal(p.modelBtn.title, 'Model: opus');
  p.cl.paintModel(null);
  assert.equal(clock.hidden, true, 'the models loading change nothing');
  now = 80000;
  p.cl.onMessage({ type: 'claudeCache', record: { messageId: 'm1', anchorAt: 0, ttl: '5m', ttlMs: 300000 } });
  assert.equal(clock.hidden, true, 'a record of the call before the change');
  p.cl.onMessage({ type: 'claudeCache', record: { messageId: 'm2', anchorAt: 70000, ttl: '5m', ttlMs: 300000 } });
  assert.equal(clock.hidden, false, 'a call requested after the change');
  assert.equal(p.modelBtn.title, 'Model: opus\nPrompt cache expires in about 5 min.');
  p.cl.paintModel({ key: 'opus\nhigh\n', picked: true });
  assert.equal(clock.hidden, true, 'a model picked since the newest reply');
  p.cl.paintModel({ key: 'opus\nhigh\n', picked: false });
  assert.equal(clock.hidden, false, 'a reply since');
  now = 70000 + 9 * 60000;
  p.cl.paintModel({ key: 'sonnet\nhigh\n', picked: true });
  assert.equal(clock.hidden, false);
  assert.equal(clock.dataset.cacheWindow, 'cold', 'cold, the clock shows in doubt too');
});

test('before chat.js has written the model pill\'s tooltip, the cache\'s line is still added once', () => {
  const p = page({ now: () => 60000 });
  delete p.modelBtn.dataset.tipBase;
  p.modelBtn.title = 'Model';
  const record = { anchorAt: 0, ttl: '5m', ttlMs: 300000 };
  p.cl.onMessage({ type: 'claudeCache', record });
  p.cl.onMessage({ type: 'claudeCache', record });
  assert.equal(p.modelBtn.title, 'Model\nPrompt cache expires in about 4 min.');
});

test('a conversation opened idle with a large cache to write again says so once', () => {
  const p = page({ now: () => 9 * 60000 });
  const record = { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 150000 };
  p.cl.onMessage({ type: 'claudeCache', record, opened: true });
  p.cl.onMessage({ type: 'claudeCache', record, opened: true });
  assert.deepEqual(p.notes, ['Idle 9m. Your next message can be slower and cost more (about 150k tokens).']);
});

/* ---------- the session's changes ---------- */

test('the changes button counts as Claude Code\'s panel does, and its tooltip says what it leaves out', () => {
  assert.equal(X.changesButton({ count: 0, added: 0, removed: 0 }), null);
  assert.equal(X.changesButton(null), null);
  const b = X.changesButton({ count: 2, added: 20, removed: 1 });
  assert.deepEqual({ ...b }, { files: '', added: '+20', removed: '−1', label: 'Review changes: 2 files, 20 lines added, 1 line removed',
    title: 'Review changes: 2 files, 20 lines added, 1 line removed. May miss some files, mainly those changed by shell commands, and may include changes made outside this session.',
    description: 'May miss some files, mainly those changed by shell commands, and may include changes made outside this session.' });
  assert.deepEqual([X.changesButton({ count: 1, added: 1234, removed: 0 }).added, X.changesButton({ count: 1, added: 12345, removed: 0 }).added], ['+1.2k', '+12k']);
  assert.equal(X.changesButton({ count: 1, added: 0, removed: 0 }).files, '1 file', 'a file whose lines did not move shows how many files');
});

test('the button sits after the spacer, shows +N and −M, and opens the changes', () => {
  const p = page();
  const btn = byClass(p.tools, 'cl-review');
  assert.equal(p.tools.childNodes.indexOf(btn), 1);
  assert.equal(btn.hidden, true);
  p.cl.onMessage({ type: 'claudeChanges', count: 3, added: 3, removed: 2 });
  assert.equal(btn.hidden, false);
  assert.deepEqual([texts(btn, 'n-add')[0], texts(btn, 'n-del')[0]], ['+3', '−2']);
  assert.match(btn.title, /^Review changes: 3 files, 3 lines added, 2 lines removed\./);
  assert.equal(btn.getAttribute('aria-description'), 'May miss some files, mainly those changed by shell commands, and may include changes made outside this session.',
    'what the counts may leave out is the button\'s description, as the panel gives it');
  btn.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeReview'), [{ type: 'claudeReview' }]);
  p.cl.onMessage({ type: 'claudeChanges', count: 0, added: 0, removed: 0 });
  assert.equal(btn.hidden, true);
  assert.deepEqual(p.posted[0], { type: 'claudeReady' }, 'the part tells the host it has loaded');
});

/* ---------- a call auto mode refused ---------- */

test('a call auto mode\'s classifier refused shows the classifier\'s reason', () => {
  const text = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight] Runs a downloaded script with sudo.. If you have other tasks that don\'t depend on this action, continue working on those. IMPORTANT: ...';
  assert.equal(X.blockedReason(text), 'Undermining oversight\nRuns a downloaded script with sudo.', 'the kind of action on a line of its own, as the panel writes it');
  assert.equal(X.blockedReason('Some other error'), null);
  assert.equal(X.blockedReason('Permission for this action was denied by the Claude Code auto mode classifier. Reason: '), 'No reason provided');
  assert.equal(X.blockOf({ kind: 'tool', state: 'error', result: text }), 'Undermining oversight\nRuns a downloaded script with sudo.', 'from a replayed result');
  assert.equal(X.blockOf({ kind: 'tool', state: 'error', result: 'x', autoBlock: 'From the event' }), 'From the event');
  assert.equal(X.blockOf({ kind: 'tool', state: 'done', result: text }), null);
  assert.match(PAGE, /const blocked = CL \? CL\.blockOf\(item\) : null;/);
  assert.match(PAGE, /const result = blocked \? `Auto mode: \$\{blocked\}` : declined/);
});

test('the view model puts the reason of an autoModeBlock event on the call\'s row', () => {
  let s = vm.reduce(undefined, { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu1', name: 'Bash', input: { command: 'sudo sh x' } }, 2);
  s = vm.reduce(s, { type: 'autoModeBlock', toolId: 'tu1', reason: 'Runs a script with sudo.' }, 3);
  const row = s.items.find((it) => it.kind === 'tool');
  assert.equal(row.autoBlock, 'Runs a script with sudo.');
  assert.equal(vm.reduce(s, { type: 'autoModeBlock', toolId: 'nope', reason: 'x' }, 4), s, 'nothing for a call it does not know');
});

/* ---------- auto mode's offer ---------- */

test('the offer of auto mode as the default, in Claude Code\'s words, and only where the panel shows it', () => {
  assert.deepEqual(X.autoOffer({ nudge: 'default', available: 'available' }, 'default'), { title: 'Make auto mode your default permission mode?', text: X.AUTO_TEXT,
    yes: 'Yes, set auto mode as my default', no: 'No, keep manual mode', closes: false });
  assert.equal(X.autoOffer({ nudge: 'acceptEdits', available: 'unknown' }, 'acceptEdits').no, 'No, keep accept edits');
  assert.equal(X.autoOffer({ nudge: 'bypassLaunch', available: 'available' }, 'default'), null, 'the bypass offer only in bypass mode');
  assert.deepEqual(X.autoOffer({ nudge: 'bypassLaunch', available: 'available', bypassOffer: { isFree: true } }, 'bypassPermissions'), { title: 'Use auto mode instead?',
    text: 'Auto mode blocks mistakes like a stray force push, then Claude tries a safer way. Free. Use the mode menu to switch back.', yes: 'Yes, use auto mode next time too',
    no: "No, keep bypass and don't ask again", closes: true });
  assert.equal(X.autoOffer({ nudge: 'default', available: 'settings' }, 'default'), null, 'not where the settings turn auto mode off');
  assert.equal(X.autoOffer({ nudge: 'default', available: 'model' }, 'default'), null, 'nor where the model cannot run it');
  assert.equal(X.autoOffer({ nudge: '', available: 'available' }, 'default'), null);
  assert.equal(X.autoOffer(null, 'default'), null);
});

test('the offer card sits over the message box; an answer goes to the host and the card goes', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeAuto', auto: { nudge: 'default', available: 'available' }, mode: 'default' });
  const card = byClass(p.dock, 'cl-offer');
  assert.ok(card);
  assert.equal(p.dock.childNodes.indexOf(card), p.dock.childNodes.indexOf(p.form) - 1);
  assert.equal(byClass(card, 'cl-offer-title').textContent, 'Make auto mode your default permission mode?');
  assert.deepEqual(card.querySelectorAll('button').map((b) => b.textContent), ['Yes, set auto mode as my default', 'No, keep manual mode']);
  byClass(card, 'cl-link').fire('click');
  assert.deepEqual(p.links, [X.AUTO_DOCS]);
  card.querySelectorAll('button')[0].fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeAutoAnswer'), [{ type: 'claudeAutoAnswer', choice: 'accept' }]);
  assert.equal(byClass(p.dock, 'cl-offer'), null);
  p.cl.onMessage({ type: 'claudeAuto', auto: { nudge: '', available: 'available' }, mode: 'auto', answered: true });
  assert.equal(byClass(p.dock, 'cl-offer'), null);
});

test('the bypass offer shows once the mode is bypass, and its close button answers later', () => {
  const p = page({ mode: 'default' });
  p.cl.onMessage({ type: 'claudeAuto', auto: { nudge: 'bypassLaunch', available: 'available' } });
  assert.equal(byClass(p.dock, 'cl-offer'), null);
  p.setMode('bypassPermissions');
  p.cl.modeChanged();
  const card = byClass(p.dock, 'cl-offer');
  assert.equal(byClass(card, 'cl-offer-title').textContent, 'Use auto mode instead?');
  byClass(card, 'cl-icon-btn').fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeAutoAnswer'), [{ type: 'claudeAutoAnswer', choice: 'later' }]);
});

/* ---------- the Continue / Stop card ---------- */

const FALLBACK = { type: 'dialog', requestId: 'r1', kind: 'autoModeFallback', title: 'Keep going in auto mode?',
  paragraphs: ['Auto mode is using the built-in classifier. See https://code.claude.com/docs/en/auto for more.'], helpUrl: 'https://code.claude.com/docs/en/auto',
  choices: [{ id: 'continue', label: 'Continue' }, { id: 'interrupt', label: 'Stop', declines: true }] };

test('a dialog event is a card the conversation waits on, until dialogSettled names the choice', () => {
  let s = vm.reduce(undefined, { type: 'turnStart', turnId: 't1' }, 1);
  s = vm.reduce(s, FALLBACK, 2);
  const it = s.items.find((x) => x.kind === 'dialog');
  assert.deepEqual({ ...it, id: undefined }, { id: undefined, kind: 'dialog', turn: 't1', at: 2, requestId: 'r1', dialogKind: 'autoModeFallback', title: 'Keep going in auto mode?',
    paragraphs: FALLBACK.paragraphs, helpUrl: FALLBACK.helpUrl, choices: FALLBACK.choices, decision: null });
  assert.equal(s.status, 'waiting');
  s = vm.reduce(s, { type: 'dialogSettled', requestId: 'r1', choice: 'continue' }, 3);
  assert.equal(s.items.find((x) => x.kind === 'dialog').decision, 'continue');
  assert.equal(s.status, 'working');
  let t = vm.reduce(vm.reduce(undefined, { type: 'turnStart', turnId: 't1' }, 1), FALLBACK, 2);
  t = vm.reduce(t, { type: 'dialogSettled', requestId: 'r1', choice: '' }, 3);
  assert.equal(t.items.find((x) => x.kind === 'dialog').decision, 'withdrawn', 'the program took it back');
});

test('the card has the title, the paragraphs with the help link, Continue first and Stop; a choice goes once', () => {
  const p = page();
  const entry = {};
  const item = { kind: 'dialog', ...FALLBACK, decision: null };
  p.cl.createDialog(entry);
  p.cl.fillDialog(entry, item);
  entry.item = item;
  assert.equal(entry.el.className, 'permission cl-dialog', 'drawn as a request, over the message box until answered');
  assert.equal(entry.heading.textContent, 'Keep going in auto mode?');
  const link = byClass(entry.body, 'cl-link');
  assert.equal(link.textContent, FALLBACK.helpUrl, 'the paragraph\'s address is the link');
  link.fire('click');
  assert.deepEqual(p.links, [FALLBACK.helpUrl]);
  const buttons = entry.actions.querySelectorAll('button');
  assert.deepEqual(buttons.map((b) => [b.textContent, b.className]), [['Continue', 'primary'], ['Stop', '']]);
  buttons[1].fire('click');
  buttons[0].fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'r1', choice: 'interrupt' }]);
  p.cl.fillDialog(entry, { ...item, decision: 'interrupt' });
  assert.equal(entry.el.classList.contains('settled'), true);
  assert.equal(entry.result.textContent, 'Stop');
  assert.equal(entry.actions.hidden, true);
  p.cl.fillDialog(entry, { ...item, decision: 'cancelled' });
  assert.equal(entry.result.textContent, 'No longer asked');
});

test('without the address in its words, the card ends with Learn more', () => {
  const p = page();
  const entry = {};
  p.cl.createDialog(entry);
  p.cl.fillDialog(entry, { kind: 'dialog', ...FALLBACK, paragraphs: ['Continue to keep going.'], decision: null });
  assert.equal(byClass(entry.body, 'cl-link').textContent, 'Learn more');
});

/* ---------- the dialogs ---------- */

test('Status names the rows as Claude Code\'s panel does, and adds the MCP servers and the settings errors', () => {
  const out = X.statusSections({
    sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }, { label: 'cwd', value: '/p' }, { label: 'Peer address', value: 'uds:/x' }, { label: 'Session kind', value: 'interactive' }] }],
    mcpServers: [{ name: 'docs', status: 'connected', scope: 'user', tools: 3 }, { name: 'gh', status: 'needs-auth' }],
    settingsErrors: [{ file: '/h/.claude/settings.json', path: 'permissions.allow', message: 'Expected array' }],
  });
  assert.deepEqual(out, [
    { title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }, { label: 'Working folder', value: '/p' }, { label: 'Messaging address', value: 'uds:/x' }, { label: 'Session type', value: 'interactive' }] },
    { title: 'MCP servers', rows: [{ label: 'docs', value: 'Connected · user · 3 tools', warn: false }, { label: 'gh', value: 'Needs Auth', warn: true }] },
    { title: 'Settings errors', rows: [{ label: '/h/.claude/settings.json: permissions.allow', value: 'Expected array', warn: true }] },
  ]);
  assert.deepEqual(X.statusSections({ sections: [] }), []);
});

test('a dialog opens over the page, asks for its data under a number, draws it, and Esc closes it before the page stops the turn', () => {
  const p = page();
  let stopped = false;
  p.doc.addEventListener('keydown', (e) => { if (!e.defaultPrevented) stopped = true; });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.ok(cover);
  assert.equal(byClass(cover, 'cl-dialog-title').textContent, 'Status');
  assert.equal(byClass(cover, 'cl-dialog-message').textContent, 'Loading status…');
  const ask = p.posted.find((m) => m.type === 'claudeDialog');
  assert.deepEqual(ask, { type: 'claudeDialog', kind: 'status', seq: 1 });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: 0, state: 'ready', data: { sections: [{ title: 'Old', rows: [] }] } });
  assert.equal(byClass(cover, 'cl-section-title'), null, 'an answer to an earlier opening is dropped');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: 1, state: 'ready', data: { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }] }] } });
  assert.deepEqual(texts(cover, 'cl-section-title'), ['Session']);
  assert.deepEqual([texts(cover, 'cl-label')[0], texts(cover, 'cl-value')[0]], ['Version', '2.1.346']);
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  assert.equal(stopped, false, 'the page\'s own Esc did not run');
  assert.equal(p.doc.activeElement, p.input);
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(stopped, true, 'with the dialog closed, Esc is the page\'s again');
});

test('a dialog that could not be filled says why, in the panel\'s words', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: 1, state: 'ready', data: null, error: 'Error: Claude Code is not running.' });
  assert.equal(byClass(p.doc.body, 'cl-dialog-message').textContent, 'Couldn’t load status: Claude Code is not running.');
});

/* The Sandbox dialog of an engine that gives its edits (src/engines/claude/program-dialogs.js sandboxEditsOf). */
const SANDBOX = {
  supported: true, enabled: false, enabledInSettings: false, mode: 'disabled', noSandboxAllowed: true, autoAllowAvailable: true, unsandboxedFallback: false,
  excludedCommands: ['npm run test:*'], dependencies: { errors: [], warnings: [] },
  restrictions: { denyRead: ['~/.ssh'], allowRead: [], allowWrite: [], denyWrite: [], allowedDomains: [], deniedDomains: [], networkManaged: false, unixSockets: [], ignoredGlobPatterns: ['**/*.lock'], ignoredUnixSockets: [] },
  edits: { modes: [{ value: 'auto-allow', label: 'Sandbox commands, with auto-allow', description: 'A' }, { value: 'regular', label: 'Sandbox commands, with regular permissions', description: 'R' },
    { value: 'disabled', label: 'No sandbox', description: 'Commands run outside the sandbox' }], current: 'disabled', reason: '', notice: '',
  locked: { mode: '', allowUnsandboxedCommands: 'Turn the sandbox on to change this.', excludeCommand: '' } },
};

test('Sandbox draws the engine\'s modes, current one and locks, with the panel\'s words after the fallback', () => {
  const v = X.sandboxView(SANDBOX);
  assert.deepEqual(v.modes.map((m) => [m.value, m.current]), [['auto-allow', false], ['regular', false], ['disabled', true]]);
  assert.equal(v.modeLocked, '');
  assert.equal(v.fallback.locked, 'Turn the sandbox on to change this.');
  assert.equal(v.fallback.text, 'While the sandbox is running, every command Claude runs must run in it, unless its pattern is excluded below. Turn the sandbox on to change this.');
  assert.equal(v.excludeLocked, '');
  assert.deepEqual(v.restrictions, [['Denied reads', ['~/.ssh']], ['Patterns ignored on Linux', ['**/*.lock']]]);
  const top = X.sandboxView({ ...SANDBOX, edits: { ...SANDBOX.edits, reason: 'These settings are set by a higher-priority configuration and cannot be changed here.',
    locked: { mode: 'x', allowUnsandboxedCommands: 'These settings are set by a higher-priority configuration and cannot be changed here.', excludeCommand: 'x' } } });
  assert.equal(top.fallback.text, 'While the sandbox is running, every command Claude runs must run in it, unless its pattern is excluded below.', 'a reason the top line gives is not said again');
  const old = X.sandboxView({ ...SANDBOX, edits: undefined });
  assert.ok(old.modeLocked && old.fallback.locked && old.excludeLocked, 'an engine that gives no edits makes none');
  assert.equal(X.sandboxView({ supported: false }).reason, 'Sandboxing is not available on this platform.');
});

test('Skills writes each with its source, size and state, locked where a plugin manages it, and keeps the name its state is set by', () => {
  const rows = X.skillRows({ skills: [{ name: 'b', displayName: 'b', description: 'B', source: 'user', tokens: 8, state: 'name-only' },
    { name: 'a:x', displayName: 'a:x', description: 'A', source: 'plugin', tokens: 196, state: 'on', lockedBy: 'plugin' }] });
  assert.deepEqual(rows, [
    { key: 'a:x', name: '/a:x', description: 'A', source: 'plugin · ~200 tokens', stateId: 'on', label: 'On', state: 'On · locked', locked: true, title: 'On, locked. Managed with its plugin' },
    { key: 'b', name: '/b', description: 'B', source: 'user · < 20 tokens', stateId: 'name-only', label: 'Name only', state: 'Name only', locked: false, title: 'Listed for Claude by name only, without its description' },
  ]);
  assert.deepEqual(X.SKILL_ORDER, ['on', 'name-only', 'user-invocable-only', 'off']);
});

const PLUGINS = { installed: [
  { id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true },
  { id: 'agent-work-plan@agent-tower', name: 'agent-work-plan', marketplace: 'agent-tower', version: '1.0.0', scope: 'user', enabled: true, workPlan: true },
  { id: 'far@cc', name: 'far', marketplace: 'cc', scope: 'project', enabled: false, projectPath: '/other' },
  { id: 'org@cc', name: 'org', marketplace: 'cc', scope: 'managed', enabled: true, lock: 'on' },
  { id: 'verbs@builtin', name: 'verbs', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Verbs', lock: 'off' },
  { id: 'cc-plugin-verbs@builtin', name: 'cc-plugin-verbs', marketplace: 'builtin', builtin: true, enabled: true },
], available: [{ id: 'sp@dir', name: 'superpowers', description: 'Skills library', marketplace: 'dir' }, { id: 'wp@cc', name: 'wp', marketplace: 'cc' }], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }] };

test('Plugins hides the row Claude Code\'s panel hides, and says which rows can be uninstalled or switched', () => {
  const t = X.pluginTabs(PLUGINS, '', ['/w']);
  assert.deepEqual(t.installed.map((r) => [r.id, r.uninstallable, r.lockText]), [['wp@cc', true, ''], ['agent-work-plan@agent-tower', true, ''], ['far@cc', false, ''], ['org@cc', false, 'required by your organization']]);
  assert.equal(t.installed[2].otherProject, true);
  assert.equal(t.installed[0].from, 'from cc · v1.0.0 · User');
  assert.deepEqual(t.builtin.map((r) => [r.name, r.lockText]), [['Verbs', 'off by your organization']], 'cc-plugin-verbs@builtin is left out');
  assert.deepEqual(t.counts, { plugins: 4, builtin: 1, marketplaces: 1 });
  assert.deepEqual(t.available.map((a) => a.id), ['sp@dir'], 'an installed plugin is not offered again');
  assert.deepEqual(X.pluginTabs(PLUGINS, 'super').available.map((a) => a.id), ['sp@dir']);
  assert.deepEqual(X.HIDDEN_PLUGINS, ['cc-plugin-verbs@builtin']);
});

test('a failed change of a plugin gets the panel\'s box, its buttons from the program\'s account of the failure', () => {
  const on = { kind: 'set-enabled', id: 'wp@cc', enabled: true };
  assert.deepEqual(X.failureWords('This plugin is already on. The list was out of date.\nAlready enabled'), { title: 'This plugin is already on.', message: 'The list was out of date.', said: 'Already enabled' });
  assert.deepEqual(X.failureBox(on, { code: 'already_in_goal_state', message: 'This plugin is already on. The list was out of date.' }).buttons.map((b) => b.label), ['Refresh list']);
  const there = X.failureBox(on, { code: 'not_installed_at_scope', failure: { installedScope: 'local' }, message: 'This plugin is set in .claude/settings.local.json, which is just yours. Turn it on there instead.' });
  assert.equal(there.title, 'This plugin is set in .claude/settings.local.json, which is just yours.');
  assert.deepEqual(there.buttons, [{ label: 'Turn it on just for you', primary: true, step: { kind: 'set-enabled', plugins: [{ id: 'wp@cc', scope: 'local' }], enabled: true } }]);
  assert.deepEqual(there.detail, ['wp']);
  const team = X.failureBox(on, { code: 'governed_elsewhere', failure: { governingScope: 'project' }, message: 'x' });
  assert.deepEqual([team.buttons[0].label, team.buttons[0].primary], ['Turn it on for everyone', false]);
  const off = { kind: 'set-enabled', id: 'base@cc', enabled: false, scope: 'local' };
  assert.deepEqual(X.failureBox(off, { code: 'required_by_dependents', failure: { disableFirst: ['top@cc'] }, message: 'x' }).buttons[0],
    { label: 'Turn both off', primary: false, step: { kind: 'set-enabled', plugins: [{ id: 'top@cc', scope: 'local' }, { id: 'base@cc', scope: 'local' }], enabled: false } });
  assert.equal(X.failureBox(on, { code: 'dependency_disabled', failure: { dependencies: ['a@cc', 'b@cc'] }, message: 'x' }).buttons[0].label, 'Turn all 3 on');
  const missing = X.failureBox(on, { code: 'dependency_missing', failure: { dependencies: ['dep@cc'] }, message: 'x' }, (id) => (id === 'dep@cc' ? 'dep@cc' : ''));
  assert.deepEqual(missing.buttons, [{ label: 'Install "dep"…', step: { kind: 'offer-install', id: 'dep@cc' } }]);
  assert.deepEqual(X.failureBox(on, { code: 'failed', message: 'Something went wrong while turning this plugin on. Try again, or copy the error to see what happened.' }).buttons.map((b) => b.label), ['Try again', 'Copy error']);
  assert.deepEqual(X.failureBox(on, { code: 'managed_settings_override', message: 'x' }).buttons, [], 'the organization decides: Close only');
  assert.deepEqual(X.failureBox({ kind: 'install', id: 'x@cc', scope: 'user' }, { code: 'plugin_policy_blocked', message: 'x' }).buttons, []);
  assert.deepEqual(X.failureBox({ kind: 'install', id: 'x@cc', scope: 'user' }, { code: 'engine_range', message: 'x' }).buttons.map((b) => b.label), ['Copy error']);
  assert.deepEqual(X.failureBox({ kind: 'install', id: 'x@cc', scope: 'user' }, { code: 'error_network', message: 'x' }).buttons.map((b) => b.label), ['Try again', 'Copy error']);
});

test('before an uninstall the panel asks about the team\'s copy, a plugin that cannot go, and saved data', () => {
  const t = X.pluginTabs(PLUGINS, '', ['/w']);
  assert.deepEqual(X.uninstallAsk(t.installed[0]), null);
  assert.deepEqual(X.uninstallAsk(t.installed[2]), { kind: 'cannot-uninstall', title: "This plugin can't be uninstalled here.", message: "It's installed for another project. Open that project to uninstall it.", detail: ['far', '/other'] });
  assert.equal(X.uninstallAsk(t.installed[3]).message, 'Your organization manages it. Ask your admin to remove it.');
  assert.equal(X.uninstallAsk(X.pluginTabs(PLUGINS).builtin[0]).message, "It's built in or loaded from a folder, so there is nothing to uninstall.");
  assert.equal(X.uninstallAsk({ ...t.installed[0], projectEnabled: true }).title, 'This plugin is turned on for your whole team.');
  assert.deepEqual(X.savedDataAsk(t.installed[0], { dataSize: { bytes: 2048, human: '2 KB' } }), { kind: 'saved-data', title: 'Uninstall wp?', message: 'It has 2 KB of saved data.' });
  assert.equal(X.savedDataAsk(t.installed[0], { dataUnreadable: true }).message, 'It may have saved data.');
  assert.equal(X.savedDataAsk(t.installed[0], {}), null);
});

/* The part with a dialog open and filled: what it posted for each change, and the host's answer to the latest. */
function openWith(kind, data) {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind });
  p.cl.onMessage({ type: 'claudeDialog', kind, seq: 1, state: 'ready', data });
  const box = () => byClass(p.doc.body, 'cl-dialog-box');
  const ops = () => p.posted.filter((m) => m.type === 'claudeOp');
  const answer = (fields) => { const last = ops().slice(-1)[0]; p.cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  return { ...p, box, ops, answer };
}
const settle = () => new Promise((r) => setImmediate(r));

test('a sandbox mode, the fallback and an exclusion are changed through the host, and the dialog shows what it read back', async () => {
  const p = openWith('sandbox', { ...SANDBOX, edits: { ...SANDBOX.edits, locked: { mode: '', allowUnsandboxedCommands: '', excludeCommand: '' } } });
  assert.equal(byClass(p.box(), 'cl-read-only'), null, 'no line about changing it elsewhere');
  const regular = p.box().querySelectorAll('.cl-option').find((o) => o.dataset.option === 'regular');
  regular.fire('click');
  assert.deepEqual(p.ops().map(({ seq, ...m }) => m), [{ type: 'claudeOp', kind: 'sandbox', edit: { mode: 'regular' } }]);
  assert.ok(p.box().querySelectorAll('.cl-option').every((o) => o.disabled), 'the modes wait while it is saved');
  p.answer({ ok: false, error: { message: 'The sandbox cannot run on this machine yet: bubblewrap (bwrap) not installed', code: 'failed' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'The sandbox cannot run on this machine yet: bubblewrap (bwrap) not installed');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').slice(-1)[0], { type: 'claudeDialog', kind: 'sandbox', seq: 1, again: true }, 'and it is read again');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'sandbox', seq: 1, state: 'ready', again: true, data: { ...SANDBOX, edits: { ...SANDBOX.edits, locked: { mode: '', allowUnsandboxedCommands: '', excludeCommand: '' } } } });
  assert.match(byClass(p.box(), 'cl-done').textContent, /bubblewrap/, 'the reason stays after the read');
  byClass(p.box(), 'cl-switch').fire('click');
  assert.deepEqual(p.ops().slice(-1)[0].edit, { allowUnsandboxedCommands: true });
  p.answer({ ok: true, data: { ...SANDBOX, unsandboxedFallback: true, edits: { ...SANDBOX.edits, locked: { mode: '', allowUnsandboxedCommands: '', excludeCommand: '' } } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-switch').getAttribute('aria-checked'), 'true');
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Sandbox setting saved');
  const input = byClass(p.box(), 'cl-input');
  input.value = 'make build:*';
  input.fire('input');
  byClass(p.box(), 'cl-add-row').fire('submit');
  assert.deepEqual(p.ops().slice(-1)[0].edit, { excludeCommand: 'make build:*' });
  p.answer({ ok: true, data: { ...SANDBOX, excludedCommands: ['npm run test:*', 'make build:*'], pending: true, notice: 'Saved, but this session still shows the previous value.' } });
  await settle();
  assert.deepEqual(texts(p.box(), 'cl-mono'), ['npm run test:*', 'make build:*']);
  assert.equal(byClass(p.box(), 'cl-input').value, '', 'the box empties once it is saved');
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Saved, but this session still shows the previous value.', 'a change not seen yet says so');
});

test('a locked sandbox setting cannot be changed, and says why', () => {
  const p = openWith('sandbox', SANDBOX);
  const sw = byClass(p.box(), 'cl-switch');
  assert.equal(sw.getAttribute('aria-disabled'), 'true');
  assert.equal(sw.title, 'Turn the sandbox on to change this.');
  sw.fire('click');
  assert.equal(p.ops().length, 0);
  const locked = openWith('sandbox', { ...SANDBOX, edits: { ...SANDBOX.edits, reason: 'Sandboxing is not available on this platform.', locked: { mode: 'x', allowUnsandboxedCommands: 'x', excludeCommand: 'x' } } });
  assert.ok(locked.box().querySelectorAll('.cl-option').every((o) => o.disabled));
  assert.equal(byClass(locked.box(), 'cl-input').disabled, true);
  assert.equal(byClass(locked.box(), 'cl-lock').textContent, 'Sandboxing is not available on this platform.');
});

test('a plugin is switched through the host; a session that cannot load its plugins again gets Reload plugins and the restart line', async () => {
  const p = openWith('plugins', PLUGINS);
  const row = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'wp@cc');
  byClass(row, 'cl-switch').fire('click');
  assert.deepEqual(p.ops().map(({ seq, ...m }) => m), [{ type: 'claudeOp', kind: 'pluginEnable', id: 'wp@cc', enabled: false }], 'from the row without a scope, as the panel asks');
  const ring = byClass(p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'wp@cc'), 'cl-plugin-dot');
  assert.equal(ring.getAttribute('data-busy'), '', 'its status dot after the name is the turning ring');
  assert.equal(ring.getAttribute('role'), 'img');
  assert.equal(ring.getAttribute('aria-label'), 'Working…', 'named for what is done');
  assert.equal(ring.title, 'Working…');
  assert.equal(byClass(p.box(), 'cl-plugin-busy'), null, 'with no words after it');
  p.answer({ ok: true, data: { ...PLUGINS, installed: PLUGINS.installed.map((x) => (x.id === 'wp@cc' ? { ...x, enabled: false } : x)), reload: { told: 1, failed: 1 } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Reload plugins');
  assert.equal(byClass(p.box(), 'cl-submessage').textContent, "This session couldn't reload its plugins.");
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => x.textContent), ['Try again', 'Restart Claude', 'Cancel']);
  assert.equal(byClass(p.box(), 'cl-restart-text').textContent, 'Restart Claude to apply plugin changes');
  p.box().querySelectorAll('.cl-subbutton')[0].fire('click');
  assert.equal(p.ops().slice(-1)[0].kind, 'pluginReload');
  p.answer({ ok: true, data: { told: 1, failed: 1 } });
  await settle();
  const locked = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'org@cc');
  assert.equal(byClass(locked, 'cl-switch').title, 'required by your organization');
  p.box().querySelectorAll('.cl-subbutton')[1].fire('click');
  assert.equal(p.ops().slice(-1)[0].kind, 'restart');
  assert.equal(p.box(), null, 'Restart Claude closes the dialog at once, as the panel\'s does');
  p.answer({ ok: true, data: true });
  await settle();
  assert.equal(p.box(), null);
});

test('a failed switch shows the panel\'s box, whose answer turns it on where it is set', async () => {
  const p = openWith('plugins', PLUGINS);
  const row = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'wp@cc');
  byClass(row, 'cl-switch').fire('click');
  p.answer({ ok: false, error: { code: 'not_installed_at_scope', failure: { installedScope: 'local' }, message: 'This plugin is set in .claude/settings.local.json, which is just yours. Turn it off there instead.\nnot installed at user scope' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'This plugin is set in .claude/settings.local.json, which is just yours.');
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => x.textContent), ['Turn it off just for you', 'Close']);
  assert.equal(p.ops().slice(-1)[0].kind, 'pluginList', 'the list is read again');
  p.box().querySelectorAll('.cl-subbutton')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'pluginEnable', id: 'wp@cc', enabled: false, scope: 'local' });
  const q = openWith('plugins', PLUGINS);
  byClass(q.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'wp@cc'), 'cl-switch').fire('click');
  q.answer({ ok: false, error: { code: 'failed', message: 'Something went wrong while turning this plugin off. Try again, or copy the error to see what happened.\nboom' } });
  await settle();
  q.box().querySelectorAll('.cl-subbutton').find((x) => x.textContent === 'Copy error').fire('click');
  assert.deepEqual(q.posted.filter((m) => m.type === 'copy'), [{ type: 'copy', text: 'Something went wrong while turning this plugin off. Try again, or copy the error to see what happened.\nboom' }]);
});

test('Install asks for the scope with the panel\'s caution, then installs through the host', async () => {
  const p = openWith('plugins', PLUGINS);
  const row = () => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.availableId === 'sp@dir');
  byClass(row(), 'cl-action').fire('click');
  assert.equal(byClass(row(), 'cl-scope-caution').textContent, X.INSTALL_CAUTION);
  assert.deepEqual(texts(row(), 'cl-option-label'), ['Install for you', 'Install for this project', 'Install locally']);
  assert.deepEqual(texts(row(), 'cl-option-desc'), ['Available in all your projects', 'Shared with all collaborators', 'Only for you, only in this repo']);
  row().querySelectorAll('.cl-option')[1].fire('click');
  assert.deepEqual(p.ops().map(({ seq, ...m }) => m), [{ type: 'claudeOp', kind: 'pluginInstall', id: 'sp@dir', scope: 'project' }]);
  assert.equal(byClass(row(), 'cl-action').textContent, 'Installing…');
  p.answer({ ok: true, data: { installed: [...PLUGINS.installed, { id: 'sp@dir', name: 'superpowers', marketplace: 'dir', scope: 'project', enabled: true }], marketplaces: PLUGINS.marketplaces, reload: { told: 1, failed: 0 } } });
  await settle();
  assert.ok(p.box().querySelectorAll('.cl-plugin').some((li) => li.dataset.installedId === 'sp@dir'), 'listed as installed');
  assert.equal(row(), undefined, 'and no longer offered');
  assert.equal(byClass(p.box(), 'cl-subbox'), null, 'every program loaded it: no box');
});

test('Uninstall asks about saved data, and the work plan plugin\'s refusal is put in the panel\'s words', async () => {
  const p = openWith('plugins', PLUGINS);
  const row = (id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === id);
  byClass(row('wp@cc'), 'cl-icon-btn').fire('click');
  byClass(row('wp@cc'), 'cl-menu-item').fire('click');
  assert.deepEqual(p.ops().map(({ seq, ...m }) => m), [{ type: 'claudeOp', kind: 'pluginList', id: 'wp@cc' }], 'the size of its data first');
  p.answer({ ok: true, data: { ...PLUGINS, installed: [{ ...PLUGINS.installed[0], dataSize: { bytes: 3000, human: '2.9 KB' } }] } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Uninstall wp?');
  assert.equal(byClass(p.box(), 'cl-submessage').textContent, 'It has 2.9 KB of saved data.');
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => x.textContent), ['Uninstall and keep data', 'Uninstall and delete data', 'Cancel']);
  p.box().querySelectorAll('.cl-subbutton')[1].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'pluginUninstall', id: 'wp@cc', scope: 'user', keepData: false });
  p.answer({ ok: true, data: { ...PLUGINS, installed: PLUGINS.installed.filter((x) => x.id !== 'wp@cc'), reload: { told: 0, failed: 0 } } });
  await settle();
  assert.equal(row('wp@cc'), undefined);
  byClass(row('agent-work-plan@agent-tower'), 'cl-icon-btn').fire('click');
  byClass(row('agent-work-plan@agent-tower'), 'cl-menu-item').fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'pluginUninstall', id: 'agent-work-plan@agent-tower', scope: 'user', keepData: true },
    'the work plan plugin goes straight to the engine, which refuses it, keeping its data were it to go');
  p.answer({ ok: false, error: { code: 'refused', message: 'Agent Tower keeps this plugin installed, and uninstalling it deletes your plans. Turn it off instead.' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, "This plugin can't be uninstalled here.");
  assert.equal(byClass(p.box(), 'cl-submessage').textContent, 'Agent Tower keeps this plugin installed, and uninstalling it deletes your plans. Turn it off instead.');
  const builtin = openWith('plugins', PLUGINS);
  builtin.box().querySelectorAll('.cl-tab')[1].fire('click');
  assert.equal(byClass(builtin.box().querySelectorAll('.cl-plugin')[0], 'cl-icon-btn'), null, 'a built-in plugin has nothing to uninstall');
  assert.equal(builtin.box().querySelectorAll('.cl-plugin').length, 1, 'cc-plugin-verbs@builtin is not listed');
});

/* ---------- how the page and the panel load it ---------- */

test('chat.js makes the part for a Claude Code page only and hands it its messages, its items and the model pill', () => {
  assert.match(PAGE, /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \? window\.ClaudeExtras\.create\(/);
  assert.match(PAGE, /if \(CL && CL\.handles\(m\.type\)\) \{ CL\.onMessage\(m\); return; \}/);
  assert.match(PAGE, /case 'dialog':\n        if \(CL\) \{ CL\.createDialog\(entry\); break; \}/);
  assert.match(PAGE, /case 'dialog':\n        if \(CL\) CL\.fillDialog\(entry, item\);/);
  assert.match(PAGE, /if \(CL\) \{\n\s+pillTipName = loading \? null : name;\n\s+pillTipMore = \{ address: pill \? pill\.address : '', effort: !!effort \};\n\s+modelSel\.dataset\.tipBase = loading \? modelSel\.title : C\.modelPillTip\(name, pillOwnRow\(\), pillTipMore\);[\s\S]{0,400}?pillTipSettings = loading \? null : \{ key: [\s\S]{0,300}?CL\.paintModel\(pillTipSettings\);/,
    'the pill says what it does, as the Claude Code panel\'s does');
  assert.match(PAGE, /e\.item\.kind === 'dialog'\) && !e\.item\.decision && !e\.sent\) asksWaiting\+\+/, 'a card waiting counts as a request waiting');
  assert.ok(pageAt('claude-extras.js') > 0 && pageAt('claude-extras.js') < pageAt('chat.js'), 'loaded before chat.js');
  assert.ok(pageAt('claude-extras.css') > 0);
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'only theme colours');
  assert.match(CSS, /\.cl-cache-tip \{[^}]*pointer-events: none;/, 'the cache\'s words over the message box take no pointer, so they neither stay open nor block a click');
});

test('package.json has Review Session Changes and, on a changes tab\'s title bar, Show Latest Changes', () => {
  const cmds = PKG.contributes.commands;
  assert.ok(cmds.some((c) => c.command === 'agentTower.chat.reviewSessionChanges' && c.title === 'Review Session Changes'));
  const refresh = cmds.find((c) => c.command === 'agentTower.chat.refreshSessionChanges');
  assert.deepEqual([refresh.title, refresh.icon, refresh.enablement], ['Show Latest Changes', '$(refresh)', 'resource in agentTower.chat.oldChangesTabs']);
  assert.ok(PKG.contributes.menus['editor/title'].some((m) => m.command === 'agentTower.chat.refreshSessionChanges' && m.when === 'resource in agentTower.chat.changesTabs'));
  assert.ok(PKG.contributes.menus.commandPalette.some((m) => m.command === 'agentTower.chat.refreshSessionChanges' && m.when === 'false'));
});

/* ---------- what the Plugins dialog's rows say: installs, sources, load errors, notes and MCP servers ---------- */

const OFFICIAL = { name: 'claude-plugins-official', source: 'github', path: 'anthropics/claude-plugins-official' };
const SHA = '0123456789abcdef0123456789abcdef01234567';
const MARKET_ROWS = { installed: [], marketplaces: [OFFICIAL, { name: 'local', source: 'directory', path: '/m' }], available: [
  { id: 'few@claude-plugins-official', name: 'few', marketplace: 'claude-plugins-official', installCount: 999, source: './plugins/few' },
  { id: 'sub@claude-plugins-official', name: 'sub', marketplace: 'claude-plugins-official', installCount: 67930, source: { source: 'git-subdir', url: 'https://github.com/owner/tools.git', path: './plugin/', sha: SHA } },
  { id: 'npm@claude-plugins-official', name: 'npm', marketplace: 'claude-plugins-official', installCount: 1234567, source: { source: 'npm', package: '@example/plugin' } },
  { id: 'ref@claude-plugins-official', name: 'ref', marketplace: 'claude-plugins-official', installCount: 0, source: { source: 'github', repo: 'owner/repo', ref: 'v2' } },
  { id: 'cut@claude-plugins-official', name: 'cut', marketplace: 'claude-plugins-official', source: { source: 'url', url: 'https://git.example.com/team/a.git' }, sourceIsCut: true },
  { id: 'url@claude-plugins-official', name: 'url', marketplace: 'claude-plugins-official', source: { source: 'url', url: 'https://git.example.com/team/a.git' } },
  { id: 'gh@claude-plugins-official', name: 'gh', marketplace: 'claude-plugins-official', source: { source: 'github', repo: 'owner/repo' } },
  { id: 'loc@local', name: 'loc', marketplace: 'local', source: './loc' },
] };

test('an available plugin says its installs as the panel writes them, most installed first, and where it comes from', () => {
  assert.deepEqual([0, 999, 1000, 67930, 999949, 999950, 1234567].map(X.installsText), ['0', '999', '1k', '67.9k', '999.9k', '1m', '1.2m']);
  const t = X.pluginTabs(MARKET_ROWS);
  assert.deepEqual(t.available.map((a) => [a.name, a.installs]), [['npm', '1.2m installs'], ['sub', '67.9k installs'], ['few', '999 installs'],
    ['ref', ''], ['cut', ''], ['url', ''], ['gh', ''], ['loc', '']], 'by installs, and none written below one');
  const by = Object.fromEntries(t.available.map((a) => [a.name, a]));
  assert.deepEqual(by.few.link, { href: 'https://github.com/anthropics/claude-plugins-official/tree/main/plugins/few', repo: 'anthropics/claude-plugins-official', sha: '', folder: '' },
    'a path in the marketplace is linked under its repository');
  assert.deepEqual(by.sub.link, { href: `https://github.com/owner/tools/tree/${SHA}`, repo: 'owner/tools', sha: '0123456', folder: 'plugin' });
  assert.deepEqual(by.gh.link, { href: 'https://github.com/owner/repo', repo: 'owner/repo', sha: '', folder: '' });
  assert.deepEqual(by.url.link, { href: 'https://git.example.com/team/a.git', repo: '', sha: '', folder: '' }, 'an address of its own links to itself');
  assert.equal(by.npm.text, 'Source: npm: @example/plugin');
  assert.equal(by.ref.text, 'Source: GitHub: owner/repo · v2', 'a ref without a sha names it and links nowhere');
  assert.equal(by.cut.text, 'Source: https://git.example.com/team/a.git · …', 'a source the engine cut is not linked');
  assert.equal(by.loc.link, undefined, 'a folder marketplace has no page');
  assert.deepEqual([by.few.official, by.loc.official, by.few.from], [true, false, 'from claude-plugins-official']);
  assert.equal(X.sourceShown({ source: 'url', url: 'https://claude.ai/x/' }, false).href, undefined, 'no link to the panel\'s own sites');
});

const ROWS = { mcpStatusRead: true, installed: [
  { id: 'mcp@m', name: 'mcp', marketplace: 'm', scope: 'user', enabled: true, mcpServerNamespace: 'mcp',
    mcpServers: { echo: { status: 'connected' }, down: { status: 'failed', error: 'ENOENT' }, cfg: { url: '', status: 'failed' }, idle: {} } },
  { id: 'bad@m', name: 'bad', marketplace: 'm', scope: 'user', enabled: true,
    errors: ['Plugin bad has a corrupt manifest file at /p/plugin.json', 'Dependency "dep@m" is not installed — run `claude plugin install dep@m`', 'boom'],
    errorDetails: [{ type: 'generic-error', plugin: 'bad' }, { type: 'dependency-unsatisfied', plugin: 'bad', dependency: 'dep@m' }, { type: 'mystery' }] },
  { id: 'old@m', name: 'old', marketplace: 'm', scope: 'user', enabled: true, errors: ['needs 9.x'], errorDetails: [{ type: 'engine-range-unsatisfied' }] },
  { id: 'note@m', name: 'note', marketplace: 'm', scope: 'user', enabled: true, notes: ['Default commands/ folder is ignored', 'x'],
    noteDetails: [{ type: 'folder-shadowed-by-manifest', component: 'commands' }, { type: 'unknown-note' }] },
  { id: 'off@m', name: 'off', marketplace: 'm', scope: 'user', enabled: false },
  { id: 'blocked@m', name: 'blocked', marketplace: 'm', scope: 'user', enabled: true, errors: ["Marketplace 'm' is blocked"], errorDetails: [{ type: 'marketplace-blocked-by-policy', marketplace: 'm' }] },
  { id: 'lsp@builtin', name: 'lsp', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'LSP', errors: ['crashed'], errorDetails: [{ type: 'lsp-server-crashed', serverName: 'ts' }] },
  { id: 'quiet@builtin', name: 'quiet', marketplace: 'builtin', builtin: true, enabled: false, errors: ['x'] },
], available: [], marketplaces: [] };

test('an installed plugin\'s status, load errors and notes are put in the panel\'s words', () => {
  const t = X.pluginTabs(ROWS);
  const by = Object.fromEntries([...t.installed, ...t.builtin].map((r) => [r.id, r]));
  assert.deepEqual(['mcp@m', 'bad@m', 'old@m', 'note@m', 'off@m', 'blocked@m'].map((id) => [id, by[id].statusText, by[id].dot]), [
    ['mcp@m', 'Enabled: a server needs attention', true], ['bad@m', 'Failed to load', true], ['old@m', 'Not loaded', true],
    ['note@m', 'Enabled: has a note', true], ['off@m', 'Disabled', false], ['blocked@m', 'Not loaded', true]]);
  assert.deepEqual(by['bad@m'].errorLines, ["Its plugin.json isn't valid JSON.", 'It needs "dep@m", which isn\'t installed.', "It couldn't be loaded."]);
  assert.deepEqual(by['note@m'].noteLines, ['Its "commands" folder is ignored because its plugin.json lists "commands" files itself.', 'Part of it may not be running.']);
  assert.equal(X.errorLine('x', { type: 'path-not-found', path: 'a "quoted" path' }), 'A file it lists is missing: "a ’quoted’ path".', 'quotes inside a name are turned');
  assert.equal(X.errorLine('x', { type: 'mcp-config-invalid', serverName: 'n'.repeat(70) }), `Its MCP server "${'n'.repeat(59)}…" isn't set up correctly.`, 'a long name is cut at 60');
  assert.equal(X.errorLine('Marketplace m failed', { type: 'marketplace-not-found', marketplace: 'm', registrationHidden: 'declaration' }), 'Its marketplace, "m", is added, but it doesn\'t match its entry in settings.');
  assert.equal(X.errorLine('x', { type: 'toString' }), "It couldn't be loaded.", 'a type the panel does not know');
  assert.equal(X.noteLine('x', { type: 'mcp-server-suppressed-duplicate', serverName: 'echo', related: 'other' }), 'Its MCP server "echo" is already provided by "other", so this copy is skipped.');
  assert.deepEqual(t.attention.map((r) => r.name), ['LSP'], 'a built-in plugin that is on and failed needs attention; one turned off does not');
  assert.equal(X.pluginTabs(ROWS, 'lsp').attention.length, 0, 'not while searching');
});

test('the load-failed box: its title, the first error\'s words, and Disable, Uninstall and Copy error', () => {
  const t = X.pluginTabs(ROWS);
  const by = Object.fromEntries([...t.installed, ...t.builtin].map((r) => [r.id, r]));
  assert.deepEqual(X.loadFailedBox(by['bad@m']), {
    title: "bad couldn't be loaded",
    message: "Its plugin.json isn't valid JSON. Copy the error to see 2 more problems.",
    buttons: [{ label: 'Disable', primary: true, step: 'disable' }, { label: 'Uninstall', primary: false, step: 'uninstall' }, { label: 'Copy error', step: 'copy' }],
    copy: 'Plugin bad has a corrupt manifest file at /p/plugin.json | Dependency "dep@m" is not installed — run `claude plugin install dep@m` | boom',
  });
  const old = X.loadFailedBox(by['old@m']);
  assert.deepEqual([old.title, old.message, old.buttons.map((b) => [b.label, b.primary])], ["old isn't loaded", 'It needs another version of Claude Code.', [['Disable', false], ['Copy error', undefined]]]);
  assert.equal(X.loadFailedBox({ ...by['bad@m'], errors: ['?'], errorDetails: [{ type: 'mystery' }] }).message, 'Copy the error to see why.');
  assert.deepEqual(X.loadFailedBox(by['lsp@builtin']).buttons.map((b) => b.label), ['Disable', 'Copy error'], 'a built-in plugin has nothing to uninstall');
  /* The mark before a box's title, as the panel chooses it. */
  assert.equal(X.boxCaution("bad couldn't be loaded", 'x', ['Disable', 'Uninstall', 'Copy error']), 'failed');
  assert.equal(X.boxCaution("old isn't loaded", 'x', ['Disable', 'Copy error']), '', 'a plugin only not loaded is no failure');
  assert.equal(X.boxCaution('This plugin is turned on for your whole team.', 'x', ['Disable for me', 'Uninstall for everyone']), 'warning');
  assert.equal(X.boxCaution("This plugin can't be uninstalled here.", 'Your organization manages it. Ask your admin to remove it.', []), 'locked');
  assert.equal(X.boxCaution('Reload plugins', "This session couldn't reload its plugins.", ['Try again', 'Restart Claude']), 'failed');
});

test('a plugin\'s MCP servers: their status, the program not running them, and none read yet', () => {
  const servers = (data, live) => X.pluginTabs(data, '', [], live).installed[0].servers.map((s) => [s.name, s.dot, s.word, s.title, s.attention]);
  assert.deepEqual(servers(ROWS), [
    ['echo', 'connected', 'Connected', 'echo: connected', false],
    ['down', 'failed', 'Failed', 'down: failed - ENOENT', true],
    ['cfg', 'failed', 'Failed', 'cfg: failed', false],
    ['idle', 'unknown', 'Not loaded', 'idle: not loaded', false]], 'a server whose address is unset does not need attention');
  const unread = { ...ROWS, mcpStatusRead: undefined, installed: [{ ...ROWS.installed[0], mcpServers: { echo: {} } }] };
  assert.deepEqual(servers(unread), [['echo', 'unknown', 'Checking…', 'echo: checking…', false]]);
  assert.deepEqual(servers({ ...unread, mcpStatusError: 'timed out' }), [['echo', 'unknown', 'Not loaded', 'echo: not loaded', false]], 'a read that failed is an empty one');
  const live = new Map([['plugin:mcp:echo', { status: 'pending' }], ['plugin:mcp:idle', { status: 'needs-auth' }]]);
  assert.deepEqual(servers(ROWS, live).map((s) => s.slice(0, 3)), [['echo', 'pending', 'Connecting…'], ['down', 'unknown', 'Not loaded'], ['cfg', 'unknown', 'Not loaded'], ['idle', 'needs-auth', 'Needs sign-in']],
    'what the program said since replaces the list\'s');
  assert.equal(X.pluginTabs(ROWS, '', [], live).pending, 1);
  assert.equal(X.pluginTabs({ ...ROWS, installed: [{ ...ROWS.installed[0], mcpServers: { a: { status: 'pending' }, b: { status: 'pending' } } }] }).pending, 2);
  const offRow = X.pluginTabs({ ...ROWS, installed: [{ ...ROWS.installed[0], enabled: false }] }).installed[0];
  assert.deepEqual([offRow.statusText, offRow.servers.some((s) => s.attention)], ['Disabled', false], 'only a plugin that is on has a server needing attention');
});

test('the bidirectional controls in a plugin\'s strings are written out before they are drawn', () => {
  const controls = ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069'];
  assert.equal(X.bidiSafe(controls.join('')), '\\u061C\\u200E\\u200F\\u202A\\u202B\\u202C\\u202D\\u202E\\u2066\\u2067\\u2068\\u2069');
  const sneaky = `evil\u202Egnp.exe\u2066`;
  const t = X.pluginTabs({ mcpStatusRead: true, installed: [{ id: 'x@m', name: sneaky, marketplace: `m\u200F`, scope: 'user', enabled: true, summary: `s\u2067`,
    errors: [`Plugin ${sneaky} broke`], mcpServers: { [`srv\u202D`]: { status: 'failed', error: `e\u061C` } } }],
  available: [{ id: 'y@m', name: sneaky, description: `d\u202A`, marketplace: 'm' }], marketplaces: [{ name: `m\u2068`, source: 'directory', path: '/m' }] });
  const row = t.installed[0];
  const all = [row.name, row.from, row.summary, ...row.errors, ...row.errorLines, row.servers[0].name, row.servers[0].title, t.available[0].name, t.available[0].description, t.marketplaces[0].name].join(' ');
  assert.doesNotMatch(all, /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u);
  assert.equal(row.name, 'evil\\u202Egnp.exe\\u2066');
  assert.equal(row.servers[0].title, 'srv\\u202D: failed - e\\u061C');
  assert.equal(row.id, 'x@m', 'the id the calls name is left as it is');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8'), /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u, 'and the page\'s own code has none of them');
});

test('the dialog draws installs, the official mark and the source link', () => {
  const p = openWith('plugins', MARKET_ROWS);
  const row = (id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.availableId === id);
  assert.equal(byClass(row('sub@claude-plugins-official'), 'cl-plugin-installs').textContent, '67.9k installs');
  assert.equal(byClass(row('ref@claude-plugins-official'), 'cl-plugin-installs'), null);
  assert.equal(byClass(row('few@claude-plugins-official'), 'cl-plugin-official').title, 'Official Claude Code marketplace');
  const link = byClass(row('sub@claude-plugins-official'), 'cl-link');
  assert.equal(link.parentNode.textContent, 'GitHub: owner/tools\u00A0·\u00A00123456 · plugin');
  assert.equal(link.title, `https://github.com/owner/tools/tree/${SHA}`);
  assert.equal(byClass(row('url@claude-plugins-official'), 'cl-link').parentNode.textContent, 'Source: https://git.example.com/team/a.git');
  assert.ok(texts(row('npm@claude-plugins-official'), 'cl-plugin-from').includes('Source: npm: @example/plugin'));
  assert.deepEqual(p.box().querySelectorAll('.cl-plugin').map((li) => li.dataset.availableId).slice(0, 3), ['npm@claude-plugins-official', 'sub@claude-plugins-official', 'few@claude-plugins-official']);
});

test('an installed row draws its dot, its errors as a button to the load-failed box, its notes and its MCP servers', async () => {
  const p = openWith('plugins', ROWS);
  const row = (id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === id);
  assert.equal(p.box().querySelectorAll('.cl-section-title')[0].textContent, 'Built-in, needs attention');
  assert.ok(row('lsp@builtin'), 'the built-in plugin that needs attention is listed above the installed ones');
  assert.equal(byClass(row('mcp@m'), 'cl-plugin-dot').title, 'Enabled: a server needs attention');
  assert.equal(byClass(row('off@m'), 'cl-plugin-dot'), null, 'a plugin that is just off has no dot');
  assert.deepEqual(texts(row('note@m'), 'cl-load-note'), ['Its "commands" folder is ignored because its plugin.json lists "commands" files itself.', 'Part of it may not be running.']);
  const mcp = byClass(row('mcp@m'), 'cl-mcp');
  assert.equal(mcp.getAttribute('aria-label'), 'MCP servers');
  assert.equal(byClass(mcp, 'cl-mcp-label').textContent, 'MCP');
  assert.deepEqual(mcp.querySelectorAll('.cl-mcp-item').map((i) => [i.textContent, i.title]), [['echo', 'echo: connected'], ['down Failed', 'down: failed - ENOENT'], ['cfg', 'cfg: failed'], ['idle', 'idle: not loaded']]);
  const errs = byClass(row('bad@m'), 'cl-load-errors');
  assert.equal(errs.title, 'What you can do about this');
  assert.deepEqual(texts(errs, 'cl-load-error'), ["Its plugin.json isn't valid JSON.", 'It needs "dep@m", which isn\'t installed.', "It couldn't be loaded."]);
  errs.fire('click');
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, "bad couldn't be loaded");
  assert.equal(byClass(byClass(p.box(), 'cl-subtitle'), 'cl-caution').className, 'cl-caution failed');
  assert.equal(byClass(p.box(), 'cl-submessage').textContent, "Its plugin.json isn't valid JSON. Copy the error to see 2 more problems.");
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => x.textContent), ['Disable', 'Uninstall', 'Copy error', 'Cancel']);
  p.box().querySelectorAll('.cl-subbutton').find((x) => x.textContent === 'Copy error').fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'copy').map((m) => m.text), [X.loadFailedBox(X.pluginTabs(ROWS).installed[1]).copy]);
  assert.equal(byClass(p.box(), 'cl-subbox'), null, 'the box closes once it copied');
  byClass(row('bad@m'), 'cl-load-errors').fire('click');
  p.box().querySelectorAll('.cl-subbutton').find((x) => x.textContent === 'Disable').fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'pluginEnable', id: 'bad@m', enabled: false }, 'turned off as from its row');
});

/* The page's intervals on a clock the test moves (node:test's mock timers keep an interval that clears itself in its
   own callback going). */
function fakeIntervals() {
  const real = { setInterval: global.setInterval, clearInterval: global.clearInterval };
  const timers = new Map();
  let now = 0;
  global.setInterval = (fn, ms) => { const h = { unref() {} }; timers.set(h, { fn, ms, next: now + ms }); return h; };
  global.clearInterval = (h) => { timers.delete(h); };
  return {
    tick(ms) {
      const end = now + ms;
      for (;;) {
        let due = null;
        for (const [h, x] of timers) if (x.next <= end && (!due || x.next < due[1].next)) due = [h, x];
        if (!due) break;
        now = due[1].next;
        due[1].next += due[1].ms;
        due[1].fn();
      }
      now = end;
    },
    restore() { Object.assign(global, real); },
  };
}

test('while a plugin\'s server is connecting the dialog reads the servers again every 2 seconds, at most 30 times', async (t) => {
  const clock = fakeIntervals();
  t.after(() => clock.restore());
  assert.deepEqual([X.PENDING_MS, X.PENDING_READS], [2000, 30]);
  const pending = { mcpStatusRead: true, installed: [{ id: 'mcp@m', name: 'mcp', marketplace: 'm', scope: 'user', enabled: true, mcpServers: { echo: { status: 'pending' } } }], available: [], marketplaces: [] };
  const p = openWith('plugins', pending);
  const reads = () => p.ops().filter((m) => m.kind === 'mcpStatus');
  const item = () => byClass(p.box(), 'cl-mcp-item');
  assert.equal(item().title, 'echo: pending');
  clock.tick(1999);
  assert.equal(reads().length, 0);
  clock.tick(1);
  assert.equal(reads().length, 1);
  clock.tick(2000);
  assert.equal(reads().length, 1, 'not again while the last read is out');
  p.answer({ ok: true, data: { mcpServers: [{ name: 'plugin:mcp:echo', status: 'pending' }] } });
  await settle();
  clock.tick(2000);
  assert.equal(reads().length, 2);
  p.answer({ ok: true, data: { mcpServers: [{ name: 'plugin:mcp:echo', status: 'connected' }, { name: 'ide', status: 'connected' }] } });
  await settle();
  assert.equal(item().title, 'echo: connected');
  clock.tick(10000);
  assert.equal(reads().length, 2, 'none connecting: no more reads');
  /* A change reads the list back with the servers connecting again, and the reads start over. */
  byClass(p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'mcp@m'), 'cl-switch').fire('click');
  p.answer({ ok: true, data: { ...pending, reload: { told: 1, failed: 0 } } });
  await settle();
  assert.equal(item().title, 'echo: pending');
  for (let i = 0; i < 40; i++) {
    clock.tick(2000);
    const last = p.ops().slice(-1)[0];
    if (last.kind === 'mcpStatus' && !last.answered) { last.answered = true; p.answer({ ok: true, data: { mcpServers: [{ name: 'plugin:mcp:echo', status: 'pending' }] } }); await settle(); }
  }
  assert.equal(reads().length, 2 + 30, 'at most 30 reads while it stays connecting');
  p.cl.closeDialog();
});

test('/rewind\'s list says how long ago each message was sent, as the panel\'s list does', () => {
  assert.deepEqual([0, 59999, 60000, 30 * 60000, 3 * 3600000, 2 * 86400000].map(X.agoText), ['just now', 'just now', '1m ago', '30m ago', '3h ago', '2d ago']);
});

/* ---------- the Plugins dialog's source links, boxes, Built-in tab and Marketplaces tab, as the panel has them ---------- */

test('a source link is one link to its address; a click on it, a script\'s too, stays in the page and asks the host to open it once', () => {
  const p = openWith('plugins', MARKET_ROWS);
  const row = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.availableId === 'sub@claude-plugins-official');
  const links = row.querySelectorAll('.cl-link');
  assert.equal(links.length, 1, 'the repository and the commit are one link');
  assert.equal(links[0].href, `https://github.com/owner/tools/tree/${SHA}`);
  assert.equal(links[0].title, `https://github.com/owner/tools/tree/${SHA}`);
  assert.ok(links[0].classList.contains('cl-source-link'));
  const ev = links[0].fire('click', { isTrusted: false });
  assert.deepEqual([ev.defaultPrevented, p.links], [true, [`https://github.com/owner/tools/tree/${SHA}`]], 'not followed, so the webview stays on the page; opened by the host, once');
});

test('a marketplace\'s source link and the Hooks dialog\'s Learn more link are taken by the page and opened by the host once each', () => {
  const p = openWith('plugins', MARKET_ROWS);
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');
  const market = byClass(p.box(), 'cl-source-link');
  assert.equal(market.href, 'https://github.com/anthropics/claude-plugins-official');
  assert.equal(market.fire('click', { isTrusted: false }).defaultPrevented, true);
  p.cl.closeDialog();
  const h = openWith('hooks', { canEdit: false, hooks: [], events: [], eventCatalog: [], notices: [], errors: [] });
  const more = h.box().querySelectorAll('.cl-link').find((a) => a.textContent === 'Learn more about hooks');
  assert.equal(more.href, 'https://code.claude.com/docs/en/hooks');
  assert.equal(more.fire('click').defaultPrevented, true);
  assert.deepEqual([p.links, h.links], [['https://github.com/anthropics/claude-plugins-official'], ['https://code.claude.com/docs/en/hooks']]);
});

test('a box\'s answers: the main one filled, one that removes in red, two side by side', () => {
  assert.deepEqual(X.boxButtons([{ label: 'Disable', primary: true }, { label: 'Uninstall', primary: false }, { label: 'Copy error' }]), [
    { label: 'Disable', primary: true, removes: false }, { label: 'Uninstall', primary: false, removes: true },
    { label: 'Copy error', primary: false, removes: false }, { label: 'Cancel', primary: false, removes: false }]);
  assert.deepEqual(X.boxButtons([{ label: 'Remove marketplace' }], 'Close').map((b) => [b.label, b.primary, b.removes]), [['Remove marketplace', true, false], ['Close', false, false]],
    'the first is the main one when none is marked, and the main one is not drawn as removing');
  assert.deepEqual(X.boxButtons([{ label: 'Uninstall and keep data', primary: true }, { label: 'Uninstall and delete data', primary: false }]).map((b) => b.removes), [false, true, false]);
  assert.deepEqual(X.boxButtons([], 'Close').map((b) => [b.label, b.primary]), [['Close', true]], 'with no answer the close button is the main one');
  const p = openWith('plugins', ROWS);
  byClass(p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'bad@m'), 'cl-load-errors').fire('click');
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => [x.textContent, x.className]), [
    ['Disable', 'cl-subbutton primary'], ['Uninstall', 'cl-subbutton removes'], ['Copy error', 'cl-subbutton'], ['Cancel', 'cl-subbutton']]);
  assert.equal(byClass(p.box(), 'cl-subactions').className, 'cl-subactions', 'four answers go in a column');
  p.box().querySelectorAll('.cl-subbutton').find((x) => x.textContent === 'Cancel').fire('click');
  byClass(p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'off@m'), 'cl-icon-btn').fire('click');
  byClass(p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'off@m'), 'cl-menu-item').fire('click');
  p.answer({ ok: true, data: { installed: [{ id: 'off@m', scope: 'user', dataSize: { bytes: 9, human: '9 B' } }] } });
  return settle().then(() => {
    assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Uninstall off?');
    assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((x) => x.className), ['cl-subbutton primary', 'cl-subbutton removes', 'cl-subbutton']);
  });
});

test('the Built-in tab groups its plugins as the panel does, and a row names no version or scope it does not know', () => {
  const data = { installed: [
    { id: 'privacy@builtin', name: 'privacy', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Privacy', summary: 'Blocks your email as a client ID', category: 'security', version: 'unknown', scope: 'user' },
    { id: 'agents@builtin', name: 'agents', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'AGENTS.md', summary: 'AGENTS.md as project instructions', category: 'model-input', version: 'unknown', scope: 'user' },
    { id: 'authoring@builtin', name: 'authoring', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Plugin authoring', category: 'skills-and-agents', version: 'unknown', scope: 'user' },
    { id: 'odd@builtin', name: 'odd', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Odd', category: 'toString' },
    { id: 'abc@builtin', name: 'abc', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Abc', category: 'security' },
  ], marketplaces: [] };
  const t = X.pluginTabs(data);
  assert.deepEqual(t.builtinGroups.map((g) => [g.title, g.rows.map((r) => r.name)]), [['What Claude sees', ['AGENTS.md']], ['Skills and agents', ['Plugin authoring']],
    ['Security', ['Abc', 'Privacy']], ['Other', ['Odd']]]);
  assert.deepEqual(t.builtin.map((r) => r.from), ['', '', '', '', ''], 'no "vunknown", and no scope for a built-in plugin');
  assert.deepEqual(['unknown', '', '1.0.0', 'v2', '0123456789ab', '0123456789ab-01234567', 'main', 'a b'].map(X.versionText),
    ['', '', 'v1.0.0', 'version v2', 'version 0123456', 'version 0123456', 'version main', '']);
  const rows = X.pluginTabs({ installed: [
    { id: 'm@cc', name: 'm', marketplace: 'cc', scope: 'managed', enabled: true, version: '1.0.0' },
    { id: 'n@cc', name: 'n', marketplace: 'cc', scope: 'managed', enabled: false, version: '1.0.0' },
    { id: 'far@cc', name: 'far', marketplace: 'cc', scope: 'project', enabled: true, projectPath: '/other' },
    { id: 'in@inline', name: 'in', marketplace: 'inline', scope: 'user', enabled: true },
  ] }, '', ['/w']).installed;
  assert.deepEqual(rows.map((r) => r.from), ['from cc · v1.0.0', 'from cc · v1.0.0 · Managed', 'from cc', ''], 'the organization\'s scope only while it keeps the plugin off, none for another project\'s copy or a plugin with nothing to install');
  const p = openWith('plugins', data);
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'builtin').fire('click');
  assert.deepEqual(texts(p.box(), 'cl-section-title'), ['What Claude sees', 'Skills and agents', 'Security', 'Other']);
  assert.equal(p.box().querySelectorAll('.cl-plugin-from').length, 0, 'no line of facts under a built-in plugin');
});

test('the Marketplaces tab names each source as the panel does', () => {
  assert.deepEqual([{ source: 'directory', path: '/m' }, { source: 'github', path: 'o/r' }, { source: 'git', path: 'https://g/x.git' }, { source: 'url', path: 'https://u/m.json' },
    { source: 'file', path: '/f.json' }, { source: 'npm', path: '@a/b' }, { source: 'settings', path: 'x' }, { source: 'constructor', path: 'x' }, { source: 'github', path: '' }].map(X.marketSource),
  ['Directory: /m', 'GitHub: o/r', 'Git: https://g/x.git', 'URL: https://u/m.json', 'File: /f.json', 'npm: @a/b', '', '', '']);
  const p = openWith('plugins', MARKET_ROWS);
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');
  assert.deepEqual(texts(p.box(), 'cl-market-source'), ['GitHub: anthropics/claude-plugins-official', 'Directory: /m']);
});

/* ---------- the Permission rules dialog ---------- */

const RULES = { canEdit: true, originalCwd: '/w', workspaceDirectories: [{ path: '/extra', source: 'localSettings', sourceLabel: 'project local settings' }], errors: [],
  rules: [
    { behavior: 'allow', source: 'userSettings', sourceLabel: 'user settings', rule: 'Bash(ls)', description: { prefix: 'Run ', emphasis: 'ls' }, editability: 'persistent', readOnly: '', removable: true },
    { behavior: 'allow', source: 'userSettings', sourceLabel: 'user settings', rule: 'WebFetch', description: { prefix: 'Fetch any ', emphasis: 'web page' }, editability: 'persistent', readOnly: '', removable: true },
    { behavior: 'allow', source: 'session', sourceLabel: 'current session', rule: 'Read', editability: 'session', readOnly: 'Approved for this session only; not saved in a settings file.', removable: false },
    { behavior: 'deny', source: 'policySettings', sourceLabel: 'enterprise managed settings', rule: 'Bash(rm *)', editability: 'policy', readOnly: 'Managed by enterprise settings.', removable: false },
  ],
  offInAutoMode: [{ behavior: 'allow', source: 'userSettings', sourceLabel: 'user settings', rule: 'Bash(curl *)', editability: 'persistent', readOnly: '', removable: true }] };

test('Permission rules lists Allow, Ask and Deny by where each rule comes from, the rules auto mode leaves off in Allow, and the workspace', () => {
  const v = X.permissionView(RULES, 'auto');
  assert.deepEqual(v.sections.map((s) => [s.title, s.lines.map((l) => (l.kind === 'source' ? `[${l.text}${l.readOnly ? ` / ${l.readOnly}` : ''}]` : `${l.text}${l.offIn ? ' (off)' : ''}${l.removable ? ' x' : ''}`))]), [
    ['Allow (4)', ['[From user settings]', 'Bash(ls) x', 'WebFetch x', 'Bash(curl *) (off) x', '[From current session / Approved for this session only; not saved in a settings file.]', 'Read']],
    ['Ask', []],
    ['Deny (1)', ['[From enterprise managed settings]', 'Bash(rm *)']]]);
  assert.equal(v.sections[0].lines[1].description, null, 'an allow rule of Bash with the command alone shows no reading');
  assert.deepEqual(v.sections[0].lines[2].description, { prefix: 'Fetch any ', emphasis: 'web page' });
  assert.equal(v.sections[0].lines[3].origin, 'From user settings (off in auto mode)');
  assert.deepEqual(v.workspace, { title: 'Workspace (2)', rows: [{ text: '/w', from: 'Original working directory' }, { text: '/extra', from: 'From project local settings' }] });
  const empty = X.permissionView({ canEdit: true, rules: [], workspaceDirectories: [], originalCwd: '/w' }, 'default');
  assert.deepEqual([empty.empty, empty.emptyText, empty.hint], [true, 'No permission rules are saved.', 'Choosing “Yes, allow” when Claude asks to run a command saves a rule here, or add one below.']);
  assert.equal(X.permissionView({ rules: [], workspaceDirectories: [] }, 'auto').emptyText, 'This list leaves out allow rules that are off in auto mode.');
  assert.equal(X.permissionView({ rules: [], workspaceDirectories: [], managedOnly: true }, 'default').banners[0].text, 'Enterprise managed settings allow only managed permission rules.');
  assert.equal(X.permissionView({ rules: [], errors: [{ file: '/w/.claude/settings.json', message: 'Invalid or malformed JSON' }] }, 'default').banners[0].text,
    'Settings file failed to load: /w/.claude/settings.json — Invalid or malformed JSON. Its settings, including permission rules, are not in effect.');
  assert.deepEqual(X.RULE_DESTINATIONS.map((d) => d.label), ['this project (just you)', 'all projects', 'this project (shared)']);
});

test('a rule is added for where it is saved and removed after the panel\'s question, each through the host, a pending one with the notice', async () => {
  const p = openWith('permissions', RULES);
  assert.ok(p.box().className.includes('cl-settings-box'));
  p.box().querySelectorAll('.cl-rule-add').find((b) => b.getAttribute('aria-label') === 'Add rule to Ask').fire('click');
  assert.equal(byClass(p.box(), 'cl-rule-panel-title').textContent, 'Add ask rule');
  byClass(p.box(), 'cl-rule-buttons').querySelectorAll('button')[0].fire('click');
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Rule is required.');
  const input = byClass(p.box(), 'cl-rule-input');
  input.value = ' Bash(git *) ';
  input.fire('input');
  const select = byClass(p.box(), 'cl-rule-select');
  select.value = 'userSettings';
  select.fire('change');
  byClass(p.box(), 'cl-rule-buttons').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'ruleAdd', rules: ['Bash(git *)'], behavior: 'ask', destination: 'userSettings' });
  assert.equal(byClass(p.box(), 'cl-rule-buttons').querySelectorAll('button')[0].textContent, 'Adding…');
  p.answer({ ok: true, data: { ...RULES, pending: true, notice: 'Saved to user settings. Not listed yet: this session is still re-reading its settings (reopen this dialog to check).' } });
  await settle();
  assert.ok(texts(p.box(), 'cl-rule-banner').includes('Saved to user settings. Not listed yet: this session is still re-reading its settings (reopen this dialog to check).'));
  const remove = p.box().querySelectorAll('.cl-rule-remove').find((b) => b.getAttribute('aria-label') === 'Remove allow rule WebFetch');
  assert.equal(remove.getAttribute('aria-description'), 'From user settings');
  remove.fire('click');
  assert.equal(byClass(p.box(), 'cl-rule-panel-title').textContent, 'Remove allow rule?');
  assert.equal(byClass(p.box(), 'cl-rule-note').textContent, 'The rule is deleted from its settings file and stops applying to this session once Claude Code has re-read its settings.');
  byClass(p.box(), 'cl-rule-buttons').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'ruleRemove', rule: 'WebFetch', behavior: 'allow', source: 'userSettings' });
  p.answer({ ok: false, error: { message: 'Rule not found', code: 'not_found' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Couldn’t remove the rule: Rule not found');
  assert.equal(p.posted.filter((m) => m.type === 'claudeDialog' && m.again).length, 1, 'the rules are read again');
  p.box().fire('keydown', { key: 'Escape' });
  assert.equal(byClass(p.box(), 'cl-rule-panel'), null, 'Esc goes back to the list');
  assert.ok(p.box(), 'and leaves the dialog open');
});

/* ---------- the Memory dialog ---------- */

const NOW = Date.UTC(2026, 11, 14);
const MEMORY = { files: [{ kind: 'project', path: '/w/CLAUDE.md', label: 'CLAUDE.md', description: 'Project', exists: false, shownDescription: 'Create ./CLAUDE.md' },
  { kind: 'local', path: '/w/CLAUDE.local.md', label: 'CLAUDE.local.md', description: '', exists: true, shownDescription: 'Local, not checked in' }],
folders: [{ kind: 'auto', path: '/m', label: 'Open auto-memory folder', description: '/m' }],
memories: [{ name: 'style', path: '/m/style.md', description: 'How to write', type: 'feedback', modifiedMs: NOW - 3 * 86400000, deletable: true },
  { name: 'MEMORY', path: '/m/MEMORY.md', description: null, type: 'index', modifiedMs: NOW, deletable: false }],
autoMemory: { enabled: true, toggleable: true, status: 'on', folderState: 'used' }, autoDream: { shown: false }, chatMemory: null };

test('Memory has its switches, the way to Instructions, the memories with how long ago each changed, and the folders; Instructions the CLAUDE.md files', () => {
  assert.deepEqual([0, 86400000, 3 * 86400000, 20 * 86400000, 90 * 86400000, 400 * 86400000, 800 * 86400000].map((ms) => X.memoryAgo(NOW - ms, NOW)),
    ['today', 'yesterday', '3 days ago', '2 weeks ago', '3 months ago', '1 year ago', '2 years ago']);
  const v = X.memoryView(MEMORY, 'memory', NOW);
  assert.deepEqual(v.rows.map((r) => [r.kind, r.label, r.meta || r.description || r.detail || '']), [
    ['toggle', 'Auto-memory', 'Lets Claude keep notes between sessions. Sets the default for all projects.'], ['instructions', 'Instructions', 'Edit CLAUDE.md files'],
    ['memory', 'style', 'feedback · 3 days ago'], ['memory', 'MEMORY', 'index · today'], ['folder', 'Open auto-memory folder', '/m']]);
  assert.deepEqual(X.memoryView(MEMORY, 'instructions').rows.map((r) => [r.label, r.description]), [['CLAUDE.md', 'Create ./CLAUDE.md'], ['CLAUDE.local.md', 'Local, not checked in']]);
  assert.equal(X.memoryView({ ...MEMORY, memories: [] }).empty, 'No memories saved for this project yet');
  assert.equal(X.memoryView({ ...MEMORY, memories: null, folders: [], autoMemory: { enabled: false } }).empty, 'Saved memories are kept while auto-memory is off.');
  assert.match(X.memoryView({ ...MEMORY, autoMemory: { folderState: 'moved' } }).empty, /^This project’s memories moved to a Claude account/);
  assert.deepEqual(X.memoryView({ ...MEMORY, autoDream: { shown: true, enabled: false, toggleable: false, status: 'off while auto-memory is off', detail: '' } }).rows[1].status, 'off while auto-memory is off');
  assert.deepEqual(X.memoryShown(`a${String.fromCodePoint(0x200b)}b\nc`), { text: 'a\\u{200B}b\nc', hidden: true });
});

test('a memory is read on its own page, edited and saved with its line breaks, and deleted after the panel\'s question; /instructions opens at the files', async () => {
  const p = openWith('memory', MEMORY);
  assert.ok(p.box().className.includes('cl-settings-box'));
  p.box().querySelectorAll('.cl-memory-row').find((b) => b.textContent.startsWith('style')).fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'memoryRead', row: MEMORY.memories[0] });
  p.answer({ ok: true, data: { content: 'one\r\ntwo\r\n', version: 'v1', editable: true } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-step-title').textContent, 'style');
  assert.equal(byClass(p.box(), 'cl-memory-text').textContent, 'one\ntwo\n');
  const actions = () => byClass(p.box(), 'cl-memory-actions').querySelectorAll('button').map((b) => b.textContent);
  assert.deepEqual(actions(), ['Edit', 'Open in editor', 'Delete']);
  byClass(p.box(), 'cl-memory-actions').querySelectorAll('button')[0].fire('click');
  const area = byClass(p.box(), 'cl-memory-text');
  assert.equal(area.tagName, 'TEXTAREA');
  area.value = 'one\ntwo\nthree\n';
  area.fire('input');
  byClass(p.box(), 'cl-memory-save').fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'memoryWrite', row: MEMORY.memories[0], content: 'one\r\ntwo\r\nthree\r\n', version: 'v1' }, 'its line breaks kept');
  p.answer({ ok: true, data: { content: 'one\r\ntwo\r\nthree\r\n', version: 'v2' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Memory saved');
  const del = byClass(p.box(), 'cl-memory-actions').querySelectorAll('button').find((b) => b.textContent === 'Delete');
  assert.equal(del.className, 'cl-action', 'a plain answer until its question is asked');
  del.fire('click');
  assert.equal(byClass(p.box(), 'cl-confirm-text').textContent, 'Delete style? This cannot be undone.');
  assert.deepEqual(byClass(p.box(), 'cl-memory-actions').querySelectorAll('button').map((b) => [b.textContent, b.className]),
    [['Edit', 'cl-action'], ['Open in editor', 'cl-action'], ['Delete memory', 'cl-action removes'], ['Cancel', 'cl-action']], 'the question takes the place of the main answer');
  byClass(p.box(), 'cl-confirm-row').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'memoryDelete', row: MEMORY.memories[0], version: 'v2' });
  p.answer({ ok: true, data: { ...MEMORY, memories: [MEMORY.memories[1]] } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-step-head'), null, 'back on the list');
  p.box().querySelectorAll('.cl-memory-row').find((b) => b.textContent.startsWith('Open auto-memory folder')).fire('click');
  assert.equal(p.ops().slice(-1)[0].kind, 'memoryFolderOpen');
  p.answer({ ok: true, data: { path: '/m', missing: true } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'The auto-memory folder doesn’t exist yet. Claude creates it on first use.');
  /* The switch, through the host; a pending answer says why the switch may not show it. */
  byClass(p.box().querySelectorAll('.cl-memory-row')[0], 'cl-switch').fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'memorySetting', setting: 'autoMemoryEnabled', enabled: false });
  p.answer({ ok: true, data: { ...MEMORY, pending: true, notice: 'Saved to your user settings, but this session still shows the previous value.' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Saved to your user settings, but this session still shows the previous value.');
  /* /instructions: the Memory dialog at its files; picking one opens it through the host. */
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'memory', page: 'instructions' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'memory', seq: p.posted.filter((m) => m.type === 'claudeDialog' && !m.again).slice(-1)[0].seq, state: 'ready', data: MEMORY });
  assert.deepEqual(texts(p.box(), 'cl-memory-label'), ['CLAUDE.md', 'CLAUDE.local.md']);
  p.box().querySelectorAll('.cl-memory-row')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'instructionsOpen', row: MEMORY.files[0] });
  p.cl.closeDialog();
});

test('Memory is laid out as the panel lays it out: a line under the switch, one over the folder after the memories, or the words that say there is none; /instructions is the Instructions dialog', () => {
  const order = (p) => byClass(p.box(), 'cl-memory-list').childNodes.map((n) => (n.classList.contains('cl-memory-sep') ? '—' : n.classList.contains('cl-memory-empty') ? `(${n.textContent})` : n.querySelector('.cl-memory-label').textContent));
  const p = openWith('memory', MEMORY);
  assert.deepEqual(order(p), ['Auto-memory', '—', 'Instructions', 'style', 'MEMORY', '—', 'Open auto-memory folder']);
  assert.deepEqual(p.box().querySelectorAll('.cl-memory-row').map((r) => !!r.querySelector('.codicon-chevron-right')), [false, true, true, true, true]);
  assert.deepEqual(texts(p.box().querySelectorAll('.cl-memory-row')[1], 'cl-memory-path'), ['Edit CLAUDE.md files'], 'where Instructions leads, beside its name');
  const q = openWith('memory', { ...MEMORY, memories: [] });
  assert.deepEqual(order(q), ['Auto-memory', '—', 'Instructions', '(No memories saved for this project yet)', 'Open auto-memory folder']);
  const i = page();
  i.cl.onMessage({ type: 'claudeOpenDialog', kind: 'memory', page: 'instructions' });
  i.cl.onMessage({ type: 'claudeDialog', kind: 'memory', seq: 1, state: 'ready', data: MEMORY });
  const box = byClass(i.doc.body, 'cl-dialog-box');
  assert.deepEqual([byClass(box, 'cl-dialog-title').textContent, box.getAttribute('aria-label'), byClass(box, 'cl-step-head')], ['Instructions', 'Instructions', null]);
  assert.deepEqual(box.querySelectorAll('.cl-memory-row').map((r) => [r.querySelector('.cl-memory-label').textContent, !!r.querySelector('.codicon-chevron-right')]), [['CLAUDE.md', false], ['CLAUDE.local.md', false]]);
});

/* ---------- the Hooks dialog ---------- */

const HOOKS = { canEdit: true, notices: [], policy: {}, errors: [],
  events: [{ name: 'PreToolUse', summary: 'Before a tool runs', supportsMatcher: true, hookCount: 2 }, { name: 'Stop', summary: 'When Claude stops', supportsMatcher: false, hookCount: 1 }],
  eventCatalog: [{ name: 'PreToolUse', summary: 'Before a tool runs', supportsMatcher: true }, { name: 'Stop', summary: 'When Claude stops', supportsMatcher: false }],
  hooks: [
    { event: 'PreToolUse', matcher: 'Bash', source: 'localSettings', sourceBadge: 'Local', sourceLabel: 'Local settings (.claude/settings.local.json)', type: 'command', displayText: 'echo hi', commandText: 'echo hi', contentLabel: 'Command',
      editable: { matcher: 'Bash', config: { type: 'command', command: 'echo hi', timeout: 5, extra: 1 } }, editableHere: true, readOnly: '' },
    { event: 'PreToolUse', matcher: '', source: 'pluginHook', sourceBadge: 'Plugin', sourceLabel: 'Plugin', type: 'http', displayText: 'https://h', commandText: 'https://h', contentLabel: 'URL', pluginName: 'p',
      editableHere: false, readOnly: 'Defined by the p plugin; change it in the plugin.' },
    { event: 'Stop', matcher: '', source: 'userSettings', sourceBadge: 'User', sourceLabel: 'User settings (~/.claude/settings.json)', type: 'prompt', displayText: 'Check', commandText: 'Check', contentLabel: 'Prompt', disabled: true,
      editable: { matcher: '', config: { type: 'prompt', prompt: 'Check' } }, editableHere: true, readOnly: '' },
  ] };

test('Hooks groups hooks by event, each with its source, type and matcher as the panel writes them; the form\'s fields read and write a hook as the panel\'s do', () => {
  const v = X.hooksView(HOOKS);
  assert.deepEqual(v.groups.map((g) => [g.event, g.summary, g.matchers.flatMap((m) => m.rows.map((r) => `${r.text} | ${r.badge}${r.disabled ? ' | Disabled' : ''}`))]), [
    ['PreToolUse', 'Before a tool runs', ['echo hi | Local · Matcher: Bash', 'https://h | Plugin · HTTP · Matcher: (all)']],
    ['Stop', 'When Claude stops', ['Check | User · Prompt | Disabled']]]);
  assert.equal(X.hooksView({ ...HOOKS, hooks: [] }).empty, true);
  assert.deepEqual(X.HOOK_TYPES.map((t) => t.label), ['Command', 'Prompt', 'Agent', 'HTTP', 'MCP tool']);
  assert.deepEqual(X.HOOK_SAVE_TO.map((t) => [t.label, t.description]), [['Local', 'Private to you in this project (.claude/settings.local.json)'],
    ['User', 'Available in all your projects (~/.claude/settings.json)'], ['Project', 'Shared via .claude/settings.json in this project']]);
  const form = X.hookFormOf({ source: 'localSettings', event: 'PreToolUse', matcher: 'Bash', config: HOOKS.hooks[0].editable.config }, HOOKS.eventCatalog);
  assert.deepEqual([form.type, form.fields.command, form.fields.timeout, form.fields.async], ['command', 'echo hi', '5', '']);
  form.fields.timeout = '0';
  assert.deepEqual(X.hookOf(form, HOOKS.hooks[0].editable.config), { ok: false, error: 'Timeout in seconds must be a number above 0.', key: 'timeout' });
  form.fields.timeout = '10';
  form.fields.args = '["-c"]';
  form.fields.async = 'true';
  assert.deepEqual(X.hookOf(form, HOOKS.hooks[0].editable.config), { ok: true, hook: { extra: 1, type: 'command', command: 'echo hi', args: ['-c'], async: true, timeout: 10 } }, 'a key the form does not show is kept');
  const spec = (key) => [...Object.values(X.HOOK_FIELDS).flat()].find((s) => s.key === key);
  assert.deepEqual(X.hookFieldValue(spec('headers'), 'Authorization: Bearer x\nbad'), { ok: false, error: 'Headers must be "Header-Name: value" (line 2).' });
  assert.deepEqual(X.hookFieldValue(spec('input'), '[1]'), { ok: false, error: 'Input must be a JSON object.' });
  assert.deepEqual(X.hookFieldValue(spec('url'), ' '), { ok: false, error: 'URL is required.' });
  assert.equal(X.hookFieldText(spec('headers'), { A: '***' }), 'A: ');
  const http = X.hookFormOf({ config: { type: 'http', url: 'https://h', headers: { A: '***' } } }, HOOKS.eventCatalog);
  assert.deepEqual(X.hookOf(http, { type: 'http', url: 'https://h', headers: { A: '***' } }).hook, { type: 'http', url: 'https://h' }, 'headers not typed again are left for the program to keep');
});

test('a hook is added with Save to, its event and type, edited, removed after the panel\'s question, and a refused edit opens the panel\'s box', async () => {
  const p = openWith('hooks', HOOKS);
  assert.ok(p.box().className.includes('cl-hooks-box'));
  assert.deepEqual(texts(p.box(), 'cl-hook-text'), ['echo hi', 'https://h', 'Check']);
  assert.equal(byClass(p.box(), 'cl-hook-foot').textContent, 'Learn more about hooks', 'where hooks can be changed here the new look says nothing more');
  assert.equal(byClass(byClass(p.box(), 'cl-dialog-head'), 'cl-hook-add').textContent, 'Add hook', 'Add hook in the title bar beside the list');
  const readOnly = openWith('hooks', { ...HOOKS, canEdit: false });
  assert.equal(byClass(readOnly.box(), 'cl-hook-foot').textContent, 'To add or modify hooks, edit settings.json directly or ask Claude.Learn more about hooks');
  assert.equal(byClass(readOnly.box(), 'cl-hook-add'), null);
  readOnly.cl.closeDialog();
  const none = openWith('hooks', { ...HOOKS, hooks: [] });
  assert.ok(byClass(none.box(), 'cl-dialog-content').querySelectorAll('.cl-hook-add').length === 1, 'with none, Add hook under the words that say so');
  none.cl.closeDialog();
  /* A plugin's hook: its page, read-only. */
  p.box().querySelectorAll('.cl-hook-row')[1].fire('click');
  assert.equal(byClass(p.box(), 'cl-step-title').textContent, 'PreToolUse hook');
  const ro = byClass(p.box(), 'cl-hook-readonly');
  assert.deepEqual([ro.textContent, !!ro.querySelector('.codicon-lock')], ['Defined by the p plugin; change it in the plugin.', true], 'in a box with a lock, as the panel says it');
  assert.deepEqual(p.box().querySelectorAll('dt').map((x) => x.textContent), ['Matcher', 'Type', 'Source', 'Plugin']);
  byClass(p.box(), 'cl-step-back').fire('click');
  /* Add: Save to, the event, a type and its fields. */
  byClass(p.box(), 'cl-hook-add').fire('click');
  assert.equal(byClass(p.box(), 'cl-step-title').textContent, 'Add hook');
  assert.equal(byClass(byClass(p.box(), 'cl-dialog-head'), 'cl-dialog-title').hidden, true, 'the page\'s name stands in the title bar in place of the dialog\'s');
  assert.equal(byClass(p.box(), 'cl-step-back').getAttribute('aria-label'), 'Back to list');
  const saveTo = p.box().querySelectorAll('select').find((s) => s.id === 'cl-hook-choice-save-to');
  assert.deepEqual([saveTo.querySelectorAll('option').map((o) => o.textContent), texts(p.box(), 'cl-hook-note')[0]],
    [['Local', 'User', 'Project'], 'Private to you in this project (.claude/settings.local.json)'], 'a list of the choices, and what the one picked is under it');
  saveTo.value = 'userSettings';
  saveTo.fire('change');
  assert.equal(texts(p.box(), 'cl-hook-note')[0], 'Available in all your projects (~/.claude/settings.json)');
  assert.equal(p.box().querySelectorAll('input').find((i) => i.id === 'cl-hook-field-matcher').placeholder, 'For example Bash');
  assert.deepEqual(texts(p.box(), 'cl-hook-label-more').slice(0, 2), [' (leave empty to match everything)', ' (JSON array, optional; no shell when set)']);
  const event = p.box().querySelectorAll('select').find((s) => s.id === 'cl-hook-event');
  event.value = 'Stop';
  event.fire('change');
  assert.equal(p.box().querySelectorAll('input').some((i) => i.id === 'cl-hook-field-matcher'), false, 'an event without matchers asks for none');
  const command = p.box().querySelectorAll('textarea').find((i) => i.id === 'cl-hook-field-command');
  command.value = 'say done';
  command.fire('input');
  byClass(p.box(), 'cl-memory-actions').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'hookEdit', edit: { op: 'add', source: 'userSettings', event: 'Stop', matcher: '', hook: { type: 'command', command: 'say done' } } });
  p.answer({ ok: true, data: HOOKS });
  await settle();
  assert.equal(byClass(p.box(), 'cl-done').textContent, 'Hook saved');
  /* Edit, then remove after the question. */
  p.box().querySelectorAll('.cl-hook-row')[0].fire('click');
  assert.equal(byClass(p.box(), 'cl-step-title').textContent, 'Edit hook');
  byClass(p.box(), 'cl-memory-actions').querySelectorAll('button').find((b) => b.textContent === 'Remove').fire('click');
  assert.equal(byClass(p.box(), 'cl-confirm-text').textContent, 'Remove this hook from local settings?');
  byClass(p.box(), 'cl-confirm-row').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }).edit, { op: 'remove', source: 'localSettings', event: 'PreToolUse', target: { event: 'PreToolUse', matcher: 'Bash', hook: HOOKS.hooks[0].editable.config } });
  p.answer({ ok: false, error: { message: 'The local settings file could not be loaded, so the hook could not be removed.', code: 'file_unloadable', detail: 'Unexpected token',
    result: { refusal: { code: 'unloadable', file: '/w/.claude/settings.local.json' } } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Couldn’t change the settings file');
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((b) => b.textContent), ['Open settings file', 'Copy error', 'Close']);
  p.box().querySelectorAll('.cl-subbutton')[1].fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'copy').map((m) => m.text), ['Unexpected token']);
  p.box().querySelectorAll('.cl-subbutton')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'settingsFileOpen', file: '/w/.claude/settings.local.json' });
});

test('a hook\'s "if" is asked for only on the events that take it; on another a hook that has one shows it with the panel\'s warning', () => {
  assert.deepEqual([X.hookIf('PreToolUse'), X.hookIf('Stop'), X.hookIf('Stop', { type: 'command', if: 'Bash(git *)' })],
    [{ takes: true, dropped: false }, { takes: false, dropped: true }, { takes: false, dropped: false }]);
  const ids = (p) => p.box().querySelectorAll('input').map((i) => i.id);
  const p = openWith('hooks', HOOKS);
  byClass(p.box(), 'cl-hook-add').fire('click');
  assert.ok(ids(p).includes('cl-hook-field-if'), 'PreToolUse, the first event, takes it');
  const event = p.box().querySelectorAll('select').find((s) => s.id === 'cl-hook-event');
  event.value = 'Stop';
  event.fire('change');
  assert.equal(ids(p).includes('cl-hook-field-if'), false);
  const withIf = { ...HOOKS, hooks: [{ ...HOOKS.hooks[2], editable: { matcher: '', config: { type: 'command', command: 'say', if: 'Bash(git *)' } } }] };
  const q = openWith('hooks', withIf);
  q.box().querySelectorAll('.cl-hook-row')[0].fire('click');
  assert.ok(ids(q).includes('cl-hook-field-if'));
  assert.ok(texts(q.box(), 'cl-rule-banner').includes('The hook doesn’t run on Stop while this field is filled.'));
});

/* ---------- the Plugins dialog's marketplaces ---------- */

test('a marketplace is added from the Marketplaces tab and removed after the panel asks which installed plugins go with it', async () => {
  const data = { installed: [{ id: 'a@m', name: 'a', marketplace: 'm', scope: 'user', enabled: true }, { id: 'b@m', name: 'b', marketplace: 'm', scope: 'user', enabled: true }],
    marketplaces: [{ name: 'm', source: 'directory', path: '/m' }], available: [] };
  const p = openWith('plugins', data);
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');
  const input = byClass(p.box(), 'cl-market-input');
  assert.equal(input.placeholder, 'GitHub repo, URL, or path…');
  input.value = ' owner/repo ';
  input.fire('input');
  byClass(p.box(), 'cl-market-add').querySelectorAll('button')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'marketAdd', source: 'owner/repo' });
  p.answer({ ok: true, data: { ...data, marketplaces: [...data.marketplaces, { name: 'r', source: 'github', path: 'owner/repo' }], reload: { told: 1, failed: 0 } } });
  await settle();
  assert.ok(p.posted.some((m) => m.type === 'claudeDialog' && m.kind === 'plugins' && m.again), 'the plugins are listed again with the new marketplace\'s');
  const row = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.marketplace === 'r');
  assert.equal(byClass(row, 'cl-market-source').textContent, 'GitHub: owner/repo');
  assert.equal(byClass(row, 'cl-source-link').href, 'https://github.com/owner/repo');
  const rm = p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.marketplace === 'm').querySelectorAll('.cl-icon-btn').find((b) => b.getAttribute('aria-label') === 'Remove marketplace m');
  rm.fire('click');
  assert.equal(p.ops().slice(-1)[0].kind, 'pluginList', 'the installed plugins are read first');
  p.answer({ ok: true, data });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Remove this marketplace?');
  assert.equal(byClass(p.box(), 'cl-submessage').textContent, 'This usually also uninstalls its 2 installed plugins, "a" and "b", and deletes what they saved.');
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((b) => [b.textContent, b.className]), [['Remove', 'cl-subbutton removes'], ['Cancel', 'cl-subbutton primary']]);
  p.box().querySelectorAll('.cl-subbutton')[0].fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'marketRemove', name: 'm' });
  assert.deepEqual(X.removeMarketBox('x', [], true).message, 'None of its plugins are installed.');
  assert.match(X.removeMarketBox('x', ['a'], false).message, /^The list of installed plugins couldn't be read\./);
  /* A plugin whose marketplace is added but cannot be used: the load-failed box offers to add it again or remove it. */
  const lost = X.pluginTabs({ installed: [{ id: 'z@gone', name: 'z', marketplace: 'gone', scope: 'user', enabled: true, errors: ['x'], errorDetails: [{ type: 'marketplace-not-found', marketplace: 'gone', registrationHidden: 'source' }] }] }).installed[0];
  assert.deepEqual(X.loadFailedBox(lost).buttons.map((b) => [b.label, b.primary]), [['Add marketplace again', true], ['Remove marketplace', false], ['Disable', false], ['Uninstall', false], ['Copy error', undefined]]);
});

test("the Plugins dialog is the panel's 600px, Add beside the marketplace box, and the question before a removal over the dialog's top, 378px wide, the name in the code font and the answers side by side", async () => {
  const data = { installed: [], marketplaces: [{ name: 'm', source: 'directory', path: '/m' }], available: [] };
  const p = openWith('plugins', data);
  assert.ok(p.box().classList.contains('cl-plugins-box'));
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');
  assert.deepEqual(byClass(p.box(), 'cl-market-add').childNodes.map((c) => c.className), ['cl-input cl-search cl-market-input', 'cl-action']);
  p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.marketplace === 'm').querySelectorAll('.cl-icon-btn')
    .find((b) => b.getAttribute('aria-label') === 'Remove marketplace m').fire('click');
  p.answer({ ok: true, data });
  await settle();
  const ask = byClass(p.doc.body, 'cl-subbox');
  assert.deepEqual(ask.childNodes.map((c) => c.className), ['cl-subtitle', 'cl-detail', 'cl-submessage', 'cl-subactions halves']);
  assert.ok(byClass(byClass(ask, 'cl-subtitle'), 'cl-caution'), 'with the mark the name lines up with');
  assert.match(CSS, /\.cl-dialog-box\.cl-plugins-box \{\n\s*width: min\(600px, calc\(100vw - 32px\)\);/);
  assert.match(CSS, /\.cl-market-add \{\n\s*display: flex;\n\s*align-items: stretch;\n\s*gap: 8px;\n\s*margin-bottom: 12px;/);
  assert.match(CSS, /\.cl-market-add > \.cl-market-input \{\n\s*flex: 1;\n\s*width: auto;\n\s*margin-bottom: 0;/);
  assert.match(CSS, /\.cl-subcover \{[^}]*align-items: flex-start;/, 'not in the middle of the page');
  assert.match(CSS, /\.cl-subbox \{\n\s*box-sizing: border-box;\n\s*width: min\(378px, calc\(100% - 48px\)\);\n\s*margin: 59px clamp\(24px, 8vw, 32px\) 0;\n\s*padding: 16px 8px 16px 16px;/);
  assert.match(CSS, /\.cl-detail:not\(\.boxed\) \{\n\s*font-family: var\(--mono\);/);
  assert.match(CSS, /\.cl-subbox:has\(> \.cl-subtitle > \.cl-caution\) > \.cl-detail:not\(\.boxed\) \{\n\s*padding-left: 22px;/);
  assert.match(CSS, /\.cl-subactions\.halves \.cl-subbutton \{\n\s*flex: none;\n\s*width: auto;\n\s*min-width: 7em;\n\s*min-height: 28px;/, 'not stretched across the box');
});

test('the marketplace Agent Tower\'s work plan plugin comes from has no Remove, as removing it would uninstall that plugin and delete the plans', () => {
  const plan = { id: 'agent-work-plan@agent-tower', name: 'agent-work-plan', marketplace: 'agent-tower', scope: 'user', enabled: true, workPlan: true };
  const data = { installed: [plan], marketplaces: [{ name: 'agent-tower', source: 'directory', path: '/t' }, { name: 'm', source: 'directory', path: '/m' }], available: [] };
  assert.deepEqual(X.pluginTabs(data).marketplaces.map((m) => [m.id, m.keeps]), [['agent-tower', true], ['m', false]]);
  const p = openWith('plugins', data);
  byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');
  const removes = (id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.marketplace === id).querySelectorAll('.cl-icon-btn').filter((b) => /^Remove marketplace /.test(b.getAttribute('aria-label') || '')).length;
  assert.deepEqual([removes('agent-tower'), removes('m')], [0, 1]);
  const lost = X.pluginTabs({ installed: [{ ...plan, errors: ['x'], errorDetails: [{ type: 'marketplace-not-found', marketplace: 'agent-tower', registrationHidden: 'source' }] }] }).installed[0];
  assert.deepEqual(X.loadFailedBox(lost).buttons.map((b) => b.label), ['Add marketplace again', 'Disable', 'Uninstall', 'Copy error']);
});

/* ---------- refreshing a marketplace ---------- */

const REFRESH_DATA = { installed: [{ id: 'agent-work-plan@agent-tower', name: 'agent-work-plan', marketplace: 'agent-tower', scope: 'user', enabled: true, workPlan: true }],
  marketplaces: [{ name: 'agent-tower', source: 'directory', path: '/t' }, { name: 'm', source: 'directory', path: '/m' }], available: [] };
const marketRow = (p, id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.marketplace === id);
const refreshOf = (p, id) => byClass(marketRow(p, id), 'cl-market-refresh');
const marketsTab = (p) => byClass(p.box(), 'cl-tabs').querySelectorAll('.cl-tab').find((b) => b.dataset.tab === 'marketplaces').fire('click');

test('each marketplace has Refresh before Remove, as the panel has it; a click asks the engine to refresh it and the row is busy meanwhile', () => {
  const p = openWith('plugins', REFRESH_DATA);
  marketsTab(p);
  assert.deepEqual(marketRow(p, 'm').querySelectorAll('.cl-icon-btn').map((b) => [b.title, b.getAttribute('aria-label')]),
    [['Refresh marketplace', 'Refresh marketplace m'], ['Remove marketplace', 'Remove marketplace m']]);
  assert.ok(refreshOf(p, 'agent-tower'), 'the work plan plugin\'s marketplace can be refreshed, though not removed');
  assert.ok(refreshOf(p, 'm').querySelector('.codicon-refresh'));
  refreshOf(p, 'm').fire('click');
  assert.deepEqual(({ ...p.ops().slice(-1)[0], seq: 0 }), { type: 'claudeOp', seq: 0, kind: 'marketRefresh', name: 'm' });
  assert.deepEqual([marketRow(p, 'm').getAttribute('aria-busy'), refreshOf(p, 'm').getAttribute('aria-label')], ['true', 'Refreshing marketplace m']);
  assert.equal(marketRow(p, 'agent-tower').getAttribute('aria-busy'), null, 'only the row being refreshed');
  refreshOf(p, 'm').fire('click');
  assert.equal(p.ops().filter((o) => o.kind === 'marketRefresh').length, 1, 'a second click while it is refreshed asks nothing more');
});

test('a refreshed marketplace\'s answer is taken as the other plugin changes\' are: the list it read back, the reload, then the plugins listed again', async () => {
  const p = openWith('plugins', REFRESH_DATA);
  marketsTab(p);
  refreshOf(p, 'm').fire('click');
  const again = () => p.posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'plugins' && m.again).length;
  const before = again();
  p.answer({ ok: true, data: { ...REFRESH_DATA, marketplaces: [...REFRESH_DATA.marketplaces, { name: 'n', source: 'directory', path: '/n' }], reload: { told: 1, failed: 0 } } });
  await settle();
  assert.equal(again(), before + 1, 'the plugins are listed again');
  assert.ok(marketRow(p, 'n'), 'with what the engine read back');
  assert.deepEqual([marketRow(p, 'm').getAttribute('aria-busy'), refreshOf(p, 'm').getAttribute('aria-label')], [null, 'Refresh marketplace m'], 'the button is back');
  /* A session that could not load the plugins again says so, as after any other change. */
  refreshOf(p, 'm').fire('click');
  p.answer({ ok: true, data: { ...REFRESH_DATA, reload: { told: 1, failed: 1 } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'Reload plugins');
});

test('a refresh that fails says why in the engine\'s words, lists the plugins again, and gives the button back', async () => {
  const p = openWith('plugins', REFRESH_DATA);
  marketsTab(p);
  refreshOf(p, 'm').fire('click');
  p.answer({ ok: false, error: { message: 'This marketplace is no longer added. The list was out of date.\nMarketplace \'m\' not found', code: 'not_configured' } });
  await settle();
  assert.deepEqual([byClass(p.box(), 'cl-subtitle').textContent, byClass(p.box(), 'cl-submessage').textContent], ['This marketplace is no longer added.', 'The list was out of date.']);
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((b) => b.textContent), ['Refresh list', 'Copy error', 'Close']);
  assert.equal(p.ops().slice(-1)[0].kind, 'pluginList', 'the plugins are listed again');
  assert.deepEqual([marketRow(p, 'm').getAttribute('aria-busy'), refreshOf(p, 'm').getAttribute('aria-label')], [null, 'Refresh marketplace m']);
  p.box().querySelectorAll('.cl-subbutton')[1].fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'copy').map((m) => m.text), ['This marketplace is no longer added. The list was out of date.\nMarketplace \'m\' not found']);
  p.box().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Close').fire('click');
  refreshOf(p, 'm').fire('click');
  p.answer({ ok: false, error: { message: 'This marketplace can\'t be refreshed here. Your organization provides it.\nmanaged', code: 'managed' } });
  await settle();
  assert.deepEqual([byClass(p.box(), 'cl-subtitle').textContent, byClass(p.box(), 'cl-submessage').textContent], ['This marketplace can\'t be refreshed here.', 'Your organization provides it.']);
  assert.deepEqual(p.box().querySelectorAll('.cl-subbutton').map((b) => b.textContent), ['Copy error', 'Close']);
});
