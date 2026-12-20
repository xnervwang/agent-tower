// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under each block of a reply on a Claude Code page (the stand-in claude program, lib/t3-replies-common.js,
 * with the turn helper/stand-in-turns/claude-reply-row.js) and on an OpenCode page (the fake backend,
 * lib/opencode-turns.js), for test/vscode/chat/run.js. A turn of three text blocks, each streamed slowly, then a turn of
 * one short reply; on each page:
 *   while it streams and as it ends   each block's time line keeps its left end, read on every animation frame from
 *                                      the message until a second after the turn's end
 *   at rest                           every block's time line starts at its words' left edge, so all of them line up;
 *                                      it ends at least 6px before the block's Copy and Bookmark, which sit at the
 *                                      right end of the line's row (on a Claude Code page the line is over the words,
 *                                      a line of its own, and the buttons at the right end of their row under the
 *                                      words); they show at rest only under the last reply
 *   each block                        with the pointer on its words its Copy and Bookmark show; what lies under the
 *                                      pointer at each button's centre is the button; clicking the centre of Bookmark
 *                                      bookmarks the block and the Bookmarks panel lists one more entry; its entry and
 *                                      Show in session bring the log back to that block, which flashes
 *   narrow                            with the log 280, 230 and 190 pixels wide, where the line keeps the time, the
 *                                      duration and the context share alone (chat.css), each block's line is one line,
 *                                      not cut short, from its words' edge and ending before Copy and Bookmark at the
 *                                      row's right end, or with them on a row of their own under it in a log under
 *                                      230px (claude-reply-room.css), or on a Claude Code page under the words, which
 *                                      the pointer reaches at their centres; and
 *                                      the pointer reaches the figures on the last reply's line too, for their hover,
 *                                      as the line itself lets it through (chat.css); the fake backend's OpenCode turns
 *                                      have no context share, so there the figures show nothing in so narrow a log
 * How far each line moves up or down while the turn comes in is written to reply-row-frames-<page>.json beside the
 * step's other files; it is not checked.
 */
const fs = require('fs');
const path = require('path');
const t3 = require('./t3-replies-common');
const oc = require('./opencode-turns');
const { BLOCKS } = require('../helper/stand-in-turns/claude-reply-row');
const { pointerAway } = require('./pointer-away');

/* How the OpenCode page's turn streams its blocks, as the stand-in claude's does. */
const PIECES = 4;
const STEP_MS = 180;
const NEXT = 'Next one.';
/* How far apart two edges may be and still count as the same. */
const NEAR = 0.5;

/* In the page: from now on, on every animation frame, where each block's time line starts and how far under its words
   it stands, until stopLines(). */
function watchLines() {
  const frames = [];
  window.__replyRowFrames = frames;
  window.__replyRowOn = true;
  const t0 = performance.now();
  const tick = () => {
    if (!window.__replyRowOn) return;
    const rows = [];
    for (const r of document.querySelectorAll('#log > .msg.reply.tl:not(.remark)')) {
      const meta = r.querySelector(':scope > .meta');
      if (!meta || !meta.getClientRects().length) continue;
      const range = document.createRange();
      range.selectNodeContents(meta);
      const rs = [...range.getClientRects()].filter((x) => x.width > 0);
      if (!rs.length) continue;
      const md = r.querySelector(':scope > .md');
      rows.push({ id: r.dataset.id, left: Math.min(...rs.map((x) => x.left)), below: rs[0].top - (md ? md.getBoundingClientRect().bottom : 0) });
    }
    frames.push({ t: Math.round(performance.now() - t0), status: document.body.dataset.status || '', rows });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopLines() {
  window.__replyRowOn = false;
  return window.__replyRowFrames || [];
}

/* In the page: each block of a reply the log shows, with the left and right ends of its words and of its time line, its
   buttons, how visible they are, what lies under the pointer at each one's centre, and its marks. */
function readRows() {
  const log = document.getElementById('log');
  const ends = (n) => {
    if (!n) return null;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rs = [...range.getClientRects()].filter((x) => x.width > 0);
    return rs.length ? { left: Math.min(...rs.map((x) => x.left)), right: Math.max(...rs.map((x) => x.right)) } : null;
  };
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const hit = (b) => {
    if (!b) return null;
    const x = b.getBoundingClientRect();
    const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
    return { self: !!e && b.contains(e), at: e ? `${e.tagName.toLowerCase()}.${String(e.className || '').split(' ').join('.')}` : null };
  };
  const lr = log.getBoundingClientRect();
  return { log: { top: lr.top, bottom: lr.bottom }, panel: document.querySelectorAll('.marks-row').length,
    rows: [...log.querySelectorAll(':scope > .msg.reply.tl:not(.remark)')].filter((r) => r.getClientRects().length && !r.hidden).map((r) => {
      const md = r.querySelector(':scope > .md');
      const meta = r.querySelector(':scope > .meta');
      const acts = r.querySelector(':scope > .reply-acts');
      const copy = acts && acts.querySelector(':scope > .reply-copy');
      const mark = acts && acts.querySelector(':scope > .reply-mark');
      return { id: r.dataset.id, words: md ? md.textContent.trim() : '', text: ends(md), md: box(md), line: ends(meta), meta: box(meta), reply: box(r),
        copy: box(copy), mark: box(mark), shown: acts ? [...acts.children].map((b) => getComputedStyle(b).opacity) : [],
        copyHit: hit(copy), markHit: hit(mark), pressed: mark ? mark.getAttribute('aria-pressed') : null,
        last: r.classList.contains('last-reply'), flash: r.classList.contains('flash') };
    }) };
}

/* In the page, with the log `width` pixels wide: each block of a reply in view, the lines of its time line, whether it
   is cut short, where it starts and ends, its buttons and what lies under the pointer at their centres, and on a block
   with the turn's figures, what lies under the pointer at the figures' centre and their hover. */
function readNarrow(width) {
  const log = document.getElementById('log');
  const was = log.style.maxWidth;
  log.style.maxWidth = `${width}px`;
  const out = [];
  for (const r of [...log.querySelectorAll(':scope > .msg.reply.tl:not(.remark)')].filter((x) => x.getClientRects().length && !x.hidden)) {
    const meta = r.querySelector(':scope > .meta');
    const md = r.querySelector(':scope > .md');
    if (!meta || !md) continue;
    meta.scrollIntoView({ block: 'nearest' });
    const range = document.createRange();
    range.selectNodeContents(meta);
    const rs = [...range.getClientRects()].filter((x) => x.width > 0);
    const words = document.createRange();
    words.selectNodeContents(md);
    const ws = [...words.getClientRects()].filter((x) => x.width > 0);
    const mb = meta.getBoundingClientRect();
    const end = r.getBoundingClientRect().right - parseFloat(getComputedStyle(r).paddingRight);
    const at = (e) => { const x = e.getBoundingClientRect(); const hit = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { left: x.left, right: x.right, top: x.top, mid: (x.top + x.bottom) / 2, self: !!hit && e.contains(hit) }; };
    const fig = meta.querySelector('.figures');
    out.push({ words: md.textContent.trim().slice(0, 24), lines: new Set(rs.map((x) => Math.round(x.top + x.height / 2))).size,
      cut: meta.scrollWidth > meta.clientWidth + 1, left: rs.length ? Math.min(...rs.map((x) => x.left)) : null, right: rs.length ? Math.max(...rs.map((x) => x.right)) : null,
      wordsLeft: ws.length ? Math.min(...ws.map((x) => x.left)) : null, wordsBottom: md.getBoundingClientRect().bottom, mid: (mb.top + mb.bottom) / 2, bottom: mb.bottom, end,
      buttons: [...r.querySelectorAll(':scope > .reply-acts > .reply-act')].map(at),
      figures: fig && fig.getClientRects().length ? { ...at(fig), tip: fig.title || '' } : null });
  }
  const shown = log.clientWidth;
  log.style.maxWidth = was;
  return { width: shown, rows: out };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, check, shot, until, sleep } = t;
  const pages = [
    { name: 'claude', agent: 'Claude Code', take: (o) => shot('reply-row-marks-01-claude', o),
      open: () => t3.open(t, 'reply-row'),
      turn: (c) => c.send('[turn:claude-reply-row] blocks'),
      next: async (c) => { await c.send('Reply with the single word NEXT'); return c.ended('NEXT'); } },
    { name: 'opencode', agent: 'OpenCode', take: (o) => shot('reply-row-marks-02-opencode', o),
      open: () => oc.open(t),
      turn: (c) => c.play(BLOCKS.flatMap((text, i) => {
        const size = Math.ceil(text.length / PIECES);
        const steps = [];
        for (let at = 0; at < text.length; at += size) steps.push({ type: 'text', delta: text.slice(at, at + size), replyId: `msg_rr_${i + 1}` }, { wait: STEP_MS });
        return steps;
      }), null, 'Write three blocks slowly.'),
      next: async (c) => { await c.play([{ type: 'text', delta: NEXT, replyId: 'msg_rr_next' }], null, 'Say the next one.'); return c.ended(NEXT); } },
  ];
  for (const p of pages) {
    const c = await p.open();
    if (!check(!!c, `a ${p.agent} conversation opens for the row under each block of a reply`)) continue;
    const read = () => c.f.evaluate(readRows);
    try {
      // RW1. Three blocks streamed slowly: no block's time line moves sideways, frame by frame, nor as the turn ends.
      await c.f.evaluate(watchLines);
      await p.turn(c);
      const ended = await c.ended(BLOCKS[2]);
      await sleep(1000);
      const frames = await c.f.evaluate(stopLines).catch(() => []);
      if (!check(!!ended, `${p.agent}: the turn of three blocks ends`, await c.state().catch(() => null))) continue;
      const by = new Map();
      for (const f of frames) for (const r of f.rows) { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push({ t: f.t, left: r.left, below: r.below }); }
      const spread = (xs, k) => Math.max(...xs.map((x) => x[k])) - Math.min(...xs.map((x) => x[k]));
      const lines = [...by].map(([id, xs]) => ({ id, frames: xs.length, sideways: spread(xs, 'left'), upDown: spread(xs, 'below') }));
      fs.writeFileSync(path.join(t.root, `reply-row-frames-${p.name}.json`), JSON.stringify({ lines, frames }, null, 1));
      check(frames.length > 30 && lines.length >= 3 && lines.every((l) => l.sideways <= NEAR),
        `${p.agent}: while three blocks stream in and as the turn ends, no block's time line moves sideways (${frames.length} frames)`, lines);

      // RW2. A second turn, so that the blocks are not the last; at rest every line starts at its words' edge.
      const second = await p.next(c);
      if (!check(!!second, `${p.agent}: a second turn ends`, await c.state().catch(() => null))) continue;
      await pointerAway(page, c.f, until).catch(() => {});
      const rest = await until(async () => { const x = await read().catch(() => null); return x && x.rows.length >= 4 && x.rows.every((r) => r.line && r.text && r.mark) ? x : null; }, 10000, 200);
      if (!check(!!rest, `${p.agent}: four blocks of replies, each with its time line and its Copy and Bookmark`, rest || await read().catch(() => null))) continue;
      const blocks = rest.rows.slice(-4);
      check(blocks.every((r) => Math.abs(r.line.left - r.text.left) <= NEAR) && blocks.every((r) => Math.abs(r.line.left - blocks[0].line.left) <= NEAR),
        `${p.agent}: every block's time line starts at its words' left edge, all of them lined up`, blocks.map((r) => ({ words: r.words.slice(0, 20), line: r.line.left, words_left: r.text.left })));
      const mid = (b) => (b.top + b.bottom) / 2;
      if (p.name === 'claude') {
        check(blocks.every((r) => r.meta.bottom <= r.md.top + NEAR && r.copy.top >= r.md.bottom - 3 - NEAR && r.copy.top >= r.meta.bottom
          && Math.abs(r.mark.right - r.reply.right) <= NEAR && Math.abs(mid(r.mark) - mid(r.copy)) <= NEAR),
          `${p.agent}: each block's time line is a line of its own over its words, and its Copy and Bookmark sit at the right end of their row under the words`, blocks);
      } else {
        check(blocks.every((r) => r.meta.right <= r.copy.left - 6 + NEAR && r.line.right <= r.copy.left + NEAR && Math.abs(r.mark.right - r.reply.right) <= NEAR
          && Math.abs(mid(r.mark) - mid(r.meta)) <= 1 && Math.abs(mid(r.copy) - mid(r.meta)) <= 1),
          `${p.agent}: each block's Copy and Bookmark sit at the right end of its time line's row, and the line ends at least 6px before them`, blocks);
      }
      check(blocks.slice(0, 3).every((r) => r.shown.every((o) => o === '0')) && blocks[3].shown.every((o) => o === '1'),
        `${p.agent}: at rest they show only under the last reply`, blocks.map((r) => r.shown));

      // RW3. Each block: the pointer on its words shows its buttons, the pointer reaches them at their centres, and a
      // click at Bookmark's centre adds an entry to the Bookmarks panel.
      await c.f.click('#headMarks');
      const opened = await until(async () => { const x = await c.f.evaluate(() => document.getElementById('headMarks').getAttribute('aria-expanded')).catch(() => null); return x === 'true' || null; }, 5000);
      check(!!opened, `${p.agent}: the header's Bookmarks opens the Bookmarks panel`);
      let count = (await read()).panel;
      for (const [i, b] of blocks.entries()) {
        const at = `#log > [data-id="${b.id}"]`;
        await c.f.locator(`${at} > .md`).scrollIntoViewIfNeeded().catch(() => {});
        await c.f.locator(`${at} > .md`).hover();
        const on = await until(async () => { const x = await read().catch(() => null); const r = x && x.rows.find((y) => y.id === b.id); return r && r.shown.every((o) => o === '1') ? r : null; }, 5000, 100);
        check(!!on && on.copyHit.self && on.markHit.self, `${p.agent}: with the pointer on block ${i + 1}'s words its Copy and Bookmark show, and the pointer reaches each at its centre`, on || (await read()).rows.find((y) => y.id === b.id));
        let clicked = true;
        await c.f.locator(`${at} > .reply-acts > .reply-mark`).click({ timeout: 5000 }).catch(() => { clicked = false; });
        const marked = await until(async () => { const x = await read().catch(() => null); const r = x && x.rows.find((y) => y.id === b.id); return r && r.pressed === 'true' && x.panel === count + 1 ? x : null; }, 5000, 100);
        check(clicked && !!marked, `${p.agent}: clicking block ${i + 1}'s Bookmark bookmarks the block, and the Bookmarks panel lists one more entry`, { clicked, was: count, now: (await read()).panel });
        if (marked) count = marked.panel;
        if (i === 1) {
          await p.take({ features: ['reply-row-marks'], part: t3.EDITOR,
            expect: p.name === 'claude'
              ? 'A Claude Code conversation with the Bookmarks panel open beside it: three short replies, then your message and the reply NEXT. Over each reply its grey time line, a line of its own, starts at the reply\'s left edge, right over its first letter, all the lines in one column. The pointer is on the second reply: under its words, at the right end, the copy icon (two squares) and the bookmark icon show, the bookmark filled as it is now on; under the first reply the bookmark icon shows filled too; the panel lists two entries. No line runs under the icons and nothing overlaps.'
              : `A ${p.agent} conversation with the Bookmarks panel open beside it: three short replies, then your message and the reply "Next one.". Under each reply its grey time line starts at the reply's left edge, right under its first letter, all the lines in one column. The pointer is on the second reply: at the right end of its time line's row the copy icon (two squares) and the bookmark icon show, the bookmark filled as it is now on; under the first reply the bookmark icon shows filled too; the panel lists two entries. No line runs under the icons and nothing overlaps.` });
        }
      }
      // RW4. Each entry, then Show in session, brings the log back to its block.
      for (const [i, b] of blocks.entries()) {
        await c.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
        const row = c.f.locator('.marks-row', { hasText: b.words.slice(0, 18) }).first();
        let went = true;
        await row.click({ timeout: 5000 }).catch(() => { went = false; });
        await c.f.locator('.marks-link').first().click({ timeout: 5000 }).catch(() => { went = false; });
        const back = await until(async () => { const x = await read().catch(() => null); const r = x && x.rows.find((y) => y.id === b.id); return r && r.flash && r.reply.top >= x.log.top - 1 && r.reply.top < x.log.bottom ? r : null; }, 3000, 50);
        check(went && !!back, `${p.agent}: block ${i + 1}'s entry in the Bookmarks panel and Show in session bring the log back to it`, { went, row: (await read()).rows.find((y) => y.id === b.id) });
      }
      await c.f.click('#headMarks').catch(() => {});
      await until(async () => (await c.f.evaluate(() => document.getElementById('headMarks').getAttribute('aria-expanded')).catch(() => null)) !== 'true' || null, 5000);

      // RW5. A narrow log: each block's line whole and clear of its buttons, which the pointer reaches, as it does the
      // figures.
      await pointerAway(page, c.f, until).catch(() => {});
      for (const width of [280, 230, 190]) {
        const n = await c.f.evaluate(readNarrow, width).catch(() => null);
        const rows = n ? n.rows.slice(-4) : [];
        const beside = (r) => r.buttons.every((b) => Math.abs(b.mid - r.mid) <= 1) && r.right <= r.buttons[0].left + NEAR;
        const under = (r) => r.buttons.every((b) => b.top >= (p.name === 'claude' ? r.wordsBottom - 3 : r.bottom) - NEAR);
        const fine = (r) => r.lines === 1 && !r.cut && r.left != null && Math.abs(r.left - r.wordsLeft) <= NEAR && r.buttons.length === 2
          && Math.abs(r.buttons[1].right - r.end) <= NEAR && Math.abs(r.buttons[0].right - r.buttons[1].left) <= NEAR && r.buttons.every((b) => b.self) && (beside(r) || under(r));
        const places = rows.map((r) => (r.buttons.length === 2 && beside(r) ? 'beside' : r.buttons.length === 2 && under(r) ? 'under' : 'neither'));
        check(rows.length === 4 && rows.every(fine), `${p.agent}: with the log ${n && n.width}px wide each block's time line is one line, not cut short, starting at its words' edge, with its Copy and Bookmark at the row's right end (${[...new Set(places)].join(', ')}), where the pointer reaches their centres`, n);
        /* The fake backend's OpenCode turns have no context share, so in a log this narrow their figures show
           nothing. */
        const withFigures = rows.filter((r) => r.figures && r.figures.right - r.figures.left > 0);
        check((withFigures.length >= 1 || p.name !== 'claude') && withFigures.every((r) => r.figures.self && !!r.figures.tip),
          `${p.agent}: with the log ${n && n.width}px wide where the figures on a reply's line show, the pointer reaches their centre and shows their hover`, withFigures);
      }
    } finally {
      await pointerAway(page, c.f, until).catch(() => {});
      await c.close();
    }
  }
}

module.exports = { run, readRows };
