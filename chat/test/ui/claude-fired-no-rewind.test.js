// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled prompt on a Claude Code page has no Fork or rewind, as the Claude Code panel draws none on a fired
 * prompt's box and its /rewind list leaves such prompts out: its menu offers nothing, so the button under the pointer
 * stays hidden, whether the prompt came with its words or not and whether a turn runs. A message you typed, one another
 * conversation sent and one a supervisor passed on keep the button, and on the Codex and OpenCode pages a wake-up keeps
 * its buttons (media/chat.js msgMenuRows, showRewind).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { el } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const SHOW = slice('  function showRewind(entry) {', '\n  /* The box in which Edit message changes the message');
const ROWS = slice('  function msgMenuRows(entry) {', '\n  /* What the menu of `entry` offers, as one string to compare. */');

/* The menu buttons of user messages `items` on the page of `agent`, drawn and shown by the page's showRewind:
   for each, whether its Fork or rewind shows, the acts its menu offers, and Rewind to here and Fork from here. */
function page(agent, items, { status = 'idle' } = {}) {
  const head = { status };
  const caps = agent === 'Codex'
    ? { rewind: true, forkFrom: true, rewindModes: ['conversation'] }
    : { rewind: true, forkFrom: true, codeRewind: agent === 'Claude Code' ? 'menu' : undefined, rewindModes: agent === 'Claude Code' ? ['conversation', 'code'] : ['code'] };
  const userEntries = [];
  const C = { holdsWork: () => false };
  const { showRewind, msgMenuRows } = new Function('AGENT', 'NEW_LOOK', 'caps', 'head', 'userEntries', 'C', 'agentMap', 'rewindTitle',
    `${ROWS}\n${SHOW}\nreturn { showRewind, msgMenuRows };`)(agent, agent !== 'Codex', caps, head, userEntries, C, new Map(), () => 'Rewind to here');
  for (const item of items) {
    const entry = { el: el('div', 'msg user'), rewindBtn: el('button', 'rewind'), forkBtn: el('button', 'fork'), menuBtn: el('button', 'fork msg-actions') };
    for (const b of [entry.rewindBtn, entry.forkBtn, entry.menuBtn]) b.hidden = true;
    entry.item = { kind: 'user', ...item };
    userEntries.push(entry);
  }
  for (const entry of userEntries) showRewind(entry);
  return userEntries.map((e) => ({ menu: !e.menuBtn.hidden, acts: msgMenuRows(e).filter((r) => r.act).map((r) => r.act), rewind: !e.rewindBtn.hidden, fork: !e.forkBtn.hidden }));
}

const MINE = { text: 'Survey the project please' };
const FIRED = { text: 'Post the count of passing tests.', wakeup: true, fired: 'Scheduled task started' };
const BARE = { text: '', wakeup: true, fired: 'Loop woke up' };
const PEER = { text: 'Your review is ready', sender: { sessionId: 'sess-peer-1', title: 'Reviewer' }, origin: 'peer' };
const SUP = { text: 'Run the checks again', supervisor: { name: 'Supervisor' } };

test('on a Claude Code page a scheduled prompt has no Fork or rewind, its menu offering nothing', () => {
  const [mine, fired, bare] = page('Claude Code', [MINE, FIRED, BARE]);
  assert.equal(mine.menu, true, 'a message you typed keeps it');
  assert.deepEqual([fired.menu, fired.acts], [false, []], 'a prompt that fired with its words: no button, no menu');
  assert.deepEqual([bare.menu, bare.acts], [false, []], 'one the program fired without giving its words: none either');
});

test('while a turn runs a Claude Code page\'s scheduled prompt has none either, and a message you typed keeps it', () => {
  const [mine, fired] = page('Claude Code', [MINE, FIRED], { status: 'running' });
  assert.equal(mine.menu, true);
  assert.deepEqual([fired.menu, fired.acts], [false, []]);
});

test('another conversation\'s message and a supervisor\'s on a Claude Code page keep their Fork or rewind', () => {
  const [, peer, sup] = page('Claude Code', [MINE, PEER, SUP]);
  assert.equal(peer.menu, true, 'a message another conversation sent');
  assert.equal(sup.menu, true, 'a message a supervisor passed on');
});

test('the Codex and OpenCode pages show a wake-up\'s buttons', () => {
  const [, codex] = page('Codex', [MINE, { text: 'Check the build', wakeup: true }]);
  assert.deepEqual([codex.rewind, codex.fork], [true, true], 'a Codex page: Rewind to here and Fork from here');
  const [, open] = page('OpenCode', [MINE, { text: 'Check the build', wakeup: true }]);
  assert.equal(open.menu, true, 'an OpenCode page: its Fork or rewind');
});
