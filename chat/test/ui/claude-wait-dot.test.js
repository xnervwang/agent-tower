// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a Claude Code page's row that waits for your answer (a call whose permission request is asked, the row of
 * a question being asked, the line of such a call in the focus view), as the Claude Code panel's new look draws the dot
 * of a row that needs input (media/chat.css): the panel's waiting mark (media/claude-look.css), its pending blue #3b82f6
 * made lighter in a dark theme, at an OKLCH lightness of .7 and a chroma of .16, and darker in a light one, at an OKLab
 * lightness of .55, the high contrast themes following their kind, with a ring of the same blue 1px wide, 1.5px off the dot, the page between. A Codex page
 * keeps its own ringed dot in the theme's focus colour, an OpenCode page has a Claude Code page's, and the dots of the other states
 * stay as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* Each rule of a sheet: its selectors, one string each, and its declarations as a map; the rules inside an @media or
   an @container are listed with the others, `media` naming the condition. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let media = '';
  for (const m of flat.matchAll(/(@[^{}]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) {
    if (m[1]) { media = m[1].trim(); continue; }
    if (!m[2]) { media = ''; continue; }
    const decls = {};
    for (const d of m[3].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: splitList(m[2].trim()), decls, media });
  }
  return out;
}
/* A selector list split at its top-level commas (not those inside :is(), :not() or :has()). */
function splitList(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
const RULES = rules(CSS).filter((r) => !r.media);
/* The declarations of the one rule outside any @media with `selector` among its selectors. */
function decls(selector) {
  const found = RULES.filter((x) => x.selectors.includes(selector));
  assert.equal(found.length, 1, `one rule for ${selector}`);
  return found[0].decls;
}

/* ---------- OKLab, as CSS Color 4 defines it, to sRGB channels from 0 to 255 ---------- */
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexToOklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return { L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s };
}
function oklabToRgb255({ L, a, b }) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  /* What the screen shows: each channel clipped to the sRGB range. */
  return rgb.map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255));
}
/* The colour a `--cc-waiting-mark` value gives from `pending`: one of the two relative colours the sheet may use. */
function waitingMark(value, pending) {
  const lab = hexToOklab(pending);
  let m = /^oklch\(from var\(--cc-status-pending\) ([\d.]+) ([\d.]+) h\)$/.exec(value);
  if (m) {
    const h = Math.atan2(lab.b, lab.a);
    return oklabToRgb255({ L: Number(m[1]), a: Number(m[2]) * Math.cos(h), b: Number(m[2]) * Math.sin(h) });
  }
  m = /^oklab\(from var\(--cc-status-pending\) ([\d.]+) a b\)$/.exec(value);
  assert.ok(m, `a relative colour from the pending blue: ${value}`);
  return oklabToRgb255({ L: Number(m[1]), a: lab.a, b: lab.b });
}
/* The middle of the panel's dot as its window draws it in Dark 2026 and the dark high contrast theme, and in Light 2026
   and the light high contrast one. */
const PANEL_DARK = [96, 157, 255];
const PANEL_LIGHT = [36, 107, 221];
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) <= 1);

const CC_ROW = 'body[data-look="panel"] .tl.state-running.waiting::before';
const CC_ASK = 'body[data-look="panel"] .tool.asking::before';
const CX_ROW = 'body[data-look="codex"] .tl.state-running.waiting::before';
const CX_ASK = 'body[data-look="codex"] .tool.asking::before';

test("a Claude Code page's waiting row has the panel's pending blue, a lighter one in a dark theme and a darker one in a light one", () => {
  /* claude-look.css has the two on the body of every page but a Codex one, a Claude Code page's among them. */
  const LOOK = rules(fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8')).filter((r) => !r.media);
  const look = (selector) => Object.assign({}, ...LOOK.filter((x) => x.selectors.includes(selector)).map((x) => x.decls));
  const page = look('body[data-look="panel"]');
  assert.equal(page['--cc-status-pending'], '#3b82f6', "the panel's pending blue");
  assert.equal(page['--cc-waiting-mark'], 'oklch(from var(--cc-status-pending) .7 .16 h)', 'lighter in a dark theme');
  for (const sel of ['body.vscode-light[data-look="panel"]', 'body.vscode-high-contrast-light[data-look="panel"]']) {
    assert.equal(look(sel)['--cc-waiting-mark'], 'oklab(from var(--cc-status-pending) .55 a b)', `darker in a light theme, the light high contrast one too: ${sel}`);
  }
  const dark = waitingMark(page['--cc-waiting-mark'], page['--cc-status-pending']);
  const lit = waitingMark(look('body.vscode-light[data-look="panel"]')['--cc-waiting-mark'], page['--cc-status-pending']);
  assert.ok(near(dark, PANEL_DARK), `in a dark theme the blue the panel draws: ${dark} against ${PANEL_DARK}`);
  assert.ok(near(lit, PANEL_LIGHT), `in a light theme the blue the panel draws: ${lit} against ${PANEL_LIGHT}`);
  /* No rule of a dark or a high contrast theme of its own: the dark high contrast theme takes the dark blue. */
  assert.ok(!LOOK.some((r) => r.decls['--cc-waiting-mark'] && r.selectors.some((s) => /vscode-(dark|high-contrast)\b(?!-light)/.test(s))),
    'no other value for a dark or a high contrast theme');
  /* chat.css declares neither: the row's dot is in claude-look.css's mark. */
  assert.ok(!rules(CSS).some((r) => '--cc-status-pending' in r.decls || '--cc-waiting-mark' in r.decls), 'chat.css declares neither');
});

test('the dot is that blue with a ring of it 1px wide, 1.5px off the dot, the page showing between, for a call and a question alike', () => {
  for (const sel of [CC_ROW, CC_ASK]) {
    const d = decls(sel);
    assert.equal(d.background, 'var(--cc-waiting-mark)', `${sel}: the blue`);
    assert.equal(d['box-shadow'], '0 0 0 1.5px var(--at-bg), 0 0 0 2.5px var(--cc-waiting-mark)', `${sel}: the ring`);
  }
  const both = RULES.find((r) => r.selectors.includes(CC_ROW));
  assert.ok(both.selectors.includes(CC_ASK), 'one rule for both');
  /* The focus view's line of a waiting call is a .tl.state-running.waiting too (media/focus-view.js). */
  const view = fs.readFileSync(path.join(ROOT, 'media', 'focus-view.js'), 'utf8');
  assert.match(view, /`focus-line tl state-\$\{w\.state\}\$\{w\.waiting \? ' waiting' : ''\}/, "the focus view's line takes the same rule");
});

test("a Codex page keeps its ringed dot in the theme's own focus colour, not the page's green, and an OpenCode page has a Claude Code page's dot", () => {
  for (const sel of [CX_ROW, CX_ASK]) {
    const d = decls(sel);
    assert.equal(d.background, 'var(--at-theme-focus, var(--vscode-focusBorder))', `${sel}: the theme's own focus colour`);
    assert.equal(d['box-shadow'], '0 0 0 2px var(--vscode-editor-background), 0 0 0 3px var(--at-theme-focus, var(--vscode-focusBorder))', `${sel}: its ring`);
  }
  /* Worked out on the root, before a Codex page points the theme's focus colour at its green on the body. */
  assert.match(CSS, /\n:root \{\n  --at-theme-focus: var\(--vscode-focusBorder\);\n/);
  assert.equal(decls('.tl.state-running.waiting::before').background, 'var(--muted)', "every other page's waiting call: the grey dot");
  assert.equal(decls('.tool.asking::before').background, 'var(--muted)', "every other page's question: the grey dot");
  /* No other rule draws the dot of a waiting row: none of an OpenCode page's own, none shared with a Codex page (the
     status line's #status.waiting is no row). */
  const own = RULES.flatMap((r) => r.selectors).filter((s) => /\.(tl|tool)(\.[\w-]+)*\.(waiting|asking)::before$/.test(s) && !/\.(tl|tool)[^ ]*:not\(/.test(s)).sort();
  assert.deepEqual(own, ['.tl.state-running.waiting::before', '.tool.asking::before', CC_ASK, CC_ROW, CX_ASK, CX_ROW].sort());
  assert.ok(!/body:is\(\[data-agent="Claude Code"\], \[data-look="codex"\]\) \.tl\.state-running\.waiting::before/.test(CSS), 'no rule shared by the two pages');
});

test("the dots of a running, a finished and a failed call stay as they were", () => {
  assert.equal(resolve(decls('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .tool.tl.state-running:not(.waiting, .asking)::before').background), colour('claude-code', 'icon'),
    "a running call's dot is Claude's orange, not on a waiting row");
  assert.equal(resolve(decls('body.vscode-light[data-agent="Claude Code"] .tool.tl.state-running:not(.waiting, .asking)::before').background), colour('claude-code', 'deep'));
  /* A finished call's green, Claude's on a Claude Code page (claude-done-dot.test.js). */
  assert.equal(decls('.tl.state-done::before').background, 'var(--done-dot, var(--ok))');
  assert.equal(decls('.tl.state-error::before').background, 'var(--fail-dot, var(--fail))');
  assert.equal(decls('.tl.state-running::before').background, 'var(--vscode-progressBar-background)');
});
