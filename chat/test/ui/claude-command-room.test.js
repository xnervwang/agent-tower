// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room at the right of a command on a Claude Code or OpenCode request card (media/claude-look.css and
 * media/claude-command-cap.css). As on the Claude Code panel, the command's box scrolls and keeps a stable gutter for
 * its 8px scrollbar with no right padding, so the words of a long command stop 8px short of the box's inner right side
 * whether or not the scrollbar shows: the lane at its right, padding and gutter together, is the panel's 8px, as wide as
 * the 8px at its left. A Codex page keeps its own command box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body[data-agent]';
const BOX = `${P} .permission:not(.settled) .perm-what.mono`;
/* The lane the panel keeps at the right of a command's words: its scrollbar's 8px gutter with no padding. */
const PANEL_LANE = 8;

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
/* The rules of style sheet `css` in order, { at, selector, decl } for each selector of each rule: `at` the conditions
   of the @media, @container or @supports blocks it is in, `decl` its declarations by property. @keyframes and
   @font-face are left out. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|container|supports)\b/.test(head)) read(inner, [...at, head]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at, selector, decl });
      }
      i = j;
    }
  };
  read(text, []);
  return out;
}

/* Every sheet the page loads from media/, in its order, with its rules. */
const SHEETS = pageFiles.STYLES.filter((s) => s[0] === 'media').map(([, file]) => ({ file, rules: rulesOf(chatText.sheet(file) ?? fs.readFileSync(path.join(MEDIA, file), 'utf8')) }));
/* The rules of every sheet whose selector ends at a command's box itself (not at a pseudo-element or a part in it). */
const boxRules = () => SHEETS.flatMap((s) => s.rules.filter((r) => /\.perm-what(\.mono)?(:[a-z-]+(\([^)]*\))?)*$/.test(r.selector) && !/::/.test(r.selector)).map((r) => ({ file: s.file, ...r })));
/* The four sides of CSS shorthand `v` in pixels, [top, right, bottom, left]. */
const sides = (v) => {
  const p = String(v || '0').split(' ').map((x) => parseFloat(x) || 0);
  return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
};

test('a command on a Claude Code or OpenCode request card has 8px of padding at the left of its words and none at the right, inside a 1px edge', () => {
  const own = SHEETS.find((s) => s.file === 'claude-look.css').rules.filter((r) => r.selector === BOX && !r.at.length);
  assert.ok(own.length, 'claude-look.css has the rule for the command box');
  const d = Object.assign({}, ...own.map((r) => r.decl));
  const [, right, , left] = sides(d.padding);
  assert.equal(right, 0, 'right of the words: the scrollbar\'s gutter is the room there');
  assert.equal(left, 8, 'left of the words');
  assert.equal(d['padding-right'], undefined, 'no longhand changes the right side');
  assert.equal(d.border, '1px solid transparent');
});

test('the command box scrolls with a stable gutter for its 8px scrollbar, so the lane at its right is the panel\'s 8px', () => {
  const own = Object.assign({}, ...boxRules().filter((r) => r.file === 'claude-look.css' && r.selector === BOX).map((r) => r.decl));
  assert.equal(own['overflow-y'], 'auto');
  assert.equal(own['scrollbar-gutter'], 'stable', 'the gutter is kept whether or not the bar shows');
  const bar = SHEETS.find((s) => s.file === 'claude-command-cap.css').rules.filter((r) => r.selector === `${P} .permission:not(.settled) > .perm-what.mono::-webkit-scrollbar`);
  const width = parseFloat(Object.assign({}, ...bar.map((r) => r.decl)).width);
  assert.equal(sides(own.padding)[1] + width, PANEL_LANE, 'no padding plus the 8px gutter, as on the panel');
  /* No rule of the sheets after chat.css puts padding back at the box's right on a Claude Code or OpenCode page, and none
     takes its scrolling or its gutter away. */
  const later = boxRules().filter((r) => r.file !== 'chat.css' && r.selector !== BOX && ('padding' in r.decl || 'padding-right' in r.decl || 'padding-inline-end' in r.decl));
  assert.deepEqual(later.map((r) => `${r.file}: ${r.selector}`), []);
  const unscrolled = boxRules().filter((r) => r.file !== 'chat.css' && r.selector !== BOX && (/^(visible|hidden|clip)$/.test(r.decl['overflow-y'] || r.decl.overflow || '') || (r.decl['scrollbar-gutter'] && r.decl['scrollbar-gutter'] !== 'stable')));
  assert.deepEqual(unscrolled.map((r) => `${r.file}: ${r.selector}`), []);
});

test('the rule applies on every page, Codex included, and wins over chat.css\'s command box', () => {
  assert.ok(BOX.startsWith('body[data-agent] '), 'an OpenCode and a Codex page have the same box as a Claude Code page');
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.indexOf('chat.css') < styles.indexOf('claude-look.css'), 'claude-look.css comes after chat.css');
  const codex = SHEETS.find((s) => s.file === 'chat.css').rules.filter((r) => r.selector === 'body .permission:not(.settled) .perm-what.mono' && !r.at.length);
  assert.equal(Object.assign({}, ...codex.map((r) => r.decl)).padding, '7px 10px');
});
