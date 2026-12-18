// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan's line of the box over a Codex conversation's context ring, which the panel reads from the agent's
 * information (src/host/info-rows.js engineRows, src/ui/chat-panel.js meterInfo): the engine's Work plan row is not a
 * row of the information box, which keeps its six rows: the Work plan row's text, which the ring's box gets, is the
 * `plan` property of the list engineRows returns. A Claude Code conversation's engine gives no such row, nor do an
 * OpenCode conversation's information rows, and neither conversation's ring gets a line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { engineRows, openCodeRows } = require('../../src/host/info-rows');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PLAN = 'injected 1 time since the conversation began: 1,204 characters, about 301 tokens, 2% of the 12,000 in context';
const CODEX_OWN = [{ label: 'Process', value: '4100' }, { label: 'Rollout', value: '/h/.codex/sessions/r.jsonl' }, { label: 'On disk', value: '12 KB' },
  { label: 'Model', value: 'gpt-5.5 high' }, { label: 'Context', value: '12,000 of 258,400 (5%)' }, { label: 'Tokens', value: '13,000 (12,000 in, 1,000 out)' },
  { label: 'Work plan', value: PLAN }, { label: 'Account', value: 'a@b' }];
const CLAUDE_OWN = [{ label: 'Process', value: 'pid 77316' }, { label: 'Transcripts', value: '/h/.claude/projects/-w' }, { label: 'On disk', value: '161 KB' }];
const SIX = ['Session', 'Process', 'Project', 'Transcripts', 'On disk', 'Token mode'];

test("a Codex conversation's Work plan row is the rows' plan, not a row of the information box", () => {
  const rows = engineRows({ id: 'th-1', cwd: '/w', own: CODEX_OWN, mode: 'All features' });
  assert.deepEqual(rows.map((r) => r.label), SIX, 'the box keeps its six rows');
  assert.equal(rows.plan, PLAN, 'the engine\'s Work plan row, for the ring');
  assert.equal(Object.keys(rows).includes('plan'), false, 'not one of the rows: a copy of them has the six alone');
  assert.equal(JSON.stringify(rows).includes('Work plan'), false);
  assert.equal(engineRows({ id: 's-1', cwd: '/w', own: CLAUDE_OWN, mode: 'All features' }).plan, '', 'none from an engine that gives no Work plan row');
  assert.equal(engineRows({ id: 's-2', cwd: '/w', own: null, mode: '' }).plan, '');
});

/* What the panel posts to the page for `asks` ({ type } messages from the page), its info() giving `rows`. */
async function posted(rows, asks) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], info: async () => rows });
  try {
    for (const type of asks) panel.fromPage({ type });
    await new Promise((r) => setTimeout(r, 30));
    return panel.posted.filter((m) => m && asks.includes(m.type));
  } finally { chat.dispose(); }
}

test("the box over a Codex conversation's ring gets the Work plan line, and its information box still the six rows", async () => {
  const said = await posted(engineRows({ id: 'th-1', cwd: '/w', own: CODEX_OWN, mode: 'All features' }), ['meterInfo', 'info']);
  assert.deepEqual(said.filter((m) => m.type === 'meterInfo').map((m) => m.plan), [PLAN]);
  const info = said.find((m) => m.type === 'info');
  assert.deepEqual(info && info.rows.map((r) => r.label), SIX, 'no Work plan row in the information box');
});

test('a Claude Code and an OpenCode conversation: no Work plan line for the ring, the information box as it was', async () => {
  const claude = await posted(engineRows({ id: 's-1', cwd: '/w', own: CLAUDE_OWN, mode: 'All features' }), ['meterInfo', 'info']);
  assert.deepEqual(claude.filter((m) => m.type === 'meterInfo').map((m) => m.plan), ['']);
  assert.deepEqual(claude.find((m) => m.type === 'info').rows.map((r) => [r.label, r.value]), [['Session', 's-1'], ['Process', '77316'], ['Project', '/w'],
    ['Transcripts', '/h/.claude/projects/-w'], ['On disk', '161 KB'], ['Token mode', 'All features']]);
  const openCode = await posted(openCodeRows({ id: 'ses_1', cwd: '/w', pid: 812, version: '1.14.39', db: '/h/opencode.db', mode: 'All features' }), ['meterInfo', 'info']);
  assert.deepEqual(openCode.filter((m) => m.type === 'meterInfo').map((m) => m.plan), ['']);
  assert.deepEqual(openCode.find((m) => m.type === 'info').rows.map((r) => r.label), ['Session', 'Process', 'Version', 'Project', 'Transcripts', 'Token mode']);
});
