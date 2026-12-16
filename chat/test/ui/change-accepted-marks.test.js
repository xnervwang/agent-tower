// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mark a change keeps once it is accepted in the diff of a Claude Code request, as Claude Code's new look marks
 * one (src/ui/change-bars.js): a green line down the left of its lines, and a green check in the gutter of the line its
 * bar was under, "Accepted" when hovered, with "Accepted · N lines removed" after the line of one that only removed
 * lines. The marks of the changes left to decide stay as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const R = require('../../src/ui/diff-review');
const { createChangeBars } = require('../../src/ui/change-bars');
const { ChatPanel, decideChange } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = () => new Promise((r) => setTimeout(r, 30));
const BEFORE = 'a\nb\nc\nd\ne\nf\ng\n';
const AFTER = 'a\nB\nc\nd\ne\nF1\nF2\ng\nh\n';
const SCHEME = 'agenttowerchat-diff';

/* The fake VS Code with editors that keep the decorations of each type they were last given. */
function withEditors(vscode) {
  class Range { constructor(a, b, c, d) { Object.assign(this, { startLine: a, startCharacter: b, endLine: c, endCharacter: d }); } }
  const types = [];
  const editor = { document: null, selection: { active: { line: 0 } }, shown: new Map(), setDecorations(type, list) { this.shown.set(type, list); } };
  Object.assign(vscode, {
    Range,
    CommentMode: { Preview: 1 },
    CommentThreadState: { Resolved: 1 },
    CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    comments: { createCommentController: () => ({ createCommentThread: (uri, range, comments) => ({ uri, range, comments, dispose() { this.disposed = true; } }), dispose() {} }) },
  });
  Object.assign(vscode.window, {
    visibleTextEditors: [editor],
    activeTextEditor: editor,
    setStatusBarMessage: () => ({ dispose() {} }),
    createTextEditorDecorationType: (opts) => { const t = { opts, disposed: false, dispose() { t.disposed = true; } }; types.push(t); return t; },
  });
  const typeOf = (pick) => types.find((t) => pick(t.opts)) || null;
  const marks = {
    /* The changes left to decide: the modified-lines bar. */
    left: () => typeOf((o) => o.borderColor && o.borderColor.id === 'editorGutter.modifiedBackground'),
    line: () => typeOf((o) => o.borderColor && o.borderColor.id === 'editorGutter.addedBackground'),
    check: () => typeOf((o) => !!o.dark && !!o.light),
  };
  const lines = (type) => (type && editor.shown.has(type) ? editor.shown.get(type).map((r) => [r.startLine, r.endLine]) : null);
  const checks = (type) => (type && editor.shown.has(type) ? editor.shown.get(type).map((d) => [d.range.startLine, d.hoverMessage, d.renderOptions ? d.renderOptions.after.contentText : '']) : null);
  return { types, editor, marks, lines, checks };
}

const svgOf = (uri) => Buffer.from(String(uri.path).replace(/^image\/svg\+xml;base64,/, ''), 'base64').toString('utf8');

test('an accepted change keeps a green line down its lines and a check that says Accepted; the others keep their bars', () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const uri = Uri.from({ scheme: SCHEME, path: '/r1/after/notes.txt' });
  ui.editor.document = { uri };
  const review = R.createReview(BEFORE, AFTER);
  const bars = createChangeBars(vscode, { reviews: () => [{ uri, review }], scheme: SCHEME });
  try {
    bars.refresh();
    assert.equal(ui.types.length, 1, 'no change accepted yet: only the bars\' mark is made');
    assert.deepEqual(ui.lines(ui.marks.left()), [[1, 1], [5, 6], [8, 8]]);
    const [first, second] = review.left();
    review.accept(second.key);
    bars.refresh();
    const line = ui.marks.line();
    const check = ui.marks.check();
    assert.ok(line && check, 'the accepted marks\' types are made once a change is accepted');
    assert.deepEqual({ ...line.opts, borderColor: line.opts.borderColor.id }, { isWholeLine: true, borderWidth: '0 0 0 2px', borderStyle: 'solid', borderColor: 'editorGutter.addedBackground' });
    assert.deepEqual([check.opts.isWholeLine, check.opts.after.margin, check.opts.after.fontStyle, check.opts.after.color.id], [true, '0 0 0 3ch', 'italic', 'editor.foreground']);
    assert.match(svgOf(check.opts.dark.gutterIconPath), /stroke="#5fb983"/);
    assert.match(svgOf(check.opts.light.gutterIconPath), /stroke="#217a48"/);
    assert.equal(check.opts.dark.gutterIconPath.scheme, 'data');
    assert.deepEqual(ui.lines(line), [[5, 6]], 'the line runs down the accepted change\'s two lines');
    assert.deepEqual(ui.checks(check), [[6, 'Accepted', '']], 'the check on its last line');
    assert.deepEqual(ui.lines(ui.marks.left()), [[1, 1], [8, 8]], 'the changes left keep their bars');
    /* Rejecting another change leaves the accepted one marked where it is, and accepting the last marks that one too. */
    review.rejectChange(first.key);
    review.accept(review.left().find((c) => c.added[0] === 'h').key);
    bars.refresh();
    assert.deepEqual(ui.lines(line), [[5, 6], [8, 8]]);
    assert.deepEqual(ui.checks(check), [[6, 'Accepted', ''], [8, 'Accepted', '']]);
    assert.deepEqual(ui.lines(ui.marks.left()), []);
    assert.equal(ui.types.length, 3, 'the types are made once');
  } finally { bars.dispose(); }
  assert.ok(ui.types.every((t) => t.disposed), 'disposing the bars disposes the marks');
});

test('an accepted change of lines only removed: its check on the line before them, saying how many', () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const uri = Uri.from({ scheme: SCHEME, path: '/r2/after/list.txt' });
  ui.editor.document = { uri };
  const review = R.createReview('a\nb\nc\nd\ne\nf\n', 'a\nd\ne\n');
  const bars = createChangeBars(vscode, { reviews: () => [{ uri, review }], scheme: SCHEME });
  try {
    const [two, one] = review.left();
    assert.deepEqual([two.removed, one.removed], [['b', 'c'], ['f']]);
    review.accept(two.key);
    review.accept(one.key);
    bars.refresh();
    assert.deepEqual(ui.lines(ui.marks.line()), [], 'no line down lines that are not there');
    assert.deepEqual(ui.checks(ui.marks.check()), [[0, 'Accepted', 'Accepted · 2 lines removed'], [2, 'Accepted', 'Accepted · 1 line removed']]);
  } finally { bars.dispose(); }
});

test('once the request is answered its diff keeps no marks, and other editors are left alone', () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const uri = Uri.from({ scheme: SCHEME, path: '/r3/after/notes.txt' });
  const other = { document: { uri: Uri.file('/w/other.txt') }, shown: new Map(), setDecorations(type, list) { this.shown.set(type, list); } };
  vscode.window.visibleTextEditors = [ui.editor, other];
  ui.editor.document = { uri };
  let list = [{ uri, review: R.createReview(BEFORE, AFTER) }];
  const bars = createChangeBars(vscode, { reviews: () => list, scheme: SCHEME });
  try {
    list[0].review.accept(list[0].review.left()[0].key);
    bars.refresh();
    assert.deepEqual(ui.checks(ui.marks.check()), [[1, 'Accepted', '']]);
    list = [];
    bars.refresh();
    assert.deepEqual([ui.lines(ui.marks.line()), ui.checks(ui.marks.check()), ui.lines(ui.marks.left())], [[], [], []]);
    assert.equal(other.shown.size, 0, 'an editor of a file of its own is not given the marks');
  } finally { bars.dispose(); }
});

test('accepting a change from its bar in a Claude Code request\'s diff marks it there', async () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/notes.txt', diff: { path: '/w/notes.txt', before: BEFORE, after: AFTER } } });
    await settle();
    const uri = vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').pop()[2];
    ui.editor.document = { uri };
    ui.editor.selection = { active: { line: 6 } };
    assert.equal(decideChange(null, true), '');
    assert.deepEqual(ui.lines(ui.marks.line()), [[5, 6]]);
    assert.deepEqual(ui.checks(ui.marks.check()), [[6, 'Accepted', '']]);
    assert.deepEqual(ui.lines(ui.marks.left()), [[1, 1], [8, 8]]);
  } finally { chat.dispose(); }
});
