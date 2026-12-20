// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A part of lib/agent-logos.js, on the new Claude Code conversation's empty page of its AL7, about WIDTH pixels wide,
 * with the folder's latest conversations under Recent sessions, as the Claude Code panel's new look draws its own
 * (chat/media/claude-empty-page.css, chat/media/recent-ages.js):
 *   the wordmark is Claude Code's official one, in the page's strong ink, a little taller than a line of the chat's
 *   text and taller on a page about WIDE pixels wide, in its 172 by 24 drawing's shape, the heading of Recent sessions
 *   clear under it and lower by what the wordmark grew, the room under the wordmark kept;
 *   a row under the pointer on the page's primary ink at 14% (11% in Light 2026), its time in that ink; in Default
 *   High Contrast no fill and a dashed edge of the focus colour inside the row; in Default High Contrast Light
 *   the list's hover fill and that edge;
 *   the rows' times worked out again a minute after the page drew them;
 *   with Learn Claude Code shown under it (its card made to show here, with nothing in it), the wordmark as high as on
 *   the empty page and the card clear under it, as the panel's checklist under its wordmark.
 * Colours are compared as the page resolves the theme's variables; lengths within NEAR. The theme and the width are
 * put back to Dark 2026 and WIDTH.
 */
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const WIDE = 786;
const NEAR = 0.5;

/* The empty page's wordmark, the heading of Recent sessions, its first row's fill, edge and time, every row's time,
   and the colours the panel's rules give, resolved on the page. */
function readEmpty() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: r2(b.x), y: r2(b.y), w: r2(b.width), h: r2(b.height) }; };
  const welcome = document.getElementById('welcome');
  const colour = (v) => { const p = document.createElement('span'); p.style.color = v; welcome.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const row = document.querySelector('#recent .recent-row');
  const meta = row && row.querySelector('.recent-meta');
  const cs = row ? getComputedStyle(row) : null;
  const mark = document.querySelector('#welcome .wordmark'), art = mark && mark.querySelector(':scope > svg.wordmark-graphic');
  return { vw: document.documentElement.clientWidth, vh: innerHeight, fs: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    wordmark: box(mark), gap: mark ? r2(parseFloat(getComputedStyle(mark).marginBottom)) : null,
    art: art && { box: box(art), only: mark.children.length === 1, label: `${art.getAttribute('role')} ${art.getAttribute('aria-label')}`, ink: getComputedStyle(art).color,
      fills: [...art.querySelectorAll('path')].map((p) => p.getAttribute('fill')) },
    head: box(document.querySelector('#recent .recent-head')), hovered: !!row && row.matches(':hover'),
    fill: cs && cs.backgroundColor, outline: cs && `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, offset: cs && cs.outlineOffset,
    time: meta && getComputedStyle(meta).color, times: [...document.querySelectorAll('#recent .recent-row .recent-meta')].map((m) => m.textContent),
    want: { fill14: colour('color-mix(in srgb, var(--welcome-ink) 14%, transparent)'), fill11: colour('color-mix(in srgb, var(--welcome-ink) 11%, transparent)'),
      ink: colour('var(--welcome-ink)'), strong: colour('var(--welcome-ink-strong)'), quiet: colour('var(--welcome-quiet)'), accent: colour('var(--at-accent)'), listHover: colour('var(--vscode-list-hoverBackground)'),
      none: colour('transparent') } };
}

/* t: { page, f, id, check, shot, until, lookTheme, themes, share, layout, pageOf, clear, markGroup, width, slack } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, id, check, shot, until, lookTheme, themes, share, layout, pageOf, clear, markGroup, width, slack } = t;
  const theme = (name) => themes.find((x) => x.name === name);
  const say = (v) => v && `${v.vw}x${v.vh}px: wordmark ${v.wordmark && `${v.wordmark.w}x${v.wordmark.h} at ${v.wordmark.x},${v.wordmark.y}`}, heading at ${v.head && v.head.y}; `
    + `row fill ${v.fill}, edge ${v.outline} ${v.offset}, time ${v.time}; times ${v.times.join(' ')}`;
  /* The page about `px` wide, as AL7 sets it. */
  const widen = async (px) => {
    let left = await share(px), g = null, vw = 0;
    for (let tries = 0; tries < 3; tries++) {
      await layout(left);
      g = await pageOf(id);
      vw = g ? await until(() => g.evaluate(() => document.documentElement.clientWidth).catch(() => 0), 5000) || 0 : 0;
      if (!vw || Math.abs(vw - px) <= slack) break;
      left = Math.min(0.8, Math.max(0.1, left * px / vw));
    }
    return g && Math.abs(vw - px) <= slack ? g : null;
  };
  await lookTheme(theme('Dark 2026'));
  let f = await widen(width);
  if (!check(!!f, `claude empty page: the page about ${width} pixels wide`)) return;
  await pointerAway(page, f, until);
  const first = await until(async () => { const v = await f.evaluate(readEmpty).catch(() => null); return v && v.wordmark && v.head && v.times.length ? v : null; }, 10000);
  if (!check(!!first, 'claude empty page: the wordmark over Recent sessions with its rows', first)) return;
  console.log(`  note  claude empty page, Dark 2026 ${say(first)}`);
  /* The wordmark a little taller than a line of the text and not huge, set apart from Recent sessions under it. */
  const sized = (v) => !!v && !!v.wordmark && !!v.head && v.wordmark.h >= v.fs * 1.2 && v.wordmark.h <= v.fs * 2.5 && v.gap > 0 && v.gap <= v.fs * 2
    && v.head.y >= v.wordmark.y + v.wordmark.h - tol(NEAR);
  check(sized(first), `claude empty page: the wordmark a little taller than a line of the text on a page ${first.vw} pixels wide, clear over Recent sessions`, first);
  /* The official wordmark alone in the wordmark's row, its starburst in Claude's orange and its name in the strong ink. */
  /* Its drawing filling the wordmark's row, in the drawing's own shape (172 by 24), not stretched. */
  const official = (v) => !!v && !!v.art && v.art.only && v.art.label === 'img Claude Code' && v.art.ink === v.want.strong
    && v.art.fills.length === 11 && v.art.fills[0] === '#D97757' && v.art.fills.slice(1).every((x) => x === 'currentColor')
    && Math.abs(v.art.box.h - v.wordmark.h) <= tol(NEAR) && Math.abs(v.art.box.w - v.art.box.h * 172 / 24) <= tol(1) && Math.abs(v.wordmark.w - v.art.box.w) <= tol(NEAR);
  check(official(first),
    "claude empty page: the wordmark is Claude Code's official one, in its own shape, its name in the strong ink, as the Claude Code panel's", first && first.art);

  /* Learn Claude Code under the wordmark: the panel's wordmark over its checklist is as high as over Recent sessions,
     with 20px under it and its block's 1px end before the checklist. The test makes the card show, then hides it
     again. */
  const learn = await f.evaluate(() => {
    const l = document.getElementById('learn'), mark = document.querySelector('#welcome .wordmark');
    if (!l || !mark) return null;
    const was = l.hidden;
    l.hidden = false;
    const m = mark.getBoundingClientRect(), c = l.getBoundingClientRect();
    const out = { h: Math.round(m.height * 100) / 100, under: Math.round((c.top - m.bottom) * 100) / 100, shown: c.height > 0 };
    l.hidden = was;
    return out;
  }).catch(() => null);
  check(!!learn && learn.shown && Math.abs(learn.h - first.wordmark.h) <= tol(NEAR) && learn.under > 0 && learn.under <= first.fs * 2.5,
    "claude empty page: over Learn Claude Code the wordmark stays as high and the card starts clear under it, not far from it, as the Claude Code panel's checklist", { learn, wordmark: first.wordmark, fs: first.fs });

  /* A minute after the page drew its rows, their times move on. */
  const later = await until(async () => { const v = await f.evaluate(readEmpty).catch(() => null); return v && v.times.join('|') !== first.times.join('|') ? v : null; }, 75000, 1000);
  check(!!later, `claude empty page: the rows' times (${first.times.join(', ')}) worked out again a minute on, as the Claude Code panel's`, later || first);
  if (later) console.log(`  note  claude empty page, a minute on: times ${later.times.join(' ')}`);

  for (const [name, fill, edge] of [['Dark 2026', 'fill14', false], ['Light 2026', 'fill11', false], ['Default High Contrast', 'none', true], ['Default High Contrast Light', 'listHover', true]]) {
    await lookTheme(theme(name));
    f = (await pageOf(id)) || f;
    await f.hover('#recent .recent-row').catch(() => {});
    const v = await until(async () => { const x = await f.evaluate(readEmpty).catch(() => null); return x && x.hovered && x.fill === x.want[fill] ? x : null; }, 5000)
      || await f.evaluate(readEmpty).catch(() => null);
    if (v) console.log(`  note  claude empty page, ${name} under the pointer: ${say(v)}; want fill ${v.want[fill]}, ink ${v.want.ink}, accent ${v.want.accent}`);
    check(!!v && v.hovered && v.fill === v.want[fill], `claude empty page, ${name}: a row under the pointer on the panel's hover fill (${fill})`, v);
    check(!!v && v.time === v.want.ink && v.want.ink !== v.want.quiet, `claude empty page, ${name}: its time in the page's primary ink under the pointer, not the quiet ink`, v);
    const [style, width, ...ink] = v && typeof v.outline === 'string' ? v.outline.split(' ') : [];
    if (edge) check(!!v && style === 'dashed' && parseFloat(width) > 0 && ink.join(' ') === v.want.accent && parseFloat(v.offset) <= 0 && -parseFloat(v.offset) >= parseFloat(width) - tol(NEAR),
      `claude empty page, ${name}: a dashed edge of the focus colour inside the row`, v);
    else check(!!v && v.outline.startsWith('none'), `claude empty page, ${name}: no edge round the row`, v);
    if (name === 'Dark 2026') {
      await clear();
      await markGroup();
      await f.hover('#recent .recent-row').catch(() => {});
      await shot('claude-empty-page-01-hover-dark', { on: page, part: '[data-test-look]', features: ['empty page wordmark recent'],
        expect: 'A new Claude Code conversation\'s chat tab in the Dark 2026 theme, a little under 400 pixels wide, empty: the wordmark, Claude Code\'s official one: its orange starburst and "Claude Code" in its own serif lettering, a little taller than a line of the text, over "Recent sessions" and its rows. The pointer is on the first row: that row alone has a faint light grey fill with rounded corners and no edge, and its time at the right is as bright as its title, brighter than the times of the other rows. No row has a dashed edge.' });
    }
    await pointerAway(page, f, until);
  }

  /* A wide page: the wordmark taller, and Recent sessions lower by what it grew. */
  await lookTheme(theme('Dark 2026'));
  const g = await widen(WIDE);
  if (check(!!g, `claude empty page: the page about ${WIDE} pixels wide`)) {
    const v = await until(async () => { const x = await g.evaluate(readEmpty).catch(() => null); return x && x.wordmark && x.head && x.wordmark.h > first.wordmark.h + NEAR ? x : null; }, 5000)
      || await g.evaluate(readEmpty).catch(() => null);
    if (v) console.log(`  note  claude empty page, Dark 2026 wide ${say(v)}`);
    const grew = v && v.wordmark ? v.wordmark.h - first.wordmark.h : 0;
    check(sized(v) && grew > NEAR && Math.abs(v.gap - first.gap) <= tol(NEAR),
      `claude empty page: the wordmark taller on a page ${v ? v.vw : '?'} pixels wide than on the narrow one, as far over Recent sessions, as the Claude Code panel's`, { wide: v, narrow: first.wordmark });
    check(!!v && official(v), 'claude empty page: the official wordmark in its own shape on the wide page, as the Claude Code panel\'s', v && v.art);
    check(!!v && !!v.head && Math.abs((v.head.y - v.wordmark.y) - (first.head.y - first.wordmark.y) - grew) <= NEAR,
      `claude empty page: Recent sessions ${Math.round(grew * 10) / 10}px lower under the wordmark on the wide page, as the wordmark grew`, { first, wide: v });
    await clear();
    await markGroup();
    await shot('claude-empty-page-02-wide-dark', { on: page, part: '[data-test-look]', features: ['empty page wordmark recent'],
      expect: 'The same chat tab in Dark 2026 about 786 pixels wide: the official wordmark, the orange starburst and "Claude Code", larger than on the narrow page, centred, with "Recent sessions" and its rows under it a little lower; no row is filled or framed.' });
  }
  await widen(width);
}

module.exports = { run, readEmpty };
