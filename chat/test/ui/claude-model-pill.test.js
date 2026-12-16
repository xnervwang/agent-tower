// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model button under the message box of a Claude Code or OpenCode page (media/claude-model-pill.css), as the Claude
 * Code panel's new look draws its own: 26px high, 6px at its sides, corners of 6px, unfilled, the name in the text
 * colour and the effort in the quiet ink; under the pointer and while its menu is open the ghost button's hover fill and
 * the effort in the text colour, the fill's edge inside it while the menu is open; the keyboard's focus ring 2px inside
 * it; in a high contrast theme a dashed ring of the focus colour under the pointer and while the menu is open. The rules
 * win over chat.css's for the button and its pill, and none reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-model-pill.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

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
/* A style sheet's rules outside @media blocks, in order: { selector, decl } for each selector of each rule, `decl` its
   declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    if (!head.startsWith('@')) {
      const decl = {};
      for (const part of text.slice(open + 1, j - 1).split(';')) {
        const c = part.indexOf(':');
        if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
      }
      for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
    }
    i = j;
  }
  return out;
}
const RULES = rulesOf(CSS);
const CHAT_RULES = rulesOf(CHAT_CSS);
/* What the rules for `selector` set, the later over the earlier. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));

/* A selector's specificity [ids, classes, types], as the browser counts it: :is(), :not() and :has() count their most
   specific argument, :where() nothing. */
function specificity(sel) {
  let a = 0, b = 0, c = 0, i = 0;
  const word = () => { let w = ''; while (i < sel.length && /[\w-]/.test(sel[i])) w += sel[i++]; return w; };
  while (i < sel.length) {
    const ch = sel[i];
    if (ch === '#') { i++; word(); a++; } else if (ch === '.') { i++; word(); b++; } else if (ch === '[') { i = sel.indexOf(']', i) + 1; b++; } else if (ch === ':' && sel[i + 1] === ':') {
      i += 2; word(); c++;
    } else if (ch === ':') {
      i++;
      const name = word();
      if (sel[i] !== '(') { b++; continue; }
      let depth = 1, j = i + 1;
      while (depth) { if (sel[j] === '(') depth++; else if (sel[j] === ')') depth--; j++; }
      const inner = sel.slice(i + 1, j - 1);
      i = j;
      if (name === 'where') continue;
      if (['is', 'not', 'has'].includes(name)) {
        const most = topLevel(inner).map((s) => specificity(s.trim())).sort(compare).pop();
        a += most[0]; b += most[1]; c += most[2];
      } else b++;
    } else if (/[a-zA-Z]/.test(ch)) { word(); c++; } else i++;
  }
  return [a, b, c];
}
function compare(x, y) { return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }

const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const PILL = `${P} #tools .model-pill`;
const BTN = `${PILL} #model`;
const LIT = `${BTN}:is(:hover, [aria-expanded="true"])`;

test('the sheet comes after chat.css and claude-look.css, and none of its rules reaches a Codex page', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.includes('claude-model-pill.css'), 'the page loads it');
  assert.ok(at('claude-model-pill.css') > at('chat.css'), 'after chat.css, whose rules for the button it replaces');
  assert.ok(at('claude-model-pill.css') > at('claude-look.css'), 'after claude-look.css, whose inks it uses');
  assert.deepEqual(RULES.map((r) => r.selector).filter((s) => !/^body(\.[a-z-]+)*:not\(\[data-agent="Codex"\]\)/.test(s)), [],
    "every rule names a page that is not Codex's");
  assert.ok(!/@media/.test(CSS), 'no rule hides in an @media block');
});

test('the fill under the pointer and its edge are the panel\'s ghost button fill and fill edge', () => {
  assert.equal(of(P)['--cc-ghost-hover'], 'var(--at-fill-hover)', 'the control\'s hover fill');
  assert.equal(of(HC)['--cc-ghost-hover'], 'var(--vscode-toolbar-hoverBackground)', "the toolbar's in a high contrast theme");
  assert.equal(of(P)['--cc-fill-border'], 'transparent', 'no edge');
  assert.equal(of(HC)['--cc-fill-border'], 'var(--vscode-contrastBorder)', 'the contrast border in a high contrast theme');
  /* --at-fill-hover is the panel's --app-fill-hover: the text colour 14% over nothing, 11% in a light theme, none in a
     high contrast one. */
  assert.equal(of(':root', CHAT_RULES)['--at-fill-hover'], 'color-mix(in srgb, var(--at-fg) 14%, transparent)');
  assert.equal(of('body.vscode-light', CHAT_RULES)['--at-fill-hover'], 'color-mix(in srgb, var(--at-fg) 11%, transparent)');
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-fill-hover'], 'transparent');
});

test('the button is the whole box: 26px high, 6px at its sides, corners of 6px, unfilled', () => {
  const pill = of(PILL), btn = of(BTN);
  assert.equal(pill.height, '26px');
  assert.equal(pill.margin, '0', 'right after the button before it, as the panel\'s, with the row\'s 2px gap between them');
  assert.equal(pill.padding, '0', 'nothing round the button, so that the whole box opens the menu');
  assert.equal(pill.background, 'transparent', 'the pill never filled, also under the pointer');
  assert.equal(pill['border-radius'], '6px');
  assert.equal(btn.height, '26px');
  assert.equal(btn.padding, '0 6px');
  assert.equal(btn['line-height'], '26px', 'its words in the middle of the box');
  assert.equal(btn['border-radius'], '6px');
  assert.equal(btn.color, 'var(--cc-primary)', "the name in the panel's text colour");
  assert.equal(of(`${BTN} .model-effort`).color, 'var(--cc-quiet)', 'the effort in its quiet ink');
});

test('under the pointer and while its menu is open: the ghost fill, the effort in the text colour, the fill\'s edge while open', () => {
  assert.equal(of(LIT).background, 'var(--cc-ghost-hover)');
  assert.equal(of(`${LIT} .model-effort`).color, 'var(--cc-primary)');
  assert.equal(of(`${BTN}[aria-expanded="true"]`)['box-shadow'], 'inset 0 0 0 1px var(--cc-fill-border)');
  assert.equal(of(`${BTN}:hover`)['box-shadow'], undefined, 'no edge for the pointer alone');
  /* The page says the menu is open on the button itself, which the rules go by. */
  assert.match(PAGE, /function openModels\(\) \{[\s\S]*?modelSel\.setAttribute\('aria-expanded', 'true'\);/);
  assert.match(PAGE, /function closeModels\(refocus\) \{[\s\S]*?modelSel\.setAttribute\('aria-expanded', 'false'\);/);
  assert.match(PANEL, /<span class="pill model-pill"><button id="model" type="button"[^>]*aria-expanded="false">/, 'the button inside the pill, closed at first, on every agent\'s page');
});

test('the menu\'s left edge, set on the pill\'s, is the button\'s', () => {
  assert.match(PAGE, /const pill = \(modelSel\.closest\('\.model-pill'\) \|\| modelSel\)\.getBoundingClientRect\(\);/);
  assert.equal(of(PILL).padding, '0');
});

test('the keyboard\'s focus ring 2px inside the box, 2px wide in a high contrast theme; there the dashed ring under the pointer and while open', () => {
  const ring = of(`${BTN}:focus-visible`);
  assert.equal(ring.outline, '1px solid var(--at-accent)', "the panel's focus ring, the theme's accent");
  assert.equal(ring['outline-offset'], '-2px', 'inside the box, which the pill would cut short outside it');
  assert.equal(of(`${HC} #tools .model-pill #model:focus-visible`)['outline-width'], '2px');
  const dashed = of(`${HC} #tools .model-pill #model:is(:hover, [aria-expanded="true"]):not(:focus-visible)`);
  assert.equal(dashed.outline, '1px dashed var(--at-accent)');
  assert.equal(dashed['outline-offset'], '-1px');
  assert.ok(!RULES.some((r) => r.selector.startsWith(P) && /outline/.test(Object.keys(r.decl).join()) && /:hover/.test(r.selector) && !r.selector.startsWith(HC)),
    'no ring under the pointer in other themes');
});

test('the rules win over chat.css\'s for the button and its pill', () => {
  /* chat.css's rules that set the same properties of the pill, the button and the effort. */
  const theirs = ['.pill', '.model-pill', '.model-pill:hover', 'button.pill:hover', '.pill:hover', '#model', '#model .model-effort',
    'button:focus-visible', 'body[data-agent] #tools .model-pill', 'body[data-agent] #tools .model-pill #model'];
  for (const s of theirs) assert.ok(CHAT_RULES.some((r) => r.selector === s), `chat.css still has a rule for ${s}`);
  const mine = { [PILL]: ['.pill', '.model-pill', '.model-pill:hover', 'button.pill:hover', '.pill:hover', 'body[data-agent] #tools .model-pill'],
    [BTN]: ['#model', 'body[data-agent] #tools .model-pill #model'], [`${BTN} .model-effort`]: ['#model .model-effort'],
    [LIT]: ['#model', 'body[data-agent] #tools .model-pill #model'], [`${BTN}:focus-visible`]: ['button:focus-visible', '#model'] };
  /* As specific as theirs is enough: the sheet comes after chat.css. */
  assert.ok(at('claude-model-pill.css') > at('chat.css'));
  for (const [s, over] of Object.entries(mine)) {
    assert.ok(RULES.some((r) => r.selector === s), `the sheet has ${s}`);
    for (const o of over) assert.ok(compare(specificity(s), specificity(o)) >= 0, `${s} ${specificity(s)} over ${o} ${specificity(o)}`);
  }
  assert.deepEqual(specificity('body:not([data-agent="Codex"]) #tools .model-pill #model:is(:hover, [aria-expanded="true"])'), [2, 3, 1]);
  assert.deepEqual(specificity('body[data-agent] #tools .model-pill #model'), [2, 2, 1]);
});

test("a Codex page keeps chat.css's pill: 4px at its sides, filled only under the pointer", () => {
  assert.match(CHAT_CSS, /\n\.model-pill \{\n\s*padding: 0 4px;\n\s*background: transparent;\n\}/);
  assert.match(CHAT_CSS, /\n\.model-pill:hover \{\n\s*background: var\(--pill-hover\);\n\}/);
});
