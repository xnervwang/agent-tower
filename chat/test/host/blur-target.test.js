// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Tests for where Back to the Editor goes (src/host/blur-target.js). */

const test = require('node:test');
const assert = require('node:assert/strict');
const { blurTarget } = require('../../src/host/blur-target');

const file = (p) => ({ scheme: 'file', fsPath: p, path: p });
const editor = (p, viewColumn = 1) => ({ document: { uri: file(p) }, viewColumn });
const tab = (p, viewColumn) => ({ input: { uri: file(p) }, group: { viewColumn }, file: true });
const isFileTab = (t) => !!t.file;

test('Back to the Editor goes to the file editor last used, else one shown', () => {
  const last = editor('/w/a.js', 2);
  assert.equal(blurTarget({ last, visible: [editor('/w/b.js')] }).editor, last);
  const shown = editor('/w/b.js', 1);
  assert.equal(blurTarget({ last: { document: { uri: { scheme: 'untitled' } } }, visible: [shown] }).editor, shown, 'not an untitled one');
});

test('with no file editor shown, a file tab, the one in front of a group first; with none, the first editor group', () => {
  const chat = { input: {}, group: { viewColumn: 1 } };
  const groups = [{ activeTab: chat, tabs: [chat, tab('/w/old.js', 1)] }, { activeTab: tab('/w/front.js', 2), tabs: [tab('/w/front.js', 2)] }];
  assert.deepEqual(blurTarget({ groups, isFileTab }), { uri: file('/w/front.js'), viewColumn: 2 });
  assert.deepEqual(blurTarget({ groups: [{ activeTab: chat, tabs: [chat, tab('/w/old.js', 1)] }], isFileTab }), { uri: file('/w/old.js'), viewColumn: 1 });
  assert.equal(blurTarget({ groups: [{ activeTab: chat, tabs: [chat] }], isFileTab }), null, 'only the chat tab: the first editor group');
  assert.equal(blurTarget(), null);
});
