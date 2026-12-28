// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fill of a command's box (.tool.cc-shell > .tool-body), of the box of a call's change (an edit's or a write's
 * lines, .tool-body:has(> .tool-diff.cc-row)) and of a code block (.md pre) on a Claude Code or OpenCode page, as the
 * Claude Code panel's new look draws them: in a dark theme's side bar, neither background on the other side of the
 * theme's kind, the page's well (--cc-well, media/claude-look.css, a dark tint over the side bar's background); in a
 * light theme's side bar a command's box on that well too, the editor's background, inside the page's thin line; in a
 * tab the faint fill of a box there; in the side bar of a page with a ground, the editor's or the side bar's
 * background standing in for the page's or both on the other side of the theme's kind, the page's well of
 * media/chat.css; in a high contrast theme a command's box on the page's well, which is nothing there; elsewhere what
 * they had. A code block's copy button has no fill, no edge and the quiet ink at rest, the page's well over the page
 * while the block is pointed at (the block's own fill in a high contrast theme), a control's fill and the text colour
 * under the pointer, and stays so pressed. A Codex page keeps its own fills and copy button, except for a command's
 * box, which is the same on every page. On every agent's page the box's divider parts a longer command from what it
 * printed (media/claude-row-look.css, which also takes it away under a command of one row outside a high contrast
 * theme).
 *
 * Worked out from the page's sheets alone, in the order the page loads them: which of their rules for each property of
 * these elements hold for the page's root and body, the more specific over the less and the later over the earlier.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
/* The page's own sheets (the media folder's), in the order the page loads them. */
const SHEETS = pageFiles.STYLES.filter((e) => e[0] === 'media').map((e) => e[1]);
const RULES = SHEETS.flatMap((f, sheet) => rulesOf(fs.readFileSync(path.join(MEDIA, f), 'utf8'))
  .map((r, at) => ({ ...r, sheet, at, file: f })));

/* The forms of selector that pick each element out, once the page's root and body are taken off. */
/* A reply's code block is in its markdown (.md), so the forms that name that are a code block's copy button too. */
const COPY = ['.code .copy', '.code > .copy', '.code > .copy:not(.copied)', '.md .code .copy', '.md .code > .copy', '.md .code > .copy:not(.copied)'];
const COPY_BLOCK = [...COPY, '.code:hover .copy', '.code:is(:hover, :focus-within) > .copy', '.code:is(:hover, :focus-within) > .copy:not(:hover)',
  '.md .code:hover .copy', '.md .code:is(:hover, :focus-within) > .copy', '.md .code:is(:hover, :focus-within) > .copy:not(:hover)'];
const COPY_POINTED = [...COPY, '.code:hover .copy', '.code:is(:hover, :focus-within) > .copy', '.code > .copy:hover', '.code > .copy:not(.copied):hover',
  '.md .code:hover .copy', '.md .code:is(:hover, :focus-within) > .copy', '.md .code > .copy:hover', '.md .code > .copy:not(.copied):hover'];
const TAILS = Object.freeze({
  bash: ['.tool-body', '.tool.cc-shell > .tool-body'],
  change: ['.tool-body', '.tool-body:has(> .tool-diff.cc-row:not([hidden]))'],
  code: ['.md pre'],
  line: ['.tool-row + .tool-row', '.tool.cc-shell .tool-row + .tool-row', '.tool.cc-shell > .tool-body > .tool-row + .tool-row'],
  copy: COPY,
  copyBlock: COPY_BLOCK,
  copyPointed: COPY_POINTED,
});
/* The declarations that set each property: the property itself and its shorthands. */
const SETS = Object.freeze({
  background: ['background', 'background-color'],
  'border-color': ['border', 'border-color'],
  'border-top': ['border', 'border-top'],
  'border-radius': ['border-radius'],
  opacity: ['opacity'],
  color: ['color'],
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
/* Property `prop` of element `kind` on a page in place `place` ('tab' or 'sidebar'), with body classes `classes`, of
   agent `agent` and with ground `ground` (or none): the value the winning rule sets, a shorthand's whole value when that
   is what wins. */
function valueOf(kind, prop, { place, classes, agent, ground }) {
  const root = { classes: [], attrs: { 'data-place': place, lang: 'en' } };
  const body = { classes, attrs: { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel', ...(ground ? { 'data-ground': ground } : {}) } };
  let best = null;
  for (const r of RULES) {
    const name = SETS[prop].filter((n) => n in r.decl).pop();
    if (!name) continue;
    const w = words(r.selector);
    const rootPart = w[0] && w[0].startsWith(':root') ? w.shift().slice(':root'.length) : '';
    const bodyPart = w[0] && /^body(?![\w-])/.test(w[0]) ? w.shift().slice('body'.length) : '';
    const tail = w.join(' ');
    if (!picks(tail, kind)) continue;
    const ok = [holds(rootPart, root), holds(bodyPart, body)];
    assert.ok(!ok.includes(null), `${r.file}: ${r.selector} is a rule this check reads`);
    if (ok.includes(false)) continue;
    const s = specificity(r.selector);
    if (!best || compare(s, best.s) >= 0) best = { s, value: r.decl[name], rule: `${r.file}: ${r.selector}` };
  }
  return best && best.value;
}
const fillOf = (kind, page) => valueOf(kind, 'background', page);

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
  assert.equal(of(look, 'body[data-look="panel"]')['--cc-well'], '#00000042', 'the dark well');
});

test("a light side bar's code block and a tab keep what they had; in a high contrast theme a command's box is the page's well, which is nothing there", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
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

test("in the side bar a page with a ground has them on the page's well", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const ground of ['editor', 'side-bar', 'both']) {
      for (const k of ['dark', 'light']) {
        for (const kind of ['bash', 'code']) assert.equal(fillOf(kind, { place: 'sidebar', classes: KINDS[k], agent, ground }), 'var(--at-well)', `${agent}, ${ground}, ${k}, ${kind}`);
      }
    }
  }
});

test('a Codex page keeps its own code block, but its command boxes get the well as the other pages\' do', () => {
  assert.equal(fillOf('code', { place: 'sidebar', classes: KINDS.dark, agent: 'Codex' }), OWN.code, 'code');
  assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.dark, agent: 'Codex' }), WELL, 'bash');
});

test("in a dark side bar the box of a call's change is the page's well too; elsewhere it keeps the editor's background", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.equal(fillOf('change', { place: 'sidebar', classes: KINDS.dark, agent }), WELL, `${agent}, dark side bar`);
    assert.equal(fillOf('change', { place: 'sidebar', classes: KINDS.light, agent }), 'var(--vscode-editor-background)', `${agent}, light side bar`);
    for (const k of ['light', 'dark']) assert.equal(fillOf('change', { place: 'tab', classes: KINDS[k], agent }), 'var(--tab-well)', `${agent}, ${k}, tab`);
    for (const place of ['sidebar', 'tab']) assert.equal(fillOf('change', { place, classes: KINDS.hc, agent }), 'var(--vscode-editor-background)', `${agent}, hc, ${place}`);
    for (const ground of ['editor', 'side-bar']) assert.equal(fillOf('change', { place: 'sidebar', classes: KINDS.dark, agent, ground }), 'var(--at-well)', `${agent}, ${ground}`);
    assert.equal(fillOf('change', { place: 'sidebar', classes: KINDS.dark, agent, ground: 'both' }), 'var(--at-well)', `${agent}, both`);
    assert.equal(valueOf('change', 'border-color', { place: 'sidebar', classes: KINDS.dark, agent }), '0.5px solid var(--box-edge)', `${agent}, its edge as it was`);
  }
  assert.equal(fillOf('change', { place: 'sidebar', classes: KINDS.dark, agent: 'Codex' }), 'var(--vscode-editor-background)', 'Codex');
});

test("in a light side bar a command's box is the page's well, the editor's background, inside the page's thin line", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.light, agent }), WELL, `${agent}, a command's fill`);
    assert.equal(valueOf('bash', 'border-color', { place: 'sidebar', classes: KINDS.light, agent }), 'var(--at-hairline)', `${agent}, its edge`);
    /* Elsewhere the box keeps the 1px edge of a shell call's box (claude-row-look.css, --cc-well-border). */
    assert.equal(valueOf('bash', 'border-color', { place: 'sidebar', classes: KINDS.dark, agent }), '1px solid var(--cc-well-border)', `${agent}, the shell box's edge in a dark side bar`);
    for (const k of ['light', 'dark']) assert.equal(valueOf('bash', 'border-color', { place: 'tab', classes: KINDS[k], agent }), '1px solid var(--cc-well-border)', `${agent}, ${k}, the shell box's edge in a tab`);
    for (const ground of ['editor', 'side-bar']) assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.light, agent, ground }), 'var(--at-well)', `${agent}, light, ${ground}`);
  }
  const look = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8'));
  assert.equal(of(look, 'body.vscode-light[data-look="panel"]')['--cc-well'], 'var(--vscode-editor-background)', "a light side bar's well");
  assert.equal(of(look, 'body[data-look="panel"]')['--at-hairline'], 'color-mix(in srgb, var(--cc-primary) 11%, transparent)', 'the thin line');
  assert.equal(fillOf('bash', { place: 'sidebar', classes: KINDS.light, agent: 'Codex' }), WELL, 'Codex, a command\'s fill');
  assert.equal(valueOf('bash', 'border-color', { place: 'sidebar', classes: KINDS.light, agent: 'Codex' }), 'var(--at-hairline)', 'Codex, its edge');
});

test('on every agent\'s page the box\'s divider separates a longer command from its output', () => {
  const DIVIDER = '1px solid var(--cc-box-divider)';
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    for (const place of ['sidebar', 'tab']) {
      for (const k of ['light', 'dark', 'hc']) assert.equal(valueOf('line', 'border-top', { place, classes: KINDS[k], agent }), DIVIDER, `${agent}, ${k}, ${place}`);
    }
    assert.equal(valueOf('line', 'border-top', { place: 'sidebar', classes: KINDS.dark, agent, ground: 'editor' }), DIVIDER, `${agent}, a ground`);
  }
});

test("a code block's copy button: at rest no fill, no edge, the quiet ink; over the block the page's well (in a high contrast theme the block's fill); under the pointer a control's fill and the text colour; pressed the same", () => {
  const state = (kind, page) => Object.fromEntries(Object.keys(SETS).filter((p) => p !== 'border-top').map((p) => [p, valueOf(kind, p, page)]));
  const looks = (background, edge, ink) => ({ background, 'border-color': edge, 'border-radius': '4px', opacity: '1', color: ink });
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const place of ['sidebar', 'tab']) {
      for (const k of ['light', 'dark', 'hc']) {
        const page = { place, classes: KINDS[k], agent };
        const where = `${agent}, ${k}, ${place}`;
        const block = k === 'hc' ? 'var(--vscode-textCodeBlock-background)' : 'var(--cc-well)';
        assert.deepEqual(state('copy', page), looks('none', 'transparent', 'var(--cc-quiet)'), `${where}, at rest`);
        assert.deepEqual(state('copyBlock', page), looks(`linear-gradient(${block} 0 0) var(--at-bg)`, 'transparent', 'var(--cc-quiet)'), `${where}, the block pointed at`);
        assert.deepEqual(state('copyPointed', page), looks('linear-gradient(var(--at-fill-hover) 0 0) var(--at-bg)', k === 'hc' ? 'var(--at-accent)' : 'transparent', 'var(--cc-primary)'),
          `${where}, the button pointed at`);
      }
    }
  }
  /* Pressed it is as pointed at: no rule of the page's own sheets draws a pressed copy button otherwise. */
  const pressed = RULES.filter((r) => /:active/.test(r.selector) && /\.copy\b/.test(r.selector)).map((r) => r.selector);
  assert.deepEqual(pressed, [], 'no rule for a pressed copy button');
  const chat = rulesOf(chatText.style());
  assert.equal(of(chat, '.code .copy.copied').color, 'var(--ok)', "just after a copy its tick keeps the colour of success");
  const codex = { place: 'sidebar', classes: KINDS.dark, agent: 'Codex' };
  assert.equal(valueOf('copy', 'background', codex), 'var(--vscode-editor-background)', 'Codex, its fill');
  assert.equal(valueOf('copy', 'opacity', codex), '.55', 'Codex, faded at rest');
  assert.equal(valueOf('copy', 'border-color', codex), '1px solid var(--rule)', 'Codex, its edge');
});
