// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Context usage, Account and usage, Rewind and MCP servers dialogs and the box over the context ring where the page
 * follows Claude Code's panel, as its new look draws them (media/context-usage.css, media/claude-look.css,
 * media/claude-extras.css, media/claude-composer-footer.css), the Rewind list's current row and the place of the box
 * over the ring (media/claude-extras.js, media/chat.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const CU = read('context-usage.css');
const LOOK = read('claude-look.css');
const EX = read('claude-extras.css');
const FOOT = read('claude-composer-footer.css');
const SCOPE = 'body:not([data-agent="Codex"]) ';

/* Every rule of `css` whose selector is exactly `sel`, outside or inside an at-rule whose head starts with `within`
   (or outside any when `within` is empty), their declarations merged in order as a map of property to value. */
function rule(css, sel, within = '') {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let body = flat;
  if (within) {
    const at = flat.indexOf(within);
    assert.ok(at >= 0, `an at-rule ${within}`);
    let depth = 0, i = flat.indexOf('{', at), start = i + 1;
    for (; i < flat.length; i++) {
      if (flat[i] === '{') depth++;
      else if (flat[i] === '}' && --depth === 0) break;
    }
    body = flat.slice(start, i);
  }
  const out = {};
  let found = false;
  for (const part of body.split('}')) {
    const p = part.split('{');
    if (p.length !== 2 || p[0].trim() !== sel) continue;
    found = true;
    for (const d of p[1].split(';')) {
      const [k, ...v] = d.split(':');
      if (v.length) out[k.trim()] = v.join(':').trim();
    }
  }
  assert.ok(found, `a rule for ${sel}${within ? ` in ${within}` : ''}`);
  return out;
}

test('Compact sits 4px under the top, 10px either side of its word, with corners of 4px and no fill under the pointer', () => {
  const c = rule(CU, `${SCOPE}.cu-compact`);
  assert.deepEqual([c.top, c.padding, c['border-radius']], ['4px', '0 10px', '4px']);
  assert.equal(rule(CU, `${SCOPE}.cu-compact:hover`).background, 'var(--at-quiet-button-fill)', 'its fill as it is away from the pointer');
});

test('the table starts 12px under the bar and its counts take the width of their words', () => {
  assert.equal(rule(CU, `${SCOPE}.cu-table`)['margin-top'], '12px');
  assert.equal(rule(CU, `${SCOPE}.cu-row`)['grid-template-columns'], '10px minmax(0, 1fr) auto auto');
  const pct = rule(CU, `${SCOPE}.cu-row > .cu-pct`);
  assert.equal(pct['min-width'], '3.4em');
  assert.equal(pct['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(rule(CU, `${SCOPE}.cu-row > .cu-pct`, '@media (min-width: 340px)')['margin-left'], '8px', '8px before the share in a view at least 340px wide');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) > .cu-tokens`, '@media (max-width: 339.98px)')['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)', 'the counts a step smaller in a narrower one');
});

test('the space kept for compacting is the dialog\'s quiet ink and Free space\'s swatch the stronger hairline', () => {
  assert.equal(rule(CU, `${SCOPE}.cu-box .sw-buffer`).background, 'var(--at-ink-quiet)');
  assert.equal(rule(CU, 'body.vscode-high-contrast:not([data-agent="Codex"]) .cu-box .sw-buffer').background, 'color-mix(in srgb, var(--vscode-foreground) 55%, var(--at-bg))');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) .cu-sw:not([class*="sw-"])`).background, 'var(--at-hairline-strong)');
});

test('a dialog\'s close button takes the panel\'s hover fill under the pointer', () => {
  assert.equal(rule(LOOK, `${SCOPE}.cl-cover .cl-dialog-head > .cl-icon-btn:hover`).background, 'var(--at-fill-hover)');
});

test('Account and usage is 426px wide, the sign-in read from its start, the rows 3px over and under with no gap', () => {
  assert.equal(rule(LOOK, `${SCOPE}.cl-cover > .cl-dialog-box.cl-usage-box`).width, 'min(426px, calc(100vw - 32px))');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-usage-account > .cl-value`)['text-align'], 'start');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows`)['row-gap'], '0');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows > *`)['padding-block'], '3px');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows.cl-usage-session`)['grid-template-columns'], 'max-content minmax(0, 1fr)', 'the session\'s names each on one line');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-usage-models-title`).color, 'var(--at-ink-read)');
  const part = rule(LOOK, `${SCOPE}.cl-usage-box .cl-section:not(:last-child)`);
  assert.deepEqual([part['margin-bottom'], part['padding-bottom']], ['16px', '16px']);
});

test('Rewind\'s rows reach into the box\'s padding, at least 28px high, the current one on the 10% fill', () => {
  const row = rule(EX, '.cl-rewind-row');
  assert.deepEqual([row.margin, row['min-height'], row.width, row.border], ['0 -8px', '28px', 'calc(100% + 16px)', '0']);
  assert.equal(rule(EX, '.cl-rewind-row:hover, .cl-rewind-row.cl-current').background, 'var(--at-fill-control)');
  assert.equal(rule(EX, '.cl-rewind-ago')['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(rule(EX, '.cl-rewind-row:focus').outline, 'none', 'no edge where the focus only came from a click');
});

test('Rewind keeps the focus on the dialog and marks its latest message current', () => {
  const src = read('claude-extras.js');
  const at = src.indexOf('function drawRewind()');
  const body = src.slice(at, src.indexOf('\n    }\n', at));
  assert.ok(!/first\.focus\(\)/.test(body), 'no row takes the focus when it opens');
  assert.match(body, /classList\.toggle\('cl-current', j === now\)/);
  assert.match(body, /aria-activedescendant/);
  assert.match(body, /mark\(0\)/);
});

test('MCP servers with none says so 24px from the line under it, and Add server is drawn as the panel\'s', () => {
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-none`)['padding-block'], '24px');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-hook-foot > .cl-link`)['align-self'], 'flex-start', 'Learn more as wide as its words');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-dialog-head-slot > .cl-hook-add`)['font-weight'], '500');
  const hover = rule(EX, `${SCOPE}.cl-mcp-box .cl-dialog-head-slot > .cl-hook-add:hover`);
  assert.deepEqual([hover.background, hover['text-decoration']], ['var(--at-fill-hover)', 'none']);
});

test('the box over the ring with its breakdown is drawn as Claude Code Plus draws its own', () => {
  const b = rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief)`);
  assert.deepEqual([b.padding, b['border-radius'], b['box-shadow'], b['font-size']], ['8px 10px', '5px', '0 4px 14px rgba(0, 0, 0, 0.5)', 'calc(var(--vscode-chat-font-size, 13px) - 2px)']);
  assert.equal(b.border, '1px solid var(--vscode-editorHoverWidget-border, var(--at-float-border))');
  assert.equal(b.background, 'var(--vscode-editorHoverWidget-background, var(--at-raised))');
  assert.equal(rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief) > .ctx-remaining`).display, 'inline', 'its two first lines one paragraph');
  assert.equal(rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief) .ctx-name`)['white-space'], 'normal', 'no name cut short');
});

test('the box over the ring starts at the message box in a view under 520px and ends where the panel\'s box would', () => {
  const src = read('chat.js');
  const at = src.indexOf('function placeCtxBox()');
  const body = src.slice(at, src.indexOf('\n  }\n', at));
  assert.match(body, /window\.innerWidth < 520 \? c\.left : r\.left/);
  assert.match(body, /Math\.max\(8, tip \+ Math\.min\(286, d\.width\) - ctxBox\.offsetWidth\)/);
  assert.match(body, /c\.top - \(window\.innerWidth < 340 \? 6 : 8\)/);
});
