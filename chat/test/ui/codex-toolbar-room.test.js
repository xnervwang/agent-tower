// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two of Codex's toolbars: the home page's model button has a 16px gauge in the colour of Codex's lesser icons whose
 * needle points to the effort, as Codex's icon changes with it; on a conversation's page Retry loading models is written
 * in full, the row going on to a second line where it has no room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SIDEBAR = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-sidebar.js'), 'utf8');
const HOME = fs.readFileSync(path.join(ROOT, 'media', 'codex-home.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test("the home page's model gauge points to the effort, 16px and in the lesser icons' colour", () => {
  const needles = ['minimal', 'low', 'medium', 'high', 'xhigh'].map((e) => {
    const m = new RegExp(`'effort-${e}': stroke16\\('M2\\.5 11\\.5a5\\.5 5\\.5 0 1 1 11 0M8 11\\.5l(-?[\\d.]+) (-?[\\d.]+)'\\)`).exec(SIDEBAR);
    assert.ok(m, e);
    return Number(m[1]);
  });
  assert.deepEqual([...needles].sort((a, b) => a - b), needles, 'from the left at the lowest to the right at the highest');
  assert.match(SIDEBAR, /const stroke16 = \(d\) => `<svg width="16" height="16"/);
  assert.match(SIDEBAR, /#homeModel \.home-glyph \{ color: var\(--vscode-descriptionForeground\); \}/);
  assert.match(HOME, /iconWords\(modelBtn, effortIcon\(H\.effort\), label\);/);
  assert.match(HOME, /const k = e === 'none' \? 'minimal' : String\(e \|\| ''\);\n\s*return ICONS\[`effort-\$\{k\}`\] \? `effort-\$\{k\}` : 'gauge';/);
});

test("a conversation's Codex toolbar goes on to a second line for Retry loading models", () => {
  assert.match(CSS, /body\[data-agent="Codex"\] #tools:has\(#model\[data-cx-model-state="failed"\]\) \{\n\s*flex-wrap: wrap;/);
});
