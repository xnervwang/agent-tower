// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Undo on the card of a Codex turn's edits: the host's side (src/host/codex-undo.js), which stages the
 * engine's code rewind of that turn and commits it, the page's button and dialog (media/codex-undo.js) on a small
 * stand-in DOM, the refusal's fields crossing the conversation host's line, and where the page and the host take them up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const host = require('../../src/host/codex-undo');
const page = require('../../media/codex-undo');
const wire = require(path.join(REPO, 'src', 'agent-host', 'wire.js'));
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));
const ID = '01a30000-0000-7000-8000-0000000a0001';

function refusal(message, more) { return Object.assign(new Error(message), { code: 'rewindFailed', ...more }); }

function hostWith(backend) {
  const posted = [];
  const calls = [];
  const b = {};
  for (const [k, fn] of Object.entries(backend)) b[k] = (...a) => { calls.push([k, ...a]); return fn(...a); };
  const undo = host.createCodexUndo({ id: ID, backend: b, post: (m) => posted.push(m) });
  return { undo, posted, calls };
}
const fine = {
  rewindCheck: async () => ({ ok: true, why: '', files: [] }),
  rewindStage: async () => ({ messageId: 't1', tracked: true, files: [{ file: 'a.txt', status: 'modified', additions: 1, deletions: 1, patch: 'x' }] }),
  rewindCommit: async () => {},
};

test('the host says it does Undo once the page is ready, and leaves the ready message to the composer', () => {
  const { undo, posted } = hostWith(fine);
  assert.equal(undo.onMessage({ type: 'codexReady' }), false, 'the composer still hears codexReady');
  assert.deepEqual(posted, [{ type: 'codexUndoOn', on: true }]);
  const none = hostWith({ rewindStage: async () => ({}), rewindCommit: async () => {} });
  none.undo.onMessage({ type: 'codexReady' });
  assert.deepEqual(none.posted, [{ type: 'codexUndoOn', on: false }], 'a backend that cannot check a turn has no Undo');
  assert.equal(undo.onMessage({ type: 'codexSkills' }), false, 'other messages are the composer\'s');
});

test('Undo stages the code rewind of that turn alone and commits it; Reapply applies the turn again', async () => {
  const { undo, posted, calls } = hostWith(fine);
  assert.equal(undo.onMessage({ type: 'codexUndoCheck', turnId: 't1', action: 'undo' }), true);
  await tick();
  assert.deepEqual(calls.shift(), ['rewindCheck', ID, 't1', { mode: 'code', scope: 'turn' }]);
  assert.deepEqual(posted.shift(), { type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  undo.onMessage({ type: 'codexUndo', turnId: 't1', action: 'undo' });
  await tick(); await tick();
  assert.deepEqual(calls.splice(0), [['rewindStage', ID, 't1', { mode: 'code', scope: 'turn' }], ['rewindCommit', ID]],
    'the way every engine rewinds: stage with mode code, then commit, which takes nothing from the conversation');
  assert.deepEqual(posted.shift(), { type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: true, files: [{ file: 'a.txt', status: 'modified' }] });
  undo.onMessage({ type: 'codexUndo', turnId: 't1', action: 'reapply' });
  await tick(); await tick();
  assert.deepEqual(calls.splice(0), [['rewindStage', ID, 't1', { mode: 'code', scope: 'turn', reapply: true }], ['rewindCommit', ID]]);
  undo.onMessage({ type: 'codexUndo', turnId: 'bad\nid', action: 'undo' });
  await tick();
  assert.deepEqual(calls, [], 'a turn id that is not one is left alone');
});

test('a refusal comes back as Codex\'s dialog, with the files opening by their absolute paths; any other failure as its toast', async () => {
  const { undo, posted } = hostWith({ ...fine, rewindStage: async () => { throw refusal('No changes reverted', { detail: 'There were issues reverting some files\n\nSkipped (1):\n  src/a.txt', root: '/w/repo', result: { status: 'error', appliedPaths: [], skippedPaths: ['src/a.txt'], conflictedPaths: [] } }); } });
  undo.onMessage({ type: 'codexUndo', turnId: 't1', action: 'undo' });
  await tick(); await tick();
  assert.deepEqual(posted.pop(), { type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, title: 'No changes reverted', detail: 'There were issues reverting some files',
    lists: [{ kind: 'skipped', heading: 'Skipped (1)', paths: [{ label: 'src/a.txt', path: path.join('/w/repo', 'src/a.txt') }] }] });
  const plain = hostWith({ ...fine, rewindStage: async () => { throw refusal('Undo requires a Git repository', { detail: 'This action only works when running in a Git repository.' }); } });
  plain.undo.onMessage({ type: 'codexUndo', turnId: 't1', action: 'undo' });
  await tick(); await tick();
  assert.deepEqual(plain.posted.pop(), { type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, title: 'Undo requires a Git repository', detail: 'This action only works when running in a Git repository.', lists: [] });
  const broken = hostWith({ ...fine, rewindCommit: async () => { throw new Error('the host stopped'); } });
  broken.undo.onMessage({ type: 'codexUndo', turnId: 't1', action: 'reapply' });
  await tick(); await tick();
  assert.deepEqual(broken.posted.pop(), { type: 'codexUndoDone', turnId: 't1', action: 'reapply', ok: false, toast: 'Failed to reapply changes' });
});

test('the Codex composer hands the page\'s messages to the Undo first and keeps the rest', () => {
  const { createCodexComposer } = require('../../src/host/codex-composer');
  const took = [];
  const posted = [];
  const c = createCodexComposer({ conversation: { id: ID, cwd: '/w', on: () => () => {} }, engine: () => null, post: (m) => posted.push(m), vscode: {},
    undo: { onMessage: (m) => { took.push(m.type); return m.type === 'codexUndo'; } } });
  assert.equal(c.onMessage({ type: 'codexUndo', turnId: 't1' }), true);
  c.onMessage({ type: 'codexReady' });
  assert.deepEqual(took, ['codexUndo', 'codexReady'], 'codexReady goes on to the composer too');
  assert.ok(posted.some((m) => m.type === 'codexNudge'), 'which still answers it');
  c.dispose();
});

test('a refused rewind\'s words and git\'s answer cross the conversation host\'s line', () => {
  const e = wire.errorIn(JSON.parse(JSON.stringify(wire.errorOut(refusal('No changes reverted', { detail: 'There were issues reverting some files', why: '', root: '/w', result: { skippedPaths: ['a.txt'] } })))));
  assert.deepEqual([e.code, e.message, e.detail, e.root, e.result], ['rewindFailed', 'No changes reverted', 'There were issues reverting some files', '/w', { skippedPaths: ['a.txt'] }]);
  const big = wire.errorOut(refusal('x', { result: { output: 'y'.repeat(30000) } }));
  assert.equal(big.result, undefined, 'git\'s answer stays behind when it is large');
});

test('rewindCheck and the rewind\'s options reach the engine through the conversation host and the chat pages\' backend', () => {
  assert.match(read(REPO, 'src', 'agent-host', 'host.js'), /const CALLS = Object\.freeze\(\[[^\]]*'rewindStage', 'rewindCheck', 'rewindCommit'/);
  assert.match(read(REPO, 'src', 'agent-host', 'remote.js'), /const CALLS = \[[^\]]*'rewindStage', 'rewindCheck', 'rewindCommit'/);
  const b = read(ROOT, 'src', 'host', 'backend.js');
  assert.match(b, /rewindStage: \(id, messageId, opts\) => \(opts \? call\('rewindStage', id, messageId, opts\) : call\('rewindStage', id, messageId\)\)/);
  assert.match(b, /rewindCheck: \(id, messageId, opts\) => \(opts \? call\('rewindCheck', id, messageId, opts\) : call\('rewindCheck', id, messageId\)\)/);
  const r = read(REPO, 'src', 'engines', 'index.js');
  assert.match(r, /rewindCheck: \(id, messageId, opts\) => \(opts \? routed\(id, 'rewindCheck', messageId, opts\) : routed\(id, 'rewindCheck', messageId\)\)/);
});

test('the page takes the Undo up on the change card, and the host for a Codex conversation', () => {
  const chat = chatText.script();
  assert.match(chat, /if \(entry\.item\) fillChanges\(entry, entry\.item\);\n {4}\}\);\n {4}if \(CX\) CX\.undoMount\(entry\);\n {2}\}/, 'the card made, its Undo is mounted');
  assert.match(chat, /if \(CX\) CX\.undoFill\(entry, item\);\n {4}entry\.diffBox\.hidden = /, 'each fill of the card paints it');
  assert.match(chat, /function placeChanges\(\) \{\n {4}if \(CX\) CX\.undoTurns\(endedTurns\);/, 'and the turns that ended show it, as placeChanges follows each fill and each turn\'s end');
  const composer = read(ROOT, 'media', 'codex-composer.js');
  assert.match(composer, /const undo = typeof self !== 'undefined' && self\.CodexUndo \? self\.CodexUndo\.create\(deps\) : null;/);
  assert.match(composer, /onMessage\(m\) \{\n {8}if \(undo && undo\.onMessage\(m\)\) return;/);
  assert.ok(pageAt('codex-undo.js') > 0 && pageAt('codex-composer.js') === pageAt('codex-undo.js') + 1, 'loaded before the composer that makes it');
  assert.match(read(ROOT, 'index.js'), /undo: codexUndo\.createCodexUndo\(\{ id: entry\.id, backend, post: \(m\) => chat\.post\(m\), log \}\), onCommands: \(\) => chat\.postCommands\(\), memo,\n[^]*?\}\) : null;/);
});

/* ---- the page, on a stand-in DOM ---- */

class Node {
  constructor(tag, cls, text) {
    this.tagName = String(tag).toUpperCase(); this.className = cls || ''; this.children = []; this.parentNode = null; this.dataset = {}; this.hidden = false;
    this.disabled = false; this.title = ''; this.type = ''; this.attrs = {}; this.listeners = {}; this.ownText = text == null ? '' : String(text);
    const self = this;
    this.classList = { add: (c) => { self.className = `${self.className} ${c}`.trim(); }, contains: (c) => self.className.split(/\s+/).includes(c) };
  }
  append(...n) { for (const c of n) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c); c.parentNode = this; this.children.push(c); } }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
  before(n) { const p = this.parentNode; const at = p.children.indexOf(this); n.parentNode = p; p.children.splice(at, 0, n); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  /* focus() also fires the document's focusin listeners, as a browser does. */
  focus() { const d = global.document; d.activeElement = this; for (const fn of [...((d.listeners && d.listeners.focusin) || [])]) fn({ type: 'focusin', target: this }); }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  /* Ignores its selector: the dialog's key handling only ever asks for FOCUSABLE (codex-chrome.js focusables). */
  querySelectorAll() { const out = []; const walk = (n) => { for (const c of n.children || []) { if (['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName)) out.push(c); walk(c); } }; walk(this); return out; }
  click() { for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, target: this }); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === global.document.body; }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  find(test) { if (test(this)) return this; for (const c of this.children) { const f = c.find ? c.find(test) : null; if (f) return f; } return null; }
}

function pageWith() {
  const listeners = {};
  global.document = { body: new Node('body'), createTextNode: (t) => ({ textContent: String(t), parentNode: null }), activeElement: null, listeners,
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); } };
  const sent = [];
  const notes = [];
  const el = (tag, cls, text) => new Node(tag, cls, text);
  const icon = (name) => new Node('i', `codicon codicon-${name}`);
  const later = [];
  const cleared = [];
  const clock = { now: 0 };
  const u = page.create({ api: { postMessage: (m) => sent.push(m) }, el, icon, setTimeout: (fn, ms) => later.push([fn, ms]), clearTimeout: (h) => cleared.push(h), now: () => clock.now });
  /* What a toast said, as it shows at the top of the page; and it goes after Codex's five seconds. */
  const toasts = () => global.document.body.children.filter((c) => /^cx-undo-toast/.test(c.className)).map((c) => `${c.className.includes('failed') ? 'red: ' : ''}${c.textContent}`);
  Object.defineProperty(notes, 'now', { get: toasts });
  /* A card as chat.js's createChanges makes it: a head with View changes. */
  const card = new Node('div', 'changes-card');
  const head = new Node('div', 'changes-head');
  const viewBtn = new Node('button', 'changes-view secondary', 'View changes');
  head.append(viewBtn);
  card.append(head);
  document.body.append(card);
  const entry = { el: card, viewBtn };
  u.mount(entry);
  return { u, entry, sent, notes, head, later, cleared, clock };
}
const iconOf = (b) => (b.children.find((c) => c.tagName === 'I') || {}).className || '';

test('the button stands before View changes, shows once the turn has ended and the host said it does Undo, and asks whether it can be pressed', () => {
  const { u, entry, sent, head } = pageWith();
  const b = entry.undoBtn;
  assert.equal(head.children[0], b, 'before View changes, as on Codex\'s card');
  u.fill(entry, { turn: 't1' }, false);
  assert.equal(b.hidden, true, 'not while the turn runs');
  u.onMessage({ type: 'codexUndoOn', on: true });
  assert.equal(b.hidden, true);
  u.turns(new Set(['t1']));
  assert.deepEqual([b.hidden, b.disabled, b.textContent, iconOf(b)], [false, true, 'Undo', 'codicon codicon-discard'], 'greyed until the host answers');
  assert.deepEqual(sent, [{ type: 'codexUndoCheck', turnId: 't1', action: 'undo' }]);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  assert.equal(b.disabled, false);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: false, why: 'notGitRepo' });
  assert.deepEqual([b.disabled, b.title], [true, 'Undo requires a Git repository'], 'outside git it is greyed, saying why');
});

test('a card its turn ended for before it was put in the page shows Undo all the same, and says why it does not when it does not', () => {
  const { u, entry } = pageWith();
  entry.el.remove();
  u.fill(entry, { turn: 't9' });
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.turns(new Set(['t9']));
  u.onMessage({ type: 'codexUndoState', turnId: 't9', action: 'undo', ok: true, why: '' });
  document.body.append(entry.el);
  const b = entry.undoBtn;
  assert.deepEqual([b.hidden, b.disabled, b.textContent], [false, false, 'Undo']);
  assert.deepEqual(b.dataset, { turn: 't9', on: '1', ended: '1', action: 'undo', spin: 'false' }, 'the button says what it knows, for the window tests');
});

test('pressing Undo sends it at once, with a spinner; done, it says Changes reverted and turns into Reapply', () => {
  const { u, entry, sent, notes, later } = pageWith();
  const b = entry.undoBtn;
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' });
  u.turns(new Set(['t1']));
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  sent.length = 0;
  b.click();
  assert.deepEqual(sent, [{ type: 'codexUndo', turnId: 't1', action: 'undo' }], 'no question first, as on Codex\'s card');
  assert.deepEqual([b.disabled, iconOf(b)], [true, 'codicon codicon-loading codicon-modifier-spin']);
  b.click();
  assert.equal(sent.length, 1, 'one press at a time');
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: true, files: [] });
  assert.deepEqual(notes.now, ['Changes reverted'], 'a toast at the top of the page, with a green tick');
  assert.equal(later.pop()[1], 5000);
  assert.deepEqual([b.textContent, iconOf(b), b.disabled], ['Reapply', 'codicon codicon-sync', false], 'Reapply at once, as on Codex\'s card');
  assert.deepEqual(sent.pop(), { type: 'codexUndo', turnId: 't1', action: 'undo' }, 'with no new check first');
  b.click();
  assert.deepEqual(sent.pop(), { type: 'codexUndo', turnId: 't1', action: 'reapply' });
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'reapply', ok: true, files: [] });
  assert.deepEqual([notes.now, b.textContent], [['Changes reapplied'], 'Undo'], 'one toast at a time');
  later.pop()[0]();
  assert.deepEqual(notes.now, [], 'and it goes');
});

test('a refusal opens Codex\'s dialog with its title, its line, each group\'s files and Close; another failure is a red toast', () => {
  const { u, entry, sent, notes } = pageWith();
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' }, true);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  entry.undoBtn.click();
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, title: 'No changes reverted', detail: 'There were issues reverting some files',
    lists: [{ heading: 'Skipped (1)', paths: [{ label: 'a.txt', path: '/w/a.txt' }] }] });
  const cover = document.body.children.find((c) => c.className === 'cx-cover');
  assert.ok(cover, 'the dialog is over the page');
  const box = cover.children[0];
  assert.equal(box.attrs.role, 'dialog');
  assert.match(box.textContent, /^No changes reverted\s*There were issues reverting some filesSkipped \(1\)a\.txtClose$/);
  box.find((n) => n.className === 'cx-undo-path').click();
  assert.deepEqual(sent.pop(), { type: 'openFile', path: '/w/a.txt', line: 0, col: 0 }, 'a file in it opens');
  assert.equal(entry.undoBtn.textContent, 'Undo', 'the button stays Undo');
  box.find((n) => n.className === 'cx-undo-close').click();
  assert.equal(document.body.children.some((c) => c.className === 'cx-cover'), false, 'Close closes it');
  entry.undoBtn.click();
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, toast: 'Failed to revert changes' });
  assert.deepEqual(notes.now, ['red: Failed to revert changes'], 'in a red toast');
});

test('the refusal\'s dialog keeps the focus among its controls while it is open, as Codex\'s dialog does, and Esc closes it wherever the focus is', () => {
  const { u, entry } = pageWith();
  const doc = global.document;
  /* A key pressed where the focus is, sent to the document's keydown listeners. */
  const press = (key, shiftKey = false) => {
    const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of [...(doc.listeners.keydown || [])]) fn(ev);
    return ev;
  };
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' }, true);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  entry.undoBtn.click();
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, title: 'No changes reverted', detail: 'There were issues reverting some files',
    lists: [{ heading: 'Skipped (1)', paths: [{ label: 'a.txt', path: '/w/a.txt' }] }] });
  const box = doc.body.children.find((c) => c.className === 'cx-cover').children[0];
  const x = box.find((n) => n.attrs['aria-label'] === 'Close dialog');
  const file = box.find((n) => n.className === 'cx-undo-path');
  const close = box.find((n) => n.className === 'cx-undo-close');
  const names = new Map([[x, '×'], [file, 'a.txt'], [close, 'Close']]);
  const went = (shift) => { const ev = press('Tab', shift); return [names.get(doc.activeElement) || 'outside', ev.defaultPrevented]; };
  assert.equal(doc.activeElement, close, 'Close has the focus as it opens');
  assert.deepEqual([went(false), went(false), went(false), went(false)], [['×', true], ['a.txt', true], ['Close', true], ['×', true]], 'Tab goes round ×, the file and Close');
  assert.deepEqual([went(true), went(true), went(true), went(true)], [['Close', true], ['a.txt', true], ['×', true], ['Close', true]], 'and Shift+Tab back round them');
  entry.undoBtn.focus();
  assert.equal(doc.activeElement, close, 'focus moved outside it goes back to the control that had it');
  doc.activeElement = doc.body;
  press('Escape');
  assert.equal(doc.body.children.some((c) => c.className === 'cx-cover'), false, 'Esc closes it with the focus outside it');
  assert.deepEqual([(doc.listeners.keydown || []).length, (doc.listeners.focusin || []).length], [0, 0], 'and it lets go of the page\'s keys and focus');
});

test('the page\'s words are Codex\'s', () => {
  assert.deepEqual([page.WORDS.undo, page.WORDS.reapply, page.WORDS.done.undo, page.WORDS.done.reapply, page.WORDS.close],
    ['Undo', 'Reapply', 'Changes reverted', 'Changes reapplied', 'Close']);
  assert.deepEqual(page.buttonOf(false, true, { action: 'undo' }), { shown: false });
  assert.equal(page.dialogOf({ title: '' }), null);
});

const fire = (node, type) => { for (const fn of node.listeners[type] || []) fn({ type, target: node, stopPropagation() {} }); };

test('Codex\'s green toast goes after five seconds; its red one is held while the pointer is on it, then goes after the time it had left', () => {
  const { u, entry, notes, later, cleared, clock } = pageWith();
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' }, true);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  entry.undoBtn.click();
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, toast: 'Failed to revert changes' });
  const [gone, ms] = later[later.length - 1];
  const handle = later.length;
  assert.equal(ms, 5000);
  const red = document.body.children.find((c) => /failed/.test(c.className));
  clock.now = 3000;
  fire(red, 'mouseenter');
  assert.deepEqual(cleared, [handle], 'held under the pointer');
  clock.now = 9000;
  fire(red, 'mouseleave');
  assert.deepEqual(later[later.length - 1][1], 2000, 'the two seconds it had left');
  later[later.length - 1][0]();
  assert.deepEqual(notes.now, []);
  gone();
  const green = pageWith();
  green.u.onMessage({ type: 'codexUndoOn', on: true });
  green.u.fill(green.entry, { turn: 't1' }, true);
  green.u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  green.entry.undoBtn.click();
  green.u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: true, files: [] });
  const t = document.body.children.find((c) => /^cx-undo-toast/.test(c.className));
  fire(t, 'mouseenter');
  assert.deepEqual(green.cleared, [], 'Codex\'s success toast keeps its time');
});

test('the refusal\'s groups are told apart as on Codex\'s dialog: each its kind, its colour and weight, and a file\'s link mark on hover', () => {
  const r = host.dialogOf(refusal('No changes reverted', { detail: 'There were issues reverting some files\n\nx', root: '/w', result: { appliedPaths: ['a.txt'], skippedPaths: ['b.txt'], conflictedPaths: ['c.txt'] } }));
  assert.deepEqual(r.lists.map((l) => [l.kind, l.heading]), [['applied', 'Applied cleanly (1)'], ['skipped', 'Skipped (1)'], ['conflicts', 'Conflicts (1)']]);
  assert.deepEqual(page.dialogOf({ title: 'x', lists: [...r.lists, { kind: 'odd', heading: 'H', paths: [] }] }).lists.map((l) => l.kind), ['applied', 'skipped', 'conflicts', '']);
  const { u, entry } = pageWith();
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' }, true);
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: true, why: '' });
  entry.undoBtn.click();
  u.onMessage({ type: 'codexUndoDone', turnId: 't1', action: 'undo', ok: false, title: r.title, detail: r.detail, lists: r.lists });
  const cover = document.body.children.find((c) => c.className === 'cx-cover');
  const heads = [];
  cover.find((n) => { if (/^cx-undo-heading/.test(n.className)) heads.push(n.className); return false; });
  assert.deepEqual(heads, ['cx-undo-heading cx-undo-applied', 'cx-undo-heading cx-undo-skipped', 'cx-undo-heading cx-undo-conflicts']);
  const file = cover.find((n) => n.className === 'cx-undo-path');
  assert.ok(file.find((n) => n.className === 'codicon codicon-link-external'), 'the link mark in each file\'s button');
  assert.ok(file.find((n) => n.className === 'cx-undo-path-name' && n.textContent === 'a.txt'));
  const css = read(ROOT, 'media', 'codex-composer.css');
  assert.match(css, /\.cx-undo-heading \{[^}]*font-weight: 500;/);
  assert.match(css, /\.cx-undo-heading\.cx-undo-applied \{\n\s+color: var\(--vscode-foreground\);/);
  assert.match(css, /\.cx-undo-heading\.cx-undo-skipped \{\n\s+color: var\(--muted\);/);
  assert.match(css, /\.cx-undo-heading\.cx-undo-conflicts \{\n\s+color: var\(--vscode-errorForeground\);/);
  assert.match(css, /\.cx-undo-path \.codicon-link-external \{\n\s+display: none;/);
  assert.match(css, /\.cx-undo-path:hover \.codicon-link-external,\n\.cx-undo-path:focus-visible \.codicon-link-external \{\n\s+display: inline-block;/);
});

test('a turn\'s end asks the cards nothing again: the engine answers a card\'s check the same whether or not a turn runs', () => {
  const { u, entry, sent } = pageWith();
  u.onMessage({ type: 'codexUndoOn', on: true });
  u.fill(entry, { turn: 't1' }, true);
  assert.deepEqual(sent, [{ type: 'codexUndoCheck', turnId: 't1', action: 'undo' }], 'asked once');
  u.onMessage({ type: 'codexUndoState', turnId: 't1', action: 'undo', ok: false, why: 'notGitRepo' });
  sent.length = 0;
  u.ended('t2');
  u.turns(new Set(['t1', 't2', 't3']));
  assert.deepEqual(sent, [], 'not asked again as other turns end');
  assert.equal(entry.undoBtn.disabled, true);
});
