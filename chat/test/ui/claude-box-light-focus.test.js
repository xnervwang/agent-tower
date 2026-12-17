// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two details of a Claude Code page's message box as the Claude Code panel's new look draws its own (media/chat.css
 * #composer, media/claude-trust-line.css): in a light theme its raised surface is white 40% into the editor's ground,
 * in the side bar too, and the line over the box takes the same surface; and a button in the box with the keyboard
 * focus takes the box's edge back to its edge at rest, the line's edge with it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const LINE = fs.readFileSync(path.join(MEDIA, 'claude-trust-line.css'), 'utf8');

/* Every rule of a sheet as [selector, declarations], comments left out. */
function rules(css) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(plain))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}
/* The declarations of a sheet's one rule whose selector is exactly `selector`. */
function only(css, selector) {
  const found = rules(css).filter(([s]) => s === selector);
  assert.equal(found.length, 1, `one rule for ${selector}, got ${found.length}`);
  return found[0][1];
}
/* The value `name` is given in a rule's declarations, or null. */
function value(decls, name) {
  const m = new RegExp(`(?:^|;)\\s*${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+)`).exec(decls);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}

const LIGHT = 'body.vscode-light[data-agent="Claude Code"]:not(.vscode-high-contrast)';

test("in a light theme the box's raised surface mixes the editor's ground, the line's too", () => {
  const box = value(only(PAGE, `${LIGHT} #composer`), '--box-raised');
  const page = value(only(PAGE, LIGHT), '--at-raised');
  assert.equal(box, 'color-mix(in srgb, white 40%, var(--vscode-editor-background, var(--page-bg)))', "the box: white 40% into the editor's ground");
  assert.equal(page.replace('var(--at-bg)', 'var(--page-bg)'), box, "the page's raised surface, which the line over the box takes, is the box's");
});

test('a button in the box with the keyboard focus takes the edge back to the edge at rest', () => {
  const box = only(PAGE, 'body[data-agent="Claude Code"] #composer:focus-within:has(button:focus-visible)');
  const rest = value(only(PAGE, '#composer'), 'border').replace(/^1px solid /, '');
  assert.equal(value(box, 'border-color'), rest, "the box's edge is its edge at rest");
  assert.equal(value(box, 'outline-color'), rest, 'and so is its ring in a high contrast theme');
  const line = only(LINE, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within button:focus-visible) > .trust-line');
  const lineRest = value(only(LINE, 'body:not([data-agent="Codex"]) #dock > .trust-line'), 'border').replace(/^1px solid /, '');
  assert.equal(value(line, 'border-color'), lineRest, "the line's edge is its edge at rest too");
});
