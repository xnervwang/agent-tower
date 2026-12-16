// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for which of your messages on a Codex page offer Edit message, and how the message that carries out a plan is
 * drawn, as on Codex's own panel. That panel offers Edit message on the message of the latest turn alone while no turn
 * runs (earlier ones only under a switch its server turns on), whatever the message says. "Please implement the plan."
 * is drawn as written and can be edited: Codex's panel sends those words from its message box with a line break at the
 * end, and its check for them wants the bare words, so it never puts "Yes, implement this plan" in their place. Only a
 * plan changed before it went ("PLEASE IMPLEMENT THIS PLAN:" and the plan) shows "Yes, implement this plan" there and
 * offers no Edit message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../media/codex-messages.js');
const P = require('../../media/chat.js');
const { el, icon } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = ['chat.css', 'codex-messages.css'].map((f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8')).join('\n');

/* chat.js's showRewind, which shows a user message's Rewind, Fork from here and Edit message, as the page has it. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const SHOW = slice('  function showRewind(entry) {', '\n  /* The box in which Edit message changes the message');

/* The classes a style sheet rule needs on a user message (.msg.user...) to hide its Edit message. */
const HIDERS = [...CSS.matchAll(/([^{}]*\.msg\.user((?:\.[\w-]+)*)\s+\.edit-msg\s*)\{([^}]*)\}/g)]
  .filter((m) => /display:\s*none/.test(m[3]))
  .map((m) => m[2].split('.').filter(Boolean));
/* Whether the page shows `entry`'s Edit message: the button is not hidden and no rule of the page's hides it. */
const offersEdit = (entry) => !entry.editBtn.hidden && !HIDERS.some((need) => need.every((c) => entry.el.classList.contains(c)));

/* A Codex page with messages of yours with `texts`, each drawn as the page draws one: its item as CM.userItem leaves it,
   marked by CM.userEntry, its buttons shown by showRewind. `status` is the conversation's. */
function page(texts, status = 'idle') {
  const cm = M.create({ el, icon });
  const userEntries = [];
  const head = { status };
  const caps = { editMessage: true, rewind: true, forkFrom: true };
  const showRewind = new Function('head', 'NEW_LOOK', 'caps', 'userEntries', 'P', 'msgMenuRows', 'rewindTitle',
    `${SHOW}\nreturn showRewind;`)(head, false, caps, userEntries, P, () => [], () => 'Rewind to here');
  for (const text of texts) {
    const entry = { el: el('div', 'msg user'), box: el('div', 'user-box'), rewindBtn: el('button', 'rewind'), forkBtn: el('button', 'fork') };
    entry.editBtn = el('button', 'fork edit-msg');
    entry.editBtn.hidden = true;
    entry.el.append(entry.box);
    entry.item = M.userItem({ kind: 'user', text });
    userEntries.push(entry);
  }
  for (const entry of userEntries) { showRewind(entry); cm.userEntry(entry); }
  return userEntries;
}

test('966: Edit message is on your latest message alone while the conversation is idle, the one that asks to implement the plan too', () => {
  const words = ['Survey the project please', 'Make a plan for a notes file', 'Please implement the plan.'];
  assert.deepEqual(page(words).map(offersEdit), [false, false, true], 'the latest message, which asks to implement the plan, offers Edit message; earlier ones do not');
  assert.deepEqual(page([...words.slice(0, 2), 'Please implement the plan.\n']).map(offersEdit), [false, false, true],
    "the words as Codex's panel sends them, a line break at the end");
  assert.deepEqual(page(words, 'running').map(offersEdit), [false, false, false], 'none while a turn runs');
  assert.deepEqual(page(words.slice(0, 2)).map(offersEdit), [false, true], 'any other latest message');
  assert.deepEqual(page(['Survey the project please', 'PLEASE IMPLEMENT THIS PLAN:\n1. Add the notes file.']).map(offersEdit), [false, false],
    'a plan changed before it went offers none, as on Codex\'s panel');
});

test('967: "Please implement the plan." is drawn as written; only a changed plan shows Yes, implement this plan', () => {
  for (const text of ['Please implement the plan.', 'Please implement the plan.\n']) {
    assert.deepEqual(M.userItem({ kind: 'user', text }), { kind: 'user', text }, 'the words as sent');
    const [entry] = page([text]);
    assert.equal(entry.el.classList.contains('cx-implement'), false);
    assert.equal(entry.item.text, text);
  }
  assert.deepEqual(M.userItem({ kind: 'user', text: 'PLEASE IMPLEMENT THIS PLAN:\n1. Add the notes file.' }),
    { kind: 'user', text: 'Yes, implement this plan', implementPlan: true }, 'a plan changed before it went');
  const [changed] = page(['PLEASE IMPLEMENT THIS PLAN:\n1. Add the notes file.']);
  assert.ok(changed.el.classList.contains('cx-implement'));
  assert.deepEqual(M.userItem({ kind: 'user', text: 'Please implement the plan now' }), { kind: 'user', text: 'Please implement the plan now' });
});
