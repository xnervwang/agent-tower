// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box of an edit's or a write's change on its call row opens that change as the Claude Code panel's new look has
 * its box do, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-long-lines.js
 * and claude-row-folds.js; chat/media/claude-diff-fold.js opens, claude-line-cut.css, the wiring in chat/media/chat.js):
 *   OB1 a page 393px wide, dark   the Edit's box in the tab order, "Press Enter to open the diff." its description, the
 *       pointer a hand over it and its lines; the new file's box "Press Enter to open the full text in an editor tab";
 *       the row's own Open diff out of the tab order; a click on a line opens the change in a diff; a drag of 10px
 *       across a line selects and opens nothing, one of 3px opens it; a click while a selection ends in the box opens
 *       nothing; Tab reaches the box from the element before it, with the focus ring 1px inside it 2px in, in the
 *       accent, and the row's Open diff shown; Enter and Space on it open the change; Tab from the element before the
 *       Edit's row reaches its file's name, a link with the accent's ring on its own edge, then its count, the row's
 *       button, then the box, never the head, and Shift+Tab goes back the same way; Enter on the name opens the file and
 *       leaves the row as it was; a click on the new file's line opens its text in an editor tab.
 *   OB2 a page 300px wide, dark   the long lines cut, under them Show more and "Open diff", words hidden from a screen
 *       reader and out of the tab order, in the quiet ink; with the box focused from the keyboard they take the read
 *       ink and the row's Open diff stays hidden; the next Tab goes to Show more; a click on those words opens the
 *       change, one on Show more does not.
 *   OB3 light and high contrast   the ring in the theme's accent, 2px wide in high contrast; there the box's edge dashed
 *       in the accent under the pointer.
 *   OB4 a request that waits   while its card is open the Edit's box takes no focus and says nothing of opening; with the
 *       card folded to its title it takes the focus and says what Enter does, as the panel's does then (its dialog is
 *       lib/claude-diff-preview.js); once allowed it does too.
 * Colours are compared as the page resolves its variables, lengths within half a pixel. The theme, the layout and the
 * tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const C = require('./t2-cards');
const { LONG, BEFORE, DONE } = require('../helper/stand-in-turns/claude-long-lines');
const { widthTo } = require('./editor-room');

const WIDE = 393;
/* Narrow enough that the Edit's box is under CUT_BOX wide, so that it cuts the Edit's 126-character lines, whatever the
   page's margins and its scroll bar: macOS draws an overlay one that takes no room, and its window, zoomed out, makes a
   page asked to be 320px wide 321px, its box 267px, whose lines then fill 5 rows and are not cut. */
const NARROW = 300;
/* The widest box whose lines the page cuts at the size it draws them at with VS Code's own sizes: 126 characters over
   more than 5 rows (claude-line-cut.js LONG, claude-diff-fold.js perLine). */
const CUT_BOX = 264;
const NEAR = 0.5;
let PX = 1;
const near = (a, b, d = NEAR) => SP.near(a, b, PX, d);
const EDIT_HINT = 'Press Enter to open the diff.';
const TEXT_HINT = 'Press Enter to open the full text in an editor tab';
const FOLDS = 'Stand-in open box';

/* In the page: the call row box whose change has `has` in it, marked `mark`: whether and how it opens, its focus, its
   ring, its edge, the words and buttons under its lines, the row's own Open diff, and the inks the
   page resolves. Null while there is no such box shown. */
function readBox({ has, mark }) {
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testOpenBox = mark;
  const tool = box.closest('.tool');
  const head = tool.querySelector(':scope > .tool-head > .tool-open-diff');
  const foot = box.querySelector(':scope > .diff-foot');
  const words = foot && foot.querySelector(':scope > .diff-foot-open');
  const ink = (expr) => { const p = document.createElement('span'); p.style.color = expr; box.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  const s = getComputedStyle(box);
  const text = box.querySelector('.diff-text');
  const hs = head && getComputedStyle(head);
  return {
    tabindex: box.getAttribute('tabindex'), hint: box.getAttribute('aria-description'), cursor: s.cursor, textCursor: text ? getComputedStyle(text).cursor : null,
    focused: document.activeElement === box, ring: box.matches(':focus-visible') ? { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: parseFloat(s.outlineOffset) } : null,
    edge: { style: s.borderTopStyle, color: s.borderTopColor }, hovered: box.matches(':hover'),
    head: head ? { hidden: head.hidden, tabIndex: head.tabIndex, display: hs.display, opacity: hs.opacity } : null,
    buttons: foot ? [...foot.querySelectorAll(':scope > button')].map((x) => x.textContent.trim()) : [],
    words: words ? { text: words.textContent, tag: words.tagName, hidden: words.getAttribute('aria-hidden'), tabIndex: words.tabIndex, color: getComputedStyle(words).color } : null,
    accent: ink('var(--at-accent)'), primary: ink('var(--cc-primary)'), quiet: ink('var(--cc-quiet)'),
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
  };
}

/* Counts what the box marked `mark` runs: a click of its row's own Open diff, which is what the box does. */
function countRuns(mark) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const head = box && box.closest('.tool').querySelector(':scope > .tool-head > .tool-open-diff');
  if (!head) return false;
  window.__openBoxRuns = window.__openBoxRuns || {};
  window.__openBoxRuns[mark] = 0;
  if (!head.dataset.testCounted) {
    head.dataset.testCounted = '1';
    head.addEventListener('click', () => { window.__openBoxRuns[mark]++; }, true);
  }
  return true;
}
const runsOf = (mark) => (window.__openBoxRuns || {})[mark] || 0;

/* The focus on the last element before the box marked `mark` that takes it from Tab. What that element is. */
function focusBefore(mark) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const all = [...document.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]')]
    .filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length > 0 && e !== box && !box.contains(e) && (e.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING));
  const prev = all.pop();
  if (!prev) return null;
  prev.focus();
  return document.activeElement === prev ? `${prev.tagName.toLowerCase()}.${prev.className}` : null;
}
/* The focus on the last element before the row of the box marked `mark`, outside that row, that takes it: the nearest
   one Tab could reach that a script's focus() also gives it to, one hidden from the pointer and the keys passed over.
   What that element is, null when there is none. */
function focusBeforeRow(mark) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const row = box && box.closest('.tool');
  if (!row) return null;
  const all = [...document.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]')]
    .filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'
      && !row.contains(e) && (e.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING));
  for (let prev = all.pop(); prev; prev = all.pop()) {
    prev.focus();
    if (document.activeElement === prev) return `${prev.tagName.toLowerCase()}.${prev.className}`;
  }
  return null;
}
/* Which part of the row of the box marked `mark` has the focus (its head, its file's name, its count, the box, another
   element of the row, or 'out'), its role, name and aria-expanded, the ring it has as the page resolves it, the
   accent, the head's role, tab index attribute and aria-expanded, and whether the row is open. */
function stopIn(mark) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const row = box && box.closest('.tool');
  const a = document.activeElement;
  if (!row || !a) return null;
  const head = row.querySelector(':scope > .tool-head');
  const at = a === head ? 'head' : a === box ? 'box' : a === head.querySelector('.tool-summary') ? 'name'
    : a === head.querySelector(':scope > .tool-state') ? 'count' : row.contains(a) ? `in row: ${a.className}` : 'out';
  const s = getComputedStyle(a);
  const p = document.createElement('span');
  p.style.color = 'var(--at-accent)';
  row.appendChild(p);
  const accent = getComputedStyle(p).color;
  p.remove();
  return {
    at, role: a.getAttribute('role'), label: a.getAttribute('aria-label'), expanded: a.getAttribute('aria-expanded'), open: row.classList.contains('open'),
    ring: a.matches(':focus-visible') ? { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: parseFloat(s.outlineOffset), radius: parseFloat(s.borderTopLeftRadius), line: s.textDecorationLine } : null,
    accent, head: { role: head.getAttribute('role'), tabindex: head.getAttribute('tabindex'), expanded: head.getAttribute('aria-expanded') },
  };
}
/* In the page, for a failure's evidence: what the box marked `mark` is drawn at (the page's and the box's widths, its
   lines' size, the added line's characters and rows) and whether the page draws frames, as the box's following of its
   width waits for one (claude-diff-fold.js redraw). */
async function cutState(mark) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const line = box && box.querySelector('.diff-row.d-add > .diff-text');
  const s = line && getComputedStyle(line);
  let frames = 0;
  const t0 = performance.now();
  await new Promise((done) => { const tick = () => { frames++; if (performance.now() - t0 < 500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(done, 700); });
  return { page: innerWidth, box: box ? box.clientWidth : null, font: s ? s.fontSize : null, family: s ? s.fontFamily.slice(0, 60) : null,
    chars: line ? line.textContent.length : null, rows: line && s ? Math.round(line.getBoundingClientRect().height / (parseFloat(s.lineHeight) || 1)) : null,
    frames, visible: document.visibilityState, focused: document.hasFocus() };
}
/* What has the focus: the box marked `mark`, a button of its (by its words), or something else. */
function focusIs(mark) {
  const a = document.activeElement;
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  if (!a || !box) return null;
  if (a === box) return 'box';
  if (box.contains(a)) return `in box: ${a.textContent.trim()}`;
  return `${a.tagName.toLowerCase()}.${a.className}`;
}
/* A press and a click on the added line's text in the box marked `mark`, at one place, with 4 of its characters
   selected between them when `selected`. What was selected at the click. */
function pressAndClick({ mark, selected }) {
  const box = document.querySelector(`[data-test-open-box="${mark}"]`);
  const line = box.querySelector('.diff-row.d-add > .diff-text');
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let node = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.length > 8) { node = n; break; }
  const el = node.parentElement;
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: r.left + 5, clientY: r.top + 4 };
  getSelection().removeAllRanges();
  el.dispatchEvent(new MouseEvent('mousedown', at));
  if (selected) { const range = document.createRange(); range.setStart(node, 0); range.setEnd(node, 4); getSelection().addRange(range); }
  const was = String(getSelection());
  el.dispatchEvent(new MouseEvent('mouseup', at));
  el.dispatchEvent(new MouseEvent('click', at));
  getSelection().removeAllRanges();
  return was;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const file = path.join(folder, LONG.edit);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BEFORE);
  fs.rmSync(path.join(folder, LONG.write), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const c = await common.open(t, 'open-box');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const diffTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.path.endsWith(arg)).length;', `/edit-after/${path.basename(LONG.edit)}`);
  const closeDiffs = () => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.path.endsWith(arg))); return true;', `/edit-after/${path.basename(LONG.edit)}`).catch(() => {});
  const textTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label.startsWith(arg)).length;', `Write ${path.basename(LONG.write)}`);
  /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
     once the layout under the page is done (lib/editor-room.js). */
  const sizeTo = async (px) => {
    const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
    await c.again(5000);
    return sized.width;
  };
  const boxOf = (has, mark) => c.f.evaluate(readBox, { has, mark });
  const boxIn = async (has, mark, want, ms = 20000) => (await until(async () => { const v = await boxOf(has, mark); return v && want(v) ? v : null; }, ms, 100)) || boxOf(has, mark);
  const runs = (mark) => c.f.evaluate(runsOf, mark);
  /* The page's point of the middle of element `sel` in the page, or of `dx` px into it, as the window's mouse has it. */
  const pointOf = async (sel, dx = null) => {
    const fe = await c.f.frameElement();
    const fb = await fe.boundingBox();
    const r = await c.f.evaluate(([s, x]) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + (x === null ? b.width / 2 : x), y: b.top + Math.min(b.height / 2, 8) }; }, [sel, dx]);
    return r ? { x: fb.x + r.x, y: fb.y + r.y } : null;
  };
  const drag = async (sel, px) => {
    const p = await pointOf(sel, 40);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + px, p.y, { steps: 3 });
    await page.mouse.up();
  };
  /* Tab from the element before the box: what then has the focus. */
  const tabTo = async (mark) => {
    await c.f.locator('#input').click().catch(() => {});
    const was = await c.f.evaluate(focusBefore, mark);
    if (!was) return null;
    await page.keyboard.press('Tab');
    return c.f.evaluate(focusIs, mark);
  };
  const away = async () => {
    await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
    await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-diff:hover')), 5000, 50);
  };
  const EDIT = '[data-test-open-box="edit"]';
  let width = WIDE;
  /* Back on the page once a diff it opened is closed, VS Code closing the group it opened in: the page found and sized
     again, the boxes marked again and what the Edit's box runs counted from 0. */
  const back = async () => {
    await closeDiffs();
    await c.again(10000);
    await sizeTo(width);
    await boxIn('def report', 'write', (x) => x.tabindex === '0');
    const v = await boxIn('SUMMARY', 'edit', (x) => x.tabindex === '0');
    await c.f.evaluate(countRuns, 'edit');
    return v;
  };
  try {
    let got = await sizeTo(WIDE);
    check(Math.abs(got - WIDE) <= 2, `the chat's page is about ${WIDE} pixels wide`, got);
    await c.send('[turn:claude-long-lines]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows whose boxes open their change');

    // OB1. 393px: the boxes open their change on a click, Enter and Space, not on a drag or a click ending a selection.
    let e = await boxIn('SUMMARY', 'edit', (x) => x.tabindex === '0');
    check(!!e && e.tabindex === '0' && e.hint === EDIT_HINT, `the Edit's box is in the tab order, described "${EDIT_HINT}"`, e && { tabindex: e.tabindex, hint: e.hint });
    check(!!e && e.cursor === 'pointer' && e.textCursor === 'pointer', 'the pointer is a hand over the box and over its lines', e && { box: e.cursor, text: e.textCursor });
    check(!!e && !!e.head && !e.head.hidden && e.head.tabIndex === -1, 'the row\'s own Open diff is out of the tab order', e && e.head);
    check(!!e && e.buttons.length === 0 && !e.words, 'the lines shown whole: nothing under them', e && { buttons: e.buttons, words: e.words });
    const w = await boxIn('def report', 'write', (x) => x.tabindex === '0');
    check(!!w && w.tabindex === '0' && w.hint === TEXT_HINT, `the new file's box is in the tab order, described "${TEXT_HINT}"`, w && { tabindex: w.tabindex, hint: w.hint });
    check(await c.f.evaluate(countRuns, 'edit'), 'the row\'s own Open diff is there to count what the box runs', null);

    await closeDiffs();
    let n = await diffTabs();
    await c.f.locator(`${EDIT} .diff-row.d-add > .diff-text`).first().click({ position: { x: 40, y: 6 } });
    let opened = await until(async () => ((await diffTabs()) > n ? true : null), 15000, 100);
    check(!!opened, 'a click on a line of the box opens the change in a diff', { before: n, after: await diffTabs() });
    await back();

    await drag(`${EDIT} .diff-row.d-add > .diff-text`, 10);
    const selected = await c.f.evaluate(() => String(getSelection()));
    check(selected.length > 0 && await runs('edit') === 0, 'a drag of 10px across a line selects and opens nothing', { selected, runs: await runs('edit') });
    await c.f.evaluate(() => getSelection().removeAllRanges());
    await drag(`${EDIT} .diff-row.d-add > .diff-text`, 3);
    check(await runs('edit') === 1, 'a drag of 3px opens the change, as a click does', { runs: await runs('edit') });
    const held = await c.f.evaluate(pressAndClick, { mark: 'edit', selected: true });
    check(held.length === 4 && await runs('edit') === 1, 'a click while characters of the box are selected opens nothing', { selected: held, runs: await runs('edit') });
    const free = await c.f.evaluate(pressAndClick, { mark: 'edit', selected: false });
    check(free === '' && await runs('edit') === 2, 'the same click with nothing selected opens it', { runs: await runs('edit') });
    await back();

    let on = await tabTo('edit');
    e = await boxOf('SUMMARY', 'edit');
    check(on === 'box' && !!e && !!e.ring, 'Tab from the element before it puts the focus on the box, from the keyboard', { on, ring: e && e.ring });
    check(!!e && !!e.ring && e.ring.style === 'solid' && SP.isEdge(e.ring.width, 1, PX) && near(e.ring.offset, -SP.edge(2, PX)) && e.ring.color === e.accent,
      'the focus ring 1px wide 2px inside the box, in the accent', e && { ring: e.ring, accent: e.accent });
    check(!!e && !!e.head && e.head.opacity === '1' && e.head.display !== 'none', 'with the box focused the row\'s own Open diff shows, as when the row is pointed at', e && e.head);
    await shot('claude-diff-open-box-01-focus-393', { features: ['claude-diff-open-box'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. The row "Edit long_line.py" open, its two long lines wrapped whole in their red and green bands; a thin blue ring drawn just inside the box of those lines, and at the row\'s right, before "+1 −1", the small Open diff icon. Not: no ring round the lines, the ring outside the box\'s edge, or the Open diff icon missing.' });
    n = await diffTabs();
    await page.keyboard.press('Enter');
    /* A diff of the same change still open from the clicks above is shown again rather than opened beside itself:
       then the box's one run with a diff of it open is the change opened. */
    opened = await until(async () => ((await diffTabs()) > n || ((await runs('edit')) === 1 && (await diffTabs()) > 0) ? true : null), 15000, 100);
    check(!!opened && await runs('edit') === 1, 'Enter on the box opens the change in a diff, once', { tabs: await diffTabs(), runs: await runs('edit') });
    await back();
    on = await tabTo('edit');
    n = await diffTabs();
    await page.keyboard.press(' ');
    opened = await until(async () => ((await diffTabs()) > n ? true : null), 15000, 100);
    check(on === 'box' && !!opened && await runs('edit') === 1, 'Space on the box opens it too', { on, tabs: await diffTabs(), runs: await runs('edit') });
    await back();

    // OB1b. Tab across the Edit's row from the element before it, as the panel's: its file's name, a link of its own,
    // its count, then the box; Shift+Tab back the same way; never the head, which is no button while its count folds
    // the change. Enter on the name opens the file and leaves the row as it was.
    await c.f.locator('#input').click().catch(() => {});
    const from = await c.f.evaluate(focusBeforeRow, 'edit');
    const walk = [];
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); walk.push(await c.f.evaluate(stopIn, 'edit')); }
    check(!!from && walk.map((x) => x && x.at).join(' ') === 'name count box',
      'Tab from the element before the Edit\'s row goes to its file\'s name, then its count, then the box, never to its head', { from, walk });
    const [nameStop, countStop] = walk;
    check(!!nameStop && nameStop.role === 'link' && !!nameStop.ring && nameStop.ring.style === 'solid' && SP.isEdge(nameStop.ring.width, 1, PX)
      && near(nameStop.ring.offset, -SP.edge(1, PX)) && near(nameStop.ring.radius, 4) && nameStop.ring.line === 'underline' && nameStop.ring.color === nameStop.accent,
    'the name is a link, its ring 1px wide on its own edge in the accent, with corners of 4px, underlined', nameStop);
    check(!!countStop && countStop.role === 'button' && /, diff$/.test(countStop.label || '') && (countStop.expanded === 'true' || countStop.expanded === 'false') && countStop.head.role === null && countStop.head.tabindex === null && countStop.head.expanded === null,
      'the count is the row\'s button, named for the diff and saying whether it is open; the head no button, out of the tab order with no aria-expanded', countStop);
    const backWalk = [];
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Shift+Tab'); backWalk.push(await c.f.evaluate(stopIn, 'edit')); }
    check(backWalk.map((x) => x && x.at).join(' ') === 'count name out', 'Shift+Tab from the box goes back to the count, the name, then out of the row, past the head', backWalk);
    await page.keyboard.press('Tab');
    const named = await c.f.evaluate(stopIn, 'edit');
    await shot('claude-diff-open-box-04-name-focus', { features: ['claude-row-tab-order'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. In the head of the row "Edit long_line.py" the name long_line.py underlined with a thin blue ring drawn on its own edge, with round corners; at the row\'s right "+1 −1" with its caret, and the box of its lines under it. Not: a ring round the whole head of the row, or the name without a ring.' });
    const fileTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.path.endsWith(arg)).length;', `/${path.basename(LONG.edit)}`);
    const filesWas = await fileTabs();
    await page.keyboard.press('Enter');
    const fileOpened = await until(async () => ((await fileTabs()) > filesWas ? true : null), 15000, 100);
    const after = await c.f.evaluate(stopIn, 'edit');
    check(!!named && named.at === 'name' && !!fileOpened && !!after && after.open === named.open, 'Enter on the name opens the file in an editor and leaves the row open or shut as it was',
      { named: named && named.at, opened: !!fileOpened, open: [named && named.open, after && after.open] });
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.path.endsWith(arg))); return true;', `/${path.basename(LONG.edit)}`).catch(() => {});
    await back();

    const tabsWas = await textTabs();
    await c.f.locator('[data-test-open-box="write"] .diff-text').first().click({ position: { x: 20, y: 6 } });
    const text = await until(async () => ((await textTabs()) > tabsWas ? true : null), 15000, 100);
    check(!!text, 'a click on the new file\'s line opens its text in an editor tab of its own', { before: tabsWas, after: await textTabs() });
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label.startsWith(arg))); return true;', `Write ${path.basename(LONG.write)}`).catch(() => {});
    await back();

    // OB2. 300px: the words under the cut lines are no control of their own; focused, the box gives them the read ink.
    width = NARROW;
    got = await sizeTo(NARROW);
    check(Math.abs(got - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide`, got);
    const boxWide = await c.f.evaluate(() => { const b = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.textContent.includes('SUMMARY')); return b ? b.clientWidth : 0; });
    check(boxWide > 0 && boxWide <= CUT_BOX, `there the Edit's box is at most ${CUT_BOX}px wide, narrow enough for its lines to be cut`, boxWide);
    e = await boxIn('SUMMARY', 'edit', (x) => x.buttons.length === 1 && !!x.words);
    if (!(e && e.buttons.length === 1 && e.words)) console.log(`  note  claude-diff-open-box: at ${NARROW}px the Edit's lines are not cut; the box then: ${JSON.stringify(await c.f.evaluate(cutState, 'edit').catch((x) => x.message))}`);
    check(!!e && e.buttons[0] === 'Show more' && !!e.words && e.words.text === 'Open diff' && e.words.tag === 'SPAN' && e.words.hidden === 'true' && e.words.tabIndex === -1,
      'under the cut lines Show more and the words "Open diff", hidden from a screen reader and out of the tab order', e && { buttons: e.buttons, words: e.words });
    check(!!e && !!e.words && e.words.color === e.quiet, 'those words in the quiet ink', e && { words: e.words, quiet: e.quiet });
    await c.f.evaluate(countRuns, 'edit');
    on = await tabTo('edit');
    e = await boxOf('SUMMARY', 'edit');
    check(on === 'box' && !!e && !!e.ring && !!e.words && e.words.color === e.primary, 'with the box focused from the keyboard the words take the read ink', e && { on, words: e.words, primary: e.primary });
    check(!!e && !!e.head && e.head.display === 'none', 'and the row\'s own Open diff stays hidden, the words standing in for it', e && e.head);
    await shot('claude-diff-open-box-02-focus-300', { features: ['claude-diff-open-box'], part: common.EDITOR,
      expect: `The page about ${NARROW} pixels wide in a dark theme. The row "Edit long_line.py": its two long lines cut to three rows each with "… N more characters" after them; a thin blue ring just inside the box of those lines; under the lines, small, "Show more" with a chevron at the left in grey and "Open diff" underlined at the right in the brighter text colour. Not: no ring, "Open diff" in the same grey as "Show more", or an Open diff icon at the row's top right.` });
    await page.keyboard.press('Tab');
    const next = await c.f.evaluate(focusIs, 'edit');
    check(next === 'in box: Show more', 'the next Tab goes to Show more', next);
    await c.f.locator(`${EDIT} > .diff-foot > .diff-fold-more`).first().click();
    e = await boxIn('SUMMARY', 'edit', (x) => x.buttons[0] === 'Show less');
    check(!!e && e.buttons[0] === 'Show less' && await runs('edit') === 0, 'a click on Show more draws the lines whole and opens nothing', { buttons: e && e.buttons, runs: await runs('edit') });
    await c.f.locator(`${EDIT} > .diff-foot > .diff-fold-more`).first().click();
    e = await boxIn('SUMMARY', 'edit', (x) => x.buttons[0] === 'Show more' && !!x.words);
    n = await diffTabs();
    await c.f.locator(`${EDIT} > .diff-foot > .diff-foot-open`).first().click();
    opened = await until(async () => ((await diffTabs()) > n ? true : null), 15000, 100);
    check(!!opened && await runs('edit') === 1, 'a click on the words "Open diff" opens the change', { tabs: await diffTabs(), runs: await runs('edit') });
    await back();

    // OB3. Light and high contrast: the ring in the theme's accent, 2px in high contrast; there a dashed edge under the pointer.
    for (const [name, tag, ring] of [['Default Light Modern', 'light', 1], ['Default High Contrast', 'high-contrast', 2]]) {
      await theme(name);
      const x0 = await boxIn('SUMMARY', 'edit', (v) => v.theme === tag);
      on = await tabTo('edit');
      const x = await boxOf('SUMMARY', 'edit');
      check(!!x0 && on === 'box' && !!x && !!x.ring && x.ring.style === 'solid' && SP.isEdge(x.ring.width, ring, PX) && near(x.ring.offset, -SP.edge(2, PX)) && x.ring.color === x.accent,
        `${tag}: the focus ring ${ring}px wide 2px inside the box, in the theme's accent`, x && { on, ring: x.ring, accent: x.accent });
      check(!!x && (!x.words || x.words.color === x.primary), `${tag}: the words under the lines in the read ink while the box is focused`, x && { words: x.words, primary: x.primary });
      if (tag === 'high-contrast') {
        await c.f.locator('#input').focus();
        const p = await pointOf(`${EDIT} .diff-row.d-add > .diff-text`, 40);
        await page.mouse.move(p.x - 30, p.y);
        await page.mouse.move(p.x, p.y, { steps: 3 });
        const h = await boxIn('SUMMARY', 'edit', (v) => !v.ring && v.edge.style === 'dashed');
        check(!!h && !h.ring && h.edge.style === 'dashed' && h.edge.color === h.accent, 'high contrast: under the pointer the box\'s edge is dashed, in the accent', h && { edge: h.edge, accent: h.accent, ring: h.ring });
        await shot('claude-diff-open-box-03-hover-hc', { features: ['claude-diff-open-box'], part: common.EDITOR,
          expect: `The page about ${NARROW} pixels wide in the high contrast theme, black with white text. The row "Edit long_line.py" with the pointer over its lines: the edge of the box round its lines drawn dashed in orange, the theme's focus colour; no ring inside it. Not: a solid edge, or the edge in the theme's usual blue.` });
        await away();
      }
    }
    await theme('Default Dark Modern');
  } finally {
    await closeDiffs();
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label.startsWith(arg))); return true;', `Write ${path.basename(LONG.write)}`).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }

  // OB4. A request that waits: the box takes no focus while its card is open; folded to its title, or allowed, it does.
  const { LEVELS, DONE: FOLDED_DONE } = C.turnOf('claude-row-folds');
  C.putFiles(folder, { [LEVELS.file]: LEVELS.before });
  const conv = await C.open(t, { channel: FOLDS });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const editBox = () => f.evaluate(() => {
    const t2 = [...document.querySelectorAll('#log .tool[data-tool="Edit"]')].pop();
    const d = t2 && t2.querySelector(':scope > .tool-body > .tool-diff');
    return d ? { running: t2.classList.contains('state-running'), shown: d.getClientRects().length > 0, tabindex: d.getAttribute('tabindex'), hint: d.getAttribute('aria-description') } : null;
  });
  const editWhen = (pred, ms = 15000) => until(async () => { const v = await editBox(); return v && pred(v) ? v : null; }, ms, 100);
  try {
    await C.send(f, '[turn:claude-row-folds] Raise the level and add the second file.');
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => /Make this edit to levels\.py\?/.test(`${x.label} ${x.tool}`)) || null; }, 30000, 300);
    if (!check(!!card, 'the Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;
    const waiting = await editWhen((v) => v.running) || await editBox();
    check(!!waiting && waiting.running && !waiting.shown && waiting.tabindex === null && waiting.hint === null, 'while the card is open the Edit\'s box is not drawn and takes no focus', waiting);
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    const freed = await editWhen((v) => v.running && v.shown) || await editBox();
    check(!!freed && freed.shown && freed.tabindex === '0' && freed.hint === EDIT_HINT, 'with the card folded to its title the box shows its change, takes the focus and says what Enter does', freed);
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${card.request}"]`);
    const ran = await editWhen((v) => !v.running && v.tabindex === '0', 30000) || await editBox();
    check(!!ran && !ran.running && ran.tabindex === '0' && ran.hint === EDIT_HINT, 'allowed, the Edit runs and its box takes the focus and says what Enter does', ran);
    const write = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => /levels2\.py/.test(`${x.label} ${x.tool}`)) || null; }, 30000, 300);
    if (write) await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${write.request}"]`);
    const end = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(FOLDED_DONE) ? r : null; }, 30000, 300);
    check(!!end, 'the turn ends with its reply', end && end.status);
  } finally {
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readBox };
