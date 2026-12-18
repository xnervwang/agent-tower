// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of a Claude Code page's log that the Claude Code panel's new look lays out without empty room or a mark too
 * many:
 *   the head of a call row whose words wrap (media/tool-file-row.css, media/claude-call-heads.css): the words are never
 *     wider than the row, so the parts that take no room, the arrow and an empty state (media/claude-row-look.css),
 *     stay on its first line instead of a line of their own that would add an empty line under the words
 *   the caret after an Agent row's title (media/claude-sub-rows.css, media/claude-running-rows.css): a subagent's row
 *     draws only the caret in its title, not the prompt's caret after it, clear of the title's last letter, in sight
 *     while the row is open as well as while it is pointed at
 * test/vscode/chat/lib/claude-tail-rows.js checks them as drawn; of the six calls it draws, only the Web search row opens
 * a box once they have ended (media/claude-web-search.js), which that step leaves out of the room it compares.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const VM = require(path.join(__dirname, '..', '..', 'src', 'ui', 'view-model.js'));
const WS = require(path.join(MEDIA, 'claude-web-search.js'));
const STEP = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-tail-rows.js'));
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const SUB = rulesOf(read('claude-sub-rows.css'));
const RUNNING = rulesOf(read('claude-running-rows.css'));
const FILE_ROW = rulesOf(read('tool-file-row.css'));
const CALL_HEADS = rulesOf(read('claude-call-heads.css'));
const LOOK = rulesOf(read('claude-row-look.css'));
const CHAT = rulesOf(read('chat.css'));

test("a subagent's row draws one caret: its title's, clear of the title, in sight while the row is open", () => {
  assert.equal(of(SUB, 'body[data-agent="Claude Code"] .tool.agent-prompt.agent-row > .tool-head .tool-summary + .agent-caret').display, 'none',
    "the prompt's caret after the title is not drawn on a subagent's row, which has the one in its title");
  const clear = 'body[data-agent="Claude Code"] .tool.agent-row > .tool-head .tool-summary > .agent-caret.agent-caret';
  assert.equal(of(RUNNING, clear)['margin-left'], '2px', 'clear of the last letter');
  const prompt = 'body[data-agent="Claude Code"] .tool.agent-prompt > .tool-head .agent-caret';
  assert.equal(of(SUB, prompt).margin, '0', "claude-sub-rows.css's caret rule, which comes later, sets no room before it");
  assert.ok(compare(specificity(clear), specificity(prompt)) > 0, 'so the room is set more specifically than that rule');
  assert.ok(at('claude-sub-rows.css') > at('claude-running-rows.css'));
  assert.equal(of(RUNNING, 'body[data-agent="Claude Code"] .tool.agent-row.open > .tool-head .agent-caret').visibility, 'visible', 'in sight while the row is open');
});

test("a call row's words are never wider than the row, so its arrow and an empty state add no line under them", () => {
  const ROWS = 'body:not([data-agent="Codex"]) .tool:not(.mcp-row, .mcp-call, .diag-row, .cc-shell, .agent-row, .bg-runs, .asking, [data-tool="ExitPlanMode"])';
  const wraps = of(CHAT, `body:not([data-agent="Codex"]) :is(${ROWS.replace('body:not([data-agent="Codex"]) ', '')}, .tool.mcp-call) > .tool-head:not(:has(> .tool-dir:not([hidden])))`);
  assert.equal(wraps['flex-wrap'], 'wrap', "chat.css lets such a head's parts go under its words");
  const lead = of(FILE_ROW, `${ROWS} > .tool-head:not(:has(> .tool-dir:not([hidden]))) > .tool-lead`);
  assert.equal(lead['max-width'], '100%', "a row's words are no wider than the row");
  assert.equal(lead['min-width'], '0');
  assert.equal(of(FILE_ROW, 'body:not([data-agent="Codex"]) .tool-head:has(> .tool-dir:not([hidden])) > .tool-lead')['max-width'], '100%', "as a file's row with its folder has them");
  const run = of(CALL_HEADS, 'body:not([data-agent="Codex"]) :where(.tool.cc-shell > .tool-head:has(> .exit-code:not([hidden])), .tool.mcp-call > .tool-head) > .tool-lead');
  assert.equal(run['max-width'], '100%', "a failed command's and an MCP call's words too");
  /* What the words leave on their line: the head's gap before each part, less what each part takes. */
  const gap = parseFloat(of(CHAT, '.tool-head').gap);
  const chev = of(LOOK, 'body:not([data-agent="Codex"]) .tool-head > .chev');
  const state = of(LOOK, 'body:not([data-agent="Codex"]) .tool-head > .tool-state:empty');
  assert.equal(chev.width, '0');
  assert.equal(gap + parseFloat(chev['margin-left']), 0, 'the arrow takes no room on the line, its gap included');
  assert.equal(gap + parseFloat(state['margin-right']), 0, 'nor an empty state');
});

test("of the window step's six calls, only the Web search opens its box once they have ended, as the step expects", () => {
  const tools = (ended) => {
    const t0 = 1700000000000;
    return VM.toView(VM.reduceAll(STEP.callsTurn('/ws', t0, ended), VM.initialState(), t0 + 6000)).items.filter((i) => i.kind === 'tool');
  };
  const opens = (ended) => tools(ended).filter((i) => WS.opensAtOnce(i, { listed: false })).map((i) => i.name);
  assert.equal(tools(true).length, 6);
  assert.deepEqual(opens(true), ['WebSearch'], 'a search whose result lists no pages shows that result at once');
  assert.deepEqual(opens(false), [], 'none while the calls run');
});
