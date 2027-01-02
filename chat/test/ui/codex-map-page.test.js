// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of a Codex conversation's agent map: the pill's words and dot (media/composer.js), the second lines of
 * the wake-up's and the goal's cards, and how media/chat.js and media/chat.css draw their sections.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
const wake = (o = {}) => ({ key: 'wakeup:t', kind: 'wakeup', id: 't', prompt: 'Check the build', everyMinutes: 10, nextMs: 1000, expiresMs: 2000, paused: false, ...o });
const goal = (o = {}) => ({ key: 'goal', kind: 'goal', status: 'active', objective: 'Ship it', tokensUsed: 12345, tokenBudget: 50000, actions: ['pause', 'clear'], ...o });

test("the pill counts codex exec runs and what is scheduled after the other work, and ends with the goal's word", () => {
  assert.equal(C.mapSummary(map({ codexExec: [{}] })), '1 codex exec');
  assert.equal(C.mapSummary(map({ codexExec: [{}, {}] })), '2 codex exec', 'codex exec has no plural');
  assert.equal(C.mapSummary(map({ wakeups: [wake()] })), '1 scheduled');
  assert.equal(C.mapSummary(map({ goal: goal() })), 'goal');
  assert.equal(C.mapSummary(map({ subagents: [{}], detached: [{}], background: [{}], codexExec: [{}], wakeups: [wake()], goal: goal({ status: 'paused' }) })),
    '1 subagent · 1 detached · 1 command · 1 codex exec · 1 scheduled · goal paused');
  assert.deepEqual(Object.keys(C.GOAL_SHORT).map((s) => C.mapSummary(map({ goal: goal({ status: s }) }))),
    ['goal', 'goal paused', 'goal stalled', 'goal: usage limit', 'goal: budget spent', 'goal done']);
  assert.equal(C.mapSummary(map({ goal: goal({ status: 'brandNew' }) })), 'goal', 'a status Codex adds later');
  assert.equal(C.mapSummary(map({ subagents: [{}], background: [{}, {}] })), '1 subagent · 2 commands', "OpenCode's map reads as before");
});

test("the pill's dot: red while the conversation waits, green while work runs, orange for a wake-up alone, grey otherwise", () => {
  assert.equal(C.mapDot(map({ me: { dot: 'waiting' }, wakeups: [wake()] })), 'waiting');
  assert.equal(C.mapDot(map({ detached: [{}] })), 'working');
  assert.equal(C.mapDot(map({ codexExec: [{}], wakeups: [wake()] })), 'working', 'running work before the timer');
  assert.equal(C.mapDot(map({ wakeups: [wake()] })), 'timer');
  assert.equal(C.mapDot(map({ wakeups: [wake({ paused: true })] })), 'idle', 'a paused wake-up sends nothing');
  assert.equal(C.mapDot(map({ goal: goal() })), 'idle');
  assert.equal(C.mapDot(map({ me: { dot: 'working' }, goal: goal() })), 'idle', 'a turn is not work left running');
  assert.equal(C.mapDot(null), '');
  assert.equal(C.mapDot({ ...map({ detached: [{}] }), shown: false }), '');
});

test("the second lines of the goal's and the wake-up's cards", () => {
  assert.deepEqual(C.goalMeta(goal()), ['in progress', '12,345 of 50,000 tokens']);
  assert.deepEqual(C.goalMeta(goal({ status: 'budgetLimited', tokenBudget: 0, tokensUsed: 7 })), ['budget spent', '7 tokens, no budget']);
  assert.deepEqual(Object.keys(C.GOAL_STATE).map((s) => C.goalMeta(goal({ status: s }))[0]),
    ['in progress', 'paused', 'stalled', 'stopped at the usage limit', 'budget spent', 'done']);
  assert.deepEqual(C.goalMeta(null), ['goal', '0 tokens, no budget']);
  const stamp = (ms) => `t${ms}`;
  assert.deepEqual(C.wakeupMeta(wake(), stamp), ['every 10 min', 'next t1000', 'until t2000']);
  assert.deepEqual(C.wakeupMeta(wake({ paused: true, nextMs: 0 }), stamp), ['every 10 min', 'paused until a turn starts', 'until t2000']);
  assert.deepEqual(C.wakeupMeta(wake({ nextMs: 0, expiresMs: 0 }), stamp), ['every 10 min']);
  assert.equal(C.firstLine('\n  \n  Check the build  \nthen report'), 'Check the build');
  assert.equal(C.firstLine(''), '');
});

test('the page draws the wake-up and goal sections only from their fields, with their cards opening to the whole text', () => {
  assert.match(PAGE, /if \(wakes\.length\) body\.append\(mapSection\('map-wakeups', 'Wake-ups', wakes\.length, WAKE_NOTE, wakes\.map\(wakeupItem\)\)\);/);
  assert.match(PAGE, /if \(m\.goal && typeof m\.goal === 'object'\) body\.append\(mapSection\('map-goal', 'Goal', 1, GOAL_NOTE, \[goalItem\(m\.goal\)\]\)\);/);
  assert.ok(PAGE.indexOf("'map-work', 'Work left running'") < PAGE.indexOf("'map-wakeups', 'Wake-ups'")
    && PAGE.indexOf("'map-wakeups', 'Wake-ups'") < PAGE.indexOf("'map-goal', 'Goal'"), "in this order: work, wake-ups, goal");
  assert.match(PAGE, /const GOAL_NOTE = 'Codex starts another turn each time the conversation is idle, until the goal is done\. Click it to read the goal\.';/);
  assert.match(PAGE, /const WAKE_NOTE = 'Sent when the conversation is idle\. Click one to read its prompt\.';/);
  assert.match(PAGE, /foldCard\('wakeup', w\.paused \? 'idle' : 'timer'/, 'a wake-up that will be sent has the orange dot, a paused one the grey');
  assert.match(PAGE, /foldCard\('goal', 'idle'/);
  assert.match(PAGE, /return withActs\(card, w\.key, \['remove'\]\);/);
  assert.match(PAGE, /return withActs\(card, g\.key, Array\.isArray\(g\.actions\) \? g\.actions : \[\]\);/, "the goal's buttons are the ones it offers");
  assert.match(PAGE, /api\.postMessage\(\{ type: 'mapAction', key, action: act\.dataset\.act \}\);/);
  assert.match(PAGE, /m\.type === 'mapAction'\) \{\n\s+acting\.delete\(String\(m\.key \|\| ''\)\);/, 'the buttons come back once the extension answers');
  assert.match(PAGE, /const dot = C\.mapDot\(m, inTurn, failures, AGENT\) \|\| 'working';/);
  assert.match(PAGE, /\.\.\.listOf\(m\.runs\), \.\.\.listOf\(m\.codexExec\),\n\s*\.\.\.listOf\(m\.claudeWorkers\), \.\.\.listOf\(m\.claudeBg\)\];/, 'a codex exec, a claude -p worker and a claude --bg session are work left running');
  assert.match(PAGE, /codexExec: 'codex exec'/);
});

test('Codex gets its own words for the work it stops, and OpenCode and Antigravity keep their own', () => {
  assert.match(PAGE, /const ENGINE_STOP_TIP = AGENT === 'Claude Code' \? 'Asks Claude Code to stop it\.' : AGENT === 'OpenCode' \? 'Asks OpenCode to stop it\.'\n\s*: AGENT === 'Antigravity' \? 'Asks Antigravity to stop it\.' : 'Asks Codex to stop it\.';/,
    'a subagent OpenCode stops says OpenCode, one Antigravity stops Antigravity');
  assert.match(PAGE, /b\.title = e\.stop !== 'engine' \? STOP_TIP : e\.kind === 'session' \? 'Runs claude stop on it\.' : e\.kind === 'worker'[\s\S]{0,160}: e\.kind === 'detached' \? STOP_TIP : ENGINE_STOP_TIP;/,
    'a command or a subagent the engine stops gets its words; Claude Code\'s claude --bg sessions, workers and detached commands say how they are stopped');
  assert.match(PAGE, /const words = AGENT === 'Codex' \? \{ \.\.\.NO_STOP, \.\.\.CODEX_NO_STOP \} : AGENT === 'Claude Code' \? \{ \.\.\.NO_STOP, \.\.\.CLAUDE_NO_STOP \}\n\s*: AGENT === 'Antigravity' \? \{ \.\.\.NO_STOP, \.\.\.ANTIGRAVITY_NO_STOP \} : NO_STOP;/,
    'Claude Code and Antigravity get words of their own, with none of OpenCode\'s');
  assert.match(PAGE, /const ANTIGRAVITY_NO_STOP = \{ subagent: 'This subagent cannot be stopped from here\.', pid: 'Antigravity did not say which process runs it\.' \};/);
  assert.match(PAGE, /: AGENT === 'Antigravity' \? 'Work this conversation started that is still running after its turn, such as commands that left Antigravity\. '/);
  assert.match(PAGE, /AGENT === 'Claude Code' \? 'Work this conversation started that is still running after its turn: its background commands, Monitors, '/);
  assert.match(PAGE, /subagent: 'OpenCode cannot stop one subagent on its own; stopping the turn stops its subagents\.'/);
  assert.match(PAGE, /commands OpenCode moved to the '\n\s+\+ 'background, commands that left OpenCode, and opencode runs\./);
});

test("the new dots, the pill's two new colours and the opened card use the theme's colours", () => {
  const rule = (sel) => { const at = CSS.indexOf(`${sel} {`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('}', at)); };
  assert.match(rule('.map-dot.dot-timer'), /background: var\(--vscode-charts-orange\);/);
  assert.match(rule('.map-dot.dot-idle'), /background: var\(--vscode-descriptionForeground\);/);
  assert.match(rule('#background[data-dot="timer"] > summary::before'), /var\(--vscode-charts-orange\)/);
  assert.match(rule('#background[data-dot="idle"] > summary::before'), /var\(--vscode-descriptionForeground\)/);
  const full = rule('.map-full');
  assert.match(full, /background: var\(--vscode-textCodeBlock-background\);/);
  assert.match(full, /border-radius: 8px;/);
  assert.match(rule('.map-fold > summary'), /list-style: none;/);
  for (const sel of ['.map-dot.dot-timer', '.map-dot.dot-idle', '.map-fold', '.map-fold > summary', '.map-more', '.map-full']) {
    assert.doesNotMatch(rule(sel), /#[0-9a-f]{3,8}\b|rgba?\(/i, `${sel} writes no colour of its own`);
  }
});

/* The part of subItem() that draws a Codex conversation's sub-agent cards. */
const SUB_ITEM = PAGE.slice(PAGE.indexOf('  function subItem(e) {'), PAGE.indexOf('  const subDot = '));
const CODEX_CARD = SUB_ITEM.slice(SUB_ITEM.indexOf("const row = e.source ? '' : rowOf(e);"));

test("a Codex conversation's sub-agents: SUB-AGENTS, an envelope while unread, no Stop, and a click opens one in a tab", () => {
  assert.match(PAGE, /const SUBS_LABEL = LOOK === 'codex' \? 'Sub-agents' : 'Subagents';/);
  assert.match(PAGE, /mapSection\('map-agents', SUBS_LABEL, subs\.length, SUBS_NOTE, subs\.map\(subItem\)\)/);
  assert.match(CSS, /\.map-label \{\n\s+text-transform: uppercase;/, 'drawn in capitals: SUB-AGENTS');
  assert.match(PAGE, /const SUBS_NOTE = LOOK === 'codex' \? 'The sub-agents this conversation started\. Click one to open it in a tab\.'/, "the section's note");
  assert.ok(CODEX_CARD.length > 0);
  assert.match(CODEX_CARD, /if \(e\.unseen\) c\.querySelector\('\.map-line'\)\.append\(mapEnvelope\(\)\);/, 'the envelope after the name');
  const ENV = PAGE.slice(PAGE.indexOf('function mapEnvelope()'), PAGE.indexOf('\n  }\n', PAGE.indexOf('function mapEnvelope()')));
  assert.match(ENV, /createElementNS\(SVG_NS, 'svg'\)/, 'drawn as an SVG');
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf('const UNSEEN_NOTE'), PAGE.indexOf('const UNSEEN_NOTE') + 4000), /\\u\{1F514\}|\\u\{1F4E9\}|\\u2709/,
    'not the emoji, which a machine without a colour emoji font shows as a box');
  assert.match(CODEX_CARD, /e\.unseen \? UNSEEN_NOTE : ''/);
  assert.match(PAGE, /const UNSEEN_NOTE = 'Has a reply you have not read\.';/);
  assert.doesNotMatch(CODEX_CARD, /withStop|stopButton/, 'no Stop');
  assert.match(CODEX_CARD, /if \(e\.source\) \{\n\s+c\.dataset\.source = e\.source;\n\s+c\.dataset\.session = e\.id;\n\s+\} else if \(row\) c\.dataset\.item = row;/);
  assert.match(PAGE, /if \(card && card\.dataset\.session\) \{\n\s+bgEl\.open = false;\n\s+api\.postMessage\(\{ type: 'openConversation', sourceId: card\.dataset\.source \|\| '', sessionId: card\.dataset\.session \}\);/,
    'a click closes the map and opens the sub-agent in a tab');
  assert.match(CSS, /\.map-card\[data-item\], \.map-card\[data-detail\], \.map-card\[data-session\] \{\n\s+cursor: pointer;/);
  assert.match(CSS, /\.map-env \{\n\s+flex-shrink: 0;\n\s+line-height: 1;/);
  assert.match(CSS, /\.map-env svg \{\n\s+width: 14px;\n\s+height: 14px;\n\s+fill: none;\n\s+stroke: currentColor;/, 'in the colour of the card\'s words');
});

test('a Codex conversation\'s map: its words, its red dot, its colours and corners, its hovers, its cards', () => {
  const map = (x) => ({ type: 'agentMap', shown: true, me: { dot: 'working' }, background: [], detached: [], runs: [], subagents: [], ...x });
  assert.equal(C.mapDot(map({ me: { dot: 'waiting' }, wakeups: [{ paused: false }] }), 0, 0, 'Codex'), 'timer', 'not red while only the conversation waits');
  assert.equal(C.mapDot(map({ subagents: [{ dot: 'waiting' }] }), 0, 0, 'Codex'), 'waiting', 'red while a sub-agent\'s card waits');
  assert.equal(C.mapDot(map({ me: { dot: 'waiting' } }), 0, 0, 'Claude Code'), 'waiting', 'the others as before');
  assert.equal(C.mapSummary(map({ codexExec: [{}], claudeWorkers: [{}], claudeBg: [{}, {}], wakeups: [{}] }), 'Codex'), '1 codex exec · 1 claude -p · 2 claude --bg · 1 scheduled');
  assert.match(PAGE, /waiting: 'An agent is waiting for you · Click to open the agent map',\n\s*working: 'Work this conversation started is still running · Click to open the agent map',\n\s*timer: 'A wake-up is set · Click to open the agent map'/);
  assert.match(PAGE, /'Work this conversation or a sub-agent started that is still running after its turn: commands it detached, '\n\s*\+ 'codex exec runs, claude -p workers and claude --bg sessions\. They keep the conversation\\'s dot green\. A card\\'s hover text is its whole command line\.'/);
  assert.doesNotMatch(PAGE, /up to its first 300 characters/);
  const rule = (sel) => { const at = CSS.indexOf(`${sel} {`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('}', at)); };
  assert.match(rule('body[data-look="codex"] #background[data-dot="working"] > summary::before,\nbody[data-look="codex"] .map-dot.dot-working'), /background: var\(--cx-green\);/);
  assert.match(rule('body[data-look="codex"] #background[data-dot="waiting"] > summary::before,\nbody[data-look="codex"] .map-dot.dot-waiting'), /background: #ef4444;/);
  assert.match(rule('body[data-look="codex"] :is(.map-card, .map-act, .map-close)'), /border-radius: 4px;/);
  assert.match(rule('body[data-look="codex"] .map-full-wrap'), /margin: 6px 0 2px;\n\s*padding-left: 14px;/);
  assert.match(rule('body[data-look="codex"] .map-full-wrap > .map-full'), /margin: 0;\n\s*border-radius: 4px;/);
  assert.match(PAGE, /const hoverOn = \(node, text\) => \{ if \(CT\) CT\.pillTip\(node, text \|\| ''\); else node\.title = text \|\| ''; \};/, 'cards and headings hover with the page\'s own box');
  assert.match(PAGE, /if \(note\) hoverOn\(hd, note\);/);
  assert.match(PAGE, /if \(LOOK === 'panel'\) shut\.title = 'Close';/, 'no hover on Close');
  assert.match(PAGE, /if \(LOOK === 'panel'\) b\.title = ACT_TIPS\[a\];/, 'nor on Remove, Pause, Resume and Clear');
  assert.match(PAGE, /\} else if \(LOOK === 'panel'\) b\.title = e\.stop !== 'engine' \? STOP_TIP/, 'nor on Stop');
  assert.match(PAGE, /const dx = Math\.round\(r\.left \* px\) \/ px - r\.left, dy = Math\.round\(r\.top \* px\) \/ px - r\.top;/, 'the dialog on whole device pixels');
  assert.match(PAGE, /window\.addEventListener\('resize', snapMap\);/);
  assert.match(PAGE, /const title = cutTo\(e\.title \|\| \(LOOK === 'codex' \? '\(untitled\)' : 'Subagent'\), CMD_SHOWN\);/);
  assert.match(PAGE, /const note = \[e\.threadTitle && e\.threadTitle !== e\.title \? e\.threadTitle : '', !e\.source && row \? 'Click to show it in the conversation\.' : '', e\.unseen \? UNSEEN_NOTE : ''\];/);
  assert.match(PAGE, /mapCard\('subagent', e\.dot \|\| 'working', title, meta, note\.filter\(Boolean\)\.join\('\\n'\), e\.source \? 'button' : undefined\);/, 'a card that opens the sub-agent is a button');
  assert.match(PAGE, /const lead = \[kind, e\.kind === 'claudeBg' && e\.job \? `job \$\{e\.job\}` : '', e\.pid \? `pid \$\{e\.pid\}` : ''\]\.filter\(Boolean\);/);
});
