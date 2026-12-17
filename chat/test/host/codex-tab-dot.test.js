// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's tab carries Codex's official logo packed with Agent Tower, with the state dot Codex Plus draws
 * on its tabs: green while a turn runs, a green ring while only its background work runs, red while it waits for the
 * user, a question in its plan after the user's last message included once the turn is over, and none once it has
 * stopped (src/host/logo.js tabIcons, src/host/plan-asks.js dotOf, index.js iconFor by the conversation's engine;
 * official-tab-icons.test.js for the drawing itself).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tabIcons, DOTS } = require('../../src/host/logo');
const { dotOf } = require('../../src/host/plan-asks');

const ROOT = path.join(__dirname, '..', '..');

test("a Codex tab's icons are Codex's packed logo with the dot of each state", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-codex-tab-'));
  try {
    const files = tabIcons(ROOT, dir, 'codex');
    const logo = fs.readFileSync(path.join(ROOT, 'images', 'logos', 'codex.svg'), 'utf8');
    const drawn = /<path[\s\S]*?\/>/.exec(logo)[0].replace(/fill="black"/g, 'fill="white"');
    const read = (f) => fs.readFileSync(f, 'utf8');
    for (const state of ['stopped', 'working', 'waiting', 'background']) {
      assert.match(path.basename(files[state].dark), new RegExp(`^codex-tab-${state}-dark-[0-9a-f]{10}\\.svg$`));
      assert.ok(read(files[state].dark).includes(drawn), `${state}: Codex's logo`);
    }
    assert.match(read(files.waiting.dark), new RegExp(`fill="${DOTS.waiting}"`), 'red while it waits for the user');
    assert.match(read(files.working.dark), new RegExp(`fill="${DOTS.working}"`));
    assert.doesNotMatch(read(files.stopped.dark), /<circle/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepStrictEqual([dotOf('stopped', true), dotOf('background', true), dotOf('working', true), dotOf('stopped', false)], ['waiting', 'waiting', 'working', 'stopped'],
    "a question in the plan turns the dot red once no turn runs, as Codex Plus's planAsks does");
});

test('the tab icon is chosen by the conversation\'s own engine, so a Codex tab gets the Codex set', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const id = s && s\.sessionId;\n\s*const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);/);
  assert.match(INDEX, /if \(!set\) return undefined;\n\s*const dot = dotOf\(activity, planAsks\.asks\(s\)\);\n\s*(?:\/\*[\s\S]*?\*\/\n\s*)?return set\[dot === 'stopped' && set\.done && id && \(s\.unseen \|\| unreadMarks\.has\(id\)\) \? 'done' : dot\];/);
});
