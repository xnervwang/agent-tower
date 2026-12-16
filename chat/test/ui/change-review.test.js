// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for reviewing a Claude Code request's diff one change at a time, as Claude Code's own diff lets the user: the
 * changes and what their bars say (diff-review.js), rejecting one puts the file's lines back on the right side, an
 * allow then makes the change the right side shows (respond's input), the bars and marks (change-bars.js), Accept and
 * Reject Change at Cursor, and which diffs are reviewed at all.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const R = require('../../src/ui/diff-review');
const { ChatPanel, REVIEW_DIFFS_KEY, answerFromDiff, decideChange } = require('../../src/ui/chat-panel');
const { createChangeBars, CONTROLLER } = require('../../src/ui/change-bars');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const pkg = require('../../../package.json');
const settle = () => new Promise((r) => setTimeout(r, 30));

const BEFORE = 'a\nb\nc\nd\ne\nf\ng\n';
const AFTER = 'a\nB\nc\nd\ne\nF1\nF2\ng\nh\n';

test('the changes between the file and the proposal, with what each bar says and where it goes', () => {
  const list = R.changesOf(BEFORE, AFTER);
  assert.deepEqual(list.map((c) => [c.startLine, c.lineCount, c.removed, c.added]), [
    [1, 1, ['b'], ['B']],
    [5, 2, ['f'], ['F1', 'F2']],
    [8, 1, [], ['h']],
  ]);
  assert.deepEqual(list.map(R.labelOf), ['1 line changed', '2 lines in place of 1', '1 line added']);
  assert.equal(R.labelOf({ lineCount: 0, removed: ['x', 'y'] }), '2 lines removed');
  assert.equal(R.labelOf({ lineCount: 3, removed: ['x', 'y', 'z'] }), '3 lines changed');
  assert.deepEqual(list.map(R.barLineOf), [1, 6, 8], 'under the last line of each');
  assert.equal(R.barLineOf({ startLine: 4, lineCount: 0 }), 3, 'lines only removed: under the line before them');
  assert.equal(R.changeAt(list, 6), list[1]);
  assert.equal(R.changeAt(list, 3), null, 'no change at an unchanged line');
  assert.deepEqual(R.changesOf('x\r\ny\r\n', 'x\nY\n').map((c) => c.added), [['Y']], 'CRLF line ends read as LF');
});

test('rejecting a change puts the file\'s lines back, the others keep their keys, and an allow makes what is left', () => {
  const r = R.createReview(BEFORE, AFTER);
  const [b, f, h] = r.left();
  assert.equal(r.edited(), false);
  assert.equal(r.input('Edit'), null, 'nothing rejected: the request as it was asked');
  assert.equal(r.rejectChange(f.key), true);
  assert.equal(r.text, 'a\nB\nc\nd\ne\nf\ng\nh\n');
  assert.deepEqual(r.left().map((c) => c.key), [b.key, h.key], 'the other changes are the same ones');
  assert.equal(r.accept(b.key), true);
  assert.deepEqual(r.left().map((c) => c.key), [h.key], 'an accepted change is kept but has no bar');
  assert.equal(r.accept(b.key), false, 'decided already');
  assert.equal(r.done(), '');
  assert.equal(r.rejectChange(h.key), true);
  assert.match(r.done(), /^All reviewed\. To apply, choose Yes in the chat or Accept Proposed Changes\.$/);
  assert.deepEqual(r.input('Edit'), { old_string: BEFORE, new_string: 'a\nB\nc\nd\ne\nf\ng\n' });
  assert.deepEqual(r.input('Write'), { content: 'a\nB\nc\nd\ne\nf\ng\n' });
  assert.deepEqual(r.input('MultiEdit'), { edits: [{ old_string: BEFORE, new_string: 'a\nB\nc\nd\ne\nf\ng\n' }] });
  assert.equal(r.input('Bash'), null);
  const all = R.createReview('one\n', 'two\n');
  all.rejectChange(all.left()[0].key);
  assert.match(all.done(), /^All rejected\. To finish, choose No in the chat or Reject Proposed Changes\.$/);
});

test('a diff of more changes than are reviewed one at a time has none to decide', () => {
  const before = Array.from({ length: 2 * R.MOST_CHANGES + 4 }, (_, i) => `l${i}`).join('\n');
  const after = before.split('\n').map((l, i) => (i % 2 ? l : `${l}!`)).join('\n');
  const r = R.createReview(before, after);
  assert.equal(r.left(), null);
  assert.equal(r.accept('x'), false);
  assert.equal(r.done(), '');
});

/* The fake VS Code with what the bars, the marks and the cursor commands use. */
function withEditors(vscode) {
  class Range { constructor(a, b, c, d) { Object.assign(this, { startLine: a, startCharacter: b, endLine: c, endCharacter: d }); } }
  const threads = [];
  const decorations = [];
  const status = [];
  const editor = { document: null, selection: { active: { line: 0 } }, setDecorations(type, ranges) { decorations.push(ranges.map((x) => [x.startLine, x.endLine])); } };
  Object.assign(vscode, {
    Range,
    CommentMode: { Preview: 1 },
    CommentThreadState: { Resolved: 1 },
    CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    comments: {
      createCommentController(id, label) {
        return {
          id, label,
          createCommentThread(uri, range, comments) { const t = { uri, range, comments, disposed: false, dispose() { t.disposed = true; } }; threads.push(t); return t; },
          dispose() {},
        };
      },
    },
  });
  Object.assign(vscode.window, {
    visibleTextEditors: [editor],
    activeTextEditor: editor,
    setStatusBarMessage: (text) => { status.push(text); return { dispose() {} }; },
    createTextEditorDecorationType: () => ({ dispose() {} }),
  });
  return { threads, decorations, status, editor, live: () => threads.filter((t) => !t.disposed) };
}

function setup(engine) {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const responses = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: (...a) => { responses.push(a); } });
  panel.fromPage({ type: 'ready' });
  const right = () => vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').pop()[2];
  const doc = (uri) => vscode.rec.providers.get('agenttowerchat-diff').provideTextDocumentContent(uri);
  return { vscode, ui, panel, conversation, chat, responses, right, doc };
}
const REQUEST = { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/notes.txt', diff: { path: '/w/notes.txt', before: BEFORE, after: AFTER } };

test('a Claude Code edit\'s diff gets a bar under each change; rejecting one shows the file\'s lines and an allow makes what is left', async () => {
  const { vscode, ui, panel, conversation, chat, responses, right, doc } = setup('claude');
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: REQUEST });
    await settle();
    const uri = right();
    assert.deepEqual(vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === REVIEW_DIFFS_KEY).pop()[2], [uri.path]);
    assert.deepEqual(ui.live().map((t) => [t.range.startLine, t.comments[0].label, t.comments[0].author.name, t.canReply]),
      [[1, '1 line changed', 'Claude', false], [6, '2 lines in place of 1', 'Claude', false], [8, '1 line added', 'Claude', false]]);
    assert.deepEqual(ui.live().map((t) => [t.label, t.collapsibleState]),
      [['Accept or reject change 1 of 3', 1], ['Accept or reject change 2 of 3', 0], ['Accept or reject change 3 of 3', 0]], 'the first one open, the others folded');
    /* The bar's Reject this change hands over its thread. */
    ui.editor.document = { uri };
    const bar = ui.live()[1];
    assert.equal(decideChange(bar, false), '');
    assert.equal(doc(uri), 'a\nB\nc\nd\ne\nf\ng\nh\n', 'the right side shows the file\'s line again');
    assert.deepEqual(ui.live().map((t) => t.comments[0].label), ['1 line changed', '1 line added']);
    assert.deepEqual(ui.decorations.pop(), [[1, 1], [7, 7]], 'the marks follow the changes left');
    assert.deepEqual(ui.live().map((t) => [t.label, t.collapsibleState]), [['Accept or reject change 1 of 2', 1], ['Accept or reject change 2 of 2', 0]]);
    /* Accept Change at Cursor, on the first change's line: the next one opens. */
    ui.editor.selection = { active: { line: 1 } };
    assert.equal(decideChange(null, true), '');
    assert.deepEqual(ui.live().map((t) => [t.comments[0].label, t.label, t.collapsibleState]), [['1 line added', 'Accept or reject change 2 of 2', 1]],
      'numbered among the changes the right side has, the one accepted too');
    ui.editor.selection = { active: { line: 7 } };
    assert.equal(decideChange(null, true), '');
    assert.deepEqual(ui.live().length, 0, 'every change decided');
    assert.equal(ui.status.pop(), 'All reviewed. To apply, choose Yes in the chat or Accept Proposed Changes.');
    ui.editor.selection = { active: { line: 3 } };
    assert.equal(decideChange(null, true), 'No change at the cursor.');
    assert.equal(ui.status.pop(), 'No change at the cursor.');
    panel.fromPage({ type: 'permission', requestId: 'r1', decision: 'allowOnce' });
    await settle();
    assert.deepEqual(responses.pop(), ['r1', 'allowOnce', { input: { old_string: BEFORE, new_string: 'a\nB\nc\nd\ne\nf\ng\nh\n' } }]);
    const card = chat.state.items.find((it) => it.kind === 'permission' && it.requestId === 'r1');
    assert.deepEqual(card.change.rows.filter((r) => r.k !== ' ' && r.k !== '~').map((r) => `${r.k}${r.t}`), ['-b', '+B', '+h'], 'the request shows the change made, without the one rejected');
    conversation.emit({ type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' });
    await settle();
    assert.equal(ui.live().length, 0, 'an answered request leaves no bars');
    assert.deepEqual(vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === REVIEW_DIFFS_KEY).pop()[2], []);
  } finally { chat.dispose(); }
});

test('the title bar\'s allows pass what is left too, and an untouched diff passes nothing more', async () => {
  const { ui, panel, conversation, chat, responses, right } = setup('claude');
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: { ...REQUEST, tool: 'Write', kind: 'write' } });
    conversation.emit({ type: 'permission', requestId: 'r2', request: { ...REQUEST, requestId: 'r2' } });
    /* Only the first request's diff opens by itself (claude-diff-queue.test.js); the second's from its View diff. */
    panel.fromPage({ type: 'viewDiff', requestId: 'r2' });
    await settle();
    const r2 = right();
    assert.equal(answerFromDiff(r2, 'allowOnce'), true);
    await settle();
    assert.deepEqual(responses.pop(), ['r2', 'allowOnce'], 'nothing rejected: the request as asked');
    const r1 = { ...r2, path: r2.path.replace('/r2/', '/r1/'), toString() { return `agenttowerchat-diff:${this.path}`; } };
    ui.editor.document = { uri: r1 };
    ui.editor.selection = { active: { line: 8 } };
    assert.equal(decideChange(null, false), '');
    assert.equal(answerFromDiff(r1, 'allowSession'), true);
    await settle();
    assert.deepEqual(responses.pop(), ['r1', 'allowSession', { input: { content: 'a\nB\nc\nd\ne\nF1\nF2\ng\n' } }]);
  } finally { chat.dispose(); }
});

test('an OpenCode request\'s diff, whose agent takes no changed input, is not reviewed one change at a time', async () => {
  const { vscode, ui, conversation, panel, chat, responses } = setup('opencode');
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: REQUEST });
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    await settle();
    assert.equal(ui.live().length, 0);
    assert.equal(vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === REVIEW_DIFFS_KEY).length, 0);
    assert.equal(decideChange(null, true), 'Click in the right side of a proposed change first.');
    panel.fromPage({ type: 'permission', requestId: 'r1', decision: 'allowOnce' });
    await settle();
    assert.deepEqual(responses.pop(), ['r1', 'allowOnce']);
  } finally { chat.dispose(); }
});

test('the bars\' buttons, the context menu\'s two commands and the bars\' controller are declared as Claude Code\'s own are', () => {
  const c = pkg.contributes;
  const titled = Object.fromEntries(c.commands.map((x) => [x.command, x.title]));
  assert.equal(titled['agentTower.chat.acceptChangeAtCursor'], 'Accept Change at Cursor');
  assert.equal(titled['agentTower.chat.rejectChangeAtCursor'], 'Reject Change at Cursor');
  assert.equal(titled['agentTower.chat.acceptChange'], 'Accept this change');
  assert.equal(titled['agentTower.chat.rejectChange'], 'Reject this change');
  const inline = c.menus['comments/commentThread/title'].filter((m) => /Change$/.test(m.command));
  assert.deepEqual(inline.map((m) => [m.command, m.when, m.group]), [
    ['agentTower.chat.acceptChange', `commentController == ${CONTROLLER}`, 'inline@1'],
    ['agentTower.chat.rejectChange', `commentController == ${CONTROLLER}`, 'inline@2'],
  ]);
  const context = c.menus['editor/context'].filter((m) => /ChangeAtCursor$/.test(m.command));
  assert.equal(context.length, 2);
  for (const m of context) assert.equal(m.when, `resourceScheme =~ /^agenttowerchat-diff$/i && resourcePath in ${REVIEW_DIFFS_KEY}`);
  const palette = Object.fromEntries(c.menus.commandPalette.map((m) => [m.command, m.when]));
  assert.equal(palette['agentTower.chat.acceptChange'], 'false');
  assert.equal(palette['agentTower.chat.rejectChange'], 'false');
});

test('without VS Code\'s comments API the marks are drawn alone', () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  delete vscode.comments;
  const uri = Uri.from({ scheme: 'agenttowerchat-diff', path: '/r/after/x' });
  ui.editor.document = { uri };
  const review = R.createReview(BEFORE, AFTER);
  const bars = createChangeBars(vscode, { reviews: () => [{ uri, review }], scheme: 'agenttowerchat-diff' });
  bars.refresh();
  assert.deepEqual(ui.decorations.pop(), [[1, 1], [5, 6], [8, 8]]);
  assert.equal(bars.keyOf({ contextValue: 'change:5:1:F1\nF2' }), '5:1:F1\nF2');
  assert.equal(bars.keyOf({ contextValue: 'other' }), '');
  bars.dispose();
});
