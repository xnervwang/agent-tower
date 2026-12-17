// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the file an Edit's row names on a Claude Code or OpenCode page, which opens with the call's new text selected and in
 * the middle of the editor, as the Claude Code panel opens it: the text the page sends (media/claude-edit-search.js,
 * its wiring in media/chat.js) and what the extension does with it (src/host/claude-edit-search.js,
 * src/ui/chat-panel.js openFile).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ES = require('../../media/claude-edit-search.js');
const search = require('../../src/host/claude-edit-search');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const order = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const edit = (input, extra = {}) => ({ kind: 'tool', name: 'Edit', input: JSON.stringify(input, null, 2), ...extra });

test('an Edit on a Claude Code page and an edit on an OpenCode page look for their new text; any other call, page or a cut input looks for nothing', () => {
  const input = { file_path: '/work/notes.txt', old_string: 'line 080', new_string: 'line 080 changed\nline 080 added', replace_all: false };
  assert.equal(ES.searchOf('Claude Code', edit(input)), 'line 080 changed\nline 080 added');
  assert.equal(ES.searchOf('Claude Code', edit({ ...input, new_string: '' })), '', 'an Edit that deletes puts nothing to find');
  assert.equal(ES.searchOf('Claude Code', edit({ file_path: '/work/notes.txt', old_string: 'a' })), '', 'no new_string');
  assert.equal(ES.searchOf('Claude Code', edit({ ...input, new_string: 7 })), '', 'a new_string that is not text');
  for (const name of ['Write', 'Read', 'MultiEdit', 'NotebookEdit', 'edit']) {
    assert.equal(ES.searchOf('Claude Code', { ...edit(input), name }), '', name);
  }
  for (const agent of ['OpenCode', 'Codex', '', undefined, 'constructor']) assert.equal(ES.searchOf(agent, edit(input)), '', String(agent));
  const ocEdit = (inp, extra = {}) => ({ kind: 'tool', name: 'edit', input: JSON.stringify(inp, null, 2), ...extra });
  const oc = { filePath: '/work/notes.txt', oldString: 'line 080', newString: 'line 080 changed\nline 080 added' };
  assert.equal(ES.searchOf('OpenCode', ocEdit(oc)), 'line 080 changed\nline 080 added', "OpenCode's edit");
  assert.equal(ES.searchOf('OpenCode', ocEdit({ ...oc, newString: '' })), '', 'an OpenCode edit that deletes puts nothing to find');
  assert.equal(ES.searchOf('OpenCode', ocEdit({ filePath: '/work/notes.txt', oldString: 'a', new_string: 'b' })), '', 'OpenCode reads newString only');
  for (const name of ['Edit', 'write', 'read', 'patch']) assert.equal(ES.searchOf('OpenCode', { ...ocEdit(oc), name }), '', `OpenCode ${name}`);
  for (const agent of ['Claude Code', 'Codex']) assert.equal(ES.searchOf(agent, ocEdit(oc)), '', `${agent}: not its call`);
  const cut = JSON.stringify(input, null, 2).slice(0, 40) + '\n… (900 more characters)';
  assert.equal(ES.searchOf('Claude Code', { kind: 'tool', name: 'Edit', input: cut }), '', 'an input the page keeps cut');
  assert.equal(ES.searchOf('Claude Code', { kind: 'message', name: 'Edit', input: JSON.stringify(input) }), '', 'not a call');
  assert.equal(ES.searchOf('Claude Code', null), '');
});

/* A link element of the page: `summary` of the entry of row `id` when `own`. */
function link(classes, id) {
  const holder = { dataset: { id } };
  return { classList: { contains: (c) => classes.includes(c) }, closest: (sel) => (sel === '[data-id]' ? holder : null) };
}

test('a click adds the text only on the file the Edit\'s own row names', () => {
  const input = { file_path: '/work/notes.txt', old_string: 'one', new_string: 'two' };
  const summary = link(['tool-summary', 'file-link'], 'it1');
  const entries = new Map([['it1', { summary, item: edit(input) }]]);
  const entryOf = (id) => entries.get(id);
  assert.deepEqual(ES.searchFor('Claude Code', summary, entryOf), { searchText: 'two' });
  assert.deepEqual(ES.searchFor('Codex', summary, entryOf), {}, 'not on a Codex page');
  const ocSummary = link(['tool-summary', 'file-link'], 'oc1');
  entries.set('oc1', { summary: ocSummary, item: { kind: 'tool', name: 'edit', input: JSON.stringify({ filePath: '/work/notes.txt', oldString: 'one', newString: 'two' }) } });
  assert.deepEqual(ES.searchFor('OpenCode', ocSummary, entryOf), { searchText: 'two' }, 'an OpenCode edit\'s row');
  const inReply = link(['file-link'], 'it1');
  assert.deepEqual(ES.searchFor('Claude Code', inReply, entryOf), {}, 'a file a reply names opens as before');
  const other = link(['tool-summary', 'file-link'], 'it1');
  assert.deepEqual(ES.searchFor('Claude Code', other, entryOf), {}, 'a link that is not the row\'s own summary');
  assert.deepEqual(ES.searchFor('Claude Code', link(['tool-summary', 'file-link'], 'gone'), entryOf), {}, 'a row the page no longer has');
  entries.set('it2', { summary: link(['tool-summary'], 'it2'), item: { kind: 'tool', name: 'Write', input: JSON.stringify({ file_path: '/w', content: 'x' }) } });
  assert.deepEqual(ES.searchFor('Claude Code', entries.get('it2').summary, entryOf), {}, 'a Write opens as before');
});

test('the page loads the rule before chat.js, and a click on a row\'s file adds what it gives to openFile', () => {
  assert.ok(order.at('claude-edit-search.js') >= 0, 'the page loads it');
  assert.ok(order.at('claude-edit-search.js') < order.at('chat.js'), 'before chat.js');
  assert.match(PAGE, /const EQ = AGENT !== 'Codex' && window\.ClaudeEditSearch \? window\.ClaudeEditSearch : null;/, 'on a Claude Code or OpenCode page');
  assert.match(PAGE, /const file = target\.closest\('\.file-link'\);\n\s*if \(file && file\.dataset\.path\) \{\n\s*e\.preventDefault\(\);\n\s*api\.postMessage\(\{ type: 'openFile', path: file\.dataset\.path, line: Number\(file\.dataset\.line\) \|\| 0, col: Number\(file\.dataset\.col\) \|\| 0,\n\s*\.\.\.\(file\.dataset\.end \? \{ end: Number\(file\.dataset\.end\) \|\| 0 \} : \{\}\), \.\.\.\(EQ \? EQ\.searchFor\(AGENT, file, \(id\) => nodes\.get\(id\)\) : \{\}\) \}\);/);
});

test('the extension takes the text from a Claude Code or OpenCode conversation only, up to the length the page keeps', () => {
  assert.equal(search.searchTextOf({ searchText: 'two' }, 'claude'), 'two');
  assert.equal(search.searchTextOf({ searchText: 'two' }, 'opencode'), 'two');
  for (const engine of ['codex', '', undefined]) assert.equal(search.searchTextOf({ searchText: 'two' }, engine), '', String(engine));
  for (const v of ['', 7, null, undefined, ['two']]) assert.equal(search.searchTextOf({ searchText: v }, 'claude'), '', String(v));
  assert.equal(search.searchTextOf({ searchText: 'x'.repeat(search.MAX_TEXT) }, 'claude').length, search.MAX_TEXT);
  assert.equal(search.searchTextOf({ searchText: 'x'.repeat(search.MAX_TEXT + 1) }, 'claude'), '', 'longer than the page sends');
  assert.equal(search.searchTextOf(null, 'claude'), '');
  assert.equal(search.withEol('a\nb\r\nc', '\r\n'), 'a\r\nb\r\nc');
  assert.equal(search.withEol('a\r\nb\nc', '\n'), 'a\nb\nc');
});

/* ---------- the editor, as much of VS Code's as the search uses ---------- */

class Position {
  constructor(line, character) { this.line = line; this.character = character; }
  isEqual(o) { return !!o && o.line === this.line && o.character === this.character; }
}
class Range {
  constructor(start, end) { this.start = start; this.end = end; }
}
class Selection extends Range {
  constructor(anchor, active) { super(anchor, active); this.anchor = anchor; this.active = active; }
  isEqual(o) { return !!o && this.start.isEqual(o.start) && this.end.isEqual(o.end); }
}
const EOL = { LF: 1, CRLF: 2 };

/* An event whose fire() resolves once every listener's promise has. */
function emitter() {
  const fns = new Set();
  return { event: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; }, fire: (v) => Promise.all([...fns].map((fn) => fn(v))), size: () => fns.size };
}

function fakeDoc(uri, text) {
  return {
    uri, text, isDirty: false, eol: /\r\n/.test(text) ? EOL.CRLF : EOL.LF,
    getText() { return this.text; },
    positionAt(offset) {
      const before = this.text.slice(0, offset);
      const line = before.split('\n').length - 1;
      return new Position(line, offset - (before.lastIndexOf('\n') + 1));
    },
    validateRange: (r) => r,
  };
}

/* A Claude Code panel over a fake conversation in folder `root`, its editor opening files from the disk; `docs` the
   documents VS Code has open, by path. */
function setup(root, engine = 'claude') {
  const vscode = createFakeVscode();
  vscode.workspace.workspaceFolders = [{ uri: Uri.file(root) }];
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  Object.assign(vscode, { Position, Range, Selection, EndOfLine: EOL, TextEditorRevealType: { Default: 0, InCenter: 2 } });
  const changes = emitter();
  const docs = new Map();
  const shown = [];
  let refuse = false;
  vscode.workspace.onDidChangeTextDocument = changes.event;
  Object.defineProperty(vscode.workspace, 'textDocuments', { get: () => [...docs.values()] });
  vscode.window.showTextDocument = async (uri, options) => {
    shown.push({ path: uri.fsPath, options });
    if (refuse) throw new Error('binary');
    const doc = docs.get(uri.fsPath) || fakeDoc(uri, fs.readFileSync(uri.fsPath, 'utf8'));
    docs.set(uri.fsPath, doc);
    if (!doc.editor) {
      doc.editor = { document: doc, selection: new Selection(new Position(0, 0), new Position(0, 0)), revealed: [],
        revealRange(r, how) { this.revealed.push({ r, how }); } };
    }
    return doc.editor;
  };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  conversation.cwd = root;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, chat, docs, shown, changes, refuseNext: (v) => { refuse = v; } };
}

const sel = (e) => [e.selection.start.line, e.selection.start.character, e.selection.end.line, e.selection.end.character];
const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).join('');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'claude-edit-search-'));

test('the file opens with the new text selected, from its start to its end, and in the middle', async () => {
  const root = tmp();
  const file = path.join(root, 'notes.txt');
  fs.writeFileSync(file, lines(160, (i) => (i === 80 ? 'line 080 changed\nline 080 added\n' : `line ${String(i).padStart(3, '0')}\n`)));
  const s = setup(root);
  try {
    await s.chat.openFile(file, 0, 0, 'line 080 changed\nline 080 added');
    assert.deepEqual(s.shown.map((x) => x.path), [file]);
    assert.deepEqual(s.shown[0].options, { preview: true }, 'in a preview tab, in the active group for a conversation in no editor group, as any file opens');
    const e = s.docs.get(file).editor;
    assert.deepEqual(sel(e), [79, 0, 80, 14]);
    assert.ok(e.selection.anchor.isEqual(e.selection.start) && e.selection.active.isEqual(e.selection.end), 'the cursor at its end');
    assert.deepEqual(e.revealed.map(({ r, how }) => [r.start.line, r.start.character, r.end.line, r.end.character, how]), [[79, 0, 80, 14, 2]], 'in the middle of the editor');
    assert.equal(s.vscode.rec.commands.filter((c) => c[0] === 'vscode.open').length, 0, 'not opened a second way');
  } finally { s.chat.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('a file of CRLF lines finds the text the call wrote with LF ones; only its first place is selected', async () => {
  const root = tmp();
  const file = path.join(root, 'crlf.txt');
  fs.writeFileSync(file, lines(120, (i) => (i === 60 ? 'row 060 x\r\nrow 061 x\r\n' : i === 61 ? '' : i === 90 ? 'row 060 x\r\nrow 061 x\r\n' : `row ${String(i).padStart(3, '0')}\r\n`)));
  const s = setup(root);
  try {
    await s.chat.openFile(file, 0, 0, 'row 060 x\nrow 061 x');
    const e = s.docs.get(file).editor;
    assert.deepEqual(sel(e), [59, 0, 60, 9]);
  } finally { s.chat.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('where the file no longer holds the text, it opens as any other: a file not open at its start, an open one where it was', async () => {
  const root = tmp();
  const file = path.join(root, 'notes.txt');
  fs.writeFileSync(file, lines(160, (i) => (i === 120 ? 'line 120 second\n' : `line ${String(i).padStart(3, '0')}\n`)));
  const s = setup(root);
  try {
    await s.chat.openFile(file, 0, 0, 'line 120 first');
    const e = s.docs.get(file).editor;
    assert.deepEqual(sel(e), [0, 0, 0, 0], 'at its start');
    assert.deepEqual(e.revealed, [], 'and not scrolled');
    e.selection = new Selection(new Position(10, 3), new Position(10, 3));
    await s.chat.openFile(file, 0, 0, 'line 120 first');
    assert.deepEqual(sel(e), [10, 3, 10, 3], 'open already: the cursor where it was');
    assert.deepEqual(e.revealed, []);
    await s.chat.openFile(file, 0, 0, 'line 120 second');
    assert.deepEqual(sel(e), [119, 0, 119, 15], 'open already, the text there: selected');
  } finally { s.chat.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('an open file VS Code reads again after the edit gets the text selected then, unless the selection moved meanwhile', async () => {
  const root = tmp();
  const file = path.join(root, 'notes.txt');
  const before = lines(40, (i) => `line ${i}\n`);
  const after = 'top\n' + before.replace('line 20\n', 'line 20 new\n');
  fs.writeFileSync(file, before);
  const s = setup(root);
  try {
    await s.chat.openFile(file, 0, 0, 'nothing like it');
    const doc = s.docs.get(file);
    fs.writeFileSync(file, after);
    await s.chat.openFile(file, 0, 0, 'line 20 new');
    assert.deepEqual(sel(doc.editor), [0, 0, 0, 0], 'the editor still shows the file before the edit');
    assert.equal(s.changes.size(), 1, 'waiting for VS Code to read it again');
    doc.text = after;
    await s.changes.fire({ document: doc });
    assert.deepEqual(sel(doc.editor), [20, 0, 20, 11], 'read again: selected where it is now');
    assert.equal(s.changes.size(), 0, 'and no longer waiting');

    fs.writeFileSync(file, before);
    await s.chat.openFile(file, 0, 0, 'line 21');
    assert.deepEqual(sel(doc.editor), [21, 0, 21, 7], 'found in what the editor shows');
    assert.equal(s.changes.size(), 1);
    doc.editor.selection = new Selection(new Position(3, 1), new Position(3, 1));
    doc.text = before;
    await s.changes.fire({ document: doc });
    assert.deepEqual(sel(doc.editor), [3, 1, 3, 1], 'the selection moved meanwhile: left where it was put');
    assert.equal(s.changes.size(), 0);

    fs.writeFileSync(file, after);
    doc.text = before;
    await s.chat.openFile(file, 0, 0, 'line 20 new');
    assert.equal(s.changes.size(), 1);
    await s.changes.fire({ document: { uri: Uri.file(path.join(root, 'other.txt')) } });
    assert.equal(s.changes.size(), 1, 'another document changing is not it');
    doc.text = before + 'typed\n';
    await s.changes.fire({ document: doc });
    assert.equal(s.changes.size(), 1, 'a change that does not make it the file on disk: still waiting');
    await s.chat.openFile(file, 0, 0, 'line 5');
    assert.equal(s.changes.size(), 1, 'the next file opened this way ends the wait, and waits itself');
    doc.text = after;
    await s.changes.fire({ document: doc });
    assert.deepEqual(sel(doc.editor), [5, 0, 5, 6], 'only the last one selects');
    assert.equal(s.changes.size(), 0);

    doc.isDirty = true;
    await s.chat.openFile(file, 0, 0, 'line 7');
    assert.equal(s.changes.size(), 0, 'a file with changes not saved is not waited for');
  } finally { s.chat.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('the openFile message selects on a Claude Code or OpenCode conversation only; a file the text editor cannot show, or one not there, opens as before', async () => {
  const root = tmp();
  const file = path.join(root, 'notes.txt');
  fs.writeFileSync(file, 'one\ntwo\n');
  for (const engine of ['claude', 'opencode', 'codex']) {
    const s = setup(root, engine);
    const calls = [];
    const open = s.chat.openFile.bind(s.chat);
    let done = null;
    s.chat.openFile = (...a) => { calls.push(a); done = open(...a); return done; };
    try {
      s.panel.fromPage({ type: 'ready' });
      s.panel.fromPage({ type: 'openFile', path: file, line: 0, col: 0, searchText: 'two' });
      await done;
      assert.deepEqual(calls.pop(), [file, 0, 0, engine !== 'codex' ? 'two' : '', 0]);
      const opened = s.vscode.rec.commands.filter((c) => c[0] === 'vscode.open');
      if (engine !== 'codex') {
        assert.deepEqual(sel(s.docs.get(file).editor), [1, 0, 1, 3], `${engine}: selected`);
        assert.equal(opened.length, 0);
      } else {
        assert.equal(s.shown.length, 0, `${engine}: opened as before`);
        assert.equal(opened.length, 1);
      }
      if (engine !== 'claude') continue;
      s.refuseNext(true);
      await s.chat.openFile(file, 0, 0, 'two');
      assert.equal(s.vscode.rec.commands.filter((c) => c[0] === 'vscode.open').length, 1, 'the text editor cannot show it: opened as any other file');
      assert.deepEqual(s.vscode.rec.commands.filter((c) => c[0] === 'vscode.open')[0][2], { preview: true });
      s.refuseNext(false);
      const warned = s.vscode.rec.warnings.length;
      const shownBefore = s.shown.length;
      await s.chat.openFile(path.join(root, 'gone.txt'), 0, 0, 'two');
      assert.deepEqual(s.vscode.rec.warnings.slice(warned).map((w) => w[0]), ['Couldn’t find gone.txt. It may have been moved or deleted.'], 'not there: the warning as before');
      assert.equal(s.shown.length, shownBefore, 'and nothing opened');
    } finally { s.chat.dispose(); }
  }
  fs.rmSync(root, { recursive: true, force: true });
});
