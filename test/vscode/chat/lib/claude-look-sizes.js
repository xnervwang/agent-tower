// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three sizes and places of a Claude Code conversation's page, measured in the window, for test/vscode/chat/run.js, on
 * the stand-in claude program (helper/claude-stand-in.js) of a channel whose profile
 * (helper/stand-in-profiles/claude-look-sizes.js) lists more models than the popup shows at once, each with its line,
 * the five efforts and Ultracode. Each is checked for being laid out cleanly rather than for the Claude Code panel's
 * pixels: nothing cut or over something else, parts that line up lined up, like gaps alike, and sizes in a wide range
 * of the words' size:
 *   the model popup        each model's row one height, holding its name's line and its own line under it, each line
 *                          spaced evenly; the popup inside the room over the box and many rows high there; the list,
 *                          "Model" at its top no larger than the rows' words and in weight 500, then Default's name,
 *                          scrolling in what Effort, Ultracode and Set as default for new conversations under it leave,
 *                          each holding its line, the line over Effort stopping short of both sides alike; its left
 *                          edge on the model button's, just over the
 *                          inside of the message box's edge, no wider than the box, floating over the conversation with
 *                          the bottom bar as high as before (lib/menu-float.js), with a shadow under it, "Model" and the
 *                          models' lines in the menu's quiet ink, the lit row on the faint fill with rounded corners, as
 *                          far in from the list's side as from its thin scroll bar, the list fading out where it scrolls
 *   an MCP call's box      a turn (helper/stand-in-turns/claude-look-sizes.js) runs a Bash command and then the editor's
 *                          getDiagnostics: the problems' box and the command's no larger than the page's words, both in
 *                          the editor's font
 *   the dialogs' places    Export session in the middle of the page, up and down, inside the page and as much room at
 *                          its top as at its foot, its title no smaller than its words in the strong ink, × a square
 *                          button level with the title, inside the box, in the dialog's quiet ink, its answers one height
 *                          on one line, evenly padded, the page dimmed under it by the panel's scrim; Slash commands
 *                          (/help) near the top of the page, in the middle from side to side, ending inside the page
 *   Status                 its facts on evenly spaced lines, close one under another
 * The channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { LOOK } = require('../helper/stand-in-turns/claude-look-sizes');
const PROFILE = require('../helper/stand-in-profiles/claude-look-sizes');
const { inks, EXPECT } = require('./claude-styleset');
const { readFloat, checkFloat } = require('./menu-float');
const SP = require('./screen-px');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

const EDITOR = '#workbench\\.parts\\.editor';

/* The model popup of the page as it lays it out: its box, its list and the rows in it, and the parts under the list. */
function readModels() {
  const menu = document.getElementById('modelMenu');
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, height: r.height }; };
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const cs = getComputedStyle(menu);
  const list = menu.querySelector('.model-list');
  const rows = [...list.querySelectorAll('.menu-item.model-row')].map((r) => {
    const name = r.querySelector('.menu-name'), desc = r.querySelector('.menu-desc');
    return { name: name ? name.textContent.trim() : '', described: r.classList.contains('described'), height: box(r).height,
      nameLine: name ? getComputedStyle(name).lineHeight : '', descLine: desc ? getComputedStyle(desc).lineHeight : '', nameTop: name ? box(name).top : 0 };
  });
  const effort = menu.querySelector('.model-effort-box'), switches = menu.querySelector('.model-switch-box');
  const newDefault = menu.querySelector('.model-new-default');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  /* The room a part under the list takes in the popup: its height and its margins. */
  const room = (e) => { const c = getComputedStyle(e); return box(e).height + (parseFloat(c.marginTop) || 0) + (parseFloat(c.marginBottom) || 0); };
  const title = list.querySelector('.model-menu-title');
  const tcs = title ? getComputedStyle(title) : null;
  const line = shown(effort) ? getComputedStyle(effort, '::before') : null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const pill = document.querySelector('#tools .model-pill'), composer = document.getElementById('composer');
  const lit = list.querySelector('.menu-item.model-row.active'), plain = list.querySelector('.menu-item.model-row:not(.active) .menu-desc');
  const look = { left: menu.getBoundingClientRect().left, bottom: menu.getBoundingClientRect().bottom, pill: pill ? pill.getBoundingClientRect().left : null,
    box: composer ? composer.getBoundingClientRect().top : null,
    inner: composer ? (() => {
      const r = composer.getBoundingClientRect(), c = getComputedStyle(composer), bb = parseFloat(c.borderBottomWidth) || 0;
      return r.bottom - bb - Math.max(r.height - (parseFloat(c.borderTopWidth) || 0) - bb, composer.clientHeight);
    })() : null, boxWidth: composer ? composer.getBoundingClientRect().width : null, boxRight: composer ? composer.getBoundingClientRect().right : null,
    width: menu.getBoundingClientRect().width,
    listLeft: list.getBoundingClientRect().left, listRight: list.getBoundingClientRect().right, bar: list.offsetWidth - list.clientWidth, shadow: cs.boxShadow,
    title: title ? rgba(getComputedStyle(title).color) : null, desc: plain ? rgba(getComputedStyle(plain).color) : null,
    lit: lit ? { left: lit.getBoundingClientRect().left, right: lit.getBoundingClientRect().right, h: lit.getBoundingClientRect().height,
      bg: rgba(getComputedStyle(lit).backgroundColor), radius: getComputedStyle(lit).borderTopLeftRadius } : null };
  return { open: true, look, menu: box(menu), maxHeight: cs.maxHeight, em: parseFloat(cs.fontSize), view: window.innerHeight,
    title: tcs ? { size: tcs.fontSize, weight: tcs.fontWeight, bottom: title.getBoundingClientRect().bottom } : null,
    line: line ? { content: line.content, left: line.left, right: line.right, height: line.height, top: line.top, edge: getComputedStyle(effort).borderTopWidth } : null,
    list: box(list), scrolls: list.scrollHeight > list.clientHeight + 1, first: list.firstElementChild ? list.firstElementChild.className : '',
    rows, effort: shown(effort) ? room(effort) : 0, switches: shown(switches) ? room(switches) : 0,
    newDefault: shown(newDefault) ? room(newDefault) : 0,
    switchNames: shown(switches) ? [...switches.querySelectorAll('.model-switch-name')].map((n) => n.textContent.trim()) : [] };
}

/* The boxes of the page's last Bash call and last getDiagnostics call: their text's size and font, and the row's
   classes. */
function readBoxes() {
  const of = (sel) => {
    const rows = [...document.querySelectorAll(sel)];
    const row = rows[rows.length - 1];
    const pre = row && row.querySelector('.tool-out pre');
    if (!pre || !pre.getClientRects().length) return null;
    const cs = getComputedStyle(pre);
    return { classes: row.className, size: cs.fontSize, family: cs.fontFamily, text: pre.textContent.replace(/\s+/g, ' ').trim() };
  };
  return { diag: of('.tool.diag-row'), shell: of('.tool.cc-shell'), page: getComputedStyle(document.body).fontFamily,
    em: parseFloat(getComputedStyle(document.body).fontSize), status: document.body.dataset.status || '' };
}

/* The dialog over the page, if one is open: its title, its box and the view's height. */
function readDialog() {
  const box = [...document.querySelectorAll('.cl-dialog-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return { open: false };
  const r = box.getBoundingClientRect();
  const title = box.querySelector('.cl-dialog-title');
  const cs = getComputedStyle(box);
  const part = (e) => { if (!e) return null; const q = e.getBoundingClientRect(), c = getComputedStyle(e);
    return { x: q.x, right: q.right, top: q.top, w: q.width, h: q.height, size: c.fontSize, line: c.lineHeight, color: c.color, radius: c.borderRadius, pad: c.padding }; };
  /* The strong ink as the page has it, to tell the title's colour by. */
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-strong)';
  document.body.append(probe);
  const strong = getComputedStyle(probe).color;
  probe.remove();
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const x = box.querySelector('.cl-dialog-head > .cl-icon-btn:last-child');
  return { open: true, pageW: window.innerWidth, em: parseFloat(getComputedStyle(document.body).fontSize), scrim: box.parentElement ? rgba(getComputedStyle(box.parentElement).backgroundColor) : null, closeInk: x ? rgba(getComputedStyle(x).color) : null,
    title: title ? title.textContent.trim() : '', top: r.top, height: r.height, view: window.innerHeight,
    cover: box.parentElement ? box.parentElement.className : '', x: r.x, w: r.width, right: r.right, pad: cs.padding, strong,
    head: part(title), close: part(box.querySelector('.cl-dialog-head > .cl-icon-btn:last-child')),
    words: part(box.querySelector('.cl-export-size, .cl-dialog-message')),
    answers: [...box.querySelectorAll('.cl-export-actions > button, .cl-switch-choices > button')].map(part) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-look-sizes.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in look', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    // LS1. An MCP call's box and a command's no larger than the page's words, both in the editor's font.
    const went = await k.send(f, log, '[turn:claude-look-sizes] look');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-look-sizes]'))), 'the message goes to the stand-in program', sentIn(log));
    const boxes = await until(async () => { const x = await f.evaluate(readBoxes); return x.diag && x.shell && x.status === 'idle' ? x : null; }, 60000, 500);
    const seen = boxes || await f.evaluate(readBoxes);
    if (check(!!boxes && boxes.diag.text.includes(LOOK.problem) && boxes.shell.text.includes(LOOK.output),
      'the turn draws the command\'s box and the editor\'s problems', seen)) {
      /* A box's words no larger than the page's and no smaller than three quarters of them. */
      const small = (v) => parseFloat(v) <= boxes.em && parseFloat(v) >= boxes.em * 0.75;
      check(/\bmcp-call\b/.test(boxes.diag.classes) && !/\bmcp-call\b/.test(boxes.shell.classes), 'the getDiagnostics row is marked an MCP call, the Bash row not',
        { diag: boxes.diag.classes, shell: boxes.shell.classes });
      check(small(boxes.diag.size), "the problems' box is in words no larger than the page's and not much smaller", { ...boxes.diag, em: boxes.em });
      check(small(boxes.shell.size), "the command's box too", { ...boxes.shell, em: boxes.em });
      check(boxes.diag.family === boxes.shell.family && boxes.diag.family !== boxes.page, "both in the editor's font, not the page's", { diag: boxes.diag.family, shell: boxes.shell.family, page: boxes.page });
    }
    await shot('claude-look-sizes-01-boxes', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'A Claude Code chat tab after one turn: the message "[turn:claude-look-sizes] look" in a band with a bar of Claude\'s orange down its left edge and a faint orange fill, the line "I will list the folder and read the editor\'s problems.", a Bash row open on "$ ls" and "README.md" in small grey monospace, then the row "Claude-vscode MCP · get diagnostics" open on a box listing "bad.ts" and under it "1:7 Error Type \'string\' is not assignable to type \'number\'. ts 2322", "Error" in red, its text in monospace visibly a little larger than the Bash box\'s, and the reply "One problem." No OUT label in the problems\' box, no red error card.' });

    // LS2. The model popup: rows of one height, the popup many rows high in the room over the box, the list headed by
    // "Model" scrolling in what is left.
    const shut = await f.evaluate(readFloat, 'modelMenu');
    await f.click('#model');
    const m = await until(async () => { const x = await f.evaluate(readModels); return x.open && x.rows.length === PROFILE.MODELS.length && x.switchNames.includes('Ultracode') ? x : null; }, 15000, 300);
    const got = m || await f.evaluate(readModels);
    if (check(!!m, `the model button opens the popup with the program's ${PROFILE.MODELS.length} models, Effort and Ultracode under them`, got)) {
      const em = m.em;
      const described = m.rows.filter((r) => r.described);
      /* Lines 1.1 to 1.8 times the words' size; a row holding its two lines, with no more than twice that size to spare. */
      const lineOk = (v) => parseFloat(v) >= em * 1.1 && parseFloat(v) <= em * 1.8;
      const two = described.length ? parseFloat(described[0].nameLine) + parseFloat(described[0].descLine) : 0;
      check(described.length === m.rows.length && described.every((r) => Math.abs(r.height - described[0].height) <= tol(0.5) && r.height >= two - tol(0.5) && r.height <= two + 2 * em),
        "each model's row with its line under its name is one height, holding both lines", m.rows.map((r) => [r.name, r.height]));
      check(described.every((r) => lineOk(r.nameLine) && lineOk(r.descLine)), "its name's lines and its line's evenly spaced", m.rows.slice(0, 2));
      /* Inside the page and over the message box, at least ten lines of the words high or the whole room there. */
      const room = m.look.box === null ? m.view : m.look.box;
      check(m.menu.top >= -tol(0.5) && m.menu.top + m.menu.height <= room + tol(0.5) && m.menu.height >= Math.min(10 * em, room) - tol(1),
        'the popup is inside the room over the message box and many rows high there', { top: m.menu.top, height: m.menu.height, room, em, view: m.view });
      check(/\bmodel-menu-title\b/.test(m.first), '"Model" heads the list and scrolls with it', m.first);
      check(!!m.title && parseFloat(m.title.size) <= em && parseFloat(m.title.size) >= em * 0.75 && m.title.weight === '500',
        '"Model" is in words no larger than the rows\' and weight 500, as the panel\'s header over its list', { ...m.title, em });
      /* The line a hairline stopping short of both sides alike, by more than none and no more than twice the words' size. */
      check(!!m.line && parseFloat(m.line.left) > 0 && parseFloat(m.line.left) <= 2 * em && m.line.left === m.line.right
        && SP.near(parseFloat(m.line.height), 1, PX, 0.05) && m.line.top === '0px' && m.line.edge === '0px',
        'the line over Effort is a hairline set in alike at each end, with no line across the whole popup', m.line);
      /* Under the list: Effort, Ultracode and, last, Set as default for new conversations. */
      const under = m.effort + m.switches + m.newDefault;
      const tall = (h) => h >= em * 1.1 && h <= em * 4;
      check(tall(m.effort) && tall(m.switches), 'Effort and Ultracode under the list each hold their line, with no more than a few lines\' room', { effort: m.effort, switches: m.switches, em });
      check(tall(m.newDefault), 'Set as default for new conversations, last in the popup, holds its line, with no more than a few lines\' room', { newDefault: m.newDefault, em });
      check(m.scrolls && Math.abs(m.list.height - (m.menu.height - 2 - under)) <= 1,
        `the list scrolls in the rest: ${Math.round(m.menu.height - 2 - under)}px`, { list: m.list, menu: m.menu, under });
      check(!!m.title && m.rows[0].nameTop >= m.title.bottom - tol(0.5) && m.rows[0].nameTop - m.title.bottom <= 2 * em, 'Default\'s name just under "Model", clear of it',
        { nameTop: m.rows[0].nameTop, title: m.title && m.title.bottom, menuTop: m.menu.top });
    }
    if (m) {
      /* The panel's inks for a menu, from the theme's colours (Dark Modern): its quiet ink a step lighter, the faint fill. */
      const want = await f.evaluate(inks, { ...EXPECT.dark, menuQuiet: 'oklab(from $QUIET calc(l + .03) a b)', fill: 'color-mix(in srgb, $P 8%, transparent)' });
      const L = m.look;
      check(L.pill !== null && Math.abs(L.left - L.pill) <= 0.5, 'the popup\'s left edge is on the model button\'s, as the panel puts its model menu', L);
      /* Its foot over the inside of the box's edge by no more than twice the words' size; the float's own check
         (lib/menu-float.js) then takes that gap as the one to keep. */
      const foot = L.inner === null ? null : L.inner - L.bottom;
      check(foot !== null && foot >= -tol(0.5) && foot <= 2 * m.em, 'and its foot just over the inside of the message box\'s edge, as the panel\'s popup stands over its box\'s padding box', { ...L, foot });
      checkFloat(check, shut, await f.evaluate(readFloat, 'modelMenu'), { name: 'the model popup', gap: foot === null ? NaN : Math.round(foot * 100) / 100, inside: true });
      /* No wider than the box and inside its right end; over a box wide enough, at least 20 of the words' size wide. */
      check(L.width <= L.boxWidth + tol(0.5) && L.left + L.width <= L.boxRight + tol(0.5) && L.width >= Math.min(L.boxWidth - 2, 20 * m.em) - tol(0.5),
        'and no wider than the message box, inside its right end', { width: L.width, left: L.left, box: L.boxWidth, boxRight: L.boxRight, em: m.em });
      check(!!L.shadow && L.shadow !== 'none', 'with a shadow under it', L.shadow);
      check(same(L.title, want.menuQuiet) && same(L.desc, want.menuQuiet), '"Model" and the lines under the names in the menu\'s quiet ink', { title: L.title, desc: L.desc, want: want.menuQuiet });
      /* As far in from the list's left side as from its scroll bar, within a pixel; the bar there and thin. */
      const inLeft = L.lit ? L.lit.left - L.listLeft : null, toBar = L.lit ? L.listRight - L.bar - L.lit.right : null;
      check(!!L.lit && same(L.lit.bg, want.fill) && parseFloat(L.lit.radius) > 0 && parseFloat(L.lit.radius) < L.lit.h / 2 && inLeft > 0,
        'the lit row on the faint fill with rounded corners, inside the list', { lit: L.lit, listLeft: L.listLeft, want: want.fill });
      check(!!L.lit && m.scrolls && Math.abs(inLeft - toBar) <= tol(1) && L.bar >= m.em / 4 && L.bar <= m.em,
        'and as far from the list\'s thin scroll bar as from its left side', { lit: L.lit, listRight: L.listRight, bar: L.bar, inLeft, toBar, scrolls: m.scrolls });
      const faded = await f.evaluate(async () => {
        const list = document.querySelector('#modelMenu .model-list');
        const was = list.scrollTop;
        list.scrollTop = 0;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const top = getComputedStyle(list).maskImage;
        list.scrollTop = Math.floor((list.scrollHeight - list.clientHeight) / 2);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const middle = getComputedStyle(list).maskImage;
        list.scrollTop = was;
        return { top, middle };
      });
      /* How far the fade reaches in at the top (the first opaque stop) and at the foot (calc(100% - …)) of a mask. */
      const fades = (v) => { const a = /rgb\(0, 0, 0\) (-?[\d.]+)px/.exec(v || ''), b = /calc\(100% - (-?[\d.]+)px\)/.exec(v || '');
        return { top: a ? parseFloat(a[1]) : 0, foot: b ? parseFloat(b[1]) : 0 }; };
      const fm = fades(faded.middle), ft = fades(faded.top);
      check(fm.top > 0 && fm.foot > 0 && ft.top === 0 && ft.foot > 0 && fm.foot <= 3 * m.em,
        'the list fades out at its foot while there is more under it, and at its top too once it is scrolled, not at its top before', { ...faded, middle: fm, top: ft });
    }
    await shot('claude-look-sizes-02-models', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The model popup open over the left end of the message box, taller than half the page: at its top the small grey word "Model" in a slightly heavier weight than the rows, then rows "Default" with "Use the default model (currently Stand-in 1)" under it in smaller grey type and a check mark at the right, "Stand-in 1" with "Stand-in model number 1" under it, and so on, the rows evenly spaced with clear room between a line and the next row\'s name; a scroll bar at the list\'s right, the list cut off part way down (more rows below). Under the list a thin line that stops short of the popup\'s left and right edges, then "Effort (Medium)" with a slider of five dots at the right, then "Ultracode" with a switch, off, and last, under a thin line, "Set as default for new conversations". To the right of the popup the conversation stays in view behind it, the turn\'s rows and reply where they reach that height, not covered by a band of the page\'s ground.' });
    await f.press('#modelMenu', 'Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readModels)).open || null, 5000);

    // LS3. Export session in the middle of the page; Slash commands near its top.
    await k.menuFor(f, '/', (x) => x.open && x.sections.some((s) => s.rows.some((r) => r.name === 'Export session')), 10000);
    await f.locator('#menu .menu-item', { hasText: 'Export session' }).first().click({ timeout: 5000 });
    const ex = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.title === 'Export session' ? x : null; }, 10000);
    const exSeen = ex || await f.evaluate(readDialog);
    if (check(!!ex, 'Export session in the command menu opens its dialog', exSeen)) {
      const mid = (ex.view - ex.height) / 2;
      check(Math.abs(ex.top - mid) <= 1 && /\bcl-export-cover\b/.test(ex.cover),
        `its box stands in the middle of the page, up and down: its top at ${Math.round(mid)}px`, ex);
      const em = parseFloat(ex.words ? ex.words.size : String(ex.em));
      const pad = ex.pad.split(' ').map(parseFloat);
      const [pt, pr, pb, pl] = pad.length === 4 ? pad : pad.length === 2 ? [pad[0], pad[1], pad[0], pad[1]] : [pad[0], pad[0], pad[0], pad[0]];
      /* Inside the page, 20 to 45 of the words' size wide; as much room at its top as at its foot, some at each side; its
         words inside it. */
      check(ex.x >= 0 && ex.right <= ex.pageW && ex.w >= 20 * em && ex.w <= 45 * em && SP.near(pt, pb, PX) && pl > 0 && pr > 0
        && !!ex.words && ex.words.x >= ex.x && ex.words.right <= ex.right,
        'the box is inside the page, as much room at its top as at its foot, its words inside it', { w: ex.w, x: ex.x, right: ex.right, page: ex.pageW, pad: ex.pad, words: ex.words, em });
      const hs = ex.head ? parseFloat(ex.head.size) : 0;
      check(!!ex.head && hs >= em && hs <= em * 1.5 && parseFloat(ex.head.line) >= hs * 1.2 && parseFloat(ex.head.line) <= hs * 1.8
        && ex.head.color === ex.strong && ex.head.color !== ex.words.color,
      'the title in words no smaller than the box\'s and not much larger, on an evenly spaced line, a step brighter than the words', { head: ex.head, strong: ex.strong, words: ex.words && ex.words.color });
      /* A square 1.4 to 2.6 times the words' size, rounded less than half of it, inside the box, level with the title. */
      const sq = (b) => SP.near(b.w, b.h, PX) && b.h >= em * 1.4 && b.h <= em * 2.6 && parseFloat(b.radius) > 0 && parseFloat(b.radius) < b.h / 2;
      check(!!ex.close && sq(ex.close) && ex.close.right <= ex.right - SP.edge(1, PX) + tol(0.5) && !!ex.head && Math.abs((ex.close.top + ex.close.h / 2) - (ex.head.top + ex.head.h / 2)) <= tol(2),
        '× is a square button with rounded corners inside the box\'s right edge, level with the title', { close: ex.close, right: ex.right, head: ex.head });
      /* One height, on one line, clear of each other, as much room over and under their words and at each side. */
      const a = ex.answers;
      const evenPad = (b) => { const p = b.pad.split(' ').map(parseFloat); return p.length <= 2 || (SP.near(p[0], p[2], PX) && SP.near(p[1], p[3], PX)); };
      check(a.length === 2 && a.every((b) => SP.near(b.h, a[0].h, PX) && SP.near(b.top, a[0].top, PX) && b.h >= em * 1.4 && b.h <= em * 2.6 && parseFloat(b.radius) > 0
        && parseFloat(b.radius) < b.h / 2 && evenPad(b)) && a[0].right <= a[1].x + tol(0.5),
        'Copy to clipboard and Save to file are one height on one line, clear of each other, with rounded corners and even room round their words', ex.answers);
    }
    if (ex) {
      const want = await f.evaluate(inks, { ...EXPECT.dark, dialogQuiet: 'oklab(from color-mix(in oklab, $P 86%, $RAISED) min(l, .76) a b / 1)' });
      check(same(ex.scrim, [0, 0, 0, 0.502]), 'the page under it dimmed by the panel\'s scrim, black at half strength', ex.scrim);
      check(same(ex.closeInk, want.dialogQuiet), '× in the dialog\'s quiet ink', { close: ex.closeInk, want: want.dialogQuiet });
    }
    await shot('claude-look-sizes-03-export', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Export session" with a close button at the right of the title, the line "Plain text, N characters", and the buttons "Copy to clipboard" (filled in Claude\'s deeper orange) and "Save to file". The title is a little brighter than the line under it, the close button sits in the top right corner close to the edge, and the two buttons have rounded corners and some room round their words. The dialog stands in the middle of the page from top to bottom, as much dimmed page above it as below it; it is not at the top of the page.' });
    await page.keyboard.press('Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);
    await f.fill('#input', '/help');
    await f.press('#input', 'Enter');
    const help = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.title === 'Slash commands' ? x : null; }, 15000);
    if (check(!!help, '/help opens the Slash commands dialog', help || await f.evaluate(readDialog))) {
      /* Near the top: in the top quarter of the page, as the panel holds a dialog with no answers at its foot. */
      check(help.top >= 0 && help.top <= help.view / 4 && !/\bcl-export-cover\b|\bcl-switch-cover\b/.test(help.cover),
        `which stays near the top of the page, ${Math.round(help.top)}px under it in a view ${help.view}px high`, help);
      check(help.top + help.height <= help.view + tol(0.5), 'and ends inside the page', help);
      /* In the middle from side to side, inside the page, and wide enough for its list: 30 of the words' size, or most of
         a narrower page. */
      check(help.x >= 0 && help.right <= help.pageW && Math.abs(help.x - (help.pageW - help.right)) <= tol(1) && help.w >= Math.min(30 * help.em, help.pageW * 0.8),
        'it is in the middle of the page from side to side, inside it', { w: help.w, x: help.x, right: help.right, page: help.pageW, em: help.em });
    }
    await shot('claude-look-sizes-04-help', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Slash commands" with a close button at the right of the title and a box "Filter commands…" under it, an orange line "Unsupported: get_skills_dialog" (the stand-in program lists no skills), then a list of commands with their grey descriptions. The dialog stands near the top of the page, its top edge a little lower than the conversation\'s header line at the top of the tab, not in the middle of the page.' });
    await f.press('.cl-search', 'Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);

    // LS4. Status: its facts on evenly spaced lines, close one under another.
    await f.fill('#input', '/status');
    await f.press('#input', 'Enter');
    const facts = await until(() => f.evaluate(() => {
      const box = document.querySelector('.cl-cover .cl-dialog-box.cl-status-box');
      const dts = box ? [...box.querySelectorAll('.cl-rows > dt')].filter((e) => e.getClientRects().length > 0) : [];
      if (dts.length < 2) return null;
      const c = getComputedStyle(dts[0]);
      return { size: parseFloat(c.fontSize), line: parseFloat(c.lineHeight), rows: dts.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, h: r.height }; }) };
    }), 15000);
    if (check(!!facts, '/status opens the Status dialog with its facts', facts || await f.evaluate(readDialog))) {
      /* Two facts one after the other, the first on a single line. */
      const i = facts.rows.findIndex((r, k) => k + 1 < facts.rows.length && Math.abs(r.h - facts.line) <= 0.5);
      const gap = i >= 0 ? facts.rows[i + 1].top - facts.rows[i].top - facts.rows[i].h : null;
      check(facts.line >= facts.size * 1.2 && facts.line <= facts.size * 1.8 && gap !== null && gap >= -tol(0.5) && gap <= facts.size,
        'Status\'s facts are on evenly spaced lines, clear of one another and close', { ...facts, gap });
    }
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);
    await f.fill('#input', '');
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readModels, readBoxes, readDialog };
