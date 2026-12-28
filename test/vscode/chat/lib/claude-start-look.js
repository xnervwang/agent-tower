// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Claude Code conversation before anything is sent, for test/vscode/chat/run.js on the fake backend (step
 * claude-start-look), as in the Claude Code panel's new look, in Dark Modern, Light Modern and Default High Contrast:
 *
 *   - The line under the empty page's wordmark is in the panel's quiet ink: worked out here from the theme's
 *     foreground and the page's background with the panel's formula, apart from the page's CSS, and the theme's
 *     description colour in a high contrast theme. When the folder has conversations the page shows Recent sessions
 *     instead; the line is read as it stands without them (claude-empty-line.js readLine) and the list put back.
 *   - The box over the context ring wraps both its lines with text-wrap: pretty, as the panel's box does, so that a
 *   first
 *     line too long for the box breaks before "auto-compact." and never at its hyphen; the line under it is the quiet
 *     ink .03 lighter in a dark theme, the quiet ink in a light one and the text colour in a high contrast one.
 *   - The sign-in page's heading is Claude Code's drawn wordmark: read as "Sign in to Claude Code", the drawing hidden
 *     from a screen reader, 1.5 times the chat's text size high (at most 11% of the page's width), as wide as its 172
 *     by 24 drawing, its star in Claude orange and its letters in the panel's strong ink, 14px over the question under
 *     it. The page is opened the way the host opens it, with { type: 'claudeSignIn', needed: true }, and put away again
 *     with needed: false.
 *
 * Colours are compared as [r, g, b] in 0-255, within NEAR_INK; lengths within NEAR.
 */
const { openClaude, hoverRing, EDITOR } = require('./t4-context');
const { readLine } = require('./claude-empty-line');
const { pointerAway } = require('./pointer-away');

const NEAR = 0.5;
const NEAR_INK = 1.5;
const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'hc']];
const ORANGE = [217, 119, 87];

/* In the page: the inks the panel's formulas give for the theme's foreground and the page's ground, worked out here in
   Oklab, and the colours the page draws: the line under the wordmark, the box's two lines, the sign-in heading's
   drawing. `what` is 'line', 'box' or 'heading'. */
function inks(what) {
  const probe = document.createElement('span');
  document.body.append(probe);
  const parse = (c) => {
    if (!c) return null;
    let m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) return m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
    m = /^color\(srgb ([^)]+)\)$/.exec(c);
    if (m) return m[1].split(/[\s/]+/).filter(Boolean).slice(0, 3).map((x) => Number(x) * 255);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#000';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    return [...cx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };
  const colourOf = (css) => { probe.style.color = ''; probe.style.color = css; return getComputedStyle(probe).color; };
  const fg = parse(colourOf('var(--vscode-foreground)'));
  const desc = parse(colourOf('var(--vscode-descriptionForeground)'));
  /* The page's background colour, which the empty page shows under its words. */
  const ground = parse(colourOf('var(--page-bg)'));
  probe.remove();
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (c) => (Math.abs(c) <= 0.0031308 ? 12.92 * c : Math.sign(c) * (1.055 * Math.abs(c) ** (1 / 2.4) - 0.055));
  const toOk = (rgb) => {
    const [r, g, b] = rgb.map((x) => lin(x / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  };
  const fromOk = ([L, A, B]) => {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map((x) => gam(x) * 255);
  };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const cls = document.body.classList;
  const theme = cls.contains('vscode-high-contrast') ? 'hc' : cls.contains('vscode-light') ? 'light' : 'dark';
  /* The quiet ink: in a dark theme the foreground at a lightness of at least .79, a fifth of the way into the ground,
     held to at most .72, then a third of the way into the faint white that lifts a middling dark ground; in a light
     theme the foreground at most .5, a fifth into the ground, at .49 to .51; the description colour in a high contrast
     theme. The strong ink: the foreground .13 lighter up to .95 (.08 darker down to .17 in a light theme), the
     foreground itself in a high contrast theme. */
  let quiet = null, strong = null;
  if (fg && ground) {
    const f = toOk(fg), g = toOk(ground);
    if (theme === 'hc') { quiet = desc; strong = fg; } else if (theme === 'light') {
      const p = [Math.min(f[0], Math.max(0.5, (f[0] - 0.73) * 1000)), f[1], f[2]];
      const faded = p.map((v, i) => 0.8 * v + 0.2 * g[i]);
      quiet = fromOk([clamp(faded[0], 0.49, 0.51), faded[1], faded[2]]);
      strong = fromOk([Math.min(f[0], Math.max(f[0] - 0.08, 0.17)), f[1], f[2]]);
    } else {
      const p = [Math.max(f[0], clamp((f[0] - 0.45) * 1000, 0, 0.79)), f[1], f[2]];
      const faded = p.map((v, i) => 0.8 * v + 0.2 * g[i]);
      const held = fromOk([Math.min(faded[0], 0.72), faded[1], faded[2]]);
      const lift = clamp((g[0] - 0.245) * 8, 0, 0.3) * clamp((0.6 - g[0]) * 20, 0, 1);
      const alpha = 0.67 + 0.33 * lift;
      quiet = held.map((c) => (c * 0.67 + 255 * 0.33 * lift) / alpha);
      strong = fromOk([Math.max(f[0], Math.min(f[0] + 0.13, 0.95)), f[1], f[2]]);
    }
  }
  /* The line under the box's first line: the quiet ink .03 lighter in a dark theme, the text colour in a high contrast
     one. */
  const hint = theme === 'dark' && quiet ? (() => { const q = toOk(quiet); return fromOk([q[0] + 0.03, q[1], q[2]]); })() : theme === 'hc' ? fg : quiet;
  const out = { theme, fg, ground, quiet, strong, hint };
  if (what === 'line') {
    const p = document.querySelector('#welcome .welcome-words > p');
    out.line = p ? parse(getComputedStyle(p).color) : null;
  } else if (what === 'box') {
    const box = document.getElementById('ctxBox');
    const lines = box && !box.hidden ? [...box.querySelectorAll(':scope > .ctx-remaining')] : [];
    /* Each line's rows as the browser broke them, from the boxes of its characters. */
    const rows = (el) => {
      const list = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const r = document.createRange();
      for (let text = walk.nextNode(); text; text = walk.nextNode()) {
        for (let i = 0; i < text.length; i++) {
          r.setStart(text, i); r.setEnd(text, i + 1);
          const b = r.getClientRects()[0];
          if (!b) continue;
          let row = list.find((x) => Math.abs(x.top - b.top) < 2);
          if (!row) list.push(row = { top: b.top, text: '' });
          row.text += text.data[i];
        }
      }
      return list.map((x) => x.text.trim());
    };
    out.box = lines.map((l) => ({ wrap: getComputedStyle(l).textWrapStyle || '', rows: rows(l), colour: parse(getComputedStyle(l).color) }));
  } else {
    const root = document.getElementById('clSignIn');
    const logo = root && !root.hidden ? root.querySelector('.signin-logo') : null;
    const wrap = logo ? logo.querySelector(':scope > div[aria-hidden]') : null, svg = wrap ? wrap.querySelector(':scope > svg') : null;
    const q = root ? root.querySelector('.signin-question') : null;
    const paths = svg ? [...svg.querySelectorAll('path')] : [];
    const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height, bottom: b.bottom }; };
    out.heading = logo ? {
      role: logo.getAttribute('role'), level: logo.getAttribute('aria-level'), label: logo.getAttribute('aria-label'), words: logo.textContent.trim(),
      svg: svg ? { ...rect(svg), hidden: wrap.getAttribute('aria-hidden'), role: svg.getAttribute('role'), name: svg.getAttribute('aria-label'), cls: svg.getAttribute('class'),
        under: parseFloat(getComputedStyle(svg).marginBottom), star: parse(paths[0] && getComputedStyle(paths[0]).fill),
        letters: parse(paths[1] && getComputedStyle(paths[1]).fill), paths: paths.length } : null,
      question: q ? rect(q) : null, size: parseFloat(getComputedStyle(root).fontSize), page: innerWidth,
    } : null;
  }
  return out;
}

const near = (a, b, d) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= d);
const round = (a) => (a ? a.map((x) => Math.round(x * 10) / 10) : a);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-start-look');
  if (!conv) { await theme(themeWas); return; }
  const { f } = conv;
  const signIn = (needed) => f.evaluate((n) => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'claudeSignIn', needed: n } })); return true; }, needed);
  try {
    for (const [name, kind] of THEMES) {
      await theme(name);
      const on = await until(() => f.evaluate((k) => {
        const c = document.body.classList;
        return (k === 'hc' ? c.contains('vscode-high-contrast') : k === 'light' ? c.contains('vscode-light') : c.contains('vscode-dark') && !c.contains('vscode-high-contrast')) || null;
      }, kind), 15000);
      if (!check(!!on, `claude-start-look: the page takes ${name}`, kind)) continue;

      // SL1. The line under the wordmark in the quiet ink.
      const shown = await until(async () => { const x = await f.evaluate(readLine, 'show').catch(() => null); return x && x.shown ? x : null; }, 15000);
      if (check(!!shown, `claude-start-look, ${name}: the line under the wordmark shows on the empty page`, shown)) {
        const l = await f.evaluate(inks, 'line');
        console.log(`  note  claude-start-look, ${name}: the line ${JSON.stringify(round(l.line))}, the panel's quiet ink ${JSON.stringify(round(l.quiet))} (foreground ${JSON.stringify(l.fg)}, ground ${JSON.stringify(l.ground)})`);
        check(near(l.line, l.quiet, NEAR_INK), `claude-start-look, ${name}: the line under the wordmark is the panel's quiet ink for this theme's foreground and page`, { line: l.line, quiet: l.quiet });
        if (kind === 'dark') {
          await shot('claude-start-look-01-line-dark', { features: ['claude-start-look'], part: EDITOR,
            expect: 'A new Claude Code chat tab in Dark Modern with no messages. Under the "Claude Code" wordmark with its orange starburst, the line "What to do first? Ask about this" over "codebase or we can start writing code." in a mid grey, a little lighter than VS Code\'s own grey descriptions and clearly dimmer than the wordmark\'s near-white letters. Under the line there may be a "Recent sessions" heading over up to three rows of the folder\'s latest conversations from earlier steps, each starting with its agent\'s mark and ending with how long ago, as the Claude Code panel\'s new look lists them.' });
        }
      }
      await f.evaluate(readLine, 'back').catch(() => {});

      // SL2. The box over the ring: its lines wrap with text-wrap: pretty, the second in its own ink.
      const box = await hoverRing(t, f, (b) => b.remaining.length >= 2);
      if (check(!!box, `claude-start-look, ${name}: on hover, the ring's box shows its two lines`, box)) {
        const b = await f.evaluate(inks, 'box');
        console.log(`  note  claude-start-look, ${name}: the box's lines ${JSON.stringify(b.box.map((x) => ({ wrap: x.wrap, rows: x.rows, colour: round(x.colour) })))}, the line under the first should be ${JSON.stringify(round(b.hint))}`);
        check(b.box.length === 2 && b.box.every((x) => x.wrap === 'pretty'), `claude-start-look, ${name}: both lines of the box wrap with text-wrap: pretty, as the panel's box does`, b.box);
        const first = b.box[0] ? b.box[0].rows : [];
        check(first.length >= 1 && first.join(' ') === '100% of context remaining until auto-compact.' && !first.some((r) => /-$/.test(r)),
          `claude-start-look, ${name}: the first line reads "100% of context remaining until auto-compact." and does not break at the hyphen of "auto-compact."`, first);
        check(!!b.box[1] && near(b.box[1].colour, b.hint, NEAR_INK),
          `claude-start-look, ${name}: the line under it is ${kind === 'dark' ? "the panel's quiet ink .03 lighter" : kind === 'light' ? "the panel's quiet ink" : "the theme's text colour"}`, { got: b.box[1] && b.box[1].colour, want: b.hint });
        if (kind === 'dark') {
          await shot('claude-start-look-02-ring-box-dark', { features: ['claude-start-look'], part: EDITOR,
            expect: 'A new Claude Code chat tab in Dark Modern with no messages, the pointer on the context ring left of the model\'s name. Over the left part of the message box a small rounded box holds "100% of context remaining until auto-compact." in light text, either on one line or broken so that "auto-compact." starts the second line whole (never "auto-" at a line\'s end and "compact." alone under it), and under it in smaller, dimmer grey "Click to see what fills the context. You can compact from there.", on one line or two. No model name, figures or table in the box.' });
        }
      }
      await pointerAway(t.page, f, until);

      // SL3. The sign-in page's heading, Claude Code's drawn wordmark.
      await signIn(true);
      const h = await until(async () => { const x = await f.evaluate(inks, 'heading'); return x.heading && x.heading.svg ? x : null; }, 15000) || await f.evaluate(inks, 'heading');
      const hd = h.heading;
      console.log(`  note  claude-start-look, ${name}: the sign-in heading ${JSON.stringify(hd)}, the panel's strong ink ${JSON.stringify(round(h.strong))}`);
      if (check(!!hd && !!hd.svg, `claude-start-look, ${name}: the sign-in page's heading holds a drawing`, hd)) {
        const s = hd.svg;
        check(hd.role === 'heading' && hd.level === '2' && hd.label === 'Sign in to Claude Code' && hd.words === '',
          `claude-start-look, ${name}: the heading is read "Sign in to Claude Code", a level 2 heading with no words beside its drawing`, hd);
        check(s.hidden === 'true' && s.role === 'img' && s.name === 'Claude Code' && s.cls === 'wordmark-graphic' && s.paths === 11,
          `claude-start-look, ${name}: its drawing is the wordmark's 11 paths, named "Claude Code" and hidden from a screen reader`, s);
        const tall = Math.min(1.5 * hd.size, 0.11 * hd.page);
        check(Math.abs(s.height - tall) <= NEAR && Math.abs(s.width - (s.height * 172) / 24) <= NEAR,
          `claude-start-look, ${name}: it is ${tall}px high, 1.5 times the ${hd.size}px text, and as wide as its 172 by 24 drawing`, s);
        check(s.under === 14 && !!hd.question && Math.abs(hd.question.top - (s.bottom + 14)) <= NEAR,
          `claude-start-look, ${name}: the question starts 14px under it`, { svg: s, question: hd.question });
        check(near(s.star, ORANGE, 0.5) && near(s.letters, h.strong, NEAR_INK),
          `claude-start-look, ${name}: its star is Claude orange and its letters the panel's strong ink for this theme's foreground`, { star: s.star, letters: s.letters, strong: h.strong });
        if (kind === 'dark') {
          await shot('claude-start-look-03-signin-dark', { features: ['claude-start-look'], part: EDITOR,
            expect: 'A Claude Code chat tab whose whole page is the sign-in page in Dark Modern. Near the top of its column the drawn "Claude Code" wordmark: an orange starburst joined to "Claude Code" in near-white serif letters, the same drawing as on the empty page, about as tall as a line of bold text. Under it "How do you want to sign in?", then the terracotta "Claude.ai subscription" card and the framed box of the other ways. Over the wordmark the Claude Code panel\'s welcome art, a pixel-art night scene with an orange figure on a dotted ground line. There is no plain bold "Claude Code" heading in the page\'s own font.' });
        }
      }
      await signIn(false);
      await until(() => f.evaluate(() => { const r = document.getElementById('clSignIn'); return !r || r.hidden || null; }), 10000);
    }
  } finally {
    await signIn(false).catch(() => {});
    await f.evaluate(readLine, 'back').catch(() => {});
    await t.page.mouse.move(2, 2).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run, inks };
