// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's own icons on a Claude Code page (media/claude-panel-icons.css), for test/vscode/chat/run.js on
 * the stand-in claude program, in Dark Modern, Light Modern and Default High Contrast:
 *   a long command's card  (helper/stand-in-turns/claude-command-cap.js) "More" with the panel's small arrow down, and
 *                          up once the box is at its end: the chat's size less 1px to an even size (12px at 13px), in
 *                          the quiet ink, 3px after the word, its foot .3em of the word's size less half its own size
 *                          under the word's baseline and 1px higher; the ↳ before "More" and before each line the
 *                          command wraps to, the panel's hooked arrow; the fold button's caret down, and up once the
 *                          card is folded, 16px in the button's colour
 *   an MCP tool's card     (claude-mcp-wrap.js) the second answer's small caret in the answer's colour
 *   a new file's card (claude-diff-cap.js) "N more lines" with the small arrow down, placed as the arrow of "More" is a
 *   question's card (claude-ask-long.js) "N more options" with the small arrow, placed as the arrow of "More" is; the
 *   fold
 *                          button's caret down, and up once the card is folded, and the cancel button's cross, 16px in
 *                          the buttons' colour, with no glyph of the icon font drawn; Cancel then cancels the question
 * Each mark's mask is the panel's drawing, compared as SVG text; colours as the theme's tokens come to on the page;
 * lengths within half a pixel, or a screen pixel where the window is zoomed out. DRAWN is also what the steps of the
 * trust line and of a command's unusual characters compare their warning with. The theme, the channel setting, the
 * place kept for a grant and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');
const { WRAP } = require('../helper/stand-in-turns/claude-mcp-wrap');
const DIFF = require('../helper/stand-in-turns/claude-diff-cap');
const { ASK } = require('../helper/stand-in-turns/claude-ask-long');

/* The panel's drawings, as the SVG text of a mask: its icon table's 16-unit ones, stroked as it strokes the size the
   page shows each at, and its hooked arrow (newLook.css). */
const svg = (width, inner) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='${width}'`
  + ` stroke-linecap='round' stroke-linejoin='round'>${inner}</svg>`;
const DRAWN = Object.freeze({
  arrowDown: svg('1.67', "<path d='M8 2.625L8 13M12 9L8 13L4 9'/>"),
  arrowUp: svg('1.67', "<path d='M8 13.375L8 3M4 7L8 3L12 7'/>"),
  caretDown: svg('1.25', "<path d='M4 6L8 10L12 6'/>"),
  caretUp: svg('1.25', "<path d='M4 10L8 6L12 10'/>"),
  caretDownSmall: svg('1.67', "<path d='M4 6L8 10L12 6'/>"),
  x: svg('1.25', "<path d='M3.625 3.62L12.375 12.38M12.375 3.62L3.625 12.38'/>"),
  warning: svg('1.25', "<path d='M13.196 9.45L10.163 4.65L10.163 4.65C9.445 3.52 9.086 2.95 8.627 2.75C8.226 2.58 7.773 2.58 7.373 2.75C6.914 2.95 6.555 3.52 5.836 4.65L2.804 9.45C2 10.73 1.588 11.37 1.629 11.9C1.664 12.36 1.897 12.78 2.268 13.06C2.694 13.37 3.451 13.37 4.967 13.37L11.033 13.37C12.549 13.37 13.306 13.37 13.732 13.06C14.103 12.78 14.336 12.36 14.371 11.9C14.412 11.37 14 10.73 13.196 9.45Z'/>"
    + "<line x1='8' y1='6.13' x2='8' y2='7.88'/><circle cx='8' cy='10.5' r='0.375' fill='black'/>"),
  hook: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 -4 16 26' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'>"
    + "<path transform='matrix(-1 0 0 1 16 0)' d='M13.375 3.625L13.375 6.575C13.375 7.555 13.375 8.045 13.184 8.419C13.016 8.749 12.749 9.016 12.419 9.184C12.045 9.375 11.555 9.375 10.575 9.375L2.625 9.375M5.625 12.375L2.625 9.375L5.625 6.375'/></svg>",
});
/* The SVG text of a computed mask-image: a data: URL of an SVG, decoded. */
const svgOf = (v) => { try { return decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, '')); } catch (_) { return String(v || ''); } };

const EDITOR = common.EDITOR;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';
const CARD = '.permission:not(.settled)';
const QUESTION = '.question.cc-ask.docked:not(.settled)';

/* In the page: each mark `spec` names ({ key: [selector, pseudo, ink, placed] }), the first shown: its mask's SVG text,
   its size, box and fill, the glyph its ::before draws, and `ink` as the page makes it (a CSS colour, or `of:<selector>`
   for that element's text colour). `placed` measures how the mark sits after the words before it: from their end, and
   from their baseline to its foot, with the words' size. */
function readMarks(spec) {
  const probe = document.createElement('span');
  document.body.append(probe);
  const ink = (expr) => {
    if (expr.startsWith('of:')) { const e = [...document.querySelectorAll(expr.slice(3))].find((x) => x.getClientRects().length); return e ? getComputedStyle(e).color : ''; }
    probe.style.color = ''; probe.style.color = expr; return getComputedStyle(probe).color;
  };
  const decode = (v) => { try { return decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, '')); } catch (_) { return String(v || ''); } };
  const out = { chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, inner: innerWidth };
  for (const [key, [sel, pseudo, want, placed]] of Object.entries(spec)) {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
    if (!e) { out[key] = null; continue; }
    const s = getComputedStyle(e, pseudo || null);
    const r = e.getBoundingClientRect();
    const m = { svg: decode(s.maskImage || s.webkitMaskImage), w: parseFloat(s.width), h: parseFloat(s.height), bg: s.backgroundColor, want: want ? ink(want) : '',
      glyph: pseudo ? '' : getComputedStyle(e, '::before').content, cls: typeof e.className === 'string' ? e.className : '', rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } };
    if (placed) {
      const before = e.previousSibling;
      const range = document.createRange();
      if (before) range.selectNodeContents(before);
      const words = before ? [...range.getClientRects()].pop() : null;
      const base = document.createElement('span');
      base.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      e.parentNode.insertBefore(base, e);
      const line = base.getBoundingClientRect().bottom;
      base.remove();
      m.placed = { gap: words ? r.left - words.right : null, drop: line - r.bottom, em: parseFloat(s.fontSize) };
    }
    out[key] = m;
  }
  probe.remove();
  return out;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && SP.near(a, b, PX, d);
/* The panel's small icon at a chat text of `px` pixels: 1px less, down to an even size, from 10 to 24. */
const smallAt = (px) => Math.min(24, Math.max(10, Math.floor((px - 1) / 2) * 2));
/* Where the panel's small arrow sits after the words it follows: 3px from their end, its foot .3em of their size less
   half its size under their baseline and 1px higher (CSS round() to the pixel, halves up). */
const dropFor = (em, size) => Math.round(0.3 * em - size / 2) + 1;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'panel-icons');
  if (!c) return;
  let placeWas;
  let placeSet = false;
  const inTheme = async (id, kind) => {
    await theme(id);
    return !!(await until(() => c.f.evaluate((k) => document.body.classList.contains(k) || null, kind), 15000, 100));
  };
  const read = (spec) => c.f.evaluate(readMarks, spec);
  /* Waits until every mark of `spec` shows and `ok` holds of what was read: what was read, or the last read. */
  const settle = async (spec, ok = () => true, ms = 5000) => (await until(async () => { const x = await read(spec); return Object.keys(spec).every((k) => x[k]) && ok(x) ? x : null; }, ms, 100)) || read(spec);
  /* Checks mark `m` (`what`): its mask is drawing `name`, `size` square when given, filled in its ink. */
  const mark = (m, name, size, what) => check(!!m && m.svg === DRAWN[name] && (size === null || (near(m.w, size) && near(m.h, size))) && !!m.want && m.bg === m.want,
    `${what}: the panel's drawing${size === null ? '' : `, ${size}px square`}, in ${m && m.want ? m.want : 'its ink'}`, m && { svg: m.svg, w: m.w, h: m.h, bg: m.bg, want: m.want, cls: m.cls });
  /* Checks that the small arrow `m` (`what`) sits after its words as the panel places it. */
  const placed = (m, size, what) => {
    const d = m && m.placed ? dropFor(m.placed.em, size) : NaN;
    return check(!!m && !!m.placed && near(m.placed.gap, 3) && near(m.placed.drop, d),
      `${what}: 3px after the words, its foot ${d >= 0 ? `${d}px over` : `${-d}px under`} their baseline (.3em of ${m && m.placed ? m.placed.em : '?'}px less half of ${size}px, and 1px up)`, m && m.placed);
  };
  /* Runs `each(name, kind)` in the three themes, Dark Modern last. */
  const themes = async (each) => {
    for (const [name, id, kind] of [...THEMES.slice(1), THEMES[0]]) {
      if (!check(await inTheme(id, kind), `the page follows ${id}`)) continue;
      await each(name, kind);
    }
  };
  const deny = async () => {
    const b = c.f.locator(`${CARD} .perm-actions > button[data-decision="deny"]`).first();
    if (!(await b.count())) return false;
    await b.click();
    return true;
  };
  try {
    if (!check(await inTheme('Default Dark Modern', 'vscode-dark'), 'the page follows Default Dark Modern')) return;
    placeWas = await c.f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);
    placeSet = true;
    const small = (x) => smallAt(x.chat);

    // PI1. A long command's card: "More" with the arrow down, the ↳ before it and before the wrapped lines, the fold caret.
    await c.send(`[turn:claude-command-cap] tall=3000`);
    const COMMAND = {
      arrow: [`${CARD} .cmd-more > .cmd-more-arrow`, null, 'var(--cc-quiet)', true],
      goesOn: [`${CARD} > .cmd-row[data-goes-on] > .cmd-more`, '::before', 'var(--cc-control-border)'],
      wraps: [`${CARD} .perm-what.mono > .cmd-line`, '::after', 'var(--cc-control-border)'],
      fold: [`${CARD} .perm-fold`, '::before', 'of:.permission:not(.settled) .perm-fold'],
    };
    const first = await settle(COMMAND, (x) => /\bcc-arrow-down\b/.test(x.arrow.cls), 30000);
    if (!check(!!first.arrow && /\bcc-arrow-down\b/.test(first.arrow.cls), 'the turn asks to run a long run of letters, its card holding it with "More" and an arrow down under the box', first)) return;
    await themes(async (name) => {
      const x = await settle(COMMAND, (y) => y.arrow.bg === y.arrow.want && y.fold.bg === y.fold.want);
      mark(x.arrow, 'arrowDown', small(x), `"More"'s arrow (${name})`);
      placed(x.arrow, small(x), `"More"'s arrow (${name})`);
      mark(x.goesOn, 'hook', null, `the ↳ before "More" (${name})`);
      mark(x.wraps, 'hook', null, `the ↳ before the lines the command wraps to (${name})`);
      mark(x.fold, 'caretDown', 16, `the open card's fold button (${name})`);
      if (name === 'dark') {
        await pointerAway(page, c.f, until);
        await shot('claude-panel-icons-01-command-dark', { features: ['claude-panel-icons'], part: EDITOR,
          expect: 'A Claude Code tab in Dark Modern with the card "Allow this bash command?" over the message box. At the card\'s top right a small grey caret pointing down, two thin strokes meeting in a point. In the command box a long run of the letters abcdefghij wrapped over many lines, a small grey hooked arrow (a short stroke down, then right, with an arrowhead) before each line after the first. Under the box a row: a hooked arrow, "More", and right after it a small grey arrow pointing down, a straight shaft with a two-stroke head, its foot level with the bottom of the letters. Not: a solid or filled chevron, an arrow drawn with the icon font\'s thicker strokes, or a box or question mark where a mark should be.' });
      }
    });
    /* Folded to its title, the caret points up; open again, down. */
    await c.f.locator(`${CARD} .perm-fold`).first().click();
    const folded = await settle({ fold: [`.permission.folded:not(.settled) .perm-fold`, '::before', 'of:.permission.folded:not(.settled) .perm-fold'] });
    mark(folded.fold, 'caretUp', 16, 'the folded card\'s fold button');
    await c.f.locator(`${CARD} .perm-fold`).first().click();
    const open = await settle(COMMAND, (x) => x.fold.svg === DRAWN.caretDown);
    check(!!open.fold && open.fold.svg === DRAWN.caretDown, 'open again, its caret points down', open.fold);
    /* At the box's end the arrow points up. */
    await c.f.evaluate((sel) => { const b = document.querySelector(sel); b.scrollTop = b.scrollHeight; }, `${CARD} .perm-what.mono`);
    const end = await settle(COMMAND, (x) => /\bcc-arrow-up\b/.test(x.arrow.cls));
    mark(end.arrow, 'arrowUp', small(end), '"More"\'s arrow at the box\'s end');
    placed(end.arrow, small(end), '"More"\'s arrow at the box\'s end');
    await deny();
    check(!!(await c.ended(CAP.done)), 'denied, the command\'s turn ends', await c.state());

    // PI2. An MCP tool's card: the second answer's small caret.
    await c.send(`[turn:claude-mcp-wrap] Read the problems.`);
    const ANSWER = { caret: [`${CARD} .perm-actions > button[data-decision] > .perm-more`, '::before', `of:${CARD} .perm-actions > button[data-decision]:has(> .perm-more)`] };
    const mcp = await settle(ANSWER, () => true, 30000);
    if (check(!!mcp.caret, 'the turn asks to call getDiagnostics, its card\'s second answer ending in an arrow', mcp)) {
      await themes(async (name) => {
        const x = await settle(ANSWER, (y) => y.caret.bg === y.caret.want);
        mark(x.caret, 'caretDownSmall', small(x), `the second answer's arrow (${name})`);
      });
      await deny();
      check(!!(await c.ended(WRAP.done)), 'denied, the MCP tool\'s turn ends', await c.state());
    }

    // PI3. A new file's card: "N more lines" with the small arrow down. The file is not there yet, whatever an earlier
    // step wrote.
    fs.rmSync(path.join(folder, DIFF.CAP.list), { force: true });
    fs.mkdirSync(path.join(folder, path.dirname(DIFF.CAP.plan)), { recursive: true });
    fs.writeFileSync(path.join(folder, DIFF.CAP.plan), DIFF.CAP.planBefore);
    await c.send('[turn:claude-diff-cap] Write the list, grow the plan and fetch the page.');
    const LINES = { arrow: [`${CARD} .box-more > .box-more-arrow`, null, 'var(--cc-quiet)', true] };
    const diff = await settle(LINES, (x) => /\bcc-arrow-down\b/.test(x.arrow.cls), 30000);
    if (check(!!diff.arrow, 'the turn asks to write a new file of 24 lines, its card holding them with "N more lines" under the box', diff)) {
      await themes(async (name) => {
        const x = await settle(LINES, (y) => y.arrow.bg === y.arrow.want);
        mark(x.arrow, 'arrowDown', small(x), `"N more lines"'s arrow (${name})`);
        placed(x.arrow, small(x), `"N more lines"'s arrow (${name})`);
      });
    }
    /* Each request is denied in turn; the test waits for the next card, or the turn's end, once the denied one has
       gone. */
    const DENY = `${CARD} .perm-actions > button[data-decision="deny"]`;
    for (let n = 0; n < 3; n++) {
      const asking = await c.f.evaluate((s) => { const b = document.querySelector(s); return b ? b.dataset.request || '' : null; }, DENY);
      if (asking === null) break;
      await deny();
      await until(() => c.f.evaluate(([s, id]) => { const b = document.querySelector(s); return document.body.dataset.status === 'idle' || (!!b && b.dataset.request !== id) || null; }, [DENY, asking]), 15000, 100);
    }
    check(!!(await c.ended(DIFF.DONE)), 'once its three requests are denied, the turn ends', await c.state());

    // PI4. A question's card: "N more options" with the small arrow, the fold caret and the cancel cross.
    await c.send('[turn:claude-ask-long] Ask two long questions.');
    const ASKED = {
      arrow: [`${QUESTION} .q-more-step > .q-more-arrow`, null, 'var(--at-ink-quiet)', true],
      fold: [`${QUESTION} .q-card-fold > .codicon`, null, `of:${QUESTION} .q-card-fold`],
      close: [`${QUESTION} .q-card-close > .codicon`, null, `of:${QUESTION} .q-card-close`],
    };
    const asked = await settle(ASKED, (x) => /\bcc-arrow-down\b/.test(x.arrow.cls), 30000);
    if (!check(!!asked.arrow && !!asked.fold && !!asked.close, 'the turn asks two long questions, the card over the box with "N more options" under its answers', asked)) return;
    await themes(async (name) => {
      const x = await settle(ASKED, (y) => y.arrow.bg === y.arrow.want && y.fold.bg === y.fold.want && y.close.bg === y.close.want);
      mark(x.arrow, 'arrowDown', small(x), `"N more options"'s arrow (${name})`);
      placed(x.arrow, small(x), `"N more options"'s arrow (${name})`);
      mark(x.fold, 'caretDown', 16, `the question card's fold button (${name})`);
      mark(x.close, 'x', 16, `the question card's cancel button (${name})`);
      check(!!x.fold && !!x.close && x.fold.glyph === 'none' && x.close.glyph === 'none', `the icon font's glyphs are not drawn in them (${name})`, { fold: x.fold && x.fold.glyph, close: x.close && x.close.glyph });
      if (name === 'light') {
        await pointerAway(page, c.f, until);
        await shot('claude-panel-icons-02-question-light', { features: ['claude-panel-icons'], part: EDITOR,
          expect: 'A Claude Code tab in Light Modern with a question card over the message box: the headers "Alpha" and "Beta" at its top, and at its top right a small grey caret pointing down and, after it, a small grey cross of two thin straight strokes. Under the long question\'s answers a row "N more options" (N a small number) and right after it a small grey arrow pointing down, a straight shaft with a two-stroke head. Not: the icon font\'s chevron or its heavier X, a filled triangle, or an empty box or question mark where a mark should be.' });
      }
    });
    await c.f.locator(`${QUESTION} .q-card-fold`).first().click();
    const shut = await settle({ fold: [`.question.cc-ask.q-folded:not(.settled) .q-card-fold > .codicon`, null, `of:.question.cc-ask.q-folded:not(.settled) .q-card-fold`] },
      (x) => x.fold.svg === DRAWN.caretUp);
    mark(shut.fold, 'caretUp', 16, 'the folded question card\'s fold button');
    await pointerAway(page, c.f, until);
    await shot('claude-panel-icons-03-question-folded-dark', { features: ['claude-panel-icons'], part: EDITOR,
      expect: 'A Claude Code tab in Dark Modern with the question card folded to one line over the message box: its headers, "Waiting for your answer…" in grey and at the right a small grey caret pointing up, two thin strokes meeting in a point. Not: a caret pointing down, the icon font\'s chevron, or the answers shown.' });
    await c.f.locator(`.question.cc-ask.q-folded:not(.settled) .q-card-fold`).first().click();
    await settle(ASKED, (x) => x.fold.svg === DRAWN.caretDown);
    await c.f.locator(`${QUESTION} .q-card-close`).first().click();
    const ended = await c.ended(ASK.refused);
    check(!!ended, 'the cross cancels the question, and the turn ends', await c.state());
    common.drewCleanly(check, ended, 'the panel\'s icons');
  } finally {
    if (placeSet) await c.f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMarks, DRAWN, svgOf };
