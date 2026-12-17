// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The other names of a command the page runs (`aliases` of the host's page commands, such as /checkpoint and /undo for
 * /rewind) reach the page and match in its / list.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('the panel passes a page command\'s aliases, and only names', () => {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond() {}, pageCommands: () => [{ name: 'rewind', description: 'Go back', aliases: ['checkpoint', 'undo', 'bad name', 7] }, { name: 'copy', description: 'Copy' }] });
  try {
    panel.fromPage({ type: 'ready' });
    chat.postCommands();
    const page = panel.posted.filter((m) => m.type === 'commands').pop().page;
    assert.deepEqual(page.map((c) => [c.name, c.aliases]), [['rewind', ['checkpoint', 'undo']], ['copy', undefined]]);
  } finally { chat.dispose(); }
});

test('the page keeps them on its rows: /undo typed in full opens Rewind, which a Claude Code page\'s menu does not find by it, as the panel\'s action has no other names', () => {
  assert.match(PAGE, /const from = hostCommands\.find\(\(h\) => h\.name === c\.name && Array\.isArray\(h\.aliases\)\);\n\s*if \(from && !c\.aliases\) c\.aliases = from\.aliases\.filter\(\(a\) => typeof a === 'string'\);/);
  const page = [{ name: 'rewind', description: 'Go back', aliases: ['checkpoint', 'undo'], run() {} }, { name: 'copy', description: 'Copy', run() {} }];
  assert.equal(C.slashItems([], page, 'undo', { agentName: 'Claude Code' }).some((c) => c.name === 'rewind'), false);
  assert.equal(C.slashItems([], page, 'undo', { agentName: 'OpenCode' })[0].name, 'rewind', "an OpenCode page's menu finds it by them");
  assert.match(PAGE, /list\.find\(\(c\) => c && Array\.isArray\(c\.aliases\) && c\.aliases\.includes\(m\[1\]\)\)/, 'bareOver takes /undo');
});
