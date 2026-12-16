// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner over a Codex page's message box while Codex's Windows sandbox is not set up, as Codex's own page draws it
 * (its codex.windowsSandboxBanner card), and the message it keeps back meanwhile. Each case gives the engine's part
 * (src/engines/codex/windows-sandbox.js) what Codex's app-server answers, passes what the part says through the host's
 * relay (chat/src/host/codex-winsandbox.js) as the page hears it, and draws it with the page's part
 * (chat/media/codex-composer.js), as chat.js would: Finish Windows setup with Continue; the setup running; a setup that
 * did not finish, with Retry setup or Continue without administrator access; the setup done, with its ×; a readiness
 * that could not be read, with Try again; an update the administrator's requirements rule out; and, off Windows,
 * nothing. The buttons post what the host turns into the engine's calls, and a message is kept back in the page's
 * dialog while the engine says so.
 */
const nodeTest = require('node:test');
/* Each case gives up after a while rather than waiting on a message that never comes. */
const test = (name, fn) => nodeTest(name, { timeout: 10000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const load = (rel) => require(path.join(ROOT, rel));
const CX = load('chat/media/codex-composer.js');

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, focused: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return p === BODY || !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() { this.focused++; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const BODY = fakeEl('body');
global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {} };
global.self = global;
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));
const buttons = (root) => root.all((c) => c.tagName === 'BUTTON').map((b) => b.getAttribute('aria-label') || b.textContent);

/* The page as chat.js makes it for a Codex conversation: the message box in the dock, and what the page posts. */
function page() {
  const posted = [];
  const notes = [];
  const dock = el('div', 'dock');
  dock.root = true;
  const form = el('form', 'form');
  dock.append(form);
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false }) };
  const part = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote: (t) => notes.push(t),
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {}, hasCommand: () => true, entries: () => [] });
  delete self.CodexMcpReauth;
  return { part, posted, notes, dock, form };
}

/* A stand-in app-server for the engine's part, and an open conversation of channel Codex in mode `policy`. */
const ASK = { approvalPolicy: 'on-request', approvalsReviewer: 'user',
  sandbox: { type: 'workspaceWrite', writableRoots: ['C:\\proj'], networkAccess: false, excludeSlashTmp: false, excludeTmpdirEnvVar: false } };
const READ_ONLY = { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: { type: 'readOnly', networkAccess: false } };
function engineOf({ platform = 'win32', readiness = 'notConfigured', readinessError = null, requirements = null, policy = ASK } = {}) {
  const sent = [];
  const h = { request: async (method, params) => {
    sent.push([method, params]);
    if (method === 'windowsSandbox/readiness') { if (readinessError) throw new Error(readinessError); return { status: readiness }; }
    if (method === 'configRequirements/read') return { requirements };
    if (method === 'windowsSandbox/setupStart') return { started: true };
    if (method === 'config/batchWrite') return { status: 'ok' };
    throw new Error(`no ${method}`);
  } };
  const conv = { id: 'cv', _channel: 'Codex', cwd: 'C:\\proj', mode: policy, policy: () => conv.mode, listeners: [], on(fn) { conv.listeners.push(fn); return { dispose() {} }; } };
  const part = load('src/engines/codex/windows-sandbox.js').create({ ctx: { platform }, log: () => {}, server: async () => h, open: new Map([['cv', conv]]), pick: () => ({ name: 'Codex' }) });
  return { part, sent, conv };
}

/* The host's relay for that conversation, posting to page `pg`; resolves once the page has heard its first view. */
async function relayTo(eng, pg) {
  const { createCodexWinSandbox } = load('chat/src/host/codex-winsandbox.js');
  const heard = [];
  let wake = null;
  const r = createCodexWinSandbox({ conversation: eng.conv, engine: () => eng.part.engine, post: (m) => { heard.push(m); pg.part.onMessage(m); if (wake) { const w = wake; wake = null; w(); } } });
  const next = () => new Promise((res) => { wake = res; });
  const first = next();
  r.ready();
  await first;
  return { r, heard, next };
}
const words = (dock) => {
  const box = byClass(dock, 'cx-winsandbox');
  if (!box) return null;
  const desc = byClass(box, 'cx-winsandbox-desc');
  return { title: byClass(box, 'cx-winsandbox-title').textContent, detail: desc ? desc.textContent : '', buttons: buttons(box), spinner: !!byClass(box, 'codicon-loading'),
    mark: byClass(box, 'cx-win-logo') ? 'windows' : byClass(box, 'codicon-pass-filled') ? 'success' : byClass(box, 'codicon-error') ? 'error' : '' };
};

test('not set up: Finish Windows setup to continue over the message box, with Continue, and a message is kept back', async () => {
  const pg = page();
  const eng = engineOf();
  const { r } = await relayTo(eng, pg);
  assert.deepEqual(words(pg.dock), { title: 'Finish Windows setup to continue', detail: 'Finish setup before creating files, editing code, or taking actions',
    buttons: ['Continue'], spinner: false, mark: 'windows' });
  const wrap = byClass(pg.dock, 'cx-winsandbox-wrap');
  assert.equal(pg.dock.children.indexOf(wrap), pg.dock.children.indexOf(pg.form) - 1, 'right over the message box, where the other banners go');
  assert.equal(byClass(wrap, 'cx-winsandbox').getAttribute('role'), 'status');
  const shown = [];
  self.SendBlocked = { show: (b) => shown.push(b) };
  try {
    assert.equal(pg.part.refuse(), true, 'the message in the box is not sent');
    assert.deepEqual(shown, [{ title: 'Unable to send message', message: 'Set up Agent sandbox to continue' }], 'the page\'s dialog says why, in Codex\'s words');
  } finally { delete self.SendBlocked; }
  byClass(pg.dock, 'cx-winsandbox').find((c) => c.tagName === 'BUTTON').click();
  assert.deepEqual(pg.posted.filter((m) => /^codexWinSandbox/.test(m.type)), [{ type: 'codexWinSandboxSetup' }], 'Continue asks the host to set it up');
  r.dispose();
});

test('Read only: the banner stays, and nothing is kept back', async () => {
  const pg = page();
  const eng = engineOf({ policy: READ_ONLY });
  const { r } = await relayTo(eng, pg);
  assert.equal(words(pg.dock).title, 'Finish Windows setup to continue');
  assert.equal(pg.part.refuse(), false);
  r.dispose();
});

test('the mode picked decides again what is kept back', async () => {
  const pg = page();
  const eng = engineOf({ policy: READ_ONLY });
  const { r, next } = await relayTo(eng, pg);
  assert.equal(pg.part.refuse(), false);
  eng.conv.mode = ASK;
  const heard = next();
  for (const fn of eng.conv.listeners) fn({ type: 'options' });
  await heard;
  self.SendBlocked = { show() {} };
  try { assert.equal(pg.part.refuse(), true, 'once out of Read only, the message is kept back'); } finally { delete self.SendBlocked; }
  r.dispose();
});

test('Continue: the setup runs, then the banner says it is set up, and its × puts it away', async () => {
  const pg = page();
  const eng = engineOf();
  const { r, next, heard } = await relayTo(eng, pg);
  let waiting = next();
  r.onMessage({ type: 'codexWinSandboxSetup' });
  await waiting;
  while (!(eng.sent.some((x) => x[0] === 'windowsSandbox/setupStart') && heard[heard.length - 1].sandbox.phase === 'waitingElevated')) { waiting = next(); await waiting; }
  assert.deepEqual(words(pg.dock), { title: 'Finishing Windows setup', detail: 'ChatGPT is creating a sandbox needed to run on your computer. This can take a few minutes',
    buttons: [], spinner: true, mark: 'windows' }, 'while it runs: the spinner in place of the button');
  self.SendBlocked = { show() {} };
  eng.conv.mode = READ_ONLY;
  try { assert.equal(heard[heard.length - 1].sandbox.block, 'Set up Agent sandbox to continue', 'every message is kept back meanwhile'); } finally { delete self.SendBlocked; eng.conv.mode = ASK; }
  waiting = next();
  eng.part.onNotification('windowsSandbox/setupCompleted', { mode: 'elevated', success: true, error: null }, 'Codex');
  await waiting;
  while (!heard[heard.length - 1].sandbox.success) { waiting = next(); await waiting; }
  assert.deepEqual(words(pg.dock), { title: 'Windows setup is complete', detail: 'ChatGPT can now create files, edit code, and take actions',
    buttons: ['Dismiss Windows setup status'], spinner: false, mark: 'success' });
  assert.equal(pg.part.refuse(), false, 'messages go again');
  byClass(pg.dock, 'cx-winsandbox-x').click();
  assert.deepEqual(pg.posted.filter((m) => m.type === 'codexWinSandboxDismiss'), [{ type: 'codexWinSandboxDismiss' }]);
  waiting = next();
  r.onMessage({ type: 'codexWinSandboxDismiss' });
  await waiting;
  assert.equal(words(pg.dock), null, 'the banner is gone');
  r.dispose();
});

test('a setup that did not finish says why, and offers the next one', () => {
  const pg = page();
  const base = { show: true, requirement: 'setup', readinessError: false, requirementsError: false, updateUnavailable: false, pending: false, success: false, block: 'Set up Agent sandbox to continue' };
  pg.part.onMessage({ type: 'codexWinSandbox', sandbox: { ...base, phase: 'retryUnelevated', errorCode: 'uac_canceled', retry: true, backup: true } });
  assert.deepEqual(words(pg.dock), { title: 'Windows setup didn’t finish', detail: 'Approval was canceled', buttons: ['Continue without administrator access'], spinner: false, mark: 'error' });
  pg.part.onMessage({ type: 'codexWinSandbox', sandbox: { ...base, phase: 'failed', errorCode: 'setup_timeout', retry: true, backup: false } });
  assert.deepEqual(words(pg.dock), { title: 'Windows setup didn’t finish', detail: 'Setup timed out', buttons: ['Retry setup'], spinner: false, mark: 'error' });
  const why = (errorCode) => CX.winSandboxWords({ ...base, phase: 'failed', errorCode, retry: true }).detail;
  assert.deepEqual(['config_load', 'helper_launch', 'helper_failed:account', 'config_write', 'setup_failed:not_started', 'registered_account_setup:win32_5'].map(why),
    ['Failed to load config', 'Failed to start setup', 'Setup could not complete', 'Failed to write config', 'Setup stopped', 'Setup stopped']);
  assert.equal(pg.dock.all((c) => c.classList.contains('cx-winsandbox')).length, 1, 'one banner at a time');
});

test('a readiness that cannot be read: Couldn’t check Windows setup, with Try again', async () => {
  const pg = page();
  const eng = engineOf({ readinessError: 'boom' });
  const { r } = await relayTo(eng, pg);
  assert.deepEqual(words(pg.dock), { title: 'Couldn’t check Windows setup', detail: 'Try again to continue Windows setup', buttons: ['Try again'], spinner: false, mark: 'error' });
  self.SendBlocked = { show: (b) => assert.equal(b.message, 'Couldn\'t check Agent sandbox status') };
  try { assert.equal(pg.part.refuse(), true); } finally { delete self.SendBlocked; }
  byClass(pg.dock, 'cx-winsandbox').find((c) => c.tagName === 'BUTTON').click();
  assert.deepEqual(pg.posted.filter((m) => /^codexWinSandbox/.test(m.type)), [{ type: 'codexWinSandboxRetry' }]);
  r.dispose();
});

test('an update the administrator rules out: Sandbox update unavailable, with no button', async () => {
  const pg = page();
  const eng = engineOf({ readiness: 'updateRequired', requirements: { allowedWindowsSandboxImplementations: ['unelevated'] } });
  const { r } = await relayTo(eng, pg);
  assert.deepEqual(words(pg.dock), { title: 'Sandbox update unavailable', detail: 'You can keep chatting, but ChatGPT can’t create files, edit code, or take actions',
    buttons: [], spinner: false, mark: 'error' });
  r.dispose();
  const plain = CX.winSandboxWords({ show: true, requirement: 'update', pending: false, retry: false, success: false });
  assert.deepEqual([plain.title, plain.detail, plain.action.label], ['Finish Windows setup to continue', '', 'Continue'], 'an update that may run has no words under its title, as on Codex\'s page');
});

test('off Windows, and once set up, there is no banner and nothing is kept back', async () => {
  for (const o of [{ platform: 'linux' }, { platform: 'darwin' }, { readiness: 'ready' }]) {
    const pg = page();
    const eng = engineOf(o);
    const { r, heard } = await relayTo(eng, pg);
    assert.deepEqual(heard, [{ type: 'codexWinSandbox', sandbox: null }], JSON.stringify(o));
    assert.equal(words(pg.dock), null);
    assert.equal(pg.part.refuse(), false);
    if (o.platform) assert.deepEqual(eng.sent, [], 'Codex is not asked off Windows');
    r.dispose();
  }
});

test('chat.js asks the Codex part before it sends, after the page\'s own send block and the resume failure\'s', () => {
  const src = fs.readFileSync(path.join(ROOT, 'chat', 'media', 'chat.js'), 'utf8');
  const at = src.indexOf('if (window.SendBlocked && window.SendBlocked.refuse()) return;');
  const asks = src.indexOf('if (CX && typeof CX.refuse === \'function\' && CX.refuse()) return;');
  assert.ok(at > 0 && asks > at && asks - at < 300, 'submit() returns when the Codex part keeps the message back');
});
