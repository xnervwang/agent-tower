// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which row of the slash menu is lit, as each agent's own menu lights it: new words light the first row again; in
 * Claude Code's and OpenCode's conversations only when it is a good match for them, as Claude Code's panel does, and
 * the arrow keys and Tab then start from no row. The sections of the page's commands follow their best command, and a
 * row's description shows the words typed where its name does not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const PAGE_JS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CLAUDE = [{ name: 'compact', description: 'Compact the conversation' }, { name: 'init', description: 'Set up CLAUDE.md' },
  { name: 'code-review', description: 'Review the code' }];
const PAGE = [{ name: 'focus', description: 'Show only your messages and the last reply of each turn' }, { name: 'model', description: 'Choose the model' },
  { name: 'thinking', label: 'Thinking', toggle: true, section: 'Model', description: 'Think before replying' }];

test('the first row is lit when it is a good match in Claude Code and OpenCode conversations, always in Codex ones', () => {
  for (const agentName of ['Claude Code', 'OpenCode']) {
    const lit = (q) => C.slashLit(C.slashItems(CLAUDE, [], q, { agentName }), q, { agentName });
    assert.equal(lit('comp'), true, `${agentName}: /compact starts with the words`);
    assert.equal(lit('rev'), true, `${agentName}: a later word of /code-review starts with them`);
    assert.equal(lit('comapct'), false, `${agentName}: a letter out of place finds /compact but is no good match`);
    assert.equal(lit(''), false, `${agentName}: no words, no row lit`);
  }
  assert.equal(C.slashLit([{ name: 'plan' }], 'pm', { agentName: 'Codex' }), true);
  assert.equal(C.slashLit([], 'x', { agentName: 'Claude Code' }), false);
});

test("new words let the highlight go; the arrow keys from no row light the first or the last; Tab takes the first command", () => {
  assert.match(PAGE_JS, /const keep = menu && menu\.kind === 'slash' && menu\.token\.query === slash\.query \? menu\.items\[menu\.index\] : null;/);
  assert.match(PAGE_JS, /const index = kept >= 0 \? kept : C\.slashLit\(items, slash\.query, \{ agentName: AGENT, around \}\) \? 0 : -1;/);
  assert.match(PAGE_JS, /menu\.index = menu\.index < 0 \? \(e\.key === 'ArrowDown' \? 0 : n - 1\) :/);
  assert.match(PAGE_JS, /accept\(menu\.index >= 0 \? menu\.index : menu\.kind === 'slash' && first && typeof first\.toggle !== 'boolean' && !first\.action \? 0 : -1\);/);
});

test("in an OpenCode conversation the page's commands come under the sections of Claude Code's command menu, each section where its best command is", () => {
  const how = { agentName: 'OpenCode' };
  assert.deepEqual(C.slashItems([], PAGE, 'th', how).map((c) => c.name), ['thinking', 'model'], 'the Model switch is the best match');
  assert.deepEqual(C.slashItems([], PAGE, '', how).map((c) => `${c.section}:${c.name}`), ['Model:model', 'Model:thinking', 'Settings:focus'],
    'with no words the sections in their order');
  /* The page's own headings, for a menu not laid out as Claude Code's panel lays it out. */
  assert.match(PAGE_JS, /else if \(menu\.kind === 'slash' && it\.page && !it\.section && i > 0 && menu\.items\[i - 1\]\.page && menu\.items\[i - 1\]\.section\) rows\.push\(el\('div', 'model-group-label', 'This page'\)\);/);
  assert.match(PAGE_JS, /&& !\(it\.page && it\.section\)\) rows\.push\(el\('div', 'model-group-label', it\.page \? 'This page' : AGENT\)\);/);
});

test("a row's description shows the words where its name does not hold them and more than two are typed", () => {
  assert.match(PAGE_JS, /if \(!NEW_LOOK \|\| q\.length <= 2 \|\| String\(name \|\| ''\)\.toLowerCase\(\)\.includes\(q\)\) return el\('span', 'menu-desc', description \|\| ''\);/);
  assert.match(PAGE_JS, /matchName\(title \? '' : '\/', title \|\| it\.name, menu\.token\.query\), matchDesc\(title \|\| it\.name, it\.description, menu\.token\.query\)/);
});
