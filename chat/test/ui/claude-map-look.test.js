// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode chat pages, the agent map follows the current design of the Claude Code panel
 * (media/claude-map-look.js and its style sheet). The pill has hover text. Its label is split into segments after the
 * diagram icon so a narrow footer can show just the icon and count. The current conversation fits on one line. A
 * subagent waiting on its own command has a status label in its row. The subagent details show its status and report,
 * keep its prompt collapsed, and display its tool calls with a dot and an end marker. The map counts a Monitor that
 * runs a script as a shell task and shows its command.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/claude-map-look.js');
const D = require('../../media/agent-map-detail.js');
const F = require('../../media/composer-fit.js');
const { at } = require('./page-order');

const CSS = fs.readFileSync(path.join(__dirname, '../../media/claude-map-look.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const FIT = fs.readFileSync(path.join(__dirname, '../../media/composer-fit.js'), 'utf8');
const rule = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};
const SQUEEZED = ':is(#tools[data-fit="1"][data-squeeze~="agents"], #tools[data-lowered~="agents"])';

test("the pill's words split as the panel splits them: the count, the words after it, and a trailing failed", () => {
  assert.deepEqual(L.pillParts('2 tasks'), { count: '2', rest: ' tasks', tail: '' });
  assert.deepEqual(L.pillParts('1 agent · 1 detached'), { count: '1', rest: ' agent · 1 detached', tail: '' });
  assert.deepEqual(L.pillParts('Agents'), { count: '', rest: 'Agents', tail: '' }, 'with no count only the mark and the dot are left');
  assert.deepEqual(L.pillParts('1 agent failed'), { count: '1', rest: ' agent', tail: ' failed' });
  assert.deepEqual(L.pillParts(''), { count: '', rest: '', tail: '' });
});

test("the pill's hover text is the panel's sentence alone, and its name the whole line", () => {
  assert.equal(L.pillTip('Background tasks are running · Click to open the agent map'), 'Background tasks are running · Click to open the agent map');
  assert.match(CHAT, /if \(ML\) \{\n\s*const words = bgSum\.textContent;\n\s*bgSum\.title = ML\.pillTip\(tip\);/, 'no first line of the pill\'s own words');
  assert.match(CHAT, /rest\.dataset\.pillRest = '';/);
  assert.match(CHAT, /bgSum\.replaceChildren\(mark, line\);\n\s*bgSum\.setAttribute\('aria-label', `\$\{words\} · \$\{tip\}`\);/, 'squeezed, a screen reader still hears the whole line');
  assert.match(CHAT, /const ML = AGENT !== 'Codex' \? window\.ClaudeMapLook \|\| null : null;/, 'not on a Codex page, which keeps Codex Plus\'s pill');
});

test('a footer that does not fit squeezes the pill after the watch\'s mark and before its minutes, and the narrow box lifts it or squeezes it first', () => {
  assert.deepEqual(F.SQUEEZES, ['clock', 'agents', 'countdown']);
  assert.deepEqual(F.wide((stage, squeeze) => stage === 1 && squeeze.includes('agents'), (s) => s === 'agents'), { stage: 1, squeeze: ['agents'] });
  assert.deepEqual(F.wide((stage, squeeze) => stage === 1 && squeeze.length === 2, () => true), { stage: 1, squeeze: ['clock', 'agents'] });
  assert.match(FIT, /return lineFits\(stage\); \}, hasSqueeze\);/);
  /* On the narrow box's lines the pill moves up where the model's line has 8em of room, and drops its words first where
     the pill is wider than that. */
  const row = { off: false, modeCut: 0, modeShown: 80, font: 13, warm: false, readings: 0, room: 150, roomNoWord: 150, wordCut: false };
  assert.equal(F.next({ ...row, agents: 70, em8: 104, rest: true }, []), 'agents-up');
  assert.equal(F.next({ ...row, agents: 170, em8: 104, rest: true }, []), 'agents', 'wider than the room: the count alone');
  assert.equal(F.next({ ...row, agents: 50, em8: 104, rest: false }, ['agents']), 'agents-up', 'then up');
  assert.equal(F.next({ ...row, agents: 70, em8: 104, rest: true, room: 90 }, []), null, 'no room for 8em: it stays');
  assert.equal(F.next({ ...row, agents: 0, em8: 104, rest: true }, ['agents-up']), null, 'once up, nothing more for it');
  assert.equal(F.next(row, []), null, 'a page with no pill picks as before');
  assert.match(FIT, /const bg = document\.body\.dataset\.agent === 'Claude Code' \? document\.getElementById\('background'\) : null;/, 'only on a Claude Code page');
});

test('squeezed, the pill is its diagram mark, its dot and its count, 3px apart, 7px of room at its right', () => {
  assert.match(rule('body[data-agent="Claude Code"] #background > summary > .bg-mark'), /display: none;/);
  assert.match(rule(`body[data-agent="Claude Code"] ${SQUEEZED} > #background.pill`), /padding: 0 7px 0 0;/);
  assert.match(rule(`body[data-agent="Claude Code"] ${SQUEEZED} > #background > summary`), /display: flex;[\s\S]*gap: 3px;/);
  assert.match(rule(`body[data-agent="Claude Code"] ${SQUEEZED} > #background > summary::before`), /order: 1;/, 'the dot after the mark');
  const mark = rule(`body[data-agent="Claude Code"] ${SQUEEZED} > #background > summary > .bg-mark`);
  assert.match(mark, /display: block;[\s\S]*width: 16px;[\s\S]*height: 16px;[\s\S]*margin-left: 3px;[\s\S]*background: currentColor;/);
  assert.match(rule(`body[data-agent="Claude Code"] ${SQUEEZED} > #background [data-pill-rest]`), /display: none;/);
  assert.match(CSS, /#tools:is\(\[data-lowered~="agents-up"\], \[data-lowered~="pills"\]\) > #background \{\n\s*order: 3;/, 'up after the model\'s name, with the readings, by the agents-up or the pills step');
});

test("this conversation's row says Main agent, the model and the context on one line, cut short at its edge", () => {
  const r = rule('body:not([data-agent="Codex"]) .map-tree > .map-card.map-main > .map-meta');
  for (const d of ['display: block;', 'white-space: nowrap;', 'overflow: hidden;', 'text-overflow: ellipsis;', 'clip-path: none;', 'margin-left: 15px;']) assert.ok(r.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .map-tree > .map-card.map-main > .map-meta > .map-part'), /display: inline;/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-tree > .map-card.map-main > .map-meta .map-sep'), /position: static;/, 'its dots in the line');
});

test("a row's time is on its title's line, level with it, and a subagent's tokens under it", () => {
  assert.match(rule('body:not([data-agent="Codex"]) .map-card.map-row > .map-meta.map-nums'), /align-self: start;/, "a background task's lone time not between the two lines");
  assert.match(rule('body:not([data-agent="Codex"]) .map-card.map-row > .map-meta.map-nums > .map-part:first-child'), /line-height: calc\(var\(--vscode-chat-font-size, 13px\) \* 1\.4\);/,
    "the title's line, 1.4 of the chat's size");
});

test("lifted on the narrow box's lines, the pill comes right after the model's name", () => {
  assert.match(CSS, /#tools:is\(\[data-lowered~="agents-up"\], \[data-lowered~="pills"\]\)\[data-lowered~="readings"\] :is\(#ring, \.cl-cache\),\n\s*body\[data-agent="Claude Code"\] #tools:is\(\[data-lowered~="agents-up"\], \[data-lowered~="pills"\]\)\[data-lowered~="menu"\] :is\(#slashBtn, #historyBtn, #infoBtn, #focusBtn, #sound\) \{\n\s*order: 4;/);
  assert.match(CSS, /#tools:is\(\[data-lowered~="agents-up"\], \[data-lowered~="pills"\]\) \.ctx-pill \{\n\s*order: 5;/);
  assert.match(CSS, /#tools:is\(\[data-lowered~="agents-up"\], \[data-lowered~="pills"\]\) > #subBtn \{\n\s*order: 5;/, 'the subagent filter\'s pill last, after the selection\'s pill');
});

test("a subagent that handed back its report while a command of its own runs says Waiting on its row", () => {
  assert.equal(L.rowWord({ parked: true }, false), 'Waiting');
  assert.equal(L.rowWord({ parked: true }, true), '', 'Needs input while a request of its own waits');
  assert.equal(L.rowWord({ parked: true, ended: true }, false), '');
  assert.equal(L.rowWord({}, false), '');
  assert.match(CHAT, /asRow\(c, meta, \(\) => MX\.subNumbers\(e, hostNow\(\), C\.tokenText\), ML \? ML\.rowWord\(e, waiting\) :/);
  assert.match(CHAT, /: ML && MX && e\.parked === true \? MX\.PARKED : 'Working'\);/, 'and Waiting on background work in its details');
});

test("a subagent's tool calls end Done, Failed or Stopped, by the names the panel gives its own tools", () => {
  assert.equal(L.callEnd({ state: 'done' }, false), 'Done');
  assert.equal(L.callEnd({ state: 'error' }, false), 'Failed');
  assert.equal(L.callEnd({ state: 'aborted' }, true), 'Stopped');
  assert.equal(L.callEnd({ state: 'running' }, true), '', 'still running while its subagent works');
  assert.equal(L.callEnd({ state: 'running' }, false), 'Stopped', 'left running when its subagent ended');
  assert.equal(L.callName('SubagentHandback'), 'Send report');
  assert.equal(L.callName('ToolSearch'), 'Search tools');
  assert.equal(L.callName('Bash'), 'Bash');
  assert.equal(L.callAlone('SubagentHandback'), true, 'Send report says nothing after its name');
  assert.equal(L.callAlone('Bash'), false);
  assert.match(CHAT, /if \(t\.summary && !ML\.callAlone\(t\.name\)\) words\.append\(' ', el\('span', 'map-tool-sum', String\(t\.summary\)\)\);/);
});

test("a subagent's details: its state in the strong text colour, its report in claude-report-view.js's view, its prompt collapsed, each call after a dot", () => {
  assert.match(CHAT, /const state = \(\) => \[ML \? el\('span', 'map-state', word\(\)\) : word\(\),/);
  assert.match(CHAT, /if \(e\.ended && e\.summary && RVW\) \{\n\s*out\.push\(RVW\.report\(document, String\(e\.summary\)/);
  assert.match(CHAT, /subFold\(`\$\{e\.key\}:prompt`, 'Prompt', \[el\('pre', 'map-full', prompt\)\], !ML\)/);
  assert.match(CHAT, /li\.dataset\.end = end;/);
  assert.match(CHAT, /if \(end && end !== 'Done'\) li\.append\(el\('b', 'map-tool-end', end\)\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-sub:not(.map-me-detail):not(.map-task-detail) > .map-meta .map-state'), /color: var\(--cc-ink-strong\);[\s\S]*font-weight: 600;/);
  assert.doesNotMatch(CSS, /\.map-report\b/, "the report keeps claude-report-view.css's look");
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls .map-tool-dot'), /width: 7px;[\s\S]*height: 7px;[\s\S]*border-radius: 50%;[\s\S]*box-shadow: inset 0 0 0 1\.5px var\(--cc-dialog-quiet, var\(--cc-quiet\)\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > [data-end="Done"] > .map-tool-dot'), /background: var\(--cc-success-mark\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > [data-end="Failed"] > .map-tool-dot'), /background: var\(--cc-error-mark\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > [data-end=""] > .map-tool-dot'), /background: var\(--map-working-mark\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls .map-tool-name'), /color: var\(--cc-dialog-quiet, var\(--cc-quiet\)\);[\s\S]*font-weight: 400;/);
});

test('a Monitor that runs a script is a shell task with its command, one that watches an MCP server or a socket a monitor', () => {
  assert.match(CHAT, /const TASK_WORDS = \{ shell: 'shell', monitor: 'shell', monitor_mcp: 'monitor', monitor_ws: 'monitor',/);
  assert.equal(D.commandOf({ kind: 'command', taskKind: 'monitor', commandLine: 'tail -f app.log' }, 'Claude Code'), 'tail -f app.log');
  assert.equal(D.commandOf({ kind: 'command', taskKind: 'monitor_mcp', commandLine: 'x' }, 'Claude Code'), '');
});

test('the page loads the file before chat.js and its sheet after the ones whose rules it replaces', () => {
  assert.ok(at('claude-map-look.js') > at('claude-map-states.js') && at('claude-map-look.js') < at('kit.js'));
  for (const sheet of ['chat.css', 'agent-map-detail.css', 'claude-map-states.css', 'claude-look.css']) assert.ok(at('claude-map-look.css') > at(sheet), sheet);
});

test("a subagent's details say background or foreground as the engine says where its task runs, kept once it ended", async () => {
  const { mapOf } = require('../../src/host/agent-map');
  const { createSessionManager } = require('../../src/host/session-manager');
  const listeners = new Set();
  /* A Claude Code conversation, which keeps every finished subagent (session-manager.js keepsEveryEnd()). */
  const conv = { engine: 'claude', on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, send: () => Promise.resolve(), abort() {}, dispose() {} };
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const manager = createSessionManager({ makeConversation: async () => conv, info: async (id) => ({ id, cwd: '/w', status: 'idle' }), isLooking: () => false, now: () => 5000 });
  await manager.open('s9');
  const place = () => mapOf(manager.snapshot('s9'), [], { signals: false, engine: false }).subagents.map((s) => [s.title, s.ended === true, s.backgrounded]);
  fire({ type: 'subagent', childId: 'toolu_f', title: 'fg worker', status: 'running', toolId: 'toolu_f', at: 110 });
  assert.deepEqual(place(), [['fg worker', false, undefined]], 'nothing said yet');
  fire({ type: 'subagent', childId: 'toolu_f', title: 'fg worker', status: 'running', toolId: 'toolu_f', backgrounded: false, at: 120 });
  assert.deepEqual(place(), [['fg worker', false, false]], 'in the foreground');
  fire({ type: 'subagent', childId: 'toolu_f', title: 'fg worker', status: 'running', toolId: 'toolu_f', tokens: 900, at: 125 });
  assert.deepEqual(place(), [['fg worker', false, false]], 'a later event that says nothing of it keeps it');
  fire({ type: 'subagent', childId: 'toolu_f', title: 'fg worker', status: 'running', toolId: 'toolu_f', backgrounded: true, at: 130 });
  assert.deepEqual(place(), [['fg worker', false, true]], 'moved to the background');
  fire({ type: 'subagent', childId: 'toolu_f', title: 'fg worker', status: 'done', toolId: 'toolu_f', at: 140 });
  assert.deepEqual(place(), [['fg worker', true, true]], 'kept once it ended');
  fire({ type: 'subagent', childId: 'toolu_r', title: 'bg reporter', status: 'running', toolId: 'toolu_r', backgrounded: true, at: 150 });
  fire({ type: 'subagent', childId: 'toolu_r', title: 'bg reporter', status: 'done', toolId: 'toolu_r', summary: 'REPORT', at: 160 });
  assert.deepEqual(place().find((x) => x[0] === 'bg reporter'), ['bg reporter', true, true], 'one that ended with a report keeps it too');
  manager.dispose && manager.dispose();
  assert.match(CHAT, /const place = e\.backgrounded === true \? 'background' : e\.backgrounded === false \? 'foreground' : inputField\(item, 'run_in_background'\) === true \? 'background' : '';/,
    'the details write it, or background where the call asked for it and the engine said nothing');
});

test("a subagent's tool call ends in the engine's word where it gave one, and a Read is its file's name, a link that opens it", () => {
  for (const w of ['Not delivered', 'Withheld', 'Declined', 'Stopped', 'Interrupted', 'Not run', 'Blocked']) assert.equal(L.callEnd({ state: 'error', end: w }, false), w);
  assert.equal(L.callEnd({ state: 'done', end: 'Not delivered' }, false), 'Not delivered', 'a message that did not go though its call did not fail');
  assert.equal(L.callEnd({ state: 'error', end: 'Something else' }, false), 'Failed', 'a word the panel does not use is not drawn');
  assert.equal(L.callEnd({ state: 'running', end: 'Blocked' }, true), '', 'running, no end yet');
  assert.equal(L.fileName('/w/notes/README.md'), 'README.md');
  assert.equal(L.fileName('C:\\w\\notes\\a.txt'), 'a.txt');
  assert.match(CHAT, /if \(t\.name === 'Read' && t\.path\) \{\n\s*const link = el\('a', 'map-tool-sum map-tool-file', ML\.fileName\(t\.path\)\);/);
  assert.match(CHAT, /const toolFile = e\.target\.closest\('\.map-tool-file'\);\n\s*if \(toolFile\) \{ e\.preventDefault\(\); api\.postMessage\(\{ type: 'openFile', path: toolFile\.dataset\.path \|\| '', line: 0, col: 0 \}\); return; \}/);
  const VM = fs.readFileSync(path.join(__dirname, '../../src/ui/view-model.js'), 'utf8');
  assert.match(VM, /const file = e\.name === 'Read' && e\.input && typeof e\.input\.file_path === 'string' \? e\.input\.file_path\.slice\(0, 4096\) : '';/, 'the step keeps its whole path');
  assert.match(VM, /\.\.\.\(typeof e\.end === 'string' && e\.end \? \{ end: e\.end\.slice\(0, 40\) \} : \{\}\)/, 'and the end the engine gave it');
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls .map-tool-file'), /color: var\(--cm-link, var\(--vscode-textLink-foreground\)\);/);
  assert.match(CSS, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \.map-calls \.map-tool-file \{\n\s*text-decoration: underline;/, 'underlined in a high contrast theme');
  assert.match(rule('body.vscode-dark:not(.vscode-high-contrast):not([data-agent="Codex"]) .map-calls .map-tool-file'), /color: oklab\(from var\(--cm-link, var\(--vscode-textLink-foreground\)\) max\(l, \.76\) a b \/ 1\);/, 'lit in a dark theme');
  const pill = rule('body:not([data-agent="Codex"]) .map-calls .map-tool-end');
  for (const d of ['--cc-outcome-share: 17%;', 'border-radius: 1em;', 'padding-inline: .5em;', 'font-weight: 500;', 'margin: calc(var(--vscode-chat-font-size, 13px) * .75 - .625em) 0 0 auto;']) assert.ok(pill.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > [data-end="Failed"] > .map-tool-end'), /--cc-outcome-ink: var\(--cc-error-mark\);\n\s*--cc-outcome-share: 24%;/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > :is([data-end="Blocked"], [data-end="Not delivered"]) > .map-tool-end'), /--cc-outcome-ink: var\(--cc-warning-mark\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .map-calls > :is([data-end="Blocked"], [data-end="Not delivered"]) > .map-tool-dot'), /background: var\(--cc-warning-mark\);/);
});
