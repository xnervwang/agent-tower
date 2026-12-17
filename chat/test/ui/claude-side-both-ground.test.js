// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code or OpenCode page whose theme has both its editor and its side bar background on the other side of the
 * theme's kind (body[data-ground="both"], media/page-ground.js), as the Claude Code panel's new look draws its page
 * then (media/chat.css): in the side bar a call's box, which holds a write's and an edit's lines and a command's
 * output, and a code block are on the page's well, black at 66/255 on a page drawn dark and at 8/255 on one drawn
 * light, as on the other grounds; on any page with that ground the text in them and the text of code are in the page's
 * ink, not the strong ink of its other text; and the buttons of the rail at its right edge are on the page's raised
 * surface inside its strong hairline, their marks in its accent, not the theme's widget and link colours, which are the
 * other kind's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const DIFF = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-card-diff.css'), 'utf8'));
const NOT_CODEX = ':not([data-agent="Codex"])';
const wins = (a, b) => compare(specificity(a), specificity(b)) > 0;
/* The rules of chat.css that set `prop` with a selector that ends in one of `tails`. */
const setting = (prop, tails) => CHAT.filter((r) => prop in r.decl && tails.some((t) => r.selector.endsWith(t)));

const BOXES = `:root:not([data-place="tab"]) body[data-ground]${NOT_CODEX} :is(.tool-body, .changes-box, .child:not(.tool.has-prompt > .child), .question.settled .q-form:not(.q-box > .q-form), .plan-box, .md pre)`;

test("in the side bar, with both backgrounds on the other side too, a call's box and a code block are on the page's well", () => {
  assert.equal(of(CHAT, BOXES).background, 'var(--at-well)', 'on any ground');
  /* A rule for a page with no ground (`:not([data-ground])`) never meets one with a ground, so it is not weighed. */
  const others = setting('background', ['.tool-body', '.md pre']).filter((r) => r.selector !== BOXES && !r.selector.includes(':not([data-ground])'));
  assert.ok(others.length >= 4, 'their own rules are found');
  for (const r of others) assert.ok(wins(BOXES, r.selector), `over ${r.selector}`);
  assert.equal(of(CHAT, ':root')['--at-well'], 'rgb(0 0 0 / 0.26)', 'black at 66/255 on a page drawn dark');
  assert.equal(of(CHAT, `body.vscode-light[data-ground]${NOT_CODEX}`)['--at-well'], '#00000008', 'and at 8/255 on one drawn light');
});

test('with both on the other side the text in a call\'s box and a code block, and the text of code, are in the page\'s ink', () => {
  assert.equal(of(CHAT, `body[data-ground="both"]${NOT_CODEX}`)['--cc-code-foreground'], 'var(--at-fg)');
  assert.equal(of(CHAT, `body[data-ground="both"]${NOT_CODEX} :is(.tool-body, .md pre)`).color, 'var(--at-fg)');
  assert.equal(of(CHAT, `body[data-ground="both"]${NOT_CODEX}`)['--vscode-editor-foreground'], 'var(--at-ink-strong)', 'the page\'s other text keeps the strong ink');
  assert.ok(wins(`body[data-ground="both"]${NOT_CODEX}`, 'body'), "over claude-card-diff.css's text of code, which follows the editor's");
  assert.equal(of(DIFF, 'body')['--cc-code-foreground'], 'var(--vscode-editor-foreground)');
  assert.equal(of(DIFF, `body${NOT_CODEX} .md pre code`).color, 'var(--cc-code-foreground)', "a code block's plain text is the text of code");
});

test("with both on the other side the rail's buttons are on the page's raised surface, their marks in its accent", () => {
  const BTN = `body[data-ground="both"]${NOT_CODEX} .rail-btn`;
  assert.deepEqual(of(CHAT, BTN), { color: 'var(--at-accent)', 'border-color': 'var(--at-hairline-strong)', background: 'var(--at-raised)' });
  assert.equal(of(CHAT, `${BTN}:hover`).background, 'linear-gradient(var(--at-fill-hover), var(--at-fill-hover)), var(--at-raised)');
  for (const own of ['.rail-btn', 'body.vscode-light .rail-btn']) assert.ok(wins(BTN, own), `over ${own}`);
  assert.ok(wins(`${BTN}:hover`, '.rail-btn:hover'));
  assert.match(of(CHAT, '.rail-btn').background, /--vscode-editorWidget-background/, "elsewhere they keep the theme's widget colour");
});

test('none of it reaches a Codex page', () => {
  const both = CHAT.filter((r) => r.selector.includes('[data-ground="both"]'));
  assert.ok(both.length >= 5, 'the rules for that ground are found');
  assert.deepEqual(both.filter((r) => !r.selector.includes(NOT_CODEX)).map((r) => r.selector), []);
  assert.ok(BOXES.includes(NOT_CODEX));
});
