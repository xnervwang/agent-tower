// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's tab shows its letter icon, an X in the colour of the bottom left block of Agent Tower's icon
 * (Codex's): in a frame of that colour once it has stopped, white on a square of it while a turn or only its background
 * work runs, and white on the theme's charts.red while it waits for the user (which, once the turn is over, includes a
 * question in its plan after the user's last message), with no dot. The icons come from src/host/logo.js tabIcons and the state from
 * src/host/plan-asks.js dotOf; index.js iconFor picks the set by the conversation's engine, and tower-tab-icons.test.js
 * covers the drawing itself.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tabIcons, towerBlocks, LETTERS } = require('../../src/host/logo');
const { dotOf } = require('../../src/host/plan-asks');

const ROOT = path.join(__dirname, '..', '..');

test("each state's Codex tab icon is an X: in a green frame once stopped, white on green while it runs, white on red while it waits", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-codex-tab-'));
  try {
    const files = tabIcons(ROOT, dir, 'codex');
    const { left } = towerBlocks(ROOT);
    const read = (f) => fs.readFileSync(f, 'utf8');
    const look = (f) => { const svg = read(f); return [(/<rect [^>]*(?:fill="(#[^"]+)"|fill="none" stroke="(#[^"]+)")/.exec(svg) || []).slice(1).map((c) => c || null), (/<path d="([^"]+)" fill="none" stroke="([^"]+)"/.exec(svg) || []).slice(1)]; };
    const want = { stopped: [[null, left.fill], [LETTERS.X, left.fill]], working: [[left.fill, null], [LETTERS.X, '#FFFFFF']],
      background: [[left.fill, null], [LETTERS.X, '#FFFFFF']], waiting: [['#F14C4C', null], [LETTERS.X, '#FFFFFF']] };
    for (const state of ['stopped', 'working', 'waiting', 'background']) {
      assert.match(path.basename(files[state].dark), new RegExp(`^codex-tab-${state}-dark-[0-9a-f]{10}\\.svg$`));
      assert.deepStrictEqual(look(files[state].dark), want[state], `${state}: [square filled, framed], [letter, its colour]`);
      assert.doesNotMatch(read(files[state].dark), /<circle/, `${state}: no dot`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepStrictEqual([dotOf('stopped', true), dotOf('background', true), dotOf('working', true), dotOf('stopped', false)], ['waiting', 'waiting', 'working', 'stopped'],
    "a question in the plan turns the dot red once no turn runs");
});

test('the tab icon is chosen by the conversation\'s own engine, so a Codex tab gets the Codex set', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const id = s && s\.sessionId;\n\s*const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);/);
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*return set\[dotOf\(activity, planAsks\.asks\(s\)\)\];/);
});
