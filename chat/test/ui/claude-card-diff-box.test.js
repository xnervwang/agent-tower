// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * In media/claude-look.css, the diff box in a file request card matches the Claude Code panel's design. The card's dark
 * background extends under the box's transparent 1px border. High contrast themes use their contrast border colour
 * there. The box has an 8px corner radius, with 2px between it and the content above and 6px between it and the answers
 * below. Lines sit 6px inside the top and bottom edges. If the diff starts or ends with a changed line, its addition or
 * deletion colour fills the padding at that edge. The rules reach every page, a Codex page's request card too, and they
 * win over chat.css's rules for the same box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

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
/* The style sheet's rules in order: { media, selector, decl } for each selector of each rule, `media` the condition of
   the @media block it is in ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) read(inner, head.replace(/^@media\s*/, ''));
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
  read(text, '');
  return out;
}
const LOOK_RULES = rulesOf(LOOK);
const CHAT_RULES = rulesOf(CHAT);
/* What the rules for `selector` set, the later over the earlier. */
const of = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector && r.media === '').map((r) => r.decl));
const P = 'body:not([data-agent="Codex"])';
const BOX = 'body[data-agent] .permission:not(.settled) .perm-diff';
const HC_BOX = 'body.vscode-high-contrast[data-agent] .permission:not(.settled) .perm-diff';

/* A selector's specificity as [ids, classes / attributes / pseudo-classes, types], :not() and :is() counting their
   argument, enough for the selectors compared here. */
function specificity(sel) {
  let s = sel.replace(/:(?:not|is)\(([^()]*)\)/g, ' $1 ');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  s = s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+/g, ' ');
  const types = (s.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, types];
}
const beats = (a, b) => { const x = specificity(a), y = specificity(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/* The value of custom property `name` as the first rule for `selector` in `rules` sets it. */
const token = (rules, selector, name) => { const r = rules.find((x) => x.selector === selector && x.decl[name] !== undefined); return r ? r.decl[name] : undefined; };

test('the box is the card\'s dark well under its edge too, with corners of 8px and a clear 1px edge', () => {
  const d = of(LOOK_RULES, BOX);
  assert.equal(d.background, 'var(--cc-card-well) border-box');
  assert.equal(d.border, '1px solid transparent');
  assert.equal(d['border-radius'], '8px');
  assert.equal(d['box-sizing'], 'border-box');
});

test('the well is the panel\'s on a card: #0000003d in a dark theme, #00000008 in a light one, nothing in a high contrast one', () => {
  assert.equal(token(LOOK_RULES, P, '--cc-card-well'), '#0000003d');
  assert.equal(token(LOOK_RULES, `body.vscode-light${P.slice(4)}`, '--cc-card-well'), '#00000008');
  assert.equal(token(LOOK_RULES, `body.vscode-high-contrast${P.slice(4)}`, '--cc-card-well'), 'transparent');
});

test('a high contrast theme draws the box\'s edge in its contrast border', () => {
  assert.equal(of(LOOK_RULES, HC_BOX)['border-color'], 'var(--at-box-border)');
  assert.equal(token(CHAT_RULES, 'body.vscode-high-contrast', '--at-box-border'), 'var(--vscode-contrastBorder)');
  assert.ok(beats(HC_BOX, BOX), 'the high contrast rule wins over the box\'s own edge');
});

test('the box stands 2px under what is over it and 6px over the answers, which with their own 8px are 14px under it', () => {
  const d = of(LOOK_RULES, BOX);
  assert.equal(d.margin, '2px 0 6px');
  const actions = of(LOOK_RULES, 'body[data-agent] .permission:not(.settled, .cx-link) .perm-actions');
  assert.equal(actions['margin-top'], '8px');
  assert.equal(parseFloat(d.margin.split(' ')[2]) + parseFloat(actions['margin-top']), 14);
  /* The card lays out its parts in a column of flex items, whose margins add rather than collapse. */
  const card = of(LOOK_RULES, `body[data-agent] .permission:not(.settled)`);
  assert.equal(card.display, 'flex');
  assert.equal(card['flex-direction'], 'column');
});

test('its lines are 6px in from its top and bottom, a first or last line added or removed filling those 6px', () => {
  assert.equal(of(LOOK_RULES, BOX).padding, '0');
  assert.equal(of(LOOK_RULES, `${BOX} .diff-rows`).padding, '6px 0');
  const first = of(LOOK_RULES, `${BOX} .diff-row:is(.d-add, .d-del):first-child`);
  assert.deepEqual([first['margin-top'], first['padding-top']], ['-6px', '6px']);
  const last = of(LOOK_RULES, `${BOX} .diff-row:is(.d-add, .d-del):last-child`);
  assert.deepEqual([last['margin-bottom'], last['padding-bottom']], ['-6px', '6px']);
  /* The rows are the children of the box's scroller, so a first or last row is one of the change's lines. */
  assert.match(PAGE, /const list = el\('div', (?:whole \? 'diff-rows whole-file' : )?'diff-rows'\);/);
  assert.match(PAGE, /entry\.cardDiff = el\('div', 'tool-diff perm-diff'\);/);
});

test('the rules win over chat.css\'s for the same box, and come after it', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.indexOf('chat.css') >= 0 && styles.indexOf('chat.css') < styles.indexOf('claude-look.css'));
  const own = of(CHAT_RULES, '.perm-diff');
  for (const k of ['margin-top', 'border', 'border-radius', 'background']) assert.ok(own[k] !== undefined, `chat.css sets ${k} on .perm-diff`);
  assert.ok(beats(BOX, '.perm-diff'));
  assert.ok(beats(`${BOX} .diff-rows`, '.perm-diff .diff-rows'));
  assert.ok(beats(BOX, '.tool-diff'), 'over the padding of the change in a call\'s row');
});

test('every rule for the box applies on every page, Codex included, and wins over chat.css\'s box rule', () => {
  const touching = LOOK_RULES.filter((r) => /\.perm-diff\b/.test(r.selector));
  assert.ok(touching.length >= 5);
  for (const r of touching) assert.match(r.selector, /^body(\.[\w-]+)*\[data-agent\] /, r.selector);
  const own = of(CHAT_RULES, '.perm-diff');
  assert.equal(own['margin-top'], '8px');
  assert.equal(own.background, 'var(--vscode-editor-background)');
});
