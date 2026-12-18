// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code WebFetch drawn as the Claude Code panel's new look draws it: "Web fetch" and the address, Fetched or Not
   fetched at the end of the row from the engine's `fetched`, and Fetched opening what the call got. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { fetchedText } = require('../../src/ui/chat-panel.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const turn = (result) => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([
    { type: 'turnStart', id: 't1' },
    { type: 'toolCall', id: 'c1', name: 'WebFetch', input: { url: 'https://example.com/a', prompt: 'Summarize it' } },
    { type: 'toolResult', id: 'c1', content: 'An example page.', ...result },
  ], s, 1000);
  return s.items.find((x) => x.kind === 'tool');
};

test('the view model keeps whether the fetch got the page, and nothing when the engine does not say', () => {
  assert.equal(turn({ fetched: true }).fetched, true);
  assert.equal(turn({ fetched: false }).fetched, false);
  assert.equal('fetched' in turn({}), false, 'a call the engine says nothing of');
  assert.equal('fetched' in turn({ fetched: 'yes' }), false, 'only true or false');
  assert.equal(turn({ fetched: true }).summary, 'https://example.com/a', 'the row names the address');
});

test('Fetched opens the address, a blank line and what the call got', () => {
  const it = turn({ fetched: true });
  assert.equal(fetchedText(it), 'https://example.com/a\n\nAn example page.');
  assert.equal(fetchedText({ input: '{ "url": "https://x', summary: 'https://x.org', result: 'Body' }), 'https://x.org\n\nBody',
    'an input cut short names no address: the summary does');
  assert.match(PANEL, /case 'openFetched': \{\n\s*const item = this\.state\.items\.find\(\(it\) => it\.id === String\(msg\.itemId \|\| ''\) && it\.kind === 'tool' && it\.fetched === true\);\n\s*if \(item\) openContent\(this\.vscode, \{ title: partTitle\(item\.name \|\| 'WebFetch', 'output', this\.state\.engine\), text: fetchedText\(item\), wraps: true,\n\s*named: true \}\)/,
    'by the row\'s id, only for a fetch that got the page, the text taken from the host\'s own copy, wrapped in a read-only editor');
});

test('the page names the row "Web fetch" and says Fetched or Not fetched at its end; Fetched is a link', () => {
  assert.match(PAGE, /if \(item\.name === 'WebFetch'\) return \{ name: 'Web fetch', summary: String\(item\.summary \|\| ''\) \};/);
  assert.match(PAGE, /else if \(typeof item\.fetched === 'boolean' && item\.state === 'done'\) entry\.state\.textContent = item\.fetched \? 'Fetched' : 'Not fetched';/);
  assert.match(PAGE, /const opensPage = item\.fetched === true && item\.state === 'done' && !declined;\n\s*entry\.state\.classList\.toggle\('fetched-open', opensPage\);/);
  assert.match(PAGE, /const fetchedOpen = target\.closest\('\.tool-state\.fetched-open'\);\n\s*if \(fetchedOpen\) \{\n\s*const row = fetchedOpen\.closest\('\[data-id\]'\);\n\s*if \(row\) api\.postMessage\(\{ type: 'openFetched', itemId: row\.dataset\.id \}\);\n\s*return;/,
    'a click on it opens the page without opening or closing the row');
  assert.match(CSS, /\.tool-head \.tool-state\.fetched-open,\n\.tool-head \.tool-state\[data-opens\] \{\n\s*cursor: pointer;/);
});
