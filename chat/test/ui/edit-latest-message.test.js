// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which message offers Edit message when the latest is not one you typed: only the latest message can be edited, as on
 * Codex's panel, and a message another conversation sent, one a supervisor passed on and one a wake-up began are
 * messages of the conversation like yours. So with one of them latest, it offers Edit message and none of yours does:
 * editing yours would take that later message back too. A message withdrawn or not sent counts for none. The same on
 * every agent's page that can edit a message (media/chat.js showRewind).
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
const SHOW_ALL = () => slice('  /* The idle state and caps the user messages\' buttons were last set for', '\n  /* What Rewind to here does');

/* A page with user messages `items`, each drawn and its buttons shown by the page's showRewind; `status` is the
   conversation's, `newLook` the Claude Code panel's new look of a Claude Code or OpenCode page. */
function page(items, { status = 'idle', newLook = false } = {}) {
  const userEntries = [];
  const head = { status };
  const caps = { editMessage: true, rewind: true, forkFrom: true };
  const showRewind = new Function('head', 'NEW_LOOK', 'caps', 'userEntries', 'msgMenuRows', 'rewindTitle',
    `${SHOW}\nreturn showRewind;`)(head, newLook, caps, userEntries, () => [], () => 'Rewind to here');
  for (const item of items) {
    const entry = { el: el('div', 'msg user'), rewindBtn: el('button', 'rewind'), forkBtn: el('button', 'fork'), menuBtn: el('button', 'fork msg-actions') };
    entry.editBtn = el('button', 'fork edit-msg');
    entry.editBtn.hidden = true;
    entry.item = { kind: 'user', ...item };
    userEntries.push(entry);
  }
  for (const entry of userEntries) showRewind(entry);
  return userEntries.map((e) => !e.editBtn.hidden);
}

const MINE = { text: 'Survey the project please' };
const LATER = { text: 'Add the notes file' };

test('a message another conversation sent, latest, offers Edit message and yours before it does not', () => {
  const peer = { text: 'Your review is ready', sender: { sessionId: 'sess-peer', title: 'Reviewer' } };
  assert.deepEqual(page([MINE, peer]), [false, true]);
  assert.deepEqual(page([MINE, peer], { newLook: true }), [false, true], 'the same on a page with the new look');
});

test('a message a supervisor passed on, latest, offers Edit message and yours before it does not', () => {
  assert.deepEqual(page([MINE, { text: 'Run the checks again', supervisor: { name: 'Supervisor' } }]), [false, true]);
});

test('a message a wake-up began, latest, offers Edit message and yours before it does not', () => {
  assert.deepEqual(page([MINE, { text: 'Check the build', wakeup: { id: 'w1' } }]), [false, true]);
});

test('a view drawn again whole with as many messages leaves Edit message on the latest alone', () => {
  const userEntries = [];
  const head = { status: 'idle' };
  const caps = { editMessage: true, rewind: true, forkFrom: true };
  const { showRewind, showRewinds } = new Function('head', 'NEW_LOOK', 'caps', 'userEntries', 'msgMenuRows', 'rewindTitle', 'msgMenu', 'menuActs', 'closeMsgMenu',
    `${SHOW}\n${SHOW_ALL()}\nreturn { showRewind, showRewinds };`)(head, false, caps, userEntries, () => [], () => 'Rewind to here', null, () => '', () => {});
  /* Each row's buttons are set as it is drawn (fill), then the whole view's once its head comes (applyHead). */
  const draw = (items) => {
    userEntries.length = 0;
    for (const item of items) {
      const entry = { el: el('div', 'msg user'), editBtn: el('button', 'fork edit-msg') };
      entry.editBtn.hidden = true;
      entry.item = { kind: 'user', ...item };
      userEntries.push(entry);
      showRewind(entry);
    }
    showRewinds();
    return userEntries.map((e) => !e.editBtn.hidden);
  };
  assert.deepEqual(draw([MINE, LATER]), [false, true]);
  assert.deepEqual(draw([MINE, LATER]), [false, true], 'drawn again: the first row, the latest as it was drawn, offers none');
});

test('your latest message offers it as before, none while a turn runs, and one withdrawn counts for none', () => {
  assert.deepEqual(page([MINE, LATER]), [false, true]);
  assert.deepEqual(page([MINE, LATER], { status: 'running' }), [false, false]);
  assert.deepEqual(page([MINE, { ...LATER, hidden: true }]), [true, false], 'a withdrawn message is not the latest');
});
