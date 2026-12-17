// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the pointer as the Claude Code panel's new look draws it, measured in the window (getComputedStyle) for
 * test/vscode/chat/run.js on the stand-in claude program (the turn of helper/stand-in-turns/claude-styleset.js), in
 * Default High Contrast, Default High Contrast Light, Dark Modern and Light Modern. Every colour is compared with the
 * colour the panel's own formula gives from the theme's colours, worked out in the page apart from the page's CSS, a
 * channel off by one at most; every length within half a pixel.
 *
 *   the places   while the pointer has not moved over the menu, the row with the focus filled inside its 1px ring;
 *                once it moves over the menu, the row under it on that fill and the row with the focus without fill
 *                or ring, as they were again once it leaves; a key then moves the focus on from the row under the
 *                pointer. In a high contrast theme the row under the pointer is inside a dashed 1px line of the focus
 *                colour as well, and the fill is the list's hover fill.
 *   the answers  an answer under the pointer on the fill under the pointer; in a high contrast theme, while the focus
 *                is not on it, inside a dashed 1px line of the focus colour too, the answer with the focus keeping its
 *                2px ring; that fill nothing in the dark high contrast theme and the list's hover fill in the light one.
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { STYLE } = require('../helper/stand-in-turns/claude-styleset');
const { inks, EXPECT: LOOK } = require('./claude-styleset');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-styleset] Write the plan, revise it, make the folder, read the problems and ask.';
/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light'],
  ['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const HIGH = new Set(['hc', 'hcl']);

/* The panel's formulas, from the theme's colours: the fill of the row of the menu that is lit (`marked`) and its ring
   (`ring`), the fill of an answer under the pointer (`over`), the focus colour (`focus`), the quiet ink (`quiet`). */
const EXPECT = Object.freeze({
  hc: { P: 'var(--vscode-foreground)', marked: 'var(--vscode-list-hoverBackground)', ring: 'var(--vscode-focusBorder)', over: 'transparent', focus: 'var(--vscode-focusBorder)' },
  hcl: { P: 'var(--vscode-foreground)', marked: 'var(--vscode-list-hoverBackground)', ring: 'var(--vscode-focusBorder)', over: 'var(--vscode-list-hoverBackground)', focus: 'var(--vscode-focusBorder)' },
  dark: { ...LOOK.dark, marked: 'color-mix(in srgb, $P 8%, transparent)', ring: LOOK.dark.accent, over: 'color-mix(in srgb, $P 14%, transparent)', focus: 'var(--vscode-focusBorder)' },
  light: { ...LOOK.light, marked: 'color-mix(in srgb, $P 6%, transparent)', ring: LOOK.light.accent, over: 'color-mix(in srgb, $P 11%, transparent)', focus: 'var(--vscode-focusBorder)' },
});

/* In the page: the open menu of places, each row's fill, ring and outline. */
function readMenu() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const menu = document.querySelector('.cc-place-menu');
  if (!menu || !menu.getClientRects().length) return null;
  return {
    roving: menu.getAttribute('data-roving'),
    rows: [...menu.querySelectorAll('.cc-place-item')].map((r) => {
      const c = getComputedStyle(r);
      return { name: r.textContent.trim(), checked: r.getAttribute('aria-checked') === 'true', focus: document.activeElement === r, hover: r.matches(':hover'), bg: rgba(c.backgroundColor),
        ring: /inset/.test(c.boxShadow) ? rgba((c.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0]) : null,
        outline: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) } };
    }),
  };
}

/* In the page: the open question card's question shown, each answer's fill and outline, and which has the focus. */
function readAnswers() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const box = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  if (!box) return null;
  const a = document.activeElement;
  return {
    question: (box.querySelector('legend') || {}).textContent || '',
    rows: [...box.querySelectorAll('.q-option')].map((r) => {
      const c = getComputedStyle(r);
      return { name: (r.querySelector('input:not(.q-other) + span') || {}).textContent || '', focus: !!a && a !== document.body && r.contains(a), hover: r.matches(':hover'), bg: rgba(c.backgroundColor),
        outline: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) } };
    }),
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const clear = (c) => !!c && c[3] === 0;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether outline `o` is a dashed 1px line of colour `color` 1px inside the edge. */
const dashed = (o, color) => !!o && o.style === 'dashed' && near(o.width, 1) && near(o.offset, -1) && same(o.color, color);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-hc-hover.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in hover', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-styleset]'))), 'the message goes to the stand-in program', sentIn(log));

    /* Puts theme [name, id, class] on and waits for the page to follow; the colours of its formulas. */
    const inTheme = async ([name, idOf, kind]) => {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      return until(async () => {
        const w = await f.evaluate(inks, EXPECT[name]);
        return Object.values(w).every((v) => v !== null) ? w : null;
      }, 5000, 200);
    };
    const titled = (words) => until(async () => {
      const x = await f.evaluate(() => { const card = document.querySelector('.permission:not(.settled)'); return card && card.getClientRects().length ? (card.querySelector('.perm-title') || {}).textContent || '' : null; });
      return x && x.includes(words) ? x : null;
    }, 30000, 300);
    const answerFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
      await until(async () => !(await f.evaluate(() => !!document.querySelector('.permission:not(.settled)'))) || null, 15000, 200);
    };
    /* The menu read until `ok` holds of it, or the last read. */
    const menuWhen = async (ok) => (await until(async () => { const m = await f.evaluate(readMenu); return m && ok(m) ? m : null; }, 5000, 100)) || f.evaluate(readMenu);
    const answersWhen = async (ok) => (await until(async () => { const x = await f.evaluate(readAnswers); return x && ok(x) ? x : null; }, 5000, 100)) || f.evaluate(readAnswers);

    // HV1. The Write and Edit cards, answered.
    if (check(!!(await titled(path.basename(STYLE.write))), `the turn asks to write ${STYLE.write}`)) await answerFirst();
    if (check(!!(await titled(path.basename(STYLE.edit))), `the turn asks to edit ${STYLE.edit}`)) await answerFirst();

    // HV2. The command card's menu of places under the pointer.
    if (check(!!(await titled('bash command')), 'the turn asks to run a bash command')) {
      await f.locator('.permission:not(.settled) .perm-actions .perm-more').first().click();
      const rows = f.locator('.cc-place-menu .cc-place-item');
      const first = await menuWhen((m) => m.rows.some((r) => r.focus));
      const at = first ? first.rows.findIndex((r) => r.focus) : -1;
      if (check(at === 1 && first.rows[1].checked && first.roving === null, 'the arrow opens the menu of places with the focus on its checked row, the second, not marked while the pointer has not moved over it', first)) {
        for (const th of THEMES) {
          const [name, label] = th;
          const want = await inTheme(th);
          /* The pointer onto the page beside the menu. */
          await f.locator('.cc-place-cover').hover({ position: { x: 20, y: 20 } });
          const away = await menuWhen((m) => m.roving === null && m.rows.every((r) => !r.hover));
          check(same(away.rows[1].bg, want.marked) && same(away.rows[1].ring, want.ring) && away.rows[1].outline.style === 'none' && away.rows.every((r, i) => i === 1 || (clear(r.bg) && !r.ring && r.outline.style === 'none')),
            `the menu of places in ${label}, the pointer away from it: the row with the focus filled inside its 1px ring, no other row filled, ringed or framed`, { away, want });
          await rows.nth(0).hover();
          const over = await menuWhen((m) => m.roving === 'pointer' && m.rows[0].hover);
          const lit = over.rows[0];
          check(over.roving === 'pointer' && same(lit.bg, want.marked) && !lit.ring && (HIGH.has(name) ? dashed(lit.outline, want.focus) : lit.outline.style === 'none'),
            `the menu of places in ${label}, the pointer on "This session": that row on the fill${HIGH.has(name) ? ' inside a dashed 1px line of the focus colour 1px inside its edge' : ', not framed'}`, { lit, want });
          check(clear(over.rows[1].bg) && !over.rows[1].ring && over.rows[1].focus,
            `the menu of places in ${label}, the pointer on "This session": the row with the focus keeps it but loses its fill and ring`, over.rows[1]);
          if (name === 'hc') {
            await shot('claude-hc-hover-01-places', { features: ['claude-hover-high-contrast'],
              expect: 'The command card in Default High Contrast with the menu of places open over it, framed by a thin cyan line: "This session", "This project (just you)" with a tick, "This project (shared)", "All projects". The pointer is on "This session", which has a faint light fill inside a dashed orange line; the ticked row has no fill and no ring. No other row is filled or framed.' });
          }
          if (name === 'dark') {
            await shot('claude-hc-hover-03-places-dark', { features: ['claude-hover-high-contrast'],
              expect: 'The same menu of places in Dark Modern (grey ground), the pointer on "This session", which has a faint grey fill and no frame; the ticked "This project (just you)" has no fill and no blue ring. No row has a dashed line.' });
          }
          await rows.nth(1).hover();
          const own = await menuWhen((m) => m.roving === 'pointer' && m.rows[1].hover);
          check(same(own.rows[1].bg, want.marked) && !own.rows[1].ring && (HIGH.has(name) ? dashed(own.rows[1].outline, want.focus) : own.rows[1].outline.style === 'none') && clear(own.rows[0].bg) && own.rows[0].outline.style === 'none',
            `the menu of places in ${label}, the pointer on the row with the focus: that row on the fill${HIGH.has(name) ? ' inside the dashed line' : ''}, without its ring`, own);
        }
        /* With the pointer on the third row a key moves the focus on from that row, and the menu is marked "keys". */
        await inTheme(THEMES[0]);
        await rows.nth(2).hover();
        await menuWhen((m) => m.roving === 'pointer' && m.rows[2].hover);
        await page.keyboard.press('ArrowDown');
        const keyed = await menuWhen((m) => m.rows[3].focus);
        check(keyed.rows[3].focus && keyed.roving === 'keys', 'the menu of places: with the pointer on "This project (shared)", Down moves the focus to "All projects", the row after it, and the menu is marked "keys"', keyed);
        await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } }).catch(() => {});
        await until(async () => !(await f.evaluate(readMenu)) || null, 5000, 200);
      }
      await answerFirst();
    }

    // HV3. The MCP tool's card, answered.
    if (check(!!(await titled('Allow MCP tool')), 'the turn asks to call getDiagnostics')) await answerFirst();

    // HV4. The question card's answers under the pointer.
    const ask = await until(() => f.evaluate(readAnswers), 30000, 300);
    if (check(!!ask && ask.rows.length >= 3, 'the turn asks two questions', ask)) {
      await f.evaluate(() => { const b = document.activeElement; if (b && b.blur) b.blur(); });
      const answers = f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option');
      for (const th of THEMES) {
        const [name, label] = th;
        const want = await inTheme(th);
        await answers.nth(1).hover();
        const x = await answersWhen((y) => y.rows[1].hover);
        const r = x.rows[1];
        check(!r.focus && same(r.bg, want.over) && (HIGH.has(name) ? dashed(r.outline, want.focus) : r.outline.style === 'none') && x.rows.every((o, i) => i === 1 || o.outline.style === 'none'),
          `the question card in ${label}, the focus out of the card: the answer under the pointer on ${name === 'hc' ? 'no fill' : 'the fill under the pointer'}${HIGH.has(name) ? ' inside a dashed 1px line of the focus colour 1px inside its edge' : ', not framed'}`, { row: r, want });
      }
      /* A click on the first answer: the next question shows with the focus on its first answer. */
      await inTheme(THEMES[0]);
      const q1 = ask.question;
      await answers.first().click();
      const next = await until(async () => { const y = await f.evaluate(readAnswers); return y && y.question !== q1 && y.rows[0].focus ? y : null; }, 5000, 100);
      if (check(!!next, 'the question card: a click on an answer shows the next question with the focus on its first answer', await f.evaluate(readAnswers))) {
        for (const th of THEMES) {
          const [name, label] = th;
          const want = await inTheme(th);
          await answers.nth(1).hover();
          const other = await answersWhen((y) => y.rows[1].hover);
          check(same(other.rows[1].bg, want.over) && (HIGH.has(name) ? dashed(other.rows[1].outline, want.focus) : other.rows[1].outline.style === 'none')
            && other.rows[0].focus && other.rows[0].outline.style === 'solid' && near(other.rows[0].outline.width, HIGH.has(name) ? 2 : 1),
            `the question card in ${label}: the pointer on the second answer${HIGH.has(name) ? ' frames it with the dashed line' : ' fills it'}, the first keeping the focus and its ring`, { rows: other.rows, want });
          if (name === 'hc') {
            await shot('claude-hc-hover-02-answers', { features: ['claude-hover-high-contrast'],
              expect: 'The question card in Default High Contrast on its second question, "Which colour?": "1 Red" (Warm), "2 Blue" (Cool), "3 Other". The Red row is inside a solid orange ring 2px thick; the pointer is on Blue, which is inside a thin dashed orange line and has no fill. Other has no line round it.' });
          }
          if (name === 'hcl') {
            await shot('claude-hc-hover-04-answers-light', { features: ['claude-hover-high-contrast'],
              expect: 'The same question card in Default High Contrast Light (white ground, dark blue edges): the Red row inside a solid blue ring 2px thick; the pointer on Blue, which has a faint blue fill inside a thin dashed blue line. Other has no fill and no line.' });
          }
          await answers.nth(0).hover();
          const self = await answersWhen((y) => y.rows[0].hover);
          const s = self.rows[0];
          check(s.focus && same(s.bg, want.over) && s.outline.style === 'solid' && near(s.outline.width, HIGH.has(name) ? 2 : 1) && near(s.outline.offset, HIGH.has(name) ? -2 : -1)
            && same(s.outline.color, HIGH.has(name) ? want.focus : want.quiet),
            `the question card in ${label}: the pointer on the answer with the focus${name === 'hc' ? '' : ' fills it and'} leaves its ${HIGH.has(name) ? '2px ring of the focus colour' : '1px ring of the quiet ink'}, not dashed`, { row: s, want });
        }
        await answers.nth(1).click();
        await f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit').first().click().catch(() => {});
      }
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

module.exports = { run, readMenu, readAnswers, EXPECT };
