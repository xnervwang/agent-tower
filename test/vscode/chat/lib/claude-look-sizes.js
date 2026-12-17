// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three sizes and places of a Claude Code conversation's page, measured in the window as the Claude Code panel's new
 * look has them, for test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) of a channel
 * whose profile (helper/stand-in-profiles/claude-look-sizes.js) lists more models than the popup shows at once, each
 * with its line, the five efforts and Ultracode:
 *   the model popup        each model's row 43px high at the usual 13px, its name's lines 1em + 5px and its line's
 *                          the font and 2px; the popup 60% of the view high, at least 34em and at most 44em, within the
 *                          room over the box; the list, "Model" at its top in 12px and weight 500, scrolling in what
 *                          Effort and Ultracode under it leave, 62px at that size, the line over them set in by 12px;
 *                          its left edge on the model button's, 8px over the inside of the message box's edge, 29em
 *                          wide over a box 35em wide or more and as wide as a narrower one, floating over the
 *                          conversation with the bottom bar as high as before (lib/menu-float.js), under the panel's
 *                          menu shadow, "Model" and the models' lines in the menu's quiet ink, the lit row on the faint
 *                          fill with corners of 4px and 5px in, 5px from the list's scroll bar 9px wide, the list
 *                          fading out where it scrolls
 *   an MCP call's box      a turn (helper/stand-in-turns/claude-look-sizes.js) runs a Bash command and then the editor's
 *                          getDiagnostics: the problems' box in 12px, the command's in .85em, both in the editor's font
 *   the dialogs' places    Export session in the middle of the page, up and down, 426px wide, its title in 15px in
 *                          the strong ink, × 28px square in the dialog's quiet ink, its answers 28px high with corners of
 *                          6px, the page dimmed under it by the panel's scrim; Slash commands (/help) 600px wide, 43px
 *                          under its top in a view at least 600px high, 8px in a lower one
 *   Status                 its facts on lines 1.4 high, 6px apart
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
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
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
    })() : null, boxWidth: composer ? composer.getBoundingClientRect().width : null, width: menu.getBoundingClientRect().width,
    listLeft: list.getBoundingClientRect().left, listRight: list.getBoundingClientRect().right, shadow: cs.boxShadow,
    title: title ? rgba(getComputedStyle(title).color) : null, desc: plain ? rgba(getComputedStyle(plain).color) : null,
    lit: lit ? { left: lit.getBoundingClientRect().left, right: lit.getBoundingClientRect().right, bg: rgba(getComputedStyle(lit).backgroundColor), radius: getComputedStyle(lit).borderTopLeftRadius } : null };
  return { open: true, look, menu: box(menu), maxHeight: cs.maxHeight, em: parseFloat(cs.fontSize), view: window.innerHeight,
    title: tcs ? { size: tcs.fontSize, weight: tcs.fontWeight } : null,
    line: line ? { content: line.content, left: line.left, right: line.right, height: line.height, top: line.top, edge: getComputedStyle(effort).borderTopWidth } : null,
    list: box(list), scrolls: list.scrollHeight > list.clientHeight + 1, first: list.firstElementChild ? list.firstElementChild.className : '',
    rows, effort: shown(effort) ? box(effort).height : 0, switches: shown(switches) ? box(switches).height : 0,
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
  return { open: true, pageW: window.innerWidth, scrim: box.parentElement ? rgba(getComputedStyle(box.parentElement).backgroundColor) : null, closeInk: x ? rgba(getComputedStyle(x).color) : null,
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

    // LS1. An MCP call's box in 12px, a command's in .85em, both in the editor's font.
    const went = await k.send(f, log, '[turn:claude-look-sizes] look');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-look-sizes]'))), 'the message goes to the stand-in program', sentIn(log));
    const boxes = await until(async () => { const x = await f.evaluate(readBoxes); return x.diag && x.shell && x.status === 'idle' ? x : null; }, 60000, 500);
    const seen = boxes || await f.evaluate(readBoxes);
    if (check(!!boxes && boxes.diag.text.includes(LOOK.problem) && boxes.shell.text.includes(LOOK.output),
      'the turn draws the command\'s box and the editor\'s problems', seen)) {
      const want = Math.round(boxes.em * 12 / 13 * 100) / 100;
      check(/\bmcp-call\b/.test(boxes.diag.classes) && !/\bmcp-call\b/.test(boxes.shell.classes), 'the getDiagnostics row is marked an MCP call, the Bash row not',
        { diag: boxes.diag.classes, shell: boxes.shell.classes });
      check(Math.abs(parseFloat(boxes.diag.size) - want) < 0.05, `the problems' box is in ${want}px, 12px at the usual 13px, as the Claude Code panel's new look sizes an MCP call's box`, boxes.diag);
      check(Math.abs(parseFloat(boxes.shell.size) - boxes.em * 0.85) < 0.05, "the command's box stays in .85em, 11.05px at 13px", boxes.shell);
      check(boxes.diag.family === boxes.shell.family && boxes.diag.family !== boxes.page, "both in the editor's font, not the page's", { diag: boxes.diag.family, shell: boxes.shell.family, page: boxes.page });
    }
    await shot('claude-look-sizes-01-boxes', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'A Claude Code chat tab after one turn: the message "[turn:claude-look-sizes] look" in a blue band, the line "I will list the folder and read the editor\'s problems.", a Bash row open on "$ ls" and "README.md" in small grey monospace, then the row "Claude-vscode MCP · get diagnostics" open on a box listing "bad.ts" and under it "1:7 Error Type \'string\' is not assignable to type \'number\'. ts 2322", "Error" in red, its text in monospace visibly a little larger than the Bash box\'s, and the reply "One problem." No OUT label in the problems\' box, no red error card.' });

    // LS2. The model popup: rows 43px, the popup 60% of the view high, the list headed by "Model" scrolling in what is left.
    const shut = await f.evaluate(readFloat, 'modelMenu');
    await f.click('#model');
    const m = await until(async () => { const x = await f.evaluate(readModels); return x.open && x.rows.length === PROFILE.MODELS.length && x.switchNames.includes('Ultracode') ? x : null; }, 15000, 300);
    const got = m || await f.evaluate(readModels);
    if (check(!!m, `the model button opens the popup with the program's ${PROFILE.MODELS.length} models, Effort and Ultracode under them`, got)) {
      const em = m.em, view = m.view;
      const line = em + 5;
      const described = m.rows.filter((r) => r.described);
      check(described.length === m.rows.length && described.every((r) => Math.abs(r.height - (2 * (em / 2 - 1.5) + line + em + 2)) <= 0.5),
        `each model's row with its line under its name is ${2 * (em / 2 - 1.5) + line + em + 2}px high, 43px at 13px`, m.rows.map((r) => [r.name, r.height]));
      check(described.every((r) => parseFloat(r.nameLine) === line && parseFloat(r.descLine) === em + 2),
        `its name's lines ${line}px high and its line's ${em + 2}px`, m.rows.slice(0, 2));
      const max = Math.min(Math.max(34 * em, view * 0.6), 44 * em, Math.max(3 * em, view - 180));
      check(Math.abs(parseFloat(m.maxHeight) - max) <= 1 && Math.abs(m.menu.height - max) <= 1,
        `the popup is ${Math.round(max)}px high: min(max(34em, 60vh), 44em, the room over the box), as the panel's`, { maxHeight: m.maxHeight, height: m.menu.height, em, view });
      check(/\bmodel-menu-title\b/.test(m.first), '"Model" heads the list and scrolls with it', m.first);
      const titleSize = Math.round(em * 12 / 13 * 100) / 100;
      check(!!m.title && Math.abs(parseFloat(m.title.size) - titleSize) < 0.05 && m.title.weight === '500',
        `"Model" is in ${titleSize}px, 12px at 13px, and weight 500, as the panel's header over its list`, m.title);
      check(!!m.line && m.line.left === '12px' && m.line.right === '12px' && SP.near(parseFloat(m.line.height), 1, PX, 0.05) && m.line.top === '0px' && m.line.edge === '0px',
        'the line over Effort is 1px, set in by 12px at each end, with no line across the whole popup', m.line);
      const under = m.effort + m.switches;
      check(Math.abs(under - (2 * (line + 8) + 10)) <= 1, `Effort and Ultracode under the list are ${2 * (line + 8) + 10}px, 62px at 13px`, { effort: m.effort, switches: m.switches });
      check(m.scrolls && Math.abs(m.list.height - (m.menu.height - 2 - under)) <= 1,
        `the list scrolls in the rest: ${Math.round(m.menu.height - 2 - under)}px, 415px of 479px in a view 799px high`, { list: m.list, menu: m.menu, under });
      check(Math.abs(m.rows[0].nameTop - m.menu.top - (1 + 4 + (4 + line + 3) + (em / 2 - 1.5))) <= 1, 'Default\'s name 35px under the popup\'s top at 13px, as the panel\'s',
        { nameTop: m.rows[0].nameTop, menuTop: m.menu.top });
    }
    if (m) {
      /* The panel's inks for a menu, from the theme's colours (Dark Modern): its quiet ink a step lighter, the faint fill. */
      const want = await f.evaluate(inks, { ...EXPECT.dark, menuQuiet: 'oklab(from $QUIET calc(l + .03) a b)', fill: 'color-mix(in srgb, $P 8%, transparent)' });
      const L = m.look;
      check(L.pill !== null && Math.abs(L.left - L.pill) <= 0.5, 'the popup\'s left edge is on the model button\'s, as the panel puts its model menu', L);
      check(L.inner !== null && Math.abs(L.inner - L.bottom - 8) <= 0.5, 'and its foot 8px over the inside of the message box\'s edge, as the panel\'s popup stands over its box\'s padding box', L);
      checkFloat(check, shut, await f.evaluate(readFloat, 'modelMenu'), { name: 'the model popup', gap: 8, inside: true });
      /* 29em over a box 35em wide or more inside its 1px edges, the box's width under that. */
      const wide = L.boxWidth - 2 >= 35 * m.em;
      check(Math.abs(L.width - (wide ? 29 * m.em : L.boxWidth)) <= 0.5, `and ${wide ? '29em wide over a wide message box' : 'as wide as a narrow message box'}, as the panel's`, { width: L.width, box: L.boxWidth, em: m.em });
      check(L.shadow === 'rgba(0, 0, 0, 0.2) 0px 1px 3px 0px, rgba(0, 0, 0, 0.32) 0px 8px 24px 0px', 'under the panel\'s menu shadow', L.shadow);
      check(same(L.title, want.menuQuiet) && same(L.desc, want.menuQuiet), '"Model" and the lines under the names in the menu\'s quiet ink', { title: L.title, desc: L.desc, want: want.menuQuiet });
      check(!!L.lit && same(L.lit.bg, want.fill) && L.lit.radius === '4px' && Math.abs(L.lit.left - L.listLeft - 5) <= 0.5,
        'the lit row on the faint fill with corners of 4px, 5px in from the list\'s side', { lit: L.lit, listLeft: L.listLeft, want: want.fill });
      check(!!L.lit && m.scrolls && Math.abs(L.listRight - L.lit.right - (5 + 9)) <= 0.5,
        'and 5px from the list\'s scroll bar, which is 9px wide as the panel\'s', { lit: L.lit, listRight: L.listRight, scrolls: m.scrolls });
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
      check(/16px/.test(faded.middle) && /calc\(100% - /.test(faded.middle) && !/rgb\(0, 0, 0\) 16px/.test(faded.top),
        'the list fades out at its foot while there is more under it, and at its top too once it is scrolled, not at its top before', faded);
    }
    await shot('claude-look-sizes-02-models', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The model popup open over the left end of the message box, taller than half the page: at its top the small grey word "Model" in a slightly heavier weight than the rows, then rows "Default" with "Use the default model (currently Stand-in 1)" under it in smaller grey type and a check mark at the right, "Stand-in 1" with "Stand-in model number 1" under it, and so on, the rows evenly spaced with clear room between a line and the next row\'s name; a scroll bar at the list\'s right, the list cut off part way down (more rows below). Under the list a thin line that stops short of the popup\'s left and right edges, then "Effort (Medium)" with a slider of five dots at the right, then "Ultracode" with a switch, off. To the right of the popup the conversation stays in view behind it, the turn\'s rows and reply where they reach that height, not covered by a band of the page\'s ground.' });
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
        `its box stands in the middle of the page, up and down: its top at ${Math.round(mid)}px, as the Claude Code panel's (336px of a view 799px high)`, ex);
      check(SP.near(ex.w, 426, PX) && ex.pad === '16px 8px 16px 16px' && !!ex.words && SP.near(ex.words.w, 392, PX),
        'the box is 426px wide, 16px in from its left, top and foot and 8px from its right, its words 392px wide, as the panel\'s', { w: ex.w, pad: ex.pad, words: ex.words });
      const em = parseFloat(ex.words ? ex.words.size : '13');
      check(!!ex.head && Math.abs(parseFloat(ex.head.size) - (em + 2)) < 0.05 && Math.abs(parseFloat(ex.head.line) - (em + 2) * 1.5) < 0.05
        && ex.head.color === ex.strong && ex.head.color !== ex.words.color,
      `the title is in ${em + 2}px, its line ${(em + 2) * 1.5}px high, a step brighter than the words (15px and 22.5px at 13px)`, { head: ex.head, strong: ex.strong, words: ex.words && ex.words.color });
      check(!!ex.close && SP.near(ex.close.w, 28, PX, 0.05) && SP.near(ex.close.h, 28, PX, 0.05) && ex.close.radius === '6px' && SP.near(ex.right - SP.edge(1, PX) - 8 - ex.close.right, 0, PX),
        '× is 28px square with corners of 6px, 8px from the box\'s right edge', { close: ex.close, right: ex.right });
      check(ex.answers.length === 2 && ex.answers.every((b) => SP.near(b.h, 28, PX, 0.05) && b.radius === '6px' && b.pad === '5px 8px'),
        'Copy to clipboard and Save to file are 28px high, corners of 6px, 5px and 8px round their words', ex.answers);
    }
    if (ex) {
      const want = await f.evaluate(inks, { ...EXPECT.dark, dialogQuiet: 'oklab(from color-mix(in oklab, $P 86%, $RAISED) min(l, .76) a b / 1)' });
      check(same(ex.scrim, [0, 0, 0, 0.502]), 'the page under it dimmed by the panel\'s scrim, black at half strength', ex.scrim);
      check(same(ex.closeInk, want.dialogQuiet), '× in the dialog\'s quiet ink', { close: ex.closeInk, want: want.dialogQuiet });
    }
    await shot('claude-look-sizes-03-export', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Export session" with a close button at the right of the title, the line "Plain text, N characters", and the buttons "Copy to clipboard" (blue) and "Save to file". The title is a little brighter than the line under it, the close button sits in the top right corner close to the edge, and the two buttons have rounded corners and some room round their words. The dialog stands in the middle of the page from top to bottom, as much dimmed page above it as below it; it is not at the top of the page.' });
    await page.keyboard.press('Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);
    await f.fill('#input', '/help');
    await f.press('#input', 'Enter');
    const help = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.title === 'Slash commands' ? x : null; }, 15000);
    if (check(!!help, '/help opens the Slash commands dialog', help || await f.evaluate(readDialog))) {
      const top = help.view >= 600 ? 43 : 8;
      check(Math.abs(help.top - top) <= 1 && !/\bcl-export-cover\b|\bcl-switch-cover\b/.test(help.cover),
        `which stays near the top of the page, ${top}px under it in a view ${help.view}px high, as the panel holds a dialog with no answers at its foot (43px from 600px high, 8px under that)`, help);
      check(help.top + help.height <= help.view - 8 + 1, 'and ends at least 8px over the foot of the page', help);
      check(Math.abs(help.w - Math.min(600, help.pageW - 32)) <= 0.5, 'it is 600px wide as the panel\'s, or the page\'s width less 32px where that is less', { w: help.w, page: help.pageW });
    }
    await shot('claude-look-sizes-04-help', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Slash commands" with a close button at the right of the title and a box "Filter commands…" under it, an orange line "Unsupported: get_skills_dialog" (the stand-in program lists no skills), then a list of commands with their grey descriptions. The dialog stands near the top of the page, its top edge a little lower than the conversation\'s header line at the top of the tab (about 43px down), not in the middle of the page.' });
    await f.press('.cl-search', 'Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);

    // LS4. Status: its facts on lines 1.4 high, 6px apart, as the panel's.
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
      check(Math.abs(facts.line - facts.size * 1.4) <= 0.1 && gap !== null && Math.abs(gap - 6) <= 0.5,
        'Status\'s facts are on lines 1.4 high, 6px apart, as the panel\'s', { ...facts, gap });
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
