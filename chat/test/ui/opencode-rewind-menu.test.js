// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Fork or rewind menu of a message on an OpenCode page (media/chat.js msgMenuRows), by what OpenCode's rewind takes
 * back (caps.rewindModes): OpenCode 2 takes back the files and the conversation, or the conversation alone, as its
 * own Revert and Revert (keep files) do, so the menu has Rewind to here and Rewind session to here, while a host that
 * offers both together only keeps Rewind to here alone. Claude Code's menu is as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const ROWS = slice('  function msgMenuRows(entry) {', '\n  /* What the menu of `entry` offers, as one string to compare. */');

/* The acts of the menu of each of `texts`, the first being the conversation's first message. */
function menus(agent, caps, texts, { status = 'idle' } = {}) {
  const head = { status };
  const userEntries = texts.map((text) => ({ item: { kind: 'user', text } }));
  const msgMenuRows = new Function('AGENT', 'NEW_LOOK', 'caps', 'head', 'userEntries', 'C', 'agentMap', 'rewindTitle', 'hook',
    `${ROWS}\nreturn msgMenuRows;`)(agent, true, caps, head, userEntries, { holdsWork: () => false }, new Map(), () => 'title', pageHook({ AGENT: agent }));
  return userEntries.map((e) => msgMenuRows(e).filter((r) => r.act).map((r) => `${r.act}: ${r.label}`));
}
const OPENCODE = { rewind: true, forkFrom: true, codeRewind: '', rewindModes: ['both', 'conversation'] };

test('an OpenCode page offers Rewind to here and then Rewind session to here, as OpenCode lists Revert and then Revert (keep files)', () => {
  const [first, later] = menus('OpenCode', OPENCODE, ['first', 'later']);
  assert.deepEqual(later, ['fork: Fork session from here', 'rewind: Rewind to here', 'rewind-session: Rewind session to here']);
  assert.deepEqual(first, ['fork: Fork session from here', 'rewind: Rewind to here'], 'before the first message there is no conversation to keep');
});

test('while a turn runs an OpenCode message offers the fork alone', () => {
  assert.deepEqual(menus('OpenCode', OPENCODE, ['first', 'later'], { status: 'running' })[1], ['fork: Fork session from here']);
});

test('a host whose OpenCode takes back both together only has Rewind to here', () => {
  assert.deepEqual(menus('OpenCode', { ...OPENCODE, rewindModes: ['both'] }, ['first', 'later'])[1], ['fork: Fork session from here', 'rewind: Rewind to here']);
});

test("Claude Code's menu has no Rewind to here: its rewinds are the code alone, its fork, and the conversation alone", () => {
  const caps = { rewind: true, forkFrom: true, codeRewind: 'menu', rewindModes: ['both', 'conversation', 'code'] };
  assert.deepEqual(menus('Claude Code', caps, ['first', 'later'])[1], ['fork: Fork session from here', 'rewind-code: Rewind code to here',
    'fork-code: Fork session and rewind code', 'rewind-session: Rewind session to here']);
});
