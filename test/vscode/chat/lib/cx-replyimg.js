// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's local images on a Codex conversation's page, for test/vscode/chat/run.js, with the 8 MB limit of the Claude
 * Code and OpenCode pages. An image within 8 MB is drawn. In place of a file over 8 MB, whether a real PNG or bytes
 * that are no image at all, the page says in the OpenCode page's words that it is over the 8 MB limit; the size is
 * checked before the contents. An image at a relative path is a link that opens the file (reply-image-path.js); and a
 * code block's copy button puts its code on the clipboard without the line break that ends it, as Codex's own page
 * takes a block's code. The conversation is a new Codex conversation on the stand-in app-server
 * (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the extension posts one.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cx = require('./cx-timeline-rows');
const { ownTabsClosed } = require('./own-tabs');
const RIP = require('./reply-image-path');

const EDITOR = '#workbench\\.parts\\.editor';
/* An 8x8 red PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');

/* The view of a Codex conversation with one turn whose reply shows the three images. */
function viewOf(now, files) {
  const at = (s) => now - 60000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: 'Show me the three pictures.', at: at(1) },
    { type: 'turnStart', turnId: 'ri1', at: at(1) },
    { type: 'text', delta: `Small:\n\n![small square](${files.small})\n\nBig:\n\n![big picture](${files.big})\n\nNoise:\n\n![noise](${files.noise})\n`, at: at(2) },
    { type: 'turnEnd', turnId: 'ri1', reason: 'endTurn', at: at(3) },
  ], now);
}

/* The path a box in an image's place is known by on the page: a reply's drive path in a link or an image is written
   there with forward slashes (media/composer.js driveSlashes), so C:\w\x.png is the box of C:/w/x.png. */
const shownPath = (p) => (/^[A-Za-z]:\\/.test(p) ? p.replace(/\\/g, '/') : p);

/* What the reply shows for each image: drawn, with its width, or the words in its place. */
function readImages() {
  const r = [...document.querySelectorAll('#log .msg.reply')].pop();
  if (!r) return null;
  const out = {};
  for (const i of r.querySelectorAll('img.reply-image')) {
    if (!i.hidden && /^data:image\//.test(i.getAttribute('src') || '') && i.naturalWidth > 0) out[i.alt] = { drawn: true, w: i.naturalWidth };
  }
  for (const b of r.querySelectorAll('.image-missing:not(.image-loading)')) {
    const t = b.querySelector('.image-note-text');
    out[b.title] = { drawn: false, text: t ? t.textContent : '' };
  }
  return out;
}

/* A Codex reply's code block copied on page `chat`: the code without the line break that ends it. The clipboard is put
   back after. */
const CODE = 'x = 1\nprint(x)';
async function copyCheck(t, chat) {
  const { call, check, until } = t;
  const NOTHING = 'cx-replyimg: nothing copied yet';
  const now = Date.now();
  const v = cx.viewOf([
    { type: 'userMessage', text: 'Show me the code.', at: now - 50000 },
    { type: 'turnStart', turnId: 'ri2', at: now - 50000 },
    { type: 'text', delta: `The code:\n\n\`\`\`python\n${CODE}\n\`\`\`\n`, at: now - 49000 },
    { type: 'turnEnd', turnId: 'ri2', reason: 'endTurn', at: now - 48000 },
  ], now);
  await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  const there = await until(() => chat.evaluate(() => !!document.querySelector('#log .msg.reply .code > .copy')), 15000, 200);
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  await call('await vscode.env.clipboard.writeText(arg); return true;', NOTHING).catch(() => {});
  await chat.evaluate(() => { const b = document.querySelector('#log .msg.reply .code > .copy'); if (b) b.click(); });
  const clip = await until(async () => { const x = await call('return await vscode.env.clipboard.readText();').catch(() => NOTHING); return x !== NOTHING ? x : null; }, 6000, 100);
  check(!!there && clip === CODE, "Codex: a code block's copy puts its code on the clipboard without the line break that ends it, as Codex's page takes a block's code", { clip, there });
  await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const files = { small: path.join(folder, 'replyimg-small.png'), big: path.join(folder, 'replyimg-big.png'), noise: path.join(folder, 'replyimg-noise.png') };
  fs.writeFileSync(files.small, PNG);
  fs.writeFileSync(files.big, Buffer.concat([PNG, Buffer.alloc(Math.round(8.8 * 1048576) - PNG.length)]));
  fs.writeFileSync(files.noise, crypto.randomBytes(Math.round(8.6 * 1048576)));
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const opened = await cx.codexPage(t);
    const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
    if (!check(!!opened && !!id, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!chat, 'its page loads')) return;
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now(), files));
    const got = await until(async () => {
      const x = await chat.evaluate(readImages);
      return x && x['small square'] && (x[shownPath(files.big)] || x['big picture']) && (x[shownPath(files.noise)] || x.noise) ? x : null;
    }, 30000) || await chat.evaluate(readImages);
    const small = got && got['small square'];
    check(!!small && small.drawn && small.w === 8, "a Codex reply's local image within 8 MB is drawn", got);
    const big = got && (got[shownPath(files.big)] || got['big picture']);
    check(!!big && !big.drawn && big.text === 'The file is 8.8 MB, over the 8 MB limit for images.',
      "an 8.8 MB PNG in a Codex reply is not drawn; the page says it is over the 8 MB limit", got);
    const noise = got && (got[shownPath(files.noise)] || got.noise);
    check(!!noise && !noise.drawn && noise.text === 'The file is 8.6 MB, over the 8 MB limit for images.',
      'in place of 8.6 MB of bytes that are no image the page says it is over the 8 MB limit, the size judged before the contents', got);
    await shot('cx-replyimg-01-limit', { features: ['images in replies'], part: EDITOR,
      expect: 'A Codex conversation in a tab: the message "Show me the three pictures." and its reply. Under "Small:" a small red square; under "Big:" and under "Noise:" each a box with a dashed border, holding "The file is 8.8 MB, over the 8 MB limit for images." and "The file is 8.6 MB, over the 8 MB limit for images." with the file\'s path under the words in the editor\'s font, dimmed.' });
    await RIP.check(t, chat, 'Codex', folder);
    await copyCheck(t, chat);
    await cx.closeTab(call, opened.uri);
  } finally {
    await cx.dropStandIn(call);
  }
}

/* Its tab is closed however the step ends, by the id it is named by (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run), viewOf, shownPath };
