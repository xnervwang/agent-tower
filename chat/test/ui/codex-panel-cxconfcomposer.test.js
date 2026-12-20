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
const chatText = require('./page-text');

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

/* chat.css and a Codex page's green after it, then the Share feedback dialog's sheet and codex-composer.css, as a
   conversation's page loads them. */
const CHAT = rulesOf(chatText.style() + read('codex-accent.css'));
const CODEX = rulesOf(read('codex-feedback-dialog.css') + read('codex-composer.css'));
const ROWS = rulesOf(read('claude-composer-rows.css'));

test('a Codex page’s message box is edged in the page’s green with the focus in it, in a dark and a light theme; high contrast keeps the theme’s focus colour', () => {
  /* The box's edge with the focus in it is the colour of its mode: the page's own edge, else the accent. */
  assert.equal(valueIn(CHAT, '#composer:focus-within', 'border-color'), 'var(--box-mode)');
  assert.equal(valueIn(CHAT, '#composer', '--box-mode'), 'var(--cc-edge, var(--at-accent))');
  const sets = (prop, page) => CHAT.filter(([sel, body]) => declOf(body, prop) !== undefined
    && sel.split(',').some((s) => new RegExp(page === 'Codex' ? '\\[data-look="codex"\\]' : `\\[data-agent="${page}"\\]`).test(s.replace(/:not\([^)]*\)/g, ''))));
  assert.deepEqual(sets('--cc-edge', 'Codex'), [], 'a Codex page has no page edge of its own, so its box takes the accent');
  /* A dark theme works --at-accent out on the root, from the theme's own focus colour, so a Codex page sets it on its
     body to its accent: the green, the deep green in a light theme, the theme's focus colour in a high contrast one.
     The rule is as specific as the light and high contrast themes' own and comes after them. */
  const at = CHAT.findIndex(([sel, body]) => sel === 'body[data-look="codex"]' && declOf(body, '--at-accent') !== undefined);
  assert.ok(at >= 0, 'a Codex page sets the accent on its body');
  assert.equal(declOf(CHAT[at][1], '--at-accent'), 'var(--cx-accent)');
  for (const theme of ['body.vscode-light', 'body.vscode-high-contrast']) {
    const own = CHAT.findIndex(([sel, body]) => sel === theme && declOf(body, '--at-accent') !== undefined);
    assert.ok(own >= 0 && own < at, `${theme}'s accent comes before a Codex page's`);
  }
  assert.deepEqual(sets('--at-accent', 'Codex').map(([sel]) => sel), ['body[data-look="codex"]'], 'no other rule gives a Codex page another accent');
  assert.equal(valueIn(CHAT, 'body[data-look="codex"]', '--cx-accent'), 'var(--cx-green)', 'the green in a dark theme');
  assert.equal(valueIn(CHAT, 'body.vscode-light[data-look="codex"]', '--cx-accent'), 'var(--cx-green-deep)', 'the deep green in a light theme');
  assert.equal(valueIn(CHAT, 'body.vscode-high-contrast[data-look="codex"]', '--cx-accent'), 'var(--vscode-focusBorder)', 'the theme’s focus colour in high contrast');
  /* Nothing gives a Codex page's box in a high contrast theme an edge colour of its own. */
  const hc = CHAT.filter(([sel, body]) => /vscode-high-contrast/.test(sel.replace(/:not\([^)]*\)/g, '')) && /#composer/.test(sel)
    && /\[data-look="codex"\]/.test(sel.replace(/:not\([^)]*\)/g, '')) && declOf(body, '--box-mode') !== undefined);
  assert.deepEqual(hc, [], 'no rule gives a Codex page’s box in a high contrast theme an edge colour of its own');
});

test('a Codex page’s message box keeps the Claude Code panel’s sides: words and @ marks 11px and 3px plus an 8px scroll bar in from its 1px edge', () => {
  const codexPad = declOf(CODEX.filter(([s, b]) => s === 'body[data-look="codex"] #input' && declOf(b, 'padding') !== undefined).pop()[1], 'padding');
  const [top, right, bottom, left] = codexPad.split(/\s+/);
  assert.deepEqual([top, bottom], [valueIn(ROWS, 'body[data-look="panel"] #input', 'padding-top'), valueIn(ROWS, 'body[data-look="panel"] #input', 'padding-bottom')]);
  assert.equal(left, valueIn(ROWS, 'body[data-look="panel"] #input', 'padding-left'), 'the words start where a Claude Code page’s do');
  assert.equal(right, valueIn(ROWS, 'body[data-look="panel"] #input', 'padding-right'), 'the words end where a Claude Code page’s do');
  assert.equal(left, '11px');
  assert.equal(right, '3px');
  assert.equal(valueIn(CODEX, 'body[data-look="codex"] #input', 'scrollbar-gutter'), 'stable', 'the scroll bar’s room kept whether or not the words scroll');
  assert.equal(valueIn(CODEX, 'body[data-look="codex"] #input::-webkit-scrollbar', 'width'), valueIn(ROWS, 'body[data-look="panel"] #input::-webkit-scrollbar', 'width'));
  assert.equal(valueIn(CODEX, 'body[data-look="codex"] #input::-webkit-scrollbar', 'width'), '8px');
  assert.equal(valueIn(CODEX, 'body[data-look="codex"] .input-marks', 'padding'), '12px calc(3px + var(--bar, 0px)) 10px 11px', 'the @ marks keep the words’ room');
  assert.equal(valueIn(CHAT, '#composer', 'border'), '1px solid var(--box-at-rest, var(--at-hairline-strong))', 'the box’s edge is 1px');
});
