// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Edit and of a Write while its own permission request waits with its card folded to its
 * title, as the Claude Code panel's new look draws it, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/claude-row-folds.js; chat/media/claude-row-waits.js, claude-row-waits.css,
 * chat/media/chat.js). Folding the card opens the row by itself on its change: the change's count at its right ("+1 −1"; a new file's "2 lines") and a little after it the new look's
 * caret, pointing down, not over the count, ending at the row's end inside its head, about the size of the row's words,
 * in the ink of the caret of a row whose change went through; the count and the caret one button named "1 line added, 1 removed, diff" ("2 lines, diff",
 * chat/media/claude-ended-fold.js), the row's one button, in the tab order and expanded while the change shows; the
 * head no button of its own, out of the tab order with no aria-expanded, as the panel's. Enter on the count shuts the
 * row and Space opens it, the request still waiting; the card unfolded holds the row again, its change not drawn; a row the user shut stays shut once the
 * card is folded again. The Edit in a dark theme, the Write, its lines numbered from 1, in a light one, which is put
 * back.
 */
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;

const MESSAGE = '[turn:claude-row-folds] Raise the level and add the second file.';
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* The arrow's glyph as the style gives it: pointing down, pointing right (codicon chevron-down, chevron-right). */
const DOWN = '"\ueab4"';
const RIGHT = '"\ueab6"';

/* The row of the last call of `tool`: whether it is held, freed and open, its head's role, tab index attribute,
   aria-expanded and title, its state's words, role and spoken name, the boxes of its state and its arrow, the right end
   of its column, which way its arrow points, whether it shows and its ink, how its body shows and the rows of its
   change in sight, whether its call runs, whether a request still waits, and the theme's kind. The arrow is the caret
   in the state where it has one (claude-ended-fold.js), else the row's own. The role, tab index attribute and
   aria-expanded of the state where it is such a button (fold), and whether the row's one button says it is open
   (opens: the state's where it is one, else the head's). Null when there is no such row. */
function readRow(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (!t) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), width: r2(b.width) }; };
  const head = t.querySelector(':scope > .tool-head');
  const state = head.querySelector(':scope > .tool-state');
  const chev = head.querySelector(':scope > .chev');
  const glyph = chev ? getComputedStyle(chev, '::before') : null;
  const caret = state && state.querySelector(':scope > .ended-caret');
  const cs = caret && getComputedStyle(caret);
  const body = t.querySelector(':scope > .tool-body');
  const hs = getComputedStyle(head);
  const count = state && state.classList.contains('ended-fold') ? state : null;
  return {
    held: t.classList.contains('waits-card'), freed: t.classList.contains('waits-folded'), open: t.classList.contains('open'), running: t.classList.contains('state-running'),
    role: head.getAttribute('role'), tabindex: head.getAttribute('tabindex'), expanded: head.getAttribute('aria-expanded'), title: head.getAttribute('title') || '',
    fold: count ? { role: count.getAttribute('role'), tabindex: count.getAttribute('tabindex'), expanded: count.getAttribute('aria-expanded') } : null,
    opens: (count || head).getAttribute('aria-expanded'),
    words: state ? state.textContent.replace(/\s+/g, ' ').trim() : '', stateRole: state && state.getAttribute('role'), spoken: state && state.getAttribute('aria-label'),
    state: box(state), chev: box(caret || chev), column: r2(head.getBoundingClientRect().right - parseFloat(hs.paddingRight)),
    headRight: r2(head.getBoundingClientRect().right), size: parseFloat(hs.fontSize),
    /* The caret's turn as the glyph that points the same way (DOWN, RIGHT), as this runs in the page. */
    glyph: caret ? (cs.rotate === '90deg' ? '"\ueab4"' : '"\ueab6"') : glyph ? glyph.content : null,
    glyphShows: caret ? cs.display !== 'none' && caret.getBoundingClientRect().width > 0
      : !!glyph && getComputedStyle(chev).display !== 'none' && glyph.display !== 'none' && glyph.content !== 'none' && Number(glyph.opacity) > 0,
    ink: caret ? cs.stroke : glyph ? glyph.color : null, carets: state ? state.querySelectorAll(':scope > .ended-caret').length : 0,
    body: body ? getComputedStyle(body).display : 'none',
    rows: body ? [...body.querySelectorAll('.diff-row')].filter((n) => n.getClientRects().length > 0).map((n) => n.innerText.replace(/\s+/g, ' ').trim()) : [],
    waits: !!document.querySelector('#log .permission:not(.settled)'), light: document.body.classList.contains('vscode-light'),
  };
}
/* Whether the head of the last row of `tool`, or its count where that is the row's button (`count`), has the page's
   focus once a script gives it, from the message box. */
function focusHead({ tool, count }) {
  const head = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"] > .tool-head`)].pop();
  const el = head && (count ? head.querySelector(':scope > .tool-state.ended-fold') : head);
  if (!el) return null;
  document.getElementById('input').focus();
  el.focus();
  return document.activeElement === el;
}
/* Scrolls the log so that the last row of `tool` is in its upper part. */
function bringIn(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (t) t.scrollIntoView({ block: 'center' });
  return !!t;
}

/* Held: no button, no arrow, its change not drawn. */
const held = (x) => !!x && x.held && !x.freed && x.role === null && x.tabindex === null && x.expanded === null && !x.glyphShows && x.body === 'none' && x.rows.length === 0;
/* Freed, the request still waiting: its count, with the arrow after it, the one button in the tab order; the head no
   button of its own, out of the tab order with no aria-expanded. */
const freed = (x) => !!x && x.freed && !x.held && x.running && x.waits && x.glyphShows && !!x.fold && x.fold.role === 'button' && x.fold.tabindex === '0'
  && x.role === null && x.tabindex === null && x.expanded === null;
/* Open or shut as a freed row: the count's aria-expanded, the arrow's turn, the change drawn or not. */
const opened = (x) => freed(x) && x.open && x.opens === 'true' && x.glyph === DOWN && x.body !== 'none' && x.rows.length > 0;
const shut = (x) => freed(x) && !x.open && x.opens === 'false' && x.glyph === RIGHT && x.body === 'none';
/* The arrow of row `x` (readRow) placed with nothing rough about it: after the words and not over them, no more than half
   its width from them, ending at the column's end within half its width and inside the head, between 0.6 and 1.4 of
   the row's words' size wide. A screen pixel is `px` page pixels (screen-px.js), this step's own unless given. */
const placed = (x, px = PX) => {
  const slack = px > 1 ? Math.max(NEAR, px) : NEAR;
  return !!x && !!x.state && !!x.chev && x.chev.left >= x.state.right - slack && x.chev.left - x.state.right <= x.chev.width / 2
    && Math.abs(x.chev.right - x.column) <= x.chev.width / 2 && x.chev.right <= x.headRight + slack && x.chev.width >= x.size * 0.6 && x.chev.width <= x.size * 1.4;
};

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { LEVELS, NEW, DONE } = C.turnOf('claude-row-folds');
  C.putFiles(folder, { [LEVELS.file]: LEVELS.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in row folds' });
  if (!conv) return;
  const { f } = conv;
  const row = (tool) => f.evaluate(readRow, tool);
  const rowWhen = (tool, pred, ms = 15000) => until(async () => { const x = await row(tool); return pred(x) ? x : null; }, ms, 200);
  const away = () => pointerAway(t.page, f, until);
  const fold = () => C.tap(f, '#log .permission:not(.settled) button.perm-fold');
  const countOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-state.ended-fold`;
  const nameOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head .tool-name`;
  const cardFor = (re) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => re.test(`${x.label} ${x.tool}`)) || null; }, 30000, 300);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const edit = await cardFor(/Make this edit to levels\.py\?/);
    if (!check(!!edit, 'the Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;
    const waiting = await rowWhen('Edit', held) || await row('Edit');
    if (!check(held(waiting) && !waiting.light, "in a dark theme, while the card is open the Edit's row is held: no button, no arrow, its change not drawn", waiting)) return;

    // RF1. The card folded to its title: the row opens by itself on its change, its count and its arrow at its right.
    await fold();
    const open1 = await rowWhen('Edit', opened) || await row('Edit');
    check(opened(open1) && open1.title === '', 'with the card folded the row opens by itself: its count the one button in the tab order, aria-expanded true, its arrow down, the head out of the tab order with no hover', open1);
    check(!!open1 && open1.words === '+1 −1' && open1.stateRole === 'button' && open1.spoken === '1 line added, 1 removed, diff' && open1.carets === 1,
      'its count "+1 −1" at its right and the caret after it, one button named "1 line added, 1 removed, diff"', open1 && { words: open1.words, role: open1.stateRole, spoken: open1.spoken, carets: open1.carets });
    check(placed(open1), 'the caret a little after the count, not over it, at the row\'s end inside its head, about the size of its words', open1 && { state: open1.state, chev: open1.chev, column: open1.column, headRight: open1.headRight, size: open1.size });
    check(!!open1 && open1.rows.length === 2 && /^− LEVEL = 3$/.test(open1.rows[0]) && /^\+ LEVEL = 4$/.test(open1.rows[1]), 'its change under it: LEVEL = 3 removed, LEVEL = 4 added', open1 && open1.rows);
    await f.evaluate(bringIn, 'Edit');
    await away();
    await shot('claude-row-folds-01-edit-dark', { features: ['claude-row-folds'], part: C.EDITOR,
      expect: 'In a dark theme the row "Edit levels.py" open, "+1 −1" at its right and after it a thin grey caret pointing down; under the row its change, LEVEL = 3 removed and LEVEL = 4 added; at the foot of the log the card folded to its title "Make this edit to levels.py?" alone. Not: the row closed, an arrow missing after "+1 −1", or the card\'s change and answers drawn.' });

    // RF2. Enter on the count shuts the row and Space opens it, the request still waiting; the head takes no focus.
    check(await f.evaluate(focusHead, { tool: 'Edit', count: false }) === false, 'the head takes no focus, as the panel\'s', null);
    check(await f.evaluate(focusHead, { tool: 'Edit', count: true }) === true, 'the count takes the focus, so the keyboard reaches the row', null);
    await C.key(f, countOf('Edit'), 'Enter');
    const keyShut = await rowWhen('Edit', shut) || await row('Edit');
    check(shut(keyShut), 'Enter on it shuts the row: aria-expanded false, the arrow pointing right, the change not drawn, the request still waiting', keyShut);
    await C.key(f, countOf('Edit'), 'Space');
    const keyOpen = await rowWhen('Edit', opened) || await row('Edit');
    check(opened(keyOpen), 'Space on it opens the row again, the request still waiting', keyOpen);

    // RF3. Unfolded, the card holds the row; a row the user shut stays shut once the card is folded again.
    await fold();
    const again = await rowWhen('Edit', held) || await row('Edit');
    check(held(again) && again.words === '', 'the card unfolded holds the row again: no button, no count, no arrow, its change not drawn', again);
    await fold();
    const refolded = await rowWhen('Edit', opened) || await row('Edit');
    check(opened(refolded), 'folded again, the row is open again as it was left', refolded);
    /* A click on the tool's name opens and shuts nothing, as the panel's head; the count's click after it shuts the row. */
    await C.tap(f, nameOf('Edit'));
    await C.tap(f, countOf('Edit'));
    const userShut = await rowWhen('Edit', shut) || await row('Edit');
    check(shut(userShut), 'a click on its name does nothing and one on its count shuts it', userShut);
    await fold();
    await rowWhen('Edit', held);
    await fold();
    const staysShut = await rowWhen('Edit', (x) => freed(x) && x.opens !== null) || await row('Edit');
    check(shut(staysShut), 'shut by the user, it stays shut when the card is unfolded and folded again', staysShut);

    // RF4. Allowed, the Edit runs and the Write asks.
    await fold();
    await rowWhen('Edit', held);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${edit.request}"]`);
    const write = await cardFor(/levels2\.py/);
    if (!check(!!write, 'once the Edit is allowed the Write of levels2.py asks with its card', await f.evaluate(C.readCards))) return;
    check(C.fileText(folder, LEVELS.file) === LEVELS.before.replace(LEVELS.old, LEVELS.new), 'the Edit was made', C.fileText(folder, LEVELS.file));

    // RF5. A light theme, the Write: folded, its row opens on its lines, numbered from 1, "2 lines" and the arrow after it.
    const light = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
    }
    const wHeld = await rowWhen('Write', (x) => held(x) && (!light || x.light)) || await row('Write');
    check(held(wHeld) && wHeld.words === '2 lines', 'while its card is open the Write\'s row is held, "2 lines" at its right with no arrow', wHeld);
    await fold();
    const wOpen = await rowWhen('Write', opened) || await row('Write');
    check(opened(wOpen) && wOpen.words === '2 lines', 'with the card folded the Write\'s row opens by itself, "2 lines" at its right and the arrow down', wOpen);
    check(placed(wOpen), 'the caret a little after "2 lines", not over it, at the row\'s end inside its head, about the size of its words', wOpen && { state: wOpen.state, chev: wOpen.chev, column: wOpen.column, headRight: wOpen.headRight, size: wOpen.size });
    check(!!wOpen && wOpen.stateRole === 'button' && wOpen.spoken === '2 lines, diff' && wOpen.carets === 1, '"2 lines" and the caret after it are one button named "2 lines, diff"', wOpen && { role: wOpen.stateRole, spoken: wOpen.spoken, carets: wOpen.carets });
    check(!!wOpen && wOpen.rows.length === 2 && wOpen.rows[0] === '1 LEVEL_A = 1' && wOpen.rows[1] === '2 LEVEL_B = 2', 'its lines under it, numbered 1 and 2', wOpen && wOpen.rows);
    const done = await row('Edit');
    check(!!wOpen && !!done && !done.running && !!wOpen.ink && wOpen.ink === done.ink, "the caret in the ink of the caret of the Edit's row, whose change went through", { write: wOpen && wOpen.ink, edit: done && done.ink });
    await f.evaluate(bringIn, 'Write');
    await away();
    await shot('claude-row-folds-02-write-light', { features: ['claude-row-folds'], part: C.EDITOR,
      expect: 'In a light theme the row "Write levels2.py" open, "2 lines" at its right and after it a thin grey caret pointing down; under it its two lines numbered 1 and 2, LEVEL_A = 1 and LEVEL_B = 2; above it the Edit\'s row "+1 −1"; at the foot of the log the card folded to its title. Not: the row closed, "2 lines" without the arrow after it, or lines without their numbers.' });
    await fold();
    const wAgain = await rowWhen('Write', held) || await row('Write');
    check(held(wAgain) && wAgain.words === '2 lines', 'the card unfolded holds the Write\'s row again, "2 lines" with no arrow, its lines not drawn', wAgain);

    // RF6. Allowed: the turn ends with its reply.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${write.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, NEW.file) === NEW.content, 'the Write was made', C.fileText(folder, NEW.file));
    const wDone = await rowWhen('Write', (x) => !!x && !x.running && !x.held && !x.freed) || await row('Write');
    check(!!wDone && !wDone.running && wDone.open && (wDone.fold ? wDone.fold.role === 'button' && wDone.fold.tabindex === '0' && wDone.role === null : wDone.role === 'button'),
      'once run the Write\'s row is a plain row again, open as it was left, with its one button', wDone);
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow, placed };
