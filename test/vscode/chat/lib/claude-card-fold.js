// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of Claude Code's request card that says how many unchanged lines of its change are left out, as the Claude
 * Code panel's new look draws it with the part it draws the same row of a call with, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-card-fold.js).
 *
 * An Edit of plan.py whose lines 4 and 18 change, a blank line beside each and 13 lines between, waits for its answer:
 * the card shows the two changes and between them one row "13 unchanged lines", its words in the quiet ink at 0.85 of
 * the chat's size in the chat's font, not slanted and on one line, between a hairline of at most 12px before them and one
 * that runs to the end of the row, 8px from each, the row 10px in from each side; in a light and a high contrast theme
 * in those themes' quiet ink and hairline, the high contrast one's hairline its contrast border. Colours are compared
 * with what the page's own names for them resolve to there, lengths within half a pixel. The card is then declined.
 */
const C = require('./t2-cards');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-card-fold] Raise the rate and the limit of the plan.';

/* The open request card's rows ({ k: 'ctx' | 'add' | 'del' | 'gap', t }) and its row of unchanged lines left out,
   measured: its words, the colours of its words and of its hairlines, the hairlines' widths and flex, where its words
   begin, its size, font and style, and the colours, size and font the page's quiet ink, hairline, contrast border,
   small print and chat font resolve to there. Null while no card shows its change. */
function readFold() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => { const d = c.querySelector('.perm-diff'); return d && !d.hidden && d.getClientRects().length; });
  if (!card) return null;
  const diff = card.querySelector('.perm-diff');
  const rows = [...diff.querySelectorAll('.diff-row')].map((r) => {
    const k = r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx';
    const t = r.querySelector('.diff-text');
    return { k, t: t ? t.textContent : r.textContent.trim() };
  });
  const probe = (prop, expr) => { const s = document.createElement('span'); s.style[prop] = expr; diff.append(s); const v = getComputedStyle(s)[prop]; s.remove(); return v; };
  const gap = diff.querySelector('.diff-row.d-gap');
  let fold = null;
  if (gap) {
    const g = getComputedStyle(gap);
    const b = getComputedStyle(gap, '::before');
    const a = getComputedStyle(gap, '::after');
    const words = document.createRange();
    words.selectNodeContents([...gap.childNodes].find((x) => x.nodeType === 3) || gap);
    const box = gap.getBoundingClientRect();
    const w = words.getBoundingClientRect();
    fold = { text: gap.textContent, color: g.color, fontSize: parseFloat(g.fontSize), lineHeight: parseFloat(g.lineHeight), fontFamily: g.fontFamily, fontStyle: g.fontStyle,
      display: g.display, padding: g.padding, gap: g.columnGap, whiteSpace: g.whiteSpace, userSelect: g.userSelect,
      before: { content: b.content, border: `${b.borderTopWidth} ${b.borderTopStyle}`, color: b.borderTopColor, basis: b.flexBasis, grow: b.flexGrow, width: parseFloat(b.width) },
      after: { content: a.content, grow: a.flexGrow, border: `${a.borderTopWidth} ${a.borderTopStyle}`, color: a.borderTopColor },
      wordsAt: w.left - box.left, wordsWidth: w.width, height: box.height,
      quiet: probe('color', 'var(--cc-quiet)'), hairline: probe('color', 'var(--at-hairline)'), contrast: probe('color', 'var(--vscode-contrastBorder, transparent)'),
      muted: probe('color', 'var(--muted)'), small: parseFloat(probe('fontSize', 'calc(var(--vscode-chat-font-size, 13px) * .85)')),
      chatFont: probe('fontFamily', 'var(--vscode-chat-font-family, var(--vscode-font-family))') };
  }
  return { request: (card.querySelector('button[data-decision="allowOnce"]') || {}).dataset?.request || '', title: card.querySelector('.perm-title')?.textContent.replace(/\s+/g, ' ').trim() || '',
    rows, fold, onCard: diff.classList.contains('cc-card'), theme: document.body.dataset.vscodeThemeId || '', contrast: document.body.classList.contains('vscode-high-contrast') };
}

/* Scrolls the log so that the open card is in the middle. */
function bringIn() {
  const card = document.querySelector('#log .permission:not(.settled)');
  if (card) card.scrollIntoView({ block: 'center' });
  return !!card;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const said = (rows) => rows.map((r) => `${r.k}:${r.t}`);
/* Whether a border read as "<width> <style>" is a solid edge of 1px as the screen draws it (screen-px.js). */
const hairline = (border) => { const [w, style] = String(border).split(' '); return SP.isEdge(w, 1, PX) && style === 'solid'; };
/* The row of lines left out drawn as the panel's: not slanted, on one line, at 0.85 of the chat's size in the chat's
   font, between a hairline of at most 12px and one that runs on, 8px from each, 10px in, its words at 30px on a card
   this wide (10px, the short hairline's full 12px, 8px), as measured on the panel. */
const looks = (x) => !!x && x.display === 'flex' && x.padding === '0px 10px' && x.gap === '8px' && x.fontStyle === 'normal' && x.whiteSpace === 'nowrap' && x.userSelect === 'none'
  && near(x.fontSize, x.small) && x.fontFamily === x.chatFont
  && x.before.content === '""' && x.after.content === '""' && hairline(x.before.border) && hairline(x.after.border) && x.before.basis === '12px' && x.before.grow === '0'
  && x.after.grow === '1' && near(x.wordsAt, 30);
/* Its words in the quiet ink and its hairlines in the hairline colour of the theme (in a dark and a light theme not
   chat.css's muted grey, which is other than the quiet ink there). */
const inks = (x) => !!x && x.color === x.quiet && x.before.color === x.hairline && x.after.color === x.hairline;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { PLAN, DONE } = C.turnOf('claude-card-fold');
  C.putFiles(folder, { [PLAN.file]: PLAN.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in card fold' });
  if (!conv) return;
  const { f } = conv;
  const foldOf = () => f.evaluate(readFold);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // CF1. The Edit's card: its two changes and between them the count of the 13 unchanged lines, drawn as the panel's.
    const c1 = await until(async () => { const x = await foldOf(); return x && x.fold && /plan\.py/.test(x.title) ? x : null; }, 30000, 300) || await foldOf();
    if (!check(!!c1 && !!c1.fold, 'the Edit of plan.py asks with its card, its change shown', c1)) return;
    check(c1.onCard && JSON.stringify(said(c1.rows)) === JSON.stringify(['del:RATE = 0.05', 'add:RATE = 0.07', 'gap:13 unchanged lines', 'del:LIMIT = 100', 'add:LIMIT = 120']),
      'the card shows its two changes and "13 unchanged lines" between them, as the panel\'s card does', said(c1.rows));
    const g = c1.fold;
    check(looks(g), 'the card\'s row of lines left out: its words not slanted, on one line, at 0.85 of the chat\'s size in its font, between a hairline of 12px and one that runs on, 8px from each, 10px in', g);
    check(inks(g) && g.quiet !== g.muted, 'its words in the quiet ink and its hairlines in the hairline colour of the theme, not the muted grey', g);
    await f.evaluate(bringIn);
    await shot('card-fold-01-dark', { features: ['claude-card-fold'], part: C.EDITOR,
      expect: 'A Claude Code chat tab in a dark theme with the request card "Make this edit to plan.py?": its change box shows "RATE = 0.05" on red and "RATE = 0.07" on green, then a thin row "13 unchanged lines" in small grey words not slanted, with a short hairline before them and a long one after them to the right edge of the box, then "LIMIT = 100" on red and "LIMIT = 120" on green; then the answers. Not: a "⋯" before the words, slanted words, words in the code font, words with no hairline beside them.' });

    // CF2. A light and a high contrast theme: the same rows, the count in those themes' colours.
    const themes = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const pick = (ui, re) => { const x = all.find((e) => e.uiTheme === ui && re.test(e.path || "")); return x ? (x.id || x.label) : null; };
      return { light: pick("vs", /light_modern|light_plus/), contrast: pick("hc-black", /hc_black/) };`);
    if (check(!!themes && !!themes.light && !!themes.contrast, 'VS Code has its light and its high contrast theme to pick', themes)) {
      for (const which of ['light', 'contrast']) {
        changedTheme = true;
        await setTheme(themes[which]);
        const x = await until(async () => { const v = await foldOf(); return v && v.theme === themes[which] && v.fold && v.fold.color !== g.color ? v : null; }, 20000, 300) || await foldOf();
        const xf = x && x.fold;
        check(!!x && JSON.stringify(said(x.rows)) === JSON.stringify(said(c1.rows)) && looks(xf), `with the ${which} theme ${themes[which]} the card shows the same rows, its count drawn alike`,
          x && { rows: said(x.rows), fold: xf });
        check(inks(xf) && xf.color !== g.color && (which !== 'contrast' || (x.contrast && xf.hairline === xf.contrast)),
          which === 'contrast' ? "and in the high contrast theme's quiet ink, its hairlines the theme's contrast border" : "and in the light theme's quiet ink and hairline", xf);
        await f.evaluate(bringIn);
        const look = { features: ['claude-card-fold'], part: C.EDITOR };
        if (which === 'light') {
          await shot('card-fold-02-light', { ...look,
            expect: 'The window in a light theme. The card "Make this edit to plan.py?": between the RATE and the LIMIT lines a thin row "13 unchanged lines" in small mid-grey words between two faint dark hairlines. Not: light grey words or hairlines meant for a dark page, slanted words, a "⋯".' });
        } else {
          await shot('card-fold-03-high-contrast', { ...look,
            expect: 'The window in the high contrast theme, black. The card "Make this edit to plan.py?": between the RATE and the LIMIT lines a thin row "13 unchanged lines" in small light words between two light blue hairlines, the theme\'s contrast border. Not: grey hairlines that vanish on black, slanted words, a "⋯".' });
        }
      }
      await setTheme(themeWas);
      changedTheme = false;
      const back = await until(async () => { const v = await foldOf(); return v && v.fold && v.fold.color === g.color ? v : null; }, 20000, 300);
      check(!!back, 'with the first theme back the card\'s count has its colours again', back || await foldOf());
    }

    // CF3. Declined: the turn ends with its reply.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="deny"][data-request="${c1.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.cards.length && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'declined, the card goes and the turn ends with its reply, the page logging no error',
      ended && { cards: ended.cards.length, broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, PLAN.file) === PLAN.before, 'the declined edit was not made', C.fileText(folder, PLAN.file));
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readFold };
