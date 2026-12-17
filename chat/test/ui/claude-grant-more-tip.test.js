// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The "N more" of a Claude Code request's second answer, where its words name one rule and count the rest, has those
 * rules in full, one a line, for a tooltip, as the Claude Code panel's new look has them (media/chat.js grantParts,
 * putGrant's perm-count); an answer that names every rule has no such piece.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const RULES = ['Bash(mkdir -p notes/q/a00)', 'Bash(touch notes/q/a01)', 'Bash(touch notes/q/a02)'];
const ask = (rules, label) => ({ kind: 'command', tool: 'Bash',
  allowSession: { label, rules, directories: [], where: 'this project (just you)', file: '.claude/settings.local.json' } });

test('"N more" is a piece of its own with the rules it counts for a tooltip', () => {
  const got = P.allowLabel(ask(RULES, `${RULES[0]} and 2 more for this project (just you)`), 'Claude Code');
  const more = got.parts.filter((p) => p.k === 'n');
  assert.equal(more.length, 1);
  assert.equal(more[0].t, '2 more');
  /* On a Claude Code page each counted rule is its description after a bullet, as the panel's tooltip has it
     (claude-grant-words.js withNames). */
  assert.equal(more[0].title, '• touch notes/q/a01\n• touch notes/q/a02');
  assert.match(got.parts.map((p) => p.t).join(''), / and 2 more for this project \(just you\)$/, 'the words are as before');
  const at = got.parts.indexOf(more[0]);
  assert.match(got.parts[at - 1].t, / and $/, '"and" before it stays plain');
});

test('an answer that names every rule, or counts a number that is not of its rules, has none', () => {
  const two = P.allowLabel(ask(RULES.slice(0, 2), `${RULES[0]} and ${RULES[1]} for this project (just you)`), 'Claude Code');
  assert.equal(two.parts.some((p) => p.k === 'n'), false);
  const odd = P.allowLabel(ask(RULES, `${RULES[0]} and 5 more for this project (just you)`), 'Claude Code');
  assert.equal(odd.parts.some((p) => p.k === 'n'), false);
});

test('the page draws it in a span with its tooltip', () => {
  assert.match(PAGE, /p\.k === 'n' \? 'perm-count'/);
  assert.match(PAGE, /if \(p\.title\) s\.title = p\.title;/);
});
