// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A compaction's line on a Claude Code page from the keyboard, as the Claude Code panel's new look has its summary
 * element, for test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js; media/chat.js, chat.css):
 * Tab from the page's title reaches the line, which is a button whose aria-expanded says whether its summary is open;
 * focused from the keyboard it has the page's focus ring 1px outside it with 4px corners round the whole line and its
 * two wavy lines; Enter opens the summary and Space closes it. In Dark Modern, Light Modern and Default High Contrast,
 * the ring's colour is what the page's --at-accent resolves to, within one per channel, and its width is 1px (2px in
 * high contrast), drawn on whole screen pixels when the window is zoomed out. The step adds a finished compaction to
 * the page with api.test.dispatchTo; the theme is put back and the conversation closed.
 */
const { open } = require('./t6-asks-claude');
const SP = require('./screen-px');

/* The size of one screen pixel in page pixels: when the window is zoomed out, the ring is drawn on whole screen pixels
   (screen-px.js). */
let PX = 1;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
const SUMMARY = 'The user asked for a two-word greeting, and the reply was given.';

/* In the page: the line, whether it has the focus from the keyboard, its ring and its box, the accent the ring should be
   in, and whether its summary is open. */
function readLine() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const line = document.querySelector('#log .compaction.has-summary > .compaction-line');
  if (!line) return null;
  const s = getComputedStyle(line), b = line.getBoundingClientRect(), log = document.getElementById('log');
  const p = document.createElement('span');
  p.style.color = 'var(--at-accent)';
  line.append(p);
  const accent = rgba(getComputedStyle(p).color);
  p.remove();
  const waves = ['::before', '::after'].map((x) => parseFloat(getComputedStyle(line, x).width));
  return { focused: document.activeElement === line, visible: line.matches(':focus-visible'), role: line.getAttribute('role'), tabIndex: line.tabIndex,
    expanded: line.getAttribute('aria-expanded'), open: line.parentElement.querySelector('details').open, openClass: line.parentElement.classList.contains('open'),
    ring: { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: rgba(s.outlineColor), offset: parseFloat(s.outlineOffset), radius: parseFloat(s.borderTopLeftRadius) },
    accent, height: b.height, width: b.width, logWidth: log.clientWidth, waves };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b) => Math.abs(a - b) <= 0.5;

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const conv = await open(t, 'claude-compaction-keys');
  if (!conv) return;
  const { id } = conv;
  const c = conv.page;
  try {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'compaction', status: 'completed', trigger: 'manual', preTokens: 21000, summary: SUMMARY } });
    const first = await until(() => c.evaluate(readLine), 15000, 200);
    if (!check(!!first, 'the finished compaction shows its line, with a summary that can be opened')) return;
    check(first.role === 'button' && first.tabIndex === 0 && first.expanded === 'false', 'the line is a button that takes the focus, its summary marked collapsed (aria-expanded)', first);
    /* Presses Tab from the page's title, the page's first focusable element, until the line has the focus. */
    await c.evaluate(() => { const h = document.querySelector('#pageHead .page-title button, #pageHead .title-text, #pageHead button'); if (h) h.focus(); });
    let reached = null;
    for (let i = 0; i < 30 && !reached; i++) {
      await page.keyboard.press('Tab');
      const x = await c.evaluate(readLine);
      if (x && x.focused) reached = x;
    }
    if (!check(!!reached && reached.visible, 'Tab from the page\'s title reaches the line, which shows the keyboard\'s focus', reached)) return;
    for (const [name, themeId, cls] of THEMES) {
      await theme(themeId);
      const on = await until(async () => (await c.evaluate((c2) => document.body.classList.contains(c2), cls)) || null, 15000, 100);
      if (!check(!!on, `the page takes ${themeId}`, await c.evaluate(() => document.body.className))) continue;
      const x = await c.evaluate(readLine);
      const width = name === 'high contrast' ? 2 : 1;
      check(!!x && x.focused && x.visible && x.ring.style === 'solid' && SP.isEdge(x.ring.width, width, PX) && same(x.ring.color, x.accent) && near(x.ring.offset, 1) && near(x.ring.radius, 4),
        `the focused line has the page's focus ring, ${width}px of the accent 1px outside it with 4px corners (${name})`, x);
      check(!!x && near(x.height, 26) && x.width >= x.logWidth * 0.8 && x.waves.every((w) => w > 0), `the ring goes round the whole line across the log, 26px high, its two wavy lines in it (${name})`, x);
      if (name === 'dark') {
        await shot('claude-compaction-keys-01-focus-dark', { features: ['claude-compaction-keys'], part: '#workbench\\.parts\\.editor',
          expect: 'A Claude Code chat tab with the line "Compacted · manual · from 21k tokens ›" between two wavy grey lines across the log; a thin blue frame with small rounded corners goes round the whole line, the wavy lines inside it, 1px off them. No other frame on the page.' });
      } else if (name === 'high contrast') {
        await shot('claude-compaction-keys-02-focus-hc', { features: ['claude-compaction-keys'], part: '#workbench\\.parts\\.editor',
          expect: 'The same line in Default High Contrast: a 2px orange frame with small rounded corners goes round the whole line and its wavy lines.' });
      }
    }
    await theme('Default Dark Modern');
    await page.keyboard.press('Enter');
    const opened = await until(async () => { const x = await c.evaluate(readLine); return x && x.open && x.openClass && x.expanded === 'true' ? x : null; }, 5000, 100);
    check(!!opened && opened.expanded === 'true' && opened.focused, 'Enter on the line opens its summary, marked expanded, the focus kept on the line', opened || await c.evaluate(readLine));
    check(await c.evaluate((w) => document.querySelector('#log .compaction-summary .md').textContent.includes(w), SUMMARY.slice(0, 30)), 'the summary\'s words show under the line');
    await page.keyboard.press(' ');
    const shut = await until(async () => { const x = await c.evaluate(readLine); return x && !x.open && !x.openClass && x.expanded === 'false' ? x : null; }, 5000, 100);
    check(!!shut && shut.expanded === 'false', 'Space closes it again', shut || await c.evaluate(readLine));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readLine };
