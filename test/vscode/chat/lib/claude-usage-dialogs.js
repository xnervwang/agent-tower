// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the Context usage dialog of a Claude Code page against the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program, in Dark Modern and Light Modern (media/context-usage.css).
 * The dialog is inside the page and in its middle, in the chat's font size, with the count of tokens a little larger
 * in the strong ink. Compact is a little higher than a line, a little under the top of the dialog's content if it is
 * set beside the count, with round corners, and keeps its fill under the pointer; the close button has the panel's
 * hover fill under the pointer; the bar is thin, no higher than the words, on the stronger hairline. The table lists
 * the breakdown that the stand-in's profile (helper/stand-in-profiles/claude-usage-dialogs.js) gives. The shares are
 * one column at the rows' end, all as wide, none cut short, each as far after its count of tokens and not over it. The
 * swatch of the space
 * kept free for compacting is the dialog's quiet ink, and Free space's swatch is the stronger hairline; both colours
 * are worked out in the page from the theme's variables. Then, in Dark Modern, Rewind keeps the keyboard on its list
 * and not in a row; its first row is the current one, on the list's hover fill and without a frame; its rows start in
 * one column a little in from the box's edge, have room for their words, and show their time no bigger than the
 * chat's text. Account and usage is inside the page and in its middle, and each row has as much room over a line as
 * under it, on lines with room between them. Lengths that should match are within half a pixel, and a colour may be
 * one off in a channel. The channel setting and
 * the theme are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);

/* In the page: the open Context usage dialog's sizes and colours, and what the page's variables make of them. */
function readUsage() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const resolve = (prop, value) => {
    const probe = document.createElement('div');
    probe.style.setProperty(prop, value);
    document.body.append(probe);
    const v = getComputedStyle(probe).getPropertyValue(prop);
    probe.remove();
    return v;
  };
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cu-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const fig = box.querySelector('.cu-figures'), track = box.querySelector('.cu-track'), compact = box.querySelector('.cu-compact');
  if (!fig || !track) return { open: true, drawn: false };
  const fs = parseFloat(getComputedStyle(document.body).getPropertyValue('font-size'));
  const chat = parseFloat(resolve('width', 'var(--vscode-chat-font-size, 13px)'));
  return {
    open: true, drawn: true, chat, body: fs, vw: window.innerWidth,
    width: box.getBoundingClientRect().width, left: box.getBoundingClientRect().left, right: box.getBoundingClientRect().right,
    bodySize: parseFloat(getComputedStyle(box.querySelector('.cu-body')).fontSize),
    figSize: parseFloat(getComputedStyle(fig).fontSize), figInk: rgba(getComputedStyle(fig).color), strong: rgba(resolve('color', 'var(--at-ink-strong)')),
    trackH: track.getBoundingClientRect().height, trackBg: rgba(getComputedStyle(track).backgroundColor), hairline: rgba(resolve('background-color', 'var(--at-hairline-strong)')),
    compactH: compact ? compact.getBoundingClientRect().height : 0,
    /* The place, corners and fill of Compact and of the close button, each with whether the pointer is over it and
       whether a transition on it is still running. */
    compactPos: compact ? getComputedStyle(compact).position : '',
    compactTop: compact ? compact.getBoundingClientRect().top - box.querySelector('.cu-body').getBoundingClientRect().top : 0,
    compactRadius: compact ? parseFloat(getComputedStyle(compact).borderTopLeftRadius) : 0,
    compactBg: compact ? rgba(getComputedStyle(compact).backgroundColor) : null,
    compactHover: !!compact && compact.matches(':hover') && !compact.getAnimations().length,
    closeBg: rgba(getComputedStyle(box.querySelector('.cl-dialog-head > .cl-icon-btn')).backgroundColor),
    closeHover: box.querySelector('.cl-dialog-head > .cl-icon-btn').matches(':hover') && !box.querySelector('.cl-dialog-head > .cl-icon-btn').getAnimations().length,
    fillHover: rgba(resolve('background-color', 'var(--at-fill-hover)')),
    /* For each row of the table: the kind's name, the gap between its two counts, the distance from the share's right
       edge to the row's, the share's width, minimum width and font size, and the swatch's colour and kind. Also the
       dialog's quiet ink and stronger hairline as they resolve inside the dialog. */
    rows: [...box.querySelectorAll('.cu-table > .cu-row:not(.cu-head)')].map((row) => {
      const rb = row.getBoundingClientRect();
      const tk = row.querySelector('.cu-tokens'), pc = row.querySelector('.cu-pct'), sw = row.querySelector('.cu-sw');
      const pcs = pc ? getComputedStyle(pc) : null;
      return { name: (row.querySelector('.cu-name') || { textContent: '' }).textContent.trim(),
        gap: tk && pc ? pc.getBoundingClientRect().left - tk.getBoundingClientRect().right : null, pctRight: pc ? rb.right - pc.getBoundingClientRect().right : null,
        pctW: pc ? pc.getBoundingClientRect().width : 0, pctMin: pcs ? parseFloat(pcs.minWidth) : 0, pctSize: pcs ? parseFloat(pcs.fontSize) : 0,
        pctCut: !!pc && pc.scrollWidth > pc.clientWidth + 1,
        sw: sw ? rgba(getComputedStyle(sw).backgroundColor) : null, buffer: !!sw && sw.classList.contains('sw-buffer'), free: !!sw && !/(^|\s)sw-/.test(sw.className) };
    }),
    quietIn: (() => { const p = document.createElement('div'); p.style.color = 'var(--at-ink-quiet)'; box.append(p); const c = rgba(getComputedStyle(p).color); p.remove(); return c; })(),
    hairlineIn: (() => { const p = document.createElement('div'); p.style.backgroundColor = 'var(--at-hairline-strong)'; box.append(p); const c = rgba(getComputedStyle(p).backgroundColor); p.remove(); return c; })(),
  };
}

/* In the page: for each row of the open Rewind dialog, its offset from the box's left edge, its height, fill and
   outline, whether it is the current row, and the font size of its time; also where the keyboard focus is, and what
   the list's hover fill resolves to. */
function readRewind() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('div');
  probe.style.setProperty('background-color', 'var(--at-fill-control)');
  document.body.append(probe);
  const fill = rgba(getComputedStyle(probe).backgroundColor);
  probe.remove();
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-rewind-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const r = box.getBoundingClientRect();
  const rows = [...box.querySelectorAll('.cl-rewind-row')].map((row) => {
    const b = row.getBoundingClientRect();
    const cs = getComputedStyle(row);
    const ago = row.querySelector('.cl-rewind-ago');
    return { left: b.left - r.left, height: b.height, bg: rgba(cs.backgroundColor), outline: cs.outlineStyle, current: row.classList.contains('cl-current'), ago: ago ? parseFloat(getComputedStyle(ago).fontSize) : 0 };
  });
  const a = document.activeElement;
  return { open: true, rows, fill, inRow: !!(a && a.closest && a.closest('.cl-rewind-row')), inBox: !!(a && box.contains(a)),
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13 };
}

/* In the page: the width of the open Account and usage dialog and, for each row's name, its height, line height,
   font size and padding. */
function readAccount() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-usage-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const rows = [...box.querySelectorAll('.cl-rows > dt')].map((dt) => {
    const cs = getComputedStyle(dt);
    return { name: dt.textContent.trim(), height: dt.getBoundingClientRect().height, line: parseFloat(cs.lineHeight), size: parseFloat(cs.fontSize), pad: `${cs.paddingTop} ${cs.paddingBottom}` };
  });
  return { open: true, width: box.getBoundingClientRect().width, left: box.getBoundingClientRect().left, right: box.getBoundingClientRect().right, vw: window.innerWidth, rows, text: box.innerText.slice(0, 300) };
}

const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1));
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-usage-dialogs.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in usage dialogs', 'claude-usage-dialogs', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.getElementById('ring') && document.getElementById('ring').getClientRects().length > 0)) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message, the turn ends and the context ring is shown', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await pointerAway(page, f, until);
      await f.click('#ring');
      const u = await until(async () => { const y = await f.evaluate(readUsage); return y.open && y.drawn ? y : null; }, 15000, 200);
      if (!check(!!u, `a click on the ring opens Context usage with its count and its bar (${name})`, await f.evaluate(readUsage))) continue;
      /* A dialog inside the page, as far from either side of it. */
      const middle = (d) => d.left >= -tol(0.5) && d.right <= d.vw + tol(0.5) && Math.abs(d.left - (d.vw - d.right)) <= tol(1);
      check(middle(u), `Context usage is inside the page and in its middle (${name})`, u);
      check(near(u.bodySize, u.chat) && u.figSize >= u.bodySize - tol(0.5) && u.figSize <= u.bodySize * 1.3, `its words are in the chat's ${u.chat}px and the count of tokens a little larger (${name})`, u);
      check(same(u.figInk, u.strong), `the count of tokens is in the strong ink (${name})`, { fig: u.figInk, strong: u.strong });
      check(u.trackH >= u.bodySize * 0.3 && u.trackH <= u.bodySize && same(u.trackBg, u.hairline), `the bar is thin, no higher than the words, on the stronger hairline (${name})`, { h: u.trackH, bg: u.trackBg, want: u.hairline });
      check(u.compactH >= u.bodySize * 1.2 && u.compactH <= u.bodySize * 2.5, `Compact is a little higher than a line of the words (${name})`, u.compactH);
      if (u.compactPos === 'absolute') check(u.compactTop >= -tol(0.5) && u.compactTop <= u.bodySize, `Compact is a little under the top of the dialog's contents, set beside the count (${name})`, u.compactTop);
      check(u.compactRadius > 0 && u.compactRadius <= u.compactH / 2, `Compact has round corners (${name})`, u.compactRadius);
      const kinds = u.rows.filter((r) => r.name);
      check(JSON.stringify(kinds.map((r) => r.name).sort()) === JSON.stringify(['Autocompact buffer', 'Free space', 'Messages', 'System prompt']),
        `its table lists System prompt, Messages, Autocompact buffer and Free space (${name})`, kinds.map((r) => r.name));
      check(kinds.length > 0 && kinds.every((r) => near(r.pctW, kinds[0].pctW) && !r.pctCut && near(r.pctRight, 0) && Math.abs(r.gap - kinds[0].gap) <= tol(1) && r.gap > 0.5 && r.gap <= r.pctSize * 2),
        `the shares are one column at the rows' right end, all as wide, none cut short, each as far after its count of tokens and not over it (${name})`, kinds);
      const buf = kinds.find((r) => r.buffer), free = kinds.find((r) => r.free);
      check(!!buf && same(buf.sw, u.quietIn) && buf.sw[3] === 1, `the Autocompact buffer's swatch is the dialog's quiet ink at full opacity (${name})`, { sw: buf && buf.sw, want: u.quietIn });
      check(!!free && same(free.sw, u.hairlineIn), `Free space's swatch is the stronger hairline (${name})`, { sw: free && free.sw, want: u.hairlineIn });
      await f.hover('.cu-box .cu-compact');
      const ch = await until(async () => { const y = await f.evaluate(readUsage); return y.compactHover ? y : null; }, 5000, 100);
      check(!!ch && same(ch.compactBg, u.compactBg), `under the pointer Compact keeps its fill, as the panel's (${name})`, { hover: ch && ch.compactBg, rest: u.compactBg });
      await f.hover('.cu-box .cl-dialog-head > .cl-icon-btn');
      const xh = await until(async () => { const y = await f.evaluate(readUsage); return y.closeHover ? y : null; }, 5000, 100);
      check(!!xh && same(xh.closeBg, xh.fillHover), `under the pointer the close button takes the panel's hover fill, the text colour at 14% (11% in a light theme) (${name})`, xh && { bg: xh.closeBg, want: xh.fillHover });
      await pointerAway(page, f, until);
      if (name === 'dark') {
        await shot('claude-usage-dialogs-01-context-dark', { features: ['claude-usage-dialogs'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern, the page dimmed under the dialog "Context usage", the model\'s name in the usual text size, under it the count of tokens in use in bold and a little larger, and under that a grey bar a little thicker than a line of text is tall at a quarter, with a short coloured part at its left, then a table of four rows, each a small square swatch, a name and two numbers at its right: "System prompt" and "Messages" with coloured swatches, "Autocompact buffer" with a mid-grey one, "Free space" with a faint grey one. A button "Compact" at the right of the model\'s name, or on a whole line of its own above it where the page is narrow. The text is not smaller than the chat\'s and nothing in the dialog ends in an ellipsis.' });
      } else {
        await shot('claude-usage-dialogs-02-context-light', { features: ['claude-usage-dialogs'], part: EDITOR,
          expect: 'A Claude Code chat tab in Light Modern, the page dimmed under the white dialog "Context usage", the model\'s name, the count of tokens in use in bold and a little larger in a dark ink, a light grey bar under it with a short coloured part at its left, and a table of four rows, "System prompt", "Messages", "Autocompact buffer" and "Free space", each with a small square swatch and two numbers at its right. A button "Compact" at the right of the model\'s name, or on a whole line of its own above it where the page is narrow. The text is not smaller than the chat\'s and nothing in the dialog ends in an ellipsis.' });
      }
      await page.keyboard.press('Escape');
      check(!!await until(async () => !(await f.evaluate(readUsage)).open || null, 5000, 100), `Esc closes Context usage (${name})`, null);
    }

    // The Rewind dialog, then the Account and usage dialog, against the panel's new look in Dark Modern.
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), 'vscode-dark')) || null, 15000, 200);
    await pointerAway(page, f, until);
    await f.fill('#input', '/rewind');
    await f.press('#input', 'Enter');
    const rw = await until(async () => { const y = await f.evaluate(readRewind); return y.open && y.rows.length ? y : null; }, 15000, 200);
    if (check(!!rw, '/rewind opens Rewind with the message sent', await f.evaluate(readRewind))) {
      const first = rw.rows[0];
      check(!rw.inRow && rw.inBox && first.current && same(first.bg, rw.fill) && first.outline === 'none',
        'the focus stays on the list, not on a row; the first row is the current one, on the list\'s hover fill and without a frame', rw);
      check(rw.rows.every((y) => near(y.left, first.left) && y.height >= rw.chat * 1.6 && y.height <= rw.chat * 4) && first.left >= 0 && first.left <= rw.chat * 2
        && first.ago <= rw.chat + tol(0.5) && first.ago >= rw.chat * 0.75,
        'the rows start in one column a little in from the box\'s edge, have room for their words, and show their time no bigger than the chat\'s text', rw.rows);
      await page.keyboard.press('Escape');
      check(!!await until(async () => !(await f.evaluate(readRewind)).open || null, 5000, 100), 'Esc closes Rewind', null);
    }
    await f.fill('#input', '/usage');
    await f.press('#input', 'Enter');
    const acc = await until(async () => { const y = await f.evaluate(readAccount); return y.open && y.rows.length ? y : null; }, 15000, 200);
    if (check(!!acc, '/usage opens Account and usage with its rows', await f.evaluate(readAccount))) {
      check(acc.left >= -tol(0.5) && acc.right <= acc.vw + tol(0.5) && Math.abs(acc.left - (acc.vw - acc.right)) <= tol(1), 'Account and usage is inside the page and in its middle', acc);
      const pads = (y) => y.pad.split(' ').map(parseFloat);
      check(acc.rows.every((y) => { const [t, b] = pads(y); return near(t, b) && t >= 0 && t <= y.size / 2 && y.line >= y.size * 1.2 && y.line <= y.size * 1.7; })
        && acc.rows.some((y) => { const [t, b] = pads(y); return near(y.height, y.line + t + b); }),
        'each row has as much room over its line as under it, on lines with room between them, a row as high as its line and that room', acc.rows);
      await page.keyboard.press('Escape');
      check(!!await until(async () => !(await f.evaluate(readAccount)).open || null, 5000, 100), 'Esc closes Account and usage', null);
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readUsage, readRewind, readAccount };
