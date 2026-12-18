// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The buttons shown on pointing at your message (chat/media/chat.js create, codex-messages.css, claude-user-marks.css),
 * for test/vscode/chat/run.js: a Claude Code page on the stand-in claude (lib/t3-replies-common.js), a Codex page on the
 * stand-in app-server (lib/cx-timeline-rows.js) and an OpenCode page on the fake backend, each a new conversation in
 * the chat's side bar dragged to 300 pixels and then to 520, posted a made-up conversation the way the extension posts
 * one (chat/src/ui/view-model.js). Your latest message is mostly words of one letter, so that each of its lines runs
 * to within a letter of the box's edge. With the pointer over that message:
 *
 *   OB1 the page shows its buttons there (Fork or rewind on a Claude Code or OpenCode page; Copy message, Edit message,
 *       Fork from here and Rewind to here on a Codex page) and none of them is over the message's words: no button's box
 *       meets the box of any of its words, its time included, by more than half a pixel. A word's box is the box of its
 *       letters: its text's box, from the top of the tallest of its letters to the foot of the deepest, as the font
 *       draws them. The panel's own button reaches into the room above the letters of the second line, so this one may
 *       too;
 *   OB2 the words in each button are on one line, and no button is taller than 26px;
 *   OB3 on a Codex page the buttons are a row under the message's box, inside the message and the log's column; at 300
 *       pixels Fork from here and Rewind to here show their icons alone, their names in their tooltips and for a screen
 *       reader, and at 520 their words whole.
 *
 * The side bar is left shown or closed as the step found it and as wide, with the agent of new conversations and the
 * programs' channels as they were.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(ROOT, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const WIDTHS = [300, 520];
/* Your latest message: words of one letter, so that each line runs to within a letter of the box's edge. */
const LONG_START = 'Check these rows one by one:';
const LETTERS = 'a b c d e f g h i j k l m n o p q r s t u v w x y z';
const LONG = `${LONG_START} ${LETTERS} ${LETTERS}, then fix the ones that are off.`;

/* The conversation posted to a page of `engine`: a short message and the long one, each answered. */
function viewFor(engine) {
  const t0 = Date.now() - 60000;
  const events = [{ type: 'ui.agent', engine }];
  [['Reply with the single word ONE', 'ONE'], [LONG, 'Checked.']].forEach(([text, reply], i) => {
    const at = t0 + i * 10000;
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `ob${i}`, at },
      { type: 'text', delta: reply, at: at + 2000 }, { type: 'turnEnd', turnId: `ob${i}`, reason: 'endTurn', at: at + 3000 });
  });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 30000));
}

/* In the page: your message whose words start with `start`, its box, the boxes of the letters of its words that show
   (the time among them), its row of buttons and each button shown: its box, its class, its name, its tooltip, and its
   words, on how many lines and whether they are cut short, and the message's words it is over. With the log's
   column. */
function readButtons(start) {
  const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  if (!m) return null;
  const R = (b) => ({ top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height });
  const clip = m.querySelector('.fold-clip');
  const cr = R(clip.getBoundingClientRect());
  /* Each run of characters but spaces in the message's text, its boxes cut to its letters: the font's room above the
     tallest of them and under the deepest is left out. A line's trailing space, which pre-wrap keeps, is no word. */
  const pen = document.createElement('canvas').getContext('2d');
  const words = [];
  const walk = document.createTreeWalker(clip, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const cs = getComputedStyle(n.parentElement);
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const w of n.textContent.matchAll(/\S+/g)) {
      const mt = pen.measureText(w[0]);
      const up = Math.max(0, mt.fontBoundingBoxAscent - mt.actualBoundingBoxAscent), down = Math.max(0, mt.fontBoundingBoxDescent - mt.actualBoundingBoxDescent);
      const r = document.createRange();
      r.setStart(n, w.index);
      r.setEnd(n, w.index + w[0].length);
      for (const x of r.getClientRects()) {
        if (x.width <= 0.5 || x.height <= 0.5 || x.bottom <= cr.top + 0.5 || x.top >= cr.bottom - 0.5) continue;
        words.push({ ...R(x), top: x.top + up, bottom: x.bottom - down, word: w[0] });
      }
    }
  }
  const lineCount = (node) => {
    const r = document.createRange();
    r.selectNodeContents(node);
    return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top + x.height / 2))).size;
  };
  const row = m.querySelector(':scope > .user-actions');
  const shown = (e) => !e.hidden && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility === 'visible' && e.getClientRects().length > 0;
  const meets = (x, r) => x.left < r.right - 0.5 && x.right > r.left + 0.5 && x.top < r.bottom - 0.5 && x.bottom > r.top + 0.5;
  const buttons = row ? [...row.children].filter((e) => e.tagName === 'BUTTON' && shown(e)).map((b) => {
    const label = b.querySelector(':scope > span');
    const said = label && getComputedStyle(label).display !== 'none' ? label : null;
    const rect = R(b.getBoundingClientRect());
    return { cls: b.className, name: b.getAttribute('aria-label') || '', tip: b.title || '', rect,
      words: said ? said.textContent : '', lines: said ? lineCount(said) : 0, cut: !!said && said.scrollWidth > said.clientWidth + 1,
      over: words.filter((x) => meets(x, rect)).length, overWords: words.filter((x) => meets(x, rect)).map((x) => ({ word: x.word, top: x.top, bottom: x.bottom, left: x.left, right: x.right })) };
  }) : [];
  const log = document.getElementById('log');
  const ls = getComputedStyle(log), lb = log.getBoundingClientRect();
  return { agent: document.body.dataset.agent || '', width: document.documentElement.clientWidth, words: words.length,
    box: R(m.querySelector('.user-box').getBoundingClientRect()), msg: R(m.getBoundingClientRect()), row: row ? R(row.getBoundingClientRect()) : null,
    column: { left: lb.left + parseFloat(ls.paddingLeft), right: lb.left + log.clientWidth - parseFloat(ls.paddingRight) }, buttons };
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
      default: return shot('own-buttons-06-opencode-side-520', opts);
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
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
      } },
    { engine: 'codex', agent: 'Codex',
      open: async () => {
        await cx.useStandIn(call, {}, 'Buttons room stand-in');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
      } },
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        await setting('agentTower.chat.engine', 'opencode');
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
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
        /* A sign-in page over the conversation's page is put away, as with no account in this window. */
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
          if (!check(!!r && want1(r), `${at}: pointed at, your latest message shows ${p.engine === 'codex' ? 'Copy message and Edit message' : 'Fork or rewind'}`, r)) continue;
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

module.exports = { run, readButtons, viewFor };
