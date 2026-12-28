// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Claude Code conversation's context ring and the box over it, for test/vscode/chat/run.js on the fake backend,
 * drawn as in the Claude Code panel's new look before anything is in use: the ring named "0% context used. Opens the
 * context breakdown" before and after a hover; on hover, a box with only "100% of context remaining until auto-compact."
 * and "Click to see what fills the context. You can compact from there.", inside the page with neither line cut short (the second may wrap), from the ring's left
 * edge, ending a
 * little above the message box and not over it, with round corners and the menu's background, its lines no bigger than
 * the chat's text, the second no bigger than the first; the ring hovered with the 14% fill (--at-fill-hover) in Dark
 * Modern, and in Default High Contrast with no fill and a thin dashed outline of the accent. The theme is put back as
 * it was.
 */
const { openClaude, hoverRing, EDITOR } = require('./t4-context');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const EMPTY_NAME = '0% context used. Opens the context breakdown';
const LINES = ['100% of context remaining until auto-compact.', 'Click to see what fills the context. You can compact from there.'];
const near = (a, b) => SP.near(a, b, PX);

/* In the page: the box's place and look, the ring's and the composer's places, the ring's hover look, and the colours
   the theme's variables resolve to, through a probe element. */
function look() {
  const probe = (prop, value) => {
    const p = document.createElement('div');
    p.style.position = 'absolute';
    p.style[prop] = value;
    document.body.append(p);
    const v = getComputedStyle(p)[prop];
    p.remove();
    return v;
  };
  const box = document.getElementById('ctxBox');
  const ring = document.getElementById('ring');
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height, right: b.right, bottom: b.bottom }; };
  const cs = getComputedStyle(box);
  const lines = [...box.children];
  const rs = getComputedStyle(ring);
  return {
    box: box.hidden ? null : { ...rect(box), radius: cs.borderTopLeftRadius, background: cs.backgroundColor, brief: box.classList.contains('ctx-brief'),
      first: lines[0] ? getComputedStyle(lines[0]).fontSize : '', second: lines[1] ? getComputedStyle(lines[1]).fontSize : '',
      cut: lines.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent) },
    view: innerWidth,
    ring: rect(ring), composer: rect(document.getElementById('composer')),
    ringHover: { background: rs.backgroundColor, outline: rs.outlineStyle, outlineWidth: rs.outlineWidth, outlineColor: rs.outlineColor },
    want: { menu: probe('backgroundColor', 'var(--vscode-menu-background, var(--at-raised))'), fill: probe('backgroundColor', 'var(--at-fill-hover)'),
      accent: probe('color', 'var(--at-accent)') },
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    hc: document.body.classList.contains('vscode-high-contrast'),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-ring-empty');
  if (!conv) { await theme(themeWas); return; }
  try {
    const { f } = conv;
    // RE1. The new conversation's ring is named 0% used.
    const named = await until(async () => { const r = await conv.read(); return r.ring && r.ring.label === EMPTY_NAME ? r : null; }, 15000) || await conv.read();
    check(!!named.ring && named.ring.label === EMPTY_NAME, `claude-ring-empty: a new Claude Code conversation's ring is named "${EMPTY_NAME}"`, named.ring);

    // RE2. Hovered, the box has the two lines alone.
    const box = await hoverRing(t, f, (b) => b.lines.length >= 1);
    check(!!box && JSON.stringify(box.lines) === JSON.stringify(LINES) && !box.figures && !box.rows.length,
      'hovered, the box over the ring says only "100% of context remaining until auto-compact." and "Click to see what fills the context. You can compact from there."', box);
    const l = await f.evaluate(look);
    const b = l.box;
    const above = b ? l.composer.top - b.bottom : NaN;
    check(!!b && b.brief && b.left >= -tol(0.5) && b.right <= l.view + tol(0.5) && b.cut.length === 0 && near(b.left, l.ring.left) && above >= -tol(0.5) && above <= l.chat,
      'the box is inside the page with neither line cut short, starts at the ring\'s left edge and ends a little above the message box, not over it', l);
    const radius = b ? parseFloat(b.radius) : NaN;
    check(!!b && radius > 0 && radius <= b.height / 2 && b.background === l.want.menu, 'its corners are round and its background is the theme\'s menu background', { radius: b && b.radius, background: b && b.background, want: l.want.menu });
    const first = b ? parseFloat(b.first) : NaN, second = b ? parseFloat(b.second) : NaN;
    check(!!b && first <= l.chat + tol(0.5) && first >= l.chat * 0.75 && second <= first + tol(0.5) && second >= l.chat * 0.7,
      'its lines are no bigger than the chat\'s text, the second no bigger than the first', { first: b && b.first, second: b && b.second, chat: l.chat });
    check(l.ringHover.background === l.want.fill, 'the hovered ring has the 14% hover fill of the row\'s buttons (--at-fill-hover)', { got: l.ringHover.background, want: l.want.fill });
    const again = await conv.read();
    check(!!again.ring && again.ring.label === EMPTY_NAME, 'after the hover the ring is still named 0% used', again.ring);
    await shot('claude-ring-empty-01-dark', { features: ['claude-context-usage'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern with no messages. Over the left part of the message box, its bottom edge a few pixels above the box\'s top edge and its left edge at the context ring\'s, a small rounded box with a thin grey edge holding two lines only: "100% of context remaining until auto-compact." in light text and, under it in smaller grey text, "Click to see what fills the context. You can compact from there.", on one line or wrapped onto two. It has no model name, no token count, no coloured bar and no rows of categories. The context ring under it, between the "/" button and the model\'s name, has a faint grey square behind it.' });
    await pointerAway(t.page, f, until);

    // RE3. In a high contrast theme the hovered ring has a dashed outline of the accent and no fill.
    await theme('Default High Contrast');
    const hc = await until(() => f.evaluate(() => document.body.classList.contains('vscode-high-contrast') || null), 15000);
    await f.hover('#ring');
    const h = await until(async () => { const x = await f.evaluate(look); return x.hc && x.ringHover.outline === 'dashed' ? x : null; }, 10000) || await f.evaluate(look);
    const ow = parseFloat(h.ringHover.outlineWidth), sp = await SP.screenPx(t.page);
    check(!!hc && h.ringHover.outline === 'dashed' && ow >= Math.min(1, sp) - 0.02 && ow <= 2 && h.ringHover.outlineColor === h.want.accent && /rgba\(0, 0, 0, 0\)|transparent/.test(h.ringHover.background),
      'in Default High Contrast the hovered ring has a thin dashed outline of the accent and no fill', h.ringHover);
  } finally {
    await t.page.mouse.move(2, 2).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run };
