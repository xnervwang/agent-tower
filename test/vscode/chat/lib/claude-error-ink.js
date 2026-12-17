// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The severity of an error in a getDiagnostics call's box on a Claude Code page, in the Claude Code panel's error ink,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-error-ink.js): the turn calls
 * the editor's getDiagnostics, whose result lists one error, and the box shows the file, then the problem's place, the
 * word Error, its message and its source. The word is read in the Dark 2026, Light 2026, Dark Modern, Light Modern and
 * both high contrast themes and compared with the colour the panel's own formula gives from the theme's error colour,
 * worked out in the page apart from the page's CSS (INK), a channel off by one at most; in Dark 2026 it is also the
 * colour the panel draws there, and not the theme's error colour itself. The word keeps the box's 12px on lines 18px
 * high, within half a pixel, and the message beside it stays in the text colour. The problems are on the call's box
 * itself, with no code block's fill under them, as the panel lists them; in Dark 2026 and Light 2026 the box's fill is
 * the panel's. The theme the window had is put back at the end.
 */
const C = require('./t2-cards');
const SP = require('./screen-px');
const { ERR } = C.turnOf('claude-error-ink');

const MESSAGE = '[turn:claude-error-ink] Read the problems.';
/* Each theme by its id and the kind of theme it is, each one of a kind or an error colour other than the one before. */
const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Dark Modern', 'dark'], ['Light Modern', 'light'],
  ['Default High Contrast', 'hc'], ['Default High Contrast Light', 'hc-light']]);
/* The class VS Code gives a page's body in each kind of theme. */
const KIND_CLASS = Object.freeze({ dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast', 'hc-light': 'vscode-high-contrast-light' });

/* The panel's formulas for its error colour ($E) from the theme's ($E0), and for words in it over the page's ground
   ($G), in each kind of theme. */
const DARK_HUE = 'max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1))';
const ANY_ERROR = 'oklch(from $E0 max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1)))';
const INK = Object.freeze({
  dark: { E: `oklch(from $E0 l max(c, .17) ${DARK_HUE} / 1)`,
    text: 'rgb(from color-mix(in srgb, oklch(from $E clamp(.74, l, .78) min(c, .16) h / 1) 67%, oklch(from $G 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))) r g b / 1)' },
  light: { E: ANY_ERROR, text: 'oklab(from $E min(l, .47) a b / 1)' },
  hc: { E: `oklch(from $E0 calc(l + .01) max(c, .17) ${DARK_HUE} / 1)`, text: 'oklch(from $E clamp(.76, l, .82) max(c, .12) h / 1)' },
  'hc-light': { E: ANY_ERROR, text: 'oklab(from $E min(l, .47) a b / 1)' },
});
/* The word as the Claude Code panel draws it in Dark 2026, whose error colour is 244,135,113. */
const PANEL_DARK_2026 = Object.freeze([255, 124, 128]);
/* The fill of the panel's box of a call in the two 2026 themes, under its problems ([r, g, b, a]). */
const PANEL_BOX = Object.freeze({ 'Dark 2026': [255, 255, 255, 0.043], 'Light 2026': [0, 0, 0, 0.031] });

/* In the page: the last problem of a getDiagnostics call's box, its parts' colours ([r, g, b, a], 0..255 and 0..1),
   sizes and boxes, and the fills of the box's lines and of the call's box; the colour the panel's formulas `ink` give
   from the theme's error colour, and that colour itself; the page's theme. */
function readInk(ink) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.append(s); const c = s.style.color ? getComputedStyle(s).color : ''; s.remove(); return c; };
  const sev = [...document.querySelectorAll('.tool-out .problem > .problem-sev')].pop() || null;
  const row = sev ? sev.closest('.problem') : null;
  const part = (e) => {
    if (!e || !e.getClientRects().length) return null;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    return { text: e.textContent, color: rgba(c.color), css: c.color, size: parseFloat(c.fontSize), line: parseFloat(c.lineHeight) || 0, h: r.height, mono: /monospace/i.test(c.fontFamily) };
  };
  const E0 = 'var(--vscode-errorForeground)', G = 'var(--vscode-editor-background)';
  const want = probe(ink.text.replace(/\$E/g, ink.E.replace(/\$E0/g, E0)).replace(/\$G/g, G));
  const box = row ? row.closest('.tool-out') : null;
  const pre = row ? row.closest('pre') : null;
  const body = row ? row.closest('.tool-body') : null;
  return { fill: pre ? rgba(getComputedStyle(pre).backgroundColor) : null, boxFill: body ? rgba(getComputedStyle(body).backgroundColor) : null, theme: document.body.dataset.vscodeThemeId || '', classes: [...document.body.classList], status: document.body.dataset.status || '',
    sev: part(sev), at: part(row && row.querySelector('.problem-at')), msg: part(row && row.querySelector('.problem-msg')), src: part(row && row.querySelector('.problem-src')),
    file: part(box && box.querySelector('.problem-file')), want: want ? rgba(want) : null, wantCss: want, themeError: rgba(probe(E0)), text: rgba(probe('var(--vscode-foreground)')) };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs((a[3] === undefined ? 1 : a[3]) - (b[3] === undefined ? 1 : b[3])) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  let changedTheme = false;
  const conv = await C.open(t, { channel: 'Stand-in error ink' });
  if (!conv) return;
  const { f } = conv;
  try {
    // EI1. The turn's getDiagnostics call lists its one error.
    await C.send(f, MESSAGE);
    const done = await until(async () => { const x = await f.evaluate(readInk, INK.dark); return x.status === 'idle' && x.sev ? x : null; }, 30000, 300);
    if (!check(!!done && done.sev.text === 'Error' && !!done.at && done.at.text === `${ERR.line}:${ERR.column}` && !!done.msg && done.msg.text === ERR.message
      && !!done.src && done.src.text === ERR.source && !!done.file && done.file.text.includes(ERR.file),
    `the getDiagnostics call's box lists ${ERR.file}, then "${ERR.line}:${ERR.column}", "Error", its message and "${ERR.source}"`, done || await f.evaluate(readInk, INK.dark))) return;
    await f.evaluate(() => { const e = [...document.querySelectorAll('.tool-out .problem')].pop(); if (e) e.scrollIntoView({ block: 'center' }); });

    // EI2. In each theme, the word Error in the panel's error ink.
    for (const [id, kind] of THEMES) {
      changedTheme = true;
      await setTheme(id);
      /* The page in the theme once VS Code has given it the theme's colours: its id and its kind's class. */
      const x = await until(async () => { const y = await f.evaluate(readInk, INK[kind]); return y.theme === id && y.classes.includes(KIND_CLASS[kind]) && y.sev && y.want ? y : null; }, 20000, 200)
        || await f.evaluate(readInk, INK[kind]);
      if (!check(x.theme === id && x.classes.includes(KIND_CLASS[kind]) && !!x.sev && !!x.want, `${id}: the page is drawn in the theme, with the error in its box`, { theme: x.theme, classes: x.classes, sev: x.sev })) continue;
      check(same(x.sev.color, x.want), `${id}: the word Error is in the Claude Code panel's error ink, worked out from the theme's error colour`,
        { color: x.sev.color, css: x.sev.css, want: x.want, wantCss: x.wantCss, themeError: x.themeError });
      if (id === 'Dark 2026') {
        check(same(x.sev.color, PANEL_DARK_2026) && !same(x.sev.color, x.themeError), `${id}: which is ${PANEL_DARK_2026.join(',')}, as the panel draws it, not the theme's error colour`,
          { color: x.sev.color, panel: PANEL_DARK_2026, themeError: x.themeError });
      }
      check(near(x.sev.size, 12) && near(x.sev.line, 18) && x.sev.mono, `${id}: the word keeps the box's 12px in the editor's font on lines 18px high`, { size: x.sev.size, line: x.sev.line, mono: x.sev.mono });
      check(!!x.msg && !same(x.msg.color, x.sev.color) && !!x.at && !same(x.at.color, x.sev.color), `${id}: the message and the place are not in the error ink`,
        { msg: x.msg && x.msg.color, at: x.at && x.at.color, sev: x.sev.color });
      check(!!x.fill && x.fill[3] === 0 && (!PANEL_BOX[id] || same(x.boxFill, PANEL_BOX[id])),
        `${id}: the problems are on the call's box itself, with no code block's fill under them${PANEL_BOX[id] ? `, the box's fill the panel's ${PANEL_BOX[id].join(',')}` : ''}`,
        { fill: x.fill, boxFill: x.boxFill, panel: PANEL_BOX[id] || null });
      const look = { features: ['claude-error-ink'], part: C.EDITOR };
      if (id === 'Dark 2026') {
        await shot('claude-error-ink-01-dark', { ...look,
          expect: 'The Dark 2026 theme. A Claude Code chat tab: the reply "I will read the editor\'s problems.", then the row "Claude-vscode MCP · get diagnostics" with its box under it: "bad.ts" in the text colour on a line of its own, and under it "1:7" in grey, "Error" in a rosy coral red, the message "Type \'string\' is not assignable to type \'number\'." in the light text colour and "ts 2322" in grey, all in the editor\'s font and the same small size; then "One problem.". Not: "Error" in an orange salmon, or the message in red.' });
      } else if (id === 'Light 2026') {
        await shot('claude-error-ink-02-light', { ...look,
          expect: 'The Light 2026 theme. The same box on a white page: "1:7" and "ts 2322" grey, "Error" a deep red, the message near black. Not: "Error" pale or pink, or the message in red.' });
      } else if (id === 'Default High Contrast') {
        await shot('claude-error-ink-03-hc', { ...look,
          expect: 'The dark high contrast theme. The same box on black: "Error" a bright coral red, plainly readable, the message white. Not: "Error" dark red or orange.' });
      }
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readInk, INK, THEMES };
