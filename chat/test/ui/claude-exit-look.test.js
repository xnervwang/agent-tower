// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode pages, media/claude-exit-look.css styles the program exit banner to match the Claude Code
 * panel's current error banner. The error mark is 16px wide and sits 11px from the banner's edge, aligned with the
 * first line of text. The 24px × button sits 6px from the right edge with a 6px gap after the text. Its top offset is
 * half the line height of the panel's 12/13 text minus 4px. The Show logs and Troubleshooting links use the panel's
 * secondary text size and its quiet text colour for notices. Their underlines have a 2px offset and use the text colour
 * at 75% opacity. The link line sits 3px below Details or 7px below an open output, with a line height of 1.4 times
 * that size. Details sits right under the text, at the secondary size. The error mark uses the panel's error-mark
 * colour, computed from its error colour in each kind of theme. On hover, × uses the page's primary text colour on the
 * panel's hover background, and the links use its strong text colour, with the underline in that colour too. The page
 * loads media/claude-exit-look.css after chat.css, claude-row-look.css and claude-error-ink.css. The sheet extends the
 * banner rules in chat.css and claude-row-look.css and uses the error colour from claude-error-ink.css. Claude Code and
 * OpenCode pages follow the Claude Code panel's design. Codex pages keep the banner styling from chat.css.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-exit-look.css');
const CHAT_CSS = read('chat.css');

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
/* The rules of style sheet `css` in order, { selector, decl, at } for each selector of each rule, `decl` its
   declarations by property and `at` the at-rule it is in ('' for none). */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (from, to, at) => {
    let i = from;
    while (i < to) {
      const open = text.indexOf('{', i);
      if (open < 0 || open >= to) break;
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < to && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      if (head.startsWith('@')) walk(open + 1, j - 1, head);
      else {
        const decl = {};
        for (const part of text.slice(open + 1, j - 1).split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl, at });
      }
      i = j;
    }
  };
  walk(0, text.length, '');
  return out;
}
const RULES = rulesOf(CSS);
/* The values the rules for `selector` in `rules` set outside any at-rule, a later rule winning over an earlier one. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector && !r.at).map((r) => r.decl));
const P = 'body:not([data-agent="Codex"])';
const LINKS = `${P} .exit-acts > :is(.exit-logs, .exit-help)`;
/* The chat font size, or the page's 13px default when VS Code sets none. */
const CHAT = 'var(--vscode-chat-font-size, 13px)';

test('the sheet is loaded after chat.css and claude-row-look.css, and each of its rules applies only to a Claude Code or OpenCode page', () => {
  assert.ok(pageAt('claude-exit-look.css') >= 0, 'the page loads it');
  assert.ok(pageAt('chat.css') < pageAt('claude-exit-look.css'), 'after chat.css, whose box rules it adds to');
  assert.ok(pageAt('claude-row-look.css') < pageAt('claude-exit-look.css'), 'after claude-row-look.css, which places the box in the column');
  assert.ok(pageAt('claude-look.css') < pageAt('claude-exit-look.css'), 'after claude-look.css, whose text colours it uses');
  assert.ok(pageAt('claude-error-ink.css') < pageAt('claude-exit-look.css'), 'after claude-error-ink.css, whose error colour it takes');
  assert.ok(RULES.length > 0);
  assert.deepEqual(RULES.filter((r) => !r.selector.startsWith(`${P} `) && !/^body(\.[\w-]+|:not\(\.[\w-]+\))*:not\(\[data-agent="Codex"\]\) /.test(r.selector)).map((r) => r.selector), [],
    'a Codex page keeps chat.css\'s box');
  assert.deepEqual(RULES.filter((r) => r.at).map((r) => r.selector), [], 'no rule only in some pages or widths');
});

test('the error mark is 16px across, 11px in from the box\'s edge and level with the words\' first line, the words 8px after it', () => {
  assert.deepEqual(of(`${P} .exit-box`), { 'padding-right': '6px', 'padding-left': '11px' });
  const mark = of(`${P} .exit-box > .codicon-error`);
  assert.deepEqual({ 'margin-top': mark['margin-top'], 'font-size': mark['font-size'] }, { 'margin-top': '0', 'font-size': '16px' });
  /* chat.css keeps the box's 8px between its parts, its 8px top padding and the mark's line of one 16px glyph. */
  assert.match(CHAT_CSS, /\n\.exit-box \{[^}]*\n {2}gap: 8px;[^}]*\n {2}padding: 8px 4px 8px 12px;/);
  assert.match(CHAT_CSS, /\n\.codicon \{\n {2}font-size: 16px;\n {2}line-height: 1;\n\}/);
});

test('× is 6px from the box\'s right edge and 6px after the text, its top half a line of the panel\'s 12/13 text minus 4px below the box\'s edge', () => {
  const close = of(`${P} .exit-close`);
  assert.deepEqual(Object.keys(close), ['margin']);
  assert.equal(close.margin, `calc(0.7 * ${CHAT} * 12 / 13 - 12px) 0 0 -2px`);
  /* At a 13px chat font, a line of 12px text at the box's 1.4 line height is 16.8px; half of that minus 4px is 4.4px
     below the box's padding edge, which is 8px above where the button would sit in the box's flow. */
  const top = 0.7 * 13 * 12 / 13 - 12;
  assert.ok(Math.abs(top - (16.8 / 2 - 4 - 8)) < 1e-9, String(top));
  /* chat.css's button is 24px square and the box's parts are 8px apart, so the text ends 8px - 2px = 6px before the
     button. */
  assert.match(CHAT_CSS, /\n\.exit-close \{[^}]*\n {2}width: 24px;\n {2}height: 24px;/);
});

test('Show logs and Troubleshooting are at the panel\'s secondary size, in its quiet notice text colour, underlined 2px below the text at 75% of that colour', () => {
  const links = of(LINKS);
  assert.equal(links['font-size'], `calc(${CHAT} * 12 / 13)`);
  assert.equal(links.color, 'color-mix(in srgb, var(--cc-quiet, var(--at-ink-quiet)) 65%, var(--cc-ink-read, var(--at-ink-read)))');
  assert.equal(links['text-decoration-color'], 'color-mix(in srgb, currentColor 75%, transparent)');
  assert.equal(links['text-underline-offset'], '2px');
  /* In a high contrast theme the underline is the full text colour, as on the panel's tinted notice. */
  assert.deepEqual(of(`body.vscode-high-contrast:not([data-agent="Codex"]) .exit-acts > :is(.exit-logs, .exit-help)`), { 'text-decoration-color': 'currentColor' });
  /* The chat.css rule they override, which a Codex page keeps: the page's small size and its quiet text colour. */
  assert.match(CHAT_CSS, /\n\.exit-logs,\n\.exit-help \{[^}]*\n {2}color: var\(--at-ink-quiet, var\(--muted\)\);[^}]*\n {2}font-size: var\(--small\);/);
});

test('Show logs and Troubleshooting on hover in the panel\'s strong text colour, the underline in that colour too', () => {
  assert.deepEqual(of(`${LINKS}:hover`), {
    color: 'var(--cc-ink-strong, var(--at-ink-strong, var(--vscode-foreground)))',
    'text-decoration-color': 'currentColor',
  });
  /* The chat.css hover rule, which an OpenCode page keeps: the page's strong text colour and the link's own underline. */
  assert.match(CHAT_CSS, /\n\.exit-logs:hover,\n\.exit-help:hover \{\n {2}color: var\(--at-ink-strong, var\(--vscode-foreground\)\);\n\}/);
});

test('the error mark in the panel\'s error-mark colour, computed from its error colour, in each kind of theme', () => {
  const MARK = '.exit-box > .codicon-error';
  /* The panel computes --app-error-mark from --app-error-foreground; claude-error-ink.css's --cc-error is that colour. */
  assert.equal(of(`${P} ${MARK}`).color, 'oklch(from var(--cc-error) clamp(.7, l, .78) max(c, .14) h / 1)');
  assert.deepEqual(of(`body.vscode-dark:not([data-agent="Codex"]) ${MARK}`), { color: 'oklch(from var(--cc-error) clamp(.65, l, .68) max(c, .19) h / 1)' });
  assert.deepEqual(of(`body.vscode-light:not([data-agent="Codex"]) ${MARK}`), { color: 'oklab(from var(--cc-error) min(l, .55) a b / 1)' });
  assert.deepEqual(of(`body.vscode-high-contrast-light:not([data-agent="Codex"]) ${MARK}`), { color: 'var(--cc-error-text)' });
  /* Some VS Code versions mark a high contrast light theme as light too, so its rule comes after the light rule. */
  const at = (sel) => RULES.findIndex((r) => r.selector === sel);
  assert.ok(at(`body.vscode-light:not([data-agent="Codex"]) ${MARK}`) < at(`body.vscode-high-contrast-light:not([data-agent="Codex"]) ${MARK}`));
  /* The chat.css rule, which an OpenCode page keeps: the theme's error colour unchanged. */
  assert.match(CHAT_CSS, /\n\.exit-box > \.codicon-error \{[^}]*\n {2}color: var\(--vscode-errorForeground\);/);
  /* The colours the mark is computed from, on a Claude Code page. */
  const INK = read('claude-error-ink.css');
  assert.match(INK, /\nbody:not\(\[data-agent="Codex"\]\) \{\n {2}--cc-error: /);
  assert.match(INK, /\n {2}--cc-error-text: /);
});

test('× on hover in the page\'s primary text colour on the panel\'s hover background, with a dashed outline in a high contrast theme', () => {
  assert.deepEqual(of(`${P} .exit-close:hover`), {
    color: 'var(--cc-primary, var(--vscode-foreground))',
    background: 'color-mix(in srgb, var(--cc-primary, var(--vscode-foreground)) 14%, transparent)',
  });
  assert.deepEqual(of(`body.vscode-light:not([data-agent="Codex"]) .exit-close:hover`), { background: 'color-mix(in srgb, var(--cc-primary, var(--vscode-foreground)) 11%, transparent)' });
  assert.deepEqual(of(`body.vscode-high-contrast:not([data-agent="Codex"]) .exit-close:hover`), { background: 'var(--at-fill-hover)' });
  assert.deepEqual(of(`body.vscode-high-contrast:not([data-agent="Codex"]) .exit-close:hover:not(:focus-visible)`), { outline: '1px dashed var(--at-accent)', 'outline-offset': '-1px' });
  /* The page's hover background in a high contrast theme: none in a dark one, the list's in a light one (chat.css). */
  assert.match(CHAT_CSS, /\n {2}--at-fill-hover: transparent;/);
  assert.match(CHAT_CSS, /\nbody\.vscode-high-contrast-light:not\(\[data-agent="Codex"\]\) \{\n {2}--at-fill-hover: var\(--vscode-list-hoverBackground\);/);
  /* The chat.css rule, which an OpenCode page keeps. */
  assert.match(CHAT_CSS, /\n\.exit-close:hover \{\n {2}color: var\(--at-ink-strong, var\(--vscode-foreground\)\);\n {2}background: var\(--pill\);\n\}/);
});

test('Details right under the words; the line of links 1.4 of its own size high, 3px under Details or 7px under an open output', () => {
  assert.deepEqual(of(`${P} .exit-fold`), { 'margin-top': '0', 'font-size': `calc(${CHAT} * 12 / 13)` });
  assert.deepEqual(of(`${P} .exit-acts`), { 'margin-top': '3px', 'font-size': `calc(${CHAT} * 12 / 13)` });
  assert.deepEqual(of(`${P} .exit-detail`), { 'margin-bottom': '7px' });
  /* The output pre and the div containing the links are consecutive blocks, so the larger margin sets the gap: 7px
     below an open output, or the links' own 3px below Details when the output is hidden. The links inherit the box's
     unitless line height of 1.4, so their line height is 1.4 times their font size. */
  assert.match(CHAT_CSS, /\n\.exit-box \{[^}]*\n {2}line-height: 1\.4;/);
  /* The chat.css spacing these rules replace on a Claude Code or OpenCode page; a Codex page keeps it. */
  assert.match(CHAT_CSS, /\n\.exit-fold \{[^}]*\n {2}margin: 2px 0 0 -4px;/);
  assert.match(CHAT_CSS, /\n\.exit-detail \{\n {2}margin: 0 0 4px;/);
  assert.match(CHAT_CSS, /\n\.exit-acts \{\n {2}margin-top: 4px;\n\}/);
});

test('in a light theme the output\'s well takes the page\'s well colour for where the page is shown, as in the panel; a dark theme keeps chat.css\'s', () => {
  assert.deepEqual(of('body.vscode-light:not(.vscode-high-contrast):not([data-agent="Codex"]) .exit-detail'), { '--at-well': 'var(--cc-well)' });
  const LOOK = read('claude-look.css');
  assert.match(LOOK, /:root\[data-place="tab"\] body\.vscode-light:not\(\[data-agent="Codex"\]\) \{\n {2}--cc-well: #00000008;/, '3% black in an editor tab, as the panel\'s');
  assert.match(CHAT_CSS, /\nbody\.vscode-dark \.exit-detail \{\n {2}--at-well: rgb\(0 0 0 \/ 0\.24\);/);
});
