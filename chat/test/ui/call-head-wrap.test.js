// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The head of a call's row on a Claude Code or OpenCode page whose tool's name and words are one run of text
 * (media/tool-file-row.css, and an MCP call's, media/claude-call-heads.css) wraps its parts (media/chat.css): where the
 * run does not fit beside the row's state, counts and buttons, they go on a line of their own under it, so that the run
 * is never pressed into a narrow column. The same rows as the run's, and a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const ROW = rulesOf(fs.readFileSync(path.join(MEDIA, 'tool-file-row.css'), 'utf8'));
const PAGE = 'body:not([data-agent="Codex"])';
const RUN = '.tool:not(.mcp-row, .mcp-call, .diag-row, .cc-shell, .agent-row, .bg-runs, .asking, [data-tool="ExitPlanMode"])';
const NO_FOLDER = '.tool-head:not(:has(> .tool-dir:not([hidden])))';

test('a head with a run wraps its parts, no room between its lines', () => {
  const wrap = of(CHAT, `${PAGE} :is(${RUN}, .tool.mcp-call) > ${NO_FOLDER}`);
  assert.equal(wrap['flex-wrap'], 'wrap');
  assert.equal(wrap['row-gap'], '0');
});

test('the rows are those whose run tool-file-row.css lays out, and an MCP call\'s, not a Codex page\'s', () => {
  assert.equal(of(ROW, `${PAGE} ${RUN} > ${NO_FOLDER} > .tool-lead`).display, 'flow-root', 'the same rows have the run');
  const sel = CHAT.map((r) => r.selector).find((x) => x.includes('flex-wrap') || (x.startsWith(`${PAGE} :is(${RUN}`)));
  assert.ok(sel && sel.startsWith(PAGE), 'not on a Codex page');
});
