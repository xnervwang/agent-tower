// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sandbox dialog of a Claude Code or OpenCode page scrolls inside as the Status dialog does, as the Claude Code
 * panel's new look draws both (media/claude-look.css): every rule of Status's that does it is Sandbox's too, with the
 * same declarations and a selector as specific, in a high contrast theme as well; the box is 600px wide, as the panel
 * sizes that dialog; and in both dialogs a key pressed on the box or a button of its head scrolls what is in it
 * (media/claude-extras.js insideScroll), as the panel's dialogs that scroll inside take keys. Status's MCP servers page,
 * the other dialogs and a Codex page keep their rules.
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
const { insideScroll } = require(path.join(ROOT, 'media', 'claude-extras.js'));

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
/* A style sheet's rules in order, { media, selector, decl, rule } for each selector of each rule (`rule` the rule's
   place in the sheet); @keyframes are left out. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let n = 0;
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
        n++;
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl, rule: n });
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

/* The specificity of a selector of the kinds these sheets use, [ids, classes, types]: a class, an attribute and a
   pseudo-class count as one class, :not() and :is() as the most specific selector in them, a pseudo-element and a
   type as one type. */
function specificity(sel) {
  let s = sel;
  const extra = [0, 0, 0];
  for (;;) {
    const m = /:(?:not|is)\(([^()]*)\)/.exec(s);
    if (!m) break;
    const best = topLevel(m[1]).map((x) => specificity(x.trim())).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] || [0, 0, 0];
    for (let i = 0; i < 3; i++) extra[i] += best[i];
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
  }
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const pseudoElements = (s.match(/::[\w-]+/g) || []).length;
  s = s.replace(/::[\w-]+/g, ' ');
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/\[[^\]]*\]/g) || []).length + (s.match(/:[\w-]+/g) || []).length;
  const types = (s.replace(/\[[^\]]*\]/g, ' ').replace(/[.#:][\w-]+/g, ' ').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length + pseudoElements;
  return [ids + extra[0], classes + extra[1], types + extra[2]];
}
const above = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const STATUS = '.cl-cover > .cl-status-box:not(.cl-mcp-box)';
const STATUS_BOX = '.cl-cover > .cl-dialog-box.cl-status-box:not(.cl-mcp-box)';
const SANDBOX = '.cl-cover > .cl-dialog-box.cl-sandbox-box';
/* Status's selector made Sandbox's. */
const asSandbox = (sel) => sel.replace(STATUS_BOX, SANDBOX).replace(STATUS, SANDBOX);

test('every rule that makes Status scroll inside is Sandbox\'s too, with the same declarations and as specific a selector', () => {
  const status = RULES.filter((r) => /cl-status-box:not\(\.cl-mcp-box\)/.test(r.selector) && !/\.cl-rows/.test(r.selector));
  assert.ok(status.length >= 12, `Status's rules are there (${status.length})`);
  for (const r of status) {
    const twin = RULES.find((x) => x.selector === asSandbox(r.selector) && x.media === r.media);
    assert.ok(twin, `Sandbox has ${asSandbox(r.selector)}`);
    assert.equal(twin.rule, r.rule, `in the same rule as Status's, so that the two cannot drift apart: ${twin.selector}`);
    assert.ok(twin.selector.startsWith(`${P} `) || twin.selector.startsWith(`${HC} `), `not on a Codex page: ${twin.selector}`);
    if (r.selector.endsWith('.cl-status-box:not(.cl-mcp-box)')) continue;
    assert.equal(above(specificity(twin.selector), specificity(r.selector)), 0, `as specific as Status's: ${twin.selector}`);
  }
  const content = `${P} ${SANDBOX} > .cl-dialog-content`;
  const c = of(content);
  assert.equal(c.margin, '3px -13px -16px -8px', 'what is in it reaches 13px into the box\'s right padding and 16px into its foot');
  assert.equal(c['scrollbar-gutter'], 'stable', 'with its scroll bar\'s lane kept');
  assert.equal(c.background, 'var(--at-raised) local', 'on the raised surface');
  assert.equal(of(`${P} ${SANDBOX}`)['padding-right'], '16px', 'the box 16px at its right as well');
  assert.equal(of(`${HC} ${SANDBOX} > .cl-dialog-content::after`).background, 'none', 'in high contrast no fade at the foot');
  assert.equal(of(`${HC} ${SANDBOX} > .cl-dialog-content::before`)['border-top'], '1px solid var(--at-hairline)', 'and a hairline at the top');
});

test('Sandbox\'s rules win over the ones every dialog has', () => {
  /* The shared rules every dialog of the page has: 16px 8px 16px 16px, and what is in the box 8px from its right
     padding. Sandbox's must be more specific, or come later at the same specificity. */
  const sharedBox = `${P} .cl-cover > .cl-dialog-box`;
  assert.equal(of(sharedBox, SHARED).padding, '16px 8px 16px 16px', 'the other dialogs keep their padding');
  assert.ok(above(specificity(`${P} ${SANDBOX}`), specificity(sharedBox)) > 0, 'the box\'s padding over the shared one');
  const sharedInside = `${P} .cl-cover > .cl-dialog-box > :not(.cl-dialog-head, .cl-subcover)`;
  assert.equal(of(sharedInside, SHARED)['margin-right'], '8px');
  assert.ok(above(specificity(`${P} ${SANDBOX} > .cl-dialog-content`), specificity(sharedInside)) > 0, 'what is in it over the shared margin');
  assert.ok(above(specificity(`${P} ${SANDBOX} > .cl-dialog-content`), specificity(`${P} .cl-cover > .cl-dialog-box > .cl-dialog-head + *`)) > 0,
    'and over the 3px under the head that every dialog\'s content has');
});

test('the Sandbox box is 600px wide, as the panel\'s new look sizes that dialog, and only it', () => {
  assert.equal(of('.cl-dialog-box', SHARED).width, 'min(560px, calc(100vw - 32px))', 'the other dialogs stay 560px');
  assert.equal(of(`${P} ${SANDBOX}`).width, 'min(600px, calc(100vw - 32px))', 'Sandbox 600px, or the view less 32px');
  assert.equal(of(`${P} ${STATUS_BOX}`).width, undefined, 'Status keeps the shared width, as the panel\'s Status dialog');
  const widths = RULES.filter((r) => r.decl.width && r.selector.endsWith(SANDBOX));
  assert.equal(widths.length, 1, 'one rule sets the box\'s width');
});

test('the Sandbox dialog\'s box is marked, and Status and Sandbox take the keys that scroll inside, the MCP servers page not', () => {
  assert.match(EXTRAS, /if \(kind === 'sandbox'\) box\.classList\.add\('cl-sandbox-box'\);/, 'the Sandbox dialog\'s box is marked');
  assert.match(EXTRAS, /if \(kind === 'sandbox' \|\| \(kind === 'status' && !dialog\.mcp\)\) box\.addEventListener\('keydown', scrollInsideOnKey\);/,
    'Sandbox and Status, not its MCP servers page, which scrolls as the other dialogs do');
  /* The keys that scroll are those pressed on the box or a button of its head, not inside what scrolls. */
  const handler = /const scrollInsideOnKey = \(e\) => \{([\s\S]*?)\n {4}\};/.exec(EXTRAS);
  assert.ok(handler, 'the handler is there');
  assert.match(handler[1], /content\.contains\(t\)/, 'a key pressed inside what scrolls is left to the browser');
  assert.match(handler[1], /t\.matches\('button, \[tabindex="-1"\]'\)/, 'only on the box or a button');
  assert.match(handler[1], /t\.closest\('\[role="dialog"\]'\) !== dialog\.box/, 'of this dialog, not one over it');
  assert.match(handler[1], /e\.defaultPrevented \|\| e\.isComposing/, 'not a key something else took, nor one of an input method');
  assert.match(handler[1], /e\.preventDefault\(\);\s*content\.scrollBy\(by\);/, 'it scrolls what is in the dialog, and nothing else does');
});

test('how far a key scrolls what is in a dialog that scrolls inside, as the panel\'s', () => {
  const shown = 320, total = 900, page = 280;
  const k = (key, mods = {}, onButton = false) => insideScroll({ key, ...mods }, shown, total, onButton);
  assert.deepEqual(k('ArrowDown'), { top: 40 });
  assert.deepEqual(k('ArrowUp'), { top: -40 });
  assert.deepEqual(k('ArrowRight'), { left: 40 });
  assert.deepEqual(k('ArrowLeft'), { left: -40 });
  assert.deepEqual(k('PageDown'), { top: page }, '7/8 of what shows');
  assert.deepEqual(k('PageUp'), { top: -page });
  assert.deepEqual(k('End'), { top: total }, 'to the end');
  assert.deepEqual(k('Home'), { top: -total }, 'to the top');
  assert.deepEqual(k(' '), { top: page }, 'the space bar a page down');
  assert.deepEqual(k(' ', { shiftKey: true }), { top: -page }, 'and up with Shift');
  assert.equal(k(' ', {}, true), null, 'on a button the space bar presses it instead');
  assert.deepEqual(k('ArrowDown', {}, true), { top: 40 }, 'an arrow scrolls on a button too');
  for (const mods of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }]) {
    assert.equal(k('ArrowDown', mods), null, `not with ${Object.keys(mods)[0]}`);
  }
  for (const key of ['Enter', 'Tab', 'a', 'Escape', 'constructor', 'toString']) assert.equal(k(key), null, `${key} does not scroll`);
  assert.equal(insideScroll(null, shown, total, false), null);
});

test('the Codex page, Status\'s MCP servers page and the other dialogs keep their rules', () => {
  for (const r of RULES.filter((x) => /cl-sandbox-box/.test(x.selector))) {
    assert.ok(/^body(\.vscode-high-contrast)?:not\(\[data-agent="Codex"\]\) /.test(r.selector), `not on a Codex page: ${r.selector}`);
    assert.ok(r.selector.includes(` ${SANDBOX}`) && !/cl-status-box|cl-mcp-box/.test(r.selector), `on the Sandbox box alone: ${r.selector}`);
  }
  assert.equal(of('.cl-dialog-box', SHARED).overflow, 'hidden', 'no dialog box scrolls itself');
  assert.equal(of('.cl-dialog-content', SHARED).overflow, 'auto', 'what is in it does');
});
