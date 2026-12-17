// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Edit and of a Write once its own permission request is answered and before the call's result
 * comes, as the Claude Code panel's new look draws it, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/claude-row-answered.js, which gives each result only once the step lets it;
 * chat/media/claude-row-waits.js answered, chat/media/chat.js). Allowed from its open card, the row opens at once on
 * its change while its call still runs, the change's count at its right ("+1 −1"; a new file's "2 lines", its lines numbered from 1) and 3px after it the new look's caret pointing
 * down, 12px wide, its right edge 2px past the row's column, in the theme's quiet ink (--cc-quiet as the page resolves
 * it); the count and the caret one button named "1 line added, 1 removed, diff" ("2 lines, diff"), the row's one
 * button, in the tab order and expanded while the change shows, the head no button of its own, out of the tab order with
 * no aria-expanded, as the panel's. The result keeps
 * the row as it was. A row the user shut while its card was folded stays shut once the request is answered and once its
 * result comes. The Edit in a dark theme, the Write in a light one, which is put back.
 */
const C = require('./t2-cards');
const { readRow } = require('./claude-row-folds');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-row-answered] Raise the level, add the second file and raise the level again.';
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* The arrow's glyph as readRow gives it: pointing down, pointing right (codicon chevron-down, chevron-right). */
const DOWN = '"\ueab4"';
const RIGHT = '"\ueab6"';

/* The colour the page resolves its quiet ink to (--cc-quiet), as its computed style gives a colour. */
function quietInk() {
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-quiet)';
  document.body.append(probe);
  const ink = getComputedStyle(probe).color;
  probe.remove();
  return ink;
}
/* Scrolls the log so that the last row of `tool` is in its middle. */
function bringIn(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (t) t.scrollIntoView({ block: 'center' });
  return !!t;
}

/* Held while its card is open: no button, no arrow, its change not drawn. */
const held = (x) => !!x && x.held && x.role === null && x.tabindex === null && x.expanded === null && !x.glyphShows && x.body === 'none' && x.rows.length === 0;
/* The row's one button: its count where that folds the change (fold), in the tab order, the head then out of it with no
   aria-expanded; else the head. */
const oneButton = (x) => !!x && (x.fold ? x.fold.role === 'button' && x.fold.tabindex === '0' && x.role === null && x.tabindex === null && x.expanded === null
  : x.role === 'button' && x.tabindex === '0');
/* Answered, its call still running without its result: no request waits, its count with its arrow after it the row's
   one button. */
const answered = (x) => !!x && !x.held && x.running && !x.waits && !!x.fold && oneButton(x) && x.glyphShows;
const opened = (x) => answered(x) && x.open && x.opens === 'true' && x.glyph === DOWN && x.body !== 'none' && x.rows.length > 0;
const shut = (x) => answered(x) && !x.open && x.opens === 'false' && x.glyph === RIGHT && x.body === 'none';
/* The caret 3px after the words, its right edge 2px past the column's end, 12px wide, as the panel's. */
const placed = (x) => !!x && !!x.state && !!x.chev && Math.abs(x.chev.left - x.state.right - 3) <= NEAR && Math.abs(x.chev.right - x.column - 2) <= NEAR && Math.abs(x.chev.width - 12) <= NEAR;
/* Its call has its result now: the row no longer runs, nor is held (the next call's request may wait by then). */
const ran = (x) => !!x && !x.running && !x.held;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { LEVELS, NEW, RELEASE, DONE } = C.turnOf('claude-row-answered');
  C.putFiles(folder, { [LEVELS.file]: LEVELS.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in row answered' });
  if (!conv) return;
  const { f } = conv;
  const row = (tool) => f.evaluate(readRow, tool);
  const rowWhen = (tool, pred, ms = 15000) => until(async () => { const x = await row(tool); return pred(x) ? x : null; }, ms, 200);
  const away = () => pointerAway(t.page, f, until);
  const fold = () => C.tap(f, '#log .permission:not(.settled) button.perm-fold');
  const allow = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const nameOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head .tool-name >> nth=-1`;
  const countOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head > .tool-state.ended-fold >> nth=-1`;
  const release = (i) => C.putFiles(folder, { [RELEASE[i]]: '' });
  const cardFor = (re, not = '') => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => re.test(`${x.label} ${x.tool}`) && x.request !== not) || null; }, 30000, 300);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const edit = await cardFor(/Make this edit to levels\.py\?/);
    if (!check(!!edit, 'the Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;
    const waiting = await rowWhen('Edit', held) || await row('Edit');
    if (!check(held(waiting) && !waiting.light, "in a dark theme, while the card is open the Edit's row is held: no button, no arrow, its change not drawn", waiting)) return;

    // RA1. Allowed from its open card, the row opens at once on its change while the call has no result yet.
    await allow(edit.request);
    await away();
    const open1 = await rowWhen('Edit', opened) || await row('Edit');
    check(opened(open1) && open1.title === '',
      'once allowed the row opens at once, its call still running and no request waiting: its count the one button in the tab order, aria-expanded true, its arrow down, the head out of the tab order with no hover', open1);
    check(C.fileText(folder, LEVELS.file) === LEVELS.before.replace(LEVELS.old, LEVELS.new), 'the call made its change, its result still held back', C.fileText(folder, LEVELS.file));
    check(!!open1 && open1.words === '+1 −1' && open1.stateRole === 'button' && open1.spoken === '1 line added, 1 removed, diff' && open1.carets === 1,
      'its count "+1 −1" at its right and the caret after it, one button named "1 line added, 1 removed, diff"', open1 && { words: open1.words, role: open1.stateRole, spoken: open1.spoken, carets: open1.carets });
    check(placed(open1), 'the caret 3px after the count, 12px wide, its right edge 2px past the column', open1 && { state: open1.state, chev: open1.chev, column: open1.column });
    check(!!open1 && open1.rows.length === 2 && /^− LEVEL = 3$/.test(open1.rows[0]) && /^\+ LEVEL = 4$/.test(open1.rows[1]), 'its change under it: LEVEL = 3 removed, LEVEL = 4 added', open1 && open1.rows);
    const darkQuiet = await f.evaluate(quietInk);
    check(!!open1 && !!darkQuiet && open1.ink === darkQuiet, 'the caret in the quiet ink the dark theme resolves --cc-quiet to', { caret: open1 && open1.ink, quiet: darkQuiet });
    await f.evaluate(bringIn, 'Edit');
    await away();
    await shot('claude-row-answered-01-edit-dark', { features: ['claude-row-answered'], part: C.EDITOR,
      expect: 'In a dark theme the row "Edit levels.py" open with no card under it, "+1 −1" at its right and after it a thin grey caret pointing down; under the row its change, LEVEL = 3 removed and LEVEL = 4 added; the call still running. Not: the row closed with nothing at its right, the arrow missing after "+1 −1", or a request card still drawn.' });
    release(0);
    const ran1 = await rowWhen('Edit', ran) || await row('Edit');
    check(ran(ran1) && ran1.open && ran1.opens === 'true' && oneButton(ran1), 'its result keeps the row open as it was', ran1);

    // RA2. A light theme, the Write: allowed from its open card, its row opens at once on its lines, numbered from 1.
    const write = await cardFor(/levels2\.py/);
    if (!check(!!write, 'once the Edit has its result the Write of levels2.py asks with its card', await f.evaluate(C.readCards))) return;
    const light = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
    }
    const wHeld = await rowWhen('Write', (x) => held(x) && (!light || x.light)) || await row('Write');
    check(held(wHeld) && wHeld.words === '2 lines', 'while its card is open the Write\'s row is held, "2 lines" at its right with no arrow', wHeld);
    await allow(write.request);
    await away();
    const wOpen = await rowWhen('Write', opened) || await row('Write');
    check(opened(wOpen) && wOpen.words === '2 lines', 'once allowed the Write\'s row opens at once, "2 lines" at its right and the caret down, its call still running', wOpen);
    check(placed(wOpen), 'the caret 3px after "2 lines", 12px wide, its right edge 2px past the column', wOpen && { state: wOpen.state, chev: wOpen.chev, column: wOpen.column });
    check(!!wOpen && wOpen.stateRole === 'button' && wOpen.spoken === '2 lines, diff' && wOpen.carets === 1, '"2 lines" and the caret after it are one button named "2 lines, diff"', wOpen && { role: wOpen.stateRole, spoken: wOpen.spoken, carets: wOpen.carets });
    check(!!wOpen && wOpen.rows.length === 2 && wOpen.rows[0] === '1 LEVEL_A = 1' && wOpen.rows[1] === '2 LEVEL_B = 2', 'its lines under it, numbered 1 and 2', wOpen && wOpen.rows);
    const lightQuiet = await f.evaluate(quietInk);
    check(!!wOpen && !!lightQuiet && wOpen.ink === lightQuiet && lightQuiet !== darkQuiet, 'the caret in the quiet ink the light theme resolves --cc-quiet to', { caret: wOpen && wOpen.ink, quiet: lightQuiet, dark: darkQuiet });
    await f.evaluate(bringIn, 'Write');
    await away();
    await shot('claude-row-answered-02-write-light', { features: ['claude-row-answered'], part: C.EDITOR,
      expect: 'In a light theme the row "Write levels2.py" open with no card under it, "2 lines" at its right and after it a thin grey caret pointing down; under it its two lines numbered 1 and 2, LEVEL_A = 1 and LEVEL_B = 2; the call still running. Not: the row closed, "2 lines" without the caret after it, or lines without their numbers.' });
    release(1);
    const wRan = await rowWhen('Write', ran) || await row('Write');
    check(ran(wRan) && wRan.open && wRan.opens === 'true', 'its result keeps the Write\'s row open as it was', wRan);

    // RA3. A row the user shut while its card was folded stays shut once the request is answered, and once it has run.
    const again = await cardFor(/Make this edit to levels\.py\?/, edit.request);
    if (!check(!!again, 'the second Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;
    await rowWhen('Edit', (x) => held(x) && x.light);
    await fold();
    await rowWhen('Edit', (x) => !!x && !x.held && x.open && x.waits);
    /* A click on the tool's name opens and shuts nothing, as the panel's head; the count's click after it shuts the row. */
    await C.tap(f, nameOf('Edit'));
    await C.tap(f, countOf('Edit'));
    const userShut = await rowWhen('Edit', (x) => !!x && !x.held && x.waits && !x.open && x.opens === 'false') || await row('Edit');
    check(!!userShut && !userShut.open && userShut.opens === 'false', 'with its card folded the row opened by itself; a click on its name did nothing and one on its count shut it', userShut);
    await fold();
    await rowWhen('Edit', held);
    await allow(again.request);
    await away();
    const stays = await rowWhen('Edit', (x) => answered(x) && x.opens !== null) || await row('Edit');
    check(shut(stays) && stays.words === '+1 −1', 'once allowed it stays shut as the user left it, "+1 −1" and the caret pointing right, its call still running', stays);
    release(2);
    const ran3 = await rowWhen('Edit', ran) || await row('Edit');
    check(ran(ran3) && !ran3.open && ran3.opens === 'false', 'and once it has its result', ran3);

    // RA4. The turn ends with its reply.
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, NEW.file) === NEW.content && C.fileText(folder, LEVELS.file) === LEVELS.before.replace(LEVELS.old, LEVELS.next), 'the three changes were made', { write: C.fileText(folder, NEW.file), edit: C.fileText(folder, LEVELS.file) });
  } finally {
    for (let i = 0; i < RELEASE.length; i++) { try { release(i); } catch (_) { /* the folder is gone */ } }
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run };
