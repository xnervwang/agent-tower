// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two commands of Claude Code's work plan plugin (src/host/claude-work-plan.js COMMANDS) are declared in
 * package.json, so that the command palette lists them in a trusted workspace, under the titles their notices name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { COMMANDS } = require('../../src/host/claude-work-plan');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const CODE = fs.readFileSync(path.join(ROOT, 'chat', 'src', 'host', 'claude-work-plan.js'), 'utf8');

test('both commands are declared with the titles the notices use, and shown in the palette of a trusted workspace', () => {
  const declared = (id) => PKG.contributes.commands.find((c) => c.command === id);
  const shown = (id) => PKG.contributes.menus.commandPalette.find((m) => m.command === id);
  assert.deepEqual([COMMANDS.install, COMMANDS.stop].map((id) => [declared(id) && declared(id).title, declared(id) && declared(id).category, shown(id) && shown(id).when]), [
    ['Install the Work Plan Plugin into Claude Code', 'Agent Tower', 'isWorkspaceTrusted'],
    ['Stop Loading the Work Plan Plugin in Claude Code', 'Agent Tower', 'isWorkspaceTrusted'],
  ]);
  assert.ok(CODE.includes('"Install the Work Plan Plugin into Claude Code" loads it again.'), 'the notice after stopping names the install command by its title');
});
