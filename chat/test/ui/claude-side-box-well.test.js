// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fill of a command's box (.tool.cc-shell > .tool-body) and of a code block (.md pre) on a Claude Code or OpenCode
 * page, as the Claude Code panel's new look draws them: in a dark theme's side bar, neither background on the other
 * side of the theme's kind, the page's well (--cc-well, media/claude-look.css, a dark tint over the side bar's
 * background); in a tab the faint fill of a box there; with the editor's or the side bar's background standing in for
 * the page's, the page's well of media/chat.css. A command's box is the page's well elsewhere too, as the panel fills
 * a Bash row's box with its well (media/claude-row-look.css): in a light side bar, in a high contrast theme and on a
 * page with both backgrounds on the other side; a code block keeps what it had there. A Codex page keeps its own.
 *
 * Worked out from the page's sheets alone, in the order the page loads them: which of their rules for the background
 * of the two elements hold for the page's root and body, the more specific over the less and the later over the
 * earlier.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
/* The page's own sheets (the media folder's), in the order the page loads them. */
const SHEETS = pageFiles.STYLES.filter((e) => e[0] === 'media').map((e) => e[1]);
const RULES = SHEETS.flatMap((f, sheet) => rulesOf(fs.readFileSync(path.join(MEDIA, f), 'utf8'))
  .map((r, at) => ({ ...r, sheet, at, file: f })));

/* The forms of selector that pick each element out, once the page's root and body are taken off. */
const TAILS = Object.freeze({
  bash: ['.tool-body', '.tool.cc-shell > .tool-body'],
  code: ['.md pre'],
});

/* The parts of `selector` between its spaces outside brackets. */
function words(selector) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of selector) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ' ' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur ? [...out, cur] : out;
}
/* Whether compound `c` (classes, attributes and :not() or :is() of them) holds for element `el` ({ classes, attrs }),
   or null when it has a part this check does not read. */
function holds(c, el) {
  let i = 0;
  while (i < c.length) {
    if (c[i] === '.') { const m = /^\.([\w-]+)/.exec(c.slice(i)); if (!el.classes.includes(m[1])) return false; i += m[0].length; continue; }
    if (c[i] === '[') {
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(c.slice(i));
      const v = el.attrs[m[1]];
      if (v === undefined || (m[2] !== undefined && v !== m[2])) return false;
      i += m[0].length;
      continue;
    }
    const fn = /^:(not|is)\(/.exec(c.slice(i));
    if (fn) {
      let depth = 1, j = i + fn[0].length;
      while (depth) { if (c[j] === '(') depth++; else if (c[j] === ')') depth--; j++; }
      const parts = topLevel(c.slice(i + fn[0].length, j - 1)).map((s) => s.trim());
      const each = parts.map((p) => holds(p, el));
      if (each.includes(null)) return null;
      const any = each.includes(true);
      if (fn[1] === 'not' ? any : !any) return false;
      i = j;
      continue;
    }
    return null;
  }
  return true;
}
/* Whether `tail` picks out element `kind`: one of its forms, or an :is() with one of them among its arguments. */
function picks(tail, kind) {
  if (TAILS[kind].includes(tail)) return true;
  const m = /^:is\((.*)\)$/.exec(tail);
  return !!m && topLevel(m[1]).map((s) => s.trim()).some((s) => TAILS[kind].includes(s));
}
/* The background of element `kind` on a page in place `place` ('tab' or 'sidebar'), with body classes `classes`, of
   agent `agent` and with ground `ground` (or none): the value the winning rule sets. */
function fillOf(kind, { place, classes, agent, ground }) {
  const root = { classes: [], attrs: { 'data-place': place, lang: 'en' } };
  const body = { classes, attrs: { 'data-agent': agent, ...(ground ? { 'data-ground': ground } : {}) } };
  let best = null;
  for (const r of RULES) {
    if (!('background' in r.decl)) continue;
    const w = words(r.selector);
    const rootPart = w[0] && w[0].startsWith(':root') ? w.shift().slice(':root'.length) : '';
    const bodyPart = w[0] && /^body(?![\w-])/.test(w[0]) ? w.shift().slice('body'.length) : '';
    const tail = w.join(' ');
    if (!picks(tail, kind)) continue;
    const ok = [holds(rootPart, root), holds(bodyPart, body)];
    assert.ok(!ok.includes(null), `${r.file}: ${r.selector} is a rule this check reads`);
    if (ok.includes(false)) continue;
    const s = specificity(r.selector);
    if (!best || compare(s, best.s) >= 0) best = { s, value: r.decl.background, rule: `${r.file}: ${r.selector}` };
  }
  return best && best.value;
}

const KINDS = Object.freeze({ light: ['vscode-light'], dark: ['vscode-dark'], hc: ['vscode-high-contrast'] });
const WELL = 'var(--cc-well)';
const OWN = Object.freeze({ bash: 'color-mix(in srgb, var(--at-fg) 5%, transparent)', code: 'var(--vscode-textCodeBlock-background)' });

test('in a dark side bar a command\'s box and a code block are the page\'s well, a dark tint over the side bar\'s background', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const kind of ['bash', 'code']) {
      assert.equal(fillOf(kind, { place: 'sidebar', classes: KINDS.dark, agent }), WELL, `${agent}, ${kind}`);
    }
  }
  const look = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8'));
  assert.equal(of(look, 'body:not([data-agent="Codex"])')['--cc-well'], '#00000042', 'the dark well');
});

test('in a light side bar and a high contrast theme a command\'s box is the page\'s well, a code block keeps what it had, and a tab keeps the faint fill of a box there', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.light, agent }), WELL, `${agent}, light, a command`);
    assert.equal(fillOf('code', { place: 'sidebar', classes: KINDS.light, agent }), 'var(--vscode-editor-background)', `${agent}, light, code`);
    for (const k of ['light', 'dark']) {
      for (const kind of ['bash', 'code']) assert.equal(fillOf(kind, { place: 'tab', classes: KINDS[k], agent }), 'var(--tab-well)', `${agent}, ${k}, tab, ${kind}`);
    }
    for (const place of ['sidebar', 'tab']) {
      assert.equal(fillOf('bash', { place, classes: KINDS.hc, agent }), WELL, `${agent}, hc, ${place}, a command`);
      assert.equal(fillOf('code', { place, classes: KINDS.hc, agent }), OWN.code, `${agent}, hc, ${place}, code`);
    }
  }
});

test('a page with a ground keeps chat.css\'s well, and with both backgrounds on the other side a command\'s box is the page\'s well', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const ground of ['editor', 'side-bar']) {
      for (const kind of ['bash', 'code']) assert.equal(fillOf(kind, { place: 'sidebar', classes: KINDS.dark, agent, ground }), 'var(--at-well)', `${agent}, ${ground}, ${kind}`);
    }
    assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.dark, agent, ground: 'both' }), WELL, `${agent}, both, bash`);
    assert.equal(fillOf('code', { place: 'sidebar', classes: KINDS.dark, agent, ground: 'both' }), OWN.code, `${agent}, both, code`);
  }
});

test('a Codex page keeps its own', () => {
  for (const kind of ['bash', 'code']) assert.equal(fillOf(kind, { place: 'sidebar', classes: KINDS.dark, agent: 'Codex' }), OWN[kind], kind);
});
