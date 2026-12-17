// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colour of the edge round an edit's or a write's change on its call row, on a Claude Code or OpenCode page, is the
 * Claude Code panel's well border, as on its diff box (media/claude-call-box.css, which every call's box has, and
 * claude-diff-box-edge.css, whose box takes it from the body; --cc-well-border of claude-row-look.css): unseen on a page lighter than .2, the hairline in a light theme, the contrast border in a high
 * contrast one; a failed call's error colour and the box under the pointer in a high contrast theme still win over it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const sheet = (name) => rulesOf(fs.readFileSync(path.join(MEDIA, name), 'utf8'));
const WELL = `${P} .tool:where(:not(.has-prompt)) > .tool-body`;
const FAILED = 'body.vscode-high-contrast:not([data-agent="Codex"]) .tool.ef-failed > .tool-body';
const HOVER = 'body.vscode-high-contrast:not([data-agent="Codex"]) .tool:not(.ef-failed) > .tool-body:has(> .tool-diff.cc-row[tabindex]:hover:not(:focus-visible))';

test('a call row\'s change has the well border\'s colour, defined for every theme on a Claude Code or OpenCode page', () => {
  assert.equal(of(sheet('claude-call-box.css'), WELL)['border-color'], 'var(--cc-well-border)');
  assert.equal(of(sheet('claude-diff-box-edge.css'), `${P} .tool > .tool-body:has(> .tool-diff.cc-row:not([hidden])):not(:has(> :not(.tool-diff):not([hidden]))) > .tool-diff.cc-row`)['border-color'],
    'inherit', 'the change\'s box takes it from the body');
  const look = sheet('claude-row-look.css');
  assert.equal(of(look, P)['--cc-well-border'], 'oklab(from var(--at-bg) .32 a b / clamp(0, (.2 - l) * 99, 1))', 'dark: unseen on a page lighter than .2');
  assert.equal(of(look, `${P}.vscode-light`)['--cc-well-border'], 'var(--at-hairline)', 'light: the hairline, 11%');
  assert.equal(of(look, `${P}.vscode-high-contrast`)['--cc-well-border'], 'var(--vscode-contrastBorder)');
});

test('it wins over chat.css\'s body edge and loses to a failed call\'s and the pointer\'s in a high contrast theme', () => {
  assert.ok(compare(specificity(WELL), specificity('.tool-body')) > 0);
  assert.ok(compare(specificity(WELL), specificity('.tool.open > .tool-body')) > 0);
  const failed = sheet('claude-edit-failure.css').find((r) => r.selector.split(/,\s*/).includes(FAILED));
  assert.ok(failed, 'the failed call\'s rule');
  assert.ok(compare(specificity(FAILED), specificity(WELL)) > 0, 'a failed call keeps its error colour');
  assert.ok(of(sheet('claude-line-cut.css'), HOVER), 'the pointer\'s rule');
  assert.ok(compare(specificity(HOVER), specificity(WELL)) > 0, 'the box under the pointer keeps its focus colour');
});
