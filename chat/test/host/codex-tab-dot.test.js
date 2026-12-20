// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's tab shows its letter icon, an X on a square in the colour of the bottom left block of Agent
 * Tower's icon (Codex's), with the state dot drawn on it: green while a turn runs, a green ring while only its background work runs,
 * red while it waits for the user (which, once the turn is over, includes a question in its plan after the user's last
 * message), and none once it has stopped. The icons come from src/host/logo.js tabIcons and the state from
 * src/host/plan-asks.js dotOf; index.js iconFor picks the set by the conversation's engine, and tower-tab-icons.test.js
 * covers the drawing itself.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tabIcons, towerBlocks, DOTS, LETTERS } = require('../../src/host/logo');
const { dotOf } = require('../../src/host/plan-asks');

const ROOT = path.join(__dirname, '..', '..');

test("each state's Codex tab icon is an X on a square in Codex's green, with that state's dot", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-codex-tab-'));
  try {
    const files = tabIcons(ROOT, dir, 'codex');
    const { left } = towerBlocks(ROOT);
    const read = (f) => fs.readFileSync(f, 'utf8');
    for (const state of ['stopped', 'working', 'waiting', 'background']) {
      assert.match(path.basename(files[state].dark), new RegExp(`^codex-tab-${state}-dark-[0-9a-f]{10}\\.svg$`));
      assert.deepStrictEqual([[...read(files[state].dark).matchAll(/<rect x="1" [^>]*fill="([^"]+)"/g)].map((m) => m[1]), [...read(files[state].dark).matchAll(/<path d="([^"]+)"/g)].map((m) => m[1])],
        [[left.fill], [LETTERS.X]], `${state}: an X on a square in the bottom left block's colour`);
    }
    assert.match(read(files.waiting.dark), new RegExp(`fill="${DOTS.waiting}"`), 'red while it waits for the user');
    assert.match(read(files.working.dark), new RegExp(`fill="${DOTS.working}"`));
    assert.doesNotMatch(read(files.stopped.dark), /<circle/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepStrictEqual([dotOf('stopped', true), dotOf('background', true), dotOf('working', true), dotOf('stopped', false)], ['waiting', 'waiting', 'working', 'stopped'],
    "a question in the plan turns the dot red once no turn runs");
});

test('the tab icon is chosen by the conversation\'s own engine, so a Codex tab gets the Codex set', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const id = s && s\.sessionId;\n\s*const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);/);
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*return set\[dotOf\(activity, planAsks\.asks\(s\)\)\];/);
});
