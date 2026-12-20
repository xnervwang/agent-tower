// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's ground, edge and shadow on every agent's page, as the Claude Code panel's new look draws its own
 * (its webview's newLook.css: the box's ground is the raised surface, its edge the strong hairline at rest and the colour
 * of the permission mode while the focus is in it, with no shadow; a high contrast theme rings it with that colour).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const CSS = chatText.style();
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).map((f) => [f, fs.readFileSync(path.join(MEDIA, f), 'utf8')]);

/* Every rule of a sheet as [selector, declarations], at-rules' own rules included. */
function rules(css) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(plain))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
const ALL = rules(CSS);
/* The declarations of the rule whose selector is exactly `selector`; one rule only. */
function only(selector) {
  const found = ALL.filter(([s]) => s === selector);
  assert.equal(found.length, 1, `chat.css has one rule for ${selector}, got ${found.length}`);
  return found[0][1];
}
/* The declarations of every rule whose selector is exactly `selector`, one after another. */
const declsOf = (selector) => ALL.filter(([s]) => s === selector).map(([, d]) => d).join(';\n');
/* The value `name` is given in a rule's declarations, or null. */
function value(decls, name) {
  const m = new RegExp(`(?:^|;|\\n)\\s*${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(decls);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}
const PLAN = 'option[value="plan"]:checked';
const ACCEPT = ':is(option[value="acceptEdits"], option[value="build:auto"]):checked';
const BYPASS = ':is(option[value="bypassPermissions"], option[value="build:bypass"]):checked';

test("the box is the page's raised surface, edged with the strong hairline, its corners 12px, with no shadow, on every agent's page", () => {
  const box = only('#composer');
  assert.equal(value(box, '--box-raised'), 'oklab(from var(--page-bg) max(calc(l + .05), .195) a b)', 'in a dark theme the page\'s ground .05 lighter, at least .195');
  assert.equal(value(box, 'background'), 'var(--box-raised)');
  assert.equal(value(box, 'border'), '1px solid var(--box-at-rest, var(--at-hairline-strong))');
  assert.equal(value(box, 'border-radius'), '12px');
  assert.equal(value(only('body.vscode-light #composer'), '--box-raised'), 'color-mix(in srgb, white 40%, var(--page-bg))', 'white 40% into the page in a light theme');
  assert.equal(value(only('body.vscode-high-contrast #composer'), '--box-raised'), 'var(--page-bg)', 'the page itself in high contrast');
  assert.equal(value(declsOf(':root'), '--at-hairline-strong'), 'color-mix(in srgb, var(--at-fg) 19%, transparent)', 'the text colour 19% over the box');
});

/* Whether one of a selector list's selectors is the box itself, with or without pseudo-classes after it. */
function isBox(selector) {
  return splitList(selector).some((one) => {
    let bare = one;
    for (let was = ''; was !== bare;) { was = bare; bare = bare.replace(/\([^()]*\)/g, ''); }
    return /#composer(?![-\w])(:[\w-]+)*$/.test(bare.trim());
  });
}
/* A selector list's selectors, split at the commas outside parentheses. */
function splitList(selector) {
  const out = [];
  let depth = 0, at = 0;
  for (let i = 0; i < selector.length; i++) {
    if (selector[i] === '(') depth++;
    else if (selector[i] === ')') depth--;
    else if (selector[i] === ',' && depth === 0) { out.push(selector.slice(at, i)); at = i + 1; }
  }
  out.push(selector.slice(at));
  return out;
}

test('no sheet gives the box a shadow or a ground of its own, on any page', () => {
  assert.ok(isBox('body.vscode-high-contrast #composer:focus-within') && isBox(`body #composer:has(#mode ${ACCEPT})`));
  assert.ok(!isBox('#composer .att-card') && !isBox('#composer > .att-banner'));
  for (const [file, css] of SHEETS) {
    for (const [sel, decls] of rules(css)) {
      if (!isBox(sel)) continue;
      const shadow = value(decls, 'box-shadow');
      assert.ok(shadow === null || shadow === 'none', `${file}: ${sel} gives the box the shadow ${shadow}`);
      if (sel === '#composer') continue;
      assert.equal(value(decls, 'background'), null, `${file}: ${sel} gives the box a ground of its own`);
    }
  }
});

test("while the focus is in it the edge is the mode's colour: by default the page's own, Claude's orange on a Claude Code page and the theme's accent elsewhere", () => {
  assert.equal(value(only('#composer'), '--box-mode'), 'var(--cc-edge, var(--at-accent))');
  const focus = only('#composer:focus-within');
  assert.equal(value(focus, 'border-color'), 'var(--box-mode)');
  assert.equal(value(focus, 'box-shadow'), null, 'no ring and no shadow');
  const cc = only('body[data-agent="Claude Code"]:not(.vscode-high-contrast)');
  assert.equal(value(cc, '--cc-edge'), 'var(--cc-mark)');
  assert.equal(resolve(value(cc, '--cc-mark')), colour('claude-code', 'icon'), 'the orange of the extension\'s icon');
  assert.equal(resolve(value(cc, '--cc-orange')), colour('claude-code', 'orange'));
  assert.equal(value(only('body.vscode-light[data-agent="Claude Code"]'), '--cc-edge'), 'var(--cc-clay)', 'its clay in a light theme');
  assert.equal(resolve(value(cc, '--cc-clay')), colour('claude-code', 'deep'));
  assert.equal(value(declsOf(':root'), '--at-accent'), 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(0.64, l, 0.8) a b / var(--at-accent-alpha))',
    'the theme\'s accent: its focus colour at a lightness between .64 and .8, with nothing let through');
});

test("on a Claude Code or OpenCode page the edge follows the mode as the panel's does: the text colour with edits accepted, the accent in plan mode, a red with permissions bypassed", () => {
  const accept = only(`body[data-look="panel"] #composer:has(#mode ${ACCEPT})`);
  assert.equal(value(accept, '--box-mode'), 'var(--cc-primary)');
  const plan = only(`body[data-look="panel"] #composer:has(#mode ${PLAN})`);
  assert.equal(value(plan, '--box-mode'), 'var(--at-accent)');
  assert.equal(value(plan, '--box-at-rest'), 'color-mix(in srgb, var(--box-mode) 30%, var(--box-raised))', 'its edge at rest a third of the way to the accent');
  const bypass = only(`body[data-look="panel"] #composer:has(#mode ${BYPASS})`);
  assert.equal(value(bypass, '--box-mode'), 'oklch(from var(--box-error) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))');
  assert.ok(!ALL.some(([s]) => /data-look="(?:codex|panel)"\][^,]*#composer:has\(#mode/.test(s) && !/\[data-look="panel"\]/.test(s)), 'a Codex page has modes of its own');
});

test("the red of a bypassed mode is the panel's error mark, worked out from the theme's error colour in each kind of theme", () => {
  const err = (sel) => value(only(sel), '--box-error');
  const base = 'oklch(from var(--vscode-errorForeground) max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1)))';
  const shifted = (lift) => `oklch(from var(--vscode-errorForeground) ${lift} max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)`;
  assert.equal(err('body.vscode-dark #composer'), `oklch(from ${shifted('l')} clamp(.65, l, .68) max(c, .19) h / 1)`);
  assert.equal(err('body.vscode-light #composer'), `oklab(from ${base} min(l, .55) a b / 1)`);
  assert.equal(err('body.vscode-high-contrast #composer'), `oklch(from ${shifted('calc(l + .01)')} clamp(.7, l, .78) max(c, .14) h / 1)`);
  assert.equal(err('body.vscode-high-contrast-light #composer'), `oklab(from ${base} min(l, .47) a b / 1)`);
});

test('in high contrast the edge at rest is the contrast border, and the focused box is ringed 2px in the colour of its mode', () => {
  assert.equal(value(declsOf('body.vscode-high-contrast'), '--at-hairline-strong'), 'var(--vscode-contrastBorder)');
  const ring = only('body.vscode-high-contrast #composer:focus-within');
  assert.equal(value(ring, 'outline'), '2px solid var(--box-mode)');
  assert.equal(value(ring, 'outline-offset'), '-1px');
  assert.equal(value(only(`body.vscode-high-contrast[data-look="panel"] #composer:has(#mode ${ACCEPT})`), '--box-mode'), 'var(--at-accent)', 'edits accepted: the focus colour');
  assert.equal(value(only(`body.vscode-high-contrast[data-look="panel"] #composer:has(#mode ${PLAN})`), '--box-at-rest'), 'var(--at-hairline-strong)', 'plan mode: the contrast border at rest');
});
