// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How big the lines of an edit's or a write's row are once its request is answered, as the Claude Code panel's new look
 * sizes them by the width of the row's box (chat/media/chat.css, .tool-diff.cc-row), for test/vscode/chat/run.js on the
 * stand-in claude program, with the turn of lib/claude-row-diff.js (helper/stand-in-turns/claude-row-diff.js): an Edit
 * allowed, a Write of a new file allowed, and a second Edit declined.
 *
 * In a box at least 448px wide, an allowed change's lines, in one column or side by side, are no smaller than the
 * editor's code, the declined one's no larger than the chat's words and no larger than the allowed ones; in a narrower
 * box, every change's lines are in one size, smaller than an allowed change's wide. The lines are even, set in from the
 * box's left and right, as much room over them as under them, with no space between one line and the next side by
 * side, a red or green line at either end filling that room.
 *
 * Then, the page still open, chat.editor.fontSize is set in the user's settings, as the Claude Code panel takes a size
 * the user chose for the chat's code (chat-fonts.js): at 16, every change's lines are 16px at once, in a narrow box and
 * a wide one, the declined one's too, in Dark Modern, Light Modern and Default High Contrast; at 14, the size VS Code
 * has for it off macOS, set by the user all the same, they are 14px, the declined one's too; with the setting gone they
 * are back at their sizes of before. The layout, the theme, the setting and the channel are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';
/* The width the Claude Code panel draws a change bigger from (its YL). */
const WIDE = 448;
/* The page this wide leaves a box narrower than that. */
const NARROW_PAGE = 420;

/* The sizes of the row whose change has a line with `has`, and the sizes the page's font size variables call for:
   { width, notApplied, coloured, split, rows: { size, line, top, bottom }, lines: [{ k, cell, size, line, height, left,
   right, top, bottom, first, last }], want: { editor, secondary, meta, wide } }: `size` and `line` the font size and
   the line height, `left`, `right`, `top` and `bottom` of a line the space around its words, `first` and `last`
   whether its top or bottom is the box's inside its edge (within one screen pixel where the window is zoomed out),
   `cell` whether it is a cell of a pair side by side; `want` the editor's size,
   12/13 and 0.85 of the chat's, and the bigger of the first two. Null when no row shows such a change. */
function readSizes(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(has)));
  if (!diff) return null;
  const px = (v) => parseFloat(v) || 0;
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = diff.getBoundingClientRect();
  /* The box draws its own edge, as the panel's new look does (media/claude-diff-edge.css): its lines start inside it. */
  const ds = getComputedStyle(diff);
  const inTop = box.top + px(ds.borderTopWidth);
  const inBottom = box.bottom - px(ds.borderBottomWidth);
  const onePx = 1 / window.devicePixelRatio;
  const by = onePx > 1 ? onePx : 0.5;
  const list = diff.querySelector('.diff-rows');
  const ls = getComputedStyle(list);
  const lines = [...list.querySelectorAll('.diff-row')].filter((r) => !r.classList.contains('d-none')).map((r) => {
    const s = getComputedStyle(r);
    const text = r.querySelector('.diff-text');
    const t = text ? getComputedStyle(text) : s;
    const b = r.getBoundingClientRect();
    /* A clear edge at a line's left, as a line added or removed has, is part of the room before its text. */
    const clear = s.borderLeftStyle !== 'none' && s.borderLeftColor === 'rgba(0, 0, 0, 0)' ? px(s.borderLeftWidth) : 0;
    return { k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx', cell: !!r.closest('.diff-split'),
      size: px(t.fontSize), line: px(t.lineHeight), height: r2(b.height), left: clear + px(s.paddingLeft), right: px(s.paddingRight), top: px(s.paddingTop), bottom: px(s.paddingBottom),
      first: Math.abs(b.top - inTop) <= by, last: Math.abs(b.bottom - inBottom) <= by };
  });
  const root = getComputedStyle(document.body);
  const editor = px(root.getPropertyValue('--vscode-editor-font-size')) || 12;
  const chat = px(root.getPropertyValue('--vscode-chat-font-size')) || 13;
  return { width: r2(box.width), notApplied: diff.classList.contains('not-applied'), coloured: diff.classList.contains('cc-row'), split: !!diff.querySelector('.diff-split'),
    rows: { size: px(ls.fontSize), line: px(ls.lineHeight), top: px(ls.paddingTop), bottom: px(ls.paddingBottom) }, lines,
    want: { editor, chat } };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
/* The size the user's chosen code size takes in the page's body (src/ui/chat-fonts.js CHOSEN). */
const chosenOf = () => getComputedStyle(document.body).getPropertyValue('--cc-chosen-code-size').trim();

/* The checks of one row's sizes `r`, its lines `size` pixels (the size its list has when `size` is null), named by
   `what` and `tag`: every line that size, on even lines, set in from both sides as far as the others, as much room over
   them as under them, no space between one line and the next. */
function sizedAs(check, r, size, what, tag) {
  if (!check(!!r, `${tag}: ${what}'s row is there`, r)) return;
  const want = size === null ? r.rows.size : size;
  check(want > 0 && near(r.rows.size, want) && r.lines.length > 0 && r.lines.every((l) => near(l.size, want)),
    `${tag}: ${what}'s lines are all ${size === null ? 'one size' : `${size}px`}`, { rows: r.rows, sizes: r.lines.map((l) => l.size), want: r.want });
  const even = (line) => line >= want * 1.15 && line <= want * 2;
  check(r.lines.every((l) => even(l.line) && near(l.line, r.rows.line)) && even(r.rows.line), `${tag}: each of ${what}'s lines is as high as the others, neither crowded nor loose`, r.lines.map((l) => l.line));
  const [l0] = r.lines;
  check(!!l0 && l0.left > 0 && l0.right > 0 && r.lines.every((l) => near(l.left, l0.left) && near(l.right, l0.right)),
    `${tag}: ${what}'s lines are set in from the left and from the right, each as far as the others`, r.lines.map((l) => [l.left, l.right]));
  check(r.rows.top > 0 && near(r.rows.top, r.rows.bottom), `${tag}: as much room above ${what}'s lines as below them`, r.rows);
  const inner = r.lines.filter((l) => !l.first && !l.last);
  check(inner.every((l) => near(l.top, 0) && near(l.bottom, 0)), `${tag}: no space between one of ${what}'s lines and the next`, inner.map((l) => [l.k, l.top, l.bottom]));
  /* A red or green line at the top or bottom fills the room there, its words kept as far in as the room is; so does each
     cell of the first and last pairs side by side. An unchanged line in one column leaves that room to the box. */
  const fills = (l) => l.cell || l.k === 'add' || l.k === 'del';
  const [head, tail] = [r.lines[0], r.lines[r.lines.length - 1]];
  check(!!head && !!tail && (fills(head) ? head.first && near(head.top, r.rows.top) : !head.first) && (fills(tail) ? tail.last && near(tail.bottom, r.rows.bottom) : !tail.last),
    `${tag}: a coloured line or a pair at either end of ${what} reaches the box's edge, its words in by the room there`, [head, tail].map((l) => l && { k: l.k, cell: l.cell, first: l.first, last: l.last, top: l.top, bottom: l.bottom, room: [r.rows.top, r.rows.bottom] }));
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { EDIT, WRITE, DENIED } = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const conv = await C.open(t, { channel: 'Stand-in sizes' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const sizesOf = (has) => f.evaluate(readSizes, has);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const codeSizeWas = await call('return vscode.workspace.getConfiguration().inspect("chat.editor.fontSize").globalValue;').catch(() => undefined);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;').catch(() => undefined);
  const rowsAll = () => Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(sizesOf));
  /* The three rows once each is `px` pixels (or each as `want` gives it), and the chosen size the body has. */
  const rowsAt = async (want) => (await until(async () => {
    const x = await rowsAll();
    return x.every((r, i) => r && near(r.rows.size, typeof want === 'function' ? want(r, i) : want)) ? { rows: x, chosen: await f.evaluate(chosenOf) } : null;
  }, 15000, 300)) || { rows: await rowsAll(), chosen: await f.evaluate(chosenOf) };
  try {
    await C.send(f, MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    await answer(e.request, 'allowOnce');
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await answer(w.request, 'allowOnce');
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'total.js?');
    if (!check(!!d, 'the second Edit, of total.js, asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });

    // DS1. The page as wide as the window: every box at least 448px wide.
    const wide = await until(async () => {
      const x = await Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(sizesOf));
      return x.every((r) => r && r.coloured && r.width >= WIDE) && x[2].notApplied ? x : null;
    }, 15000, 300) || await Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(sizesOf));
    const [edit, write, denied] = wide;
    check(wide.every((r) => r && r.coloured && r.width >= WIDE), `the three rows' boxes are at least ${WIDE}px wide`, wide.map((r) => r && { width: r.width, coloured: r.coloured }));
    const size = edit ? edit.rows.size : 0;
    check(!!edit && size >= edit.want.editor - tol(0.5) && size <= 1.5 * Math.max(edit.want.editor, edit.want.chat),
      "wide, an allowed change's lines are no smaller than the editor's code, and not large", edit && { size, want: edit.want });
    /* Side by side or in one column, as the width of its box has the Edit drawn: the same size either way. */
    sizedAs(check, edit, size, 'the Edit', 'wide');
    sizedAs(check, write, size, 'the Write', 'wide');
    check(!!write && !write.split && write.lines.length > 0, "wide: the Write's lines are in one column", write && { split: write.split, lines: write.lines.length });
    check(!!denied && denied.notApplied, 'the declined Edit is drawn not applied', denied && { notApplied: denied.notApplied });
    sizedAs(check, denied, null, 'the declined Edit', 'wide');
    check(!!denied && denied.rows.size >= denied.want.chat * 0.75 && denied.rows.size <= denied.want.chat + 0.05,
      "wide: the declined Edit's lines no larger than the chat's words and not tiny", denied && { size: denied.rows.size, chat: denied.want.chat });
    check(!!denied && !!edit && (denied.rows.size < edit.rows.size || near(edit.rows.size, denied.rows.size)),
      "wide: the declined Edit's lines are smaller than the allowed Edit's", { denied: denied && denied.rows.size, edit: edit && edit.rows.size });
    await f.evaluate(bringIn, 'function total(items) {');
    await pointerAway(page, f, until);
    await shot('diff-size-01-wide', { features: ['claude-diff-size'], part: C.EDITOR,
      expect: 'A Claude Code conversation as wide as the window. The Edit row of pyproject.toml, open, its change side by side or in one column, and the Write row of total.js, open, its lines in one column: the words of both in the same size as each other, the editor\'s size, as big as the code in an editor, the lines evenly spaced with no gap between one line and the next; a green first line reaching the top edge of its box. Further down, the declined Edit row of total.js, its two lines in smaller words than the rows above. Not: the Write\'s lines smaller than the Edit\'s, a strip of the box\'s own colour above a green first line, or a gap between one line of the Edit and the next.' });

    // DS2. The page about 420px wide: every box under 448px, every change's lines in one size, smaller than wide.
    const area = await page.evaluate(() => { const x = document.querySelector('#workbench\\.parts\\.editor'); return x ? x.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, NARROW_PAGE / area)) : 0.3;
    let narrow = null;
    for (let i = 0; i < 3 && !narrow; i++) {
      await layout(share);
      narrow = await until(async () => {
        const x = await Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(sizesOf));
        return x.every((r) => r && r.width < WIDE && near(r.rows.size, x[0].rows.size) && r.rows.size < size) ? x : null;
      }, 5000, 300);
      if (!narrow) {
        const pw = await f.evaluate(() => innerWidth);
        share = Math.min(0.8, Math.max(0.15, share * NARROW_PAGE / (pw || NARROW_PAGE)));
      }
    }
    narrow = narrow || await Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(sizesOf));
    check(narrow.every((r) => r && r.width < WIDE), `the three rows' boxes are under ${WIDE}px wide`, narrow.map((r) => r && r.width));
    const small = narrow[0] ? narrow[0].rows.size : 0;
    check(!!narrow[0] && small < size && small >= narrow[0].want.chat * 0.7, "narrow, every change's lines smaller than an allowed change's wide, and not tiny", { small, wide: size, chat: narrow[0] && narrow[0].want.chat });
    for (const [r, what] of [[narrow[0], 'the Edit'], [narrow[1], 'the Write'], [narrow[2], 'the declined Edit']]) sizedAs(check, r, small, what, 'narrow');
    await f.evaluate(bringIn, 'function total(items) {');
    await pointerAway(page, f, until);
    await shot('diff-size-02-narrow', { features: ['claude-diff-size'], part: C.EDITOR,
      expect: 'The same conversation in a narrow group on the left, an empty group on the right. The Edit row of pyproject.toml and the Write row of total.js, open, their words smaller than in the wide picture, both in the same small size, the long line of total.js wrapping; a green first line still reaching the top edge of its box. Not: the Edit\'s or the Write\'s words as big as in the wide picture, or one of the two rows bigger than the other.' });

    // DS3. chat.editor.fontSize set by the user while the page is open: every change's lines in that size, at any width.
    const before = { narrow: narrow.map((r) => r && r.rows.size) };
    await setting('chat.editor.fontSize', 16);
    const big = await rowsAt(16);
    check(big.chosen === '16px', 'with chat.editor.fontSize set to 16 the open page takes it as the size chosen for its code', { chosen: big.chosen });
    for (const [r, what] of [[big.rows[0], 'the Edit'], [big.rows[1], 'the Write'], [big.rows[2], 'the declined Edit']]) sizedAs(check, r, 16, what, 'narrow, 16 chosen');
    for (const [name, idOf, kind] of THEMES) {
      await setting('workbench.colorTheme', idOf);
      await until(async () => (await f.evaluate((cls) => document.body.classList.contains(cls), kind)) || null, 15000, 200);
      const x = await rowsAt(16);
      check(x.rows.every((r) => r && near(r.rows.size, 16)), `16 chosen, ${name}: every change's lines are 16px`, x.rows.map((r) => r && r.rows.size));
    }
    await setting('workbench.colorTheme', 'Default Dark Modern');
    await f.evaluate(bringIn, 'function total(items) {');
    await pointerAway(page, f, until);
    await shot('diff-size-03-chosen', { features: ['claude-diff-size'], part: C.EDITOR,
      expect: 'The same conversation in the narrow group, in Dark Modern, with VS Code\'s chat code size set to 16: the Edit row of pyproject.toml and the Write row of total.js, open, their words bigger than in the narrow picture before, as big as or bigger than the reply\'s words, the long line of total.js wrapping onto more lines. Not: the code as small as in the narrow picture before.' });
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
    const wideBig = await until(async () => { const x = await rowsAll(); return x.every((r) => r && r.width >= WIDE && near(r.rows.size, 16)) ? x : null; }, 15000, 300) || await rowsAll();
    check(wideBig.every((r) => r && r.width >= WIDE), `16 chosen: back as wide as the window, the boxes at least ${WIDE}px wide`, wideBig.map((r) => r && r.width));
    for (const [r, what] of [[wideBig[0], 'the Edit'], [wideBig[1], 'the Write'], [wideBig[2], 'the declined Edit']]) sizedAs(check, r, 16, what, 'wide, 16 chosen');
    await setting('chat.editor.fontSize', 14);
    const own = await rowsAt(14);
    check(own.chosen === '14px' && own.rows.every((r) => r && near(r.rows.size, 14)),
      'set by the user to 14, VS Code\'s own size for it off macOS, it is chosen all the same: every change\'s lines are 14px, the declined one\'s too', { chosen: own.chosen, sizes: own.rows.map((r) => r && r.rows.size) });
    await setting('chat.editor.fontSize', undefined);
    const was = wide.map((r) => (r ? r.rows.size : 0));
    const back = await rowsAt((r, i) => was[i]);
    check(back.chosen === '' && back.rows.every((r, i) => r && near(r.rows.size, was[i])),
      'with the setting gone, no size is chosen and the wide rows are at their sizes of before', { chosen: back.chosen, sizes: back.rows.map((r) => r && r.rows.size), before });
  } finally {
    await setting('chat.editor.fontSize', codeSizeWas).catch(() => {});
    await setting('workbench.colorTheme', themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readSizes };
