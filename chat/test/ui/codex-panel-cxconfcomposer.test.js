// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's message box (media/chat.css, media/codex-composer.css): with the focus in it, its edge is the page's
 * own accent, the green of the extension icon (its deep green in a light theme), in a dark theme as well as a light
 * one; a high contrast theme keeps the theme's focus colour. The words in it keep the sides the Claude Code panel's
 * box gives them, the same values a Claude Code page has (media/claude-composer-rows.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');

/* The rules of a sheet as [selector, body] pairs, comments dropped; the @media blocks' own rules are kept as rules. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
const declOf = (body, prop) => {
  const m = new RegExp(`(?:^|;)\\s*${prop.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+)`).exec(body);
  return m ? m[1].trim() : undefined;
};
const valueIn = (rules, selector, prop) => {
  let v;
  for (const [sel, body] of rules) if (sel === selector && declOf(body, prop) !== undefined) v = declOf(body, prop);
  return v;
};

const CHAT = rulesOf(read('chat.css'));
const CODEX = rulesOf(read('codex-composer.css'));
const ROWS = rulesOf(read('claude-composer-rows.css'));

test('a Codex page’s message box is edged in the page’s green with the focus in it, in a dark and a light theme; high contrast keeps the theme’s focus colour', () => {
  /* The box's edge with the focus in it is the colour of its mode. */
  assert.equal(valueIn(CHAT, '#composer:focus-within', 'border-color'), 'var(--box-mode)');
  /* On a Codex page that is the page's accent. --at-accent is worked out where it is declared, on the root in a dark
     theme, from the theme's own focus colour, so the box cannot take the page's green from it there. */
  assert.equal(valueIn(CHAT, 'body[data-agent="Codex"]:not(.vscode-high-contrast) #composer', '--box-mode'), 'var(--cx-accent)',
    'a Codex page’s box takes the green as the colour of its edge with the focus in it');
  assert.equal(valueIn(CHAT, 'body[data-agent="Codex"]', '--cx-accent'), 'var(--cx-green)', 'the green in a dark theme');
  assert.equal(valueIn(CHAT, 'body.vscode-light[data-agent="Codex"]', '--cx-accent'), 'var(--cx-green-deep)', 'the deep green in a light theme');
  /* Nothing sets it for a high contrast theme, whose ring and edge stay the theme's focus colour. */
  const hc = CHAT.filter(([sel, body]) => /vscode-high-contrast/.test(sel.replace(/:not\([^)]*\)/g, '')) && /#composer/.test(sel)
    && /\[data-agent="Codex"\]/.test(sel.replace(/:not\([^)]*\)/g, '')) && declOf(body, '--box-mode') !== undefined);
  assert.deepEqual(hc, [], 'no rule gives a Codex page’s box in a high contrast theme an edge colour of its own');
});

test('a Codex page’s message box keeps the Claude Code panel’s sides: words and @ marks 11px and 3px plus an 8px scroll bar in from its 1px edge', () => {
  const codexPad = declOf(CODEX.filter(([s, b]) => s === 'body[data-agent="Codex"] #input' && declOf(b, 'padding') !== undefined).pop()[1], 'padding');
  const [top, right, bottom, left] = codexPad.split(/\s+/);
  assert.deepEqual([top, bottom], [valueIn(ROWS, 'body:not([data-agent="Codex"]) #input', 'padding-top'), valueIn(ROWS, 'body:not([data-agent="Codex"]) #input', 'padding-bottom')]);
  assert.equal(left, valueIn(ROWS, 'body:not([data-agent="Codex"]) #input', 'padding-left'), 'the words start where a Claude Code page’s do');
  assert.equal(right, valueIn(ROWS, 'body:not([data-agent="Codex"]) #input', 'padding-right'), 'the words end where a Claude Code page’s do');
  assert.equal(left, '11px');
  assert.equal(right, '3px');
  assert.equal(valueIn(CODEX, 'body[data-agent="Codex"] #input', 'scrollbar-gutter'), 'stable', 'the scroll bar’s room kept whether or not the words scroll');
  assert.equal(valueIn(CODEX, 'body[data-agent="Codex"] #input::-webkit-scrollbar', 'width'), valueIn(ROWS, 'body:not([data-agent="Codex"]) #input::-webkit-scrollbar', 'width'));
  assert.equal(valueIn(CODEX, 'body[data-agent="Codex"] #input::-webkit-scrollbar', 'width'), '8px');
  assert.equal(valueIn(CODEX, 'body[data-agent="Codex"] .input-marks', 'padding'), '12px calc(3px + var(--bar, 0px)) 10px 11px', 'the @ marks keep the words’ room');
  assert.equal(valueIn(CHAT, '#composer', 'border'), '1px solid var(--box-at-rest, var(--at-hairline-strong))', 'the box’s edge is 1px');
});
