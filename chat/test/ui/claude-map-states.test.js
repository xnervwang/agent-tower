// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's states as the Claude Code panel draws them (media/claude-map-states.js and its sheet):
 * the pill's hover once nothing runs, the dot of the conversation's own row, and the rules for a slash command's name
 * in a message, for the compaction line and the plan bar under the pointer, for the map's running marks and for the
 * red of a wait for you on the pill and in the map.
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

test('the pill says no agent works once nothing of the map runs', () => {
  assert.equal(S.idleTip({ shown: true, subagents: [] }), 'No agents are working · Click to open the agent map');
  assert.equal(S.idleTip({ shown: true, subagents: [{ ended: true }] }), 'No agents are working · Click to open the agent map');
  assert.equal(S.idleTip({ shown: true, subagents: [{ ended: true }, { ended: true }] }), '2 agents, none working · Click to open the agent map');
  assert.equal(S.idleTip(null), 'No agents are working · Click to open the agent map');
});

test('the conversation row is drawn as its tab: red while it waits, working while its turn runs, a ring only once the turn has ended', () => {
  assert.equal(S.meDot({ dot: 'working' }, []), 'working');
  assert.equal(S.meDot({ dot: 'waiting' }, [{ ended: true }]), 'waiting');
  assert.equal(S.meDot({ dot: 'waiting' }, [{ dot: 'working' }]), 'waiting');
  assert.equal(S.meDot({ dot: 'background' }, []), 'background');
  assert.equal(S.meDot({ dot: 'stopped' }, [{ key: 'a', dot: 'working' }]), 'background');
  assert.equal(S.meDot({ dot: 'stopped' }, [{ key: 'a', ended: true }, { key: 'b', dot: 'stopped' }]), 'stopped');
  assert.equal(S.meDot({}, []), 'stopped');
  /* A subagent it started runs during its turn: the row shows the turn, working. */
  assert.equal(S.meDot({ dot: 'working' }, [{ dot: 'working' }]), 'working');
  assert.equal(S.meDot({ dot: 'working' }, [{ dot: 'working' }], [{ dot: 'working' }]), 'working');
  assert.equal(S.meDot.length, 2);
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

test('no page rule sets the plan bar\'s border on hover, so its own focus colour shows in every theme', () => {
  assert.doesNotMatch(CSS, /\[data-agent-tower-plan-bar\]:hover/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'plan-bar.js'), 'utf8'),
    /\[' \+ MARK \+ '\]:hover\{border-color:var\(--vscode-focusBorder, #007fd4\)\}/);
});

test('a slash command name is semibold in the editor font at nine tenths of the size', () => {
  assert.match(rule('.msg [data-command-name]'), /font:\s*600 calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\) \/ 1 var\(--vscode-editor-font-family/);
});

test('the map marks running items in the green of the tab marks and rings the conversation row in that green, 3px wide', () => {
  assert.match(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .map-dialog'), /--map-working-mark:\s*#22c55e/);
  assert.match(rule('.map-main .map-dot.dot-background'), /box-shadow:\s*inset 0 0 0 calc\(3px \/ 1\.71429\) #22c55e/);
});

test('while the conversation waits for you, the pill and the map\'s dots are the fixed red of the tab marks, as on a Codex page', () => {
  assert.match(rule('body[data-agent="Claude Code"] #background[data-dot="waiting"] > summary::before'), /background:\s*#ef4444/);
  assert.ok(CSS.includes('body[data-agent="Claude Code"] .map-dot.dot-waiting'), 'the map\'s waiting dots share the rule');
  assert.match(rule('body[data-agent="Claude Code"] .map-dot.dot-waiting'), /background:\s*#ef4444/);
});

test('the page loads the sheet and the script where their rules and calls apply', () => {
  assert.ok(at('claude-map-states.css') > at('agent-map-detail.css'));
  assert.ok(at('claude-map-states.css') > at('claude-look.css'));
  assert.ok(at('claude-map-states.js') >= 0 && at('claude-map-states.js') < at('chat.js'));
  assert.match(CHAT, /MS \? MS\.meDot\(me, entriesOf\(m\)\) :/);
  assert.match(CHAT, /MS && dot === 'idle' \? MS\.idleTip\(m\)/);
  /* A sent slash command's name is drawn once, by userWords (claude-sent-command.test.js), not drawn over again. */
  assert.equal(S.commandParts, undefined);
  assert.doesNotMatch(CHAT, /commandParts/);
});
