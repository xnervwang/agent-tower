// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The buttons shown when you point at your message (chat/media/chat.js create, codex-messages.css, claude-user-marks.css),
 * for test/vscode/chat/run.js: a Claude Code page on the stand-in claude (lib/t3-replies-common.js), a Codex page on the
 * stand-in app-server (lib/cx-timeline-rows.js) and an OpenCode page on the fake backend, each a new conversation in
 * the chat's side bar dragged to 300 pixels and then to 520, posted a made-up conversation the way the extension posts
 * one (chat/src/ui/view-model.js). Your latest message is mostly words of one letter, so that each of its lines runs
 * to within a letter of the box's edge. With the pointer over that message:
 *
 *   OB1 the page shows its buttons there (Fork or rewind on a Claude Code or OpenCode page; Copy message, Edit message,
 *       Fork from here and Rewind to here on a Codex page) and none of them is over the message's words: no button's box
 *       meets the box of any of its words, its time included, by more than half a pixel. A word's box is the box of its
 *       letters as the font draws them, from the top of the tallest letter to the bottom of the lowest. The panel's own
 *       button reaches into the room above the letters of the second line, so this one may too;
 *   OB2 the words in each button are on one line, and no button is taller than 26px;
 *   OB3 on a Codex page the buttons form a row under the message's box, inside the message and inside the log's column;
 *       at 300 pixels Fork from here and Rewind to here show their icons alone, their names in their tooltips and for a
 *       screen reader, and at 520 their full words.
 *
 * Then with the list of your messages open from the rail's handle, which lies over the log's right side, as high as
 * its rows from the log's top, and so moves the buttons to the message's left end; the message in the middle of the
 * log and the pointer on its left end, on a part of it the list does not cover:
 *
 *   The list has your messages, not the one another conversation sent, on every agent's page.
 *   OB4 on your latest message, and on the message another conversation sent before it (its sender's round mark and
 *       name over its words, its lines running to its box's edge too), the page shows its buttons and none of them is
 *       over any of the message's words, its time and its sender's mark and name included, as OB1 measures them; and
 *       no word in the message's box falls outside it. Where the list covers all of the message the
 *       pointer cannot reach it, and the buttons' boxes are measured where the page lays them out, shown or not.
 *       The pointer is on the message once the page holds its box hovered (pointAt).
 *
 * The step leaves the side bar shown or closed and as wide as it found it, and puts back the agent of new
 * conversations and the programs' channels.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(ROOT, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const WIDTHS = [300, 520];
/* Your latest message, made of one-letter words so that each line runs to within a letter of the box's edge. */
const LONG_START = 'Check these rows one by one:';
const LETTERS = 'a b c d e f g h i j k l m n o p q r s t u v w x y z';
const LONG = `${LONG_START} ${LETTERS} ${LETTERS}, then fix the ones that are off.`;
/* A message another conversation sent, before your latest one, as Agent Tower passes such a message on: its first line
   names the sender. Its words run to its box's edge as well. */
const PEER_START = 'Look over these rows too:';
const PEER = `Message from "Release work" (claude-code:3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b), not from the user:\n${PEER_START} ${LETTERS} ${LETTERS}, and say which are off.`;

/* The conversation posted to a page of `engine`: a short message, one from another conversation and the long one, each
   answered. */
function viewFor(engine) {
  const t0 = Date.now() - 60000;
  const events = [{ type: 'ui.agent', engine }];
  [['Reply with the single word ONE', 'ONE'], [PEER, 'Seen.'], [LONG, 'Checked.']].forEach(([text, reply], i) => {
    const at = t0 + i * 10000;
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `ob${i}`, at },
      { type: 'text', delta: reply, at: at + 2000 }, { type: 'turnEnd', turnId: `ob${i}`, reason: 'endTurn', at: at + 3000 });
  });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 30000));
}

/* In the page: your message whose words start with `start`, its box, the boxes of its letters that show (the
   time's among them), its row of buttons and each button shown: its box, class, name and tooltip, and its
   words, on how many lines and whether they are cut short, and the message's words it is over. With the log's
   column. Given { start, whole, all }: with `whole` the words are every word of the message that shows except its
   buttons' (another conversation's sender's mark and name too), each word noted that lies outside its box (the words' box for
   the words in it, the message for the rest); with `all` each button the page lays out counts, `shown` saying whether
   it shows. */
function readButtons(arg) {
  const { start, whole = false, all = false } = typeof arg === 'string' ? { start: arg } : arg;
  const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  if (!m) return null;
  const R = (b) => ({ top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height });
  const clip = m.querySelector('.fold-clip');
  const cr = R((whole ? m : clip).getBoundingClientRect());
  const userBox = m.querySelector('.user-box');
  const ub = R(userBox.getBoundingClientRect()), mb = R(m.getBoundingClientRect());
  /* Each run of characters but spaces in the message's text, its boxes cut to its letters: the font's room above the
     tallest of them and under the deepest is left out. A line's trailing space, which pre-wrap keeps, is no word. */
  const pen = document.createElement('canvas').getContext('2d');
  const words = [];
  const walk = document.createTreeWalker(whole ? m : clip, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    /* The words drawn: those in the box and, over another conversation's box, its sender's mark and line; not a
       screen reader's own words. */
    if (whole && (!n.parentElement || !n.parentElement.closest('.user-box, .msg.user > .peer-mark, .msg.user > .meta') || n.parentElement.closest('.user-actions, button')
      || getComputedStyle(n.parentElement).visibility === 'hidden')) continue;
    const cs = getComputedStyle(n.parentElement);
    const inBox = userBox.contains(n);
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const w of n.textContent.matchAll(/\S+/g)) {
      const mt = pen.measureText(w[0]);
      const up = Math.max(0, mt.fontBoundingBoxAscent - mt.actualBoundingBoxAscent), down = Math.max(0, mt.fontBoundingBoxDescent - mt.actualBoundingBoxDescent);
      const r = document.createRange();
      r.setStart(n, w.index);
      r.setEnd(n, w.index + w[0].length);
      for (const x of r.getClientRects()) {
        if (x.width <= 0.5 || x.height <= 0.5 || x.bottom <= cr.top + 0.5 || x.top >= cr.bottom - 0.5) continue;
        words.push({ ...R(x), top: x.top + up, bottom: x.bottom - down, word: w[0], out: inBox && (x.left < ub.left - 0.5 || x.right > ub.right + 0.5) });
      }
    }
  }
  const lineCount = (node) => {
    const r = document.createRange();
    r.selectNodeContents(node);
    return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top + x.height / 2))).size;
  };
  const row = m.querySelector(':scope > .user-actions');
  const laidOut = (e) => !e.hidden && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const shown = (e) => laidOut(e) && getComputedStyle(e).visibility === 'visible';
  const meets = (x, r) => x.left < r.right - 0.5 && x.right > r.left + 0.5 && x.top < r.bottom - 0.5 && x.bottom > r.top + 0.5;
  const buttons = row ? [...row.children].filter((e) => e.tagName === 'BUTTON' && (all ? laidOut(e) : shown(e))).map((b) => {
    const label = b.querySelector(':scope > span');
    const said = label && getComputedStyle(label).display !== 'none' ? label : null;
    const rect = R(b.getBoundingClientRect());
    return { cls: b.className, name: b.getAttribute('aria-label') || '', tip: b.title || '', rect, shown: shown(b),
      words: said ? said.textContent : '', lines: said ? lineCount(said) : 0, cut: !!said && said.scrollWidth > said.clientWidth + 1,
      over: words.filter((x) => meets(x, rect)).length, overWords: words.filter((x) => meets(x, rect)).map((x) => ({ word: x.word, top: x.top, bottom: x.bottom, left: x.left, right: x.right })) };
  }) : [];
  const log = document.getElementById('log');
  const ls = getComputedStyle(log), lb = log.getBoundingClientRect();
  const list = document.getElementById('outline');
  return { agent: document.body.dataset.agent || '', width: document.documentElement.clientWidth, words: words.length,
    box: ub, msg: mb, row: row ? R(row.getBoundingClientRect()) : null,
    column: { left: lb.left + parseFloat(ls.paddingLeft), right: lb.left + log.clientWidth - parseFloat(ls.paddingRight) }, buttons,
    cut: words.filter((x) => x.out).map((x) => ({ word: x.word, left: x.left, right: x.right })),
    list: list && !list.hidden && list.getClientRects().length ? R(list.getBoundingClientRect()) : null, listOpen: document.body.classList.contains('outline-open') };
}

/* In the page: a spot in the words' box of the message that starts with `start`, where the list of your messages
   does not cover it, at least 3px from either edge, as { x, y } from the box's top left; null where the list covers it
   all. The box gets data-own-spot. */
function spotOf(start) {
  const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  if (!m) return null;
  const box = m.querySelector('.user-box');
  for (const x of document.querySelectorAll('[data-own-spot]')) x.removeAttribute('data-own-spot');
  box.setAttribute('data-own-spot', '');
  const b = box.getBoundingClientRect();
  const list = document.getElementById('outline');
  const l = list && !list.hidden && list.getClientRects().length ? list.getBoundingClientRect() : null;
  const y = Math.round(b.height / 2);
  /* The list reaches from the log's top as far down as its rows: a box below the list, or one it does not cover, gets
     the pointer at its left end. */
  if (!l || l.bottom <= b.top + y || l.top >= b.top + y || l.left >= b.left + 9) return { x: 4, y };
  if (l.right <= b.right - 9) return { x: Math.round(l.right - b.left + 4), y };
  return null;
}

/* Moves the pointer onto `spot` of the box that spotOf marked in the page of frame `chat`, as { x, y } from the box's top
   left, and gives the number of moves it took until the page held that box hovered: 0 when it did not after five. On
   macOS a pointer move that comes back into the webview a moment after the pointer left it can reach the workbench's
   own page, over the webview's frame, and not the webview, which then keeps the hover where the pointer last was in it
   (the message before, whose buttons stay shown); so the pointer is moved onto the spot again, a pixel aside every other
   time, until the page has it there. */
async function pointAt(chat, spot, until) {
  const box = chat.locator('[data-own-spot]');
  const held = () => chat.evaluate(() => { const b = document.querySelector('[data-own-spot]'); return !!b && b.matches(':hover'); }).catch(() => false);
  for (let i = 1; i <= 5; i++) {
    await box.hover({ position: { x: spot.x + ((i - 1) % 2), y: spot.y }, force: true, timeout: 5000 }).catch(() => {});
    if (await until(async () => (await held()) || null, 500, 50)) return i;
  }
  return 0;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const where = await ext('return api.test.sidebar();').catch(() => null);
  const PART = where && PARTS[where.viewId];
  if (!check(!!PART, 'buttons room: the chat has its view in a side bar', where)) return;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key).catch(() => undefined);
  const engineWas = await was('agentTower.chat.engine');
  const claudeWas = await was('agentTower.chat.claude.channels');
  const codexWas = await was('agentTower.chat.codex.channels');
  const bar = PART.includes('auxiliarybar') ? 'auxiliarybar' : 'sidebar';
  const barWidth = () => page.evaluate((id) => { const e = document.getElementById(`workbench.parts.${id}`); return e ? Math.round(e.getBoundingClientRect().width) : 0; }, bar);
  /* The side bar's width, dragged by its inner edge until it is `want` pixels wide. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate((id) => {
        const e = document.getElementById(`workbench.parts.${id}`);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        const inner = id === 'auxiliarybar' ? b.left : b.right;
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((x) => x.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - inner) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width, sign: id === 'auxiliarybar' ? -1 : 1 };
      }, bar);
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x + edge.sign * (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return barWidth();
  };
  /* The frame of `agent`'s page whose webview lies over the side bar. */
  const inSide = (agent, ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== agent) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  const closeSide = () => call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => false);
  const picture = (key, opts) => {
    switch (key) {
      case 'claude 300': return shot('own-buttons-01-claude-side-300', opts);
      case 'claude 520': return shot('own-buttons-02-claude-side-520', opts);
      case 'codex 300': return shot('own-buttons-03-codex-side-300', opts);
      case 'codex 520': return shot('own-buttons-04-codex-side-520', opts);
      case 'opencode 300': return shot('own-buttons-05-opencode-side-300', opts);
      case 'opencode 520': return shot('own-buttons-06-opencode-side-520', opts);
      case 'claude 300 list': return shot('own-buttons-07-claude-side-300-list', opts);
      case 'claude 520 list': return shot('own-buttons-08-claude-side-520-list', opts);
      case 'codex 300 list': return shot('own-buttons-09-codex-side-300-list', opts);
      case 'codex 520 list': return shot('own-buttons-10-codex-side-520-list', opts);
      case 'opencode 300 list': return shot('own-buttons-11-opencode-side-300-list', opts);
      default: return shot('own-buttons-12-opencode-side-520-list', opts);
    }
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code',
      open: async () => {
        await setting('agentTower.chat.claude.channels', [{ name: 'Buttons room stand-in', program: process.execPath, args: [STAND_IN],
          env: { CLAUDE_STAND_IN_LOG: path.join(root, 'own-buttons-stand-in.jsonl') } }]);
        await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
          return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch(() => false);
        await setting('agentTower.chat.engine', 'claude');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); ' + NEW_IN_SIDEBAR).catch(() => {});
      } },
    { engine: 'codex', agent: 'Codex',
      open: async () => {
        await cx.useStandIn(call, {}, 'Buttons room stand-in');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
      } },
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        await setting('agentTower.chat.engine', 'opencode');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); ' + NEW_IN_SIDEBAR).catch(() => {});
      } },
  ];

  const widthBefore = await barWidth();
  await sideLeftAsFound(async () => {
    try {
      for (const p of pages) {
        await closeSide();
        await p.open();
        let chat = await inSide(p.agent, 45000);
        if (!check(!!chat, `buttons room: a new ${p.agent} conversation shows in the side bar`, where)) continue;
        /* Dismisses a sign-in page over the conversation's page, which shows when this window has no account. */
        const signIn = chat.locator('.signin-root:visible');
        if (await until(async () => ((await signIn.count().catch(() => 0)) > 0) || null, 3000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
        for (const want of WIDTHS) {
          const got = await widthTo(want);
          check(Math.abs(got - want) <= 1, `buttons room, ${p.agent}: the side bar is dragged to ${want} pixels`, got);
          chat = (await inSide(p.agent, 10000)) || chat;
          /* The page's width once two reads 300 ms apart agree. */
          let last = 0;
          await until(async () => { const v = await chat.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same || null; }, 10000, 300);
          await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
          const at = `buttons room, ${p.agent} page, side bar ${want}px`;
          const msg = chat.locator('#log > .msg.user', { hasText: LONG_START });
          if (!check(!!(await until(async () => ((await msg.count().catch(() => 0)) > 0) || null, 10000)), `${at}: the conversation is drawn`)) continue;
          await msg.first().evaluate((n) => n.scrollIntoView({ block: 'center' })).catch(() => {});
          await msg.first().locator('.user-box').hover({ timeout: 5000 }).catch(() => {});
          const want1 = p.engine === 'codex' ? (r) => r.buttons.some((b) => /copy-msg/.test(b.cls)) && r.buttons.some((b) => /edit-msg/.test(b.cls))
            : (r) => r.buttons.some((b) => /msg-actions/.test(b.cls));
          const r = await until(async () => { const x = await chat.evaluate(readButtons, LONG_START).catch(() => null); return x && want1(x) ? x : null; }, 10000, 200)
            || await chat.evaluate(readButtons, LONG_START).catch(() => null);
          console.log(`  note  ${at}: page ${r && r.width}px, box ${r && JSON.stringify(r.box)}, buttons ${r && JSON.stringify(r.buttons.map((b) => ({ cls: b.cls, rect: b.rect, words: b.words, lines: b.lines, over: b.over })))}`);
          // OB1.
          if (!check(!!r && want1(r), `${at}: your latest message, with the pointer on it, shows ${p.engine === 'codex' ? 'Copy message and Edit message' : 'Fork or rewind'}`, r)) continue;
          check(r.words > 0 && r.buttons.every((b) => b.over === 0), `${at}: no button lies over the message's words`, { buttons: r.buttons.map((b) => ({ cls: b.cls, rect: b.rect, over: b.overWords })), box: r.box });
          // OB2.
          check(r.buttons.every((b) => b.lines <= 1 && b.rect.height <= 26), `${at}: each button's words are on one line, and no button is taller than 26px`, r.buttons.map((b) => ({ cls: b.cls, words: b.words, lines: b.lines, height: b.rect.height })));
          // OB3.
          if (p.engine === 'codex') {
            const named = r.buttons.filter((b) => /\b(fork|rewind)\b/.test(b.cls) && !/copy-msg|edit-msg|msg-actions/.test(b.cls));
            check(!!r.row && r.row.top >= r.box.bottom - 0.5 && r.row.bottom <= r.msg.bottom + 0.5 && r.buttons.every((b) => b.rect.left >= r.column.left - 0.5 && b.rect.right <= r.column.right + 0.5),
              `${at}: the buttons are a row under the message's box, inside the message and the log's column`, { row: r.row, box: r.box, msg: r.msg, column: r.column, buttons: r.buttons.map((b) => b.rect) });
            check(named.length === 2 && named.every((b) => /^(Fork from here|Rewind to here)$/.test(b.name) && b.tip.startsWith(`${b.name}\n`)),
              `${at}: Fork from here and Rewind to here are shown, their names in their tooltips and for a screen reader`, named);
            if (want === 300) check(named.every((b) => !b.words), `${at}: Fork from here and Rewind to here show their icons alone`, named);
            else check(named.length === 2 && named.every((b) => b.words === b.name && !b.cut), `${at}: Fork from here and Rewind to here show their words whole`, named);
          }
          const tag = `${p.engine} ${want}`;
          await picture(tag, { features: ['own message buttons room'], part: PART,
            expect: p.engine === 'codex'
              ? `The chat side bar, ${want} pixels wide, with a Codex conversation and the pointer over your last message, "Check these rows one by one: a b c d …". Under that message's green-edged box, at its right end, a row of small buttons: a copy icon, a pencil, ${want === 300 ? 'a fork icon and a curved-arrow (rewind) icon, with no words beside them' : '"Fork from here" with a fork icon and "Rewind to here" with a curved arrow, each on one line'}. No button lies over any word of the message, none is squeezed tall and narrow, and no button's words wrap.`
              : `The chat side bar, ${want} pixels wide, with a${p.engine === 'opencode' ? 'n OpenCode' : ' Claude Code'} conversation and the pointer over your last message, "Check these rows one by one: a b c d …". At the top right of that message's box a small square button with a bent arrow (Fork or rewind); the message's first line ends before the button, so the button covers none of its letters.` });

          // OB4: the list of your messages open, the buttons at the message's left end.
          const listTo = async (open) => {
            await chat.evaluate((o) => { const b = document.getElementById('navBtn'); if (b && !b.hidden && (b.getAttribute('aria-pressed') === 'true') !== o) b.click(); }, open).catch(() => {});
            return until(() => chat.evaluate((o) => document.body.classList.contains('outline-open') === o, open).catch(() => false), 5000, 100);
          };
          const atList = `${at}, the list of your messages open`;
          if (!check(!!(await listTo(true)), `${atList}: the rail's handle opens the list over the log`)) continue;
          /* The list is of your messages on every agent's page: the one another conversation sent is in the log, not in it. */
          const listed = await chat.evaluate(() => [...document.querySelectorAll('.outline-row.outline-user .outline-text')].map((t) => t.textContent)).catch(() => null);
          check(!!listed && listed.some((t) => t.includes('Check these rows')) && !listed.some((t) => t.includes('Look over these rows')),
            `${atList}: the list has your messages and not the one another conversation sent`, listed);
          for (const [start, who] of [[PEER_START, 'the message another conversation sent'], [LONG_START, 'your latest message']]) {
            const one = chat.locator('#log > .msg.user', { hasText: start }).first();
            await one.evaluate((n) => n.scrollIntoView({ block: 'center' })).catch(() => {});
            await page.mouse.move(2, 450).catch(() => {});
            const spot = await chat.evaluate(spotOf, start).catch(() => null);
            const held = spot ? await pointAt(chat, spot, until) : null;
            const want4 = p.engine === 'codex' ? (x) => x.buttons.some((b) => /copy-msg/.test(b.cls)) : (x) => x.buttons.some((b) => /msg-actions/.test(b.cls));
            const read = () => chat.evaluate(readButtons, { start, whole: true, all: true }).catch(() => null);
            const r4 = await until(async () => { const x = await read(); return x && x.listOpen && want4(x) && (!spot || x.buttons.some((b) => b.shown)) ? x : null; }, 10000, 200) || await read();
            console.log(`  note  ${atList}, ${who}: pointer ${spot ? `${JSON.stringify(spot)}, ${held ? `the page holding it after ${held} move${held > 1 ? 's' : ''}` : 'the page not holding it after 5 moves'}` : 'not on it (the list covers it)'}, box ${r4 && JSON.stringify(r4.box)}, list ${r4 && JSON.stringify(r4.list)}, buttons ${r4 && JSON.stringify(r4.buttons.map((b) => ({ cls: b.cls, rect: b.rect, shown: b.shown, over: b.over })))}`);
            if (!check(!!r4 && r4.listOpen && want4(r4), `${atList}: ${who} lays out ${p.engine === 'codex' ? 'Copy message' : 'Fork or rewind'}`, r4)) continue;
            if (spot) check(r4.buttons.some((b) => b.shown), `${atList}: with the pointer where the list does not cover it, ${who} shows its buttons`, { held, buttons: r4.buttons });
            check(r4.words > 0 && r4.buttons.every((b) => b.over === 0), `${atList}: no button lies over any word of ${who}, its time${start === PEER_START ? ' and its sender\'s mark and name' : ''} included`,
              { buttons: r4.buttons.map((b) => ({ cls: b.cls, rect: b.rect, over: b.overWords })), box: r4.box, msg: r4.msg });
            check(r4.cut.length === 0, `${atList}: no word of ${who} falls outside its box`, { cut: r4.cut, box: r4.box, msg: r4.msg });
          }
          await picture(`${tag} list`, { features: ['own message buttons room'], part: PART,
            expect: `The chat side bar, ${want} pixels wide, with a${p.engine === 'opencode' ? 'n OpenCode' : p.engine === 'codex' ? ' Codex' : ' Claude Code'} conversation and the list of your messages open at the top of the log, over its right side. ${p.engine === 'codex'
              ? 'With the pointer over the left end of your last message, "Check these rows one by one: a b c d …", its row of small buttons under the left end of its box, covering none of its words'
              : 'With the pointer over the left end of your last message, "Check these rows one by one: a b c d …", a small square button with a bent arrow (Fork or rewind) at the top left of its box; the message\'s first line, its time first, starts after the button, so the button covers neither the time nor any letter, and no word is cut'}.` });
          await listTo(false);
        }
        await page.mouse.move(2, 450).catch(() => {});
      }
    } finally {
      await closeSide();
      if (widthBefore) await widthTo(widthBefore);
      await setting('agentTower.chat.engine', engineWas).catch(() => {});
      await setting('agentTower.chat.claude.channels', claudeWas).catch(() => {});
      await setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    }
  })(t);
}

module.exports = { run, readButtons, spotOf, viewFor };
