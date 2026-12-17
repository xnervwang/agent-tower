// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Open Walkthrough (src/host/walkthrough.js). It opens Get started with Agent Tower as Claude Code's Open
 * Walkthrough opens its own, in the active group. When that group is locked, as the chat tabs' group is
 * (agentTower.chat.lockEditorGroups), VS Code puts the walkthrough in another group beside it, and no group is then
 * maximized or resized, so the chat tabs' group stays on the screen.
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

const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = /maximize|EditorGroupSizes|evenEditorWidths|increaseViewSize|decreaseViewSize/i;

test('beside the locked group of the chat tabs, no group is maximized or resized: the chat tabs stay on the screen', async () => {
  const w = windowWith({ to: 2 });
  await openWalkthrough(w.vscode, ID);
  await settle(50);
  assert.deepEqual(w.calls, [['workbench.action.openWalkthrough', ID, false]]);
});

test('also when VS Code reports the group it went into a moment after the command ends', async () => {
  const w = windowWith({ to: 2, lateMs: 120 });
  await openWalkthrough(w.vscode, ID);
  await settle(400);
  assert.equal(w.calls.filter((c) => SIZES.test(c[0])).length, 0, 'no command that changes the size of a group');
  assert.deepEqual(w.calls, [['workbench.action.openWalkthrough', ID, false]]);
});

test('in a group that is not locked it opens there, as Claude Code\'s does, at once', async () => {
  const w = windowWith({ to: 1 });
  const at = Date.now();
  await openWalkthrough(w.vscode, ID);
  assert.deepEqual(w.calls, [['workbench.action.openWalkthrough', ID, false]]);
  assert.ok(Date.now() - at < 200, 'it waits for nothing after the command');
});

test('a window that has no groups to read still opens the walkthrough', async () => {
  const calls = [];
  await openWalkthrough({ window: {}, commands: { executeCommand: async (...a) => { calls.push(a); } } }, ID);
  assert.deepEqual(calls, [['workbench.action.openWalkthrough', ID, false]]);
});

test('the command Open Walkthrough opens the chat pages\' walkthrough this way', () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.openWalkthrough`, \(\) => openWalkthrough\(vscode,\n\s*`\$\{context\.extension \? context\.extension\.id : 'xnervwang\.agent-tower'\}#agentTower\.chatWalkthrough`\)\)/);
});
