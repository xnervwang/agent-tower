// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The MCP tools row of the Context usage table. The table lists what Claude Code's answer to get_context_usage counts,
 * as the Claude Code panel's table does: each category with tokens, but not one the program says it has not loaded
 * (isDeferred). An MCP tool the program loads up front comes in a category of its own, "MCP tools", and is a row: a
 * tool its server marks anthropic/alwaysLoad, or every MCP tool while tool search is off. Tools the program holds back
 * until the model searches for them come as "MCP tools (deferred)" and are not a row. The editor's own tools
 * (src/engines/claude/ide-tools.js) carry no such mark, so with tool search on the program defers them and the table
 * has no MCP tools row for them, as the panel's has none for its own deferred tools.
 *
 * The answers below are shaped as the program gives them: its categories in its order, with `id`, `kind` and
 * `isDeferred` as it sends them, and one older shape that names no kinds.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const U = require('../../media/context-usage.js');
const { contextOf } = require('../../../src/engines/claude/conversation');
const { contextEventOf } = require('../../src/ui/chat-panel');
const { TOOLS } = require('../../../src/engines/claude/ide-tools');

const cat = (id, name, tokens, kind, deferred) => ({ id, name, tokens, color: 'inactive', ...(deferred ? { isDeferred: true } : {}), kind });
/* The program's answer with the editor's two tools deferred, as tool search leaves them. */
const DEFERRED = {
  model: 'global.anthropic.claude-opus-5-5', totalTokens: 14641, maxTokens: 1000000, rawMaxTokens: 1000000, percentage: 1,
  autoCompactThreshold: 967000, isAutoCompactEnabled: true,
  categories: [cat('system_prompt', 'System prompt', 2349, 'used'), cat('system_tools', 'System tools', 10221, 'used'),
    cat('mcp_tools_deferred', 'MCP tools (deferred)', 598, 'deferred', true), cat('system_tools_deferred', 'System tools (deferred)', 11850, 'deferred', true),
    cat('skills', 'Skills', 2071, 'used'), cat('autocompact_buffer', 'Autocompact buffer', 33000, 'buffer'), cat('free_space', 'Free space', 952359, 'free')],
  memoryFiles: [], agents: [],
};
/* The same with one MCP tool the program loads up front, which it counts under "MCP tools" after the system tools. */
const LOADED = { ...DEFERRED, totalTokens: 14938,
  categories: [...DEFERRED.categories.slice(0, 2), cat('mcp_tools', 'MCP tools', 297, 'used'), ...DEFERRED.categories.slice(2)] };

const rowsOf = (answer, engine = 'claude') => {
  const ev = contextEventOf(contextOf(answer));
  const h = vm.head(vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'ui.model', model: { id: 'claude-opus-5-5', name: 'Opus 5.5', contextWindow: 1000000 } }, ev], vm.initialState(), 1));
  return U.usageView(h).rows.map((r) => [r.label, r.tokens, r.pct]);
};

test('MCP tools the program defers are no row of the table, as in the Claude Code panel', () => {
  assert.deepEqual(rowsOf(DEFERRED).map((r) => r[0]), ['System prompt', 'System tools', 'Skills', 'Free space', 'Autocompact buffer']);
  const ev = contextEventOf(contextOf(DEFERRED));
  assert.ok(!ev.categories.some((c) => /MCP tools|deferred/i.test(c.label)), 'the view gets no category the program has not loaded');
});

test('an MCP tool the program loads up front is a row of its own, in the program\'s order and with its share', () => {
  assert.deepEqual(rowsOf(LOADED), [['System prompt', '2.3k', '0.2%'], ['System tools', '10.2k', '1.0%'], ['MCP tools', '297', '<0.1%'],
    ['Skills', '2.1k', '0.2%'], ['Free space', '952.4k', '95.2%'], ['Autocompact buffer', '33.0k', '3.3%']]);
  /* With tool search off the program loads every MCP tool, the editor's two among them, and counts them all there. */
  const off = { ...DEFERRED, categories: [...DEFERRED.categories.slice(0, 2), cat('mcp_tools', 'MCP tools', 598, 'used'), DEFERRED.categories[4], ...DEFERRED.categories.slice(5)] };
  assert.deepEqual(rowsOf(off).map((r) => r[0]), ['System prompt', 'System tools', 'MCP tools', 'Skills', 'Free space', 'Autocompact buffer']);
  assert.deepEqual(rowsOf(LOADED, 'opencode'), rowsOf(LOADED), 'an OpenCode page lists the categories it is given alike');
});

test('a program that names no kinds: deferred by its isDeferred, free space and the buffer by their names', () => {
  const plain = { ...LOADED, categories: LOADED.categories.map(({ id, kind, ...c }) => c) };
  const kinds = contextOf(plain).categories.map((c) => [c.name, c.kind]);
  assert.deepEqual(kinds, [['System prompt', 'used'], ['System tools', 'used'], ['MCP tools', 'used'], ['MCP tools (deferred)', 'deferred'],
    ['System tools (deferred)', 'deferred'], ['Skills', 'used'], ['Autocompact buffer', 'buffer'], ['Free space', 'free']]);
  assert.deepEqual(rowsOf(plain), rowsOf(LOADED));
});

test("the editor's own tools carry no mark that loads them up front, so tool search defers them", () => {
  assert.deepEqual(TOOLS.map((t) => t.name), ['getDiagnostics', 'executeCode']);
  for (const t of TOOLS) assert.ok(!(t._meta && t._meta['anthropic/alwaysLoad']), `${t.name} is loaded only when the model searches for it`);
});
