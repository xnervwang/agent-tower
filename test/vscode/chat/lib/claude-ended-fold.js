// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How an edit's or a write's call ended and the arrow after it, on a Claude Code page, for test/vscode/chat/run.js, on
 * the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-ended-fold.js), as the Claude Code
 * panel's new look draws that row (chat/media/claude-ended-fold.js, claude-ended-fold.css), in Dark 2026, Light 2026 and
 * the two high contrast themes:
 *   a declined Edit, a Write whose result is only the program's line for a stop, an Edit left running when the turn
 *   ended
 *              the pill (Declined, Stopped, Stopped) and after it the new look's caret, one button named
 *              "Declined, diff" (and so on), expanded, in the tab order; the caret the panel's small icon, square and
 *              about the size of the words, clear after the pill and close to it, inside its row, on the pill's middle,
 *              in the row's quiet ink, pointing down; the row's own arrow not drawn, nor one before the pill under the pointer
 *   the Edit that went through
 *              its counts and the same caret after them, the count's button, named "1 line added, 1 removed, diff"
 *   the declined command
 *              no such button: the pill alone
 * A click on the declined Edit's button folds its change and turns the caret right; Enter on it opens it again, Space
 * folds it; held by the keyboard it has the page's focus ring round the pill and the caret, past their ends and on their
 * middle, in the panel's accent.
 * Each colour is compared with what the theme's variables give on the page. The theme and the tab are put back as they
 * were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { DECLINED, CUT, DONE, BASH, LEFT, END } = require('../helper/stand-in-turns/claude-ended-fold');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, what the variables the button is drawn with give on it, and each call row: its file or words, its
   state's words and attributes, the boxes of its state and its caret, the caret's ink and turn, its own arrow, the
   arrow before its state, the right edge of its words' column, and whether its box shows. */
function readRows() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const shows = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
  const body = getComputedStyle(document.body);
  const chat = parseFloat(body.getPropertyValue('--vscode-chat-font-size')) || 13;
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head.querySelector(':scope > .tool-state');
    const caret = state && state.querySelector(':scope > .ended-caret');
    const chev = head.querySelector(':scope > .chev');
    const cs = caret && getComputedStyle(caret);
    const before = state && getComputedStyle(state, '::before');
    const hs = getComputedStyle(head);
    return {
      tool: (head.querySelector('.tool-name') || {}).textContent || '', summary: (head.querySelector('.tool-summary') || {}).textContent || '', open: row.classList.contains('open'),
      words: state ? state.textContent : '', role: state && state.getAttribute('role'), label: state && state.getAttribute('aria-label'),
      expanded: state && state.getAttribute('aria-expanded'), tab: state && state.getAttribute('tabindex'), folds: !!state && state.classList.contains('ended-fold'),
      state: box(state), caret: box(caret), stroke: cs && cs.stroke, turn: cs && cs.rotate, carets: state ? state.querySelectorAll('.ended-caret').length : 0,
      chev: chev ? { hidden: chev.hidden, display: getComputedStyle(chev).display, glyph: getComputedStyle(chev, '::before').content } : null,
      before: before ? before.content : null, column: r2(head.getBoundingClientRect().right - parseFloat(hs.paddingRight)), headRight: r2(head.getBoundingClientRect().right),
      body: shows(row.querySelector(':scope > .tool-body')),
    };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat, quiet: colour('var(--cc-quiet)'), ring: (() => { const p = document.createElement('span'); p.style.outline = 'var(--at-focus-outline)'; document.body.append(p);
      const s = getComputedStyle(p); const v = `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; p.remove(); return v; })(), rows };
}

/* The focus edge of the button of the row of file `name`: its outline and box, and whether the button holds the focus. */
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
    top: r2(s.top + s.height / 2 - h / 2), pill: { left: r2(s.left), top: r2(s.top), height: r2(s.height) }, caretRight: r2(caret.right) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  for (const e of [DECLINED, DONE, LEFT]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  const name = (e) => path.basename(e.file);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  const c = await common.open(t, 'ended-fold');
  if (!c) return;
  try {
    await c.send('[turn:claude-ended-fold]');
    const ended = await c.ended(END);
    check(!!ended, 'the turn ends after its five calls', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows and their words');
    const near = (a, b) => SP.near(a, b, PX, NEAR);
    /* Whether focus ring `ring` (readRing) goes round the pill and the caret: past both their ends, as high as the pill
       at least, on its middle. */
    const round = (ring) => ring.left <= ring.pill.left + tol(NEAR) && ring.right >= ring.caretRight - tol(NEAR) && ring.height >= ring.pill.height - tol(NEAR)
      && near(ring.top + ring.height / 2, ring.pill.top + ring.pill.height / 2);
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 100);
    };
    const blur = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      await blur();
      await away();
      const got = await until(async () => { const v = await c.f.evaluate(readRows); return v.theme === tag && v.rows.length >= 5 ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag, `${themeName}: the page is in the theme`, got.theme);
      const row = (summary) => got.rows.find((r) => r.summary === summary) || null;

      for (const [e, words] of [[DECLINED, 'Declined'], [CUT, 'Stopped'], [LEFT, 'Stopped']]) {
        const r = row(name(e));
        const what = `${themeName}: the ${r && r.tool} of ${name(e)} that ended ${words}`;
        check(!!r && r.words === words && r.folds && r.role === 'button' && r.label === `${words}, diff` && r.tab === '0' && r.expanded === 'true' && r.open,
          `${what} is one button named "${words}, diff", in the tab order, expanded while its change shows`, r);
        check(!!r && r.carets === 1 && !!r.caret && near(r.caret.width, r.caret.height) && r.caret.width >= got.chat * 0.6 && r.caret.width <= got.chat * 1.2,
          `${what} has one caret after its pill, a small square icon about the size of the words`, r && { carets: r.carets, caret: r.caret, chat: got.chat });
        const after = r && r.caret ? r.caret.left - r.state.right : null;
        check(!!r && !!r.caret && after >= -tol(NEAR) && after <= got.chat && r.caret.right <= r.headRight + tol(NEAR),
          `${what}: the caret clear after the pill and close to it, inside its row`,
          r && { state: r.state, caret: r.caret, column: r.column, head: r.headRight });
        check(!!r && !!r.caret && near((r.caret.top + r.caret.bottom) / 2, (r.state.top + r.state.bottom) / 2), `${what}: the caret on the pill's middle`, r && { state: r.state, caret: r.caret });
        check(!!r && r.stroke === got.quiet && r.turn === '90deg', `${what}: the caret in the row's quiet ink, pointing down`, r && { stroke: r.stroke, quiet: got.quiet, turn: r.turn });
        check(!!r && !!r.chev && r.chev.hidden && r.chev.display === 'none', `${what}: the row's own arrow is not drawn`, r && r.chev);
      }
      const done = row(name(DONE));
      check(!!done && done.folds && done.role === 'button' && done.label === '1 line added, 1 removed, diff' && done.carets === 1 && !!done.chev && done.chev.display === 'none',
        `${themeName}: the Edit that went through has its counts and the caret after them, the count's button named for them`, done);
      const bash = got.rows.find((r) => r.tool === 'Bash') || null;
      check(!!bash && bash.words === 'Declined' && !bash.folds && bash.role !== 'button' && bash.carets === 0, `${themeName}: the declined command's pill has no caret: it has no change to fold`, bash);

      const opts = { features: ['claude-ended-fold'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${themeName}. The rows "Edit ${name(DECLINED)}" with "Declined", "Write ${name(CUT)}" with "Stopped" and "Edit ${name(LEFT)}" with "Stopped" each end in a small rounded pill ${tag.startsWith('high-contrast') ? "outlined in the theme's border colour" : 'on a faint fill'} with a thin ${tag.startsWith('high-contrast') ? 'dim' : 'grey'} caret after it pointing down, not cut at the row's right end, and their lines under them. "Edit ${name(DONE)}" has its counts with an arrow after them. "Bash ${BASH.description}" has "Declined" in a pill with nothing after it. Not: an arrow before a pill, two arrows on one row, a pill with nothing after it on an Edit or a Write row.` };
      if (tag === 'dark') await shot('claude-ended-fold-01-dark', opts);
      else if (tag === 'light') await shot('claude-ended-fold-04-light', opts);
      else if (tag === 'high-contrast') await shot('claude-ended-fold-05-high-contrast', opts);
      else await shot('claude-ended-fold-06-high-contrast-light', opts);

      if (tag === 'dark') {
        /* Pointed at, no arrow before the pill: the caret is the row's only one. */
        const decl = c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: name(DECLINED) }) }).first();
        await decl.hover();
        const over = await c.f.evaluate(readRows);
        const o = over.rows.find((r) => r.summary === name(DECLINED));
        check(!!o && (o.before === 'none' || o.before === 'normal'), 'Dark 2026: pointed at, the declined Edit draws no arrow before its pill', o && o.before);
        /* As the Claude Code panel's row of an edit you declined: it keeps its change, and Open diff with it. */
        const diffBtn = await c.f.evaluate((n) => {
          const head = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((h) => (h.querySelector('.tool-summary') || {}).textContent === n);
          const b = head && head.querySelector(':scope > .tool-open-diff');
          if (!b) return null;
          const give = 1 / window.devicePixelRatio > 1 ? 1 / window.devicePixelRatio : 0.5;
          const cs = getComputedStyle(b), r = b.getBoundingClientRect(), p = head.querySelector(':scope > .tool-state').getBoundingClientRect(), h = head.getBoundingClientRect();
          return { hidden: b.hidden, display: cs.display, opacity: cs.opacity, width: Math.round(r.width), title: b.title, over: head.matches(':hover'),
            clear: r.right <= p.left + give || r.left >= p.right - give, inside: r.left >= h.left - give && r.right <= h.right + give };
        }, name(DECLINED));
        check(!!diffBtn && diffBtn.over && !diffBtn.hidden && diffBtn.display !== 'none' && diffBtn.opacity === '1' && diffBtn.width > 0 && diffBtn.clear && diffBtn.inside && diffBtn.title === 'Open diff',
          'Dark 2026: pointed at, the declined Edit shows Open diff, inside its row and clear of its pill', diffBtn);
        await away();

        const button = c.f.getByRole('button', { name: 'Declined, diff', exact: true });
        check(await button.count() === 1, 'a screen reader finds one button "Declined, diff"', await button.count());
        await button.click();
        const shut = await until(async () => { const v = await c.f.evaluate(readRows); const r = v.rows.find((x) => x.summary === name(DECLINED)); return r && !r.open ? r : null; }, 5000, 100);
        check(!!shut && shut.expanded === 'false' && !shut.body && shut.turn === 'none', 'a click on it folds the change away, and the caret points right', shut);
        await blur();
        await away();
        await shot('claude-ended-fold-02-folded-dark', { features: ['claude-ended-fold'], part: common.EDITOR,
          expect: `A Claude Code conversation in Dark 2026. The row "Edit ${name(DECLINED)}" ends in a small rounded "Declined" pill with a thin grey caret after it pointing right, and no lines under the row. The rows "Write ${name(CUT)}" and "Edit ${name(LEFT)}", each with "Stopped", have the same pill with a caret pointing down and their lines under them. "Edit ${name(DONE)}" has its green and red counts with an arrow after them. "Bash ${BASH.description}" has "Declined" alone. Not: an arrow before any pill, two arrows on a row, a pill flush with the column's right edge.` });

        await button.focus();
        await page.keyboard.press('Enter');
        const back = await until(async () => { const v = await c.f.evaluate(readRows); const r = v.rows.find((x) => x.summary === name(DECLINED)); return r && r.open ? r : null; }, 5000, 100);
        check(!!back && back.expanded === 'true' && back.body && back.turn === '90deg', 'Enter on it shows the change again, the caret pointing down', back);
        const ring = await c.f.evaluate(readRing, name(DECLINED));
        check(!!ring && ring.focused && ring.visible && ring.content === '""' && ring.outline === got.ring && ring.outline.startsWith('solid '),
          `Dark 2026: held by the keyboard, it has the page's focus ring, the panel's accent (${got.ring})`, { ring, page: got.ring });
        check(!!ring && round(ring),
          'that edge round the pill and the caret, past both their ends, as high as the pill at least, on its middle', ring);
        await shot('claude-ended-fold-03-focus-dark', { features: ['claude-ended-fold'], part: common.EDITOR,
          expect: `A Claude Code conversation in Dark 2026. The row "Edit ${name(DECLINED)}" shows its lines again, and its "Declined" pill and the caret after it, pointing down, are inside one thin blue rounded frame a little wider than both. Not: the frame round the pill alone, nor round the whole row.` });
        await page.keyboard.press(' ');
        const folded = await until(async () => { const v = await c.f.evaluate(readRows); const r = v.rows.find((x) => x.summary === name(DECLINED)); return r && !r.open ? r : null; }, 5000, 100);
        check(!!folded && folded.expanded === 'false', 'Space on it folds the change again', folded);
        await page.keyboard.press(' ');
        await until(async () => { const v = await c.f.evaluate(readRows); const r = v.rows.find((x) => x.summary === name(DECLINED)); return r && r.open ? r : null; }, 5000, 100);
        await blur();
        await away();
      } else {
        /* Held by the keyboard in this theme: folded and shown again with Enter, then its ring read. */
        const button = c.f.getByRole('button', { name: 'Declined, diff', exact: true });
        const openIs = (want) => until(async () => { const v = await c.f.evaluate(readRows); const r = v.rows.find((x) => x.summary === name(DECLINED)); return r && r.open === want ? r : null; }, 5000, 100);
        await button.focus();
        await page.keyboard.press('Enter');
        await openIs(false);
        await page.keyboard.press('Enter');
        await openIs(true);
        const ring = await c.f.evaluate(readRing, name(DECLINED));
        check(!!ring && ring.visible && ring.outline === got.ring && ring.outline.startsWith('solid ') && round(ring),
          `${themeName}: held by the keyboard, the page's focus ring, the panel's accent (${got.ring}), round the pill and the caret`, { ring, page: got.ring });
        await blur();
        await away();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows, readRing };
