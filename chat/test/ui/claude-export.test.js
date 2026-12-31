// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's Export session, as Claude Code's panel has it (media/claude-export.js, chat/src/host/claude-extras.js):
 * the text as Claude Code's export writes a session, the name Save to file offers, the dialog "Export session · Plain
 * text, N characters" with Copy to clipboard and Save to file, /export and /export <name>, the host's copy and its
 * untitled editor with Save As, and how the page runs it; a Codex page's Export session stays as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require('../../media/claude-export.js');
const C = require('../../media/composer.js');
const H = require('../../src/host/claude-extras');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const J = (o) => JSON.stringify(o);

/* ---------- the text ---------- */

test('one turn is your message after ❯ and the reply after ●, a blank line before each, as Claude Code exports it', () => {
  const items = [{ kind: 'user', text: 'Reply with exactly: QX7PLM2RT' }, { kind: 'text', text: 'QX7PLM2RT' }];
  const text = E.exportText(items, { cwd: '/w', platform: 'linux' });
  assert.equal(text, '\n❯ Reply with exactly: QX7PLM2RT\n\n● QX7PLM2RT');
  assert.equal(text.length, 45);
  assert.equal(E.exportText(items, { platform: 'darwin' }), '\n❯ Reply with exactly: QX7PLM2RT\n\n⏺ QX7PLM2RT', 'the mark the terminal draws on macOS');
  assert.equal(E.exportText([], {}), '', 'nothing for an empty conversation');
});

test('Markdown reads as the terminal draws it, broken at 80 columns with wide characters counted twice and your messages one column short', () => {
  const items = [
    { kind: 'user', text: '# Title?\n請用中文回答這個很長的問題，看看換行的時候寬字元是怎麼算的，一行應該只有大約三十八個字左右才對吧我想確認一下' },
    { kind: 'text', text: '## Heading two\n\nSome *italic*, **bold**, `inline code` and a [link](https://example.com/x).\n\n1. First item\n2. Second item\n   - nested item\n\n'
      + '> A quoted line\n\n| Col A | Col B |\n|---|---|\n| 1 | two |\n\n```python\ndef f():\n    return 1\n```\n\n'
      + 'A very long paragraph that should wrap at the terminal width because it keeps going and going well past eighty columns of text.\n\n'
      + '中文回答也很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長。' },
  ];
  assert.equal(E.exportText(items, {}), [
    '', '❯ Title?', '', '  請用中文回答這個很長的問題，看看換行的時候寬字元是怎麼算的，一行應該只有大約', '  三十八個字左右才對吧我想確認一下', '',
    '● Heading two', '', '  Some italic, bold, inline code and a link (https://example.com/x).', '', '  1. First item', '  2. Second item', '     - nested item', '',
    '  ▎ A quoted line', '', '  ┌───────┬───────┐', '  │ Col A │ Col B │', '  ├───────┼───────┤', '  │ 1     │ two   │', '  └───────┴───────┘', '',
    '  def f():', '      return 1', '', '  A very long paragraph that should wrap at the terminal width because it keeps', '  going and going well past eighty columns of text.', '',
    '  中文回答也很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長', '  很長很長很長很長很長很長很長。'].join('\n'));
  assert.deepEqual(E.markdownLines('a\nb').map((l) => l.text), ['a', 'b'], 'a line break stays one');
  assert.equal(E.inlinePlain('snake_case_name and *x* and [https://a.b](https://a.b)'), 'snake_case_name and x and https://a.b');
});

test('calls that read, search, list or run commands fold into one line; the others show by their names with what they did', () => {
  const bash = (command, extra = {}) => ({ kind: 'tool', name: 'Bash', input: J({ command, description: 'x' }), state: 'done', result: 'out', ...extra });
  const items = [
    { kind: 'user', text: 'Look around and fix it' },
    { kind: 'reasoning', text: 'first', durationMs: 1200 },
    { kind: 'text', text: 'Looking.' },
    bash('ls -la'), { kind: 'tool', name: 'Read', input: J({ file_path: '/w/notes.txt' }), state: 'done', result: 'x' },
    { kind: 'tool', name: 'TodoWrite', input: '{}', state: 'done', result: 'ok' },
    { kind: 'tool', name: 'Edit', input: J({ file_path: '/w/a.txt' }), state: 'done', result: 'ok',
      change: { kind: 'edit', path: '/w/a.txt', rows: [{ k: '-', t: 'one', o: 1 }, { k: '+', t: 'uno', n: 1 }, { k: '+', t: 'dos', n: 2 }], added: 2, removed: 1 } },
    { kind: 'tool', name: 'Glob', input: J({ pattern: '**/*.js' }), state: 'done', result: 'x' }, bash('rg foo'), bash('cat a.txt'), bash('false', { state: 'error' }),
    { kind: 'tool', name: 'mcp__srv__a', input: '{}', state: 'done', result: 'ok' }, { kind: 'tool', name: 'mcp__other__b', input: '{}', state: 'done', result: 'ok' },
    { kind: 'tool', name: 'Write', input: J({ file_path: '/w/new.txt', content: 'l1\nl2\n' }), state: 'done', result: 'File created successfully at: /w/new.txt',
      change: { kind: 'write', path: '/w/new.txt', rows: [{ k: '+', t: 'l1' }, { k: '+', t: 'l2' }], added: 2, removed: 0, more: 0 } },
    { kind: 'tool', name: 'Edit', input: J({ file_path: '/w/b.txt' }), state: 'error', outcome: 'declined', result: 'The user doesn\'t want to proceed with this tool use.' },
    { kind: 'tool', name: 'WebFetch', input: J({ url: 'https://example.com', prompt: 'title' }), state: 'done', result: 'Example Domain' },
    { kind: 'tool', name: 'CronCreate', input: J({ cron: '7 3 * * *', prompt: 'Tick' }), state: 'done', result: 'Scheduled job 1a2b\nmore' },
    { kind: 'text', text: 'Done.' },
    { kind: 'user', text: 'REPORT-OK\n`raw`', sender: { kind: 'subagent', title: 'general-purpose' } },
  ];
  assert.equal(E.exportText(items, { cwd: '/w', platform: 'linux' }), [
    '', '❯ Look around and fix it', '', '  Thought for 1s (ctrl+o to expand)', '', '● Looking.', '', '  Read 1 file, listed 1 directory (ctrl+o to expand)', '',
    '● Update(a.txt)', '  ⎿  Added 2 lines, removed 1 line', '      1 -one', '      1 +uno', '      2 +dos', '',
    '  Searched for 2 patterns, read 1 file, ran 1 shell command, called srv, other 2 times · 1 failed (ctrl+o to expand)', '',
    '● Write(new.txt)', '  ⎿  Wrote 2 lines to new.txt', '      1 l1', '      2 l2', '',
    '● Update(b.txt)', '  ⎿  Error: The user doesn\'t want to proceed with this tool use.', '',
    '● Fetch(https://example.com)', '', '● CronCreate(7 3 * * *: Tick)', '  ⎿  Scheduled job 1a2b', '', '● Done.', '',
    '› Message from general-purpose', '  REPORT-OK', '  `raw`'].join('\n'));
  assert.equal(E.exportText([{ kind: 'reasoning', text: 'no time said' }], {}), '', 'thinking that says nothing of how long it took is left out');
  assert.deepEqual(['Read', 'Grep', 'Glob', 'LS', 'mcp__s__t', 'Edit'].map((name) => E.foldOf({ name })), ['read', 'search', 'search', 'list', 'mcp', '']);
});

test('a long error breaks under its mark; a long line of a call breaks two columns in', () => {
  const long = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).';
  const text = E.exportText([{ kind: 'tool', name: 'Edit', input: J({ file_path: '/w/a.txt' }), state: 'error', result: long }], { cwd: '/w' });
  assert.deepEqual(text.split('\n').slice(1), ['● Update(a.txt)', '  ⎿  Error: The user doesn\'t want to proceed with this tool use. The tool use',
    '     was rejected (eg. if it was a file edit, the new_string was NOT written to', '     the file).']);
  assert.ok(text.split('\n').every((l) => E.textWidth(l) <= E.WIDTH));
});

/* ---------- the file's name ---------- */

test('Save to file offers the time and the first line of your first message, as Claude Code names its exports', () => {
  const at = new Date(2026, 11, 16, 3, 14, 36);
  const say = (text) => [{ kind: 'user', text }];
  assert.equal(E.defaultFilename(say('List the files and read notes.txt, then fix the typo'), at), '2026-12-16-031436-list-the-files-and-read-notestxt-then-fix-the-t.txt');
  assert.equal(E.defaultFilename(say('# Title?\nmore words'), at), '2026-12-16-031436-title.txt');
  assert.equal(E.defaultFilename([], at), 'conversation-2026-12-16-031436.txt');
  assert.equal(E.defaultFilename([{ kind: 'user', text: 'from a peer', sender: { kind: 'subagent' } }, ...say('Mine')], at), '2026-12-16-031436-mine.txt', 'your message, not another\'s');
  assert.deepEqual(['notes', 'a/b/c.md', 'x:y', '.bashrc', '..', '', 'C:\\tmp\\z'].map((w) => E.typedFilename(w, 'given.txt')),
    ['notes.txt', 'c.md', 'xy.txt', '.bashrc.txt', 'given.txt', 'given.txt', 'z.txt'], '/export <name> takes the last part, .txt added without an extension');
});

/* ---------- the dialog ---------- */

function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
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
      this._text = '';
      const self = this;
      this.classList = { contains: (c) => self.className.split(/\s+/).includes(c) };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => Object.assign(new Node(t), { namespaceURI: ns }),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* What the host gives the page for /export: the session's text and the name Save to file offers. */
const TEXT = '\n❯ Reply with exactly: QX7PLM2RT\n\n● QX7PLM2RT';
const FILE = '2026-12-16-031436-reply-with-exactly-qx7plm2rt.txt';
const OPEN = Object.freeze({ type: 'claudeExportOpen', name: '', text: TEXT, filename: FILE, partial: false });
function page() {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const input = el('textarea');
  const posted = [];
  const ex = E.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, input });
  return { doc, ex, input, posted };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);

test('/export opens Export session: "Plain text, N characters", Copy to clipboard first and in focus, then Save to file', () => {
  const p = page();
  assert.equal(p.ex.handles('claudeExportOpen'), true);
  p.ex.onMessage({ ...OPEN });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.ok(cover && p.ex.dialogOpen());
  assert.equal(byClass(cover, 'cl-dialog-title').textContent, 'Export session');
  assert.equal(byClass(cover, 'cl-export-size').textContent, 'Plain text, 45 characters');
  const buttons = byClass(cover, 'cl-export-actions').childNodes;
  assert.deepEqual(buttons.map((b) => [b.textContent, b.className]), [['Copy to clipboard', 'cl-action primary'], ['Save to file', 'cl-action']]);
  assert.equal(p.doc.activeElement, buttons[0]);
  assert.equal(byClass(cover, 'cl-export-earlier'), null);
  assert.equal(E.WORDS.size(1234), 'Plain text, 1,234 characters');
});

test('Copy to clipboard asks the host and says Copied to clipboard in place of the size, or that it could not', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN });
  const cover = byClass(p.doc.body, 'cl-cover');
  byClass(cover, 'cl-export-actions').childNodes[0].fire('click');
  const ask = p.posted.pop();
  assert.deepEqual(ask, { type: 'claudeExportCopy', seq: ask.seq, text: '\n❯ Reply with exactly: QX7PLM2RT\n\n● QX7PLM2RT' });
  p.ex.onMessage({ type: 'claudeExportDone', seq: ask.seq + 99, op: 'copy', ok: true });
  assert.equal(byClass(cover, 'cl-export-status').textContent, '', 'an answer to another ask changes nothing');
  p.ex.onMessage({ type: 'claudeExportDone', seq: ask.seq, op: 'copy', ok: true });
  assert.equal(byClass(cover, 'cl-export-status').textContent, 'Copied to clipboard');
  assert.equal(byClass(cover, 'cl-export-size').hidden, true);
  assert.ok(byClass(cover, 'cl-export-status').querySelector('.cl-sign-check'));
  byClass(cover, 'cl-export-actions').childNodes[0].fire('click');
  p.ex.onMessage({ type: 'claudeExportDone', seq: p.posted.pop().seq, op: 'copy', ok: false });
  assert.equal(byClass(cover, 'cl-export-status').textContent, 'Couldn’t copy to clipboard');
  assert.equal(byClass(cover, 'cl-export-status').getAttribute('role'), 'alert');
  assert.equal(byClass(cover, 'cl-export-size').hidden, false);
});

test('Save to file asks the host with the name, once at a time; the dialog closes once the editor is open, or says why not', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN });
  const save = byClass(p.doc.body, 'cl-export-actions').childNodes[1];
  save.fire('click');
  save.fire('click');
  const asks = p.posted.filter((m) => m.type === 'claudeExportSave');
  assert.equal(asks.length, 1);
  assert.deepEqual(asks[0], { type: 'claudeExportSave', seq: asks[0].seq, text: '\n❯ Reply with exactly: QX7PLM2RT\n\n● QX7PLM2RT',
    filename: '2026-12-16-031436-reply-with-exactly-qx7plm2rt.txt', typed: false });
  p.ex.onMessage({ type: 'claudeExportDone', seq: asks[0].seq, op: 'save', ok: false, error: { message: 'disk full' } });
  assert.equal(byClass(p.doc.body, 'cl-export-status').textContent, 'Couldn’t save the file: disk full');
  save.fire('click');
  const again = p.posted.pop();
  p.ex.onMessage({ type: 'claudeExportDone', seq: again.seq, op: 'save', ok: true });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  assert.equal(p.doc.activeElement, p.input, 'the message box takes the focus back');
});

test('Esc and the close button close the dialog; an export the host could not read whole says the earlier turns are left out', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN, partial: true });
  assert.equal(byClass(p.doc.body, 'cl-export-earlier').textContent, 'Earlier turns are left out.');
  const esc = p.doc.body.fire('keydown', { key: 'Escape' });
  assert.equal(esc.defaultPrevented && esc.stopped, true, 'Esc goes no further, so the turn is not stopped');
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  p.ex.onMessage({ ...OPEN });
  byClass(p.doc.body, 'cl-icon-btn').fire('click');
  assert.equal(p.ex.dialogOpen(), false);
});

test('/export <name> saves at once under that name, with no dialog', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN, name: 'notes' });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  const ask = p.posted.pop();
  assert.deepEqual(ask, { type: 'claudeExportSave', seq: ask.seq, text: '\n❯ Reply with exactly: QX7PLM2RT\n\n● QX7PLM2RT', filename: 'notes.txt', typed: true });
});

test("the command menu's Export session opens the dialog at once on a Claude Code page; a Codex page's stays as it was", () => {
  const ex = page().ex;
  const commands = [{ name: 'export', description: 'Save this conversation as Markdown', icon: 'save', args: true, over: true }];
  const claude = C.slashItems([], commands, 'export', { agentName: 'Claude Code' })[0];
  assert.deepEqual([claude.label, claude.action, ex.opensAtOnce(claude)], ['Export session', 'export-conversation', true]);
  assert.equal(ex.opensAtOnce({ name: 'export', page: true }), false, 'only the panel\'s action');
  const PAGE_JS = chatText.script();
  assert.match(PAGE_JS, /const EX = AGENT === 'Claude Code' && window\.ClaudeExport \? window\.ClaudeExport\.create\(/, 'only a Claude Code page has it');
  assert.match(PAGE_JS, /if \(menu\.kind === 'slash' && EX && EX\.opensAtOnce\(it\)\) \{\n(?:.*\n){4}\s*it\.run\(\);\n\s*return;\n\s*\}\n(?:\s*\/\*.*\*\/\n)\s*if \(menu\.kind === 'slash' && it\.page && !X\.takesWords\(it\.name, hostCommands\) && !fillsAfterWords\) \{/,
    'it runs at once, before a command that takes words is put in the box');
  assert.match(PAGE_JS, /if \(EX && EX\.handles\(m\.type\)\) \{ EX\.onMessage\(m\); return; \}/);
  const codex = C.slashItems([], commands, 'export', { agentName: 'Codex' })[0];
  assert.deepEqual([codex.label, codex.name, codex.args], ['Export session', 'export', true], 'a Codex page puts /export in the box, and its host saves Markdown as before');
  const HOST = read('index.js');
  assert.match(HOST, /const clExtras = conv\.engine === 'claude' \? require\('\.\/src\/host\/claude-extras'\)/);
  assert.match(HOST, /if \(name === 'export'\) return exportConversation\(typeof text === 'string' \? text : ''\);/);
  assert.ok(pageAt('claude-export.js') > pageAt('claude-extras.js') && pageAt('claude-export.js') < pageAt('chat.js'));
  assert.ok(pageAt('claude-export.css') > 0);
});

/* ---------- the host ---------- */

function host({ cwd = '/w', fileThere = null, exportConversation = null, wholeItems = null, hasRows = () => true } = {}) {
  const vscode = createFakeVscode();
  const rec = vscode.rec;
  rec.docs = [];
  rec.edits = [];
  rec.shown = [];
  vscode.Position = class { constructor(line, character) { this.line = line; this.character = character; } };
  vscode.WorkspaceEdit = class { constructor() { this.ops = []; } insert(uri, at, text) { this.ops.push({ uri, at, text }); } };
  vscode.workspace.textDocuments = [];
  vscode.workspace.workspaceFolders = [];
  vscode.workspace.openTextDocument = async (uri) => { const d = { uri }; rec.docs.push(d); vscode.workspace.textDocuments.push(d); return d; };
  vscode.workspace.applyEdit = async (edit) => { rec.edits.push(...edit.ops); return true; };
  vscode.window.showTextDocument = async (doc, opts) => { rec.shown.push([doc, opts]); };
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-export';
  c.cwd = cwd;
  c.readSessionChanges = async () => ({ files: [] });
  if (exportConversation) c.exportConversation = exportConversation;
  const posted = [];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => null, post: (m) => posted.push(m), passesWords: true,
    ...(wholeItems ? { wholeItems } : {}), hasRows });
  if (fileThere) fs.writeFileSync(path.join(cwd, fileThere), 'there');
  return { vscode, rec, x, posted, of: (type) => posted.filter((m) => m.type === type) };
}
const settle = () => new Promise((r) => setTimeout(r, 0)).then(() => new Promise((r) => setImmediate(r)));
async function until(fn) { for (let i = 0; i < 1000 && !fn(); i++) await settle(); }

/* A long conversation's view items, as the chat panel's wholeItems() gives them: turns 1 to `n`, each a message and its
   reply. */
const turnItems = (n) => Array.from({ length: n }, (_, i) => [{ kind: 'user', text: `Question ${i + 1}` }, { kind: 'text', text: `Answer ${i + 1}` }]).flat();

test('the host runs /export: the program\'s own export of the whole conversation goes to the page, with the name it offers, as Claude Code\'s panel asks its program', async () => {
  let asked = 0;
  const program = '\n❯ Question 1\n\n● Answer 1\n\n❯ Question 400\n\n● Answer 400';
  const t = host({ exportConversation: async () => { asked++; return { text: program, filename: '2026-12-16-031436-question-1.txt' }; },
    wholeItems: async () => { throw new Error('not read while the program writes it'); } });
  assert.equal(t.x.runs('export'), true);
  assert.equal(t.x.pageCommands().some((c) => c.name === 'export'), false, 'the page lists /export once, from the host\'s own list');
  assert.equal(await t.x.run('export', ''), true);
  assert.deepEqual(t.of('claudeExportOpen').pop(), { type: 'claudeExportOpen', name: '', text: program, filename: '2026-12-16-031436-question-1.txt', partial: false });
  await t.x.run('export', '  notes.md ');
  assert.deepEqual([t.of('claudeExportOpen').pop().name, asked], ['notes.md', 2], '/export <name> passes the name; each export asks the program again');
  t.x.dispose();
});

test('a program that cannot export: the text is written from every turn of the conversation, the turns the page no longer keeps too', async () => {
  for (const answer of [{ unavailable: true }, { error: 'Claude Code did not answer.' }]) {
    const t = host({ exportConversation: async () => answer, wholeItems: async () => ({ items: turnItems(400), whole: true }) });
    await t.x.run('export', '');
    const open = t.of('claudeExportOpen').pop();
    const mark = process.platform === 'darwin' ? '⏺' : '●';
    assert.ok(open.text.startsWith(`\n❯ Question 1\n\n${mark} Answer 1\n\n❯ Question 2\n`), `the first turn is in it (${JSON.stringify(answer)})`);
    assert.ok(open.text.endsWith(`❯ Question 400\n\n${mark} Answer 400`), 'and the last');
    assert.deepEqual([open.partial, /^\d{4}-\d{2}-\d{2}-\d{6}-question-1\.txt$/.test(open.filename)], [false, true], 'named after the first message');
    t.x.dispose();
  }
  const none = host({ wholeItems: async () => ({ items: turnItems(3), whole: true }) });
  await none.x.run('export', '');
  assert.match(none.of('claudeExportOpen').pop().text, /^\n❯ Question 1\n/, 'nor with a conversation that has no exportConversation');
  none.x.dispose();
});

test('a conversation with no row yet starts no program for its export; one whose earlier turns could not be read says so', async () => {
  let asked = 0;
  const t = host({ exportConversation: async () => { asked++; return { text: 'x', filename: 'x.txt' }; }, wholeItems: async () => ({ items: [], whole: true }), hasRows: () => false });
  await t.x.run('export', '');
  assert.deepEqual([asked, t.of('claudeExportOpen').pop().text], [0, ''], 'an empty export, the program not started for it');
  t.x.dispose();
  const part = host({ exportConversation: async () => ({ unavailable: true }), wholeItems: async () => ({ items: turnItems(2), whole: false }) });
  await part.x.run('export', '');
  assert.equal(part.of('claudeExportOpen').pop().partial, true, 'the dialog then says the earlier turns are left out');
  part.x.dispose();
});

test('Copy to clipboard copies the text with VS Code\'s clipboard and answers the page', async () => {
  const t = host();
  t.x.onMessage({ type: 'claudeExportCopy', seq: 4, text: '\n❯ hi\n\n● hello' });
  await until(() => t.of('claudeExportDone').length);
  assert.equal(t.rec.clipboard, '\n❯ hi\n\n● hello');
  assert.deepEqual(t.of('claudeExportDone').pop(), { type: 'claudeExportDone', seq: 4, op: 'copy', ok: true });
  t.vscode.env.clipboard.writeText = async () => { throw new Error('no clipboard'); };
  t.x.onMessage({ type: 'claudeExportCopy', seq: 5, text: 'x' });
  await until(() => t.of('claudeExportDone').length > 1);
  assert.deepEqual(t.of('claudeExportDone').pop(), { type: 'claudeExportDone', seq: 5, op: 'copy', ok: false, error: { message: 'no clipboard' } });
  t.x.dispose();
});

test('Save to file opens the text in an untitled editor named after the file in the conversation\'s folder, then Save As; a name taken gets (2)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-export-'));
  const t = host({ cwd: dir, fileThere: 'notes.txt' });
  t.x.onMessage({ type: 'claudeExportSave', seq: 1, text: 'the text', filename: 'notes.txt', typed: false });
  await until(() => t.of('claudeExportDone').length);
  assert.deepEqual(t.of('claudeExportDone').pop(), { type: 'claudeExportDone', seq: 1, op: 'save', ok: true });
  const doc = t.rec.docs[0];
  assert.deepEqual([doc.uri.scheme, doc.uri.path], ['untitled', path.join(dir, 'notes (2).txt')], 'a file of that name is there');
  assert.deepEqual(t.rec.edits.map((e) => [e.at.line, e.at.character, e.text]), [[0, 0, 'the text']]);
  assert.deepEqual(t.rec.shown.map(([d, o]) => [d, o]), [[doc, { preview: false }]]);
  assert.ok(t.rec.commands.some((c) => c[0] === 'workbench.action.files.saveAs'));
  assert.deepEqual(t.of('note'), [], 'the dialog\'s save says nothing in the conversation');
  t.x.onMessage({ type: 'claudeExportSave', seq: 2, text: 'again', filename: 'notes.txt', typed: true });
  await until(() => t.of('claudeExportDone').some((m) => m.seq === 2));
  assert.equal(t.rec.docs[1].uri.path, path.join(dir, 'notes (3).txt'), 'nor an untitled editor of that name');
  assert.deepEqual(t.of('note').pop(), { type: 'note', text: 'Export opened in the editor. Choose where to save it.' }, '/export <name> says it is open');
  t.vscode.workspace.openTextDocument = async () => { throw new Error('no editor'); };
  t.x.onMessage({ type: 'claudeExportSave', seq: 3, text: 'x', filename: '../../evil/name.txt', typed: true });
  await until(() => t.of('claudeExportDone').some((m) => m.seq === 3));
  assert.deepEqual(t.of('claudeExportDone').find((m) => m.seq === 3), { type: 'claudeExportDone', seq: 3, op: 'save', ok: false, error: { message: 'no editor' } });
  assert.deepEqual(t.of('note').pop(), { type: 'note', text: 'Couldn’t export the session: no editor' });
  t.x.dispose();
});

test('a name with folders in it is opened under its last part in the conversation\'s folder', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-export-'));
  const t = host({ cwd: dir });
  t.x.onMessage({ type: 'claudeExportSave', seq: 1, text: 'x', filename: '../../evil/name.txt', typed: false });
  await until(() => t.rec.docs.length);
  assert.equal(t.rec.docs[0].uri.path, path.join(dir, 'name.txt'));
  t.x.dispose();
});
