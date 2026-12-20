// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code or OpenCode reply's markdown drawn as the Claude Code panel's new look draws it
 * (media/claude-reply-prose.css): words in the reading ink, headings and bold at 600 in the strong ink at 1.38, 1.21 and
 * 1.08em, the room between blocks, lists 1.8em in, code in a line on 8% of the text colour, links underlined only under
 * the pointer outside a high contrast theme, a code block in a 1px edge with its copy button 3px down and 6px in, and a
 * narrow page's table cells 5px at their sides. A Codex page keeps chat.css's rules.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { topLevel } = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-reply-prose.css');
const PAGE = read('chat.js');

/* The sheet's rules, { at, selector, decl } for each selector of each rule, `at` the @media block it is in. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, cond) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@media/.test(head)) walk(inner, head.replace(/\s+/g, ' '));
      else {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: cond, selector, decl });
      }
      i = j;
    }
  };
  walk(text, '');
  return out;
}
const RULES = rulesOf(CSS);
const C = 'body:not([data-agent="Codex"])';
/* The declarations of the rule with selector `sel` outside any @media block (`cond` inside one). */
function decl(sel, cond = '') {
  const r = RULES.find((x) => x.selector === sel && x.at === cond);
  assert.ok(r, `no rule for ${sel}${cond ? ` in ${cond}` : ''}`);
  return r.decl;
}

/* The room between two blocks the sheet gives, in px of a 13px chat font: the larger of the room over the second and
   under the first, less the room taken out of the first's margin under it, as two block margins collapse. */
const EM = 13;
const SIZE = { h1: 1.38, h2: 1.21, h3: 1.08, h4: 1, h5: .92, h6: .92, p: 1, ul: 1, ol: 1, blockquote: 1, code: 1, hr: 1 };
function length(value, size) {
  const v = String(value).trim();
  const m = /^calc\((-?[\d.]+)em(?: \* ([\d.]+))? \/ var\(--hs\)\)$/.exec(v);
  if (m) return Number(m[1]) * (m[2] ? Number(m[2]) : 1) * EM;
  const e = /^(-?[\d.]+)em$/.exec(v);
  if (e) return Number(e[1]) * size * EM;
  const p = /^(-?[\d.]+)px$/.exec(v);
  if (p) return Number(p[1]);
  if (v === '0') return 0;
  throw new Error(`cannot read ${v}`);
}

test('the sheet comes after chat.css and claude-look.css, before the low view card sheet', () => {
  assert.ok(at('claude-reply-prose.css') > at('chat.css'));
  assert.ok(at('claude-reply-prose.css') > at('claude-look.css'));
  assert.ok(at('claude-reply-prose.css') < at('claude-view-under.css'));
});

test('every rule leaves a Codex page alone', () => {
  for (const r of RULES) assert.match(r.selector, /^body[^ ]*:not\(\[data-agent="Codex"\]\)/, r.selector);
});

test('a reply reads in the reading ink, headings and bold in the strong ink at 600', () => {
  assert.equal(decl(`${C} .msg.reply .md:not(details .md)`).color, 'var(--cc-ink-read, inherit)');
  assert.equal(decl(`${C} .md`)['--md-lead'], 'var(--cc-ink-strong, currentColor)');
  assert.equal(decl(`${C} details .md`)['--md-lead'], 'currentColor');
  const h = decl(`${C} .md :is(h1, h2, h3, h4, h5, h6)`);
  assert.equal(h['font-weight'], '600');
  assert.equal(h['line-height'], '1.35');
  assert.equal(h.color, 'var(--md-lead)');
  assert.equal(decl(`${C} .md h1`)['font-size'], '1.38em');
  assert.equal(decl(`${C} .md h1`)['letter-spacing'], '-.01em');
  assert.equal(decl(`${C} .md h2`)['font-size'], '1.21em');
  assert.equal(decl(`${C} .md h2`)['letter-spacing'], '-.005em');
  assert.equal(decl(`${C} .md h3`)['font-size'], '1.08em');
  const s = decl(`${C} .md strong`);
  assert.equal(s['font-weight'], '600');
  assert.equal(s.color, 'var(--md-lead)');
  /* 13px chat text: 17.94, 15.73 and 14.04px headings, 24.2, 21.2 and 19px lines. */
  assert.equal(Math.round(1.38 * EM * 100) / 100, 17.94);
  assert.equal(Math.round(1.21 * EM * 1.35 * 10) / 10, 21.2);
});

test('blocks are as far apart as on the panel', () => {
  const top = (tag) => {
    if (tag === 'h1') return length(decl(`${C} .md h1`)['margin-top'], SIZE.h1);
    if (tag === 'h2') return length(decl(`${C} .md h2`)['margin-top'], SIZE.h2);
    if (/^h/.test(tag)) return length(decl(`${C} .md :is(h1, h2, h3, h4, h5, h6)`).margin.split(' ')[0], SIZE[tag]);
    if (tag === 'code') return length(decl(`${C} .md .code`).margin.split(' ')[0], 1);
    return length(decl(`${C} .md :is(p, ul, ol, blockquote)`).margin.split(' ')[0], 1);
  };
  const under = (a, b) => {
    const heading = /^h\d$/.test(a);
    const pick = (sel) => { const r = RULES.find((x) => x.selector === sel && !x.at); return r ? length(r.decl['margin-bottom'], SIZE[a]) : null; };
    if (heading) {
      const H = `${C} .md :is(h1, h2, h3, h4, h5, h6)`;
      if (['p', 'ul', 'ol', 'blockquote'].includes(b)) return pick(`${H}:has(+ :is(p, ul, ol, blockquote))`);
      if (b === 'h1' || b === 'h2' || b === 'h3' || b === 'h4') return pick(`${H}:has(+ ${b})`);
      if (b === 'code') return 0;
    }
    if (a === 'p' && (b === 'ul' || b === 'ol')) return pick(`${C} .md p:has(+ :is(ul, ol))`);
    if (a === 'code' && ['p', 'ul', 'ol', 'blockquote'].includes(b)) return pick(`${C} .md :is(.code, .md-table.boxed):has(+ :is(p, ul, ol, blockquote))`);
    if (a === 'code') return 4;
    return 0;
  };
  const gap = (a, b) => {
    let over = top(b);
    if (a === 'p' && b === 'code') over = length(decl(`${C} .md p + .code`)['margin-top'], 1);
    if (/^h\d$/.test(a) && b === 'code') over = length(decl(`${C} .md :is(h1, h2, h3, h4, h5, h6) + .code`)['margin-top'], 1);
    const u = under(a, b);
    return Math.round((u < 0 ? over + u : Math.max(over, u)) * 10) / 10;
  };
  /* The panel's rooms at 13px: h1 to h2 7.1, h2 to h3 6.3, h3 to a paragraph 5.8 (5.85), a paragraph to its list 4.5
     (4.55), a list to a list 8.4 (8.45), a list to a code block 11, a code block to a paragraph 11. */
  assert.ok(Math.abs(gap('h1', 'h2') - 7.1) <= .5, `h1 to h2 ${gap('h1', 'h2')}`);
  assert.ok(Math.abs(gap('h2', 'h3') - 6.3) <= .5, `h2 to h3 ${gap('h2', 'h3')}`);
  assert.ok(Math.abs(gap('h3', 'p') - 5.85) <= .5, `h3 to p ${gap('h3', 'p')}`);
  assert.ok(Math.abs(gap('p', 'ul') - 4.55) <= .5, `p to ul ${gap('p', 'ul')}`);
  assert.ok(Math.abs(gap('ul', 'ol') - 8.45) <= .5, `ul to ol ${gap('ul', 'ol')}`);
  assert.ok(Math.abs(gap('ol', 'code') - 11.05) <= .5, `ol to code ${gap('ol', 'code')}`);
  assert.ok(Math.abs(gap('code', 'p') - 11.05) <= .5, `code to p ${gap('code', 'p')}`);
  assert.ok(Math.abs(gap('p', 'code') - 7.8) <= .5, `p to code ${gap('p', 'code')}`);
  assert.ok(Math.abs(gap('h2', 'code') - 5.85) <= .5, `h2 to code ${gap('h2', 'code')}`);
  assert.equal(decl(`${C} .md > :first-child`)['margin-top'], '0');
});

test('lists sit 1.8em in, their items .25em apart', () => {
  assert.equal(decl(`${C} .md :is(ul, ol)`)['padding-left'], '1.8em');
  assert.equal(decl(`${C} .md li:not(:first-child)`)['margin-top'], '.25em');
  assert.equal(decl(`${C} .md li > :is(ul, ol)`)['margin-top'], '.25em');
});

test('a row of markdown lets a long list\'s numbers and wrapped code\'s fill show beside it, in the log\'s room', () => {
  const rows = `${C} #log > :is(.msg.reply.tl, .reasoning.tl, .compaction, .tool.tl:has(> .agent-steps))`;
  assert.equal(decl(rows)['overflow-clip-margin'], 'var(--page-side, 16px)');
  /* Each row the page draws markdown in: a reply, a thought, a compaction's summary (chat.js), a subagent's words. */
  for (const made of [`el('div', 'msg reply tl')`, `el('details', 'reasoning tl')`, `el('details', 'reasoning other-raw tl')`, `el('div', 'compaction')`]) {
    assert.ok(PAGE.includes(made), made);
  }
  assert.match(read('claude-agent-steps.js'), /make\('div', 'md'\)/, 'a subagent\'s words are markdown under its Agent row');
  const MAIN = read('chat.css');
  const side = Number(/\n\s*--page-side: (\d+)px;/.exec(MAIN)[1]);
  /* A thousandth item's "1000. " is about 2.8em at 13px; the list's 1.8em leaves about 1em of it outside the row. */
  assert.ok(side >= EM, `the log's ${side}px at the row's side holds a four-digit number's overhang`);
});

test('code in a line is drawn as the panel draws it', () => {
  const c = decl(`${C} .md :not(pre) > code`);
  assert.equal(c.color, 'color-mix(in srgb, currentColor 55%, var(--cc-ink-strong, currentColor))');
  assert.equal(c.background, 'color-mix(in srgb, var(--cc-primary, currentColor) 8%, transparent)');
  assert.equal(c.padding, '1px 3px');
  assert.equal(c['border-radius'], '4px');
  assert.equal(decl(`body.vscode-high-contrast:not([data-agent="Codex"]) .md :not(pre) > code`).color, 'var(--cc-primary, currentColor)');
});

test('a link is underlined under the pointer, and always in a high contrast theme', () => {
  assert.equal(decl(`${C} .md a:not(.conv-link)`)['text-decoration'], 'var(--text-link-decoration, none)');
  assert.equal(decl(`${C} .md a:not(.conv-link):is(:hover, :focus-visible)`)['text-decoration'], 'underline');
  const hc = decl(`body.vscode-high-contrast:not([data-agent="Codex"]) .md a:not(.conv-link)`);
  assert.equal(hc['text-decoration'], 'underline');
  assert.equal(hc['text-decoration-color'], 'currentColor');
  /* In a dark theme a link takes the page's colour from claude-page-inks.css, whose own test checks it; a colour
     computed here too would lift it twice. */
  assert.ok(!RULES.some((r) => /\.md a(:\S*)?$/.test(r.selector) && 'color' in r.decl), 'no colour for a link here');
});

test('a code block has a 1px edge, its code 10px in, its copy button 3px down and 6px in', () => {
  const pre = decl(`${C} .md pre`);
  assert.equal(pre.border, '1px solid oklab(from var(--at-bg) .32 a b / clamp(0, (.2 - l) * 99, 1))');
  assert.equal(pre['padding-left'], '10px');
  assert.equal(decl(`body.vscode-light:not([data-agent="Codex"]) .md pre`)['border-color'], 'var(--at-hairline)');
  assert.equal(decl(`body.vscode-high-contrast:not([data-agent="Codex"]) .md pre`)['border-color'], 'var(--vscode-contrastBorder)');
  assert.equal(decl(`body.vscode-high-contrast-light:not([data-agent="Codex"]) .md pre`).background, 'transparent');
  assert.equal(decl(`${C} .md .code > .code-lang`).color, 'var(--cc-quiet)');
  const copy = decl(`${C} .md .code > .copy`);
  assert.equal(copy.top, '3px');
  assert.equal(copy.right, '6px');
  /* Its mark keeps chat.css's colours, the quiet ink at rest and the text colour under the pointer, as the panel draws
     a code block's copy icon (claude-side-box-well.test.js works out which rule wins). */
  const inked = RULES.filter((r) => /\.copy\b/.test(r.selector) && 'color' in r.decl).map((r) => r.selector);
  assert.deepEqual(inked, [], 'no rule of this sheet colours the copy button');
});

test("the copy button's name for a screen reader is the panel's on a Claude Code page", () => {
  assert.match(PAGE, /btn\.setAttribute\('aria-label', AGENT === 'Codex' \? 'Copy code' : 'Copy code to clipboard'\)/);
});

test("a narrow page's table cells keep 5px at their sides", () => {
  const M = '@media (max-width: 500px)';
  assert.equal(decl(`${C} .md :is(th, td):not(:first-child)`, M)['padding-left'], '5px');
  assert.equal(decl(`${C} .md :is(th, td):not(:last-child)`, M)['padding-right'], '5px');
});
