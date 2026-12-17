// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Codex conversation's page reads a reply's local image as the Claude Code and OpenCode pages do: a file
 * over 8 MB is not drawn, and the page says so before it looks at what the file holds; one within 8 MB is drawn. A
 * picture you sent keeps the larger limit the Codex page reads it with.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { loadImage, MAX_BYTES, CODEX_MAX_BYTES } = require('../../src/host/reply-images');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/* An 8x8 red PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');

function open(engine) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const asked = [];
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    loadImage: (src, o) => { asked.push([src, o]); return loadImage(src, o); }, replyImages: () => true });
  panel.fromPage({ type: 'ready' });
  return { panel, chat, asked };
}

async function answer(panel, id) {
  for (let i = 0; i < 200; i++) {
    const m = panel.posted.find((x) => x && x.type === 'image' && x.id === id);
    if (m) return m.ok ? { ok: true } : { ok: false, reason: m.reason };
    await settle();
  }
  return null;
}

test('a Codex page does not draw a reply image over 8 MB and says so as the OpenCode page does, the Claude Code page in its own words', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-replyimg-'));
  const bigPng = path.join(dir, 'big.png');
  const noise = path.join(dir, 'noise.png');
  const small = path.join(dir, 'small.png');
  fs.writeFileSync(bigPng, Buffer.concat([PNG, Buffer.alloc(Math.round(8.8 * 1048576) - PNG.length)]));
  fs.writeFileSync(noise, crypto.randomBytes(Math.round(8.6 * 1048576)));
  fs.writeFileSync(small, Buffer.concat([PNG, Buffer.alloc(MAX_BYTES - PNG.length)]));
  const pages = { codex: open('codex'), claude: open('claude'), opencode: open('opencode') };
  try {
    const said = {};
    for (const [engine, { panel }] of Object.entries(pages)) {
      panel.fromPage({ type: 'image', id: 'big', src: bigPng });
      panel.fromPage({ type: 'image', id: 'noise', src: `file://${noise}` });
      panel.fromPage({ type: 'image', id: 'small', src: small });
      said[engine] = { big: await answer(panel, 'big'), noise: await answer(panel, 'noise'), small: await answer(panel, 'small') };
    }
    assert.deepEqual(said.codex.big, { ok: false, reason: 'The file is 8.8 MB, over the 8 MB limit for images.' });
    assert.deepEqual(said.codex.noise, { ok: false, reason: 'The file is 8.6 MB, over the 8 MB limit for images.' },
      'the size is judged before the contents');
    assert.deepEqual(said.codex.small, { ok: true }, 'an image of 8 MB is drawn');
    for (const id of ['big', 'noise', 'small']) assert.deepEqual(said.codex[id], said.opencode[id], `${id} on the opencode page`);
    /* The Claude Code page holds the same limit, in Claude Code Plus's words. */
    assert.deepEqual(said.claude.big, { ok: false, reason: 'The file is 8.8 MB; images up to 8 MB are shown.' });
    assert.deepEqual(said.claude.noise, { ok: false, reason: 'The file is 8.6 MB; images up to 8 MB are shown.' });
    assert.deepEqual(said.claude.small, { ok: true });
  } finally {
    for (const { chat } of Object.values(pages)) chat.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a picture you sent on a Codex page is still read with the Codex limit', async () => {
  const { panel, chat, asked } = open('codex');
  try {
    panel.fromPage({ type: 'image', id: 'own1', src: '/w/sent.png', own: true });
    panel.fromPage({ type: 'image', id: 'reply1', src: '/w/reply.png' });
    await answer(panel, 'own1');
    await answer(panel, 'reply1');
    assert.deepEqual(asked.find(([src]) => src === '/w/sent.png'), ['/w/sent.png', { maxBytes: CODEX_MAX_BYTES, engine: 'codex' }]);
    assert.deepEqual(asked.find(([src]) => src === '/w/reply.png'), ['/w/reply.png', { engine: 'codex' }]);
  } finally { chat.dispose(); }
});
