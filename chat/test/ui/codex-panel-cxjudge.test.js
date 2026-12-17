// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a code block's copy button puts on the clipboard. On a Codex page it is the code between the fences, as Codex's
 * panel copies it: the text its markdown lexer gives the block, which ends without the line break before the closing
 * fence that markdown-it keeps in the block. On a Claude Code or OpenCode page it is the block's text as the page holds
 * it.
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
  assert.deepEqual(texts.map((t) => P.codeCopyText(t, 'Codex')), ['x = 1\nprint(x)', 'print("hi")']);
});

test('a Codex page keeps an empty last line that is part of the code, as Codex\'s panel does', () => {
  const [text] = blockTexts('```\nfoo\n\n```\n');
  assert.equal(text, 'foo\n\n');
  assert.equal(P.codeCopyText(text, 'Codex'), 'foo\n');
  assert.equal(P.codeCopyText('', 'Codex'), '');
});

test('a Claude Code or OpenCode page copies the block\'s text as it holds it', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.deepEqual(blockTexts(REPLY).map((t) => P.codeCopyText(t, agent)), ['x = 1\nprint(x)\n', 'print("hi")\n'], agent);
  }
});

test("the copy button of a code block posts that text for the page's agent", () => {
  assert.match(PAGE, /const copy = target\.closest\('button\.copy'\);\n\s*if \(copy\) \{\n\s*const pre = copy\.parentElement\.querySelector\('pre'\);\n\s*api\.postMessage\(\{ type: 'copy', text: P\.codeCopyText\(pre \? pre\.textContent : '', AGENT\) \}\);/);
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
