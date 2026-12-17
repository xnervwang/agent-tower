// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ring round the lit answer of "Switch to bypass permissions?" drawn whole, as the Claude Code panel's new look draws
 * it, for test/vscode/chat/run.js on the stand-in claude program, its profile (helper/stand-in-profiles/
 * claude-bypass-ring.js) asking the question when Bypass permissions is chosen (media/claude-extras.js,
 * claude-extras.css, claude-look.css). In Dark Modern, Light Modern, Default High Contrast and Default High Contrast
 * Light:
 *   the list    the answers follow the dialog's words in its box, not inside the part that scrolls, and the box is
 *               the part that scrolls
 *   the ring    the answer lit as the dialog opens, and the last one reached with the arrow keys, ringed 1px out by 1px
 *               (2px in a high contrast theme with the focus from the keys) in the page's accent with nothing showing
 *               through it; the ring stands inside the box that clips it at the answer's left and right, and under the
 *               last answer; in a picture of the window each of its four sides is in the ring's colour
 *   low view    in a view too low for the dialog the box scrolls as a whole, the answers as wide as in a high one, and
 *               the last answer reached with the arrow keys is scrolled to with its ring whole under it
 *   Feedback    (dark and high contrast) the dialog /feedback opens, which keeps its buttons in the part that scrolls:
 *               its main button, reached with Tab, ringed with the ring inside that part at its right and under it,
 *               each of the ring's four sides in its colour in the picture
 * Each colour is worked out in the page from the theme's own colours by the panel's formulas (expected() of
 * lib/claude-export-marks.js) and compared a channel off by one at most; a pixel of the picture is in the ring's colour
 * when each channel is within 24 of it; each length within half a pixel. The channel setting, the setting that allows
 * Bypass permissions, the theme, the window's size and the tab are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, sentIn } = require('./t1-menu');
const { expected } = require('./claude-export-marks');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:echo] Ready to switch.';
const BOX = '.cl-cover > .cl-dialog-box.cl-switch-box';
const ANSWERS = `${BOX} > .cl-switch-choices > button`;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', 'Dark Modern'], ['light', 'Default Light Modern', 'vscode-light', 'Light Modern'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast', 'Default High Contrast'],
  ['light high contrast', 'Default High Contrast Light', 'vscode-high-contrast-light', 'Default High Contrast Light']]);

/* In the page: the open question's box, the parts in it, its answers and the ring round the one with the focus, with
   the nearest box that clips that answer. */
function readRing(sel) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.querySelector(sel);
  if (!box || !box.getClientRects().length) return { open: false };
  const content = box.querySelector(':scope > .cl-dialog-content');
  const list = box.querySelector(':scope > .cl-switch-choices');
  const answers = list ? [...list.children] : [];
  const act = document.activeElement;
  const lit = answers.indexOf(act);
  const bc = getComputedStyle(box);
  const out = { open: true, title: (box.querySelector('.cl-dialog-title') || {}).textContent || '', kids: [...box.children].map((k) => String(k.className)),
    inContent: content ? content.querySelectorAll('button').length : -1, boxScroll: bc.overflowY, contentScroll: content ? getComputedStyle(content).overflowY : '',
    scroll: { top: box.scrollTop, height: box.scrollHeight, client: box.clientHeight }, n: answers.length, widths: answers.map((a) => a.getBoundingClientRect().width),
    lit, focusVisible: !!act && act.matches(':focus-visible') };
  if (lit < 0) return out;
  const c = getComputedStyle(act), r = act.getBoundingClientRect();
  out.ring = { style: c.outlineStyle, width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset), color: rgba(c.outlineColor) };
  out.answer = { x: r.left, y: r.top, right: r.right, bottom: r.bottom, words: (act.textContent || '').trim() };
  for (let p = act.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    out.clip = { what: String(p.className), x: b.left + p.clientLeft, y: b.top + p.clientTop, right: b.left + p.clientLeft + p.clientWidth, bottom: b.top + p.clientTop + p.clientHeight };
    break;
  }
  const reach = out.ring.offset + out.ring.width;
  if (out.clip) out.room = { left: r.left - out.clip.x, right: out.clip.right - r.right, top: r.top - out.clip.y, bottom: out.clip.bottom - r.bottom, reach };
  return out;
}

/* In the page: the open Feedback dialog, whether its main button has the focus, and the ring round what has the focus,
   with the nearest box that clips it. */
function readFeedback() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.querySelector('.cl-cover > .cl-dialog-box');
  const main = box && box.querySelector('.cl-dialog-content > .cl-feedback-actions > button.primary');
  if (!main || !box.querySelector('textarea')) return { open: false };
  const act = document.activeElement;
  const out = { open: true, onMain: act === main, words: (main.textContent || '').trim(), focusVisible: !!act && act.matches(':focus-visible'), inContent: !!main.closest('.cl-dialog-content') };
  if (act !== main) return out;
  const c = getComputedStyle(main), r = main.getBoundingClientRect();
  out.ring = { style: c.outlineStyle, width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset), color: rgba(c.outlineColor) };
  for (let p = main.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    out.clip = { what: String(p.className), x: b.left + p.clientLeft, y: b.top + p.clientTop, right: b.left + p.clientLeft + p.clientWidth, bottom: b.top + p.clientTop + p.clientHeight };
    break;
  }
  const reach = out.ring.offset + out.ring.width;
  if (out.clip) out.room = { left: r.left - out.clip.x, right: out.clip.right - r.right, top: r.top - out.clip.y, bottom: out.clip.bottom - r.bottom, reach };
  return out;
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A window size in page pixels as page.setViewportSize takes it: a zoomed-out window takes it in screen pixels. */
const dots = (v) => (PX > 1 ? Math.round(v / PX) : v);
/* Whether a pixel of the picture ([r, g, b]) is in colour `c`, each channel within 24 of it. */
const inRing = (p, c) => p.every((v, i) => Math.abs(v - c[i]) <= 24);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  /* Bypass permissions is listed in the mode menu only while this setting allows it. */
  const BYPASS = 'agentTower.chat.claude.allowDangerouslySkipPermissions';
  const bypassWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', BYPASS);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-bypass-ring.jsonl');
  let id = '';
  let sized = null;
  try {
    await k.setting(BYPASS, true);
    await k.standIn('Stand-in bypass ring', 'claude-bypass-ring', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:echo]'))), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.innerText.includes('Ready to switch.'))) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    const read = () => f.evaluate(readRing, BOX);
    /* Chooses Bypass permissions in the mode menu and waits for the question with an answer lit; null when it does not come. */
    const ask = async (name) => {
      await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
      const row = f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]');
      const listed = await until(async () => (await row.count()) > 0 || null, 5000, 200);
      if (!check(!!listed, `the mode menu lists Bypass permissions (${name})`, await f.evaluate(() => [...document.querySelectorAll('.mode-menu .mode-row')].map((r) => r.dataset.mode)))) {
        await page.keyboard.press('Escape');
        return null;
      }
      await row.first().click({ timeout: 5000 });
      const x = await until(async () => { const y = await read(); return y.open && y.title === 'Switch to bypass permissions?' && y.lit >= 0 ? y : null; }, 10000, 200);
      check(!!x, `choosing Bypass permissions asks Switch to bypass permissions? with an answer lit (${name})`, await read());
      return x;
    };
    /* The pixels of the window on the middle line of each side of the ring `x.ring` round answer `x.lit`, or round the
       element `at` finds. */
    const sides = async (x, at0 = null) => {
      const bb = await (at0 || f.locator(ANSWERS).nth(x.lit)).boundingBox();
      const img = pixels.decode(await page.screenshot());
      /* A zoomed-out window's picture has its screen pixels from its top left: a page pixel is 1 / PX of one. */
      const k = PX > 1 ? 1 / PX : 1;
      const pixel = (ix, iy) => { const i = (iy * img.width + ix) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      /* The pixel at page point (px, py); where the window is zoomed out, the one of it and its neighbours across the line
         (dx, dy) one screen pixel each way that is in the ring's colour, if one is, as a line one screen pixel wide falls
         on whichever of them the screen's rounding gives it. */
      const at = (px, py, dx, dy) => {
        const ix = Math.floor(px * k), iy = Math.floor(py * k);
        const all = PX > 1 ? [0, -1, 1].map((d) => pixel(ix + d * dx, iy + d * dy)) : [pixel(ix, iy)];
        return all.find((p) => inRing(p, x.ring.color)) || all[0];
      };
      const o = x.ring.offset, w = x.ring.width / 2;
      const midX = bb.x + bb.width / 2, midY = bb.y + bb.height / 2;
      return { left: at(bb.x - o - w, midY, 1, 0), right: at(bb.x + bb.width + o + w, midY, 1, 0), top: at(midX, bb.y - o - w, 0, 1), bottom: at(midX, bb.y + bb.height + o + w, 0, 1) };
    };
    const off = (s, colour) => Object.keys(s).filter((side) => !inRing(s[side], colour));
    /* Moves the focus down to the last answer with the arrow keys, each press waited for until it lights the next. */
    const toLast = async (x) => {
      let y = x;
      while (y && y.lit >= 0 && y.lit < y.n - 1) {
        const from = y.lit;
        await page.keyboard.press('ArrowDown');
        y = await until(async () => { const z = await read(); return z.open && z.lit > from ? z : null; }, 3000, 50);
      }
      return y;
    };
    const close = async () => {
      await pointerAway(page, f, until);
      await page.keyboard.press('Escape');
      await until(async () => !(await read()).open || null, 5000, 100);
    };
    const ringOk = (x, exp, name, which) => {
      const wide = exp.hc && x.focusVisible ? 2 : 1;
      check(x.ring.style === 'solid' && near(x.ring.width, wide) && near(x.ring.offset, 1) && same(x.ring.color, exp.accent) && x.ring.color[3] === 1,
        `${which} is ringed ${wide}px wide, 1px out, in the page's accent with nothing showing through it (${name})`, { ring: x.ring, accent: exp.accent, focusVisible: x.focusVisible });
    };

    let wide = null;
    for (const [name, idOf, kind, shown] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((y) => document.body.classList.contains(y) && (y.includes('high-contrast') || !document.body.classList.contains('vscode-high-contrast')), kind)) || null, 15000, 200);
      await pointerAway(page, f, until);
      const exp = await f.evaluate(expected, { kind, success: '#000' });
      const x = await ask(name);
      if (!x) continue;
      check(JSON.stringify(x.kids) === JSON.stringify(['cl-dialog-head', 'cl-dialog-content', 'cl-switch-choices']) && x.inContent === 0,
        `the answers follow the words in the box, not inside the part that scrolls (${name})`, { kids: x.kids, buttonsInContent: x.inContent });
      check(x.boxScroll === 'auto' && x.contentScroll === 'visible', `the box is what scrolls; its words do not scroll on their own (${name})`, { box: x.boxScroll, words: x.contentScroll });
      if (name === 'dark') wide = x.widths;
      ringOk(x, exp, name, `the answer lit as the dialog opens, "${x.answer.words}",`);
      check(!!x.clip && /\bcl-switch-box\b/.test(x.clip.what) && x.room.left + 0.5 >= x.room.reach && x.room.right + 0.5 >= x.room.reach,
        `its ring stands inside the box at its left and right, ${x.room ? `${x.room.left}px and ${x.room.right}px out of the answer for a ring reaching ${x.room.reach}px` : 'no box'} (${name})`, { clip: x.clip, room: x.room });
      const s1 = await sides(x);
      check(!off(s1, x.ring.color).length, `in the picture the ring is drawn on all four sides of the answer (${name})`, { sides: s1, ring: x.ring.color, missing: off(s1, x.ring.color) });

      const y = await toLast(x);
      if (check(!!y && y.lit === y.n - 1, `the arrow keys reach the last answer (${name})`, y || await read())) {
        ringOk(y, exp, name, `the last answer, "${y.answer.words}",`);
        check(!!y.room && y.room.bottom + 0.5 >= y.room.reach && y.room.left + 0.5 >= y.room.reach && y.room.right + 0.5 >= y.room.reach,
          `its ring stands inside the box under it too, ${y.room ? `${y.room.bottom}px under the answer` : 'no box'} (${name})`, { clip: y.clip, room: y.room });
        const s2 = await sides(y);
        check(!off(s2, y.ring.color).length, `in the picture the last answer's ring is drawn on all four sides (${name})`, { sides: s2, ring: y.ring.color, missing: off(s2, y.ring.color) });
        const look = { features: ['claude-bypass-ring'], part: EDITOR,
          expect: `A Claude Code chat tab in ${shown}, the page dimmed under the dialog "Switch to bypass permissions?": its sentence, then its answers one under another. The last answer, "Always start in bypass permissions when your settings ask for it", has the focus: it is filled as the main answer and a ${exp.hc ? '2px' : 'thin'} ring in the page's accent ${kind === 'vscode-high-contrast' ? '(orange)' : '(blue)'} stands a pixel outside it on all four sides, its left and right lines as whole as its top and bottom ones, with room between the ring and the dialog's edges. No answer's ring is cut off at its sides.` };
        if (name === 'dark') await shot('claude-bypass-ring-01-dark', look);
        else if (name === 'light') await shot('claude-bypass-ring-02-light', look);
        else if (name === 'high contrast') await shot('claude-bypass-ring-03-high-contrast', look);
        else await shot('claude-bypass-ring-04-high-contrast-light', look);
      }
      await close();
    }

    /* A view too low for the dialog: the box scrolls as a whole, and the last answer reached with the keys keeps its ring. */
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const exp = await f.evaluate(expected, { kind: 'vscode-dark', success: '#000' });
    const at = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
    sized = at;
    await page.setViewportSize({ width: dots(at[0]), height: dots(330) });
    await until(async () => near(await page.evaluate(() => window.innerHeight), 330) || null, 5000, 100);
    const x = await ask('low view');
    if (x) {
      check(x.scroll.height > x.scroll.client + 0.5, `in a window 330px high the dialog is taller than its box, which scrolls (${x.scroll.height}px in ${x.scroll.client}px)`, x.scroll);
      check(!!wide && x.widths.length === wide.length && x.widths.every((w, i) => near(w, wide[i])),
        'the answers are as wide as in a high window: the room for the scroll bar is kept either way', { low: x.widths, high: wide });
      const y = await toLast(x);
      if (check(!!y && y.lit === y.n - 1, 'the arrow keys reach the last answer (low view)', y || await read())) {
        check(y.scroll.top > 0, `the box scrolls to it (${y.scroll.top}px down)`, y.scroll);
        ringOk(y, exp, 'low view', 'the last answer');
        check(!!y.room && y.room.bottom + 0.5 >= y.room.reach && y.room.top >= 0,
          `it is scrolled to with its ring inside the box under it, ${y.room ? `${y.room.bottom}px under the answer` : 'no box'} (low view)`, { clip: y.clip, room: y.room, scroll: y.scroll });
        const s3 = await sides(y);
        check(!off(s3, y.ring.color).length, 'in the picture its ring is drawn on all four sides (low view)', { sides: s3, ring: y.ring.color, missing: off(s3, y.ring.color) });
        await shot('claude-bypass-ring-05-low-view', { features: ['claude-bypass-ring'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern in a window too low for the whole dialog "Switch to bypass permissions?": the dialog fills the height of the page and is scrolled down so that its sentence is partly or wholly above its top. At its right a thin scroll bar runs inside the dialog. The last answer has the focus, filled blue with a thin blue ring a pixel outside it on all four sides, and under the ring a strip of the dialog before its bottom edge. The ring is not cut off at the bottom or the sides.' });
      }
      await close();
    }
    await page.setViewportSize({ width: dots(sized[0]), height: dots(sized[1]) });
    await until(async () => near(await page.evaluate(() => window.innerHeight), sized[1]) || null, 5000, 100);
    sized = null;

    /* The Feedback dialog keeps its buttons in the part that scrolls, with room there for the ring of the one with the focus. */
    const readFb = () => f.evaluate(readFeedback);
    for (const [name, idOf, kind, shown] of [THEMES[0], THEMES[2]]) {
      await theme(idOf);
      await until(async () => (await f.evaluate((y) => document.body.classList.contains(y) && (y.includes('high-contrast') || !document.body.classList.contains('vscode-high-contrast')), kind)) || null, 15000, 200);
      await pointerAway(page, f, until);
      await f.fill('#input', '/feedback');
      await f.press('#input', 'Enter');
      const fb = await until(async () => {
        const y = await readFb();
        if (y.open) return y;
        if ((await f.evaluate(() => document.getElementById('input').value.trim())) === '/feedback') await f.press('#input', 'Enter');
        return null;
      }, 10000, 300);
      if (!check(!!fb, `/feedback opens the Feedback dialog (${name})`, await f.evaluate(() => document.body.innerText.slice(-300)))) continue;
      let y = fb;
      for (let i = 0; i < 4 && y && y.open && !y.onMain; i++) {
        await page.keyboard.press('Tab');
        y = await until(async () => { const z = await readFb(); return z.open && z.onMain ? z : null; }, 1500, 50) || await readFb();
      }
      if (check(!!y && y.onMain && y.inContent, `Tab reaches its main button, "${y && y.words}", which is in the part that scrolls (${name})`, y)) {
        check(y.ring.style === 'solid' && y.ring.width >= 1 && near(y.ring.offset, 1), `it is ringed 1px out (${name})`, y.ring);
        check(!!y.room && y.room.right + 0.5 >= y.room.reach && y.room.bottom + 0.5 >= y.room.reach,
          `its ring stands inside that part at its right and under it, ${y.room ? `${y.room.right}px and ${y.room.bottom}px out of the button for a ring reaching ${y.room.reach}px` : 'no box'} (${name})`, { clip: y.clip, room: y.room });
        const s4 = await sides(y, f.locator('.cl-cover > .cl-dialog-box .cl-feedback-actions > button.primary'));
        check(!off(s4, y.ring.color).length, `in the picture its ring is drawn on all four sides (${name})`, { sides: s4, ring: y.ring.color, missing: off(s4, y.ring.color) });
        if (name === 'high contrast') {
          await shot('claude-bypass-ring-06-feedback-high-contrast', { features: ['claude-bypass-ring'], part: EDITOR,
            expect: `A Claude Code chat tab in ${shown}, the page dimmed under the dialog "Feedback": a box to type in, a line about the report, and at the bottom right the buttons Cancel and the main one. The main button has the focus with an orange ring a pixel outside it, whole on all four sides: its right line and its bottom line are not cut off by the edge of the dialog's content.` });
        }
      }
      await page.keyboard.press('Escape');
      await until(async () => !(await readFb()).open || null, 5000, 100);
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    if (sized) await page.setViewportSize({ width: dots(sized[0]), height: dots(sized[1]) }).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await k.setting(BYPASS, bypassWas).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readRing };
