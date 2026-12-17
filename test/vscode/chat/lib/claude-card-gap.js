// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's request card 6px over the message box, as the Claude Code panel's new look holds its card, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-card-gap.js).
 *
 * The turn writes more notes than the page holds, then asks to Write a file. Its card, open and then folded to its
 * title, stands with its bottom 6px over the top of the message box in Dark 2026, Light 2026 and both high contrast
 * themes. While it waits the bar under the log is marked, its fading strip clear, so that the card is not faded out, and
 * the card's lowest shadow is the page's ground grown by the gap and moved down by it, under the card's own shadow
 * (none in a high contrast theme). With the log scrolled to its top the card stays there and the button to the latest
 * message shows 8px over the card, in the middle of the page. Unfolded and allowed, the card settles, the bar's strip
 * fades the log out again and the button stands 8px over the message box. The file is written and the turn ends. Colours
 * are compared with what the page's own names for them resolve to there, lengths within half a pixel. The theme is put
 * back as it was.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-card-gap] Write the gap file.';
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
const GAP = 6;
const NEAR = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;

/* The page's theme, its waiting card ({ id, folded, top, bottom, height, shadow } or null), the message box's top, the
   bar's mark and background with what the page's names for the two backgrounds resolve to, the button to the latest
   message (null while hidden) and the log's scroll. */
function readGap() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const probe = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); document.body.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const b = document.body.classList;
  const card = [...document.querySelectorAll('#log > .permission:not(.settled)')].find((c) => c.getClientRects().length);
  const bar = document.getElementById('bottom');
  const box = document.getElementById('composer').getBoundingClientRect();
  const jump = document.getElementById('toBottom');
  const log = document.getElementById('log');
  const fade = parseFloat(getComputedStyle(bar).paddingTop);
  const out = {
    theme: b.contains('vscode-high-contrast-light') ? 'high-contrast-light' : b.contains('vscode-high-contrast') ? 'high-contrast' : b.contains('vscode-light') ? 'light' : 'dark',
    started: typeof window.ClaudeCardGap === 'object' && !!window.ClaudeCardGap,
    boxTop: r2(box.top), boxLeft: r2(box.left), boxRight: r2(box.right), page: innerWidth,
    holds: bar.classList.contains('cc-holds-card'), fade, barImage: getComputedStyle(bar).backgroundImage,
    clearStrip: probe('background-image', `linear-gradient(transparent ${fade}px, var(--page-bg) 0)`),
    fadeStrip: probe('background-image', `linear-gradient(transparent, var(--page-bg) ${fade}px)`),
    ground: probe('color', 'var(--page-bg)'),
    ownShadow: probe('box-shadow', 'var(--cc-card-shadow)'),
    card: null, jump: null, scroll: { top: log.scrollTop, max: log.scrollHeight - log.clientHeight },
  };
  if (card) {
    const c = card.getBoundingClientRect();
    out.card = { id: (card.querySelector('button[data-decision="allowOnce"]') || {}).dataset?.request || '', folded: card.classList.contains('folded'),
      top: r2(c.top), bottom: r2(c.bottom), height: r2(c.height), left: r2(c.left), right: r2(c.right), shadow: getComputedStyle(card).boxShadow };
  }
  if (jump && !jump.hidden && jump.getClientRects().length) {
    const j = jump.getBoundingClientRect();
    out.jump = { top: r2(j.top), bottom: r2(j.bottom), middle: r2((j.left + j.right) / 2) };
  }
  return out;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { GAP: TURN } = C.turnOf('claude-card-gap');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in card gap' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readGap);
  const onTheme = (tag, test) => until(async () => { const x = await read(); return x.theme === tag && test(x) ? x : null; }, 20000, 200);
  /* The ground in the gap: the card's shape grown by the gap and moved down by it, in the page's background, its last
     shadow, the card's own shadow over it where the theme gives one. */
  const groundOf = (x) => `${x.ground} 0px ${GAP}px 0px ${GAP}px`;
  const shadowed = (x) => !!x.card && x.card.shadow === (x.ownShadow === 'none' ? groundOf(x) : `${x.ownShadow}, ${groundOf(x)}`);
  /* The card standing 6px over the message box, as wide as it, the bar marked with its strip clear. */
  const holds = (x) => !!x.card && near(x.boxTop - x.card.bottom, GAP) && near(x.card.left, x.boxLeft) && near(x.card.right, x.boxRight)
    && x.holds && x.barImage === x.clearStrip && shadowed(x);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // CG1. The card, open, 6px over the box in each theme.
    const first = await until(async () => { const x = await read(); return x.card && !x.card.folded ? x : null; }, 30000, 200) || await read();
    if (!check(!!first.card && first.started, 'the Write asks with its card, open, and the page has started the gap\'s script', { card: first.card, started: first.started })) return;
    const id = first.card.id;
    for (const [themeName, tag] of THEMES) {
      changedTheme = true;
      await setTheme(themeName);
      const x = await onTheme(tag, (v) => holds(v)) || await read();
      check(holds(x), `${themeName}: open, the card's bottom 6px over the message box's top, the bar's strip clear while it waits, the page's ground under the card's shadow in the gap`,
        { card: x.card, boxTop: x.boxTop, gap: x.card && x.boxTop - x.card.bottom, holds: x.holds, barImage: x.barImage, clearStrip: x.clearStrip, ground: x.ground, ownShadow: x.ownShadow });
      if (tag === 'light') {
        await shot('claude-card-gap-01-light-open', { features: ['claude-card-gap'], part: C.EDITOR,
          expect: 'A Claude Code chat tab in Light 2026 with notes "Rate note 1" to "Rate note 40" in the log. The request card "Allow write to rates_gap.py?" open right above the message box, a thin strip of the white page between the card\'s bottom edge and the box\'s top edge with the card\'s soft grey shadow falling on it. Not: a wide band between the card and the box, the card\'s lower part faded into the page, notes showing between the card and the box.' });
      }
    }

    // CG2. Folded to its title: still 6px over the box, in each theme.
    await C.tap(f, '#log > .permission:not(.settled) .perm-fold');
    for (const [themeName, tag] of THEMES) {
      await setTheme(themeName);
      const x = await onTheme(tag, (v) => !!v.card && v.card.folded && holds(v)) || await read();
      check(!!x.card && x.card.folded && holds(x) && near(x.card.top, x.boxTop - GAP - x.card.height),
        `${themeName}: folded to its title, the card stands as close over the box, its top the box's top less 6px and its own height`, { card: x.card, boxTop: x.boxTop, holds: x.holds, barImage: x.barImage });
      if (tag === 'dark') {
        await shot('claude-card-gap-02-dark-folded', { features: ['claude-card-gap'], part: C.EDITOR,
          expect: 'The same tab in Dark 2026: the request card folded to one row "Allow write to rates_gap.py?" with a blue dot at its left and the fold arrow at its right, its bottom edge a few pixels over the message box\'s top edge, the dark page between them. Not: a band as tall as a line between the card and the box, the card\'s row dimmed at its bottom.' });
      } else if (tag === 'high-contrast') {
        await shot('claude-card-gap-03-high-contrast-folded', { features: ['claude-card-gap'], part: C.EDITOR,
          expect: 'The same tab in the black high contrast theme: the folded card framed in the theme\'s border colour, its frame a few pixels over the message box\'s frame, black between the two frames. Not: the two frames touching, a wide black band between them.' });
      }
    }
    await setTheme('Dark 2026');
    await onTheme('dark', (v) => holds(v));

    // CG3. The log scrolled to its top: the card stays, the button to the latest message 8px over it.
    await f.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = 0; log.dispatchEvent(new Event('scroll')); });
    const up = await until(async () => { const x = await read(); return x.jump && x.card && near(x.jump.bottom, x.card.top - 8) ? x : null; }, 10000, 100) || await read();
    check(up.scroll.top === 0 && up.scroll.max > 0 && holds(up), 'scrolled to the log\'s top, the folded card still stands 6px over the box', { scroll: up.scroll, card: up.card, boxTop: up.boxTop });
    check(!!up.jump && !!up.card && near(up.jump.bottom, up.card.top - 8) && near(up.jump.middle, up.page / 2),
      'the button to the latest message shows 8px over the card, in the middle of the page', { jump: up.jump, card: up.card, page: up.page });
    await shot('claude-card-gap-04-scrolled', { features: ['claude-card-gap'], part: C.EDITOR,
      expect: 'The same tab in Dark 2026 scrolled to the top of the log: the first notes at the top, the folded card still right above the message box, and a small round button with a down arrow in the middle a little above the card, clear of it. Not: the round button on the card or over its words, the card gone from above the box.' });

    // CG4. Unfolded and allowed: the card settles and the bar is as it is without one.
    await C.tap(f, '#log > .permission:not(.settled) .perm-fold');
    await until(async () => { const x = await read(); return x.card && !x.card.folded ? x : null; }, 10000, 100);
    await C.tap(f, `#log > .permission:not(.settled) button[data-decision="allowOnce"][data-request="${id}"]`);
    const done = await until(async () => { const x = await read(); return !x.card && !x.holds ? x : null; }, 30000, 200) || await read();
    check(!done.card && !done.holds && done.barImage === done.fadeStrip, 'allowed, the card settles, the bar no longer marked, its strip fading the log out again',
      { card: done.card, holds: done.holds, barImage: done.barImage, fadeStrip: done.fadeStrip });
    await f.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = 0; log.dispatchEvent(new Event('scroll')); });
    const over = await until(async () => { const x = await read(); return x.jump && near(x.jump.bottom, x.boxTop - 8) ? x : null; }, 10000, 100) || await read();
    check(!!over.jump && near(over.jump.bottom, over.boxTop - 8), 'scrolled up again, the button to the latest message stands 8px over the message box', { jump: over.jump, boxTop: over.boxTop });

    // CG5. The file is written and the turn ends with its reply, the page logging no error.
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(TURN.done) ? r : null; }, 30000, 300);
    check(C.fileText(folder, TURN.file) === TURN.content, 'the file is written', C.fileText(folder, TURN.file));
    check(!!ended && !ended.cards.length && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, the page logging no error',
      ended && { cards: ended.cards.length, broken: ended.broken, errors: ended.errors });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readGap };
