// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's states as the Claude Code panel draws them (media/claude-map-states.js and its sheet):
 * a slash command's name in a message, the pill's hover once nothing runs, the dot of the conversation's own row, and
 * the rules for the compaction line and the plan bar under the pointer and for the map's running marks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-map-states.js');
const { at } = require('./page-order');

const CSS = fs.readFileSync(path.join(__dirname, '../../media/claude-map-states.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const rule = (sel) => {
  const i = CSS.indexOf(sel);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};

test('a message that runs a listed slash command splits into its name and the rest', () => {
  const names = [{ name: 'compact' }, { name: 'review' }];
  assert.deepEqual(S.commandParts('/compact', names), { name: '/compact', rest: '' });
  assert.deepEqual(S.commandParts('/compact keep the plan', names), { name: '/compact', rest: ' keep the plan' });
  assert.deepEqual(S.commandParts('/review\nnow', ['/review']), { name: '/review', rest: '\nnow' });
  assert.equal(S.commandParts('/compacted', names), null);
  assert.equal(S.commandParts('please /compact', names), null);
  assert.equal(S.commandParts('/', names), null);
  assert.equal(S.commandParts('/compact', []), null);
});

test('the pill says no agent works once nothing of the map runs', () => {
  assert.equal(S.idleTip({ shown: true, subagents: [] }), 'No agents are working · Click to open the agent map');
  assert.equal(S.idleTip({ shown: true, subagents: [{ ended: true }] }), 'No agents are working · Click to open the agent map');
  assert.equal(S.idleTip({ shown: true, subagents: [{ ended: true }, { ended: true }] }), '2 agents, none working · Click to open the agent map');
  assert.equal(S.idleTip(null), 'No agents are working · Click to open the agent map');
});

test('the conversation row is ringed while only work it started runs', () => {
  assert.equal(S.meDot({ dot: 'working' }, []), 'working');
  assert.equal(S.meDot({ dot: 'waiting' }, [{ ended: true }]), 'working');
  assert.equal(S.meDot({ dot: 'stopped' }, [{ key: 'a', dot: 'working' }]), 'background');
  assert.equal(S.meDot({ dot: 'stopped' }, [{ key: 'a', ended: true }, { key: 'b', dot: 'stopped' }]), 'stopped');
  assert.equal(S.meDot({}, []), 'stopped');
  /* Its turn runs while a subagent it started runs: the work is the subagent's, a ring. */
  assert.equal(S.meDot({ dot: 'working' }, [{ dot: 'working' }], [{ dot: 'working' }]), 'background');
  assert.equal(S.meDot({ dot: 'working' }, [{ dot: 'working' }], [{ ended: true }]), 'working');
  assert.equal(S.meDot({ dot: 'waiting' }, [], [{ dot: 'working' }]), 'working');
});

test('a subagent that finished is told from one that failed or was stopped', () => {
  assert.equal(S.finished({ ended: true, status: 'completed' }), true);
  assert.equal(S.finished({ ended: true }), true);
  assert.equal(S.finished({ ended: true, status: 'failed' }), false);
  assert.equal(S.finished({ ended: true, status: 'stopped' }), false);
  assert.equal(S.finished({ dot: 'working' }), false);
  assert.match(rule('body[data-agent="Claude Code"] .map-dot.dot-idle.dot-done'), /background:\s*var\(--cc-success-mark\);\s*opacity:\s*1/);
  assert.match(CHAT, /if \(MS && MS\.finished\(e\)\) c\.querySelector\('\.map-dot'\)\.classList\.add\('dot-done'\)/);
  assert.match(CHAT, /dot-\$\{subDot\(shown\)\}\$\{MS && MS\.finished\(shown\) \? ' dot-done' : ''\}/);
});

test('the compaction line takes the primary ink under the pointer', () => {
  assert.match(rule('.compaction.has-summary > .compaction-line:hover'), /color:\s*var\(--cc-primary\)/);
});

test('the plan bar keeps its border under the pointer outside a high contrast theme', () => {
  const sel = 'body:not([data-agent="Codex"]):not(.vscode-high-contrast):not(.vscode-high-contrast-light) #dock > [data-agent-tower-plan-bar]:hover';
  assert.match(rule(sel), /border-color:\s*var\(--vscode-input-border/);
});

test('a slash command name is semibold in the editor font at nine tenths of the size', () => {
  assert.match(rule('.msg [data-command-name]'), /font:\s*600 calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\) \/ 1 var\(--vscode-editor-font-family/);
});

test('the map marks what runs in the tab marks\' green and rings the conversation row in it', () => {
  assert.match(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .map-dialog'), /--map-working-mark:\s*#22c55e/);
  assert.match(rule('.map-main .map-dot.dot-background'), /border:\s*calc\(2px \/ 1\.71429\) solid #22c55e/);
});

test('the page loads the sheet and the script where their rules and calls apply', () => {
  assert.ok(at('claude-map-states.css') > at('agent-map-detail.css'));
  assert.ok(at('claude-map-states.css') > at('claude-look.css'));
  assert.ok(at('claude-map-states.js') >= 0 && at('claude-map-states.js') < at('chat.js'));
  assert.match(CHAT, /MS\.meDot\(me, entriesOf\(m\), m \? listOf\(m\.subagents\) : \[\]\)/);
  assert.match(CHAT, /MS && dot === 'idle' \? MS\.idleTip\(m\)/);
  assert.match(CHAT, /MS\.commandParts\(item\.text, commands\)/);
});
