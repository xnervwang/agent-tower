// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Monitor's request to run a command, as the Claude Code panel's new look asks it: on its card of the request's fields,
 * "Run and monitor this command?", and not on the card of a Bash command whose command the user can change. (Its older
 * look draws it on Bash's card, "Allow this Monitor command?"; a Claude Code page draws the new look.) So the engine
 * gives the request no `command` a page would draw in a command box, the page offers no box to change it in, and an
 * allow of it hands the conversation no changed command. One that watches a WebSocket, or an MCP server's events, is
 * asked about in words of its own. The request is shaped like Claude Code 2.1.347's can_use_tool for a Monitor call;
 * the ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const CE = require('../../media/claude-command-edit.js');

const ROOT = path.join(__dirname, '..', '..');
const M = require(path.join(ROOT, '..', 'src', 'engines', 'claude', 'mapper.js'));
const drain = () => new Promise((r) => setImmediate(r));

const INPUT = Object.freeze({ description: 'Ping localhost twice', timeout_ms: 300000, command: 'ping -c 2 127.0.0.1' });
const asked = (input, extra = {}) => M.permissionOf({ tool_name: 'Monitor', display_name: 'Monitor', input, description: input.description,
  permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'ping -c 2 127.0.0.1' }], behavior: 'allow', destination: 'localSettings' }],
  decision_reason: 'This command requires approval', tool_use_id: 'toolu_mon_1', ...extra });

test('a command Monitor asks to run is asked about on its card of fields, with no command for a command box', () => {
  const req = asked(INPUT);
  assert.deepEqual([req.kind, req.tool, req.question, 'command' in req, req.detail],
    ['other', 'Monitor', 'Run and monitor this command?', false, JSON.stringify(INPUT)]);
  assert.equal(req.allowSession.label, 'Bash(ping -c 2 127.0.0.1) for this project (just you)', 'what allowing it from now on grants is the Bash rule the program offers');
  assert.equal(CE.changeable(req), false, 'the page offers no box to change it in');
  assert.equal(CE.changeable({ tool: 'Monitor', command: INPUT.command }), false, 'nor would it with a command given');
  assert.equal(CE.TOOLS.includes('Monitor'), false);
});

test('a Monitor of a WebSocket or of an MCP server is asked about in its own words, or by its name', () => {
  assert.equal(asked({ description: 'Watch the feed', ws: { url: 'wss://example.com/feed' } }).question, 'Monitor this WebSocket?');
  assert.equal(asked({ description: 'Watch the server', mcp: { server: 'feeds', event: 'changed' } }).question, undefined);
  assert.equal(asked({ description: 'Watch it' }).question, 'Run and monitor this command?', 'without a command it is asked the same');
});

test('an allow of a Monitor request hands the conversation no changed command', async () => {
  const panel = createFakePanel();
  const answers = [];
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'claude';
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv,
    listModels: async () => [], respond: (...a) => { answers.push(a); }, now: () => 1000 });
  try {
    panel.fromPage({ type: 'ready' });
    chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1 });
    chat.dispatch({ type: 'permission', requestId: 'req-m1', request: asked(INPUT), at: 2 });
    assert.equal(chat.requestTool('req-m1'), 'Monitor');
    panel.fromPage({ type: 'permission', requestId: 'req-m1', decision: 'allowOnce', command: 'ping -c 3 127.0.0.1' });
    await drain();
    assert.deepEqual(answers, [['req-m1', 'allowOnce']]);
  } finally { panel.dispose(); }
});
