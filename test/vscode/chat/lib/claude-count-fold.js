// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A change's count at the end of a call's row and the arrow after it, on a Claude Code page, for test/vscode/chat/run.js,
 * on the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-count-fold.js), as the Claude
 * Code panel's new look draws them (chat/media/claude-ended-fold.js counts, claude-ended-fold.css), in Dark 2026,
 * Light 2026 and the two high contrast themes:
 *   an Edit of one line, a new file of two, both gone through
 *              the count ("+1 −1", "+2") and after it the new look's caret, one button named "1 line added, 1 removed,
 *              diff" ("2 lines added, diff"), expanded, in the tab order; the caret the panel's small icon, square and
 *              about the size of the words, clear after the count and close to it, inside its row, on the count's
 *              middle, in the row's quiet ink, pointing down; the row's own arrow not drawn; the count not underlined, but for a
 *              high contrast theme, where it is underlined in 75% of its ink
 * In Dark 2026, pointed at, the count's button has its words, their underline and the caret in the text's colour; a
 * click folds the change and turns the caret right; held by the keyboard, Enter shows the change again and Space folds
 * it, the count underlined in 75% of its ink, the page's focus ring round the count and the caret, past their ends and
 * on their middle, and no other ring round the count. Each colour is compared with what the theme's variables give on the page. The
 * theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { EDIT, NEW, END } = require('../helper/stand-in-turns/claude-count-fold');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, what the variables the button is drawn with give on it, and each Edit's or Write's row: its file,
   its state's words, attributes, colour and underline, the boxes of its state and its caret, the caret's ink and turn,
   the row's own arrow, the right edge of its words' column, and whether its box shows. */
function readRows() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const shows = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => /^(Edit|Write)$/.test((r.querySelector('.tool-name') || {}).textContent || '')).map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head.querySelector(':scope > .tool-state');
    const caret = state && state.querySelector(':scope > .ended-caret');
    const chev = head.querySelector(':scope > .chev');
    const cs = caret && getComputedStyle(caret);
    const ss = state && getComputedStyle(state);
    const hs = getComputedStyle(head);
    return {
      tool: head.querySelector('.tool-name').textContent, summary: (head.querySelector('.tool-summary') || {}).textContent || '', open: row.classList.contains('open'),
      words: state ? state.textContent : '', role: state && state.getAttribute('role'), label: state && state.getAttribute('aria-label'),
      expanded: state && state.getAttribute('aria-expanded'), tab: state && state.getAttribute('tabindex'), folds: !!state && state.classList.contains('count-fold'),
      ink: ss && ss.color, line: ss && `${ss.textDecorationLine} ${ss.textDecorationColor}`, offset: ss && ss.textUnderlineOffset,
      own: ss && `${ss.outlineStyle} ${ss.outlineWidth}`,
      state: box(state), caret: box(caret), stroke: cs && cs.stroke, turn: cs && cs.rotate, carets: state ? state.querySelectorAll('.ended-caret').length : 0,
      chev: chev ? { hidden: chev.hidden, display: getComputedStyle(chev).display } : null,
      column: r2(head.getBoundingClientRect().right - parseFloat(hs.paddingRight)), headRight: r2(head.getBoundingClientRect().right), body: shows(row.querySelector(':scope > .tool-body')),
      over: !!state && state.matches(':hover'), held: !!state && state.matches(':focus-visible'),
    };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat, quiet: colour('var(--cc-quiet)'), primary: colour('var(--cc-primary)'), faint: colour('color-mix(in srgb, var(--cc-quiet) 75%, transparent)'),
    ring: (() => { const p = document.createElement('span'); p.style.outline = 'var(--at-focus-outline)'; document.body.append(p);
      const s = getComputedStyle(p); const v = `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; p.remove(); return v; })(), rows };
}

/* The focus ring of the count's button of the row of file `name`: its outline and box, and whether the button holds the
   focus. */
function readRing(name) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const head = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  const state = head && head.querySelector(':scope > .tool-state');
  if (!state) return null;
  const b = getComputedStyle(state, '::before');
  const s = state.getBoundingClientRect();
  const caret = state.querySelector('.ended-caret').getBoundingClientRect();
  const h = parseFloat(b.height);
  return { focused: document.activeElement === state, visible: state.matches(':focus-visible'), content: b.content, outline: `${b.outlineStyle} ${b.outlineWidth} ${b.outlineColor}`,
    offset: b.outlineOffset, radius: b.borderRadius, height: r2(h), left: r2(s.left + parseFloat(b.left)), right: r2(s.right - parseFloat(b.right)),
    top: r2(s.top + s.height / 2 - h / 2), count: { left: r2(s.left), top: r2(s.top), height: r2(s.height) }, caretRight: r2(caret.right) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const file = path.join(folder, EDIT.file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, EDIT.before);
  fs.rmSync(path.join(folder, NEW.file), { force: true });
  const name = (e) => path.basename(e.file);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  const c = await common.open(t, 'count-fold');
  if (!c) return;
  try {
    await c.send('[turn:claude-count-fold]');
    const ended = await c.ended(END);
    check(!!ended, 'the turn of an edit and a new file, both gone through, ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their counts');
    const near = (a, b) => SP.near(a, b, PX, NEAR);
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 100);
    };
    const blur = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    const rowOf = (v, e) => v.rows.find((r) => r.summary === name(e)) || null;
    const readWhen = async (pred) => (await until(async () => { const v = await c.f.evaluate(readRows); return pred(v) ? v : null; }, 5000, 100)) || c.f.evaluate(readRows);

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      await blur();
      await away();
      const got = await until(async () => { const v = await c.f.evaluate(readRows); return v.theme === tag && v.rows.length >= 2 ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag, `${themeName}: the page is in the theme`, got.theme);
      const contrast = tag.startsWith('high-contrast');

      for (const [e, words, label] of [[EDIT, `+1 ${'−'}1`, '1 line added, 1 removed'], [NEW, '+2', '2 lines added']]) {
        const r = rowOf(got, e);
        const what = `${themeName}: the ${r && r.tool} of ${name(e)}`;
        check(!!r && r.words === words && r.folds && r.role === 'button' && r.label === `${label}, diff` && r.tab === '0' && r.expanded === 'true' && r.open,
          `${what}: its count "${words}" and the caret after it are one button named "${label}, diff", in the tab order, expanded while its change shows`, r);
        check(!!r && r.carets === 1 && !!r.caret && near(r.caret.width, r.caret.height) && r.caret.width >= got.chat * 0.6 && r.caret.width <= got.chat * 1.2,
          `${what}: one caret after the count, a small square icon about the size of the words`, r && { carets: r.carets, caret: r.caret, chat: got.chat });
        const after = r && r.caret ? r.caret.left - r.state.right : null;
        check(!!r && !!r.caret && after >= -tol(NEAR) && after <= got.chat && r.caret.right <= r.headRight + tol(NEAR),
          `${what}: the caret clear after the count and close to it, inside its row`, r && { state: r.state, caret: r.caret, column: r.column, head: r.headRight });
        check(!!r && !!r.caret && near((r.caret.top + r.caret.bottom) / 2, (r.state.top + r.state.bottom) / 2), `${what}: the caret on the count's middle`, r && { state: r.state, caret: r.caret });
        check(!!r && r.stroke === got.quiet && r.ink === got.quiet && r.turn === '90deg', `${what}: the caret in the row's quiet ink (${got.quiet}), as its words, pointing down`, r && { stroke: r.stroke, ink: r.ink, quiet: got.quiet, turn: r.turn });
        check(!!r && r.line === `underline ${contrast ? got.faint : 'rgba(0, 0, 0, 0)'}` && (r.offset === 'auto' || parseFloat(r.offset) >= 0),
          `${what}: ${contrast ? 'its count underlined in 75% of its ink, as in every high contrast theme' : 'its count not underlined'}`, r && { line: r.line, offset: r.offset, faint: got.faint });
        check(!!r && !!r.chev && r.chev.hidden && r.chev.display === 'none', `${what}: the row's own arrow is not drawn`, r && r.chev);
      }

      const opts = { features: ['claude-count-fold'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${themeName}. The row "Edit ${name(EDIT)}" ends in a green "+1" and a red "−1" with a thin ${contrast ? 'dim' : 'grey'} caret just after them pointing down, not cut at the row's right end, and its changed lines under the row; the row "Write ${name(NEW)}" ends in a green "+2" with the same caret after it and its two numbered lines under it.${contrast ? ' Each count is underlined with a thin dim line.' : ''} Not: a heavier chevron of the icon font after a count, two arrows on one row, an arrow before a count${contrast ? '' : ', an underline under a count'}.` };
      if (tag === 'dark') await shot('claude-count-fold-01-dark', opts);
      else if (tag === 'light') await shot('claude-count-fold-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-count-fold-03-high-contrast', opts);
      else await shot('claude-count-fold-04-high-contrast-light', opts);

      if (tag !== 'dark') continue;
      /* Pointed at: the words, their underline and the caret in the text's colour; the figures keep their own. */
      const state = c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: name(EDIT) }) }).first().locator(':scope > .tool-state');
      await state.hover();
      const over = await readWhen((v) => { const r = rowOf(v, EDIT); return !!r && r.over; });
      const o = rowOf(over, EDIT);
      check(!!o && o.over && o.ink === over.primary && o.stroke === over.primary && o.line === `underline ${over.primary}`,
        `Dark 2026: pointed at, the count's words, their underline and the caret are in the text's colour (${over.primary})`, o && { ink: o.ink, stroke: o.stroke, line: o.line, primary: over.primary });
      await away();

      const button = c.f.getByRole('button', { name: '1 line added, 1 removed, diff', exact: true });
      check(await button.count() === 1, 'a screen reader finds one button "1 line added, 1 removed, diff"', await button.count());
      await button.click();
      const shut = await readWhen((v) => { const r = rowOf(v, EDIT); return !!r && !r.open; });
      const s = rowOf(shut, EDIT);
      check(!!s && !s.open && s.expanded === 'false' && !s.body && s.turn === 'none', 'a click on it folds the change away, and the caret points right', s);
      await blur();
      await away();
      await shot('claude-count-fold-05-folded-dark', { features: ['claude-count-fold'], part: common.EDITOR,
        expect: `A Claude Code conversation in Dark 2026. The row "Edit ${name(EDIT)}" ends in "+1 −1" with a thin grey caret after it pointing right, and no lines under the row. "Write ${name(NEW)}" has "+2" with the caret pointing down and its two lines under it. Not: an arrow before the counts, two arrows on a row, lines still under the Edit's row.` });

      await button.focus();
      await page.keyboard.press('Enter');
      const back = await readWhen((v) => { const r = rowOf(v, EDIT); return !!r && r.open; });
      const b = rowOf(back, EDIT);
      check(!!b && b.open && b.expanded === 'true' && b.body && b.turn === '90deg', 'Enter on it shows the change again, the caret pointing down', b);
      check(!!b && b.held && b.line === `underline ${back.faint}` && /^none /.test(b.own), 'held by the keyboard, its count is underlined in 75% of its ink, with no ring of its own', b && { held: b.held, line: b.line, own: b.own, faint: back.faint });
      const ring = await c.f.evaluate(readRing, name(EDIT));
      check(!!ring && ring.focused && ring.visible && ring.content === '""' && ring.outline === back.ring && ring.outline.startsWith('solid '),
        `Dark 2026: held by the keyboard, it has the page's focus ring, the panel's accent (${back.ring})`, { ring, page: back.ring });
      check(!!ring && ring.left <= ring.count.left + tol(NEAR) && ring.right >= ring.caretRight - tol(NEAR) && ring.height >= ring.count.height - tol(NEAR)
        && near(ring.top + ring.height / 2, ring.count.top + ring.count.height / 2),
        'that ring round the count and the caret, past both their ends, as high as the count at least, on its middle', ring);
      await shot('claude-count-fold-06-focus-dark', { features: ['claude-count-fold'], part: common.EDITOR,
        expect: `A Claude Code conversation in Dark 2026. The row "Edit ${name(EDIT)}" shows its lines again; its "+1 −1", underlined in grey, and the caret after it, pointing down, are inside one thin blue rounded frame a little wider than both. Not: a second frame round the counts alone, an orange or yellow frame, the frame round the whole row.` });
      await page.keyboard.press(' ');
      const folded = await readWhen((v) => { const r = rowOf(v, EDIT); return !!r && !r.open; });
      check(!!rowOf(folded, EDIT) && rowOf(folded, EDIT).expanded === 'false', 'Space on it folds the change again', rowOf(folded, EDIT));
      await page.keyboard.press(' ');
      await readWhen((v) => { const r = rowOf(v, EDIT); return !!r && r.open; });
      await blur();
      await away();
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows, readRing };
