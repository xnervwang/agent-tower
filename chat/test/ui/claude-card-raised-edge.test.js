// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three parts of a request card and its call row on a Claude Code or OpenCode page, drawn as the Claude Code panel's
 * new look draws them: in a light theme the raised surface (the card, the message box) is white 40% over the editor's
 * background rather than over the page's, so that in the side bar of a theme whose editor is white the card is white;
 * any call's box takes the well's edge (--cc-well-border), which shows nothing in a dark side bar; and the card's fold
 * button draws a 16px caret of two round strokes 1.25px wide instead of the icon font's chevron, down while open and up
 * once folded. A Codex page keeps its own, and a high contrast theme keeps its colours.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { topLevel } = require('./css-rules');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const LOOK = read('claude-look.css');
const ROW = read('claude-row-look.css');
const CHAT = read('chat.css');

/* The rules of style sheet `css`, { selector, decl, media } for each rule, in order; selectors are kept whole. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (s, media) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const inner = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(inner, head);
      else {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim();
        }
        /* One for each selector of the rule: a Codex page's shell call's row shares some of these rules' tokens. */
        for (const sel of topLevel(head)) out.push({ selector: sel.trim().replace(/\s+/g, ' '), decl, media: media || '' });
      }
      i = j;
    }
  };
  walk(text, '');
  return out;
}
const ruleOf = (css, selector, media = '') => rulesOf(css).find((r) => r.selector === selector && r.media === media);
/* The value property `prop` has in the last rule for `selector` that sets it, as the cascade takes it. */
const valueOf = (css, selector, prop) => {
  const found = rulesOf(css).filter((r) => r.selector === selector && r.media === '' && prop in r.decl);
  return found.length ? found[found.length - 1].decl[prop] : undefined;
};

test('a light page raises its card and message box off the editor background, not the page background', () => {
  const r = ruleOf(LOOK, 'body.vscode-light:not(.vscode-high-contrast):not([data-agent="Codex"])');
  assert.ok(r, 'a light, not high contrast, non-Codex rule sets the raised surface');
  assert.equal(r.decl['--at-raised'], 'color-mix(in srgb, white 40%, var(--vscode-editor-background))');
  /* The message box takes the same surface rather than its own, so that its edge and the mode line's agree. */
  assert.equal(valueOf(LOOK, 'body.vscode-light:not(.vscode-high-contrast):not([data-agent="Codex"]) #composer', '--box-raised'), 'var(--at-raised)');
  assert.equal(valueOf(CHAT, 'body.vscode-light #composer', '--box-raised'), 'color-mix(in srgb, white 40%, var(--page-bg))');
  /* The page-wide light rule it overrides lifts the page background, the side bar's in the side bar. */
  assert.equal(valueOf(CHAT, 'body.vscode-light', '--at-raised'), 'color-mix(in srgb, white 40%, var(--at-bg))');
  /* On a side-bar ground the side bar's background stands in for the editor's, so the raised surface follows it. */
  assert.equal(valueOf(CHAT, 'body[data-ground="side-bar"]:not([data-agent="Codex"])', '--vscode-editor-background'), 'var(--vscode-sideBar-background)');
  /* A Codex page and a high contrast theme keep theirs. */
  assert.equal(valueOf(CHAT, 'body[data-agent="Codex"]', '--at-raised'), 'var(--vscode-editorWidget-background, var(--vscode-input-background))');
  assert.equal(valueOf(CHAT, 'body.vscode-high-contrast', '--at-raised'), 'var(--at-bg)');
});

test('a call box takes the well edge outside a high contrast theme', () => {
  const r = ruleOf(ROW, 'body:not([data-agent="Codex"]):not(.vscode-high-contrast) .tool > .tool-body');
  assert.ok(r, 'a non-Codex, not high contrast rule colours every call box edge');
  assert.equal(r.decl['border-color'], 'var(--cc-well-border)');
  assert.equal(Object.keys(r.decl).length, 1, 'only the colour: the width and corners stay chat.css\'s');
  /* The well edge: the page background at lightness .32, shown only on a page darker than .2; the hairline on a light page. */
  assert.equal(valueOf(ROW, 'body:not([data-agent="Codex"])', '--cc-well-border'), 'oklab(from var(--at-bg) .32 a b / clamp(0, (.2 - l) * 99, 1))');
  assert.equal(valueOf(ROW, 'body:not([data-agent="Codex"]).vscode-light', '--cc-well-border'), 'var(--at-hairline)');
  /* chat.css still draws the edge itself, 0.5px in the box colour, which a Codex page keeps. */
  assert.equal(valueOf(CHAT, '.tool-body', 'border'), '0.5px solid var(--box-edge)');
});

test('the fold button draws a caret of two round strokes, down while open and up once folded', () => {
  const open = ruleOf(LOOK, 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-fold::before');
  assert.ok(open, 'a non-Codex rule draws the open card\'s arrow');
  assert.equal(open.decl.content, "''");
  assert.equal(open.decl.width, '16px');
  assert.equal(open.decl.height, '16px');
  assert.equal(open.decl.background, 'currentColor');
  const svg = (v) => decodeURIComponent((/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(v) || [])[1] || '');
  for (const key of ['mask', '-webkit-mask']) {
    const s = svg(open.decl[key]);
    assert.match(s, /viewBox='0 0 16 16'/, key);
    assert.match(s, /d='M4 6l4 4 4-4'/, `${key}: points down while open`);
    assert.match(s, /stroke-width='1.25'/, key);
    assert.match(s, /stroke-linecap='round'/, key);
    assert.match(s, /stroke-linejoin='round'/, key);
    assert.match(open.decl[key], /center \/ 16px 16px no-repeat$/, key);
  }
  const folded = ruleOf(LOOK, 'body:not([data-agent="Codex"]) .permission.folded:not(.settled) .perm-fold::before');
  assert.ok(folded, 'a non-Codex rule turns the folded card\'s arrow up');
  for (const key of ['mask-image', '-webkit-mask-image']) assert.match(svg(folded.decl[key]), /d='M4 10l4-4 4 4'/, `${key}: points up once folded`);
  const forced = ruleOf(LOOK, 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-fold::before', '@media (forced-colors: active)');
  assert.ok(forced, 'with forced colours the caret is drawn in the button text colour');
  assert.equal(forced.decl.background, 'ButtonText');
  assert.equal(forced.decl['forced-color-adjust'], 'none');
  /* chat.css's icon font chevron is what a Codex page keeps. */
  assert.equal(valueOf(CHAT, '.perm-fold::before', 'font-family'), 'codicon');
});
