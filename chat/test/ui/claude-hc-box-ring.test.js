// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ring round the request card's box for other words and round the question card's box for an answer of one's own
 * while the focus is in them, in a high contrast theme, as the Claude Code panel's new look draws it
 * (media/claude-look.css): the box's 1px edge in the theme's focus colour, inside a 2px ring of it 1px over the edge,
 * in Default High Contrast and Default High Contrast Light alike; with the focus elsewhere the box framed by the
 * contrast border. The page's style sheets are read in the order the page loads them and the rules that reach each box
 * in that state are weighed as the browser weighs them, so a later or more specific rule that took the edge or the ring
 * back would show here. Dark and light themes keep the 1px ring of the page's accent; a Codex page is not touched.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { topLevel, rulesOf, specificity, compare } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The page's own style sheets in the order it loads them, their rules in order: { selector, decl, at, sheet }. */
const SHEETS = pageFiles.STYLES.filter(([folder]) => pageFiles.OWN.has(folder)).map(([folder, file]) => {
  const dir = path.join(ROOT, ...pageFiles.FOLDERS[folder]);
  return { file, css: fs.readFileSync(path.join(dir, file), 'utf8') };
});
const RULES = SHEETS.flatMap(({ file, css }) => rulesOf(css).map((r) => ({ ...r, sheet: file })));
RULES.forEach((r, i) => { r.at = i; });

const HC = 'body.vscode-high-contrast[data-look="panel"]';
const P = 'body[data-look="panel"]';
const DENY_RING = `${HC} .permission:not(.settled) .perm-deny-row:focus-within`;
const DENY_FRAME = `${HC} .permission:not(.settled) :is(.perm-what.mono, .perm-deny-row)`;
const DENY_FOCUS = `${P} .permission:not(.settled) .perm-deny-row:focus-within`;
const OTHER = '.question.cc-ask.cc-tabs:not(.settled) .q-other-row .q-other';

/* The parts of `sel` between its combinators outside brackets, and the last of them, the subject. */
function compounds(sel) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of sel) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
/* The simple selectors of compound `c`: 'body', '.a', '[x="y"]', ':not(...)', '::after' and so on. */
function simples(c) {
  const out = [];
  let depth = 0, cur = '';
  for (let i = 0; i < c.length; i++) {
    const ch = c[i];
    if (depth === 0 && cur && (ch === '.' || ch === '#' || ch === '[' || (ch === ':' && c[i - 1] !== ':'))) { out.push(cur); cur = ''; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/* The body's classes in each theme. */
const BODY = Object.freeze({ hc: ['vscode-high-contrast'], hcl: ['vscode-high-contrast', 'vscode-high-contrast-light'], dark: ['vscode-dark'], light: ['vscode-light'] });

/* Whether simple selector `s` of the body's compound holds on page `agent` ('Claude Code' or 'OpenCode') in theme
   `theme`: true, false, or null for one this reader does not know (its rule is then left out). */
function bodyHolds(s, theme, agent = 'Claude Code') {
  if (s === 'body' || s === '[data-look="panel"]') return true;
  if (s === '[data-look="codex"]') return false;
  const named = /^(:not\()?\[data-agent="([^"]+)"\]\)?$/.exec(s);
  if (named) return (named[2] === agent) !== !!named[1];
  const cls = /^\.(vscode-[\w-]+)$/.exec(s);
  if (cls) return BODY[theme].includes(cls[1]);
  const not = /^:not\(\.(vscode-[\w-]+)\)$/.exec(s);
  if (not) return !BODY[theme].includes(not[1]);
  return null;
}

/*
 * Whether `sel` reaches box `kind` ('deny': the request card's row for other words, 'other': the question card's box
 * for an answer of one's own) on an open card of page `agent` (a Claude Code page by default) in theme `theme` ('hc',
 * 'hcl', 'dark', 'light') with the focus in the box, the box empty, the pointer elsewhere and the box not lit: true,
 * false, or null where a part of the body's compound is one this reader does not know.
 */
function reaches(sel, kind, theme, agent) {
  const parts = compounds(sel);
  let rest = parts;
  if (/^body(?![\w-])/.test(parts[0]) && parts.length > 1) {
    for (const s of simples(parts[0])) { const k = bodyHolds(s, theme, agent); if (k !== true) return k; }
    rest = parts.slice(1);
  }
  const ss = simples(rest[rest.length - 1]);
  const heads = kind === 'deny' ? [(h) => h === '.perm-deny-row', (h) => /^:is\(.*\.perm-deny-row(?![\w-]).*\)$/.test(h)] : [(h) => h === '.q-other', (h) => h === 'input'];
  if (!heads.some((h) => h(ss[0]))) return false;
  const states = kind === 'deny' ? [':focus-within'] : [':focus', ':focus-within', ':focus-visible'];
  if (!ss.slice(1).every((s) => states.includes(s))) return false;
  /* The compounds between: the cards and rows the box sits in, open. */
  const allowed = kind === 'deny'
    ? [/^\.permission(:not\(\.settled\))?$/, /^\.perm-actions$/]
    : [/^\.question(\.cc-ask)?(\.cc-tabs)?(\.docked)?(:not\(\.settled\))?$/, /^(label)?\.q-other-row$/, /^\.q-option$/, /^\.q-field(:not\(\[hidden\]\))?$/];
  return rest.slice(0, -1).every((c) => allowed.some((re) => re.test(c)));
}

/* Each longhand a declaration sets: border-*-color, border-*-width, outline-width, outline-style, outline-color. */
function longhands(decl) {
  const out = {};
  const words = (v) => { const w = []; let d = 0, cur = ''; for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ' ' && !d) { if (cur) w.push(cur); cur = ''; } else cur += ch; } if (cur) w.push(cur); return w; };
  for (const [k, v] of Object.entries(decl)) {
    const value = v.replace(/\s*!important$/, '');
    if (k === 'border-color') for (const side of ['top', 'right', 'bottom', 'left']) out[`border-${side}-color`] = value;
    else if (k === 'border') {
      const w = words(value);
      for (const side of ['top', 'right', 'bottom', 'left']) { out[`border-${side}-width`] = w.find((x) => /^[\d.]+px$|^0$/.test(x)) || 'medium'; out[`border-${side}-color`] = w.find((x) => !/^[\d.]+px$|^0$|^(solid|none|dashed|dotted)$/.test(x)) || 'currentcolor'; }
    } else if (k === 'outline') {
      const w = words(value);
      if (w.length === 1 && /^var\(/.test(w[0])) { out['outline-width'] = out['outline-style'] = out['outline-color'] = w[0]; continue; }
      out['outline-width'] = w.find((x) => /^[\d.]+px$|^0$/.test(x)) || 'medium';
      out['outline-style'] = w.find((x) => /^(solid|none|dashed|dotted|auto)$/.test(x)) || 'none';
      out['outline-color'] = w.find((x) => !/^[\d.]+px$|^0$|^(solid|none|dashed|dotted|auto)$/.test(x)) || 'currentcolor';
    } else if (/^(border-(top|right|bottom|left)-color|outline-(width|style|color|offset))$/.test(k)) out[k] = value;
  }
  return out;
}

/* What the box `kind` gets in theme `theme` on page `agent` with the focus in it: each longhand's winning value and the
   rule it is from, an !important declaration over the others, then the more specific rule, then the later one. */
function cascade(kind, theme, agent) {
  const got = {};
  for (const r of RULES.filter((x) => reaches(x.selector, kind, theme, agent) === true)) {
    const spec = specificity(r.selector);
    for (const [k, decl] of Object.entries(r.decl)) {
      const important = /!important$/.test(decl);
      for (const [p, v] of Object.entries(longhands({ [k]: decl }))) {
        const was = got[p];
        const beats = !was || (important !== was.important ? important : compare(spec, was.spec) > 0 || (compare(spec, was.spec) === 0 && r.at > was.at));
        if (beats) got[p] = { value: v, important, spec, at: r.at, selector: r.selector, sheet: r.sheet };
      }
    }
  }
  return got;
}
const value = (got, k) => got[k] && got[k].value;
const SIDES = ['top', 'right', 'bottom', 'left'];

test('the rules weighed are the page\'s own sheets in its order, claude-look.css after chat.css, and the selector reader knows both boxes', () => {
  const files = SHEETS.map((s) => s.file);
  assert.ok(files.indexOf('claude-look.css') > files.indexOf('chat.css'), 'claude-look.css comes after chat.css');
  assert.equal(reaches(DENY_RING, 'deny', 'hc'), true);
  assert.equal(reaches(DENY_RING, 'deny', 'dark'), false, 'a high contrast rule does not reach the box in a dark theme');
  assert.equal(reaches(DENY_FRAME, 'deny', 'hcl'), true, ':is() with the row in it reaches the row');
  assert.equal(reaches(`${HC} .permission:not(.settled) .perm-deny-row[data-lit]:not(:focus-within)`, 'deny', 'hc'), false, 'nor a rule for the box with the focus elsewhere');
  assert.equal(reaches('body.vscode-high-contrast[data-look="codex"] .permission .perm-deny-row:focus-within', 'deny', 'hc'), false, 'nor a Codex page\'s');
  assert.equal(reaches(`${HC} ${OTHER}:focus`, 'other', 'hcl'), true);
  assert.ok(RULES.filter((r) => reaches(r.selector, 'deny', 'hc') === true).length >= 4, 'chat.css\'s and claude-look.css\'s rules for the row reach it');
});

for (const theme of ['hc', 'hcl']) {
  test(`${theme}: with the focus in the request card's box for other words, its edge is the focus colour inside a 2px ring of it 1px over the edge`, () => {
    const got = cascade('deny', theme);
    for (const side of SIDES) assert.equal(value(got, `border-${side}-color`), 'var(--at-accent)', `its ${side} edge in the page's accent, the focus colour in high contrast (${got[`border-${side}-color`] && got[`border-${side}-color`].selector})`);
    assert.equal(got['border-top-color'].selector, DENY_RING, 'from the high contrast rule for the box with the focus');
    assert.equal(value(got, 'outline-width'), '2px', `a 2px ring (${got['outline-width'] && got['outline-width'].selector})`);
    assert.equal(value(got, 'outline-style'), 'solid');
    assert.equal(value(got, 'outline-color'), 'var(--at-accent)', 'the ring in the same colour as the edge');
    assert.equal(value(got, 'outline-offset'), '-1px', 'the ring 1px over the edge: from 1px outside the box to 1px inside it');
  });
}

test('the high contrast rule for the box with the focus wins over the one that frames it by the contrast border, coming after it', () => {
  const ring = RULES.find((r) => r.selector === DENY_RING);
  const frame = RULES.find((r) => r.selector === DENY_FRAME);
  assert.ok(ring && frame, 'both rules are in claude-look.css');
  assert.deepEqual(ring.decl, { 'border-color': 'var(--at-accent)', 'outline-width': '2px' });
  assert.equal(frame.decl['border-color'], 'var(--vscode-contrastBorder)', 'the box framed by the contrast border while the focus is elsewhere');
  assert.ok(compare(specificity(DENY_RING), specificity(frame.selector)) >= 0 && ring.at > frame.at, 'as specific as the frame\'s rule and after it');
  const focus = RULES.find((r) => r.selector === DENY_FOCUS);
  assert.deepEqual([focus.decl.outline, focus.decl['outline-offset']], ['1px solid var(--at-accent)', '-1px'], 'the ring\'s style, colour and offset are the usual ones');
  assert.ok(compare(specificity(DENY_RING), specificity(DENY_FOCUS)) > 0, 'its width wins over the usual 1px');
});

test('in a high contrast theme the page\'s accent is the theme\'s focus colour, in its light theme too', () => {
  const tokens = rulesOf(CHAT_CSS).filter((r) => r.selector === 'body.vscode-high-contrast' && r.decl['--at-accent']);
  assert.equal(tokens.length ? tokens[tokens.length - 1].decl['--at-accent'] : undefined, 'var(--vscode-focusBorder)');
  const later = RULES.filter((r) => r.decl['--at-accent'] && /vscode-high-contrast/.test(r.selector) && r.selector !== 'body.vscode-high-contrast');
  assert.deepEqual(later.map((r) => r.selector), [], 'no other rule gives a high contrast page another accent');
});

for (const theme of ['hc', 'hcl']) {
  test(`${theme}: Other's box on the question card with the focus has the same edge and 2px ring`, () => {
    const got = cascade('other', theme);
    for (const side of SIDES) assert.equal(value(got, `border-${side}-color`), 'var(--at-accent)', `its ${side} edge (${got[`border-${side}-color`] && got[`border-${side}-color`].selector})`);
    assert.equal(value(got, 'outline-width'), '2px', `a 2px ring (${got['outline-width'] && got['outline-width'].selector})`);
    assert.equal(value(got, 'outline-style'), 'solid');
    assert.equal(value(got, 'outline-color'), 'var(--at-accent)');
    assert.equal(value(got, 'outline-offset'), '-1px');
  });
}

for (const theme of ['dark', 'light']) {
  test(`${theme}: both boxes keep a 1px ring of the page's accent over their edge`, () => {
    for (const kind of ['deny', 'other']) {
      const got = cascade(kind, theme);
      assert.equal(value(got, 'border-top-color'), 'var(--at-accent)', `${kind}: its edge in the accent`);
      assert.equal(value(got, 'outline-width'), '1px', `${kind}: a 1px ring (${got['outline-width'] && got['outline-width'].selector})`);
      assert.equal(value(got, 'outline-offset'), '-1px', `${kind}: over the edge`);
    }
  });
}

test('the rule reaches a Claude Code or OpenCode page, not a Codex one, and only the open request card', () => {
  const ring = RULES.find((r) => r.selector === DENY_RING);
  assert.equal(ring.sheet, 'claude-look.css');
  assert.ok(DENY_RING.startsWith('body.vscode-high-contrast[data-look="panel"] '), 'every high contrast theme, every page but Codex\'s');
  assert.ok(!DENY_RING.includes('[data-agent="Claude Code"]'), 'an OpenCode page shares the card and its ring');
  assert.ok(DENY_RING.includes('.permission:not(.settled) '), 'an answered card is left as it is');
  assert.equal(topLevel(DENY_RING).length, 1);
});

test("an OpenCode page's request card has the box for other words for the rule to ring, as a Claude Code page's has", () => {
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(PANEL, /const DENY_MESSAGE_ENGINES = new Set\(\['claude', 'opencode', 'codex'\]\);/, 'Claude Code, OpenCode and Codex take words with a denial');
  assert.match(PAGE, /entry\.denyBox\.hidden = !open \|\| !caps\.denyMessage;\n\s*entry\.denyBox\.disabled = !open \|\| !!entry\.sent;\n\s*if \(entry\.denyRow\) entry\.denyRow\.hidden = entry\.denyBox\.hidden;/, 'the row goes with the box');
});

test("an OpenCode page's question card, without the new look's tabs, is not reached by the rule for Other's box", () => {
  const ring = RULES.filter((r) => /\.q-other:focus$/.test(r.selector) && /vscode-high-contrast/.test(r.selector) && r.decl['outline-width'] === '2px');
  assert.ok(ring.length >= 1, "a high contrast rule rings Other's box");
  for (const r of ring) assert.ok(r.selector.includes('.cc-tabs'), `only the new look's card, which only a Claude Code page has (${r.selector})`);
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8'), /entry\.ccTabs = AGENT === 'Claude Code' && NEW_LOOK;/);
});
