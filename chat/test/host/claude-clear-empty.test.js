// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-clear.js, /clear with words on a Claude Code page in a conversation with no reply yet: the
 * old one is named after the words all the same, and the new page says only that they were not sent, as the Claude
 * Code panel does; with a reply it also says the old one is named after them. And repliedOn, which tells the two apart
 * from the views of the conversation's pages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createClaudeClear, repliedOn, ANSWER, NOTE, NOTE_EMPTY } = require('../../src/host/claude-clear');

const ROOT = path.join(__dirname, '..', '..');
const conversation = () => ({ id: 'conv-71', cwd: '/w/project', options: () => [] });
const tab = () => ({ viewColumn: 1, dispose() {} });

function setup(replied) {
  const calls = [];
  const vscode = { window: { showWarningMessage: async () => ANSWER } };
  const c = createClaudeClear({ vscode, snapshot: () => ({ activity: 'stopped' }),
    create: async (o) => { calls.push(['create', o.where]); return 'conv-72'; },
    rename: async (id, t) => { calls.push(['rename', id, t]); },
    noteOn: (id, t) => { calls.push(['note', id, t]); },
    ...(replied === undefined ? {} : { replied: (id) => { calls.push(['replied', id]); return replied(id); } }) });
  return { c, calls };
}

test('the two lines are the Claude Code panel\'s', () => {
  assert.equal(NOTE, 'The text after /clear wasn’t sent. It’s now the name of the earlier session in Session history.');
  assert.equal(NOTE_EMPTY, 'The text after /clear wasn’t sent.');
});

test('with no reply yet the old conversation is named after the words all the same, and the new page says only that they were not sent', async () => {
  const s = setup(() => false);
  assert.equal(await s.c.clear(conversation(), tab(), ' hello there  '), true);
  assert.deepEqual(s.calls, [['replied', 'conv-71'], ['rename', 'conv-71', 'hello there'], ['create', 'tab'], ['note', 'conv-72', NOTE_EMPTY]]);
});

test('with a reply the new page also says the old one is named after the words', async () => {
  const s = setup(() => true);
  assert.equal(await s.c.clear(conversation(), tab(), 'hello there'), true);
  assert.deepEqual(s.calls, [['replied', 'conv-71'], ['rename', 'conv-71', 'hello there'], ['create', 'tab'], ['note', 'conv-72', NOTE]]);
});

test('without words whether it had a reply is not asked, and nothing is named or said', async () => {
  const s = setup(() => false);
  assert.equal(await s.c.clear(conversation(), tab(), '   '), true);
  assert.deepEqual(s.calls, [['create', 'tab']]);
});

test('without `replied`, or when it fails, the conversation is taken as one with a reply', async () => {
  let s = setup();
  await s.c.clear(conversation(), tab(), 'hello there');
  assert.deepEqual(s.calls.at(-1), ['note', 'conv-72', NOTE]);
  s = setup(() => { throw new Error('gone'); });
  await s.c.clear(conversation(), tab(), 'hello there');
  assert.deepEqual(s.calls.at(-1), ['note', 'conv-72', NOTE]);
});

test('repliedOn: a page with earlier turns to load, or an item of the agent\'s own, has had a reply; the user\'s messages and notices alone have not', () => {
  assert.equal(repliedOn([]), false, 'no page');
  assert.equal(repliedOn([{ items: [] }]), false, 'an empty page');
  assert.equal(repliedOn([{ items: [{ kind: 'user', text: 'hi' }, { kind: 'notice', text: 'x' }, { kind: 'error', text: 'y' }, { kind: 'aside', text: 'z' }] }]), false,
    'a message of the user\'s with no reply, a notice, an error and an aside');
  for (const kind of ['text', 'tool', 'reasoning', 'subagent', 'compaction']) {
    assert.equal(repliedOn([{ items: [{ kind: 'user', text: 'hi' }, { kind }] }]), true, kind);
  }
  assert.equal(repliedOn([{ items: [], earlier: { before: 'u-1' } }]), true, 'earlier turns to load');
  assert.equal(repliedOn([null, { items: [] }, { items: [{ kind: 'text', text: 'Done.' }] }]), true, 'one page of several');
  assert.equal(repliedOn([{}]), false, 'a view with no items yet');
});

test('the extension tells Clear session whether the conversation has had a reply, from the views of its pages here', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /const \{ createClaudeClear, repliedOn \} = require\('\.\/src\/host\/claude-clear'\);/);
  assert.match(index, /replied: \(id\) => repliedOn\(pagesOf\(id\)\.map\(\(c\) => c\.state\)\) \}\);/);
});
