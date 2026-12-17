// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's image that a click opens larger, reached from the keyboard as the Claude Code panel's image, a link, is,
 * for test/vscode/chat/run.js: Tab stops on it with the focus ring, Enter and Space each open it larger, and Esc closes
 * it with the focus back on the image. The page's code is the same on the three kinds of conversation (media/chat.js
 * zoomKeys); the conversation is a new Codex conversation on the stand-in app-server (lib/cx-timeline-rows.js), with a
 * made-up turn posted to its page the way the extension posts one.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* A `w` by `h` PNG of one blue. */
function png(w, h) {
  const table = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let i = 0; i < w; i++) { row[1 + i * 3] = 30; row[2 + i * 3] = 120; row[3 + i * 3] = 200; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/* The view of a Codex conversation with one turn whose reply shows an image wider than any panel. */
function viewOf(now, file) {
  const at = (s) => now - 60000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: 'Show me the wide picture.', at: at(1) },
    { type: 'turnStart', turnId: 'rk1', at: at(1) },
    { type: 'text', delta: `Wide:\n\n![wide strip](${file})\n\nAfter the picture.\n`, at: at(2) },
    { type: 'turnEnd', turnId: 'rk1', reason: 'endTurn', at: at(3) },
  ], now);
}

/* The reply's image: drawn, in the Tab order, opening larger; whether it has the focus and its ring; the viewer's state. */
function readImage() {
  const img = [...document.querySelectorAll('#log .msg.reply .md img')].pop();
  const view = document.getElementById('imageView');
  if (!img) return null;
  const st = getComputedStyle(img);
  return { drawn: !img.hidden && img.naturalWidth > 0, tabIndex: img.tabIndex, hasTabindex: img.hasAttribute('tabindex'), zoomable: img.classList.contains('zoomable'),
    focused: document.activeElement === img, ring: st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0 ? `${st.outlineStyle} ${st.outlineWidth}` : '',
    viewer: !!view && !view.hidden, active: document.activeElement ? `${document.activeElement.tagName}.${document.activeElement.className}` : '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const file = path.join(folder, 'replyimg-keys-wide.png');
  fs.writeFileSync(file, png(3000, 60));
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const opened = await cx.codexPage(t);
    const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
    if (!check(!!opened && !!id, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!chat, 'its page loads')) return;
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now(), file));
    const drawn = await until(async () => { const x = await chat.evaluate(readImage); return x && x.drawn && x.zoomable ? x : null; }, 30000) || await chat.evaluate(readImage);
    if (!check(!!drawn && drawn.drawn && drawn.zoomable && drawn.tabIndex === 0, 'an image wider than the reply is drawn smaller, opens larger and is in the Tab order', drawn)) return;
    /* The pointer on the words before it, then Tab: the next stop is the image. */
    const words = await chat.click('#log .msg.reply .md p', { timeout: 8000 }).then(() => true, () => false);
    if (!check(words, 'a click on the words before the image')) return;
    let got = null;
    for (let i = 0; i < 12 && !(got && got.focused); i++) {
      await page.keyboard.press('Tab');
      await sleep(150);
      got = await chat.evaluate(readImage);
    }
    check(!!got && got.focused, 'Tab stops on the image', got);
    check(!!got && got.focused && !!got.ring, 'with the focus ring drawn around it', got);
    if (!(got && got.focused)) return;
    await shot('replyimg-keys-01-focus', { features: ['images in replies'], part: EDITOR,
      expect: 'A Codex conversation in a tab: the message "Show me the wide picture." and its reply, "Wide:", a wide blue strip as wide as the reply, then "After the picture." The strip has the focus ring around it, a thin line in the theme\'s focus colour 1px outside its edges. Not: no ring, a ring on the words or on the log instead.' });
    await page.keyboard.press('Enter');
    const viaEnter = await until(async () => { const x = await chat.evaluate(readImage); return x && x.viewer ? x : null; }, 5000) || await chat.evaluate(readImage);
    check(!!viaEnter && viaEnter.viewer, 'Enter opens it larger', viaEnter);
    await page.keyboard.press('Escape');
    const back = await until(async () => { const x = await chat.evaluate(readImage); return x && !x.viewer && x.focused ? x : null; }, 5000) || await chat.evaluate(readImage);
    check(!!back && !back.viewer && back.focused, 'Esc closes it, the focus back on the image', back);
    await page.keyboard.press('Space');
    const viaSpace = await until(async () => { const x = await chat.evaluate(readImage); return x && x.viewer ? x : null; }, 5000) || await chat.evaluate(readImage);
    check(!!viaSpace && viaSpace.viewer, 'Space opens it larger as well', viaSpace);
    await page.keyboard.press('Escape');
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  } finally {
    await cx.dropStandIn(call);
  }
}

module.exports = { run, viewOf, png };
