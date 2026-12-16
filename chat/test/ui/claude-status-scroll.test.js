// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Status dialog of a Claude Code or OpenCode page scrolls inside, as the Claude Code panel's new look draws it
 * (media/claude-look.css): the box keeps 16px on each side and does not scroll; what is in it reaches 13px into the
 * box's right padding and 16px into its foot and scrolls there, with 5px and its scroll bar's 8px lane at its right
 * (8px more where a scroll bar takes no room), 16px under its last line and a fade 16px high at its foot; a fade at its
 * top shows once it is scrolled; in a high contrast theme no fade at the foot and a hairline at the top. × stays where
 * the other dialogs have it, the words end where they did, and the MCP servers page, the other dialogs and a Codex page
 * keep their rules (media/claude-extras.css, media/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const LOOK = read('claude-look.css');
const EXTRAS_CSS = read('claude-extras.css');
const EXTRAS = read('claude-extras.js');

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
/* A style sheet's rules in order, { media, selector, decl } for each selector of each rule; @keyframes are left out. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(inner, head.replace(/^@media\s*/, ''));
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  walk(text, '');
  return out;
}
const RULES = rulesOf(LOOK);
const SHARED = rulesOf(EXTRAS_CSS);
/* What the rules for `selector` set in `rules`, the later over the earlier. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector && r.media === '').map((r) => r.decl));

const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const STATUS = '.cl-cover > .cl-status-box:not(.cl-mcp-box)';
const BOX = `${P} .cl-cover > .cl-dialog-box.cl-status-box:not(.cl-mcp-box)`;
const HEAD = `${P} ${STATUS} > .cl-dialog-head`;
const CONTENT = `${P} ${STATUS} > .cl-dialog-content`;
const px = (v) => parseFloat(v);
/* The four sides of a margin or padding shorthand, top right bottom left; a side may be a calc() with spaces in it. */
const sides = (v) => {
  const p = [];
  let depth = 0, cur = '';
  for (const ch of String(v)) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ' ' && depth === 0) { if (cur) p.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) p.push(cur);
  return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
};
/* The width of a length that reads the page's --sb (the scroll bar width chat.js puts on the body), for a value of it. */
function withBar(expr, sb) {
  const js = expr.replace(/var\(--sb, 8px\)/g, `${sb}px`).replace(/calc\(/g, '(').replace(/max\(/g, 'Math.max(').replace(/(\d+(?:\.\d+)?)px/g, '$1');
  assert.match(js, /^[\d\s.+\-*(),Mathmax]+$/, `a length of numbers alone once --sb is ${sb}px: ${expr}`);
  return Function(`return ${js};`)();
}

test('the Status box keeps 16px on each side, and only the Status page of a Claude Code or OpenCode page gets these rules', () => {
  /* The shared rule every dialog of the page has: 16px over, under and at the left, 8px at the right. */
  const shared = of(`${P} .cl-cover > .cl-dialog-box`, SHARED);
  assert.equal(shared.padding, '16px 8px 16px 16px', 'the other dialogs keep their padding');
  assert.equal(of(`${P} .cl-cover > .cl-dialog-box > :not(.cl-dialog-head, .cl-subcover)`, SHARED)['margin-right'], '8px', 'and what is in them 8px from their right padding');
  assert.equal(of(BOX)['padding-right'], '16px', 'Status: 16px at the right too, as the panel\'s dialog that scrolls inside');
  assert.equal(of('.cl-dialog-box', SHARED).overflow, 'hidden', 'the box itself does not scroll');
  assert.equal(of('.cl-dialog-content', SHARED).overflow, 'auto', 'what is in it does');
  const mine = RULES.filter((r) => /cl-status-box:not\(\.cl-mcp-box\)/.test(r.selector));
  assert.ok(mine.length >= 10, 'the rules are there');
  for (const r of mine) {
    assert.ok(r.selector.startsWith(`${P} `) || r.selector.startsWith(`${HC} `), `not on a Codex page: ${r.selector}`);
    assert.match(r.selector, /\.cl-cover > (\.cl-dialog-box)?\.cl-status-box:not\(\.cl-mcp-box\)/, `on the Status page alone, not the MCP servers page: ${r.selector}`);
  }
  assert.match(EXTRAS, /if \(kind === 'status'\) box\.classList\.add\('cl-status-box'\);/, 'the Status dialog\'s box is marked');
  assert.match(EXTRAS, /if \(dialog\.mcp\) box\.classList\.add\('cl-mcp-box'\);/, 'and its MCP servers page apart from it');
});

test('what is in it reaches into the box\'s right and foot padding and scrolls there, on the raised surface', () => {
  const c = of(CONTENT);
  assert.deepEqual(sides(c.margin), ['3px', '-13px', '-16px', '-8px'], '3px under the head, 13px into the right padding, 16px into the foot, 8px out at the left');
  const pad = sides(c.padding);
  assert.equal(pad[0], '0', 'nothing over its first line');
  assert.equal(pad[2], '16px', '16px under its last line');
  assert.equal(pad[3], '8px', 'its words where the box\'s padding puts them at the left');
  assert.equal(c['scrollbar-gutter'], 'stable', 'its scroll bar\'s lane kept whether or not it scrolls');
  assert.equal(c['scrollbar-color'], 'auto', 'the thin bar below, not the standard one the theme\'s scrollbar-color would give');
  assert.equal(c['scroll-padding-block'], '4px 20px');
  assert.equal(c.background, 'var(--at-raised) local', 'on the box\'s raised surface, scrolling with it');
  assert.equal(of(`${CONTENT} :is(a, button, input, select, textarea, [tabindex="0"])`)['scroll-margin-top'], '16px', 'what takes the focus scrolls clear of the fade at the top');
  assert.equal(of(`${CONTENT}::-webkit-scrollbar`).width, '8px', 'its scroll bar 8px wide');
  assert.equal(of(`${CONTENT}::-webkit-scrollbar-track`).margin, '6px');
  assert.deepEqual(of(`${CONTENT}::-webkit-scrollbar-thumb`), { 'min-height': '24px', border: '2px solid transparent', 'border-radius': '4px', 'background-clip': 'padding-box' });
  assert.equal(of(`${CONTENT}::-webkit-scrollbar-corner`).background, 'transparent');
});

test('its words end 17px from the box\'s right edge as before, × stays 8px from it, and the box is as high as before', () => {
  const W = 560, EDGE = 1, LANE = 8;
  const shared = sides(of(`${P} .cl-cover > .cl-dialog-box`, SHARED).padding);
  const c = of(CONTENT);
  const m = sides(c.margin);
  const right = withBar(sides(c.padding)[1], 10);
  assert.equal(right, 5, '5px at its right where the scroll bar takes room (--sb 10px)');
  assert.equal(withBar(sides(c.padding)[1], 0), 13, '13px where it takes none (--sb 0), the panel\'s 8px of --bar-room more');
  /* From the box's right edge: its border, its padding less what the content reaches into it, the lane, the padding. */
  const words = (lane, sb) => EDGE + px(of(BOX)['padding-right']) + px(m[1]) + lane + withBar(sides(c.padding)[1], sb);
  assert.equal(EDGE + px(of(BOX)['padding-right']) + px(m[1]), 4, 'the content\'s edge 4px inside the box\'s');
  assert.equal(words(LANE, 10), 17, 'its words end 17px from the box\'s right edge');
  assert.equal(words(0, 0), 17, 'also where the scroll bar takes no room');
  const before = EDGE + px(shared[1]) + px(of(`${P} .cl-cover > .cl-dialog-box > :not(.cl-dialog-head, .cl-subcover)`, SHARED)['margin-right']);
  assert.equal(before, 17, 'where they ended in the box that scrolled with no lane of its own');
  /* ×: the shared rule keeps it at the head's right end, the head at the box's padding. */
  const close = sides(of(`${P} .cl-cover .cl-dialog-head > .cl-icon-btn:last-child`, SHARED).margin);
  const x = (pad, head, own) => EDGE + pad + px(head) + px(own);
  const other = x(px(shared[1]), sides(of(`${P} .cl-cover > .cl-dialog-box > .cl-dialog-head`, SHARED).margin)[1], close[1]);
  assert.equal(of(HEAD)['margin-right'], '-4px', 'the head 4px into the right padding');
  assert.equal(of(`${HEAD} > .cl-icon-btn:last-child`)['margin-right'], '-4px', '× 4px more');
  assert.equal(x(px(of(BOX)['padding-right']), of(HEAD)['margin-right'], of(`${HEAD} > .cl-icon-btn:last-child`)['margin-right']), other, '× as far from the right edge as in the other dialogs');
  assert.equal(other, 9, '8px from the box\'s edge inside its border');
  /* The box's foot: its padding, less what the content reaches into it, and the content's own 16px under its words. */
  assert.equal(px(shared[2]) + px(m[2]) + px(sides(c.padding)[2]), px(shared[2]), '16px from the last line to the box\'s foot, as before');
  assert.equal(px(shared[2]) + px(m[2]), 0, 'what scrolls runs down to the box\'s border');
});

test('a fade 16px high at the foot over the lines still under it, and one at the top once it is scrolled', () => {
  const after = of(`${CONTENT}::after`);
  assert.deepEqual(after, { content: '""', position: 'sticky', bottom: '-16px', left: '0', display: 'block', height: '16px', 'margin-bottom': '-16px',
    background: 'linear-gradient(transparent 3px, var(--at-raised))', 'pointer-events': 'none' });
  const before = of(`${CONTENT}::before`);
  assert.equal(before.position, 'sticky');
  assert.equal(before.top, '0');
  assert.equal(before['z-index'], '1', 'over the lines under it');
  assert.equal(before.height, '16px');
  assert.equal(before['margin-bottom'], '-16px', 'taking no room');
  assert.equal(before.background, 'linear-gradient(var(--at-raised), transparent)');
  assert.equal(before.opacity, '0', 'hidden before it is scrolled');
  assert.equal(before['pointer-events'], 'none');
  assert.equal(before['animation-name'], 'cc-scrolled');
  assert.equal(before['animation-timeline'], 'scroll()', 'driven by the scrolling of what is in the box');
  assert.equal(before['animation-range'], '1px calc(100% + 1px)', 'from the first pixel scrolled to the end');
  assert.equal(before['animation-fill-mode'], 'none', 'and nothing before it');
  assert.match(LOOK, /@keyframes cc-scrolled \{\s*0%, to \{ opacity: 1; \}\s*\}/, 'shown while it runs');
});

test('in a high contrast theme no fade at the foot and a hairline at the top', () => {
  assert.deepEqual(of(`${HC} ${STATUS} > .cl-dialog-content::before`), { 'box-sizing': 'border-box', 'border-top': '1px solid var(--at-hairline)', background: 'none' });
  assert.deepEqual(of(`${HC} ${STATUS} > .cl-dialog-content::after`), { background: 'none' });
});
