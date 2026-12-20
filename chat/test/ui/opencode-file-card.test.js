// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode write or edit request's card asks as Claude Code's panel's new look asks for a Write or an Edit (media/
 * chat.js): "Allow write to <file>?" or "Make this edit to <file>?", its file named once, and under the question the
 * line with the file's folder and, for a write, what it does to the file (paintOcFileLine, over ClaudeRequestCard's
 * fileCard); the line goes once the request is answered.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const P = require('../../media/chat.js');
const OC = require('../../media/opencode-chat.js');
const { el, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();

/* chat.js paintOcFileLine, run on the page's own source with stand-in elements, in a conversation in /w. */
function painter() {
  const a = PAGE.indexOf('  function paintOcFileLine(entry, req, change) {');
  const b = PAGE.indexOf('\n  }\n', a) + 4;
  assert.ok(a > 0 && b > a, 'the page has paintOcFileLine');
  const document = { ...fakeDocument(), createElement: (t) => el(t), defaultView: null };
  const inFolder = (p) => (p.startsWith('/w/') ? p.slice(3) : p);
  return new Function('el', 'document', 'OCFILE', 'inFolder', 'winCwds', `${PAGE.slice(a, b)}\nreturn paintOcFileLine;`)(el, document, RC, inFolder, []);
}

test("an OpenCode write's card has its folder and what the write does under the question, and loses them once answered", () => {
  const paint = painter();
  const entry = { cardDiff: el('div') };
  el('div').append(entry.cardDiff);
  const req = { kind: 'write', tool: 'write', path: '/w/notes/w8s-card.txt', hasDiff: true };
  paint(entry, req, { kind: 'write', rows: [{ k: '+', t: 'one', n: 1 }] });
  assert.equal(entry.fileLine.hidden, false);
  assert.equal(entry.fileDir.textContent, 'notes', 'the folder at the left');
  assert.equal(entry.fileEffect.textContent, 'Creates the file.', 'what the write does at the right');
  assert.equal(entry.fileDir.title, '/w/notes/w8s-card.txt', 'its hover is the whole path');
  paint(entry, {}, null);
  assert.equal(entry.fileLine.hidden, true, 'none once the request is answered');
  const other = { cardDiff: el('div') };
  el('div').append(other.cardDiff);
  paint(other, { kind: 'command', tool: 'bash', command: 'ls' }, null);
  assert.equal(other.fileLine, undefined, 'a command has no such line');
});

test('an OpenCode write or edit is asked about in the words of Claude Code\'s panel, its file named once', () => {
  /* The question of an open request's card, which chat.js asks the page for (opencode-chat.js askLines). */
  assert.match(PAGE, /const askLines = NEW_LOOK && !decided && !lines\.headed \? hook\('askLines'\) : null;\n\s*if \(askLines\) \(\{ searchAsk, mcpAsk \} = askLines\(lines, req, commands\)\);/);
  const { askLines } = OC.create({ AGENT: 'OpenCode', window: {}, P });
  for (const [kind, label] of [['write', 'Allow write to'], ['edit', 'Make this edit to']]) {
    const lines = { label: 'Allow', tool: kind, what: 'notes/a.txt' };
    assert.deepEqual(askLines(lines, { kind, tool: kind, path: '/w/notes/a.txt' }), { searchAsk: null, mcpAsk: null });
    assert.deepEqual([lines.label, lines.tool, lines.file], [label, 'a.txt?', 'a.txt'], kind);
  }
  const plain = { label: 'Allow', tool: 'webfetch' };
  askLines(plain, { kind: 'other', tool: 'webfetch' });
  assert.deepEqual(plain, { label: 'Allow', tool: 'webfetch' }, 'any other request keeps its words');
  /* A Codex page draws it with the same painter (codex-panel-cx101shared7.test.js). */
  assert.match(PAGE, /const cxFileAsks = hook\('fileLineAsks'\);\n\s*if \(OCFILE\) paintOcFileLine\(entry, \(NEW_LOOK \|\| \(cxFileAsks \? cxFileAsks\(\) : false\)\) && !decided \? req : \{\}, change\);\n\s*else paintFileCard\(entry, file\);/, 'an OpenCode page draws the line with its own painter');
  assert.match(PAGE, /const OCFILE = \(CAPS\.has\('acpRequests'\) \|\| AGENT === 'Codex'\) && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
});
