// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map of a Claude Code conversation, worded as on a Claude Code page: the pill red with "N agents
 * failed" once a subagent failed since your last message; a background subagent's line on its call; the section notes;
 * the detached and claude -p cards; the full title in a card's hover text and in a subagent's details.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const map = (subagents) => ({ shown: true, subagents, me: { dot: 'stopped' } });

test('the pill is red and says the agents failed since your last message, while none still runs', () => {
  const failed = { key: 's1', ended: true, status: 'failed', endMs: 2000 };
  assert.equal(C.mapFailures(map([failed]), 1000), 1);
  assert.equal(C.mapFailures(map([failed]), 3000), 0, 'one that failed before your last message');
  assert.equal(C.mapFailures(map([failed, { key: 's2', dot: 'working' }]), 1000), 0, 'not while another runs');
  assert.equal(C.mapFailures(map([failed, { key: 's3', ended: true, status: 'done', endMs: 2500 }]), 1000), 1);
  assert.equal(C.mapDot(map([failed]), 0, 1), 'failed');
  assert.equal(C.mapSummary(map([failed, { ...failed, key: 's4' }]), 'Claude Code', 0, 2), '2 agents failed');
  assert.equal(C.mapSummary(map([failed]), 'Claude Code', 0, 1), '1 agent failed');
  assert.equal(C.claudePillTip(map([failed]), 1), 'An agent failed · Click to open the agent map');
  assert.match(PAGE, /const failures = AGENT === 'Claude Code' \? C\.mapFailures\(m, lastAskedAt\(\)\) : 0;/);
  assert.match(CSS, /#background\[data-dot="failed"\] > summary::before \{\n\s*background: var\(--vscode-errorForeground\);/);
});

test('a background subagent says on its call what it waits for or is on', () => {
  assert.equal(C.backgroundAgentLine({ status: 'running', last: 'Reading src/a.js' }, false), 'Working in the background: Reading src/a.js');
  assert.equal(C.backgroundAgentLine({ status: 'running' }, false), 'Working in the background');
  assert.equal(C.backgroundAgentLine({ status: 'running' }, true), 'Waiting for your permission: see the request below');
  assert.equal(C.backgroundAgentLine({ status: 'done' }, false), '', 'one that ended keeps its words');
  assert.equal(C.backgroundAgentLine({ status: 'running', last: 'x'.repeat(200) }, false).length, 'Working in the background: '.length + 120);
  assert.match(PAGE, /const lineOf = hook\('agentGoesOn'\);\n\s*const line = lineOf \? lineOf\(item\) : '';/);
  assert.match(PAGE, /function agentGoesOn\(item\) \{\n\s*return item\.state !== 'running' \? C\.backgroundAgentLine\(item\.child, childWaits\(item\.child\.childId\)\) : '';/);
});

test("the sections' notes and the cards of detached commands and claude -p sessions", () => {
  assert.match(PAGE, /pushes it back indefinitely\. Click one to read it\./);
  assert.match(PAGE, /Claude Code does not wake the conversation when one stops\. A card\\'s hover text is its whole command line\./);
  assert.match(PAGE, /Stop ends one, and what it runs, with SIGTERM\.';/);
  assert.match(PAGE, /Stop ends one that still runs, with claude stop, which keeps its conversation\.';/);
  assert.deepEqual([C.runSpan(20000), C.runSpan(5 * 60000), C.runSpan(3 * 3600000), C.runSpan(72 * 3600000), C.runSpan(0)], ['under a minute', '5 min', '3h', '3d', '']);
  assert.match(PAGE, /const meta = timedMeta\(\[`pid \$\{e\.pid\}`\], e\.startMs, e\.byWorker \? \[`by worker \$\{String\(e\.byWorker\)\.slice\(0, 8\)\}`\] : \[\]\);/);
  assert.match(PAGE, /const note = `claude -p session \$\{id \|\| '\(not known yet\)'\} · \$\{WORKER_STATE\[e\.state\] \|\| e\.state \|\| 'state unknown'\}`;/);
  assert.match(PAGE, /const title = cutTo\(String\(e\.title \|\| ''\) \|\| \(id \? id\.slice\(0, 8\) : 'claude -p'\), CMD_SHOWN\);/);
});

test('a card says its title in full when hovered, and a subagent\'s details are headed by its whole title', () => {
  assert.match(PAGE, /return \[full && full !== c\.dataset\.note \? full : '', c\.dataset\.note, meta\.textContent\]\.filter\(Boolean\)\.join\('\\n'\);/);
  assert.match(PAGE, /name\.dataset\.full = title \|\| '';/);
  assert.match(PAGE, /el\('h3', 'map-title', shown\.title \|\| 'Subagent'\)/);
});
