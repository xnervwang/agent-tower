// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the switches of Claude Code's own model menu in the chat page's model popup: Ultracode, Thinking and Switch
 * models when a message is flagged, the conversation's on/off options (src/engines/claude/conversation.js), each a row
 * with its words and a switch under the efforts; a click asks the panel to set the other value, which it passes on.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ON_OFF = [{ value: 'on', name: 'On' }, { value: 'off', name: 'Off' }];

test('the page draws each of the three on/off options as a row with its name and a switch, its words as the tooltip, and a click asks for the other value', () => {
  for (const words of ["const SWITCH_IDS = Object.freeze(['ultracode', 'thinking', 'switchModelsOnFlag']);", "row.setAttribute('role', 'switch');",
    "row.setAttribute('aria-checked', on ? 'true' : 'false');", "el('span', 'model-switch-name', o.name || o.id)", 'if (o.description) row.title = o.description;',
    "api.postMessage({ type: 'setOption', id: o.id, value: o.value === 'on' ? 'off' : 'on' });",
    "o.values.some((v) => v && v.value === 'on') && o.values.some((v) => v && v.value === 'off')",
    '    renderEffort();\n    renderSwitches();\n    markModel();', 'if (!modelMenu.hidden) renderModelMenu();']) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.ok(PAGE.indexOf('modelMenu.appendChild(effortBox);') < PAGE.indexOf('modelMenu.appendChild(switchBox);'), 'under the efforts');
  assert.ok(PAGE.includes("const MENU_SWITCH_IDS = Object.freeze(['ultracode', 'thinking']);")
    && PAGE.includes("const list = switchesNow().filter((o) => MENU_SWITCH_IDS.includes(o.id) && (o.id !== 'thinking' || o.modelMenu === true));"),
  'the model menu leaves Switch models when a message is flagged to the command menu, as the Claude Code panel\'s new look does, and has Thinking where the option says modelMenu');
  assert.match(CSS, /\.switch-track \{[^}]*width: 32px;[^}]*height: 18px;[^}]*border-radius: 9px;/);
  assert.match(CSS, /\.switch-thumb \{[^}]*width: 14px;[^}]*height: 14px;/);
  assert.match(CSS, /\.switch-track\.on \.switch-thumb \{\n\s*left: 16px;/);
});

test('the panel passes a switch\'s value to the conversation, and only a value the option offers', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const set = [];
  let opts = [
    { id: 'thinking', name: 'Thinking', description: 'Toggle extended thinking mode', value: 'on', values: ON_OFF },
    { id: 'switchModelsOnFlag', name: 'Switch models when a message is flagged', description: 'When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your session will pause instead.', value: 'on', values: ON_OFF },
  ];
  conversation.options = () => opts;
  conversation.setOption = async (id, value) => { set.push([id, value]); opts = opts.map((o) => (o.id === id ? { ...o, value } : o)); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'options').pop().options.map((o) => [o.id, o.value]), [['thinking', 'on'], ['switchModelsOnFlag', 'on']]);
    panel.fromPage({ type: 'setOption', id: 'thinking', value: 'off' });
    panel.fromPage({ type: 'setOption', id: 'thinking', value: 'maybe' });
    panel.fromPage({ type: 'setOption', id: 'ultracode', value: 'on' });
    await settle();
    assert.deepEqual(set, [['thinking', 'off']], 'an option not offered, or a value it lacks, is not passed on');
    assert.equal(panel.posted.filter((m) => m.type === 'options').pop().options[0].value, 'off', 'and the page is sent the options again');
  } finally { chat.dispose(); }
});
