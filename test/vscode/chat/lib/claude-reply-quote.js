// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A quote in a Claude Code reply, as the Claude Code panel's new look draws one (media/claude-quote.css), on the
 * stand-in claude program: no fill, a thin solid bar at its start in the control edge colour, its words a little in
 * from the bar in the primary ink, nothing over or under them, so one quoted line is one line high; in a dark, a light
 * and a high contrast theme. Colours as the theme's tokens resolve in the reply. In a zoomed-out window
 * (screen-px.js) the bar is drawn on whole screen pixels and lengths may be off by one.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { QUOTED, LAST } = require('../helper/stand-in-turns/claude-reply-quote');

const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);

/* The quote of the page's last reply, its paragraph and the inks the theme's tokens give in the reply. */
function readQuote() {
  const md = [...document.querySelectorAll('#log .msg.reply .md')].pop();
  const q = md ? md.querySelector('blockquote') : null;
  if (!q) return null;
  const ink = (value) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position: absolute; visibility: hidden; color: ${value}`;
    md.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  const cs = getComputedStyle(q);
  const p = q.querySelector('p');
  const b = q.getBoundingClientRect();
  return {
    kind: document.body.classList.contains('vscode-high-contrast') ? 'hc' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
    text: q.textContent.trim(), fill: cs.backgroundColor, bar: `${cs.borderLeftWidth} ${cs.borderLeftStyle}`, barColor: cs.borderLeftColor, color: cs.color,
    padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '), height: b.height, size: parseFloat(cs.fontSize), barWidth: parseFloat(cs.borderLeftWidth),
    line: p ? parseFloat(getComputedStyle(p).lineHeight) : 0, words: p ? p.getBoundingClientRect().left - b.left : -1,
    inks: { edge: ink('var(--cc-control-border)'), primary: ink('var(--cc-primary)') },
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const PX = await SP.screenPx(t.page);
  /* A thin bar: one screen pixel at least, 4px at most, solid. */
  const bar = (q) => { const m = /^([0-9.]+)px (\S+)$/.exec(q.bar); return !!m && Number(m[1]) >= Math.min(1, PX) - 0.02 && Number(m[1]) <= 4 && m[2] === 'solid'; };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await common.open(t, 'quote');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await c.send('[turn:claude-reply-quote]');
    if (!check(!!(await c.ended(LAST)), "the message plays the stand-in's turn, and its reply is drawn once the turn ends", await c.state().catch(() => null))) return;
    for (const [kind, name] of THEMES) {
      await theme(name);
      const q = await until(async () => { const x = await c.f.evaluate(readQuote); return x && x.kind === kind ? x : null; }, 15000);
      check(!!q && q.text === QUOTED && q.fill === 'rgba(0, 0, 0, 0)' && bar(q) && q.barColor === q.inks.edge && q.color === q.inks.primary,
        `${kind}: the quote has no fill, a thin bar in the control edge colour and its words in the primary ink`, q);
      const inFromBar = q ? q.words - q.barWidth : NaN;
      check(!!q && inFromBar >= q.size * 0.3 && inFromBar <= q.size * 2 && SP.near(q.height, q.line, PX),
        `${kind}: its words a little in from the bar, nothing over or under them, one quoted line one line high`, q);
      if (kind !== 'light') await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); if (r) r.scrollIntoView({ block: 'start' }); });
      if (kind === 'dark') {
        await shot('claude-reply-quote-01-dark', { features: ['claude-reply-quote'], part: common.EDITOR,
          expect: `A Claude Code chat tab in a dark theme with one reply: "Here is what it said:", then "${QUOTED}" with a thin grey bar at its left and the words a little in from it, on the page's own background, then "${LAST}". Not: the quoted line on a lighter or darker band, a thick or blue bar, or extra room above and below the quoted line.` });
      } else if (kind === 'hc') {
        await shot('claude-reply-quote-02-hc', { features: ['claude-reply-quote'], part: common.EDITOR,
          expect: `The same reply in the high contrast theme, black: "${QUOTED}" with a thin bar at its left in the theme's light blue contrast colour, the words white, no band behind them. Not: a fill behind the quote or a grey bar.` });
      }
    }
    common.drewCleanly(check, await c.state(), 'the reply with a quote');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readQuote };
