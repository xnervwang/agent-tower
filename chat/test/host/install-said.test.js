// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' log says how to install an agent whose program is not found once (src/host/install-said.js): every
 * part that reads the agent (its models, its conversations, its account, its usage, its work plan) fails with the same
 * long error, which after the first time is a short line naming the agent. The texts are made up after the engines'.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createInstallSaid } = require('../../src/host/install-said');

const CODEX = 'Codex is not installed: no codex program on PATH, in Codex\'s VS Code extension or where its installers put it. Install it with npm i -g @openai/codex.';
const AGY = 'Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin. Install it with the script from its site.';

test('the install error is written whole once for each agent, then as a short line', () => {
  const said = createInstallSaid();
  assert.equal(said(`listing Codex models failed: ${CODEX}`), `listing Codex models failed: ${CODEX}`);
  assert.equal(said(`listing Codex conversations failed: ${CODEX}`), 'listing Codex conversations failed: Codex is not installed (how to install it is in the first line of this log that says so)');
  assert.equal(said(`account: channel Codex: ${CODEX}`), 'account: channel Codex: Codex is not installed (how to install it is in the first line of this log that says so)');
  assert.equal(said(`agy usage: ${AGY}`), `agy usage: ${AGY}`, 'another agent\'s error is its own, whole the first time');
  assert.equal(said(`Antigravity work plan: ${AGY}`), 'Antigravity work plan: Antigravity is not installed (how to install it is in the first line of this log that says so)');
  assert.equal(said('a line of its own'), 'a line of its own');
});

test('the chat pages\' log goes through it', () => {
  const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(INDEX, /const installSaid = require\('\.\/src\/host\/install-said'\)\.createInstallSaid\(\);\n\s*const log = \(line\) => channel\.info\(installSaid\(String\(line\)\)\);/);
});
