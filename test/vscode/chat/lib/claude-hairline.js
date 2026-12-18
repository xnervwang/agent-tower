// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colour of the page's thin lines on a Claude Code page (chat/media/claude-look.css, --at-hairline and
 * --at-hairline-strong), as the Claude Code panel's new look works its own out: 11% and 19% of the panel's text colour,
 * the theme's lifted to a lightness of at least .79 in a dark theme and held to at most .5 in a light one, not of the
 * theme's text colour itself; the contrast border in a high contrast theme. For test/vscode/chat/run.js on the stand-in
 * claude program, on an empty conversation in a tab.
 *
 * In the window's dark theme as it is, and then with the theme's text colour made a middling grey (#8c8c8c, a lightness
 * of about .64, which the panel lifts to .79 in a dark theme and holds to .5 in a light one) in a dark and a light theme,
 * the hairline, the strong hairline and a quiet button's edge are the panel's, and not the grey's 11%; the line under
 * the page's header is the hairline. The message box's edge at rest is not a hairline: it is the page's mark, the
 * orange of a Claude Code page's part of the extension's icon (#ff8a5b, the deeper #c35422 in a light theme), 30% into
 * the box's own ground (chat.css #composer, --box-at-rest). In a dark and a light high contrast theme the lines and the
 * box's edge are the contrast border. The colours wanted are worked out in the page from the theme's colours as the
 * panel works its own out. The theme and the colour customizations are put back as they were.
 */
const C = require('./t2-cards');
const { rgba } = require('./claude-diff-sides');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

/* The middling grey the theme's text colour is made. */
const GREY = '#8c8c8c';
/* How far two colour channels may differ, out of 1; how far two lengths, in pixels. */
const SAME_INK = 0.004;
const NEAR = 0.5;

/* The page's thin lines as drawn and as the panel would draw them with this theme: { theme, fg, agent, place, want: {
   hairline, strong, rawHairline, box }, got: { hairline, strong, quiet, line }, head: { color, width }, box: { color,
   width, focused, mode } }. */
function readLines() {
  const b = document.body.classList;
  const theme = b.contains('vscode-high-contrast') ? (b.contains('vscode-high-contrast-light') ? 'hc-light' : 'hc') : b.contains('vscode-light') ? 'light' : 'dark';
  const probe = (value) => { const s = document.createElement('span'); s.style.color = value; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  /* The panel's text colour: the theme's, at a lightness of at least .79 in a dark theme and at most .5 in a light one,
     the theme's own in a high contrast one. */
  const ink = theme.startsWith('hc') ? 'var(--vscode-foreground)'
    : theme === 'light' ? 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)'
      : 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)';
  const of = (pct) => (theme.startsWith('hc') ? 'var(--vscode-contrastBorder)' : `color-mix(in srgb, ${ink} ${pct}%, transparent)`);
  const head = document.getElementById('pageHead');
  const box = document.getElementById('composer');
  const mode = document.getElementById('mode');
  const k = (e) => e && getComputedStyle(e);
  /* The box's edge at rest: a Claude Code page's mark 30% into the box's ground, the contrast border in high contrast. */
  const mark = theme === 'light' ? '#c35422' : '#ff8a5b';
  const boxRest = theme.startsWith('hc') ? of(19) : box ? `color-mix(in srgb, ${mark} 30%, ${k(box).backgroundColor})` : 'transparent';
  return {
    theme, fg: getComputedStyle(document.documentElement).getPropertyValue('--vscode-foreground').trim().toLowerCase(),
    agent: document.body.dataset.agent || '', place: document.documentElement.dataset.place || '',
    want: { hairline: probe(of(11)), strong: probe(of(19)), rawHairline: probe('color-mix(in srgb, var(--vscode-foreground) 11%, transparent)'), box: probe(boxRest) },
    got: { hairline: probe('var(--at-hairline)'), strong: probe('var(--at-hairline-strong)'), quiet: probe('var(--at-quiet-button-border)'), line: probe('var(--line)') },
    head: head && head.offsetHeight ? { color: k(head).borderBottomColor, width: parseFloat(k(head).borderBottomWidth) || 0, style: k(head).borderBottomStyle } : null,
    box: box ? { color: k(box).borderTopColor, width: parseFloat(k(box).borderTopWidth) || 0, focused: box.matches(':focus-within'), mode: mode ? mode.value : '' } : null,
  };
}

/* Takes the focus out of the message box, so that its edge is the one at rest. */
function blurBox() {
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  return !document.getElementById('composer').matches(':focus-within');
}

const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= SAME_INK); };
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* The checks of one theme's lines `r`, named by `tag`; `grey` when the theme's text colour is the middling grey, so that
   the panel's lines are not the grey's. */
function linesAre(check, r, tag, grey) {
  if (!check(!!r && !!r.head && !!r.box, `${tag}: the page has its header and its message box`, r && { head: r.head, box: !!r.box })) return;
  const hc = r.theme.startsWith('hc');
  const kind = hc ? 'the contrast border' : `11% of the panel's text colour, ${r.want.hairline}`;
  check(sameInk(r.got.hairline, r.want.hairline), `${tag}: the hairline is ${kind}`, { got: r.got.hairline, want: r.want.hairline, fg: r.fg });
  check(sameInk(r.got.strong, r.want.strong), `${tag}: the strong hairline is ${hc ? 'the contrast border' : `19% of it, ${r.want.strong}`}`, { got: r.got.strong, want: r.want.strong });
  if (r.theme !== 'light') check(sameInk(r.got.quiet, r.got.strong), `${tag}: a quiet button's edge is the strong hairline`, { quiet: r.got.quiet, strong: r.got.strong });
  check(sameInk(r.got.line, r.got.hairline), `${tag}: the line the older rules draw is the hairline`, { line: r.got.line, hairline: r.got.hairline });
  if (grey) check(!sameInk(r.got.hairline, r.want.rawHairline), `${tag}: and not 11% of the theme's grey text colour, ${r.want.rawHairline}`, { got: r.got.hairline, grey: r.want.rawHairline });
  check(near(r.head.width, 1) && r.head.style === 'solid' && sameInk(r.head.color, r.want.hairline), `${tag}: the line under the header is 1px of the hairline`, r.head);
  check(!r.box.focused && near(r.box.width, 1) && sameInk(r.box.color, r.want.box),
    `${tag}: the message box's edge at rest is 1px of ${hc ? 'the contrast border' : "the page's orange 30% into the box's ground"}`, { box: r.box, want: r.want.box });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const conf = (key) => call('return vscode.workspace.getConfiguration("workbench").inspect(arg).globalValue;', key);
  const put = (key, value) => call(`await vscode.workspace.getConfiguration("workbench").update(arg[0], arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global);
    return true;`, [key, value === undefined ? null : value]);
  const themeWas = await conf('colorTheme');
  const customWas = await conf('colorCustomizations');
  const themeOf = (ui, re) => call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
    .filter((e) => e.uiTheme === arg[0]); const named = x.find((e) => new RegExp(arg[1]).test(e.path || ""));
    const one = named || x[0]; return one ? (one.id || one.label) : null;`, [ui, re]);
  const conv = await C.open(t, { channel: 'Stand-in hairline' });
  if (!conv) return;
  const { f } = conv;
  /* The lines once the page is in theme `theme` with the text colour `fg` (any when null), the box out of focus. */
  const settled = (theme, fg = null) => until(async () => {
    await f.evaluate(blurBox);
    const r = await f.evaluate(readLines);
    return r && r.theme === theme && (!fg || r.fg === fg) && r.box && !r.box.focused ? r : null;
  }, 20000, 300);
  let changedTheme = false;
  let customized = false;
  try {
    const first = await f.evaluate(readLines);
    check(!!first && first.agent === 'Claude Code' && first.place === 'tab', 'the conversation is a Claude Code page in a tab', first && { agent: first.agent, place: first.place });

    // HL1. The window's dark theme as it is.
    const dark = await themeOf('vs-dark', 'dark_modern|dark_2026|dark_plus|dark');
    if (check(!!dark, 'VS Code has a dark theme to pick', dark)) {
      changedTheme = true;
      await put('colorTheme', dark);
      const r = await settled('dark') || await f.evaluate(readLines);
      linesAre(check, r, 'dark', false);
    }

    // HL2. The dark theme with a middling grey text colour: the panel lifts it, and the lines follow the lifted one.
    customized = true;
    await put('colorCustomizations', { ...(customWas || {}), foreground: GREY });
    const darkGrey = await settled('dark', GREY) || await f.evaluate(readLines);
    check(!!darkGrey && darkGrey.fg === GREY, `the theme's text colour is ${GREY}`, darkGrey && darkGrey.fg);
    linesAre(check, darkGrey, 'dark, grey text', true);
    await pointerAway(page, f, until);
    await shot('claude-hairline-01-dark-grey', { features: ['claude-hairline'], part: C.EDITOR,
      expect: 'An empty Claude Code conversation in a tab, a dark theme whose text is a middling grey: the header at the top with a thin faint line under it across the page, and the message box at the foot with a faint edge a little stronger than that line, both a light grey rather than a dim one. Not: no line under the header, a box with no edge, or a line or edge so dark that it is hard to see on the dark page.' });

    // HL3. A light theme with the same grey text colour: the panel holds it to .5, and the lines follow that.
    const light = await themeOf('vs', 'light_modern|light_2026|light_plus|light');
    if (check(!!light, 'VS Code has a light theme to pick', light)) {
      changedTheme = true;
      await put('colorTheme', light);
      const lit = await settled('light', GREY) || await f.evaluate(readLines);
      linesAre(check, lit, 'light, grey text', true);
      check(!!lit && !!darkGrey && !sameInk(lit.got.hairline, darkGrey.got.hairline), "the light theme's hairline is not the dark theme's", { light: lit && lit.got.hairline, dark: darkGrey && darkGrey.got.hairline });
      await pointerAway(page, f, until);
      await shot('claude-hairline-02-light-grey', { features: ['claude-hairline'], part: C.EDITOR,
        expect: 'The same empty conversation in a light theme whose text is a middling grey: a thin faint grey line under the header and a faint grey edge round the message box, a little darker than the line. Not: no line under the header, a box with no edge, or a line or edge so pale that it is lost on the white page.' });
    }

    // HL4. High contrast themes, dark and light: both lines the contrast border.
    for (const [ui, re, theme] of [['hc-black', 'hc_black|hc-black', 'hc'], ['hc-light', 'hc_light|hc-light', 'hc-light']]) {
      const id = await themeOf(ui, re);
      if (!check(!!id, `VS Code has a ${theme === 'hc' ? 'dark' : 'light'} high contrast theme to pick`, id)) continue;
      changedTheme = true;
      await put('colorTheme', id);
      const high = await settled(theme) || await f.evaluate(readLines);
      linesAre(check, high, theme === 'hc' ? 'high contrast' : 'light high contrast', false);
      if (theme === 'hc') {
        await pointerAway(page, f, until);
        await shot('claude-hairline-03-high-contrast', { features: ['claude-hairline'], part: C.EDITOR,
          expect: 'The same empty conversation in a dark high contrast theme: the line under the header and the message box\'s edge both in the contrast border\'s colour, as bright as the other edges of the window. Not: a faint grey line or edge, or none.' });
      }
    }
  } finally {
    if (customized) await put('colorCustomizations', customWas).catch(() => {});
    if (changedTheme) await put('colorTheme', themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readLines };
