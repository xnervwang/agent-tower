// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's new look in its two high contrast themes, on the parts where it differs there from a dark or a
 * light theme, measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js on the stand-in
 * claude program (the turn of helper/stand-in-turns/claude-styleset.js), in Default High Contrast and Default High
 * Contrast Light; the ring of the answer with the focus also in Dark Modern and Light Modern. Every colour is compared with
 * the colour the panel's own formula gives from the theme's colours, worked out in the page apart from the page's CSS
 * (EXPECT), a channel off by one at most; every length within half a pixel.
 *
 *   an Edit's −N   the panel's error ink in the dark theme; the deleted colour 60% into the text colour in the light one
 *   the places     the row with the focus, the one checked, on the list's hover fill inside a 1px ring of the focus colour
 *   the answers    2px apart, 5px over and under each; each round button 18px square, framed by the contrast border, the
 *                  picked one filled with the main button's colour round a dot of its words' colour
 *   the focus      a click on an answer leaves the focus on it and rings the answer, not its round button: 2px of the
 *                  focus colour inside its edge (1px of the quiet ink in a dark or light theme); once the next question
 *                  shows, the focus is on its first answer
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { STYLE } = require('../helper/stand-in-turns/claude-styleset');
const { inks, EXPECT: LOOK } = require('./claude-styleset');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-styleset] Write the plan, revise it, make the folder, read the problems and ask.';
/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
const PLAIN = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);

/* The panel's formulas, from the theme's colours. */
const SHARED = {
  marked: 'var(--vscode-list-hoverBackground)',
  focus: 'var(--vscode-focusBorder)',
  edge: 'var(--vscode-contrastBorder)',
};
const EXPECT = Object.freeze({
  hc: {
    ...SHARED,
    removed: 'oklch(from oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1) clamp(.76, l, .82) max(c, .12) h / 1)',
    fill: 'oklab(from var(--vscode-foreground) max(l, .9) a b / 1)',
    dot: 'oklab(from var(--vscode-editor-background) min(l, .2) a b / 1)',
  },
  hcl: {
    ...SHARED,
    removed: 'color-mix(in srgb, var(--vscode-gitDecoration-deletedResourceForeground) 60%, var(--vscode-foreground))',
    fill: 'var(--vscode-button-background)',
    dot: 'var(--vscode-button-foreground)',
  },
});

/* In the page: the open request card's −N, and the row of the open menu of places with the focus. */
function readCard() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.permission:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const del = card.querySelector('.cc-file-effect .n-del');
  const out = { title: (card.querySelector('.perm-title') || {}).textContent || '', del: del ? { text: del.textContent, color: rgba(getComputedStyle(del).color) } : null, menu: null };
  const menu = document.querySelector('.cc-place-menu');
  if (menu && menu.getClientRects().length) {
    const a = document.activeElement;
    const row = a && a.closest ? a.closest('.cc-place-item') : null;
    const look = (r) => { const c = getComputedStyle(r); return { name: r.textContent.trim(), checked: r.getAttribute('aria-checked') === 'true', bg: rgba(c.backgroundColor),
      ring: /inset/.test(c.boxShadow) ? rgba((c.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0]) : null }; };
    out.menu = { focused: row ? look(row) : null, others: [...menu.querySelectorAll('.cc-place-item')].filter((r) => r !== row).map(look) };
  }
  return out;
}

/* In the page: the open question card's question shown, its answers and where the focus is. */
function readAnswers() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  if (!box) return null;
  const rows = [...box.querySelectorAll('.q-option')];
  const a = document.activeElement;
  const at = a && a.closest ? rows.indexOf(a.closest('.q-option')) : -1;
  /* The colours of a background image, in order: the picked button's dot, then its fill. */
  const stops = (img) => (String(img).match(/(?:rgba?|oklab|oklch|color)\([^()]*\)/g) || []).map(rgba);
  return {
    question: (box.querySelector('legend') || {}).textContent || '', focused: at, focusOn: a ? `${a.tagName}${a.type ? `:${a.type}` : ''}` : '',
    rows: rows.map((r) => {
      const c = getComputedStyle(r), b = r.getBoundingClientRect();
      const i = r.querySelector('input:not(.q-other)'), ic = getComputedStyle(i), ib = i.getBoundingClientRect();
      return { name: (r.querySelector('input:not(.q-other) + span') || {}).textContent || '', y: b.top, bottom: b.bottom, pad: [parseFloat(c.paddingTop), parseFloat(c.paddingBottom)],
        ring: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) },
        button: { w: ib.width, h: ib.height, edge: rgba(ic.borderTopColor), checked: i.checked, outline: ic.outlineStyle, stops: stops(ic.backgroundImage) } };
    }),
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-hc.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in high contrast', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-styleset]'))), 'the message goes to the stand-in program', sentIn(log));

    /* Puts theme [name, id, class] on and waits for the page to follow; the colours of its formulas. */
    const inTheme = async ([name, idOf, kind], formulas) => {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      await sleep(400);
      return f.evaluate(inks, formulas || EXPECT[name]);
    };
    const cardOf = (words) => until(async () => { const x = await f.evaluate(readCard); return x && x.title.includes(words) ? x : null; }, 30000, 300);
    const answerFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
      await until(async () => !(await f.evaluate(readCard)) || null, 15000, 200);
    };

    // HC1. The Write card, answered; the Edit card's −1.
    if (check(!!(await cardOf(path.basename(STYLE.write))), `the turn asks to write ${STYLE.write}`, await f.evaluate(readCard))) await answerFirst();
    const edit = await cardOf(path.basename(STYLE.edit));
    if (check(!!edit && !!edit.del, `the turn asks to edit ${STYLE.edit}, its card counting a line removed`, edit)) {
      for (const th of THEMES) {
        const want = await inTheme(th);
        const x = await f.evaluate(readCard);
        check(!!x.del && same(x.del.color, want.removed), th[0] === 'hc'
          ? 'the Edit card in Default High Contrast: −1 in the panel\'s error ink, the theme\'s error colour .01 lighter at a chroma of at least .17 and a hue of 20, held between a lightness of .76 and .82'
          : 'the Edit card in Default High Contrast Light: −1 in the theme\'s colour of a deleted file 60% into the text colour', { del: x.del, want: want.removed });
        if (th[0] === 'hc') {
          await shot('claude-hc-01-edit', { features: ['claude-card-high-contrast'], part: EDITOR,
            expect: 'A Claude Code chat tab in Default High Contrast (black ground, cyan edges) with an Edit request card for plan.txt: under its title the folder "look" and at the right "+1 −1", the "+1" in a light green and the "−1" in a light pinkish red, not orange; the answers framed by thin cyan lines. Nothing in the card is filled with grey.' });
        }
      }
      await answerFirst();
    }

    // HC2. The command card's menu of places: the row with the focus.
    const command = await cardOf('bash command');
    if (check(!!command, 'the turn asks to run a bash command', command || await f.evaluate(readCard))) {
      await f.locator('.permission:not(.settled) .perm-actions .perm-more').first().click();
      await pointerAway(page, f, until);
      const open = await until(async () => { const x = await f.evaluate(readCard); return x && x.menu && x.menu.focused ? x : null; }, 5000, 200);
      if (check(!!open, 'the arrow at the end of the second answer opens the menu of places with the focus on a row', open || await f.evaluate(readCard))) {
        for (const th of THEMES) {
          const want = await inTheme(th);
          const m = (await f.evaluate(readCard)).menu;
          check(!!m.focused && m.focused.checked && same(m.focused.bg, want.marked) && same(m.focused.ring, want.focus),
            `the menu of places in ${th[1]}: the row with the focus, the checked one, on the list's hover fill inside a 1px ring of the focus colour`, { focused: m.focused, want });
          check(m.others.every((r) => r.bg[3] === 0 && !r.ring), `the menu of places in ${th[1]}: the other rows not filled nor ringed`, m.others);
          if (th[0] === 'hc') {
            await shot('claude-hc-02-places', { features: ['claude-card-high-contrast'], part: EDITOR,
              expect: 'The command card "Allow this bash command?" in Default High Contrast, and over it the menu of places framed by a thin cyan line: "This session", "This project (just you)" with a tick, "This project (shared)", "All projects". The ticked row has a faint light fill, a little lighter than the black of the menu, inside a thin orange ring; no other row is filled or ringed.' });
          }
        }
        await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } }).catch(() => {});
        await until(async () => { const x = await f.evaluate(readCard); return x && !x.menu ? x : null; }, 5000, 200);
      }
      await answerFirst();
    }

    // HC3. The MCP tool's card, answered.
    if (check(!!(await cardOf('Allow MCP tool')), 'the turn asks to call getDiagnostics', await f.evaluate(readCard))) await answerFirst();

    // HC4. The question card: its answers, their round buttons and the focus.
    const ask = await until(() => f.evaluate(readAnswers), 30000, 300);
    if (check(!!ask, 'the turn asks two questions', ask)) {
      await f.evaluate(() => { const b = document.activeElement; if (b && b.blur) b.blur(); });
      await pointerAway(page, f, until);
      const sizes = (x, th, want) => {
        const r = x.rows;
        const gaps = r.slice(1).map((b, i) => b.y - r[i].bottom);
        check(r.length >= 3 && r.every((b) => near(b.pad[0], 5) && near(b.pad[1], 5)) && gaps.every((g) => near(g, 2)),
          `the question card in ${th[1]}: the answers 2px apart, 5px over and under each`, { rows: r.map((b) => ({ name: b.name, pad: b.pad })), gaps });
        check(r.every((b) => near(b.button.w, 18) && near(b.button.h, 18) && same(b.button.edge, want.edge)),
          `the question card in ${th[1]}: each round button 18px square, framed by the contrast border`, { buttons: r.map((b) => b.button), want: want.edge });
      };
      for (const th of THEMES) {
        const w = await inTheme(th);
        sizes(await f.evaluate(readAnswers), th, w);
      }

      /* A click on the first answer: the focus stays on it and rings it; then the next question shows with the focus on
         its first answer. */
      let want = await inTheme(THEMES[0]);
      await f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option').first().click();
      const ring2 = (x, row, w) => !!x && x.focused === row && near(x.rows[row].ring.width, 2) && x.rows[row].ring.style === 'solid' && near(x.rows[row].ring.offset, -2)
        && same(x.rows[row].ring.color, w.focus) && x.rows[row].button.outline === 'none' && x.rows.every((b, i) => i === row || b.ring.style === 'none');
      const first = await f.evaluate(readAnswers);
      check(!!first && first.focusOn === 'INPUT:radio' && ring2(first, 0, want),
        'the question card in Default High Contrast: a click on an answer leaves the focus on it, the answer ringed 2px in the focus colour inside its edge, not its round button', first);
      const second = await until(async () => { const x = await f.evaluate(readAnswers); return x && x.question !== first.question && x.focused >= 0 ? x : null; }, 5000, 100);
      check(!!second && second.focused === 0 && ring2(second, 0, want),
        'the question card: once the next question shows, the focus is on its first answer, ringed', second || await f.evaluate(readAnswers));

      /* The second question's first answer picked: its round button the main button's. */
      await f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option').first().click();
      const picked = async (th) => {
        const x = await until(async () => { const y = await f.evaluate(readAnswers); return y && y.rows[0].button.checked ? y : null; }, 5000, 100);
        const b = x && x.rows[0].button;
        check(!!b && same(b.edge, want.edge) && b.stops.length >= 2 && same(b.stops[0], want.dot) && same(b.stops[b.stops.length - 1], want.fill),
          `the question card in ${th[1]}: the picked answer's round button framed by the contrast border, filled with the main button's colour round a dot of its words' colour`, { button: b, want });
        check(!!x && ring2(x, 0, want), `the question card in ${th[1]}: the picked answer keeps the focus and its 2px ring`, x);
        check(!!x && x.rows.slice(1).every((r) => !r.button.checked && same(r.button.edge, want.edge) && r.button.stops.length === 0),
          `the question card in ${th[1]}: the other round buttons empty, framed by the contrast border`, x && x.rows.map((r) => r.button));
      };
      await picked(THEMES[0]);
      await shot('claude-hc-03-question', { features: ['claude-card-high-contrast'], part: EDITOR,
        expect: 'A question card in Default High Contrast on its second question, "Which colour?": the answers "1 Red" with "Warm" under it, "2 Blue" with "Cool", "3 Other", a small gap between them. Red\'s round button is filled white with a small black dot in its middle, and the whole Red row sits inside a clear orange ring 2px thick; Blue\'s and Other\'s round buttons are empty black circles with thin cyan edges. No round button has an orange or yellow ring of its own.' });
      want = await inTheme(THEMES[1]);
      await picked(THEMES[1]);
      await shot('claude-hc-04-question-light', { features: ['claude-card-high-contrast'], part: EDITOR,
        expect: 'The same question card in Default High Contrast Light (white ground, dark blue edges): Red\'s round button filled dark blue with a small white dot, the Red row inside a 2px blue ring; Blue\'s and Other\'s round buttons empty white circles with thin dark blue edges. No round button has a ring of its own.' });

      /* In a dark or light theme the answer with the focus is ringed 1px in the quiet ink, its round button not. */
      for (const th of PLAIN) {
        const w = await inTheme(th, LOOK[th[0]]);
        const x = await f.evaluate(readAnswers);
        const r = x && x.rows[0];
        check(!!r && x.focused === 0 && r.ring.style === 'solid' && near(r.ring.width, 1) && near(r.ring.offset, -1) && same(r.ring.color, w.quiet) && r.button.outline === 'none',
          `the question card in ${th[1]}: the answer with the focus ringed 1px in the quiet ink inside its edge, its round button not ringed`, { row: r, focused: x && x.focused, want: w.quiet });
      }
      await f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit').first().click().catch(() => {});
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the questions are answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readCard, readAnswers, EXPECT };
