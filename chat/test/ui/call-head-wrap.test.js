// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code or OpenCode page, a call's row whose tool name and words are one run of text
 * (media/tool-file-row.css; for an MCP call, media/claude-call-heads.css) wraps the parts of its head (media/chat.css):
 * where the run does not fit beside the row's state, counts and buttons, those go on a line of their own under it, so
 * the run is never squeezed into a narrow column. Only those rows wrap this way; a Codex page keeps its own layout.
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

test('a head with a run of text wraps its parts, with no gap between its lines', () => {
  const wrap = of(CHAT, `${PAGE} :is(${RUN}, .tool.mcp-call) > ${NO_FOLDER}`);
  assert.equal(wrap['flex-wrap'], 'wrap');
  assert.equal(wrap['row-gap'], '0');
});

test('the wrap applies to the rows whose run tool-file-row.css lays out and to an MCP call\'s row, not on a Codex page', () => {
  assert.equal(of(ROW, `${PAGE} ${RUN} > ${NO_FOLDER} > .tool-lead`).display, 'flow-root', 'tool-file-row.css lays out the run in the same rows');
  const sel = CHAT.map((r) => r.selector).find((x) => x.includes('flex-wrap') || (x.startsWith(`${PAGE} :is(${RUN}`)));
  assert.ok(sel && sel.startsWith(PAGE), 'not on a Codex page');
});
