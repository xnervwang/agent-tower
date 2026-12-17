// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why a reply's local file is not shown as an image, in the words of the page it is on (src/host/reply-images.js): a
 * Claude Code conversation's page says three of them as Claude Code Plus does under the Claude Code panel's replies,
 * the OpenCode and Codex pages as OpenCode Agent Plus does; the other reasons are the same on every page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadImage, MAX_BYTES } = require('../../src/host/reply-images');

function files(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-image-words-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const noise = path.join(dir, 'noise.png');
  fs.writeFileSync(noise, 'these bytes are no picture');
  const big = path.join(dir, 'big.png');
  fs.writeFileSync(big, Buffer.alloc(9 * 1048576));
  return { dir, noise, big, text: path.join(dir, 'notes.txt'), gone: path.join(dir, 'gone.png') };
}

test("a Claude Code page's three reasons are Claude Code Plus's", async (t) => {
  const f = files(t);
  const opts = { engine: 'claude' };
  assert.deepEqual(await loadImage(f.text, opts), { ok: false, reason: 'This is not a PNG, JPEG, GIF, WebP or SVG image file.' });
  assert.deepEqual(await loadImage(f.big, opts), { ok: false, reason: 'The file is 9.0 MB; images up to 8 MB are shown.' });
  assert.deepEqual(await loadImage(f.noise, opts), { ok: false, reason: 'The file is not a PNG, JPEG, GIF, WebP or SVG image.' });
  /* The others are the same as on every page. */
  assert.deepEqual(await loadImage(f.gone, opts), { ok: false, reason: 'There is no such file.' });
  assert.deepEqual(await loadImage('picture.png', opts), { ok: false, reason: 'Only an absolute path or a file:// address is shown as an image.' });
});

test("an OpenCode or Codex page's reasons, and one with no engine, are OpenCode Agent Plus's", async (t) => {
  const f = files(t);
  for (const engine of ['opencode', 'codex', '', undefined]) {
    const opts = engine === undefined ? undefined : { engine };
    assert.deepEqual(await loadImage(f.text, opts), { ok: false, reason: 'The file name does not end in .png, .jpg, .jpeg, .gif, .webp or .svg.' }, String(engine));
    assert.deepEqual(await loadImage(f.big, opts), { ok: false, reason: 'The file is 9.0 MB, over the 8 MB limit for images.' }, String(engine));
    assert.deepEqual(await loadImage(f.noise, opts), { ok: false, reason: "The file's contents are not a PNG, JPEG, GIF, WebP or SVG image." }, String(engine));
  }
});

test("the chat panel tells the reader which agent's page the image is for", () => {
  const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
  const call = /this\.loadImage\(src, ([^\n]+)\)\)\.then\(/.exec(panel);
  assert.ok(call, 'the panel reads an image with loadImage');
  assert.match(call[1], /\{ maxBytes: CODEX_MAX_BYTES, engine \} : \{ engine \}/);
  assert.match(panel, /const engine = \(this\.conversation && this\.conversation\.engine\) \|\| '';/);
});

test("a Claude Code page says the limit it read the file up to", async (t) => {
  const f = files(t);
  const r = await loadImage(f.big, { engine: 'claude', maxBytes: MAX_BYTES });
  assert.equal(r.reason, 'The file is 9.0 MB; images up to 8 MB are shown.');
});
