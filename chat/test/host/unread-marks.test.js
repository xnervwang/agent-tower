// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Mark as Unread on a chat tab or page: which conversations it marks, and when the mark goes. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createUnreadMarks, chosen } = require('../../src/host/unread-marks');

const A = 'ses_unreadmarks00000000000a';
const B = 'ses_unreadmarks00000000000b';
const C = 'ses_unreadmarks00000000000c';

test('a mark on a tab behind lasts until that tab comes to the front', () => {
  let front = A;
  const m = createUnreadMarks({ front: () => front });
  const fired = [];
  m.onDidChange((e) => fired.push(e.sessionId));
  assert.strictEqual(m.mark(B), true);
  assert.strictEqual(m.has(B), true);
  assert.deepStrictEqual(fired, [B]);
  m.tabsChanged();
  assert.strictEqual(m.has(B), true, 'another tab changing leaves it marked');
  front = B;
  m.tabsChanged();
  assert.strictEqual(m.has(B), false, 'seen once its tab is in front');
  assert.deepStrictEqual(fired, [B, B]);
});

test('a mark on the tab in front stays until another tab has been in front', () => {
  let front = A;
  const m = createUnreadMarks({ front: () => front });
  m.mark(A);
  m.tabsChanged();
  assert.strictEqual(m.has(A), true, 'its own tab changing, as its title gaining the envelope does, keeps it');
  front = B;
  m.tabsChanged();
  assert.strictEqual(m.has(A), true, 'still unread while another tab is in front');
  front = A;
  m.tabsChanged();
  assert.strictEqual(m.has(A), false, 'seen when it comes back');
});

test('marking again, forgetting a closed tab, and what is refused', () => {
  const m = createUnreadMarks({ front: () => { throw new Error('no tabs'); } });
  const fired = [];
  m.onDidChange((e) => fired.push(e.sessionId));
  assert.strictEqual(m.mark(''), false);
  assert.strictEqual(m.mark(undefined), false);
  m.mark(A);
  m.mark(A);
  assert.deepStrictEqual(fired, [A], 'one change for a conversation marked twice');
  m.forget(B);
  m.forget(A);
  assert.strictEqual(m.has(A), false);
  assert.deepStrictEqual(fired, [A, A], 'forgetting fires only for a marked one');
  m.dispose();
  m.mark(C);
  assert.deepStrictEqual(fired, [A, A], 'no listener after dispose');
});

test('the conversations a command acts on', () => {
  const of = (x) => (typeof x === 'string' ? x : x && x.uri ? x.uri : x === undefined ? A : '');
  assert.deepStrictEqual(chosen(undefined, undefined, of), [A], 'none given: the tab in front');
  assert.deepStrictEqual(chosen({ uri: B }, undefined, of), [B], 'the right-clicked tab');
  assert.deepStrictEqual(chosen({ uri: B }, [{ uri: B }, { uri: C }, { uri: 'other' }, { file: 1 }, null, { uri: C }], of), [B, C, 'other'],
    'every selected tab when the right-clicked one is among them, each once');
  assert.deepStrictEqual(chosen({ uri: B }, [{ uri: A }, { uri: C }], of), [B], 'only the right-clicked one when it is not selected');
  assert.deepStrictEqual(chosen({ uri: B }, { groupId: 1, editorIndex: 0 }, of), [B], 'a second argument that is not a list');
  assert.deepStrictEqual(chosen({ file: 1 }, [{ uri: B }], of), [], 'nothing for something that is not a chat tab');
});

test('clear() takes the mark away, as the session list marking the conversation read does, and says so once', () => {
  const marks = createUnreadMarks({ front: () => '' });
  const fired = [];
  marks.onDidChange((e) => fired.push(e.sessionId));
  marks.mark('a');
  marks.clear('a');
  marks.clear('a');
  assert.deepStrictEqual([marks.has('a'), fired], [false, ['a', 'a']]);
});

test('from a tab\'s menu VS Code passes the tab right-clicked and its place, not the selected tabs, so only that tab is marked; the docs say so', () => {
  const of = (x) => (typeof x === 'string' ? x : '');
  /* What VS Code 1.147 hands an extension's command in a tab's context menu: the tab's URI, then { groupId, editorIndex }. */
  assert.deepStrictEqual(chosen(A, { groupId: 1, editorIndex: 2 }, of), [A]);
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'organize-conversations.md'), 'utf8');
  assert.match(doc, /With several tabs selected, only the tab you right-click is marked, because VS Code tells extensions only which tab was right-clicked\./);
});
