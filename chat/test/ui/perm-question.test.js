// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request that the Claude Code panel asks about in words of its own (the engine's `question`, and
 * `questionClassic` where its older look differs) is headed by that question, and what it is about is shown as the panel
 * shows it: the address WebFetch fetches, the query WebSearch runs with the sites it is limited to, and the host
 * SandboxNetworkAccess connects to, each in a box named over it in the new look; a command to run outside the sandbox
 * has a warning beside its question.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

test('the question a request asks, in the new look and in the older one', () => {
  const search = { tool: 'WebSearch', question: 'Allow this web search?', questionClassic: 'Allow searching for this query?' };
  assert.equal(P.askedQuestion(search, true), 'Allow this web search?');
  assert.equal(P.askedQuestion(search, false), 'Allow searching for this query?');
  assert.equal(P.askedQuestion({ tool: 'WebFetch', question: 'Allow fetching this URL?' }, false), 'Allow fetching this URL?', 'the same in both looks without a classic one');
  assert.equal(P.askedQuestion({ tool: 'Bash', command: 'ls' }, true), '', 'none for a request that asks none');
});

test('what a request is about, in boxes named as the panel names them', () => {
  assert.deepEqual(P.askedBoxes({ tool: 'WebFetch', url: 'https://example.com/a' }, true), { boxes: [{ label: 'Address', text: 'https://example.com/a' }], limits: '' });
  assert.deepEqual(P.askedBoxes({ tool: 'WebSearch', query: 'node 24', allowedDomains: ['nodejs.org', 'github.com'], blockedDomains: ['example.com'] }, true),
    { boxes: [{ label: 'Query', text: 'node 24' }], limits: 'Only on nodejs.org, github.com · Not on example.com' });
  assert.deepEqual(P.askedBoxes({ tool: 'WebSearch', query: 'node 24', allowedDomains: ['nodejs.org'], blockedDomains: ['example.com'] }, false),
    { boxes: [{ label: '', text: 'node 24' }], limits: 'Allowed: nodejs.org · Blocked: example.com' }, 'the older look names neither box nor limits as the new one does');
  assert.deepEqual(P.askedBoxes({ tool: 'SandboxNetworkAccess', host: 'registry.npmjs.org' }, true), { boxes: [{ label: 'Host', text: 'registry.npmjs.org' }], limits: '' });
  assert.equal(P.askedBoxes({ tool: 'mcp__x__y', url: 'https://example.com' }, true), null, "another tool's url is not one to show here (Codex's Action required opens its own)");
  assert.equal(P.askedBoxes({ tool: 'Bash', command: 'ls' }, true), null);
});

test('the card takes the question and the boxes, and marks a command outside the sandbox', () => {
  assert.match(PAGE, /const questionOf = hook\('cardQuestion'\);\n\s*const question = questionOf && !decided && !lines\.headed \? questionOf\(req, NEW_LOOK\) : '';\n\s*if \(question\) Object\.assign\(lines, \{ label: question, tool: '' \}\);/);
  assert.match(PAGE, /const boxesOf = hook\('cardBoxes'\);\n\s*const boxes = boxesOf && !decided \? boxesOf\(req, NEW_LOOK\) : null;\n\s*if \(boxes\) Object\.assign\(lines, \{ what: '', detail: '' \}\);/);
  assert.match(PAGE, /const sandboxWarns = hook\('sandboxWarns'\);\n\s*entry\.heading\.querySelector\('\.perm-label'\)\.classList\.toggle\('warns', !!sandboxWarns && !decided && sandboxWarns\(req\)\);/);
  assert.match(PAGE, /function cardQuestion\(req, newLook\) \{\n\s*return P\.askedQuestion\(req, newLook\);/);
  assert.match(PAGE, /function cardBoxes\(req, newLook\) \{\n\s*return P\.askedBoxes\(req, newLook\);/);
  assert.match(PAGE, /function sandboxWarns\(req\) \{\n\s*return req\.outsideSandbox === true;/);
  for (const n of ['cardQuestion', 'cardBoxes', 'sandboxWarns']) assert.equal(pageHook({ AGENT: 'OpenCode' })(n), null, `${n}: a Claude Code page alone`);
  assert.match(PAGE, /entry\.boxes = el\('div', 'perm-boxes'\);/);
  assert.match(CSS, /\.perm-label\.warns::before \{/);
  assert.match(CSS, /\.perm-box-text \{/);
});
