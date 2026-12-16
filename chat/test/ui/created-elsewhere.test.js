// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation made in a folder the window does not have open asks, as Claude Code's panel asks about a session made in
 * another repository, before it goes on: when it is asked (src/host/created-elsewhere.js outside, the panel's
 * postElsewhere), what Open folder, Continue here and Cancel do (answerElsewhere), Continue here kept for the
 * workspace (continuedRecord), and the page's dialog in Claude Code's words with its keys (media/created-elsewhere.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require('../../src/host/created-elsewhere');
const D = require('../../media/created-elsewhere.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'created-elsewhere.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await settle(10); };

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'elsewhere-')));
const HERE = path.join(tmp, 'here');
const THERE = path.join(tmp, 'work', 'there');
for (const d of [HERE, path.join(HERE, 'sub'), THERE]) fs.mkdirSync(d, { recursive: true });
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a folder is elsewhere when it is in none of the window\'s folders, compared by real path; a window with none asks nothing', () => {
  assert.equal(E.outside(THERE, [HERE]), true);
  assert.equal(E.outside(HERE, [HERE]), false, 'the folder itself');
  assert.equal(E.outside(path.join(HERE, 'sub'), [HERE]), false, 'a folder inside it');
  assert.equal(E.outside(THERE, [HERE, path.join(tmp, 'work')]), false, 'inside another of the window\'s folders');
  assert.equal(E.outside(`${HERE}-other`, [HERE]), true, 'a name that only begins the same');
  assert.equal(E.outside(THERE, []), false);
  assert.equal(E.outside('relative/dir', [HERE]), false, 'a folder that is not a whole path is not judged');
  const link = path.join(tmp, 'link');
  fs.symlinkSync(HERE, link, 'dir');
  assert.equal(E.outside(path.join(link, 'sub'), [HERE]), false, 'a link to the window\'s folder');
});

test('Continue here is kept in the workspace\'s memento, the latest 200; without one, while the extension runs', async () => {
  const data = {};
  const memo = { get: (k, d) => (k in data ? data[k] : d), update: async (k, v) => { data[k] = v; } };
  const r = E.continuedRecord(memo);
  assert.equal(r.has('a'), false);
  r.add('a');
  await settle();
  assert.equal(r.has('a'), true);
  assert.deepEqual(data[E.KEY], ['a']);
  for (let i = 0; i < 205; i++) r.add(`n${i}`);
  await settle();
  assert.equal(data[E.KEY].length, E.KEPT);
  assert.equal(r.has('a'), false, 'the oldest go');
  const bare = E.continuedRecord(null);
  bare.add('b');
  assert.equal(E.continuedRecord(undefined).has('b'), true, 'one record for the extension');
});

/* A conversation in `cwd` with a message, its program started by startProgram(), in a window with `folders`. */
function open({ cwd = THERE, folders = [HERE], tree = null, items = true, sidebar = false, kept = null, id = 'conv-1' } = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.workspaceFolders = folders.map((f) => ({ uri: Uri.file(f) }));
  const panel = createFakePanel();
  if (sidebar) panel.inSidebar = true;
  let disposed = 0;
  const dispose = panel.dispose;
  panel.dispose = () => { disposed++; dispose(); };
  const c = { id, engine: 'claude', cwd, started: 0, on: () => () => {}, send: async () => {}, abort() {}, setModel: async () => {},
    startProgram: async () => { c.started++; } };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond() {},
    worktreeOf: async () => tree, ...(kept ? { continuedHere: kept } : {}) });
  if (items) chat.dispatch({ type: 'userMessage', text: 'hello', at: 1000 });
  panel.fromPage({ type: 'ready' });
  const asked = () => panel.posted.filter((m) => m.type === 'elsewhere').map((m) => m.folder);
  return { vscode, panel, chat, c, asked, disposed: () => disposed };
}
const memoRecord = () => { const data = {}; return E.continuedRecord({ get: (k, d) => (k in data ? data[k] : d), update: async (k, v) => { data[k] = v; } }); };

test('opened in a window without its folder, it asks once its page is up, and its program waits for the answer', async () => {
  const t = open({ kept: memoRecord() });
  try {
    await until(() => t.asked().length);
    assert.deepEqual(t.asked(), [THERE]);
    await settle();
    assert.equal(t.c.started, 0, 'nothing starts while it asks');
    t.panel.fromPage({ type: 'ready' });
    assert.deepEqual(t.asked(), [THERE, THERE], 'a page built again asks again');
  } finally { t.chat.dispose(); }
});

test('Continue here goes on in this tab and is not asked again in this workspace', async () => {
  const kept = memoRecord();
  const t = open({ kept });
  try {
    await until(() => t.asked().length);
    t.panel.fromPage({ type: 'elsewhereAnswer', choice: 'here' });
    await settle();
    assert.deepEqual([t.c.started, t.disposed(), kept.has('conv-1')], [1, 0, true]);
    assert.equal(t.vscode.rec.commands.filter((x) => x[0] === 'vscode.openFolder').length, 0);
    t.panel.fromPage({ type: 'elsewhereAnswer', choice: 'here' });
    assert.equal(t.c.started, 1, 'one answer');
  } finally { t.chat.dispose(); }
  const again = open({ kept });
  try {
    await settle(40);
    assert.deepEqual([again.asked(), again.c.started], [[], 1], 'opened again it starts at once');
  } finally { again.chat.dispose(); }
});

test('Open folder opens that folder in a new window and closes the tab; Cancel closes it', async () => {
  const t = open({ kept: memoRecord() });
  try {
    await until(() => t.asked().length);
    t.panel.fromPage({ type: 'elsewhereAnswer', choice: 'open' });
    await until(() => t.vscode.rec.commands.some((x) => x[0] === 'vscode.openFolder'));
    const opened = t.vscode.rec.commands.filter((x) => x[0] === 'vscode.openFolder');
    assert.deepEqual([opened.length, opened[0][1].fsPath, opened[0][2]], [1, THERE, { forceNewWindow: true }]);
    assert.deepEqual([t.disposed(), t.c.started], [1, 0]);
  } finally { t.chat.dispose(); }
  const n = open({ kept: memoRecord() });
  try {
    await until(() => n.asked().length);
    n.panel.fromPage({ type: 'elsewhereAnswer', choice: 'cancel' });
    await settle();
    assert.deepEqual([n.disposed(), n.c.started, n.vscode.rec.commands.filter((x) => x[0] === 'vscode.openFolder').length], [1, 0, 0]);
  } finally { n.chat.dispose(); }
});

test('not asked: its folder open here, another working tree, no message yet, a folder gone, the sidebar, a window without folders', async () => {
  const cases = {
    inside: open({ cwd: path.join(HERE, 'sub'), kept: memoRecord() }),
    tree: open({ tree: { name: 'there', dir: THERE }, kept: memoRecord() }),
    empty: open({ items: false, kept: memoRecord() }),
    gone: open({ cwd: path.join(tmp, 'gone'), kept: memoRecord() }),
    sidebar: open({ sidebar: true, kept: memoRecord() }),
    noFolder: open({ folders: [], kept: memoRecord() }),
  };
  try {
    await settle(40);
    for (const [k, t] of Object.entries(cases)) assert.deepEqual([k, t.asked(), t.c.started], [k, [], 1], `${k}: starts as before`);
  } finally { for (const t of Object.values(cases)) t.chat.dispose(); }
});

test('the dialog says what Claude Code\'s panel says, the folder by its last two names', () => {
  const w = D.words('/home/me/work/proj');
  assert.deepEqual([w.title, w.before, w.pill, w.after, w.short], ['Different repository', 'This session was created in ', 'work/proj',
    '. Open that folder first, or continue in the current workspace.', true]);
  assert.deepEqual(w.options.map((o) => [o.key, o.label, o.choice, !!o.primary]), [['1', 'Open folder', 'open', true], ['2', 'Continue here', 'here', false], ['3', 'Cancel', 'cancel', false]]);
  assert.equal(D.folderName('C:\\Users\\me\\proj'), 'me/proj');
  assert.equal(D.words('/x/a-very-long-folder-name-here/and-another').short, false);
});

/* Nodes enough for the dialog. */
function fakeDocument() {
  let focused = null;
  const keyListeners = new Set();
  class Node {
    constructor(tag) {
      this.tag = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.listeners = {}; this.className = ''; this.textContent = '';
      const own = new Set();
      this.classList = { toggle: (c, on) => { if (on) own.add(c); else own.delete(c); }, contains: (c) => own.has(c) || this.className.split(' ').includes(c) };
    }
    append(...n) { for (const c of n) { c.parentNode = this; this.children.push(c); } }
    remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, f) { this.listeners[t] = f; }
    focus() { focused = this; if (this.listeners.focus) this.listeners.focus(); }
    click() { if (this.listeners.click) this.listeners.click({ stopPropagation() {} }); }
    get text() { return this.textContent + this.children.map((c) => c.text).join(''); }
    all(fn, out = []) { for (const c of this.children) { if (fn(c)) out.push(c); c.all(fn, out); } return out; }
  }
  const body = new Node('body');
  global.document = {
    body,
    get activeElement() { return focused; },
    createElement: (tag) => new Node(tag),
    createTextNode: (t) => { const n = new Node('#text'); n.textContent = t; return n; },
    addEventListener: (t, f) => keyListeners.add(f),
    removeEventListener: (t, f) => keyListeners.delete(f),
  };
  const key = (k, more = {}) => {
    const e = { key: k, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {}, ...more };
    for (const f of [...keyListeners]) f(e);
    return e;
  };
  return { body, key, listeners: () => keyListeners.size };
}

test('the dialog: 1, 2 and 3 pick, Up and Down move, Esc and a click beside it cancel, and it goes once answered', () => {
  const dom = fakeDocument();
  try {
    const got = [];
    const show = () => D.show({ folder: THERE, answer: (c) => got.push(c) });
    show();
    const box = dom.body.children[0].children[0];
    assert.equal(box.attrs.role, 'dialog');
    assert.equal(box.attrs['aria-modal'], 'true');
    assert.match(box.text, /^Different repositoryThis session was created in work\/there\. Open that folder first, or continue in the current workspace\.1Open folder2Continue here3Cancel$/);
    const options = box.all((n) => n.tag === 'button');
    assert.equal(document.activeElement, options[0], 'Open folder has the focus');
    assert.equal(options[0].classList.contains('selected'), true);
    dom.key('ArrowDown');
    assert.deepEqual([options[1].classList.contains('selected'), document.activeElement === options[1]], [true, true]);
    dom.key('ArrowUp'); dom.key('ArrowUp');
    assert.equal(options[2].classList.contains('selected'), true, 'Up from the first is the last');
    dom.key('2');
    assert.deepEqual([got, dom.body.children.length, dom.listeners()], [['here'], 0, 0], 'picked, and gone');
    show(); dom.key('Escape');
    show(); dom.body.children[0].click();
    show(); dom.body.children[0].children[0].all((n) => n.tag === 'button')[0].click();
    show(); assert.equal(dom.key('x').prevented, false, 'other keys are not taken'); dom.key('3');
    assert.deepEqual(got, ['here', 'cancel', 'cancel', 'open', 'cancel']);
  } finally { delete global.document; }
});

test('the page shows it for the host\'s message and sends the answer back; the panel loads it and the window keeps the answers', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'elsewhere'\) \{\n(?:.*\n){1,2}\s*window\.CreatedElsewhere\.show\(\{ folder: m\.folder, answer: \(choice\) => api\.postMessage\(\{ type: 'elsewhereAnswer', choice \}\) \}\);/);
  assert.match(PANEL, /<link rel="stylesheet" href="\$\{media\('created-elsewhere\.css'\)\}">/);
  assert.match(PANEL, /<script src="\$\{media\('created-elsewhere\.js'\)\}"><\/script>\n(?:.*\n)*?<script src="\$\{media\('chat\.js'\)\}">/);
  assert.match(PANEL, /this\.postTrust\(\);\n\s*this\.postElsewhere\(\);\n\s*if \(!this\.waitsToStart\(\)\) this\.startProgram\(\);/, 'asked before the program would start');
  assert.match(INDEX, /const continuedHere = require\('\.\/src\/host\/created-elsewhere'\)\.continuedRecord\(context\.workspaceState\);/);
  assert.match(INDEX, /worktreeOf: \(cwd\) => worktreeOf\(cwd\),\n(?:.*\n)?\s*continuedHere,/);
});

test('the dialog is drawn as Claude Code\'s: 380px wide over the dimmed page, the folder in a pill, the choice moved to filled', () => {
  const rule = (sel) => { const m = new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(`\n${CSS}`); assert.ok(m, sel); return m[1]; };
  assert.match(rule('.ce-cover'), /position: fixed;[\s\S]*inset: 0;/);
  assert.match(rule('.ce-dialog'), /width: 380px;\n  max-width: 90%;/);
  assert.match(rule('.ce-title'), /font-weight: 600;/);
  assert.match(rule('.ce-pill'), /border-radius: 10px;[\s\S]*font-family: var\(--vscode-editor-font-family, monospace\);/);
  assert.match(rule('.ce-options'), /flex-direction: column;\n  gap: 8px;/);
  assert.match(CSS, /\.ce-option\.primary\.selected,\n\.ce-option\.primary\.selected:hover \{\n  color: var\(--vscode-list-activeSelectionForeground, var\(--vscode-foreground\)\);\n  background: var\(--vscode-list-activeSelectionBackground\);/);
  assert.match(rule('.ce-key'), /opacity: 0\.6;/);
});
