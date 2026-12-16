// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Open Walkthrough (src/host/walkthrough.js). It opens Get started with Agent Tower as Claude Code's Open
 * Walkthrough opens its own, in the active group. When that group is locked, as the chat tabs' group is
 * (agentTower.chat.lockEditorGroups), VS Code puts the walkthrough in another group, half the editor area or less, where
 * it leaves out the step's picture: that group then takes the room the others can give, as a double click on its tab
 * does by default.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openWalkthrough } = require('../../src/host/walkthrough');

const ROOT = path.join(__dirname, '..', '..');
const ID = 'xnervwang.agent-tower#agentTower.chatWalkthrough';

/* A window whose active group is column 1; opening the walkthrough moves the front to column `to` after `lateMs`, or
   leaves it where it is when `to` is 1. */
function windowWith({ to = 1, lateMs = 0 } = {}) {
  const calls = [];
  const state = { active: { viewColumn: 1 } };
  const vscode = {
    window: { tabGroups: { get activeTabGroup() { return state.active; }, get all() { return [state.active]; } } },
    commands: {
      executeCommand: async (cmd, ...args) => {
        calls.push([cmd, ...args]);
        if (cmd === 'workbench.action.openWalkthrough' && to !== 1) {
          const move = () => { state.active = { viewColumn: to }; };
          if (lateMs) setTimeout(move, lateMs); else move();
        }
      },
    },
  };
  return { vscode, calls };
}

test('beside the locked group of the chat tabs, the walkthrough\'s group takes the room the others can give', async () => {
  const w = windowWith({ to: 2 });
  await openWalkthrough(w.vscode, ID);
  assert.deepEqual(w.calls, [['workbench.action.openWalkthrough', ID, false], ['workbench.action.toggleEditorWidths']]);
});

test('also when VS Code reports the group it went into a moment after the command ends', async () => {
  const w = windowWith({ to: 2, lateMs: 120 });
  await openWalkthrough(w.vscode, ID, { waitMs: 1000 });
  assert.deepEqual(w.calls.map((c) => c[0]), ['workbench.action.openWalkthrough', 'workbench.action.toggleEditorWidths']);
});

test('in a group that is not locked it opens there, as Claude Code\'s does, and no group changes size', async () => {
  const w = windowWith({ to: 1 });
  const at = Date.now();
  await openWalkthrough(w.vscode, ID, { waitMs: 200 });
  assert.deepEqual(w.calls, [['workbench.action.openWalkthrough', ID, false]]);
  assert.ok(Date.now() - at < 1000, 'it waits no longer than it was given');
});

test('a window that has no groups to read still opens the walkthrough', async () => {
  const calls = [];
  await openWalkthrough({ window: {}, commands: { executeCommand: async (...a) => { calls.push(a); } } }, ID, { waitMs: 50 });
  assert.deepEqual(calls, [['workbench.action.openWalkthrough', ID, false]]);
});

test('the command Open Walkthrough opens the chat pages\' walkthrough this way', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.openWalkthrough`, \(\) => openWalkthrough\(vscode,\n\s*`\$\{context\.extension \? context\.extension\.id : 'xnervwang\.agent-tower'\}#agentTower\.chatWalkthrough`\)\)/);
});
