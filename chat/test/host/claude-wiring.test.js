// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How chat/index.js wires a Claude Code page's own commands (src/host/claude-extras.js): the words typed after a command
 * reach it, and /plan <description> and the words it hands to the program go out as the tab's message box sends one.
 * The window's wrapper of a conversation (src/host/model-choice.js) passes on the Claude Code calls those commands and
 * dialogs use.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { withModelChoice } = require('../../src/host/model-choice');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test("a Claude Code page's commands get the words typed after them, and send what they send as the message box does", () => {
  assert.match(INDEX, /createClaudeExtras\(\{[^}]*send: \(text\) => deliverHere\(entry\.id, text\), passesWords: true \}\)/);
  assert.match(INDEX, /if \(clExtras && clExtras\.runs\(name\)\) return clExtras\.run\(name, text\);/);
});

test("the window's wrapper passes on the plan, spend tags, output styles and Report a problem of a Claude Code conversation", async () => {
  const names = ['readPlan', 'spendTags', 'setSpendTags', 'outputStyles', 'setOutputStyle', 'reloadOutputStyles', 'feedback', 'submitFeedback', 'feedbackFolder', 'handOver'];
  const inner = { on: () => () => {} };
  for (const n of names) inner[n] = async (...a) => [n, ...a];
  const f = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell: () => {} });
  assert.deepEqual(await Promise.all(names.map((n) => f[n](1))), names.map((n) => [n, 1]));
  const bare = withModelChoice({ on: () => () => {} }, { needsChoice: false, choose: async () => null, tell: () => {} });
  assert.deepEqual(names.filter((n) => typeof bare[n] === 'function'), [], 'and leaves out those a conversation does not have');
});

test("after signing in or out, Claude Code's engine reads its account again, then Account & usage", () => {
  assert.match(INDEX, /if \(e && typeof e\.accountChanged === 'function'\) Promise\.resolve\(\)\.then\(\(\) => e\.accountChanged\(\)\)/);
  assert.match(INDEX, /createSignIn\(\{ vscode, engines: \(\) => backend\.engines\(\), log, onClosed: \(engineId\) => \{\n\s*if \(engineId === 'claude'\) claudeAccountChanged\(\); else if \(engineId === 'codex'\) codexAccountChanged\(\); else if \(engineId === 'antigravity'\) antigravitySignedIn\(\);\n\s*\} \}\)/);
  assert.match(INDEX, /accountChanged: \(\) => claudeAccountChanged\(\) \}\);/);
});
