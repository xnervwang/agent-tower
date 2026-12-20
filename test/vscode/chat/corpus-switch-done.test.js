// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the words the corpus-switch steps use to tell that the uninstalls Agent Tower's notice started are over
   (lib/corpus-switch.js UNINSTALLED), against the notices src/old-extensions.js uninstall() gives, and against VS Code's
   own notice that extensions changed on disk, which the other window shows as soon as the first of them is gone. */
const test = require('node:test');
const assert = require('node:assert');
const oldExtensions = require('../../../src/old-extensions');
const { UNINSTALLED } = require('./lib/corpus-switch');

const NAMES = { 'xnervwang.claude-code-plus': 'Claude Code Plus', 'xnervwang.codex-plus': 'Codex Plus',
  'xnervwang.opencode-agent-plus': 'OpenCode Agent Plus', 'xnervwang.agent-plus': 'Agent Plus' };
const installed = Object.entries(NAMES).map(([id, displayName]) => ({ id, packageJSON: { displayName, version: '1.0.0', contributes: { commands: [] } } }));

/* The notices uninstall() gives for the four, with those in `fails` refusing to go. */
async function noticesOf(fails = []) {
  const said = [];
  const vscode = {
    window: { showInformationMessage: async (m) => { said.push(m); }, showWarningMessage: async (m) => { said.push(m); } },
    commands: { executeCommand: async (command, id) => { if (command === 'workbench.extensions.uninstallExtension' && fails.includes(id)) throw new Error('it is in use'); } },
  };
  await oldExtensions.uninstall(vscode, oldExtensions.found(installed));
  return said;
}

test('Agent Tower\'s notice after all four are uninstalled is recognized as the end', async () => {
  const said = await noticesOf();
  assert.strictEqual(said.length, 1);
  assert.match(said[0], UNINSTALLED, said[0]);
});

test('its warning when one of them could not be uninstalled is recognized as the end too', async () => {
  const said = await noticesOf(['xnervwang.agent-plus']);
  assert.strictEqual(said.length, 1);
  assert.match(said[0], UNINSTALLED, said[0]);
});

test('VS Code\'s notice that extensions changed on disk, and Agent Tower\'s warning before the uninstalls, are not', () => {
  assert.doesNotMatch('Extensions have been modified on disk. Please reload the window. Reload Window', UNINSTALLED);
  const before = oldExtensions.wording(oldExtensions.found(installed)).message;
  assert.doesNotMatch(before, UNINSTALLED, before);
});
