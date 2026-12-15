// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's card and details in the agent map, as the Claude Code panel draws them with Claude Code Plus: a running
 * one's card keeps Working for a screen reader while its step shows, and says Needs input with a red dot while a
 * request of its own waits (view-model childAsking, composer.js runningSubagentMeta, chat.js subItem); one that ended
 * keeps its prompt and tool calls in its details, found through the call that started it (chat.js rowOf).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const C = require('../../media/composer');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test("a request a Claude Code subagent makes for one of its own calls names that subagent; one for the conversation's own call does not", () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' },
    { type: 'turnStart', turnId: 't1', at: 1000 },
    { type: 'toolCall', id: 'ag1', name: 'Agent', input: { description: 'bg counter', prompt: 'Run it', subagent_type: 'general-purpose', run_in_background: true }, at: 1100 },
    { type: 'subagent', childId: 'ag1', title: 'bg counter', status: 'running', toolId: 'ag1', event: { type: 'toolCall', id: 'sb1', name: 'Bash', input: { command: 'touch x' } } },
    { type: 'permission', requestId: 'p1', toolId: 'sb1', request: { kind: 'command', tool: 'Bash', summary: 'touch x', command: 'touch x' } },
    { type: 'toolCall', id: 'm1', name: 'Bash', input: { command: 'ls' }, at: 1200 },
    { type: 'permission', requestId: 'p2', toolId: 'm1', request: { kind: 'command', tool: 'Bash', summary: 'ls', command: 'ls' } },
    { type: 'permission', requestId: 'p3', toolId: 'nobody', request: { kind: 'command', tool: 'Bash', summary: 'pwd', command: 'pwd' } },
  ], vm.initialState(), 2000);
  const asks = Object.fromEntries(s.items.filter((i) => i.kind === 'permission').map((i) => [i.requestId, i.subagent || null]));
  assert.deepEqual(asks, { p1: { childId: 'ag1', title: 'bg counter' }, p2: null, p3: null });
});

test('a running card says Needs input while its subagent waits on a request, else its step, with how long it has run', () => {
  const e = { startMs: 1000, tokens: 0 };
  assert.deepEqual(C.runningSubagentMeta(e, 'Bash · Create x', 6000, true), ['Needs input', '5s']);
  assert.deepEqual(C.runningSubagentMeta(e, 'Bash · Create x', 6000), ['Bash · Create x', '5s']);
  assert.deepEqual(C.runningSubagentMeta(e, '', 6000), ['Working', '5s'], 'Working before it has a step');
});

test("the page draws a waiting subagent's dot red and keeps Working for a screen reader while a step shows", () => {
  assert.match(PAGE, /const subWaiting = \(e\) => \[\.\.\.nodes\.values\(\)\]\.some\(\(n\) => n\.item && \(n\.item\.kind === 'permission' \|\| n\.item\.kind === 'question'\) && !n\.item\.decision\n\s*&& n\.item\.subagent && n\.item\.subagent\.childId === e\.id\);/);
  assert.match(PAGE, /C\.runningSubagentMeta\(e, subStep\(e\), hostNow\(\), subWaiting\(e\)\)/, 'the card says Needs input, each tick asking again');
  assert.match(PAGE, /mapCard\('subagent', waiting \? 'waiting' : subDot\(e\), title, meta,/);
  assert.match(PAGE, /if \(!e\.ended && !waiting && subStep\(e\)\) c\.querySelector\('\.map-line'\)\.append\(el\('span', 'map-said', 'Working'\)\);/);
  assert.match(CSS, /\.map-said \{\n\s*position: absolute;\n\s*width: 1px;\n\s*height: 1px;\n\s*overflow: hidden;\n\s*white-space: nowrap;\n\s*clip-path: inset\(50%\);/);
});

test("a running subagent's details say Needs input while a request of its own waits, as its card does", () => {
  const detail = /function subDetail\(e\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(detail, /const state = \(\) => \[e\.ended \? SUB_STATE\[e\.status\] \|\| 'Finished' : subWaiting\(e\) \? 'Needs input' : 'Working',/,
    'the first words of the details, asked again on each tick');
  assert.match(detail, /out\.push\(tickedMeta\(state\)\);/);
});

test("an ended subagent's details find the call that started it in the log, for its prompt and tool calls", () => {
  const rowOf = /function rowOf\(e\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(rowOf, /if \(\(b && b\.itemId\) \|\| kind !== 'subagent' \|\| AGENT === 'Codex'\) return \(b && b\.itemId\) \|\| '';/, 'a running one by the background items, as before');
  assert.match(rowOf, /\(it\.kind === 'tool' && it\.child && it\.child\.childId === e\.id\) \|\| \(it\.kind === 'subagent' && it\.childId === e\.id\)\)\) return it\.id;/);
  const detail = /function subDetail\(e\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(detail, /const \{ row, item, child \} = subRow\(e\);/, 'its prompt and tool calls come from that call');
  assert.ok(detail.indexOf("if (e.ended && e.summary) out.push(el('pre', 'map-full', String(e.summary)));") < detail.indexOf("subFold(`${e.key}:prompt`"), 'the report before the prompt');
});

