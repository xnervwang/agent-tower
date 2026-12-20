// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / button and the box's "/ for commands": on an OpenCode page only while OpenCode offers commands of its own; on
 * the other pages whenever the / list has a row, the page's own commands included; never on a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const PAGE = chatText.script();

test("an OpenCode or Antigravity page shows / and its hint only with the agent's own commands", () => {
  assert.match(PAGE, /const anyCommand = CAPS\.has\('acpCommands'\) \? commands\.length > 0 : slashCommands\(''\)\.length > 0;/);
  assert.match(PAGE, /if \(anyCommand\) hints\.push\('\/ for commands'\);/);
  assert.match(PAGE, /if \(anyCommand\) more\.push\('\/ for commands'\);/);
  assert.match(PAGE, /slashBtn\.hidden = !anyCommand;/, 'a Codex page has the / button too, as the Claude Code panel\'s message box has it');
});
