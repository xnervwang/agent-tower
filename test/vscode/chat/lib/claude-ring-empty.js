// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Claude Code conversation's context ring and the box over it, for test/vscode/chat/run.js on the fake backend,
 * as the Claude Code panel's new look draws them before anything is in use: the ring named "0% context used, see usage
 * or compact" before and after a hover; hovered, a box of only "100% of context remaining until auto-compact." and
 * "Click to see usage or compact.", at most 286px wide, from the ring's left edge, ending 8px above the message box,
 * with 8px corners and the menu's background, its first line at 12/13 of the chat's size and the second at 0.85; the
 * ring hovered with the 14% fill (--at-fill-hover) in Dark Modern, and in Default High Contrast with no fill and a 1px
 * dashed outline of the accent (a whole screen pixel in a zoomed-out window, lib/screen-px.js). The theme is put back as it was.
 */
const { openClaude, hoverRing, EDITOR } = require('./t4-context');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

const EMPTY_NAME = '0% context used, see usage or compact';
const LINES = ['100% of context remaining until auto-compact.', 'Click to see usage or compact.'];
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;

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
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, bottom: b.bottom }; };
  const cs = getComputedStyle(box);
  const lines = [...box.children];
  const rs = getComputedStyle(ring);
  return {
    box: box.hidden ? null : { ...rect(box), radius: cs.borderTopLeftRadius, background: cs.backgroundColor, brief: box.classList.contains('ctx-brief'),
      first: lines[0] ? getComputedStyle(lines[0]).fontSize : '', second: lines[1] ? getComputedStyle(lines[1]).fontSize : '' },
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
      'hovered, the box over the ring says only "100% of context remaining until auto-compact." and "Click to see usage or compact."', box);
    const l = await f.evaluate(look);
    const b = l.box;
    check(!!b && b.brief && b.width <= 286.5 && near(b.left, l.ring.left) && near(b.bottom, l.composer.top - 8),
      'the box is at most 286px wide, starts at the ring\'s left edge and ends 8px above the message box, as the panel\'s new look places it', l);
    check(!!b && b.radius === '8px' && b.background === l.want.menu, 'its corners are 8px and its background is the theme\'s menu background', { radius: b && b.radius, background: b && b.background, want: l.want.menu });
    check(!!b && near(parseFloat(b.first), (l.chat * 12) / 13) && near(parseFloat(b.second), l.chat * 0.85),
      'its first line is at 12/13 of the chat\'s font size and the second at 0.85 of it', { first: b && b.first, second: b && b.second, chat: l.chat });
    check(l.ringHover.background === l.want.fill, 'the hovered ring has the 14% hover fill of the row\'s buttons (--at-fill-hover)', { got: l.ringHover.background, want: l.want.fill });
    const again = await conv.read();
    check(!!again.ring && again.ring.label === EMPTY_NAME, 'after the hover the ring is still named 0% used', again.ring);
    await shot('claude-ring-empty-01-dark', { features: ['claude-context-usage'], part: EDITOR,
      expect: 'A new Claude Code chat tab in Dark Modern with no messages. Over the left part of the message box, its bottom edge a few pixels above the box\'s top edge and its left edge at the context ring\'s, a small rounded box with a thin grey edge holding two lines only: "100% of context remaining until auto-compact." in light text and, under it in smaller grey text, "Click to see usage or compact.". It has no model name, no token count, no coloured bar and no rows of categories. The context ring under it, between the "/" button and the model\'s name, has a faint grey square behind it.' });
    await pointerAway(t.page, f, until);

    // RE3. In a high contrast theme the hovered ring has a dashed outline of the accent and no fill.
    await theme('Default High Contrast');
    const hc = await until(() => f.evaluate(() => document.body.classList.contains('vscode-high-contrast') || null), 15000);
    await f.hover('#ring');
    const h = await until(async () => { const x = await f.evaluate(look); return x.hc && x.ringHover.outline === 'dashed' ? x : null; }, 10000) || await f.evaluate(look);
    check(!!hc && h.ringHover.outline === 'dashed' && SP.isEdge(h.ringHover.outlineWidth, 1, await SP.screenPx(t.page)) && h.ringHover.outlineColor === h.want.accent && /rgba\(0, 0, 0, 0\)|transparent/.test(h.ringHover.background),
      'in Default High Contrast the hovered ring has a 1px dashed outline of the accent and no fill', h.ringHover);
  } finally {
    await t.page.mouse.move(2, 2).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run };
