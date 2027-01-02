// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An image larger than a message carries goes in made smaller, for test/vscode/chat/run.js on the stand-ins
 * (media/composer.js imageFit, fitImage; media/chat.js addImageFile; media/home-attach.js add):
 *   - on a new conversation of each agent in an editor tab (Claude Code on the stand-in claude program, Codex on the
 *     stand-in app server, Antigravity on the stand-in agy, OpenCode on the fake backend), a PNG of noise of 2400 by 1600
 *     pixels, some 11 MB, pasted into the box is one card with no note of anything left out; the picture it holds is no
 *     larger than the message carries (5 MB, 3.75 MB on an OpenCode page) and is drawn with its longest side at 2000
 *     pixels on a Claude Code or OpenCode page, as those programs make a large image, and at its own 2400 on a Codex or
 *     Antigravity page; the same picture dropped on the page goes in the same way;
 *   - on the Claude Code page, the same picture as a file, picked with Attach file in VS Code's open dialog (its simple
 *     dialog, which the window draws itself on every system), goes in the same way, and the message sent with it gives
 *     the program an image block of no more than 5 MB;
 *   - on the side bar's home page while New Conversation starts OpenCode, the picture pasted and the file picked with
 *     the home page's Attach file go in as cards, made as small as OpenCode takes.
 * In the open dialog the file's path is typed, its row ticked and Enter pressed once the dialog counts it (pickFile()). The settings
 * and tabs are put back as they were, and an open dialog that stays open is closed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { kit } = require('./t1-menu');
const { clearBox } = require('./dragdrop-probe');
const { sideLeftAsFound } = require('./editor-room');
const { noQuickInput } = require('./step-reset');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const CLAUDE_STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const SIDE_PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const MB = 1024 * 1024;
/* The picture: noise, which a PNG cannot make smaller, so that its file is some 11 MB. */
const W = 2400;
const H = 1600;
/* What opens a new conversation of each agent in an editor tab, written out whole for each, as the window test's
   feature check finds the commands a step runs (test/parts/77-ui-features.js); the largest picture each page's message
   carries, and the longest side it is drawn at once made smaller. */
const PAGES = [
  { agent: 'Claude Code', open: 'return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");', bytes: 5 * MB, side: 2000 },
  { agent: 'Codex', open: 'return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");', bytes: 5 * MB, side: W },
  { agent: 'Antigravity', open: 'return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");', bytes: 5 * MB, side: W },
  { agent: 'OpenCode', open: 'return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");', bytes: 3932160, side: 2000 },
];

/* In the page: VS Code's quick input as a file dialog shows it, for pickFile(): whether it is shown, and the row of the
   file named `name` in its list (null while the list does not have it): whether it is ticked, with the dialog's count
   of ticked rows. */
function dialogNow(name) {
  const w = document.querySelector('.quick-input-widget');
  if (!w || !w.getClientRects().length) return { shown: false, row: null, count: '' };
  const row = [...w.querySelectorAll('.quick-input-list .monaco-list-row')].find((r) => ((r.querySelector('.label-name') || {}).textContent || '').trim() === name);
  return { shown: true, row: row ? { ticked: row.getAttribute('aria-checked') === 'true' } : null, count: ((w.querySelector('.quick-input-count') || {}).textContent || '').trim() };
}

/*
 * In VS Code's simple open dialog over `page`: the path `file` typed into its box, so that the dialog lists the file's
 * folder, then the file's row clicked once the list has it, as a user ticks the file in a dialog that takes several
 * (the click on a row's label ticks it) or picks it in one that takes one (the click accepts it), then Enter once the
 * dialog counts the file as picked ("1 Selected"), and the dialog gone. Enter pressed before the dialog has taken the
 * path can find the words it had before; a ticked row is what it accepts. A dialog still open after Enter is closed
 * (workbench.action.closeQuickOpen through `call`). Resolves to { shown, took, closed }: whether the dialog showed,
 * whether it took the file before Enter (or on the click), and whether it closed of itself.
 */
async function pickFile({ page, call, until, file, ms = 10000 }) {
  const name = path.basename(file);
  const field = page.locator('.quick-input-widget input.input').first();
  if (!(await field.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false))) return { shown: false, took: false, closed: false };
  await field.fill(file);
  const now = () => page.evaluate(dialogNow, name).catch(() => ({ shown: true, row: null, count: '' }));
  const listed = await until(async () => { const d = await now(); return d.row ? d : null; }, ms, 100);
  if (listed) await page.locator('.quick-input-widget .quick-input-list .monaco-list-row .label-name').filter({ hasText: name }).first().click({ timeout: ms }).catch(() => {});
  const took = !!(listed && await until(async () => { const d = await now(); return !d.shown || (d.row && d.row.ticked) || d.count === '1 Selected' ? true : null; }, ms, 100));
  if ((await now()).shown) await field.press('Enter').catch(() => {});
  const gone = async () => !(await now()).shown;
  const closed = !!(await until(async () => ((await gone()) ? true : null), ms, 100));
  if (!closed) {
    await call('await vscode.commands.executeCommand("workbench.action.closeQuickOpen"); return true;').catch(() => {});
    await until(async () => ((await gone()) ? true : null), 5000, 100);
  }
  return { shown: true, took, closed };
}

/* The picture as a PNG file: rows of noise, each led by filter 0. */
function noisePng(w, h) {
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
  const raw = Buffer.alloc((1 + w * 3) * h);
  let x = 2463534242;
  for (let i = 0; i < raw.length; i++) {
    if (i % (1 + w * 3) === 0) { raw[i] = 0; continue; }
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    raw[i] = x & 0xff;
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

/* In the page: the picture drawn as noise on a canvas and written as a PNG, pasted into the box (`how` 'paste') or
   dropped on the conversation with Shift held ('drop'); its size in bytes. */
async function putIn([how, w, h]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const d = g.createImageData(w, h);
  let x = 2463534242;
  for (let i = 0; i < d.data.length; i += 4) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    d.data[i] = x & 0xff; d.data[i + 1] = (x >>> 8) & 0xff; d.data[i + 2] = (x >>> 16) & 0xff; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const make = () => {
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'noise.png', { type: 'image/png' }));
    return dt;
  };
  const box = document.getElementById('input') || document.getElementById('homeInput');
  if (how === 'paste') {
    box.focus();
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: make(), bubbles: true, cancelable: true }));
  } else {
    /* As lib/dragdrop-probe.js dragIn makes a drop: VS Code's page around the webview, which takes a drag of files
       for itself, does not hear these, which stop at the document after the page's own listeners. */
    const log = document.getElementById('log') || document.body;
    const r = log.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 3);
    const stop = (e) => e.stopPropagation();
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const e = new DragEvent(type, { dataTransfer: make(), clientX: x, clientY: y, shiftKey: true, bubbles: true, cancelable: true });
      document.addEventListener(type, stop);
      (document.elementFromPoint(x, y) || document.body).dispatchEvent(e);
      document.removeEventListener(type, stop);
    }
  }
  return blob.size;
}

/* In the page: the image cards over the box (a conversation's or the home page's), the first one's picture, its bytes
   and its size as drawn, and the words of every note of what was left out. */
async function readCards() {
  const cards = [...document.querySelectorAll('#attachments .att-chip.att-image, #homeImages .att-chip.att-image')];
  const img = cards[0] ? cards[0].querySelector('img') : null;
  const src = img ? img.getAttribute('src') || '' : '';
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/.exec(src);
  let size = [0, 0];
  if (m) {
    const pic = new Image();
    await new Promise((r) => { pic.onload = r; pic.onerror = r; pic.src = src; });
    size = [pic.naturalWidth, pic.naturalHeight];
  }
  const shown = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).filter(Boolean);
  return { cards: cards.length, type: m ? m[1] : '', bytes: m ? Math.floor(m[2].length * 3 / 4) - (m[2].endsWith('==') ? 2 : m[2].endsWith('=') ? 1 : 0) : 0, size,
    notes: [...shown('.att-banner:not([hidden]) .att-banner-text'), ...shown('#homeNote:not([hidden]) .home-note-text'), ...shown('#note:not([hidden])'), ...shown('.cx-toasts .cx-toast')] };
}

/* The frame of a page whose `selector` is drawn inside the window part `part`, or null. */
function frameIn(page, part, selector, until, ms = 30000) {
  return until(async () => {
    const area = await page.locator(part).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  }, ms);
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const file = path.join(folder, 'big-screen.png');
  fs.writeFileSync(file, noisePng(W, H));
  const fileBytes = fs.statSync(file).size;
  check(fileBytes > 8 * MB, `big image: the picture's file is larger than a message carries (${fileBytes} bytes)`);
  const read = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const was = { claude: await k.channels(), codex: await read('agentTower.chat.codex.channels'), agy: await read('agentTower.chat.antigravity.channels'), engine: await read('agentTower.chat.engine'),
    simple: await read('files.simpleDialog.enable') };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'big-image-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const claudeLog = path.join(root, 'big-image-claude.jsonl');
  /* The image blocks of the user records of the transcripts the stand-in claude program wrote since `since` under its
     folder `claudeDir` (the run's Claude Code folder: helper/claude-stand-in.js transcriptOf, with
     CLAUDE_STAND_IN_TRANSCRIPT), whose records hold a message whole: the type and the bytes of each. */
  const sentImages = (claudeDir, since) => {
    const out = [];
    const walk = (dir) => {
      let names = [];
      try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const n of names) {
        const p = path.join(dir, n.name);
        if (n.isDirectory()) { walk(p); continue; }
        if (!n.name.endsWith('.jsonl')) continue;
        try { if (fs.statSync(p).mtimeMs < since) continue; } catch (_) { continue; }
        let text = '';
        try { text = fs.readFileSync(p, 'utf8'); } catch (_) { continue; }
        for (const line of text.split('\n')) {
          let o = null;
          try { o = JSON.parse(line); } catch (_) { continue; }
          const content = o && o.type === 'user' && o.message && Array.isArray(o.message.content) ? o.message.content : [];
          for (const b of content) if (b && b.type === 'image' && b.source && typeof b.source.data === 'string') out.push({ type: b.source.media_type, bytes: Buffer.byteLength(b.source.data, 'base64') });
        }
      }
    };
    walk(path.join(claudeDir, 'projects'));
    return out;
  };
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const cardsOf = (f, n = 1) => until(async () => { const r = await f.evaluate(readCards).catch(() => null); return r && r.cards >= n && r.size[0] > 0 ? r : null; }, 30000, 300);
  /* The card's picture made smaller as the page's agent's program makes it: no larger than `bytes`, its longest side `side`. */
  const fits = (r, { bytes, side }) => !!r && r.cards === 1 && !r.notes.length && r.bytes > 0 && r.bytes <= bytes && Math.max(...r.size) === side;
  /* VS Code's open dialog, its simple one, given the path of the picture's file (pickFile()); a dialog that did not take
     the file before Enter is said in a note. */
  const pick = async () => {
    const r = await pickFile({ page, call, until, file });
    if (r.shown && !r.took) console.log(`  note  big image: the open dialog did not list ${path.basename(file)} or did not count it picked within 10 s of the path typed; Enter was pressed all the same`);
    return r;
  };
  const made = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in big image', program: process.execPath, args: [CLAUDE_STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: claudeLog, CLAUDE_STAND_IN_PROFILE: '', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await k.setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl') } }]);
    await k.setting('files.simpleDialog.enable', true);
    await k.trust(folder);

    // BI1. A new conversation of each agent in an editor tab: pasted, then dropped.
    for (const p of PAGES) {
      const say = (what) => `big image, ${p.agent} page: ${what}`;
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const known = ((await k.tabs()) || []).map((x) => x.id);
      await call(p.open).catch(() => {});
      const id = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, say('a new conversation opens in a tab'))) continue;
      made.push(id);
      const f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f, say('its page loads'))) continue;
      const takes = await until(() => f.evaluate(() => (document.getElementById('attach').dataset.images === 'true' ? true : null)).catch(() => null), 20000);
      if (!check(!!takes, say('the page takes images'))) continue;
      await sleep(1000);
      await clear();
      const pasted = await f.evaluate(putIn, ['paste', W, H]).catch((e) => e.message);
      const one = await cardsOf(f) || await f.evaluate(readCards).catch(() => null);
      check(pasted > 5 * MB && fits(one, p), say(`a PNG of ${pasted} bytes pasted goes in made smaller: one card, no note, its picture at most ${p.bytes} bytes with its longest side ${p.side} pixels`), { pasted, one });
      if (p.agent === 'Claude Code') {
        await shot('big-image-01-claude', { part: EDITOR, features: ['big-image'],
          expect: 'A new Claude Code conversation in an editor tab: inside the message box, above the empty text area, one small chip with a grey noise thumbnail, the name noise.png and a ×; no red banner over the box saying an image was left out.' });
      }
      await f.evaluate(clearBox).catch(() => {});
      await until(async () => ((await f.evaluate(readCards).catch(() => ({ cards: 1 }))).cards === 0 ? true : null), 5000);
      if (p.agent === 'Claude Code' || p.agent === 'OpenCode') {
        const dropped = await f.evaluate(putIn, ['drop', W, H]).catch((e) => e.message);
        const two = await cardsOf(f) || await f.evaluate(readCards).catch(() => null);
        check(dropped > 5 * MB && fits(two, p), say('the same picture dropped on the conversation goes in the same way'), { dropped, two });
        await f.evaluate(clearBox).catch(() => {});
        await until(async () => ((await f.evaluate(readCards).catch(() => ({ cards: 1 }))).cards === 0 ? true : null), 5000);
      }
      if (p.agent === 'Claude Code') {
        // BI2. Attach file of the page's "+", and the message sent with it.
        await f.click('#attach', { timeout: 8000 }).catch(() => {});
        await f.locator('#menu .menu-item', { hasText: /Attach file/ }).first().click({ timeout: 8000 }).catch(() => {});
        const asked = await pick();
        const three = asked.shown ? await cardsOf(f) || await f.evaluate(readCards).catch(() => null) : null;
        check(asked.shown && fits(three, p), say(`the picture's file of ${fileBytes} bytes picked with Attach file goes in the same way`), { asked, three });
        const claudeDir = await call('return process.env.CLAUDE_CONFIG_DIR || require("path").join(require("os").homedir(), ".claude");').catch(() => '');
        const since = Date.now() - 1000;
        await f.fill('#input', 'What is in this picture?');
        await f.press('#input', 'Enter');
        const got = await until(() => { const x = claudeDir ? sentImages(claudeDir, since) : []; return x.length ? x : null; }, 30000, 300);
        check(!!got && got.length === 1 && got[0].bytes > 0 && got[0].bytes <= 5 * MB, say('the message sent with it gives the program an image block of no more than 5 MB'), got);
      }
    }

    // BI3. The side bar's home page while New Conversation starts OpenCode: pasted, then picked with Attach file.
    const where = await ext('return api.test.sidebar();').catch(() => null);
    const part = where && SIDE_PARTS[where.viewId];
    if (check(!!part, 'big image: the chat pages have a sidebar view', where)) {
      /* As lib/dragdrop-probe.js reaches it: a conversation opened in the side bar shows the view, and once it is
         closed the view's empty page is the home page. */
      await k.setting('agentTower.chat.engine', 'opencode');
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
      await until(async () => ((await ext('return api.test.sidebar();').catch(() => null)) || {}).current || null, 20000);
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      const home = await frameIn(page, part, '#homeInput', until, 30000);
      if (check(!!home, 'big image: the side bar\'s empty view is its home page while New Conversation starts OpenCode')) {
        const oc = PAGES.find((x) => x.agent === 'OpenCode');
        await home.evaluate(clearBox).catch(() => {});
        await sleep(1000);
        const pasted = await home.evaluate(putIn, ['paste', W, H]).catch((e) => e.message);
        const one = await cardsOf(home) || await home.evaluate(readCards).catch(() => null);
        check(pasted > 5 * MB && fits(one, oc), `big image, side bar home page: a PNG of ${pasted} bytes pasted goes in made as small as OpenCode takes, ${oc.bytes} bytes and 2000 pixels`, { pasted, one });
        await shot('big-image-02-home', { part, features: ['big-image'],
          expect: 'The side bar\'s home page while New Conversation starts OpenCode: over its message box one card with a grey noise thumbnail, the name noise.png and a ×; no note over the box saying an image was left out.' });
        await home.evaluate(clearBox).catch(() => {});
        await until(async () => ((await home.evaluate(readCards).catch(() => ({ cards: 1 }))).cards === 0 ? true : null), 5000);
        await home.click('#homeAttach', { timeout: 8000 }).catch(() => {});
        await home.locator('#homeAttachPop .home-item', { hasText: /Attach file/ }).first().click({ timeout: 8000 }).catch(() => {});
        const asked = await pick();
        const two = asked.shown ? await cardsOf(home) || await home.evaluate(readCards).catch(() => null) : null;
        check(asked.shown && fits(two, oc), 'big image, side bar home page: the picture\'s file picked with its Attach file goes in the same way', { asked, two });
        await home.evaluate(clearBox).catch(() => {});
      }
    }
  } finally {
    await noQuickInput({ page, call, until }).catch(() => {});
    await clear();
    for (const id of made) await k.close(id);
    await k.setting('agentTower.chat.engine', was.engine).catch(() => {});
    await k.putBack(was.claude).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', was.codex).catch(() => {});
    await k.setting('agentTower.chat.antigravity.channels', was.agy).catch(() => {});
    await k.setting('files.simpleDialog.enable', was.simple).catch(() => {});
    try { fs.rmSync(standDir, { recursive: true, force: true }); } catch (_) { /* left for the system */ }
    try { fs.rmSync(file, { force: true }); } catch (_) { /* left in the run's folder */ }
  }
}

module.exports = { run: sideLeftAsFound(run), noisePng, putIn, readCards, pickFile, dialogNow };
