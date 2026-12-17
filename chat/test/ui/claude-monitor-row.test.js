// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Monitor's row on a Claude Code page as the Claude Code panel's new look draws it (media/claude-monitor-row.js,
 * its wiring in media/chat.js): named by its description, its box open from the start with "$ " and its command and its
 * timeout under it ("timeout 5m"), and once it started, the one line "Started in the background · 5m timeout · <id>" in
 * place of what the program said.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MR = require('../../media/claude-monitor-row.js');
const { at } = require('./page-order');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const INPUT = JSON.stringify({ description: 'Ping localhost twice', timeout_ms: 300000, command: 'ping -c 2 127.0.0.1' });
const STARTED = 'Monitor started (task b7xk2q9mw, expires in 5m unless the source ends first; you get one notice at expiry — re-arm if you still need the watch). You will be notified on each event. Keep working — do not poll or sleep. Events may arrive while you are waiting for the user — an event is not their reply.';

test('the row is named by what the Monitor watches, its description', () => {
  assert.deepEqual(MR.said(INPUT), { key: 'description', text: 'Ping localhost twice' });
  assert.equal(MR.said(JSON.stringify({ command: 'ping x' })), null, 'none without such a field');
  assert.equal(MR.said(JSON.stringify({ description: 'two\nlines', command: 'x' })), null, 'not one of several lines');
  assert.equal(MR.said(JSON.stringify({ description: 'y'.repeat(MR.SAID_MOST + 1), command: 'x' })), null, 'not one longer than the row holds');
  assert.equal(MR.said('not JSON'), null);
});

test('its box shows its command, and its timeout under it as a duration', () => {
  assert.equal(MR.command(INPUT), 'ping -c 2 127.0.0.1');
  assert.deepEqual(MR.fields(INPUT, false), [['timeout', '5m']], 'the description and the command are not fields of its box');
  assert.deepEqual(MR.fields(JSON.stringify({ description: 'd', command: 'c', timeout_ms: 90000, persistent: true }), false), [['timeout', '1m 30s'], ['persistent', 'true']]);
  assert.deepEqual(MR.fields(JSON.stringify({ command: 'c', timeout_ms: 1500 }), false), [['timeout_ms', '1500']], 'not a timeout of a part of a second');
  assert.equal(MR.command(JSON.stringify({ command: `a${String.fromCharCode(0x200b)}b` })), '', 'not a command with a character that draws nothing');
  assert.equal(MR.command(JSON.stringify({ command: '   ' })), '');
});

test('durations are written as the panel writes them, without zero parts at their end', () => {
  for (const [ms, words] of [[45000, '45s'], [60000, '1m'], [300000, '5m'], [3600000, '1h'], [5400000, '1h 30m'], [3661000, '1h 1m 1s'], [86400000, '1d'], [90000000, '1d 1h']]) {
    assert.equal(MR.duration(ms), words, String(ms));
  }
});

test('once started, what it printed is the panel\'s one line, and its box leaves out the timeout that line gives', () => {
  const s = MR.started(STARTED, 'done');
  assert.deepEqual(s, { taskId: 'b7xk2q9mw', note: '5m timeout' });
  assert.equal(MR.startedLine(s), 'Started in the background · 5m timeout · b7xk2q9mw');
  assert.deepEqual(MR.fields(INPUT, true), [], 'no fields left');
  assert.equal(MR.started(STARTED, 'error'), null, 'not a failed call');
  assert.equal(MR.started('Something else', 'done'), null);
  assert.deepEqual(MR.started(STARTED.replace('expires in 5m unless the source ends first; you get one notice at expiry — re-arm if you still need the watch', 'persistent'), 'done'), { taskId: 'b7xk2q9mw', note: 'persistent' });
});

test('chat.js draws a Monitor so on a Claude Code page only', () => {
  assert.match(PAGE, /const MR = AGENT === 'Claude Code' && window\.ClaudeMonitorRow \? window\.ClaudeMonitorRow : null;/);
  assert.match(PAGE, /if \(item\.name === 'Monitor' && MR\) \{ const s = MR\.said\(item\.input\); return \{ name: 'Monitor', summary: s \? s\.text : '', monitor: true \}; \}/);
  assert.match(PAGE, /const monitorCmd = MR && item\.name === 'Monitor' && prompt == null \? MR\.command\(item\.input\) : '';/);
  assert.match(PAGE, /if \(monitorCmd\) entry\.el\.classList\.add\('cc-shell'\);/, 'a shell call\'s box, "$ " and its command');
  assert.match(PAGE, /if \(MR && item\.name === 'Monitor' && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/);
  assert.match(PAGE, /monitorFields\(entry, monitorCmd \? MR\.fields\(item\.input, !!MR\.started\(result, item\.state\)\) : \[\]\);/);
  assert.match(PAGE, /const began = MR && it\.name === 'Monitor' && MR\.command\(it\.input\) \? MR\.started\(result, it\.state\) : null;\n\s*if \(began\) result = MR\.startedLine\(began\);/, 'what the box shows for what it printed');
  assert.match(PAGE, /if \(monitorCmd\) entry\.inBox\.classList\.toggle\('one-row', !blocked && MR\.oneRow\(monitorCmd\)\);/);
  assert.equal(MR.oneRow('ping -c 2 127.0.0.1'), true);
  assert.equal(MR.oneRow('x'.repeat(41)), false);
  assert.ok(at('claude-monitor-row.js') >= 0 && at('claude-monitor-row.js') < at('chat.js'));
});
