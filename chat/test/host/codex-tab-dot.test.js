// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's tab shows its letter icon, a white X on a square in the colour of the bottom left block of
 * Agent Tower's icon (Codex's), as for every started conversation, with the state dot on its top right corner, the
 * square and the X as they are with no dot: green
 * while a turn or only its background work runs, red while it waits for the user (which, once the turn is over,
 * includes a question in its plan after the user's last message), and none once it has stopped. The icons come from src/host/logo.js tabIcons and the state from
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

test("each state's Codex tab icon is a white X on green, with a green dot while it runs, a red one while it waits and none once stopped", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-codex-tab-'));
  try {
    const files = tabIcons(ROOT, dir, 'codex');
    const { left } = towerBlocks(ROOT);
    const read = (f) => fs.readFileSync(f, 'utf8');
    const look = (f) => { const svg = read(f); return [(/<rect [^>]*fill="(#[^"]+)"/.exec(svg) || [])[1], (/<path d="([^"]+)" fill="none" stroke="([^"]+)"/.exec(svg) || []).slice(1),
      ((/<circle [^>]*fill="(#[^"]+)" stroke="#000000"/.exec(svg)) || [])[1] || ''] };
    const want = { stopped: '', working: '#22c55e', background: '#22c55e', waiting: '#ef4444' };
    for (const state of ['stopped', 'working', 'waiting', 'background']) {
      assert.match(path.basename(files[state].dark), new RegExp(`^codex-tab-${state}-dark-[0-9a-f]{10}\\.svg$`));
      assert.deepStrictEqual(look(files[state].dark), [left.fill, [LETTERS.X, '#FFFFFF'], want[state]], `${state}: [square, [letter, its colour], dot]`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepStrictEqual([dotOf('stopped', true), dotOf('background', true), dotOf('working', true), dotOf('stopped', false)], ['waiting', 'waiting', 'working', 'stopped'],
    "a question in the plan turns the dot red once no turn runs");
});

test('the tab icon is chosen by the conversation\'s own engine, so a Codex tab gets the Codex set', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const id = s && s\.sessionId;\n\s*const unread = [^\n]*;\n\s*const set = \(unread \? unreadIconSetOf : iconSetOf\)\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| \(s && typeof s\.engine === 'string' && s\.engine\) \|\| ''\);/);
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*const state = tabStateOf\(dotOf\(activity, planAsks\.asks\(s\)\), \{ running: s && s\.running, programRuns: id \? programRunsHere\(id\) : null \}\);\n\s*return set\[id && supervisorMarks\.has\(id\) \? stewardOf\(state\) : state\];/);
});
