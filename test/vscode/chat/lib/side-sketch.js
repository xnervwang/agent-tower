// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sketch on the empty chat sidebar, for test/vscode/chat/run.js (step side-sketch): with each agent for new
 * conversations, a sketch drawn on the page the empty sidebar shows and sent with the message that starts the
 * conversation. With Codex, on the stand-in app-server, and Claude Code, on the stand-in claude program, that page is
 * the sidebar's own page for a new conversation (chat/src/host/chat-sidebar.js stand()), whose first message makes it a
 * conversation, Codex's starting one of its own in its place; with OpenCode it is the sidebar's home page
 * (chat-sidebar.js, media/home-attach.js). OpenCode comes last, as in lib/side-plus.js, so that the sidebar is left on
 * its home page: an empty sidebar for Codex makes a new conversation's page on the stand-in's channel, which would stay
 * there once the channel goes.
 *
 * On each: "+" lists Sketch with its mark (on the home page after Attach file, on a Codex page in Add after Plan mode,
 * as on Codex's own blank page), picked it opens the editor over the narrow sidebar, a line drawn and Attach sketch put
 * the picture in a card over the box; on the home page a picture pasted into the box goes in a card after it, an image
 * and a text file dragged from VS Code's Explorer go in the box as @ references, as on a conversation's page, with no
 * banner, and the sketch's card opens the editor again. Sent, the conversation's first message holds the pictures and
 * the files: on the home page its two picture cards and the image named with @, and the fake backend's reply names
 * each picture it was sent and reads the text file (chat/test/vscode/fake-backend.js received), as the host hands
 * the message on with no picture data for the cards; on
 * Claude Code's page the sent message's card, of the size the card had; and on Codex's the stand-in app-server receives
 * the sketch as the turn's image input (test/fake-codex/sketch-input.js). Pictures of "+" open on each, of the home
 * page's cards, and of each page with its message sent go to the run's shots, beside those of Codex's own side bar
 * (lib/side-plus-official.js runSketch, step side-sketch-official). The settings go back as they were, and the
 * secondary side bar is left shown or closed as it was found.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const CTR = require('./cx-timeline-rows');
const { helpers } = require('./window');
const { sideLeftAsFound } = require('./editor-room');
const { png } = require('./replyimg-keys');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_INPUT_EXTRA = path.join(ROOT, 'test', 'fake-codex', 'sketch-input.js');
const CX_EXTRA = path.join(__dirname, 'cx-timeline-rows.js');
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const WORDS = 'Reply with the single word OK.';

/* In a page: the open "+" menu's rows, the home page's or a conversation page's, by name, and whether each shows
   Sketch's mark. */
function readMenu() {
  const home = document.getElementById('homeAttachPop');
  const cx = document.getElementById('homePop');
  const m = document.getElementById('menu');
  const rows = home && !home.hidden ? [...home.querySelectorAll('.home-item')] : cx && !cx.hidden ? [...cx.querySelectorAll('.home-item')]
    : m && !m.hidden ? [...m.querySelectorAll('.menu-item')] : [];
  return rows.map((r) => ({ name: ((r.querySelector('.home-name, .menu-name') || r).textContent || '').trim(),
    mark: !!r.querySelector('img.sketch-mark, img.home-plugin-icon[src^="data:image/svg"], img.cx-plugin-icon[src^="data:image/svg"]') }));
}
/* In a page: the editor's box, what its canvas holds and its Attach sketch. */
function readSketch() {
  const box = document.querySelector('.sketch-box');
  const cv = box ? box.querySelector('canvas.sketch-base') : null;
  let inked = 0;
  if (cv && cv.width && cv.height) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) inked += 1;
  }
  const done = box ? box.querySelector('.sketch-done') : null;
  return { open: !!box, sheet: !!box && box.classList.contains('sheet'), inked, done: done ? { disabled: done.disabled } : null, flight: !!document.querySelector('.sketch-flight') };
}
/* In a page: the picture cards over its box, the home page's or a conversation page's, each with the size its thumbnail
   decoded and whether it is a sketch's. */
function readCards() {
  return [...document.querySelectorAll('#homeImages .att-chip.att-image, #attachments .att-chip.att-image')].map((c) => {
    const img = c.querySelector('img');
    return { name: ((c.querySelector('.att-name') || {}).textContent || '').trim(), hidden: c.style.visibility === 'hidden', sketch: c.hasAttribute('data-sketch'),
      png: /^data:image\/png;base64,/.test(img ? img.getAttribute('src') || '' : ''), size: img && img.complete ? [img.naturalWidth, img.naturalHeight] : [0, 0] };
  });
}
/* In a page: the picture cards of its first message, and the words of the log after it. */
function readFirst() {
  const u = document.querySelector('#log .msg.user');
  return { cards: u ? u.querySelectorAll('.att-card.att-image').length : 0, names: u ? [...u.querySelectorAll('.att-card.att-image .att-name')].map((n) => n.textContent.trim()) : [],
    text: (document.getElementById('log') || document.body).innerText.replace(/\s+/g, ' ') };
}
/* In a page: the pictures of its first message sent, each its width and height, once they have decoded. */
function readSent() {
  const u = document.querySelector('#log .msg.user');
  const imgs = u ? [...u.querySelectorAll('.att-card.att-image img')] : [];
  return imgs.length && imgs.every((i) => i.complete && i.naturalWidth > 0) ? imgs.map((i) => [i.naturalWidth, i.naturalHeight]) : null;
}
/* The width and height of a PNG in a data: URL, from its header. */
function pngSize(url) {
  const m = /^data:image\/png;base64,(.+)$/.exec(String(url || ''));
  if (!m) return null;
  const b = Buffer.from(m[1], 'base64');
  return b.length > 24 && b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const { setting } = helpers(call);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'side-sketch-'));
  const codexInput = path.join(tmp, 'codex-input.jsonl');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const claudeWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("claude.channels").globalValue;');
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => ({}));
  const showView = async () => {
    const { viewId } = await sidebarNow();
    await call('await vscode.commands.executeCommand(arg + ".focus"); return true;', viewId || 'agentTower.chat.sidebarSecondary').catch(() => {});
  };
  const closeSide = () => call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  /* The shown page in the secondary side bar with a message box: the conversation `id`'s, or the home page with `home`. */
  const sidePage = async ({ id = '', home = false } = {}) => {
    const r = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!r) return null;
    for (const f of page.frames()) {
      try {
        const m = await f.evaluate(() => ({ home: !!document.getElementById('homeInput'), input: !!document.getElementById('input'), conversation: (document.body && document.body.dataset.conversation) || '' }));
        if (home ? !m.home : !(m.input && (!id || m.conversation === id))) continue;
        let top = f;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.width > 0 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height) return f;
      } catch (_) { /* detached */ }
    }
    return null;
  };

  /* A line drawn on the open editor's canvas and Attach sketch: the card it lands in, or null. */
  const drawAndAttach = async (f, say, cardsBefore) => {
    const opened = await until(async () => { const s = await f.evaluate(readSketch); return s.open ? s : null; }, 20000) || await f.evaluate(readSketch).catch(() => ({}));
    if (!check(opened.open, say('Sketch picked from "+" opens the editor over the narrow sidebar, its drawer'), opened)) return null;
    check(opened.sheet === true, say('as the drawer of a narrow page'), opened);
    const canvas = await f.locator('canvas.sketch-base').boundingBox().catch(() => null);
    if (!check(!!canvas, say('the canvas is there to draw on'))) return null;
    await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.4);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(canvas.x + canvas.width * (0.3 + i * 0.03), canvas.y + canvas.height * (0.4 + i * 0.015));
    await page.mouse.up();
    const drawn = await until(async () => { const s = await f.evaluate(readSketch); return s.inked > 0 && s.done && !s.done.disabled ? s : null; }, 5000) || await f.evaluate(readSketch);
    check(drawn.inked > 0 && !!drawn.done && !drawn.done.disabled, say('a line drawn shows on the canvas and turns Attach sketch on'), drawn);
    await f.click('.sketch-done', { timeout: 5000 }).catch(() => {});
    const landed = await until(async () => {
      const [s, c] = await Promise.all([f.evaluate(readSketch), f.evaluate(readCards)]);
      return !s.open && !s.flight && c.length === cardsBefore + 1 && !c[cardsBefore].hidden && c[cardsBefore].size[0] > 0 ? c[cardsBefore] : null;
    }, 10000);
    check(!!landed && landed.sketch && landed.png && landed.size[0] < canvas.width, say('Attach sketch closes the editor and the picture lands in a card of its own over the box, a PNG cut to the line'),
      { landed, cards: await f.evaluate(readCards).catch(() => null) });
    return landed;
  };
  /* "+" opened on page `f` by its button `plusSel`: its rows, Sketch's with its mark; picked, the editor opens. */
  const plusSketch = async (f, plusSel, say, after) => {
    await f.click(plusSel, { timeout: 8000 }).catch(() => {});
    const rows = await until(async () => { const r = await f.evaluate(readMenu); return r.some((x) => x.name === 'Sketch') ? r : null; }, 10000) || await f.evaluate(readMenu).catch(() => []);
    const at = rows.findIndex((x) => x.name === 'Sketch');
    check(at >= 0 && rows[at].mark, say('"+" lists Sketch with its mark'), rows);
    check(at > rows.findIndex((x) => x.name === after), say(`after ${after}`), rows.map((x) => x.name));
    return rows;
  };

  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});

    // Codex, on the stand-in app-server: the sidebar's own page, whose first message starts a conversation in its place.
    {
      const say = (what) => `side sketch, Codex's page in the empty sidebar: ${what}`;
      await CTR.useStandIn(call, { SKETCH_CODEX_INPUT: codexInput, FAKE_CODEX_EXTRA: [CODEX_INPUT_EXTRA, CX_EXTRA].join(path.delimiter) }, 'Side sketch stand-in');
      await setting('agentTower.chat.engine', 'codex');
      await closeSide();
      await showView();
      const id = await until(async () => { const s = await sidebarNow(); return s && s.standby ? s.standby : null; }, 30000, 200);
      const f = id ? await until(() => sidePage({ id }), 30000, 300) : null;
      if (check(!!f, say('the empty sidebar shows its own page for a new conversation'), await sidebarNow())) {
        await CTR.pageSettled(t, f).catch(() => {});
        await plusSketch(f, '#attach', say, 'Plan mode');
        await shot('side-sketch-01-codex', { features: ['side-sketch'], part: SIDE, settle: 300,
          expect: 'The secondary side bar Agent Tower Chat showing a new Codex conversation\'s page: the "+" menu open, its Add group ending with Sketch (Draw a sketch) and a small green scribble as its icon, after Plan mode, as on Codex\'s own blank page.' });
        await f.locator('#menu .menu-item', { hasText: /^\s*Sketch/ }).first().click({ timeout: 8000 }).catch(() => {});
        const card = await drawAndAttach(f, say, 0);
        await f.click('#input', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type(WORDS);
        await page.keyboard.press('Enter');
        const got = await until(() => {
          try { const l = fs.readFileSync(codexInput, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).find((x) => x.images.length); return l ? l.images.map(pngSize) : null; } catch (_) { return null; }
        }, 30000);
        check(!!got && got.length === 1 && !!card && !!got[0] && got[0][0] === card.size[0] && got[0][1] === card.size[1],
          say('sent, the conversation started for it is sent the sketch as its first turn\'s image input'), { got, card: card && card.size });
        await shot('side-sketch-02-codex', { features: ['side-sketch'], part: SIDE, settle: 600,
          expect: 'The secondary side bar Agent Tower Chat showing the Codex conversation the message started, its first message, "Reply with the single word OK.", with the sketch\'s picture card.' });
      }
      await closeSide();
    }
    // Claude Code, on the stand-in claude program: the sidebar's own page for a new conversation.
    {
      const say = (what) => `side sketch, Claude Code's page in the empty sidebar: ${what}`;
      await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in side sketch', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(root, 'side-sketch.jsonl') } }]);
      const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
        return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch(() => false);
      check(trusted === true, 'side sketch: the workspace folder is trusted for Claude Code', trusted);
      await setting('agentTower.chat.engine', 'claude');
      await closeSide();
      await showView();
      const id = await until(async () => { const s = await sidebarNow(); return s && s.standby ? s.standby : null; }, 30000, 200);
      const f = id ? await until(() => sidePage({ id }), 30000, 300) : null;
      if (check(!!f, say('the empty sidebar shows its own page for a new conversation'), await sidebarNow())) {
        await until(() => f.evaluate(() => (document.getElementById('attach').dataset.images === 'true' ? true : null)).catch(() => null), 20000);
        await plusSketch(f, '#attach', say, 'Attach file');
        await shot('side-sketch-01-claude', { features: ['side-sketch'], part: SIDE, settle: 300,
          expect: 'The secondary side bar Agent Tower Chat showing a new Claude Code conversation\'s page: the "+" menu open over the message box, its last row Sketch (Draw a sketch) with a small green scribble as its icon.' });
        await f.locator('#menu .menu-item', { hasText: /^\s*Sketch/ }).first().click({ timeout: 8000 }).catch(() => {});
        const card = await drawAndAttach(f, say, 0);
        await f.click('#input', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type(WORDS);
        await page.keyboard.press('Enter');
        const sent = await until(() => f.evaluate(readSent).catch(() => null), 30000, 300);
        check(!!sent && sent.length === 1 && !!card && sent[0][0] === card.size[0] && sent[0][1] === card.size[1], say('sent, the conversation\'s first message holds the sketch'), { sent, card: card && card.size });
        const s = await sidebarNow();
        check(s.current === id, say('the page is the conversation shown from then on'), s);
      }
      await closeSide();
    }

    // OpenCode: the home page.
    {
      const say = (what) => `side sketch, OpenCode's home page: ${what}`;
      await setting('agentTower.chat.engine', 'opencode');
      await closeSide();
      await showView();
      const f = await until(() => sidePage({ home: true }), 30000, 300);
      if (check(!!f, say('the empty sidebar shows the home page'), await sidebarNow())) {
        const plus = await f.evaluate(() => { const b = document.getElementById('homeAttach'); return b ? { shown: !b.hidden && b.getClientRects().length > 0, label: b.getAttribute('aria-label') } : null; });
        check(!!plus && plus.shown && plus.label === 'Add', say('its box has a "+" at its bottom left'), plus);
        const rows = await plusSketch(f, '#homeAttach', say, 'Attach file');
        check(rows.length === 2 && rows[0].name === 'Attach file', say('"+" has Attach file and Sketch, as a Claude Code or OpenCode page has them'), rows);
        await shot('side-sketch-01-opencode', { features: ['side-sketch'], part: SIDE, settle: 300,
          expect: 'The secondary side bar Agent Tower Chat showing its home page with OpenCode for new conversations: a menu opened over the "+" at the bottom left of the message box, with two rows, Attach file (From your computer) and Sketch (Draw a sketch) with a small green scribble as its icon.' });
        await f.locator('#homeAttachPop .home-item', { hasText: /Sketch/ }).first().click({ timeout: 8000 }).catch(() => {});
        const card = await drawAndAttach(f, say, 0);
        /* A picture pasted into the box goes in a card after the sketch's. */
        await f.click('#homeInput', { timeout: 8000 }).catch(() => {});
        await f.evaluate((b64) => {
          const box = document.getElementById('homeInput');
          box.focus();
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], 'image.png', { type: 'image/png' }));
          box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        }, png(30, 12).toString('base64'));
        const two = await until(async () => { const c = await f.evaluate(readCards); return c.length === 2 && c[1].size[0] > 0 ? c : null; }, 10000) || await f.evaluate(readCards).catch(() => []);
        check(two.length === 2 && two[0].sketch && !two[1].sketch && two[1].name === 'Image 2' && two[1].size[0] === 30 && two[1].size[1] === 12,
          say('a picture pasted into the box goes in a card after the sketch\'s, named as a conversation\'s page names it'), two);
        await shot('side-sketch-02-opencode', { features: ['side-sketch'], part: SIDE, settle: 300,
          expect: 'The secondary side bar Agent Tower Chat showing its home page with OpenCode for new conversations: over the message box two small picture cards in a row, the first a dark picture with a short white slanted line, named Sketch.png, the second a small picture named Image 2, each with × at its right end; a "+" at the box\'s bottom left and the send button at its bottom right.' });
        /* An image and a text file dragged from VS Code's Explorer, as its drop carries them (a list of their URIs): both
           go in the box as @ references, as a conversation's page puts them (chat/src/host/mentions.js refsOfFiles),
           the cards stay as they were and no banner shows. */
        const dropPng = path.join(folder, 'side-sketch-drop.png');
        const dropTxt = path.join(folder, 'side-sketch-drop.txt');
        fs.writeFileSync(dropPng, png(20, 10));
        fs.writeFileSync(dropTxt, 'side sketch drop\n');
        await f.evaluate((uris) => {
          const dt = new DataTransfer();
          dt.setData('application/vnd.code.uri-list', uris.join('\r\n'));
          document.body.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
          document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }, [pathToFileURL(dropPng).href, pathToFileURL(dropTxt).href]);
        const refs = /@side-sketch-drop\.png @side-sketch-drop\.txt/;
        const boxed = await until(async () => { const v = await f.evaluate(() => document.getElementById('homeInput').value).catch(() => ''); return refs.test(v) ? v : null; }, 15000)
          || await f.evaluate(() => document.getElementById('homeInput').value).catch(() => '');
        const still = await f.evaluate(readCards).catch(() => []);
        const banner = await f.evaluate(() => { const n = document.getElementById('homeNote'); return n && !n.hidden ? n.textContent : ''; }).catch(() => '');
        check(refs.test(boxed), say('an image and a text file dragged from VS Code\'s Explorer go in the box as @ references, as on a conversation\'s page'), boxed);
        check(still.length === 2 && !banner, say('and the cards stay as they were, with no banner over the box'), { cards: still.map((c) => c.name), banner });
        /* The sketch's card opens the editor again; × closes it unchanged. */
        await f.locator('#homeImages .att-chip[data-sketch]').first().click({ timeout: 8000 }).catch(() => {});
        const again = await until(async () => { const s = await f.evaluate(readSketch); return s.open && s.inked > 0 ? s : null; }, 20000) || await f.evaluate(readSketch).catch(() => ({}));
        check(again.open && again.inked > 0, say('the sketch\'s card opens the editor again with its line'), again);
        await f.click('.sketch-close', { timeout: 5000 }).catch(() => {});
        await until(async () => (!(await f.evaluate(readSketch)).open ? true : null), 10000);
        /* Sent: an OpenCode conversation starts in the sidebar, its first message holding the two cards' pictures and the
           two files named with @, the image of which goes as a picture and the text file as its words. */
        await f.click('#homeInput', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type(WORDS);
        await page.keyboard.press('Enter');
        const held = await until(async () => { const s = await sidebarNow(); return s && s.current ? s.current : null; }, 30000, 200);
        const conv = held ? await until(() => sidePage({ id: held }), 30000, 300) : null;
        const named = (t) => /Sketch\.png \(image\/png\) is .*image\.png \(image\/png\) is a blue image\./.test(t)
          && /side-sketch-drop\.png \(image\/png\) is a blue image\./.test(t) && /side-sketch-drop\.txt reads: side sketch drop/.test(t) && refs.test(t);
        const sent = conv ? await until(async () => { const r = await conv.evaluate(readFirst).catch(() => null); return r && r.cards === 3 && named(r.text) ? r : null; }, 30000, 300)
          || await conv.evaluate(readFirst).catch(() => null) : null;
        check(!!sent && sent.cards === 3 && named(sent.text) && !!card,
          say('sent, an OpenCode conversation starts in the sidebar and its first message holds the sketch, the pasted picture, the image named with @ and the text file named with @, which the agent gets'), { held, sent: sent && { cards: sent.cards, text: sent.text.slice(0, 500) }, card: card && card.size });
        check(!!sent && sent.names.join() === 'Image 1,Image 2,Image 3',
          say("the message's three picture cards are Image 1, Image 2 and Image 3, as the Claude Code panel numbers a message's pictures"), sent && sent.names);
        await shot('side-sketch-03-opencode', { features: ['side-sketch'], part: SIDE, settle: 300,
          expect: 'The secondary side bar Agent Tower Chat showing an OpenCode conversation whose first message, "Reply with the single word OK.", starting with @side-sketch-drop.png @side-sketch-drop.txt before "Reply with the single word OK.", has three picture cards, named Image 1, Image 2 and Image 3: the sketch, the pasted picture and the image dragged from the Explorer.' });
      }
      await closeSide();
    }

  } finally {
    await closeSide();
    await CTR.dropStandIn(call);
    await setting('agentTower.chat.claude.channels', claudeWas === undefined ? null : claudeWas).catch(() => {});
    await setting('agentTower.chat.engine', engineWas === undefined ? null : engineWas).catch(() => {});
    await sleep(0);
  }
}

module.exports = { run: sideLeftAsFound(run), readMenu, readCards, readSent };
