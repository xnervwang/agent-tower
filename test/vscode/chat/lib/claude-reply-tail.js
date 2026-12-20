// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code reply's Copy and Bookmark, its time line and its image, as the Claude Code panel's new look draws them
 * with the time line (media/claude-reply-tail.css), for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js). One turn, READY; in a dark and a light theme:
 *   Copy and Bookmark   square and alike, each icon whole in the middle of its button, at the row's right end, the
 *                       second button right after the first with no gap, both in the quiet ink (var(--at-ink-quiet) as
 *                       the page resolves it), the row under the turn's last reply as high as its buttons at least, no
 *                       higher than two and a half lines of the words (media/claude-reply-room.css)
 *   time line           a line under the words, on the line of Copy and Bookmark (their middles level), starting at the
 *                       paragraph's left edge as the words do and ending clear of Copy, with the log as it is and again
 *                       500px wide
 *   a heading first     a reply in the page starting with a heading has its time in the reading ink
 *                       (var(--at-ink-read)) with none of the heading's letter spacing, since it is not on the
 *                       heading's line
 *   an image            round corners, no rounder than half its shorter side
 * The last two on a reply the page is given in its log for the check and takes out after; lengths that should match to
 * 0.5px. The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']];
const EXPECT = { expect: 'The READY reply with its time line in small grey type under its words, starting under the R of READY, and Copy (two squares) and Bookmark on the same line at the right end of the reply, the two buttons touching; READY at the left edge with nothing before it. Not: the time before READY, a gap between the buttons, a single-sheet copy icon, the time line running under the buttons, an icon cut off or off the line of the time.' };

/* In the page, with the log `width` pixels wide (0: as it is): READY's buttons, time line and words, and a reply made
   for the check that starts with a heading and holds an image. */
function readTail(width) {
  const log = document.getElementById('log');
  const was = log.style.maxWidth;
  if (width) log.style.maxWidth = `${width}px`;
  const ink = (v) => { const p = document.createElement('div'); p.style.cssText = `position:absolute;visibility:hidden;color:var(${v})`; log.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
  const reply = [...log.querySelectorAll(':scope > .msg.reply.tl')].filter((r) => r.querySelector(':scope > .reply-acts')).pop();
  const out = { theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark', quiet: ink('--at-ink-quiet'), read: ink('--at-ink-read'), logWidth: log.clientWidth,
    size: parseFloat(getComputedStyle(log).fontSize) };
  if (reply) {
    const p = reply.querySelector(':scope > .md > p');
    const meta = reply.querySelector(':scope > .meta');
    const acts = reply.querySelector(':scope > .reply-acts');
    let word = null;
    const text = p && [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (text) { const r = document.createRange(); r.setStart(text, 0); r.setEnd(text, 1); word = box(r); }
    let line = null;
    if (meta) { const r = document.createRange(); r.selectNodeContents(meta); const rs = [...r.getClientRects()].filter((x) => x.width > 0); if (rs.length) line = { left: Math.min(...rs.map((x) => x.left)) }; }
    out.reply = { words: p ? p.textContent.trim() : '', p: box(p), word, meta: box(meta), line, box: box(reply), metaFloat: meta ? getComputedStyle(meta).float : '',
      acts: box(acts), buttons: [...acts.children].map((b) => ({ box: box(b), color: getComputedStyle(b).color, icon: box(b.querySelector('.codicon')) })) };
  }
  /* A reply that starts with a heading and holds an image, drawn by the page's own sheets. */
  const made = document.createElement('div');
  made.className = 'msg reply tl';
  const part = (tag, cls, words) => { const e = document.createElement(tag); if (cls) e.className = cls; if (words) e.textContent = words; return e; };
  const meta = part('div', 'meta');
  meta.append(part('span', 'time', '8:00 AM'));
  const md = part('div', 'md');
  const para = part('p');
  const img = part('img', 'reply-image');
  img.width = 40;
  img.height = 20;
  para.append(img);
  md.append(part('h1', '', 'Title'), para);
  made.append(md, meta);
  log.append(made);
  const time = made.querySelector('.time');
  out.made = { color: getComputedStyle(time).color, spacing: getComputedStyle(made.querySelector('.meta')).letterSpacing,
    radius: getComputedStyle(made.querySelector('img')).borderTopLeftRadius,
    /* The image's size as it is given, as one with no picture to show lays out at none. */
    imgBox: { width: Number(img.getAttribute('width')), height: Number(img.getAttribute('height')) } };
  made.remove();
  log.style.maxWidth = was;
  return out;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'reply-tail');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const near = (a, b) => SP.near(a, b, PX);
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a message', await c.state().catch(() => null));
    for (const [name, tag] of THEMES) {
      await theme(name);
      const r = await until(async () => { const x = await c.f.evaluate(readTail, 0).catch(() => null); return x && x.theme === tag && x.reply && x.reply.p ? x : null; }, 20000, 200);
      if (!check(!!r, `${tag}: READY's reply is drawn with Copy and Bookmark`, r)) continue;
      const { reply } = r;
      const [copy, mark] = reply.buttons;
      /* An icon whole inside its button, in its middle within a pixel. */
      const inMiddle = (b) => !!b.icon && b.icon.left >= b.box.left - tol(0.5) && b.icon.right <= b.box.right + tol(0.5) && b.icon.top >= b.box.top - tol(0.5) && b.icon.bottom <= b.box.bottom + tol(0.5)
        && Math.abs((b.icon.left + b.icon.right) / 2 - (b.box.left + b.box.right) / 2) <= tol(1) && Math.abs((b.icon.top + b.icon.bottom) / 2 - (b.box.top + b.box.bottom) / 2) <= tol(1);
      check(reply.buttons.length === 2 && reply.buttons.every((b) => Math.abs(b.box.width - b.box.height) <= tol(0.5) && near(b.box.width, copy.box.width) && b.box.height >= r.size && b.box.height <= r.size * 2.5 && inMiddle(b)),
        `${tag}: Copy and Bookmark are square and alike, each icon whole in its middle`, reply.buttons);
      check(near(mark.box.right, reply.box.right) && near(mark.box.left, copy.box.right),
        `${tag}: Bookmark ends at the reply's right end and Copy is right before it with no gap (${(mark.box.right - reply.box.right).toFixed(1)}px, ${(mark.box.left - copy.box.right).toFixed(1)}px)`, reply);
      check(reply.buttons.every((b) => b.color === r.quiet), `${tag}: Copy and Bookmark are in the quiet ink, ${r.quiet}`, reply.buttons);
      check(reply.acts.height >= copy.box.height - tol(0.5) && reply.acts.height <= r.size * 2.5, `${tag}: under the last reply of the turn the row of Copy and Bookmark is as high as its buttons at least, not more than two and a half lines (${reply.acts.height.toFixed(1)}px)`, reply.acts);
      for (const width of [0, 500]) {
        const x = width ? await c.f.evaluate(readTail, width) : r;
        const y = x.reply;
        const mid = (b) => (b.top + b.bottom) / 2;
        check(y.metaFloat === 'none' && y.word && y.meta && y.line && near(y.word.left, y.p.left) && near(y.line.left, y.p.left) && y.meta.top >= y.p.bottom - 4
          && y.meta.right <= y.buttons[0].box.left + tol(0.5) && y.buttons.every((b) => Math.abs(mid(b.box) - mid(y.meta)) <= tol(1)),
          `${tag}: with the log ${x.logWidth}px wide READY and its time line under it start at the paragraph's left edge, the line on the row of Copy and Bookmark and ending clear of them`, y);
      }
      check(r.made.color === r.read && r.made.spacing === 'normal', `${tag}: on a reply starting with a heading the time, under the words, is in the reading ink with no spacing of the heading's`, r.made);
      const radius = parseFloat(r.made.radius);
      check(radius > 0 && radius <= Math.min(r.made.imgBox.width, r.made.imgBox.height) / 2, `${tag}: an image in a reply has round corners`, r.made);
      await c.f.hover('#log .msg.reply.tl >> nth=-1');
      if (tag === 'dark') await shot('claude-reply-tail-01-dark', EXPECT);
      else await shot('claude-reply-tail-02-light', EXPECT);
    }
  } finally {
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run };
