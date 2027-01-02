// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's Export session (media/session-export.js, chat/src/host/session-export.js), opened as a Claude Code
 * page's is: the text as OpenCode's own export writes a session, with every row the page draws in the page's order (your
 * messages and what went with them, the agent's thinking, words and calls, the requests, questions and errors among
 * them); the dialog "Export session · Markdown, N characters" with Copy to clipboard and Save to file; /export and
 * /export <file>; the host's copy, its save dialog and the file it writes; and how the page and the host run it. A Claude
 * Code page's and a Codex page's stay as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../../media/session-export.js');
const C = require('../../media/composer.js');
const H = require('../../src/host/session-export');
const { createFakeVscode } = require('./fake-vscode');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* ---------- the text ---------- */

test('one turn is "## User" and "## Assistant" under the title, a rule after each, as OpenCode exports a session', () => {
  const items = [{ kind: 'user', text: 'Reply with exactly: QX7PLM2RT' }, { kind: 'text', text: 'QX7PLM2RT', replyId: 'msg_a' }];
  assert.equal(S.exportMarkdown(items, { title: 'A short one' }),
    '# A short one\n\n---\n\n## User\n\nReply with exactly: QX7PLM2RT\n\n---\n\n## Assistant\n\nQX7PLM2RT\n\n---\n');
  assert.equal(S.exportMarkdown(items).split('\n')[0], '# Conversation', 'a conversation with no title yet');
  assert.equal(S.exportMarkdown([], { title: 'x' }), '', 'nothing for an empty conversation');
});

test('every row the page draws is in it, in the page\'s order: attachments, thinking, calls with input and output or error, requests, questions, errors', () => {
  const items = [
    { kind: 'user', text: 'Fix the sum and look at this.', attachments: [{ kind: 'image', name: 'shot.png' },
      { kind: 'document', name: 'notes.txt', path: '/w/notes.txt' }, { kind: 'selection', name: 'sum.js', path: '/w/sum.js', startLine: 3, endLine: 9 }] },
    { kind: 'reasoning', text: 'Read the test first.', replyId: 'msg_1' },
    { kind: 'text', text: "I'll read the test.", replyId: 'msg_1' },
    { kind: 'tool', name: 'read', input: JSON.stringify({ filePath: '/w/sum.test.js' }), state: 'done', result: 'assert.equal(sum(2, 2), 4);', replyId: 'msg_1' },
    { kind: 'tool', name: 'bash', input: JSON.stringify({ command: 'npm test' }), state: 'error', result: 'exit code 1', replyId: 'msg_2' },
    { kind: 'tool', name: 'edit', input: JSON.stringify({ filePath: '/w/sum.js' }), state: 'running', result: '', replyId: 'msg_2' },
    { kind: 'permission', request: { kind: 'edit', tool: 'edit', summary: 'Edit sum.js' }, decision: 'allowOnce' },
    { kind: 'question', message: 'Which file?', answer: { file: 'sum.js' }, decision: 'answered' },
    { kind: 'text', text: 'An echo of the error.', hidden: true, replyId: 'msg_2' },
    { kind: 'text', text: '(no content)', quiet: true, replyId: 'msg_2' },
    { kind: 'notice', level: 'error', text: 'Provider error: overloaded' },
    { kind: 'compaction' },
    { kind: 'notice', level: 'info', text: 'Stopped by you' },
  ];
  const md = S.exportMarkdown(items, { title: 'Fix the sum' });
  assert.equal(md, [
    '# Fix the sum', '', '---', '',
    '## User', '', 'Fix the sum and look at this.', '',
    '**Attachments:**', '', '- Image: `shot.png`', '- File: `notes.txt` (`/w/notes.txt`)', '- Selection: `sum.js` (`/w/sum.js`) lines 3–9', '',
    '---', '',
    '## Assistant', '', '_Thinking:_', '', 'Read the test first.', '', "I'll read the test.", '',
    '**Tool: read**', '', '**Input:**', '```json', '{', '  "filePath": "/w/sum.test.js"', '}', '```', '', '**Output:**', '```', 'assert.equal(sum(2, 2), 4);', '```', '',
    '---', '',
    '## Assistant', '', '**Tool: bash**', '', '**Input:**', '```json', '{', '  "command": "npm test"', '}', '```', '', '**Error:**', '```', 'exit code 1', '```', '',
    '**Tool: edit**', '', '**Input:**', '```json', '{', '  "filePath": "/w/sum.js"', '}', '```', '', '_Running…_', '',
    '**Permission: edit** — Edit sum.js', '', '_Allowed once_', '',
    '**Question:** Which file?', '', '- file: sum.js', '', '_Answered_', '',
    '**Error:**', '```', 'Provider error: overloaded', '```', '',
    '_Conversation compacted_', '', '_Stopped by you_', '',
    '---', '',
  ].join('\n'));
});

test('a call declined, stopped or answered with words says so; output with backticks gets a longer fence; a message not yours says whose', () => {
  const declined = S.callPart({ name: 'bash', input: '{"command":"rm x"}', state: 'error', result: 'The user rejected permission to use this specific tool call.', outcome: 'declined', reason: 'use git rm' });
  assert.match(declined, /\*\*Error:\*\*\n```\nThe user rejected permission to use this specific tool call\.\n```\n\n_Declined: use git rm_$/);
  assert.match(S.callPart({ name: 'bash', input: '{}', state: 'aborted', result: '' }), /^\*\*Tool: bash\*\*\n\n_Stopped_$/, 'an empty input is left out, as OpenCode leaves it');
  const fenced = S.callPart({ name: 'read', input: '', state: 'done', result: 'a ``` b' });
  assert.match(fenced, /\*\*Output:\*\*\n````\na ``` b\n````$/);
  const from = S.exportMarkdown([{ kind: 'user', text: 'Done: 3 files', sender: { kind: 'subagent', title: 'Reviewer' } }], { title: 't' });
  assert.match(from, /## User\n\n_Message from Reviewer_\n\nDone: 3 files\n/);
  const woke = S.exportMarkdown([{ kind: 'user', text: 'Check the build', wakeup: true }], { title: 't' });
  assert.match(woke, /## User\n\n_Scheduled prompt_\n\nCheck the build\n/);
  const denied = S.exportMarkdown([{ kind: 'permission', request: { tool: 'bash', summary: 'rm x' }, decision: 'deny' }, { kind: 'permission', request: { tool: 'bash', summary: 'ls' }, decision: null }], { title: 't' });
  assert.match(denied, /_Denied_[\s\S]*_Waiting for an answer_/);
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

const ITEMS = [{ kind: 'user', text: 'Reply with exactly: QX7PLM2RT' }, { kind: 'text', text: 'QX7PLM2RT' }];
const TEXT = S.exportMarkdown(ITEMS, { title: 'Lantern' });
/* What the host gives the page for /export: the session's text. */
const OPEN = Object.freeze({ type: 'sessionExportOpen', name: '', text: TEXT, partial: false });
function page() {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const input = el('textarea');
  const posted = [];
  const ex = S.create({ api: { postMessage: (m) => posted.push(m) }, el, input });
  return { doc, ex, input, posted };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);

test('/export opens Export session: "Markdown, N characters", Copy to clipboard first and in focus, then Save to file', () => {
  const p = page();
  assert.equal(p.ex.handles('sessionExportOpen'), true);
  assert.equal(p.ex.handles('claudeExportOpen'), false, "a Claude Code page's messages are not its");
  p.ex.onMessage({ ...OPEN });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.ok(cover && p.ex.dialogOpen() && cover.classList.contains('cl-export-cover'));
  assert.equal(byClass(cover, 'cl-dialog-title').textContent, 'Export session');
  assert.equal(byClass(cover, 'cl-export-size').textContent, `Markdown, ${TEXT.length} characters`);
  const buttons = byClass(cover, 'cl-export-actions').childNodes;
  assert.deepEqual(buttons.map((b) => [b.textContent, b.className]), [['Copy to clipboard', 'cl-action primary'], ['Save to file', 'cl-action']]);
  assert.equal(p.doc.activeElement, buttons[0]);
  assert.equal(byClass(cover, 'cl-export-earlier'), null);
  assert.equal(S.WORDS.size(1234), 'Markdown, 1,234 characters');
});

test('Copy to clipboard asks the host and says Copied to clipboard in place of the size, or that it could not', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN });
  const cover = byClass(p.doc.body, 'cl-cover');
  byClass(cover, 'cl-export-actions').childNodes[0].fire('click');
  const ask = p.posted.pop();
  assert.deepEqual(ask, { type: 'sessionExportCopy', seq: ask.seq, text: TEXT });
  p.ex.onMessage({ type: 'sessionExportDone', seq: ask.seq + 99, op: 'copy', ok: true });
  assert.equal(byClass(cover, 'cl-export-status').textContent, '', 'an answer to another ask changes nothing');
  p.ex.onMessage({ type: 'sessionExportDone', seq: ask.seq, op: 'copy', ok: true });
  assert.equal(byClass(cover, 'cl-export-status').textContent, 'Copied to clipboard');
  assert.equal(byClass(cover, 'cl-export-size').hidden, true);
  assert.ok(byClass(cover, 'cl-export-status').querySelector('.cl-sign-check'), "the check of a Claude Code page's dialog");
  byClass(cover, 'cl-export-actions').childNodes[0].fire('click');
  p.ex.onMessage({ type: 'sessionExportDone', seq: p.posted.pop().seq, op: 'copy', ok: false });
  assert.equal(byClass(cover, 'cl-export-status').textContent, 'Couldn’t copy to clipboard');
  assert.equal(byClass(cover, 'cl-export-status').getAttribute('role'), 'alert');
});

test('Save to file asks the host once at a time; the dialog closes once saved, stays when the save dialog was closed, or says why not', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN });
  const save = byClass(p.doc.body, 'cl-export-actions').childNodes[1];
  save.fire('click');
  save.fire('click');
  const asks = p.posted.filter((m) => m.type === 'sessionExportSave');
  assert.equal(asks.length, 1);
  assert.deepEqual(asks[0], { type: 'sessionExportSave', seq: asks[0].seq, text: TEXT, typed: false });
  p.ex.onMessage({ type: 'sessionExportDone', seq: asks[0].seq, op: 'save', ok: false, cancelled: true });
  assert.ok(p.ex.dialogOpen());
  assert.equal(byClass(p.doc.body, 'cl-export-status').textContent, '', 'no warning for a save dialog closed');
  save.fire('click');
  p.ex.onMessage({ type: 'sessionExportDone', seq: p.posted.pop().seq, op: 'save', ok: false, error: { message: 'disk full' } });
  assert.equal(byClass(p.doc.body, 'cl-export-status').textContent, 'Couldn’t save the file: disk full');
  save.fire('click');
  p.ex.onMessage({ type: 'sessionExportDone', seq: p.posted.pop().seq, op: 'save', ok: true });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  assert.equal(p.doc.activeElement, p.input, 'the message box takes the focus back');
});

test('Esc and the close button close the dialog; an export the host could not read whole says the earlier turns are left out; /export <file> saves at once', () => {
  const p = page();
  p.ex.onMessage({ ...OPEN, partial: true });
  assert.equal(byClass(p.doc.body, 'cl-export-earlier').textContent, 'Earlier turns are left out.');
  const esc = p.doc.body.fire('keydown', { key: 'Escape' });
  assert.equal(esc.defaultPrevented && esc.stopped, true, 'Esc goes no further, so the turn is not stopped');
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  p.ex.onMessage({ ...OPEN });
  byClass(p.doc.body, 'cl-icon-btn').fire('click');
  assert.equal(p.ex.dialogOpen(), false);
  p.ex.onMessage({ ...OPEN, name: 'notes' });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  const ask = p.posted.pop();
  assert.deepEqual(ask, { type: 'sessionExportSave', seq: ask.seq, text: TEXT, typed: true, name: 'notes' });
});

test("the command menu's Export session opens the dialog at once on an OpenCode page, in Markdown's words; the other pages' stay as they were", () => {
  const ex = page().ex;
  const commands = [{ name: 'export', description: 'Copy the session as Markdown or save it to a file', icon: 'save', args: true, over: true }];
  const oc = C.slashItems([], commands, 'export', { agentName: 'OpenCode' })[0];
  assert.deepEqual([oc.label, oc.action, oc.note, ex.opensAtOnce(oc)], ['Export session', 'export-conversation', 'Copy or save as Markdown', true]);
  assert.equal(ex.opensAtOnce({ name: 'export', page: true }), false, "only the panel's action");
  const claude = C.slashItems([], commands, 'export', { agentName: 'Claude Code' })[0];
  assert.equal(claude.note, 'Copy or save as text', "a Claude Code page's words stay");
  const PAGE_JS = chatText.script();
  assert.match(PAGE_JS, /const EX = AGENT === 'Claude Code' && window\.ClaudeExport \? window\.ClaudeExport\.create\([^\n]*\n(?:\s*\/\*[^]*?\*\/\n)?\s*: AGENT === 'OpenCode' && window\.SessionExport \? window\.SessionExport\.create\(/,
    "an OpenCode page's is the page's EX, as a Claude Code page's is, so that the code that takes either needs no other name");
  assert.ok(PAGE_JS.indexOf("AGENT === 'OpenCode' && window.SessionExport") > PAGE_JS.indexOf('const AGENT = '), 'made once the page knows its agent');
  assert.match(PAGE_JS, /if \(menu\.kind === 'slash' && EX && EX\.opensAtOnce\(it\)\) \{\n(?:.*\n){4}\s*it\.run\(\);\n\s*return;\n\s*\}\n/, 'it runs at once');
  assert.ok(PAGE_JS.indexOf("EX && EX.opensAtOnce(it)") < PAGE_JS.indexOf("if (menu.kind === 'slash' && it.page && !X.takesWords(it.name, hostCommands)"), 'before a command that takes words is put in the box');
  assert.match(PAGE_JS, /if \(EX && EX\.handles\(m\.type\)\) \{ EX\.onMessage\(m\); return; \}/);
  assert.doesNotMatch(PAGE_JS, /\bSX\b/, 'no name of its own, which the parts of the page the tests run alone would not have');
  const HOST = read('index.js');
  assert.match(HOST, /const ocExport = conv\.engine === 'opencode' \? require\('\.\/src\/host\/session-export'\)\.createSessionExport\(/);
  assert.match(HOST, /if \(name === 'export' && ocExport\) return ocExport\.open\(text\);\n\s*if \(name === 'export'\) return exportConversation\(/, 'a Codex conversation saves Markdown as before');
  assert.match(HOST, /sessionExport: ocExport \|\| undefined,/);
  assert.match(read('src', 'ui', 'chat-panel.js'), /if \(this\.sessionExport\) this\.sessionExport\.onMessage\(msg\);/);
  assert.ok(pageAt('session-export.js') > pageAt('claude-signs.js') && pageAt('session-export.js') < pageAt('chat.js'));
});

/* ---------- the host ---------- */

function host({ folder = '', title = 'Fix the sum', warning, saved = null, wholeItems = async () => ({ items: ITEMS, whole: true }) } = {}) {
  const vscode = createFakeVscode({ warning });
  const rec = vscode.rec;
  rec.written = [];
  rec.saveAsked = [];
  vscode.workspace.fs = {
    writeFile: async (uri, bytes) => { rec.written.push([uri.fsPath || uri.path, Buffer.from(bytes).toString('utf8')]); fs.writeFileSync(uri.fsPath || uri.path, Buffer.from(bytes)); },
    stat: async (uri) => { const st = fs.statSync(uri.fsPath || uri.path); return { size: st.size }; },
  };
  vscode.window.showSaveDialog = async (o) => { rec.saveAsked.push(o); return saved ? vscode.Uri.file(saved) : undefined; };
  const posted = [];
  const notes = [];
  const levels = [];
  const x = H.createSessionExport({ vscode, post: (m) => posted.push(m), folder: () => folder, title: () => title, wholeItems, note: (t, level) => { notes.push(t); levels.push(level); }, log: () => {} });
  return { vscode, rec, x, posted, notes, levels, of: (type) => posted.filter((m) => m.type === type) };
}
const settle = () => new Promise((r) => setTimeout(r, 0)).then(() => new Promise((r) => setImmediate(r)));
async function until(fn) { for (let i = 0; i < 1000 && !fn(); i++) await settle(); }

/* A long conversation's view items, as the chat panel's wholeItems() gives them: turns 1 to `n`. */
const turnItems = (n) => Array.from({ length: n }, (_, i) => [{ kind: 'user', text: `Question ${i + 1}` }, { kind: 'text', text: `Answer ${i + 1}`, replyId: `msg_${i + 1}` }]).flat();

test('the host runs /export: the text is the whole conversation, every turn of it and not only those the page keeps, made only when asked; /export <file> passes the file', async () => {
  let reads = 0;
  const t = host({ title: 'Lantern', wholeItems: async () => { reads++; return { items: turnItems(400), whole: true }; } });
  assert.equal(reads, 0, 'nothing is made before the user asks');
  assert.equal(await t.x.open(''), true);
  const open = t.of('sessionExportOpen').pop();
  assert.deepEqual([open.name, open.partial, reads], ['', false, 1]);
  assert.equal(open.text, S.exportMarkdown(turnItems(400), { title: 'Lantern' }), 'as OpenCode\'s own export writes it');
  assert.match(open.text, /^# Lantern\n\n---\n\n## User\n\nQuestion 1\n\n---\n\n## Assistant\n\nAnswer 1\n/, 'from the first turn');
  assert.match(open.text, /## User\n\nQuestion 400\n\n---\n\n## Assistant\n\nAnswer 400\n\n---\n$/, 'to the last');
  await t.x.open('  notes.md ');
  assert.equal(t.of('sessionExportOpen').pop().name, 'notes.md');
  assert.equal(t.x.onMessage({ type: 'claudeExportCopy', seq: 1, text: 'x' }), false, "a Claude Code page's messages are not its");
  const part = host({ wholeItems: async () => ({ items: ITEMS, whole: false }) });
  await part.x.open('');
  assert.equal(part.of('sessionExportOpen').pop().partial, true, 'one whose earlier turns could not be read says so');
});

test('Copy to clipboard copies the text with VS Code\'s clipboard and answers the page', async () => {
  const t = host();
  t.x.onMessage({ type: 'sessionExportCopy', seq: 4, text: '# t\n' });
  await until(() => t.of('sessionExportDone').length);
  assert.equal(t.rec.clipboard, '# t\n');
  assert.deepEqual(t.of('sessionExportDone').pop(), { type: 'sessionExportDone', seq: 4, op: 'copy', ok: true });
  t.vscode.env.clipboard.writeText = async () => { throw new Error('no clipboard'); };
  t.x.onMessage({ type: 'sessionExportCopy', seq: 5, text: 'x' });
  await until(() => t.of('sessionExportDone').length > 1);
  assert.deepEqual(t.of('sessionExportDone').pop(), { type: 'sessionExportDone', seq: 5, op: 'copy', ok: false, error: { message: 'no clipboard' } });
});

test('Save to file asks where, starting in the conversation\'s folder with its title, and writes the text there; a closed save dialog writes nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'session-export-'));
  try {
    const target = path.join(dir, 'picked.md');
    const t = host({ folder: dir, title: 'Fix: the sum?', saved: target });
    t.x.onMessage({ type: 'sessionExportSave', seq: 7, text: '# Fix\n', typed: false });
    await until(() => t.of('sessionExportDone').length);
    assert.equal(t.rec.saveAsked[0].defaultUri.fsPath, path.join(dir, 'Fix the sum.md'), 'the characters a file name cannot hold left out');
    assert.deepEqual(t.rec.saveAsked[0].filters, { Markdown: ['md'] });
    assert.equal(fs.readFileSync(target, 'utf8'), '# Fix\n');
    assert.deepEqual(t.of('sessionExportDone').pop(), { type: 'sessionExportDone', seq: 7, op: 'save', ok: true });
    assert.deepEqual(t.notes, [`Saved this conversation to ${target}.`]);
    assert.deepEqual(t.levels, ['success'], 'a note of something done, not in the colour of one that could not be done');
    const none = host({ folder: dir, saved: null });
    none.x.onMessage({ type: 'sessionExportSave', seq: 8, text: 'x', typed: false });
    await until(() => none.of('sessionExportDone').length);
    assert.deepEqual(none.of('sessionExportDone').pop(), { type: 'sessionExportDone', seq: 8, op: 'save', ok: false, cancelled: true });
    assert.deepEqual(none.rec.written, []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Save to file always offers a file name: a conversation with no title yet offers conversation.md, one with no folder the home folder', async () => {
  const t = host({ folder: '', title: '' });
  t.x.onMessage({ type: 'sessionExportSave', seq: 9, text: 'x', typed: false });
  await until(() => t.of('sessionExportDone').length);
  assert.equal(t.rec.saveAsked[0].defaultUri.fsPath, path.join(os.homedir(), 'conversation.md'));
  assert.equal(H.fileNameOf('  '), 'conversation.md');
  assert.equal(H.fileNameOf('a/b: c'), 'a b c.md');
});

test('/export <file> writes <file>.md in the conversation\'s folder at once, and asks before it replaces one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'session-export-'));
  try {
    const t = host({ folder: dir });
    t.x.onMessage({ type: 'sessionExportSave', seq: 1, text: '# One\n', typed: true, name: 'notes' });
    await until(() => t.of('sessionExportDone').length);
    assert.equal(fs.readFileSync(path.join(dir, 'notes.md'), 'utf8'), '# One\n');
    assert.deepEqual(t.rec.saveAsked, [], 'no save dialog');
    assert.deepEqual(t.notes, [`Saved this conversation to ${path.join(dir, 'notes.md')}.`]);
    const kept = host({ folder: dir, warning: undefined });
    kept.x.onMessage({ type: 'sessionExportSave', seq: 2, text: '# Two\n', typed: true, name: 'notes.md' });
    await until(() => kept.of('sessionExportDone').length);
    assert.equal(kept.rec.warnings[0][0], 'notes.md already exists. Replace it?');
    assert.equal(fs.readFileSync(path.join(dir, 'notes.md'), 'utf8'), '# One\n', 'kept, as the user did not say Replace');
    const replaced = host({ folder: dir, warning: 'Replace' });
    replaced.x.onMessage({ type: 'sessionExportSave', seq: 3, text: '# Three\n', typed: true, name: 'notes.md' });
    await until(() => replaced.of('sessionExportDone').length);
    assert.equal(fs.readFileSync(path.join(dir, 'notes.md'), 'utf8'), '# Three\n');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
