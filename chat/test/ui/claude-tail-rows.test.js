// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of a Claude Code page's log that the Claude Code panel's new look lays out without empty room:
 *   the time line of a reply other than the last (media/claude-reply-room.css): Copy and Bookmark are hidden under it at
 *     rest, so the line starts at the words' edge, as the column's other time lines do, and the buttons come after it,
 *     on its line, 6px after its end, the line keeping the room they take; the last reply keeps the buttons at the
 *     words' left and its line 49px in, after them
 *   the head of a call row whose words wrap (media/tool-file-row.css, media/claude-call-heads.css): the words are never
 *     wider than the row, so the parts that take no room, the arrow and an empty state (media/claude-row-look.css),
 *     stay on its first line instead of a line of their own that would add an empty line under the words
 *   the caret after an Agent row's title (media/claude-sub-rows.css, media/claude-running-rows.css): a subagent's row
 *     draws only the caret in its title, not the prompt's caret after it, clear of the title's last letter, in sight
 *     while the row is open as well as while it is pointed at
 * test/vscode/chat/lib/claude-tail-rows.js checks them as drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const ROOM = rulesOf(read('claude-reply-room.css'));
const BODY = read('claude-reply-body.css');
const SUB = rulesOf(read('claude-sub-rows.css'));
const RUNNING = rulesOf(read('claude-running-rows.css'));
const FILE_ROW = rulesOf(read('tool-file-row.css'));
const CALL_HEADS = rulesOf(read('claude-call-heads.css'));
const LOOK = rulesOf(read('claude-row-look.css'));
const CHAT = rulesOf(read('chat.css'));
const CC = 'body:not([data-agent="Codex"]) .msg.reply.tl';
const EARLIER = `${CC}[data-acts-room]:not(.last-reply)`;

test("a reply other than the last has its time line from the words' edge, with no room kept before it", () => {
  const meta = of(ROOM, `${EARLIER} > .meta`);
  assert.equal(meta['padding-left'], '0', 'no room before the line');
  assert.equal(meta.display, 'inline-block', 'as wide as its words, so the buttons can come after them');
  assert.equal(meta['vertical-align'], 'top');
  assert.equal(meta['max-width'], 'calc(100% - 54px)', 'the room of two 24px buttons and the 6px before them kept at the end');
  const kept = of(ROOM, `${CC}:is([data-acts-room], .last-reply) > .meta`);
  assert.equal(kept['padding-left'], 'var(--meta-start)', "the last reply's line still starts after its buttons");
  assert.equal(of(ROOM, `${CC}:is([data-acts-room], .last-reply)`)['--meta-start'], '49px');
});

test('its Copy and Bookmark come after the line, on its line, and win over the narrow page\'s place for them', () => {
  const acts = of(ROOM, `${EARLIER} > .reply-acts`);
  assert.equal(acts.display, 'inline-flex');
  assert.equal(acts['vertical-align'], 'top');
  const meta = of(ROOM, `${CC}:is([data-acts-room], .last-reply) > .meta`);
  assert.equal(meta.margin, 'var(--acts-gap) 0 calc(var(--acts-below) + var(--line-room, 0px))', "the line's place under the words");
  assert.equal(acts.margin, 'var(--acts-gap) 0 calc(var(--acts-below) + var(--line-room, 0px)) 6px',
    "the line's top and the room under it, so the two are level, and 6px after the line");
  const narrow = /@media \(max-width: 380px\) \{([\s\S]*?)\n\}/.exec(BODY.replace(/\/\*[\s\S]*?\*\//g, ''));
  assert.ok(narrow, "claude-reply-body.css's narrow page");
  const theirs = rulesOf(narrow[1]).map((r) => r.selector).filter((s) => /> \.reply-acts$/.test(s));
  assert.ok(theirs.length > 0);
  for (const s of theirs) assert.ok(compare(specificity(`${EARLIER} > .reply-acts`), specificity(s)) > 0, `over ${s}, which comes later`);
  assert.ok(at('claude-reply-body.css') > at('claude-reply-room.css'));
});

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
