// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sketch on each agent's page, for test/vscode/chat/run.js: a new Claude Code conversation on the stand-in claude
 * program (lib/t3-replies-common.js), an OpenCode one on the fake backend and a Codex one on the stand-in app-server
 * (lib/cx-timeline-rows.js). On each, Sketch opens from the three places it is offered, as Codex's composer offers it:
 * its row in the "+" menu, with its mark; its row at the top of the "@" list for "@ske", Enter taking the @ and the
 * words out of the box; and /sketch picked from the "/" list. Each time the editor's box opens over the page with the
 * focus on its canvas, and an empty one closes at once (×, Esc), the focus back in the message box. Then a line drawn
 * and Attach sketch: the box closes, the picture flies into its card under the message box, the card hidden while it
 * flies and shown once it lands, and the card's picture is a PNG cut to the line with its margin, smaller than the
 * canvas. With a pasted picture after it, the sketch's card opens the editor again with its line, as Codex's does, not
 * the page's image viewer; a second line drawn and Attach sketch put the new picture in the same card, first as before,
 * the pasted picture's card left as it was; opened again unchanged, × closes it at once; the pasted picture's card
 * still opens the viewer. Sent with the message, the same picture goes: on a Claude Code or OpenCode page the sent message's card
 * holds it, on a Codex page the stand-in app-server receives it as an image input (test/fake-codex/sketch-input.js).
 *
 * Where Sketch is not offered it is left out of all three menus: on the Claude Code page while a permission request
 * waits for its answer, which comes while the editor is open (helper/stand-in-turns/sketch-waits.js): the canvas then
 * takes no line and Attach sketch is off; and on the Codex page in goal mode. Once the request is answered, or goal mode
 * left, Sketch is back. Last, with the message's 8 images pasted in, Attach sketch leaves the editor open with the line
 * drawn and says the page's words for the limit, and no ninth card is added.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const t3 = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const { png } = require('./replyimg-keys');

const EDITOR = '#workbench\\.parts\\.editor';
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CODEX_INPUT_EXTRA = path.join(ROOT, 'test', 'fake-codex', 'sketch-input.js');
const CX_EXTRA = path.join(__dirname, 'cx-timeline-rows.js');
const HOOKS_ASK = 'Trust the work plan hooks in Codex?';

/* In the page: the editor's box, the focus, what the canvas holds and the box's controls. */
function readSketch() {
  const box = document.querySelector('.sketch-box');
  const at = document.activeElement;
  const cv = box ? box.querySelector('canvas.sketch-base') : null;
  let inked = 0;
  if (cv && cv.width && cv.height) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) inked += 1;
  }
  const done = box ? box.querySelector('.sketch-done') : null;
  return { open: !!box, sheet: !!box && box.classList.contains('sheet'), ask: !!document.querySelector('.sketch-ask'),
    focus: at === document.getElementById('input') ? 'box' : at && at.classList && at.classList.contains('sketch-base') ? 'canvas' : at ? at.tagName : '',
    inked, done: done ? { disabled: done.disabled, label: done.getAttribute('aria-label') } : null,
    readOnly: !!box && !!box.querySelector('.sketch-surface.read-only'), value: document.getElementById('input').value,
    note: box && box.querySelector('.sketch-note') && !box.querySelector('.sketch-note').hidden ? box.querySelector('.sketch-note').textContent : '',
    flight: !!document.querySelector('.sketch-flight') };
}
/* In the page: the rows of the open menu, by name, and whether each shows Sketch's mark. */
function readMenu() {
  const m = document.getElementById('menu');
  const rows = m && !m.hidden ? [...m.querySelectorAll('.menu-item')] : [];
  return rows.map((r) => ({ name: ((r.querySelector('.menu-name') || r).textContent || '').trim(), active: r.classList.contains('active'),
    mark: !!r.querySelector('img.sketch-mark, img.cx-plugin-icon[src^="data:image/svg"]') }));
}
/* In the page: the image cards under the message box, each with whether it is hidden and the width and height of its
   picture as its thumbnail decoded it (0 until it has; the page's policy lets an image, not a fetch, read a data:
   address). */
function readCards() {
  return [...document.querySelectorAll('#attachments .att-chip.att-image')].map((c) => {
    const img = c.querySelector('img');
    const src = img ? img.getAttribute('src') || '' : '';
    const size = img && img.complete ? [img.naturalWidth, img.naturalHeight] : [0, 0];
    let hash = 0;
    for (let i = 0; i < src.length; i++) hash = (hash * 31 + src.charCodeAt(i)) | 0;
    return { hidden: c.style.visibility === 'hidden', png: /^data:image\/png;base64,/.test(src), size, name: c.getAttribute('aria-label') || c.title || '', src: src.length,
      hash, sketch: !!c.dataset.sketch };
  });
}
/* In the page: the picture on the last message sent, its width and height. */
async function readSentPicture() {
  const u = [...document.querySelectorAll('#log .msg.user')].pop();
  const img = u ? u.querySelector('.att-card.att-image img') : null;
  if (!img || !img.complete) return null;
  return [img.naturalWidth, img.naturalHeight];
}
/* The width and height of a PNG in a data: URL, from its header. */
function pngSize(url) {
  const m = /^data:image\/png;base64,(.+)$/.exec(String(url || ''));
  if (!m) return null;
  const b = Buffer.from(m[1], 'base64');
  return b.length > 24 && b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  const putAway = async () => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const ask = page.locator('.monaco-dialog-box', { hasText: HOOKS_ASK }).first();
    if (await ask.isVisible().catch(() => false)) {
      await ask.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
      await until(async () => !(await ask.isVisible().catch(() => false)), 5000);
    }
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sketch-pages-'));
  const codexInput = path.join(tmp, 'codex-input.jsonl');
  const askWhen = path.join(tmp, 'ask-now');
  let claude = null;

  const pages = [
    { agent: 'Claude Code', key: 'claude', opened: (o) => shot('sketch-pages-01-claude', o), attached: (o) => shot('sketch-pages-02-claude', o), open: async () => {
      const c = await t3.open(t, 'sketch-pages', { SKETCH_ASK_WHEN: askWhen });
      claude = c;
      return c ? { id: c.id, done: () => c.close() } : null;
    } },
    { agent: 'OpenCode', key: 'opencode', opened: (o) => shot('sketch-pages-01-opencode', o), attached: (o) => shot('sketch-pages-02-opencode', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
    { agent: 'Codex', key: 'codex', opened: (o) => shot('sketch-pages-01-codex', o), attached: (o) => shot('sketch-pages-02-codex', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      const got = await cx.codexPage(t, { SKETCH_CODEX_INPUT: codexInput, FAKE_CODEX_EXTRA: [CODEX_INPUT_EXTRA, CX_EXTRA].join(path.delimiter) }, 'Sketch stand-in');
      const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
      return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
    } },
  ];

  for (const p of pages) {
    const say = (what) => `Sketch, ${p.agent} page: ${what}`;
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const opened = await p.open().catch(() => null);
    if (!check(!!opened && !!opened.id, say('a new conversation opens in a tab'), opened)) { if (opened) await opened.done(); continue; }
    try {
      const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
      if (!check(!!chat, say('its page loads'))) continue;
      const takes = await until(() => chat.evaluate(() => (document.getElementById('attach').dataset.images === 'true' ? true : null)).catch(() => null), 20000);
      if (!check(!!takes, say('the page takes images'))) continue;
      await putAway();
      const sketchNow = () => chat.evaluate(readSketch);
      const menuNow = () => chat.evaluate(readMenu);
      const opens = (how) => until(async () => { const s = await sketchNow(); return s.open && s.focus === 'canvas' ? s : null; }, 20000);
      const shuts = () => until(async () => { const s = await sketchNow(); return !s.open && s.focus === 'box' ? s : null; }, 10000);
      const listed = (rows) => rows.find((r) => r.name === 'Sketch' || r.name === '/sketch');

      /* "+": its row, with the mark, after the menu's other rows; picked, the editor opens; ×, an empty one closes. */
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await chat.click('#attach', { timeout: 8000 }).catch(() => {});
      const plus = await until(async () => { const r = await menuNow(); return listed(r) ? r : null; }, 10000) || await menuNow();
      const plusRow = listed(plus);
      check(!!plusRow && plusRow.mark, say('"+" lists Sketch with its mark'), plus);
      if (p.agent !== 'Codex') check(plus.length > 1 && plus[plus.length - 1].name === 'Sketch', say('after Attach file and Mention file'), plus.map((r) => r.name));
      else check(plus.findIndex((r) => r.name === 'Sketch') > plus.findIndex((r) => r.name === 'Plan mode'), say('in Add, after Plan mode'), plus.map((r) => r.name));
      await chat.locator('#menu .menu-item', { hasText: /^\s*Sketch/ }).first().click({ timeout: 8000 }).catch(() => {});
      const fromPlus = await opens('plus') || await sketchNow();
      if (check(fromPlus.open && fromPlus.focus === 'canvas' && !!fromPlus.done && fromPlus.done.disabled, say('picked, the editor opens with the focus on its canvas and Attach sketch off while it is empty'), fromPlus)) {
        await p.opened({ features: ['sketch entry'], part: EDITOR,
          expect: `A ${p.agent} conversation in a tab with Sketch's editor over it: a square box in the middle on a dimmed page, its canvas dark (#212121) in a dark theme. Over the canvas a × at the top left, a pill of five tools in the middle (a rounded arrow cursor, a pen, pressed, a T, Shapes and an eraser), Undo and Redo at the top right, both dimmed; a thin vertical slider at the middle of the left edge; along the bottom a row of round colours, a rainbow ring first and white second, and at the bottom right a round check-mark button, dimmed.` });
        await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
        const closed = await shuts() || await sketchNow();
        check(!closed.open && !closed.ask && closed.focus === 'box', say('× closes an empty editor at once, the focus back in the message box'), closed);
      }

      /* "@": Sketch's row first for "@ske"; Enter takes the @ and the words out and opens it; Esc closes an empty one. */
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await page.keyboard.type('@ske');
      const at = await until(async () => { const r = await menuNow(); return listed(r) ? r : null; }, 10000) || await menuNow();
      check(!!listed(at) && at[0].name === 'Sketch' && listed(at).mark, say('"@ske" lists Sketch first, with its mark'), at);
      await page.keyboard.press('Enter');
      const fromAt = await opens('at') || await sketchNow();
      check(fromAt.open && fromAt.value === '', say('Enter opens the editor and takes "@ske" out of the box'), fromAt);
      await page.keyboard.press('Escape');
      const escaped = await shuts() || await sketchNow();
      check(!escaped.open && !escaped.ask, say('Esc closes an empty editor at once'), escaped);

      /* "/": /sketch picked opens it; a line drawn; Attach sketch flies the picture into its card. */
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await page.keyboard.type('/sketch');
      const slash = await until(async () => { const r = await menuNow(); return listed(r) ? r : null; }, 10000) || await menuNow();
      check(!!listed(slash), say('"/sketch" lists Sketch'), slash);
      await chat.locator('#menu .menu-item', { hasText: /sketch/i }).first().click({ timeout: 8000 }).catch(() => {});
      const fromSlash = await opens('slash') || await sketchNow();
      if (!check(fromSlash.open, say('/sketch opens the editor'), fromSlash)) continue;
      const canvas = await chat.locator('canvas.sketch-base').boundingBox().catch(() => null);
      if (!check(!!canvas, say('the canvas is there to draw on'))) continue;
      await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.4);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(canvas.x + canvas.width * (0.3 + i * 0.02), canvas.y + canvas.height * (0.4 + i * 0.01));
      await page.mouse.up();
      const drawn = await until(async () => { const s = await sketchNow(); return s.inked > 0 && !s.done.disabled ? s : null; }, 5000) || await sketchNow();
      check(drawn.inked > 0 && !drawn.done.disabled && drawn.done.label === 'Attach sketch', say('a line drawn shows on the canvas and turns Attach sketch on'), drawn);
      await chat.click('.sketch-done', { timeout: 5000 }).catch(() => {});
      /* The card is hidden while the picture flies into it, and shown once it lands. */
      const flying = await until(async () => { const [s, c] = await Promise.all([sketchNow(), chat.evaluate(readCards)]); return !s.open && c.length === 1 && (s.flight || !c[0].hidden) ? { s, c } : null; }, 10000);
      check(!!flying && !flying.s.open && (!flying.s.flight || flying.c[0].hidden), say('Attach sketch closes the editor; while the picture flies, its card is hidden'), flying);
      const landed = await until(async () => { const [s, c] = await Promise.all([sketchNow(), chat.evaluate(readCards)]); return !s.flight && c.length === 1 && !c[0].hidden && c[0].size[0] > 0 ? { s, c } : null; }, 5000)
        || { s: await sketchNow(), c: await chat.evaluate(readCards) };
      let card = landed.c[0] || {};
      check(!landed.s.flight && !!card.png && card.size[0] > 0 && card.size[0] < canvas.width && card.size[1] < canvas.height && Math.max(...card.size) <= 2048,
        say('the picture lands in a card of its own: a PNG cut to the line with its margin, smaller than the canvas'), { card, canvas: [canvas.width, canvas.height] });
      await p.attached({ features: ['sketch attach'], part: EDITOR,
        expect: `A ${p.agent} conversation in a tab, its message box holding a small image card: a dark square with a short white slanted line on it.` });

      /* The sketch's card opens the editor again, as Codex's does; a line added and attached again puts the new picture in
         the same card. A picture pasted after it keeps its card, which opens the image viewer. */
      const viewer = () => chat.evaluate(() => { const v = document.getElementById('imageView'); return !!v && !v.hidden; });
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await chat.evaluate((b64) => {
        const field = document.getElementById('input');
        field.focus();
        const dt = new DataTransfer();
        dt.items.add(new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], 'pasted.png', { type: 'image/png' }));
        field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, png(30, 12).toString('base64'));
      const two = await until(async () => { const c = await chat.evaluate(readCards); return c.length === 2 && c[1].size[0] > 0 ? c : null; }, 10000) || await chat.evaluate(readCards);
      if (check(two.length === 2 && two[0].sketch && !two[1].sketch && two[0].hash === card.hash, say('a picture pasted goes in a card after the sketch\'s'), two)) {
        await chat.locator('#attachments .att-chip.att-image img').nth(0).click({ timeout: 8000 }).catch(() => {});
        const again = await opens('card') || await sketchNow();
        const shown = await viewer();
        if (check(again.open && again.inked > 0 && !!again.done && !again.done.disabled && !shown,
          say('a click on the sketch\'s card opens the editor again with its line, Attach sketch on, and not the image viewer'), { again, viewer: shown })) {
          const c4 = await chat.locator('canvas.sketch-base').boundingBox().catch(() => null);
          await page.mouse.move(c4.x + c4.width * 0.3, c4.y + c4.height * 0.65); await page.mouse.down();
          for (let i = 1; i <= 10; i++) await page.mouse.move(c4.x + c4.width * (0.3 + i * 0.03), c4.y + c4.height * 0.65);
          await page.mouse.up();
          const more = await until(async () => { const s = await sketchNow(); return s.inked > again.inked ? s : null; }, 5000) || await sketchNow();
          check(more.inked > again.inked, say('a second line drawn on it shows'), { before: again.inked, after: more.inked });
          await chat.click('.sketch-done', { timeout: 5000 }).catch(() => {});
          const swapped = await until(async () => {
            const [s, c] = await Promise.all([sketchNow(), chat.evaluate(readCards)]);
            return !s.open && !s.flight && c.length === 2 && !c[0].hidden && c[0].hash !== card.hash && c[0].size[0] > 0 ? { s, c } : null;
          }, 10000) || { s: await sketchNow(), c: await chat.evaluate(readCards) };
          const [now0, now1] = swapped.c;
          check(!swapped.s.open && swapped.c.length === 2 && !!now0 && now0.sketch && now0.png && now0.hash !== card.hash && now0.size[1] > card.size[1]
            && !!now1 && !now1.sketch && now1.hash === two[1].hash,
            say('Attach sketch again puts the new picture, taller with its second line, in the same card, first as before; the pasted picture\'s card is left as it was'),
            { before: card, after: swapped.c });
          if (now0 && now0.sketch) card = now0;
          await chat.locator('#attachments .att-chip.att-image img').nth(0).click({ timeout: 8000 }).catch(() => {});
          const third = await opens('card') || await sketchNow();
          await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
          const quiet = await shuts() || await sketchNow();
          check(third.open && !quiet.open && !quiet.ask && (await chat.evaluate(readCards))[0].hash === card.hash,
            say('opened again and left unchanged, × closes it at once and the card keeps its picture'), { third, quiet });
        }
        await chat.locator('#attachments .att-chip.att-image img').nth(1).click({ timeout: 8000 }).catch(() => {});
        const viewing = await until(async () => ((await viewer()) ? true : null), 5000);
        const notEditor = await sketchNow();
        check(!!viewing && !notEditor.open, say('a click on the pasted picture\'s card still opens the image viewer'), { viewing, editor: notEditor.open });
        await page.keyboard.press('Escape');
        await until(async () => (!(await viewer()) ? true : null), 5000);
        await chat.locator('#attachments .att-chip.att-image .att-remove').nth(1).click({ timeout: 5000 }).catch(() => {});
        const one = await until(async () => { const c = await chat.evaluate(readCards); return c.length === 1 ? c : null; }, 5000) || await chat.evaluate(readCards);
        check(one.length === 1 && one[0].sketch && one[0].hash === card.hash, say('the pasted picture\'s × takes it away, the sketch\'s card left'), one);
      }

      /* Sent with the message, the same picture goes. */
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await page.keyboard.type('Reply with the single word OK.');
      await page.keyboard.press('Enter');
      if (p.agent === 'Codex') {
        const got = await until(() => {
          try { const lines = fs.readFileSync(codexInput, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); const l = lines.find((x) => x.images.length); return l ? l.images.map(pngSize) : null; } catch (_) { return null; }
        }, 30000);
        check(!!got && got.length === 1 && !!got[0] && got[0][0] === card.size[0] && got[0][1] === card.size[1],
          say('Codex receives the picture as the message\'s image input, the PNG attached'), { got, card: card.size });
      } else {
        const sent = await until(() => chat.evaluate(readSentPicture).catch(() => null), 30000, 300);
        check(!!sent && sent[0] === card.size[0] && sent[1] === card.size[1], say('the sent message holds the picture, the PNG attached'), { sent, card: card.size });
      }

      /* Where Sketch is not offered no menu lists it. Each menu is closed by emptying the box, not with Esc, which would
         answer a request waiting. */
      const menuShown = () => until(() => chat.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden && m.children.length ? true : null; }), 5000);
      const noneListed = async (what) => {
        await chat.click('#input', { timeout: 8000 }).catch(() => {});
        await chat.fill('#input', '').catch(() => {});
        await chat.click('#attach', { timeout: 8000 }).catch(() => {});
        await menuShown();
        const a = await menuNow();
        await chat.fill('#input', '').catch(() => {});
        await chat.click('#input', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type('/sk');
        await menuShown();
        const b = await menuNow();
        await chat.fill('#input', '').catch(() => {});
        await page.keyboard.type('@ske');
        await menuShown();
        const c = await menuNow();
        await chat.fill('#input', '').catch(() => {});
        check(a.length > 0 && !listed(a) && !listed(b) && !listed(c), say(`${what}: neither "+", "/" nor "@" lists Sketch`), { plus: a.map((r) => r.name), slash: b.map((r) => r.name), at: c.map((r) => r.name) });
      };
      if (p.agent === 'Codex') {
        /* Goal mode, from "+": Sketch is left out until it is left. */
        await chat.click('#attach', { timeout: 8000 }).catch(() => {});
        await until(async () => ((await menuNow()).some((r) => r.name === 'Goal') ? true : null), 5000);
        await chat.locator('#menu .menu-item', { hasText: /^\s*Goal/ }).first().click({ timeout: 8000 }).catch(() => {});
        const goal = await until(() => chat.evaluate(() => (document.querySelector('#tools .goal-chip') ? true : null)), 5000);
        if (check(!!goal, say('Goal from "+" puts the page in goal mode'))) {
          await noneListed('in goal mode');
          await chat.click('#tools .goal-chip .goal-off', { timeout: 5000 }).catch(() => {});
          await until(() => chat.evaluate(() => (document.querySelector('#tools .goal-chip') ? null : true)), 5000);
        }
      }
      if (p.agent === 'Claude Code' && claude) {
        /* A permission request comes while the editor is open: the canvas takes no line and Attach sketch is off; closed,
           no menu lists Sketch until the request is answered. */
        await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)), 60000, 300);
        await claude.send('[turn:sketch-waits]');
        await until(() => chat.evaluate(() => (document.body.dataset.status !== 'idle' ? true : null)), 20000, 200);
        await chat.click('#input', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type('/sketch');
        await until(async () => (listed(await menuNow()) ? true : null), 10000);
        await chat.locator('#menu .menu-item', { hasText: /sketch/i }).first().click({ timeout: 8000 }).catch(() => {});
        const open = await opens('slash') || await sketchNow();
        if (check(open.open, say('while the turn runs, the editor opens'), open)) {
          const c2 = await chat.locator('canvas.sketch-base').boundingBox().catch(() => null);
          await page.mouse.move(c2.x + c2.width * 0.2, c2.y + c2.height * 0.6); await page.mouse.down();
          for (let i = 1; i <= 8; i++) await page.mouse.move(c2.x + c2.width * (0.2 + i * 0.03), c2.y + c2.height * 0.6);
          await page.mouse.up();
          const before = await until(async () => { const s = await sketchNow(); return s.inked > 0 ? s : null; }, 5000) || await sketchNow();
          fs.writeFileSync(askWhen, '');
          const held = await until(async () => { const s = await sketchNow(); return s.readOnly && s.done.disabled ? s : null; }, 20000) || await sketchNow();
          check(held.readOnly && held.done.disabled && held.open, say('once a permission request waits, the canvas is read-only and Attach sketch is off'), held);
          await page.mouse.move(c2.x + c2.width * 0.2, c2.y + c2.height * 0.8); await page.mouse.down();
          for (let i = 1; i <= 8; i++) await page.mouse.move(c2.x + c2.width * (0.2 + i * 0.03), c2.y + c2.height * 0.8);
          await page.mouse.up();
          const after = await sketchNow();
          check(after.inked === before.inked, say('a line drawn then does not show'), { before: before.inked, after: after.inked });
          await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
          const ask = await until(async () => { const s = await sketchNow(); return s.ask ? s : null; }, 5000) || await sketchNow();
          check(ask.ask, say('× over a drawing asks "Discard changes?"'), ask);
          await chat.locator('.sketch-ask-drop').click({ timeout: 5000 }).catch(() => {});
          const gone = await until(async () => { const s = await sketchNow(); return !s.open ? s : null; }, 5000) || await sketchNow();
          check(!gone.open, say('Discard changes closes it'), gone);
          await noneListed('while the permission request waits');
          /* Esc in the message box declines the request; the turn ends and Sketch is offered again. */
          await chat.click('#input', { timeout: 8000 }).catch(() => {});
          await page.keyboard.press('Escape');
          await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)), 30000, 300);
          await chat.click('#attach', { timeout: 8000 }).catch(() => {});
          const back = await until(async () => { const r = await menuNow(); return listed(r) ? r : null; }, 10000) || await menuNow();
          check(!!listed(back), say('the request answered, "+" lists Sketch again'), back.map((r) => r.name));
          await page.keyboard.press('Escape');
        }
      }

      /* The message's images full: Attach sketch leaves the editor open with the line drawn and says why. Eight
         pictures of different sizes, so that none is taken for another. */
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await chat.fill('#input', '').catch(() => {});
      await chat.evaluate((list) => {
        const field = document.getElementById('input');
        field.focus();
        list.forEach((b64, i) => {
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], `image-${i}.png`, { type: 'image/png' }));
          field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        });
      }, Array.from({ length: 8 }, (_, i) => png(20 + i, 12).toString('base64')));
      const eight = await until(async () => ((await chat.evaluate(readCards)).length === 8 ? true : null), 10000);
      if (check(!!eight, say('eight pictures pasted fill the message\'s images'), (await chat.evaluate(readCards)).length)) {
        await chat.click('#input', { timeout: 8000 }).catch(() => {});
        await page.keyboard.type('/sketch');
        await until(async () => (listed(await menuNow()) ? true : null), 10000);
        await chat.locator('#menu .menu-item', { hasText: /sketch/i }).first().click({ timeout: 8000 }).catch(() => {});
        const fullOpen = await opens('slash') || await sketchNow();
        const c3 = fullOpen.open ? await chat.locator('canvas.sketch-base').boundingBox().catch(() => null) : null;
        if (check(fullOpen.open && !!c3, say('with the images full, the editor still opens'), fullOpen)) {
          await page.mouse.move(c3.x + c3.width * 0.3, c3.y + c3.height * 0.5); await page.mouse.down();
          for (let i = 1; i <= 8; i++) await page.mouse.move(c3.x + c3.width * (0.3 + i * 0.03), c3.y + c3.height * 0.5);
          await page.mouse.up();
          await until(async () => { const s = await sketchNow(); return s.inked > 0 && !s.done.disabled ? s : null; }, 5000);
          await chat.click('.sketch-done', { timeout: 5000 }).catch(() => {});
          const kept = await until(async () => { const s = await sketchNow(); return s.open && s.note ? s : null; }, 10000) || await sketchNow();
          const cards = await chat.evaluate(readCards);
          check(kept.open && kept.inked > 0 && /at most 8 images/.test(kept.note) && cards.length === 8,
            say('Attach sketch with the images full leaves the editor open with the line and says the limit, and adds no card'), { kept, cards: cards.length });
          await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
          await until(async () => ((await sketchNow()).ask ? true : null), 5000);
          await chat.locator('.sketch-ask-drop').click({ timeout: 5000 }).catch(() => {});
          await until(async () => (!(await sketchNow()).open ? true : null), 5000);
        }
      }
    } finally {
      await opened.done();
    }
  }
}

module.exports = { run, readSketch, readMenu, readCards, pngSize };
