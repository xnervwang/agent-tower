// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which agents' conversations can be supervisors in a window (src/host/supervises-with.js, which chat/index.js gives
 * the sources as `supervises`): none while the token mode is Interface features, an OpenCode conversation no more than
 * the others, since its plugin then gives it no supervise_* tool and Agent Tower confirms an OpenCode supervisor's
 * requests only from those tools' calls; in the other modes a Claude Code and an OpenCode conversation can, and a Codex
 * or an Antigravity one while its agent runs this copy of the plugin with the work plan on. chat/index.js goes through
 * this function for every agent. whyNot() gives the reason in the same order, which a move of conversations to one that
 * cannot be a supervisor is refused with.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { supervisesWith } = require('../../src/host/supervises-with');

const ENGINES = ['claude', 'codex', 'opencode', 'antigravity'];
const of = (checks) => ENGINES.map((e) => supervisesWith(e, checks));

test('no agent\'s conversation can be a supervisor in Interface features, OpenCode\'s included', () => {
  assert.deepEqual(of({ unloaded: () => true, codex: () => true, antigravity: () => true }), [false, false, false, false]);
});

test('in the other modes, Claude Code and OpenCode can, and Codex and Antigravity while their plugin runs with the plan on', () => {
  assert.deepEqual(of({ unloaded: () => false, codex: () => true, antigravity: () => true }), [true, true, true, true]);
  assert.deepEqual(of({ unloaded: () => false, codex: () => false, antigravity: () => false }), [true, false, true, false]);
});

test('a check that throws counts as yes', () => {
  assert.deepEqual(of({ unloaded: () => { throw new Error('no mode'); }, codex: () => true, antigravity: () => true }), [true, true, true, true]);
});

test('the OpenCode plugin gives no supervise_* tool in Interface features, and OpenCode asks only with tools', () => {
  const plugin = fs.readFileSync(path.join(__dirname, '..', '..', 'opencode-plugin', 'agent-work-plan', 'index.js'), 'utf8');
  assert.match(plugin, /const supervising = !quiet && /, 'the plugin registers the supervise_* tools only while it is not quiet');
  assert.match(plugin, /quiet: unloaded\(snap\)/, 'and it is quiet while config.json says `unloaded`, the token mode\'s Interface features');
  const { asksByCommand } = require('../../src/host/shell-calls');
  assert.equal(asksByCommand('opencode'), false, 'an OpenCode conversation\'s requests are confirmed only from its tool calls');
});

test('the reason a conversation cannot be a supervisor names the token mode first, then what its agent needs', () => {
  const { whyNot, WHY } = require('../../src/host/supervises-with');
  assert.deepEqual(ENGINES.map((e) => whyNot(e, { unloaded: () => true })), ENGINES.map(() => WHY.unloaded));
  assert.match(WHY.unloaded, /Interface features/);
  assert.deepEqual(ENGINES.map((e) => whyNot(e, { unloaded: () => false })), [WHY.other, WHY.agent.codex, WHY.other, WHY.agent.antigravity]);
  assert.match(WHY.agent.codex, /^Codex needs .*work plan on.*work plan plugin loaded/);
  assert.match(WHY.agent.antigravity, /^Antigravity needs /);
  assert.equal(whyNot('codex', { unloaded: () => { throw new Error('no mode'); } }), WHY.agent.codex, 'a mode that cannot be read is not Interface features');
});

test('chat/index.js asks this function for every agent', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  const def = /const supervisesWith = \(engine\) => ([^\n]*)/.exec(index);
  assert.ok(def, 'chat/index.js defines supervisesWith');
  assert.match(def[1], /^supervises\(engine, \{/, 'as a call of src/host/supervises-with.js, with nothing decided before it');
  assert.match(index, /const \{ supervisesWith: supervises \} = require\('\.\/src\/host\/supervises-with'\);/);
});
