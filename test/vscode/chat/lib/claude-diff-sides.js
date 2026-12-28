// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line between the two columns of an edit drawn side by side, and the cell across from a line that has none, as the
 * Claude Code panel's new look draws them (chat/media/chat.css, .tool-diff.cc-row .diff-split), for
 * test/vscode/chat/run.js on the stand-in claude program, with the turn of helper/stand-in-turns/claude-diff-sides.js:
 * an Edit that replaces one line with three and one that replaces three with one.
 *
 * With the side bars closed, both Edits are side by side. In each pair the two columns are a little apart and of the
 * same width; the left cell, whatever it holds, casts a sharp shadow that fills that gap in the panel's hairline (11% of
 * its text colour, the contrast border in a high contrast theme); the right cell has no left border. A cell with no line
 * across from it, on the left of the first Edit's added lines and on the right of the second Edit's removed ones, is
 * striped on the slant in 14% of the panel's text colour, in square tiles no larger than a line. The colours wanted are
 * worked out in the page from the theme's colours as the panel works its own out, in a dark, a light and a high contrast
 * theme. In forced colours the shadows and stripes are gone and an unchanged line's right cell has a left edge of its own. The side
 * bars, the theme and the forced colours are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { roomFor } = require('./claude-two-sides');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const FM = require('./forced-marks');
const FS = require('./forced-sweep');

const MESSAGE = '[turn:claude-diff-sides] Raise the limit and keep ALPHA alone.';
/* How far two lengths that should be the same may differ, in pixels; how far two colour channels, out of 1. */
const NEAR = 0.5;
const SAME_INK = 0.004;

/* The pairs side by side of the row whose change has a line with `has`, as drawn, and the colours the panel would draw
   its line and stripes in with this theme: { theme, forced, split, want: { hairline, hatch }, pairs: [{ gap, width,
   cells: [{ kind, left, right, width, height, shadow, border, borderStyle, image, size, line }] }] }, positions from the
   pair's left edge. Null when no row shows such a change. */
function readSides(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(has)));
  if (!diff) return null;
  const probe = (value) => { const s = document.createElement('span'); s.style.color = value; diff.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const b = document.body.classList;
  const theme = b.contains('vscode-high-contrast') ? 'hc' : b.contains('vscode-light') ? 'light' : 'dark';
  /* The panel's text colour: the theme's, at a lightness of at least .79 in a dark theme and at most .5 in a light one. */
  const ink = theme === 'hc' ? 'var(--vscode-foreground)'
    : theme === 'light' ? 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)'
      : 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)';
  const want = { hairline: probe(theme === 'hc' ? 'var(--vscode-contrastBorder)' : `color-mix(in srgb, ${ink} 11%, transparent)`),
    hatch: probe(`color-mix(in srgb, ${ink} 14%, transparent)`) };
  const pairs = [...diff.querySelectorAll('.diff-split')].map((p) => {
    const pr = p.getBoundingClientRect();
    return { gap: getComputedStyle(p).columnGap, width: pr.width, cells: [...p.children].map((c) => {
      const k = getComputedStyle(c);
      const r = c.getBoundingClientRect();
      return { kind: c.classList.contains('d-none') ? 'none' : c.classList.contains('d-del') ? 'del' : c.classList.contains('d-add') ? 'add' : 'ctx',
        left: r.left - pr.left, right: r.right - pr.left, width: r.width, height: r.height, shadow: k.boxShadow,
        border: parseFloat(k.borderLeftWidth) || 0, borderStyle: k.borderLeftStyle, borderColor: k.borderLeftColor, image: k.backgroundImage, size: k.backgroundSize, line: parseFloat(k.lineHeight) || 0 };
    }) };
  });
  return { theme, forced: matchMedia('(forced-colors: active)').matches, cc: diff.classList.contains('cc-row'), split: pairs.length > 0, want, pairs };
}

/* Scrolls the log so that the row with `has` in its change is near the top. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'start' });
  return !!diff;
}

/* A computed colour as [r, g, b, alpha], each out of 1: rgb(), rgba(), color(srgb ...) or oklab(); null for others. */
function rgba(s) {
  const t = String(s || '').trim();
  if (t === 'transparent') return [0, 0, 0, 0];
  const nums = (x) => x.split(/[\s,/]+/).filter(Boolean).map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : Number(v)));
  let m = /^rgba?\(([^)]*)\)$/.exec(t);
  if (m) { const [r, g, b, a = 1] = nums(m[1]); return [r / 255, g / 255, b / 255, a]; }
  m = /^color\(srgb ([^)]*)\)$/.exec(t);
  if (m) { const [r, g, b, a = 1] = nums(m[1]); return [r, g, b, a]; }
  m = /^oklab\(([^)]*)\)$/.exec(t);
  if (m) {
    const [L, A, B, alpha = 1] = nums(m[1]);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s3 = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s3, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s3, -0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s3];
    const gamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    return [...lin.map(gamma), alpha];
  }
  return null;
}
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= SAME_INK); };
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A computed box-shadow of one shadow as { color, x, y, blur, spread }; null for none or for several. */
function shadowOf(s) {
  const m = /^([a-z-]+\([^()]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px$/.exec(String(s || '').trim());
  return m ? { color: m[1], x: Number(m[2]), y: Number(m[3]), blur: Number(m[4]), spread: Number(m[5]) } : null;
}
/* A computed linear-gradient() as { angle, stops: [{ color, at }] }; null for anything else. */
function gradientOf(s) {
  const m = /^linear-gradient\((.*)\)$/.exec(String(s || '').trim());
  if (!m) return null;
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of m[1]) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim());
  const [angle, ...rest] = parts;
  return { angle, stops: rest.map((p) => { const x = /^(.*\)|transparent)\s*([-\d.]+(?:%|px))?$/.exec(p); return x ? { color: x[1], at: x[2] || '' } : { color: p, at: '' }; }) };
}

/* The checks of one Edit's pairs `r` drawn as the panel draws them, named by `what` and `tag`; `empty` the side its
   empty cells are on. */
function drawnAs(check, r, what, tag, empty) {
  if (!check(!!r && r.cc && r.split && r.pairs.length > 0, `${tag}: ${what} is side by side in a Claude Code row`, r && { cc: r.cc, split: r.split })) return;
  const cells = r.pairs.flatMap((p) => p.cells);
  const gap = (p) => parseFloat(p.gap) || 0;
  check(r.pairs.every((p) => gap(p) > 0 && p.gap === r.pairs[0].gap && p.cells.length === 2), `${tag}: ${what}'s two columns are a little apart, as far in every pair`, r.pairs.map((p) => p.gap));
  check(r.pairs.every((p) => near(p.cells[1].left - p.cells[0].right, gap(p)) && near(p.cells[0].width, p.cells[1].width) && near(p.cells[0].width + p.cells[1].width + gap(p), p.width)),
    `${tag}: in each of ${what}'s pairs the columns are of the same width, the gap between them filling the pair`,
    r.pairs.map((p) => ({ width: p.width, left: [p.cells[0].left, p.cells[0].right], right: [p.cells[1].left, p.cells[1].right] })));
  const lefts = r.pairs.map((p) => ({ kind: p.cells[0].kind, s: shadowOf(p.cells[0].shadow), raw: p.cells[0].shadow, gap: gap(p) }));
  check(lefts.every((x) => x.s && x.s.x > 0 && near(x.s.x, x.gap) && x.s.y === 0 && x.s.blur === 0 && x.s.spread === 0),
    `${tag}: the left cell of each of ${what}'s pairs, whatever it holds, casts a sharp shadow that fills the gap`, lefts.map((x) => `${x.kind}: ${x.raw} (gap ${x.gap})`));
  check(lefts.every((x) => x.s && sameInk(x.s.color, r.want.hairline)), `${tag}: in the panel's hairline, ${r.want.hairline}`, lefts.map((x) => x.s && x.s.color));
  /* A cell of a line added or removed has that line's left edge (claude-card-diff.css): clear, a solid bar in a high
     contrast theme. */
  const edgeOf = (c) => (c.kind === 'add' || c.kind === 'del'
    ? c.border > 0 && (r.theme === 'hc' ? c.borderStyle === 'solid' : c.borderColor === 'rgba(0, 0, 0, 0)')
    : c.border === 0);
  check(r.pairs.every((p) => p.cells[1].shadow === 'none' && edgeOf(p.cells[1])),
    `${tag}: no right cell of ${what} has a shadow, and none a left border but the edge of a line added or removed`,
    r.pairs.map((p) => [p.cells[1].kind, p.cells[1].shadow, p.cells[1].border, p.cells[1].borderColor]));
  const none = r.pairs.flatMap((p, i) => p.cells.map((c, side) => ({ ...c, row: i, side: side ? 'right' : 'left' }))).filter((c) => c.kind === 'none');
  check(none.length === 2 && none.every((c) => c.side === empty), `${tag}: ${what} has two empty cells, on the ${empty}`, none.map((c) => `${c.row}:${c.side}`));
  const hatch = none.map((c) => ({ g: gradientOf(c.image), size: c.size, line: c.line, height: c.height,
    across: r.pairs[c.row].cells[c.side === 'left' ? 1 : 0].height }));
  check(hatch.every((h) => h.g && /^-?(45|135|225|315)deg$/.test(h.g.angle) && h.g.stops.filter((x) => /%$/.test(x.at)).length >= 2),
    `${tag}: each of ${what}'s empty cells is striped on the slant`, hatch.map((h) => h.g));
  check(hatch.every((h) => h.g && h.g.stops.every((x) => (rgba(x.color) || [0, 0, 0, 1])[3] === 0 || sameInk(x.color, r.want.hatch))),
    `${tag}: in 14% of the panel's text colour, ${r.want.hatch}`, hatch.map((h) => h.g && h.g.stops.map((x) => x.color)));
  check(hatch.every((h) => { const [w, hh] = String(h.size).split(/\s+/).map(parseFloat); return w > 0 && near(w, hh) && w <= h.line + tol(0.5); }),
    `${tag}: in square tiles no larger than a line, so that the stripes show within each line`, hatch.map((h) => [h.size, h.line]));
  check(hatch.every((h) => near(h.height, h.across)), `${tag}: each empty cell as high as the line across from it`, hatch.map((h) => [h.height, h.across]));
  check(cells.filter((c) => c.kind !== 'none').every((c) => c.image === 'none'), `${tag}: no other cell of ${what} is striped`, cells.map((c) => [c.kind, c.image.slice(0, 20)]));
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { FILE, BEFORE, GROW, SHRINK, REPLY } = C.turnOf('claude-diff-sides');
  C.putFiles(folder, { [FILE]: BEFORE });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call(`await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global);
    return true;`, id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in sides line' });
  if (!conv) return;
  const { f } = conv;
  /* A line each Edit adds, to tell their rows apart. */
  const grown = GROW.new.split('\n').pop();
  const shrunk = SHRINK.new;
  /* Both Edits' pairs once both are side by side in theme `theme` and, with `forced`, in forced colours or not. */
  const both = (theme, forced = false) => until(async () => {
    const x = await Promise.all([grown, shrunk].map((h) => f.evaluate(readSides, h)));
    return x.every((r) => r && r.split && r.theme === theme && r.forced === forced) ? x : null;
  }, 20000, 300);
  const themeOf = (ui, re) => call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
    .filter((e) => e.uiTheme === arg[0]); const named = x.find((e) => new RegExp(arg[1]).test(e.path || ""));
    const one = named || x[0]; return one ? (one.id || one.label) : null;`, [ui, re]);
  let reopen = null;
  let changedTheme = false;
  let forcedOn = false;
  try {
    await C.send(f, MESSAGE);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(REPLY) ? r : null; }, 30000, 300);
    if (!check(!!ended && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { errors: ended.errors })) return;
    reopen = await roomFor(page, call);

    // SL1. A dark theme: the line between the columns in the hairline, the empty cells striped.
    const dark = await both('dark') || await Promise.all([grown, shrunk].map((h) => f.evaluate(readSides, h)));
    drawnAs(check, dark[0], 'the first Edit', 'dark', 'left');
    drawnAs(check, dark[1], 'the second Edit', 'dark', 'right');
    await f.evaluate(bringIn, GROW.new.split('\n')[0]);
    await pointerAway(page, f, until);
    await shot('diff-sides-01-dark', { features: ['claude-diff-sides'], part: C.EDITOR,
      expect: 'A Claude Code conversation alone in the window, a dark theme. Two Edit rows of limits.js, open, each in two columns of the same width with one thin faint line between them from the top of the box to its bottom. In the first, "const LIMIT = 10;" on red on the left across from "const LIMIT = 12;" on green, then "const FLOOR = 2;" and "const CEILING = 40;" on green on the right with grey diagonal stripes on the left across from them. In the second, "const ALPHA = 1;", "const BETA = 2;" and "const GAMMA = 3;" on red on the left, "const ALPHA = 7;" on green on the right across from the first, then grey diagonal stripes on the right across from the other two. Not: a blank dark cell where the stripes should be, a bright or thick line between the columns, or the right column starting further right than its half of the box.' });

    // SL2. A light theme.
    const light = await themeOf('vs', 'light_modern|light_plus|light');
    if (check(!!light, 'VS Code has a light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const lit = await both('light') || await Promise.all([grown, shrunk].map((h) => f.evaluate(readSides, h)));
      drawnAs(check, lit[0], 'the first Edit', 'light', 'left');
      drawnAs(check, lit[1], 'the second Edit', 'light', 'right');
      check(!!lit[0] && !!dark[0] && !sameInk(lit[0].want.hatch, dark[0].want.hatch), "the light theme's stripes are not the dark theme's", { light: lit[0] && lit[0].want, dark: dark[0] && dark[0].want });
      await f.evaluate(bringIn, GROW.new.split('\n')[0]);
      await pointerAway(page, f, until);
      await shot('diff-sides-02-light', { features: ['claude-diff-sides'], part: C.EDITOR,
        expect: 'The same two Edit rows in a light theme: a thin faint dark line between the two columns of each, pale grey diagonal stripes on the left of the first Edit across from "const FLOOR = 2;" and "const CEILING = 40;", and on the right of the second across from "const BETA = 2;" and "const GAMMA = 3;". Not: light stripes or a light line on the white page, or a blank cell where the stripes should be.' });
    }

    // SL3. A high contrast theme: the line in the contrast border.
    const hc = await themeOf('hc-black', 'hc_black|hc-black');
    if (check(!!hc, 'VS Code has a high contrast theme to pick', hc)) {
      changedTheme = true;
      await setTheme(hc);
      const high = await both('hc') || await Promise.all([grown, shrunk].map((h) => f.evaluate(readSides, h)));
      drawnAs(check, high[0], 'the first Edit', 'high contrast', 'left');
      drawnAs(check, high[1], 'the second Edit', 'high contrast', 'right');
      await f.evaluate(bringIn, GROW.new.split('\n')[0]);
      await pointerAway(page, f, until);
      await shot('diff-sides-03-high-contrast', { features: ['claude-diff-sides'], part: C.EDITOR,
        expect: 'The same two Edit rows in a high contrast theme, on black: between the two columns of each a thin line in the contrast border\'s colour, the same as the box\'s edge, from the top of the box to its bottom; faint white diagonal stripes in the empty cells, on the left of the first Edit and on the right of the second. Not: no line between the columns, or a blank cell where the stripes should be.' });
    }
    if (changedTheme) { await setTheme(themeWas); changedTheme = false; }

    // SL4. Forced colours: no shadow and no stripes; an unchanged line's right cell draws the line as its left edge, and a
    // changed line's cell its own edge.
    await both('dark');
    await page.emulateMedia({ forcedColors: 'active' });
    forcedOn = true;
    const forced = await both('dark', true);
    if (check(!!forced, 'the page takes forced colours', forced && forced.map((r) => r && r.forced))) {
      for (const [r, what] of [[forced[0], 'the first Edit'], [forced[1], 'the second Edit']]) {
        const cells = r.pairs.flatMap((p) => p.cells);
        check(cells.every((c) => c.shadow === 'none' && c.image === 'none'), `forced colours: no cell of ${what} has a shadow or stripes`, cells.map((c) => [c.kind, c.shadow, c.image]));
        const same = r.pairs.filter((p) => p.cells[0].kind === 'ctx' && p.cells[1].kind === 'ctx');
        check(same.length > 0 && same.every((p) => p.cells[1].border > 0 && p.cells[1].borderStyle === 'solid' && p.cells[0].border === 0),
          `forced colours: the right cell of each of ${what}'s unchanged lines has a solid left edge`, same.map((p) => [p.cells[0].border, p.cells[1].border, p.cells[1].borderStyle]));
        check(r.pairs.filter((p) => p.cells[1].kind === 'none').every((p) => p.cells[1].border === 0), `forced colours: an empty right cell of ${what} has none`,
          r.pairs.map((p) => [p.cells[1].kind, p.cells[1].border]));
        check(cells.filter((c) => c.kind === 'add' || c.kind === 'del').every((c) => c.border > 0 && c.borderStyle === 'solid'),
          `forced colours: each cell of a line ${what} adds or removes has its edge, which forced colours draw in the text colour as the panel's`,
          cells.map((c) => [c.kind, c.border, c.borderStyle]));
      }
      const marks = await f.evaluate(FM.read).catch(() => null);
      check(!!marks && marks.forced && !FM.off(marks, ['plus', 'slash', 'send', 'copy']).length,
        "forced colours: the message box's +, its / and the send button's arrow, and the reply's copy icon, are drawn in the button text colour, not in the page's ground",
        marks && { off: FM.off(marks, ['plus', 'slash', 'send', 'copy']), ...marks });
      /* Every other mark of the page: the rows' dots and the line through them, the context ring, the reply's marks. */
      await FS.sweep({ page, check }, f, 'two Edits side by side, the turn ended');
      await f.evaluate(bringIn, GROW.new.split('\n')[0]);
      await pointerAway(page, f, until);
      await shot('diff-sides-04-forced-colours', { features: ['claude-diff-sides'], part: C.EDITOR,
        expect: 'The same two Edit rows in forced colours: plain text on a plain ground, a thin solid line between the two columns only beside the unchanged lines ("const COLOURS", "const NAME", "module.exports"); at the left of each cell of a changed line, in either column, a thin bar in the text colour; no stripes anywhere. Under the message box the + and / buttons and the send button\'s arrow, and under the reply its copy icon, are drawn in the text colour. Not: stripes in the empty cells, no line at all between the columns, or a gap where the +, the /, the send arrow or the copy icon should be.' });
    }
    await page.emulateMedia({ forcedColors: null });
    forcedOn = false;
    check(!!(await both('dark')), 'out of forced colours the line and the stripes are back', null);
  } finally {
    if (forcedOn) await page.emulateMedia({ forcedColors: null }).catch(() => {});
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    if (reopen) await reopen();
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
    fs.rmSync(path.join(folder, FILE), { force: true });
  }
}

module.exports = { run, readSides, rgba, shadowOf, gradientOf };
