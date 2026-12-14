// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page adds as Claude Code's own panel has it (media/claude-extras.js): the session's changes
 * button, the prompt cache's clock and words, the Status, Sandbox, Skills and Plugins dialogs, the offer of auto mode as
 * the default, the Continue / Stop card and the words of a call auto mode refused; the view model's items for the last
 * two; and how chat.js and the panel load the part.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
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
  const modelBtn = el('button');
  modelBtn.title = 'Model: opus';
  modelBtn.dataset.tip = 'Model: opus';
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
  assert.equal(X.cacheTip(warm), 'Prompt cache warm, about 4 min left.');
  assert.equal(X.cacheTimeLeft(warm), 'Prompt cache expires in about 4 min.');
  assert.equal(X.cacheTimeLeft(cold), '');
  assert.equal(X.cacheTip(X.cacheWindow({ ...r, compactedAt: 1 }, 2)), 'This session was compacted, so your next message can be slower.');
  assert.equal(X.cacheHint(X.cacheWindow({ ...r, compactedAt: 1 }, 2)), '');
  assert.deepEqual([X.idleText(59 * 60000), X.idleText(125 * 60000), X.idleText((50 * 60 + 5) * 60000)], ['59m', '2h 5m', '2d 2h']);
  assert.deepEqual([X.tokensText(950), X.tokensText(1500), X.tokensText(2.5e6)], ['950', '2k', '2.5M']);
  assert.equal(X.resumeNote(cold), '', 'no line under 100k tokens');
  assert.equal(X.resumeNote(X.cacheWindow({ ...r, recacheTokens: 120000 }, 9 * 60000)), 'Idle 9m. Your next message can be slower and cost more (about 120k tokens).');
});

test('the clock shows once the cache is cold, with the words on hover; while warm the model pill\'s tooltip says how long is left', () => {
  let now = 60000;
  const p = page({ now: () => now });
  const clock = byClass(p.tools, 'cl-cache');
  assert.equal(p.spacer.parentNode.childNodes.indexOf(clock), 2, 'after the spacer and the changes button');
  p.cl.onMessage({ type: 'claudeCache', record: { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 21724 } });
  assert.equal(clock.hidden, true);
  assert.equal(p.modelBtn.title, 'Model: opus\nPrompt cache expires in about 4 min.');
  now = 9 * 60000;
  p.cl.onMessage({ type: 'claudeCache', record: { anchorAt: 0, ttl: '5m', ttlMs: 300000, recacheTokens: 21724 } });
  assert.equal(clock.hidden, false);
  assert.equal(clock.dataset.cacheWindow, 'cold');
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

test('before chat.js has written the model pill\'s tooltip, the cache\'s line is still added once', () => {
  const p = page({ now: () => 60000 });
  delete p.modelBtn.dataset.tip;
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
    title: 'Review changes: 2 files, 20 lines added, 1 line removed. Leaves out files changed only by shell commands, and may miss others.' });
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
  btn.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeReview'), [{ type: 'claudeReview' }]);
  p.cl.onMessage({ type: 'claudeChanges', count: 0, added: 0, removed: 0 });
  assert.equal(btn.hidden, true);
  assert.deepEqual(p.posted[0], { type: 'claudeReady' }, 'the part tells the host it has loaded');
});

/* ---------- a call auto mode refused ---------- */

test('a call auto mode\'s classifier refused shows the classifier\'s reason', () => {
  const text = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight] Runs a downloaded script with sudo.. If you have other tasks that don\'t depend on this action, continue working on those. IMPORTANT: ...';
  assert.equal(X.blockedReason(text), '[Undermining Oversight] Runs a downloaded script with sudo.');
  assert.equal(X.blockedReason('Some other error'), null);
  assert.equal(X.blockedReason('Permission for this action was denied by the Claude Code auto mode classifier. Reason: '), 'No reason provided');
  assert.equal(X.blockOf({ kind: 'tool', state: 'error', result: text }), '[Undermining Oversight] Runs a downloaded script with sudo.', 'from a replayed result');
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

test('Sandbox lists the modes with the current one, the fallback and the exclusions, as Claude Code words them', () => {
  const v = X.sandboxView({ supported: true, enabled: false, enabledInSettings: false, mode: 'disabled', noSandboxAllowed: true, autoAllowAvailable: true,
    unsandboxedFallback: false, excludedCommands: ['npm run test:*'], dependencies: { errors: [], warnings: [] },
    restrictions: { denyRead: ['~/.ssh'], allowRead: [], allowWrite: [], denyWrite: [], allowedDomains: [], deniedDomains: [], networkManaged: false, unixSockets: [] } });
  assert.deepEqual(v.modes.map((m) => [m.label, m.current]), [['Sandbox commands, with auto-allow', false], ['Sandbox commands, with regular permissions', false], ['No sandbox', true]]);
  assert.equal(v.fallback.text, 'While the sandbox is running, every command Claude runs must run in it, unless its pattern is excluded below.');
  assert.deepEqual(v.excluded, ['npm run test:*']);
  assert.deepEqual(v.restrictions, [['Denied reads', ['~/.ssh']]]);
  assert.equal(v.note, '');
  assert.equal(X.sandboxView({ supported: false }).note, 'Sandboxing is not available on this platform.');
  assert.equal(X.sandboxView({ supported: true, locked: true }).note, 'These settings are set by a higher-priority configuration and cannot be changed here.');
  assert.equal(X.sandboxView({ supported: true, enabledInSettings: true, enabled: false }).warning, 'The sandbox is on in the settings but did not start in this session; start a new session to try again.');
  assert.equal(X.sandboxView({ supported: true, mode: 'disabled', noSandboxAllowed: false }).modes.find((m) => m.current).value, 'regular', 'no sandbox not allowed: the regular mode is the one in use');
});

test('Skills writes each with its source and size, and its state, locked where a plugin manages it', () => {
  const rows = X.skillRows({ skills: [{ name: 'b', displayName: 'b', description: 'B', source: 'user', tokens: 8, state: 'on' },
    { name: 'a:x', displayName: 'a:x', description: 'A', source: 'plugin', tokens: 196, state: 'on', lockedBy: 'plugin' }] });
  assert.deepEqual(rows, [
    { name: '/a:x', description: 'A', source: 'plugin · ~200 tokens', state: 'On · locked', locked: true, title: 'On, locked. Managed with its plugin' },
    { name: '/b', description: 'B', source: 'user · < 20 tokens', state: 'On', locked: false, title: 'Listed for Claude, and yours to invoke' },
  ]);
});

test('Plugins splits the installed from the built-in ones, and the search filters every tab', () => {
  const data = { installed: [{ id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true },
    { id: 'verbs@builtin', name: 'verbs', marketplace: 'builtin', builtin: true, enabled: true, displayName: 'Verbs', summary: 'Spinner words' }],
  available: [{ id: 'sp@dir', name: 'superpowers', description: 'Skills library', marketplace: 'dir' }], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }] };
  const t = X.pluginTabs(data);
  assert.deepEqual(t.installed, [{ id: 'wp@cc', name: 'wp', enabled: true, from: 'from cc · v1.0.0 · User', summary: '' }]);
  assert.deepEqual(t.builtin.map((p) => p.name), ['Verbs']);
  assert.deepEqual(t.available, [{ id: 'sp@dir', name: 'superpowers', description: 'Skills library', from: 'from dir' }]);
  assert.deepEqual(t.marketplaces, [{ name: 'cc', source: 'directory · /m' }]);
  assert.deepEqual(t.counts, { plugins: 1, builtin: 1, marketplaces: 1 });
  const q = X.pluginTabs(data, 'super');
  assert.deepEqual([q.installed.length, q.builtin.length, q.available.length], [0, 0, 1]);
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

test('the Sandbox and Plugins dialogs say where their settings change, and their switches are read only', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'sandbox' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'sandbox', seq: 1, state: 'ready', data: { supported: true, mode: 'regular', unsandboxedFallback: true, excludedCommands: [], dependencies: { errors: [], warnings: [] }, restrictions: {} } });
  const box = byClass(p.doc.body, 'cl-dialog-box');
  assert.equal(byClass(box, 'cl-read-only').textContent, X.READ_ONLY.sandbox);
  assert.deepEqual(texts(box, 'cl-section-title'), ['Mode', 'Overrides', 'Excluded commands']);
  const sw = byClass(box, 'cl-switch');
  assert.equal(sw.getAttribute('aria-disabled'), 'true');
  assert.equal(sw.getAttribute('aria-checked'), 'true');
  assert.ok(texts(box, 'cl-help').includes('None'), 'no exclusions');

  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins' });
  assert.equal(p.doc.body.querySelectorAll('.cl-cover').length, 1, 'one dialog at a time');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 2, state: 'ready', more: true,
    data: { installed: [{ id: 'wp@cc', name: 'wp', marketplace: 'cc', enabled: false }, { id: 'v@builtin', name: 'v', marketplace: 'builtin', builtin: true, enabled: true }], marketplaces: [] } });
  const plugins = byClass(p.doc.body, 'cl-dialog-box');
  assert.equal(byClass(plugins, 'cl-read-only').textContent, 'To install, remove, turn on or turn off a plugin, run claude plugin in a terminal.');
  assert.deepEqual(plugins.querySelectorAll('.cl-tab').map((t) => t.textContent), ['Plugins1', 'Built-in1', 'Marketplaces']);
  assert.ok(texts(plugins, 'cl-help').includes('Loading available plugins…'));
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 2, state: 'more', data: { available: [{ id: 'sp@dir', name: 'superpowers', marketplace: 'dir' }] } });
  assert.ok(texts(plugins, 'cl-plugin-name').includes('superpowers'));
  byClass(plugins, 'cl-text-btn').fire('click');
  assert.deepEqual(texts(plugins, 'cl-plugin-name'), ['v'], 'All 1 built-in plugins › opens the Built-in tab');
});

/* ---------- how the page and the panel load it ---------- */

test('chat.js makes the part for a Claude Code page only and hands it its messages, its items and the model pill', () => {
  assert.match(PAGE, /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \? window\.ClaudeExtras\.create\(/);
  assert.match(PAGE, /if \(CL && CL\.handles\(m\.type\)\) \{ CL\.onMessage\(m\); return; \}/);
  assert.match(PAGE, /case 'dialog':\n        if \(CL\) \{ CL\.createDialog\(entry\); break; \}/);
  assert.match(PAGE, /case 'dialog':\n        if \(CL\) CL\.fillDialog\(entry, item\);/);
  assert.match(PAGE, /if \(CL\) \{ modelSel\.dataset\.tip = modelSel\.title; CL\.paintModel\(\); \}/);
  assert.match(PAGE, /e\.item\.kind === 'dialog'\) && !e\.item\.decision && !e\.sent\) asksWaiting\+\+/, 'a card waiting counts as a request waiting');
  assert.ok(PANEL.indexOf("media('claude-extras.js')") > 0 && PANEL.indexOf("media('claude-extras.js')") < PANEL.indexOf("media('chat.js')"), 'loaded before chat.js');
  assert.match(PANEL, /media\('claude-extras\.css'\)/);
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
