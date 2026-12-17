// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's box on a Claude Code or OpenCode page as the Claude Code panel's new look draws it
 * (media/claude-call-box.css): every box with the shell box's 1px edge and 6px under its row, an MCP call's box the
 * side bar's well in a dark theme, its result without OUT or a code block's fill, in the page's font, 6px and 10px
 * inside the edge, and Request in 12px, underlined in a high contrast theme. A Codex page keeps chat.css's rules.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-call-box.css'), 'utf8');
const ROW_LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');

function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: m[1].trim().split(/,\s*(?![^()]*\))/).map((s) => s.trim()), decls });
  }
  return out;
}
const RULES = rules(SHEET);
const PAGE = 'body:not([data-agent="Codex"])';
function decls(selector) {
  const hit = RULES.filter((r) => r.selectors.includes(selector));
  assert.ok(hit.length, `no rule for ${selector}`);
  return Object.assign({}, ...hit.map((r) => r.decls));
}

test('the sheet loads after the sheets whose rules for a call\'s box it adds to', () => {
  const me = at('claude-call-box.css');
  assert.ok(me > 0);
  for (const before of ['chat.css', 'claude-row-look.css', 'claude-diff-box-edge.css', 'claude-edit-failure.css', 'claude-line-cut.css']) {
    assert.ok(at(before) >= 0 && at(before) < me, before);
  }
});

test('every call\'s box but a subagent\'s has the shell box\'s 1px edge and starts 6px under its row', () => {
  assert.deepEqual(decls(`${PAGE} .tool:where(:not(.has-prompt)) > .tool-body`),
    { 'margin-top': '6px', 'border-width': '1px', 'border-color': 'var(--cc-well-border)' });
  /* The edge is the one the shell box has, defined in claude-row-look.css for each kind of theme. */
  assert.match(ROW_LOOK, /\.tool\.cc-shell > \.tool-body \{\s*border: 1px solid var\(--cc-well-border\);/);
  assert.match(ROW_LOOK, /--cc-well-border: oklab\(from var\(--at-bg\) \.32 a b/);
  /* No more weight than a single class past chat.css's rule, so that a failed call's and a pointed box's own edge win. */
  assert.ok(!/\.tool:not\(/.test(SHEET.replace(/\/\*[\s\S]*?\*\//g, '').replace(/:where\([^)]*\)\)/g, '')));
});

test('in a dark theme\'s side bar an MCP call\'s box is the page\'s well', () => {
  assert.equal(decls(':root:not([data-place="tab"]) body.vscode-dark:not([data-ground]):not(.vscode-high-contrast):not([data-agent="Codex"]) .tool.mcp-call > .tool-body').background,
    'var(--cc-well)');
});

test('an MCP call\'s result has no OUT column and no fill, in the page\'s font 1.5 high, 6px and 10px inside the edge', () => {
  const box = `${PAGE} .tool.mcp-call:not(.req-open) > .tool-body > .tool-out`;
  assert.equal(decls(box).padding, '6px 10px');
  assert.equal(decls(box)['border-top'], 'none');
  const label = decls(`${box} > .tool-row-label`);
  assert.equal(label.position, 'absolute');
  assert.equal(label['clip-path'], 'inset(50%)');
  assert.deepEqual(decls(`${box} pre`), { padding: '0' });
  /* With its Request open too: the panel's result box keeps its font and fill while the input shows. */
  assert.deepEqual(decls(`${PAGE} .tool.mcp-call > .tool-body > .tool-out pre`), { background: 'transparent' });
  assert.deepEqual(decls(`${PAGE} .tool.mcp-call:not(.diag-row) > .tool-body > .tool-out pre`),
    { 'font-family': 'var(--at-page-font)', 'font-size': 'var(--vscode-chat-font-size, 13px)', 'line-height': '1.5' });
});

test('Request is 12px at the usual font size and underlined in a high contrast theme', () => {
  assert.equal(decls(`${PAGE} .tool-head > .tool-request`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(decls('body.vscode-high-contrast:not([data-agent="Codex"]) .tool-head > .tool-request > .tool-request-words')['text-decoration'], 'underline');
});

test('a row too narrow for its words wraps them: a failed command\'s under themselves, an MCP call\'s under the name', () => {
  const wrap = { 'white-space': 'normal', overflow: 'visible', 'overflow-wrap': 'break-word' };
  /* The words are in the row's lead, not a child of the row's head. */
  assert.deepEqual(decls(`${PAGE} .tool.cc-shell > .tool-head:has(> .exit-code) .tool-summary`), wrap);
  assert.deepEqual(decls(`${PAGE} .tool:is(.mcp-row, .diag-row) > .tool-head .tool-summary`), wrap);
  assert.ok(!/> \.tool-summary/.test(SHEET));
  assert.equal(decls(`${PAGE} .tool.cc-shell > .tool-head:has(> .exit-code) > .exit-code`)['align-self'], 'baseline');
  assert.deepEqual(decls(`${PAGE} .tool.mcp-row:not(.diag-row) > .tool-head > .tool-lead`),
    { display: 'flex', flex: '0 1 auto', 'flex-wrap': 'wrap', 'align-items': 'baseline', 'column-gap': '6px', 'min-width': '0' });
  assert.deepEqual(decls(`${PAGE} .tool.diag-row > .tool-head`), { 'flex-wrap': 'wrap', 'row-gap': '0' });
});
