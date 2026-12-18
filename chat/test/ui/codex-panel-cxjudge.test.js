// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a code block's copy button puts on the clipboard on a Codex page: the code between the fences, without the line
 * break before the closing fence that markdown-it keeps in the block, as Codex's panel copies it (the page's shared
 * codeCopyText).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const P = require('../../media/chat.js');
const md = require('markdown-it')({ html: false, linkify: true, breaks: true });

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/* The text of each code block of `src` as the page holds it: markdown-it's HTML with its lines in spans (codeLines),
   read as a <pre>'s textContent reads it. */
function blockTexts(src) {
  return [...P.markdownHtml(md, src, false).matchAll(/<pre><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)]
    .map((m) => P.codeLines(m[1]).replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]));
}

const REPLY = 'Two blocks:\n\n```python\nx = 1\nprint(x)\n```\n\n```\nprint("hi")\n```\n';

test('a Codex page copies a block of several lines and one of one line without a line break at their end', () => {
  const texts = blockTexts(REPLY);
  assert.deepEqual(texts, ['x = 1\nprint(x)\n', 'print("hi")\n'], 'the page holds each block with the line break markdown-it leaves');
  assert.deepEqual(texts.map((t, i) => P.codeCopyText(t, i ? '' : 'language-python')), ['x = 1\nprint(x)', 'print("hi")']);
});

test("the copy button of a code block posts that text", () => {
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: pre \? P\.codeCopyText\(pre\.textContent, code \? code\.className : '', AGENT\) : '' \}\)/);
});

/*
 * Persistent mode from "/persistent": the model it puts the conversation on is named to the tab at once (onModel), so
 * that the model pill names it, as Codex's composer shows the model picked for Persistent mode; a failure names none.
 */
const CX = require('../../src/host/codex-composer');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));
const LONG = [{ id: 'gpt-long', model: 'gpt-long', displayName: 'GPT Long', current: false }];

function persistentPart(usePersistent, models = LONG) {
  const named = [];
  const posts = [];
  const conversation = { id: 'c1', cwd: '/w', on: () => () => {}, usePersistent };
  const part = CX.createCodexComposer({ conversation, engine: () => ({ persistentModels: async () => ({ models }) }), post: (m) => posts.push(m),
    vscode: { env: {}, window: {} }, onModel: (id) => named.push(id) });
  return { part, named, posts };
}

test('the model /persistent puts the conversation on is named to the tab, picked from its list or its own', async () => {
  const h = persistentPart(async (m) => m || 'gpt-long');
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  await h.part.run('persistent');
  assert.deepEqual(h.named, [], 'nothing is named while the list is open');
  h.part.onMessage({ type: 'codexUsePersistent', model: 'gpt-long' });
  await settle();
  assert.deepEqual(h.named, ['gpt-long']);
  const own = persistentPart(async () => 'gpt-long', [{ ...LONG[0], current: true }]);
  own.part.onMessage({ type: 'codexReady' });
  await settle();
  await own.part.run('persistent');
  await settle();
  assert.deepEqual(own.named, ['gpt-long'], "the conversation's own model, put on straight away");
});

test('a /persistent that Codex refuses names no model and says why', async () => {
  const h = persistentPart(async () => { throw new Error('gpt-long does not take the persistent effort'); });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  h.part.onMessage({ type: 'codexUsePersistent', model: 'gpt-long' });
  await settle();
  assert.deepEqual(h.named, []);
  assert.deepEqual(h.posts.filter((m) => m.type === 'note').map((m) => m.text), ['gpt-long does not take the persistent effort']);
});

test("a Codex tab's model pill follows the model /persistent puts the conversation on", () => {
  assert.match(INDEX, /createCodexComposer\(\{[^}]*\bonModel: \(\) => chat\.showModel\(conv\.getModel\(\)\)/);
});

/* The window step cx-judge reads the model pill after a model is picked from Persistent mode's list: the page hears of
   the effort with the conversation's options before the host names the model (onModel above), so a reading in between
   names Persistent with the model the conversation had before. */
test('cx-judge: the model pill is read once it names the model picked at Persistent, not as soon as it shows Persistent', () => {
  const STEP = path.join(ROOT, '..', 'test', 'vscode', 'chat', 'lib', 'cx-judge.js');
  const { onPersistent } = require(STEP);
  const between = { agent: 'Codex', name: 'GPT Test', effort: 'Persistent', pill: 'GPT Test Persistent', open: false, rows: [], checked: [], efforts: [] };
  assert.equal(onPersistent(between), false, 'Persistent with the model it had before is between the two messages');
  assert.equal(onPersistent({ ...between, name: 'GPT Long', pill: 'GPT Long Persistent' }), true, 'the model picked at Persistent is where it ends');
  assert.equal(onPersistent({ ...between, name: 'GPT Long', effort: 'Medium', pill: 'GPT Long Medium' }), false, 'the model picked at another effort is not where it ends');
  assert.equal(onPersistent(null), false);
  const src = fs.readFileSync(STEP, 'utf8');
  assert.match(src, /const pill = await until\(async \(\) => \{ const m = await chat\.evaluate\(readModel\); return onPersistent\(m\) \? m : null; \}, 10000\);/,
    'the step waits until the pill names both');
  assert.doesNotMatch(src, /return m\.effort === 'Persistent' \? m : null/, 'not only the effort');
});
