// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The grey of a page's quieter words (--at-ink-quiet, media/chat.css): the Claude Code panel's quiet foreground, worked
 * out of the theme's text colour and the page's ground by the formulas of the panel's new look, in a dark, a light
 * and a high contrast theme, on the pages of all three agents; the grey words of a getDiagnostics box and of a folded
 * output in it; and the rows' times, drawn as Claude Code Plus stamps a row of the panel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');

/* The declarations of each rule of `css` whose selector is exactly `selector`, outside @media, the later over the earlier. */
function declsOf(css, selector) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = {};
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const head = text.slice(i, open).trim().replace(/\s+/g, ' ');
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    if (head === selector) {
      for (const part of text.slice(open + 1, j - 1).split(';')) {
        const at = part.indexOf(':');
        if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
      }
    }
    i = j;
  }
  return out;
}

/* A formula without its spaces and with its decimals written without the leading zero, so that two ways of writing
   the same one compare equal. */
const bare = (f) => f.replace(/\s+/g, '').replace(/(^|[^0-9.])0\./g, '$1.');

/* The panel's own formulas (webview/newLook.css of Claude Code 2.1.347, body[data-look=new] and its theme classes),
   written with the page's names for what they start from: the theme's text colour --vscode-foreground is the page's
   --at-fg, the panel's ground --app-primary-background the page's --at-bg. */
const PRIMARY_DARK = 'oklab(from var(--at-fg)max(l,clamp(0,(l - .45)*1000,.79))a b)';
const PRIMARY_LIGHT = 'oklab(from var(--at-fg)min(l,max(.5,(l - .73)*1000))a b)';
const FADED = (primary) => `color-mix(in oklab,${primary}80%,var(--at-bg))`;
const LIFT = 'oklch(from var(--at-bg)1 0 0/calc(clamp(0,(l - .245)*8,.3)*clamp(0,(.6 - l)*20,1)))';
const QUIET_DARK = 'rgb(from color-mix(in srgb,oklab(from var(--at-ink-faded)min(l,.72)a b/1)67%,var(--at-lift))r g b/1)';
const QUIET_LIGHT = 'oklab(from var(--at-ink-faded)clamp(.49,l,.51)a b/1)';

test('a page\'s quiet ink is the Claude Code panel\'s quiet foreground in a dark theme: its text colour, at least .79 light, a fifth of the way into the ground, held to .72, then a third of the way into the lift of a middling ground', () => {
  const root = declsOf(CSS, ':root');
  assert.equal(bare(root['--at-ink-faded'] || ''), bare(FADED(PRIMARY_DARK)));
  assert.equal(bare(root['--at-lift'] || ''), bare(LIFT));
  assert.equal(bare(root['--at-ink-quiet'] || ''), bare(QUIET_DARK));
});

test('in a light theme it is the text colour, at most .5 light, a fifth of the way into the ground, at a lightness of .49 to .51', () => {
  const light = declsOf(CSS, 'body.vscode-light');
  assert.equal(bare(light['--at-ink-faded'] || ''), bare(FADED(PRIMARY_LIGHT)));
  assert.equal(bare(light['--at-ink-quiet'] || ''), bare(QUIET_LIGHT));
});

test('in a high contrast theme it is the theme\'s own colour for descriptions', () => {
  assert.equal(declsOf(CSS, 'body.vscode-high-contrast')['--at-ink-quiet'], 'var(--vscode-descriptionForeground)');
});

test('a Codex page takes the same quiet ink: no rule of the page\'s sheets sets it for the Codex page or for one theme of it', () => {
  const sheets = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css'));
  const setters = [];
  for (const f of sheets) {
    const text = fs.readFileSync(path.join(MEDIA, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/([^{}]*)\{[^{}]*--at-(?:ink-quiet|ink-faded|lift)\s*:/g)) setters.push(`${f}: ${m[1].trim().replace(/\s+/g, ' ')}`);
  }
  /* A rule for a Codex page names it, or a part only its page has, outside a :not(). */
  const codex = setters.filter((s) => /Codex|\bcx-/.test(s.replace(/:not\([^()]*(\([^()]*\)[^()]*)*\)/g, '')));
  assert.deepEqual(codex, [], 'no rule naming a Codex page sets the quiet ink');
  assert.deepEqual(setters.filter((s) => s.startsWith('chat.css: ')), ['chat.css: :root', 'chat.css: body.vscode-light', 'chat.css: body.vscode-high-contrast'],
    'chat.css sets it for the three kinds of theme only');
});

test("a getDiagnostics box draws a problem's place and source, and the count of the rows left out, in the quiet ink", () => {
  assert.equal(declsOf(CSS, '.tool-out .problem-at, .tool-out .problem-src, .tool-out .problem-more').color, 'var(--at-ink-quiet)');
});

test('under a folded output the count and Open in editor are in the quiet ink; a high contrast theme draws Open in editor in its text colour', () => {
  assert.equal(declsOf(CSS, '.out-more').color, 'var(--at-ink-quiet)', "the count, as the panel's new look counts the lines under a long output");
  assert.equal(declsOf(CSS, '.out-open').color, 'var(--at-ink-quiet)', 'Open in editor beside it');
  assert.equal(declsOf(CSS, 'body.vscode-high-contrast .out-open').color, 'var(--at-fg)', 'in a high contrast theme the text colour, as the new look has it there');
  assert.equal(declsOf(CSS, '.out-open:hover, .out-open:focus-visible').color, 'var(--vscode-foreground)', 'the text colour under the pointer');
});

/* Claude Code Plus stamps a row of the panel with its time in the editor's font at .8 of the chat's font size, in the
   colour of the row's words at .6 of its opacity, and at full opacity in a high contrast theme; the panel's new look draws
   a reply's words in its reading ink and your message's in its strong ink. */
test("a row's time and figures are drawn as Claude Code Plus stamps a row: the row's own ink at .6, at .8 of the chat's font size", () => {
  const root = declsOf(CSS, ':root');
  assert.equal(root['--at-stamp-size'], 'calc(var(--vscode-chat-font-size, 13px) * 0.8)');
  assert.equal(root['--at-stamp-opacity'], '0.6');
  assert.equal(declsOf(CSS, 'body.vscode-high-contrast')['--at-stamp-opacity'], '1', 'at full strength in a high contrast theme');
  for (const sel of ['.time, .figures', '.elapsed', '.call-figures']) {
    const d = declsOf(CSS, sel);
    assert.equal(d['font-family'], 'var(--mono)', `${sel}: in the editor's font`);
    assert.equal(d['font-size'], 'var(--at-stamp-size)', `${sel}: at .8 of the chat's font size`);
    assert.equal(d.opacity, 'var(--at-stamp-opacity)', `${sel}: at .6 of its strength`);
    assert.equal(d.color, undefined, `${sel}: in its row's own ink`);
  }
  const STAMP = ':is(.time, .elapsed, .call-figures, .figures)';
  assert.equal(declsOf(CSS, `.msg.reply > .meta > ${STAMP}`).color, 'var(--at-ink-read)', "a reply's in the reading ink of its words");
  assert.equal(declsOf(CSS, `.msg.user .meta > ${STAMP}`).color, 'var(--at-ink-strong)', "a message's in the strong ink of its words");
  assert.equal(declsOf(CSS, `.msg.user:not(.peer) .meta > ${STAMP}`).color, 'var(--own-text, var(--at-ink-strong))',
    "your own message's in the colour agentTower.chat.userMessageColor gives its words, another conversation's keeping the strong ink");
  const pinned = declsOf(CSS, 'body:not([data-off~="timestamps"]) #pinned:not(.peer) .pinned-text::before');
  assert.deepEqual([pinned['font-size'], pinned.color, pinned.opacity], ['var(--at-stamp-size)', 'var(--own-text, var(--at-ink-strong))', 'var(--at-stamp-opacity)'],
    'and your pinned message\'s as your message\'s');
});
