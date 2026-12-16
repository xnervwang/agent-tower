// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow at the end of the second answer of Claude Code's request card on a Claude Code or OpenCode page, drawn in
 * lines as the Claude Code panel's new look draws its small icons (media/claude-look.css) rather than as the icon
 * font's chevron that chat.css gives every page: the panel's small icon size, 1px less than the chat's text rounded
 * down to an even size and so 12px at its usual 13px; a caret in a 16-unit square, 1.67 units wide with round ends and
 * joins, pointing down, and up while the list the arrow opens is open; in the answer's own colour, the button's text
 * colour when the system's colours are forced. A Codex page keeps the icon font's chevron.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const P = 'body:not([data-agent="Codex"])';
const ANSWER = `${P} .permission:not(.settled) .perm-actions > button[data-decision]`;
const ARROW = `${ANSWER} > .perm-more::before`;
const OPEN = `${P} .permission:not(.settled) .perm-actions > button.grant-open[data-decision] > .perm-more::before`;
const SIZE = 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)';
const FORCED = '@media (forced-colors: active)';

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css` in order, { at, selector, decl }: `at` the conditions of the blocks it is in. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, within) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@')) read(inner, [...within, head.replace(/\s+/g, ' ')]);
      else {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: within, selector, decl });
      }
      i = j;
    }
  };
  read(text, []);
  return out;
}
const RULES = rulesOf(LOOK);
const of = (selector, within = []) => Object.assign({}, ...RULES.filter((r) => r.selector === selector && JSON.stringify(r.at) === JSON.stringify(within)).map((r) => r.decl));

/* The SVG in data: URL `value` (url("data:image/svg+xml,...")), as text. */
function svgOf(value) {
  const m = /^url\("data:image\/svg\+xml,(.+)"\)$/.exec(String(value || ''));
  assert.ok(m, `a data: URL of an SVG: ${value}`);
  return decodeURIComponent(m[1]);
}
/* The attribute `name` of the first `tag` in `svg`. */
const attr = (svg, tag, name) => { const m = new RegExp(`<${tag}\\b[^>]*\\s${name}='([^']*)'`).exec(svg); return m ? m[1] : null; };
/* The points path data `d` goes through, made absolute: M, L and l with pairs of numbers, as the arrow uses. */
function pointsOf(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, cmd, args] of d.matchAll(/([MLml])([^MLml]*)/g)) {
    const n = (args.match(/-?\d*\.?\d+/g) || []).map(Number);
    for (let i = 0; i + 1 < n.length; i += 2) {
      if (cmd === 'm' || cmd === 'l') { x += n[i]; y += n[i + 1]; } else { x = n[i]; y = n[i + 1]; }
      out.push([x, y]);
    }
  }
  return out;
}
/* The size SIZE gives at a chat text of `px` pixels. */
const sizeAt = (px) => Math.min(24, Math.max(10, Math.floor((px - 1) / 2) * 2));
/* The specificity of a compound selector list item `s` as [ids, classes, types], counting inside :not() and :has(). */
function specificity(s) {
  const bare = s.replace(/::[a-z-]+/g, ' PE ').replace(/:(not|has|is|where)\(/g, ' (');
  const ids = (bare.match(/#[\w-]+/g) || []).length;
  const classes = (bare.match(/\.[\w-]+|\[[^\]]+\]|:[a-z-]+/g) || []).length;
  const types = (bare.match(/(^|[\s>(+~])[a-z][\w-]*/g) || []).length + (bare.match(/\bPE\b/g) || []).length;
  return [ids, classes, types];
}
const beats = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

test('the arrow is drawn, not a glyph of the icon font: an empty box the size of the panel\'s small icon, filled through the mark', () => {
  const a = of(ARROW);
  assert.equal(a.content, "''");
  assert.equal(a.flex, 'none');
  assert.deepEqual([a.width, a.height], [SIZE, SIZE], 'as high as it is wide, at the panel\'s small icon size');
  assert.deepEqual([10, 11, 12, 13, 14, 15, 16, 20, 30].map(sizeAt), [10, 10, 10, 12, 12, 14, 14, 18, 24], '12px at the chat\'s 13px, even sizes from 10 to 24');
  assert.equal(a.background, 'currentColor', 'in the answer\'s own colour');
  assert.equal(a.mask, 'var(--cc-more-sign) center / 100% 100% no-repeat');
  assert.equal(a['-webkit-mask'], a.mask);
  /* The strip it is centred in: 25px wide at the answer's right end, its colour the answer's. */
  const strip = of(`${ANSWER} > .perm-more`);
  assert.deepEqual([strip.display, strip['align-items'], strip['justify-content'], strip.width, strip.color], ['flex', 'center', 'center', '25px', 'inherit']);
});

test('a caret in a 16-unit square, 1.67 units wide with round ends and joins, pointing down', () => {
  const svg = svgOf(of(ARROW)['--cc-more-sign']);
  assert.equal(attr(svg, 'svg', 'viewBox'), '0 0 16 16');
  assert.deepEqual(['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'].map((n) => attr(svg, 'svg', n)), ['none', 'black', '1.67', 'round', 'round']);
  assert.equal((svg.match(/<path /g) || []).length, 1, 'one line');
  assert.deepEqual(pointsOf(attr(svg, 'path', 'd')), [[4, 6], [8, 10], [12, 6]], 'from the left, down to the middle and up again, 8 units wide and 4 high, centred');
  assert.ok(Math.abs(1.67 * sizeAt(13) / 16 - 1.25) < 0.01, 'about 1.25px wide at 12px');
});

test('pointing up while the list the arrow opens is open, the rest as it was', () => {
  const o = of(OPEN);
  assert.deepEqual(Object.keys(o), ['--cc-more-sign'], 'only its mark changes');
  const svg = svgOf(o['--cc-more-sign']);
  const down = svgOf(of(ARROW)['--cc-more-sign']);
  assert.equal(svg.replace(/ d='[^']*'/, ''), down.replace(/ d='[^']*'/, ''), 'the same square and the same line');
  assert.deepEqual(pointsOf(attr(svg, 'path', 'd')), [[4, 10], [8, 6], [12, 10]]);
});

test('with the system\'s colours forced, the arrow in the button\'s text colour rather than the forced background', () => {
  assert.deepEqual(of(ARROW, [FORCED]), { 'forced-color-adjust': 'none', background: 'ButtonText' });
});

test('these rules win over chat.css\'s glyph on a Claude Code or OpenCode page, and a Codex page keeps the glyph', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.indexOf('claude-look.css') > styles.indexOf('chat.css'), 'claude-look.css after chat.css');
  const glyph = rulesOf(CHAT);
  const down = glyph.filter((r) => r.selector === 'body .perm-actions button .perm-more::before');
  const up = glyph.filter((r) => r.selector === 'body .perm-actions button.grant-open .perm-more::before');
  assert.deepEqual([down.length, up.length], [1, 1]);
  assert.equal(down[0].decl.content, "'\\eab4'");
  assert.equal(down[0].decl['font-family'], 'codicon');
  assert.equal(up[0].decl.content, "'\\eab7'");
  assert.ok(beats(specificity(ARROW), specificity(up[0].selector)), `${specificity(ARROW)} over ${specificity(up[0].selector)}`);
  assert.ok(beats(specificity(OPEN), specificity(up[0].selector)));
  const mine = RULES.filter((r) => /\.perm-more::before$/.test(r.selector));
  assert.equal(mine.length, 3);
  assert.ok(mine.every((r) => r.selector.startsWith(P)), 'none reaches a Codex page');
});
