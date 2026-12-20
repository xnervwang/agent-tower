// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The new look's caret at the end of a call's row on a Claude Code page, for test/vscode/chat/run.js, on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-row-carets.js), as the Claude Code panel's new
 * look draws it (chat/media/claude-ended-fold.js, claude-ended-fold.css), in Dark 2026, Light 2026 and Default High
 * Contrast:
 *   an Edit the user declined   Declined in its pill and the caret after it, one button "Declined, diff"; pointed at,
 *                               on the pill or on the caret, the caret in the text's colour and the pill in its own
 *                               ink, not underlined
 *   an Edit that failed         Failed in its pill and the caret, one button "Failed, diff", the caret square, about
 *                               the size of the chat's text, a little after the pill and not over it, drawn with a thin
 *                               line in the quiet ink, the text's colour pointed at; the row's own arrow not drawn; a click
 *                               folds the change and turns the caret right
 *   an Edit that went through   its count's button; the button takes no part in a selection, its figures do
 *   a Write while it writes     its count of lines ("3 lines") and the caret one button "3 lines, diff", expanded with
 *                               the row, while no request waits and the call has no result yet; with no result after
 *                               3.2 seconds the row opens on its own
 *   a command waiting on its request
 *                               Command and the caret one button "Command", folded, its words in the quiet ink; a
 *                               click shows the command, Command stays and the caret points down
 * Each colour is compared with what the theme's variables give on the page. The theme and the tab are put back as
 * they were, the request is declined and the turn ends.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { DECLINED, FAILED, DONE, WRITING, BASH, END } = require('../helper/stand-in-turns/claude-row-carets');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* Whether row `r`'s caret is about the size of the chat's text `chat` (0.6 to 1.4 of it) and, with `after`, square and a
   little after the words of its state, not over them: no more than half its width from them. */
const caretFits = (r, chat, after) => !!r && !!r.caret && r.caret.width >= chat * 0.6 && r.caret.width <= chat * 1.4
  && (!after || (Math.abs(r.caret.width - r.caret.height) <= tol(NEAR) && r.caret.left >= r.state.right - tol(NEAR) && r.caret.left - r.state.right <= r.caret.width / 2));

/* The page's theme, the inks the caret is drawn in, and each row of the turn by its file's name or its tool: its
   state's words and attributes, its ink and underline, the boxes of its state and caret, the caret's ink and turn, the
   row's own arrow, whether the row is open, whether the state is pointed at, and what each part of the state takes of a
   selection. */
function readRows() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head && head.querySelector(':scope > .tool-state');
    const caret = state && state.querySelector(':scope > .ended-caret');
    const chev = head && head.querySelector(':scope > .chev');
    const ss = state && getComputedStyle(state);
    const cs = caret && getComputedStyle(caret);
    return {
      tool: (head && head.querySelector('.tool-name') || {}).textContent || '', summary: (head && head.querySelector('.tool-summary') || {}).textContent || '',
      open: row.classList.contains('open'), running: row.classList.contains('state-running'),
      words: state ? state.textContent : '', role: state && state.getAttribute('role'), label: state && state.getAttribute('aria-label'),
      expanded: state && state.getAttribute('aria-expanded'), tab: state && state.getAttribute('tabindex'),
      ink: ss && ss.color, line: ss && ss.textDecorationLine, lineInk: ss && ss.textDecorationColor,
      state: box(state), caret: box(caret), carets: state ? state.querySelectorAll('.ended-caret').length : 0, stroke: cs && cs.stroke, width: cs && cs.strokeWidth, turn: cs && cs.rotate,
      chev: chev ? { hidden: chev.hidden, display: getComputedStyle(chev).display } : null,
      over: !!state && state.matches(':hover'),
      select: state ? { button: ss.userSelect, parts: [...state.children].filter((x) => !x.matches('.ended-caret')).map((x) => getComputedStyle(x).userSelect) } : null,
    };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    quiet: colour('var(--cc-quiet)'), primary: colour('var(--cc-primary)'), rows };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  for (const e of [DECLINED, FAILED, DONE]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  for (const f of [WRITING.file, WRITING.release]) fs.rmSync(path.join(folder, f), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  const c = await common.open(t, 'row-carets');
  if (!c) return;
  const name = (e) => path.basename(e.file);
  const rowOf = (v, e) => v.rows.find((r) => (e === BASH ? r.tool === 'Bash' : r.summary === name(e))) || null;
  const read = () => c.f.evaluate(readRows);
  const readWhen = async (pred, ms = 5000) => (await until(async () => { const v = await read(); return pred(v) ? v : null; }, ms, 100)) || read();
  const head = (e) => c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator(e === BASH ? '.tool-name' : '.tool-summary', { hasText: e === BASH ? 'Bash' : name(e) }) }).first();
  const away = async () => {
    await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
    await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 100);
  };
  const blur = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  try {
    await c.send('[turn:claude-row-carets]');
    /* The Write's row, caught while the file is written: the step holds the call's result back until it has read it. */
    const writing = await readWhen((v) => { const r = rowOf(v, WRITING); return !!r && r.running && r.words === '3 lines'; }, 30000);
    const w = rowOf(writing, WRITING);
    check(!!w && w.running && w.words === '3 lines' && w.role === 'button' && w.label === '3 lines, diff' && w.tab === '0' && w.expanded === (w.open ? 'true' : 'false'),
      'while a Write writes its file with no request waiting, its count of lines and the caret are one button "3 lines, diff", expanded with the row', w);
    const chat = writing.chat;
    check(!!w && w.carets === 1 && caretFits(w, chat, false) && w.stroke === writing.quiet && !!w.chev && w.chev.hidden,
      `the Write's caret is about the size of the chat's text, in the quiet ink, the row's own arrow not drawn`, w && { caret: w.caret, chat, stroke: w.stroke, quiet: writing.quiet, chev: w.chev });
    /* With no result 3.2 seconds after it started, the row opens on its own on the lines it writes, the caret down. */
    const unfolded = await readWhen((v) => { const r = rowOf(v, WRITING); return !!r && r.running && r.open; }, 15000);
    const wo = rowOf(unfolded, WRITING);
    check(!!wo && wo.running && wo.open && wo.expanded === 'true' && wo.turn === '90deg', 'still writing, with no result after a while, the Write\'s row opens on its own on its lines, the caret pointing down', wo);
    await shot('claude-row-carets-01-writing-dark', { features: ['claude-row-carets'], part: common.EDITOR,
      expect: `A Claude Code conversation in a dark theme. The row "Write ${name(WRITING)}", still running, ends in the small grey words "3 lines" with a thin grey caret just after them pointing down, and its three lines "alpha", "beta", "gamma" under it. Not: "3 lines" with nothing after it, or a heavier chevron of the icon font.` });

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      await blur();
      await away();
      const got = await until(async () => { const v = await read(); return v.theme === tag && rowOf(v, FAILED) && rowOf(v, DECLINED) ? v : null; }, 20000, 300) || await read();
      check(got.theme === tag, `${themeName}: the page is in the theme`, got.theme);
      for (const [e, words] of [[DECLINED, 'Declined'], [FAILED, 'Failed']]) {
        const r = rowOf(got, e);
        const what = `${themeName}: the Edit of ${name(e)}`;
        check(!!r && r.words === words && r.role === 'button' && r.label === `${words}, diff` && r.tab === '0' && r.expanded === 'true' && r.open,
          `${what}: ${words} in its pill and the caret after it are one button "${words}, diff", expanded while its change shows`, r);
        check(!!r && r.carets === 1 && caretFits(r, chat, true),
          `${what}: one caret, square and about the size of the chat's text, a little after the pill and not over it`, r && { carets: r.carets, caret: r.caret, state: r.state, chat });
        const stroke = r ? parseFloat(r.width) : NaN;
        check(!!r && r.stroke === got.quiet && stroke >= 1 && stroke <= 2.5 && r.turn === '90deg' && !!r.chev && r.chev.hidden && r.chev.display === 'none',
          `${what}: the caret drawn with a thin line in the quiet ink (${got.quiet}), pointing down, and no other arrow on the row`, r && { stroke: r.stroke, width: r.width, turn: r.turn, chev: r.chev, quiet: got.quiet });
        /* Pointed at on the pill, then on the caret, which the button's box takes too. */
        for (const [where, target] of [['the pill', () => head(e).locator(':scope > .tool-state').hover({ position: { x: 6, y: 6 } })],
          ['the caret', async () => { const b = r.caret; await page.mouse.move(0, 0); await head(e).locator(':scope > .tool-state').hover({ position: { x: b.left - r.state.left + b.width / 2, y: b.top - r.state.top + b.height / 2 }, force: true }); }]]) {
          await target();
          const over = await readWhen((v) => { const x = rowOf(v, e); return !!x && x.over; });
          const o = rowOf(over, e);
          check(!!o && o.over && o.stroke === over.primary && o.ink === r.ink && o.line === 'none',
            `${what}: pointed at on ${where}, the button is pointed at and its caret is in the text's colour (${over.primary}), the pill keeps its ink and is not underlined`,
            o && { over: o.over, stroke: o.stroke, primary: over.primary, ink: o.ink, rest: r.ink, line: o.line });
          await away();
        }
      }
      const opts = { features: ['claude-row-carets'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${themeName}. The row "Edit ${name(DECLINED)}" ends in "Declined" in a small rounded pill with a thin ${tag === 'high-contrast' ? 'dim' : 'grey'} caret just after it pointing down; "Edit ${name(FAILED)}" ends in "Failed" in a small reddish pill with the same caret; each has its changed lines under the row. Not: a heavier chevron of the icon font after Failed, two arrows on a row, an underline under a pill.` };
      if (tag === 'dark') await shot('claude-row-carets-02-pills-dark', opts);
      else if (tag === 'light') await shot('claude-row-carets-03-pills-light', opts);
      else await shot('claude-row-carets-04-pills-high-contrast', opts);
    }
    await theme('Dark 2026');
    await c.again();
    await away();

    /* A selection of the count's row keeps its figures and the space between them; a double click on the figures, or
       a press on the caret, selects nothing. */
    const counted = rowOf(await read(), DONE);
    const selected = () => c.f.evaluate(() => (getSelection() ? getSelection().toString() : ''));
    const whole = await c.f.evaluate((file) => {
      const h = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((x) => (x.querySelector('.tool-summary') || {}).textContent === file);
      getSelection().selectAllChildren(h);
      const v = getSelection().toString();
      getSelection().removeAllRanges();
      return v;
    }, name(DONE));
    check(/\+1 \u22121/.test(whole), `a selection of the row of ${name(DONE)} keeps its count "+1 \u22121", its space too`, JSON.stringify(whole));
    const figures = head(DONE).locator(':scope > .tool-state > .n-add');
    await figures.dblclick();
    const twice = await readWhen((v) => { const x = rowOf(v, DONE); return !!x && x.open === counted.open; });
    check(await selected() === '' && rowOf(twice, DONE).open === counted.open, 'a double click on its figures folds and shows the change again and selects nothing', { selected: await selected(), open: rowOf(twice, DONE).open });
    /* A drag from the end of the figures to the row's start selects them with the row's words, and the row stays. */
    const fig = await figures.boundingBox();
    const hb = await head(DONE).boundingBox();
    const was = rowOf(await read(), DONE).open;
    await page.mouse.move(fig.x + fig.width - 1, fig.y + fig.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 2, fig.y + fig.height / 2, { steps: 8 });
    await page.mouse.up();
    const dragged = await selected();
    const kept = rowOf(await read(), DONE);
    check(/\+1/.test(dragged) && /levels\.py/.test(dragged) && !!kept && kept.open === was, 'a drag from the end of the count\'s figures to the row\'s start selects them with the file\'s name, and opens and shuts nothing',
      { selected: JSON.stringify(dragged), open: kept && kept.open, was });
    await c.f.evaluate(() => getSelection().removeAllRanges());
    /* A press on the caret dragged to the row's start and let go there selects nothing and opens and shuts nothing. */
    const cbox = await head(DONE).locator(':scope > .tool-state > .ended-caret').boundingBox();
    await page.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 2, cbox.y + cbox.height / 2, { steps: 8 });
    await page.mouse.up();
    const offCaret = await selected();
    const still = rowOf(await read(), DONE);
    check(offCaret === '' && !!still && still.open === was, 'a press on the caret let go at the row\'s start selects nothing and opens and shuts nothing', { selected: JSON.stringify(offCaret), open: still && still.open, was });
    const cb = counted.caret;
    await c.f.evaluate(() => getSelection().removeAllRanges());
    await head(DONE).locator(':scope > .tool-state').click({ position: { x: cb.left - counted.state.left + cb.width / 2, y: cb.top - counted.state.top + cb.height / 2 }, force: true });
    const pressed = await readWhen((v) => { const x = rowOf(v, DONE); return !!x && x.open !== counted.open; });
    check(await selected() === '' && rowOf(pressed, DONE).open !== counted.open, 'a press on the caret folds the change, selecting nothing', { selected: await selected(), open: rowOf(pressed, DONE).open });
    await head(DONE).locator(':scope > .tool-state').click();
    await readWhen((v) => { const x = rowOf(v, DONE); return !!x && x.open === counted.open; });
    await blur();
    await away();

    /* A click on Failed folds the change and turns the caret right. */
    await head(FAILED).locator(':scope > .tool-state').click();
    const shut = await readWhen((v) => { const x = rowOf(v, FAILED); return !!x && !x.open; });
    const s = rowOf(shut, FAILED);
    check(!!s && !s.open && s.expanded === 'false' && s.turn === 'none', 'a click on Failed folds its change, the caret pointing right', s);
    await head(FAILED).locator(':scope > .tool-state').click();
    await readWhen((v) => { const x = rowOf(v, FAILED); return !!x && x.open; });
    await blur();
    await away();

    /* The Write let go, the command's request comes. */
    fs.writeFileSync(path.join(folder, WRITING.release), '');
    const waits = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && x.words === 'Command'; }, 30000);
    const b = rowOf(waits, BASH);
    check(!!b && b.words === 'Command' && b.role === 'button' && b.label === 'Command' && b.tab === '0' && b.expanded === 'false' && !b.open,
      'a command waiting on its request: Command and the caret are one button "Command", folded', b);
    check(!!b && b.carets === 1 && caretFits(b, chat, true) && b.stroke === waits.quiet && b.ink === waits.quiet && b.turn === 'none' && !!b.chev && b.chev.hidden,
      `its caret about the size of the chat's text, a little after the word and not over it, in the quiet ink as the word, pointing right, the row's own arrow not drawn`, b && { caret: b.caret, state: b.state, stroke: b.stroke, ink: b.ink, turn: b.turn, chev: b.chev, quiet: waits.quiet });
    check(!!b && !!b.select && b.select.button === 'none', 'Command\'s words take no part in a selection, as the panel\'s', b && b.select);
    await head(BASH).locator(':scope > .tool-state').hover();
    const over = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && x.over; });
    const o = rowOf(over, BASH);
    check(!!o && o.ink === over.primary && o.stroke === over.primary && o.line === 'underline', `pointed at, Command, its underline and the caret are in the text's colour (${over.primary})`, o);
    await shot('claude-row-carets-05-command-dark', { features: ['claude-row-carets'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, a request card for a Bash command open. The row "Bash" ends in "Command", underlined and bright under the pointer, with a thin caret just after it pointing right. Not: a heavier chevron of the icon font after Command.' });
    await head(BASH).locator(':scope > .tool-state').click();
    const opened = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && x.open; });
    const p = rowOf(opened, BASH);
    check(!!p && p.open && p.words === 'Command' && p.expanded === 'true' && p.turn === '90deg', 'a click shows the command: Command stays, expanded, the caret pointing down', p);
    await away();
    await c.f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const ended = await c.ended(END);
    check(!!ended, 'the request declined, the turn ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their carets');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
