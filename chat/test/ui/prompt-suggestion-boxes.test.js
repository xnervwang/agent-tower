// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's prompt suggestion stands only in the conversation's message box, as on the Claude Code panel: not in the
 * box for what to do instead on a request card, nor in the Other box of a question card. The panel hands the page the
 * suggestion alone, as a 'suggestion' message, never inside a request or a question, even one that comes while a request
 * waits; the page writes it only into the message box (its placeholder, and its words when Tab takes it), the
 * placeholder it draws itself sits inside that box, and the two boxes on the cards keep their own fixed placeholders.
 * The window test claude-suggestion-boxes (test/vscode/chat/lib/claude-suggestion-boxes.js) checks the same on screen.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const SUGGESTION = 'Name one animal, one word only.';

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the panel gives the page a suggestion on its own, never inside a request or a question, even one that waits', async () => {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.pauseSuggestions = () => {};
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    /* One from the turn before that comes late, while the next turn's request waits. */
    conversation.emit({ type: 'promptSuggestion', suggestion: SUGGESTION, at: 2 });
    conversation.emit({ type: 'permission', requestId: 'req-b1', request: { kind: 'write', tool: 'Write', path: '/w/project/notes.txt', diff: { path: '/w/project/notes.txt', before: '', after: 'theta\n' } }, at: 3 });
    conversation.emit({ type: 'question', requestId: 'q-b1', message: 'Which drink?', schema: { type: 'object', properties: { drink: { type: 'string', enum: ['Tea', 'Coffee'] } }, required: ['drink'] }, at: 4 });
    await settle();
    /* What the panel would post on its next timer, posted now. */
    chat.flush();
    const carrying = panel.posted.filter((m) => JSON.stringify(m).includes(SUGGESTION));
    assert.deepEqual(carrying.map((m) => m.type), ['suggestion'], 'only the suggestion message carries its words');
    assert.deepEqual([carrying[0].type, carrying[0].text], ['suggestion', SUGGESTION]);
    assert.ok(panel.posted.some((m) => JSON.stringify(m).includes('req-b1')), 'the request went to the page');
    assert.ok(panel.posted.some((m) => JSON.stringify(m).includes('q-b1')), 'the question went to the page');
  } finally { chat.dispose(); }
});

test('the page puts the suggestion only in the message box: its placeholder, and its words when Tab takes it', () => {
  assert.match(PAGE, /\n {2}const input = \$\('input'\);\n/, 'input is the message box, #input');
  const takes = [...PAGE.matchAll(/([A-Za-z_$][\w$.]*)\s*=\s*suggestion\s*;/g)].map((m) => m[1]);
  assert.deepEqual(takes, ['input.placeholder', 'input.value'], 'nothing else is given the suggestion');
  /* Only the page's own message handler reads the panel's 'suggestion' message. */
  const readers = fs.readdirSync(MEDIA).filter((n) => n.endsWith('.js')).filter((n) => /m\.type === 'suggestion'/.test(fs.readFileSync(path.join(MEDIA, n), 'utf8')));
  assert.deepEqual(readers, ['chat.js']);
});

test("the placeholder the page draws itself sits in the message box's own wrapper, under the box", () => {
  assert.match(PAGE, /inputWrap\.append\(inputMarks, input\);/);
  assert.match(PAGE, /const inputHint = el\('div', 'input-hint'\);\n\s*inputHint\.setAttribute\('aria-hidden', 'true'\);\n\s*inputWrap\.append\(inputHint\);/);
  assert.match(PAGE, /else inputHint\.textContent = input\.placeholder;/, 'it shows the message box\'s placeholder');
  assert.match(CSS, /\.input-wrap \{\n\s*position: relative;\n\}/, 'the wrapper places it');
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) #input:placeholder-shown \+ \.input-hint \{\n\s*display: block;\n\s*position: absolute;/, 'shown only beside an empty message box');
});

test("a request card's box for what to do instead and a question card's Other box keep placeholders of their own", () => {
  const denyBox = [...PAGE.matchAll(/entry\.denyBox\.(placeholder|value)\s*=([^;\n]*)/g)].map((m) => `${m[1]} =${m[2]}`);
  assert.deepEqual(denyBox, ['placeholder = `Tell ${told} what to do instead`'], 'set once, to its own words, and never given words to send');
  const other = [...PAGE.matchAll(/\bother\.(placeholder|value)\s*=([^;\n]*)/g)].map((m) => `${m[1]} =${m[2]}`);
  assert.deepEqual(other, ["placeholder = 'Other'", "placeholder = 'Type your answer…'", "placeholder = f.otherLabel || 'Your own answer'"]);
});
