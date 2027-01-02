// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title a new conversation shows before its agent names it. OpenCode names a conversation itself, with a short
 * title from a model, and until then or when that fails its own interface shows a placeholder, never the message; so an
 * OpenCode conversation stands in with its first message cut to a title's width, and takes OpenCode's title once OpenCode
 * gives one. The other agents keep the first line of the first message, as their own panels show it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { createSessionSource } = require('../../src/host/session-source');
const titles = require('../../src/host/title-record');
const { width } = require('../../src/shared/text-width');

const ID = 'ses_0a1b2c3d4e5f6a7b8c9d0e1f2a';
/* A first message as people write them: mixed Chinese and English, a second line, a code block. */
const LONG = '请帮我看一下这个登录接口为什么在用户名里带空格时会返回 500，I think the trim happens too late in the handler\n'
  + '```js\nfunction login(name, pass) {\n  return db.find(name).check(pass);\n}\n```\nAlso check the error message wording.';
const FIRST_LINE = LONG.split('\n')[0];

function conversation(engine) {
  const listeners = new Set();
  return {
    engine,
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() { return Promise.resolve(); },
    abort() {},
    dispose() {},
  };
}

async function opened(engine, info = {}) {
  let conv = null;
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w/p', status: 'idle', ...info }),
    makeConversation: async () => { conv = conversation(engine); return conv; },
    isLooking: () => false,
    now: () => 5000,
  });
  await manager.open(ID);
  return { manager, conv };
}

/* A stand-in is one line no wider than a title may be, cut at the end with an ellipsis, from the start of `words`. */
function assertStandIn(title, words) {
  assert.ok(!/\n/.test(title), `one line: ${JSON.stringify(title)}`);
  assert.ok(width(title) <= titles.MAX_WIDTH, `at most ${titles.MAX_WIDTH} wide, not ${width(title)}: ${JSON.stringify(title)}`);
  assert.ok(title.endsWith('\u2026'), `cut with an ellipsis: ${JSON.stringify(title)}`);
  assert.ok(words.replace(/\s+/g, ' ').startsWith(title.slice(0, -1).trimEnd()), `the start of the message: ${JSON.stringify(title)}`);
}

test('an OpenCode conversation OpenCode has not named stands in with its first message cut to a title\'s width, not the whole line', async () => {
  const { manager, conv } = await opened('opencode');
  conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  const s = manager.snapshot(ID);
  assert.notEqual(s.title, FIRST_LINE, 'not the first line as it is');
  assertStandIn(s.title, FIRST_LINE);
  assert.equal(s.named, true, 'the tab and the list show it in place of New conversation');
});

test('the stand-in passes over a first line that is only a code fence or empty', async () => {
  const { manager, conv } = await opened('opencode');
  conv.fire({ type: 'userMessage', text: '\n```\nnpm test -- --grep "login trims the name" and tell me why it fails twice\n```', at: 100 });
  const t = manager.snapshot(ID).title;
  assert.ok(!t.startsWith('```'), `no fence for a title: ${JSON.stringify(t)}`);
  assert.ok(t.startsWith('npm test'), `the first line with words: ${JSON.stringify(t)}`);
  assertStandIn(t, 'npm test -- --grep "login trims the name" and tell me why it fails twice');
});

test('a first message no wider than a title stands in whole', async () => {
  const { manager, conv } = await opened('opencode');
  conv.fire({ type: 'userMessage', text: 'Fix the login  bug\nmore words here', at: 100 });
  assert.equal(manager.snapshot(ID).title, 'Fix the login bug');
});

test('OpenCode\'s own title replaces the stand-in, from the conversation or from a later list', async () => {
  const a = await opened('opencode');
  a.conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  a.conv.fire({ type: 'title', title: '登录接口空格返回 500' });
  assert.equal(a.manager.snapshot(ID).title, '登录接口空格返回 500');

  const b = await opened('opencode');
  b.conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  b.manager.update([{ id: ID, title: 'Login trims too late' }]);
  assert.equal(b.manager.snapshot(ID).title, 'Login trims too late');
});

test('a title the conversation has already, a rename of the user\'s among them, is not replaced by its next message', async () => {
  const { manager, conv } = await opened('opencode', { title: 'My own name for it' });
  conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  assert.equal(manager.snapshot(ID).title, 'My own name for it');
  conv.fire({ type: 'title', title: 'Renamed again' });
  conv.fire({ type: 'userMessage', text: 'Another long message that should never become the title of this conversation', at: 200 });
  assert.equal(manager.snapshot(ID).title, 'Renamed again');
});

test('a Claude Code conversation keeps the first line of its first message until Claude Code names it, as its own panel does', async () => {
  const { manager, conv } = await opened('claude');
  conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  assert.equal(manager.snapshot(ID).title, FIRST_LINE.slice(0, 80));
});

test('the list row of an open OpenCode conversation OpenCode has not named shows the stand-in, not the whole first line', async () => {
  const { manager, conv } = await opened('opencode');
  conv.fire({ type: 'userMessage', text: LONG, at: 100 });
  const record = { id: ID, title: '', cwd: '/w/p', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, lastTurnAt: 100, viewedAt: 0,
    archivedAt: 0, busy: false, cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, model: '', outcome: '' };
  const source = createSessionSource({
    index: { list: async () => [record], all: async () => [record], stamp: async () => 's1', invalidate: () => {} },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: { has: (id) => id === ID, snapshot: (id) => manager.snapshot(id) },
    ours: () => false, holder: () => null, otherWindows: async () => [],
    now: () => 5000, setInterval: () => 0, clearInterval: () => {},
  });
  const [row] = (await source.listSessions({ folders: ['/w/p'] })).sessions;
  assert.notEqual(row.title, FIRST_LINE);
  assertStandIn(row.title, FIRST_LINE);
});
