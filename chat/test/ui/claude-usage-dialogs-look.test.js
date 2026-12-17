// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Context usage, Account and usage and MCP servers dialogs where the page follows Claude Code's panel: their widths,
 * the Context usage dialog's sizes, bar and inks, and its narrow layout (media/context-usage.css,
 * media/claude-extras.css); and that the box over the ring does not call a missing account a failure before the first
 * reply (media/context-usage.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const U = require('../../media/context-usage.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CU = fs.readFileSync(path.join(MEDIA, 'context-usage.css'), 'utf8');
const EX = fs.readFileSync(path.join(MEDIA, 'claude-extras.css'), 'utf8');
const SCOPE = 'body:not([data-agent="Codex"]) ';

/* The declarations of the rule whose selector is exactly `sel`, as a map of property to value. */
function rule(css, sel) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const at = flat.split('}').map((b) => b.split('{')).find((p) => p.length === 2 && p[0].trim() === sel);
  assert.ok(at, `a rule for ${sel}`);
  return Object.fromEntries(at[1].split(';').map((d) => d.split(':')).filter((d) => d.length >= 2)
    .map(([k, ...v]) => [k.trim(), v.join(':').trim()]));
}

test('the Context usage dialog is at most 466px wide and in the chat font size, with the figures a step larger', () => {
  assert.equal(rule(CU, `${SCOPE}.cl-dialog-box.cu-box`).width, 'min(466px, calc(100vw - 32px))');
  assert.equal(rule(CU, `${SCOPE}.cu-body`)['font-size'], 'var(--vscode-chat-font-size, 13px)');
  const fig = rule(CU, `${SCOPE}.cu-figures`);
  assert.equal(fig['font-size'], 'calc(var(--vscode-chat-font-size, 13px) + 1px)');
  assert.equal(fig.color, 'var(--at-ink-strong)');
  const head = rule(CU, `${SCOPE}.cu-row.cu-head`);
  assert.equal(head['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(head.color, 'var(--at-ink-strong)');
  assert.equal(rule(CU, `${SCOPE}.cu-compact`)['line-height'], '24px');
});

test('its bar is 10px on the stronger hairline with the space kept for compacting at the right end', () => {
  const track = rule(CU, `${SCOPE}.cu-track`);
  assert.equal(track.height, '10px');
  assert.equal(track.background, 'var(--at-hairline-strong)');
  assert.equal(rule(CU, `${SCOPE}.cu-seg.sw-buffer`)['margin-left'], 'auto');
  assert.equal(rule(CU, `${SCOPE}.cu-seg`)['border-right'], '1px solid var(--at-raised)');
  assert.equal(rule(CU, `${SCOPE}.cu-sw`)['border-radius'], '3px');
});

test('names are in the reading ink, counts in the foreground and every share, Free space\'s too, in the quiet ink', () => {
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) .cu-name`).color, 'var(--at-ink-read)');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) .cu-tokens`).color, 'var(--vscode-foreground)');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) .cu-pct`).color, 'var(--at-ink-quiet)');
  assert.equal(rule(CU, `${SCOPE}.cu-name`)['white-space'], 'normal', 'long names wrap rather than end in an ellipsis');
});

test('under 23em Compact takes a whole line', () => {
  const m = /@container \(width < 23em\) \{([\s\S]*?)\n\}/.exec(CU);
  assert.ok(m, 'a container query at 23em');
  const inner = rule(m[1], `${SCOPE}.cu-compact`);
  assert.equal(inner.position, 'static');
  assert.equal(inner.width, '100%');
  assert.equal(rule(CU, `${SCOPE}.cu-body`)['container-type'], 'inline-size');
});

test('MCP servers is at most 600px wide and Account and usage 426px', () => {
  assert.equal(rule(EX, `${SCOPE}.cl-dialog-box.cl-mcp-box`).width, 'min(600px, calc(100vw - 32px))');
  assert.equal(rule(EX, `${SCOPE}.cl-dialog-box.cl-usage-box`).width, 'min(426px, calc(100vw - 32px))');
});

test('before the first reply an agent that gives no account is not shown as failing', () => {
  const ask = { state: 'failed', reason: 'the agent gave no breakdown' };
  const fresh = U.usageView({}, { breakdown: true, ask });
  assert.equal(fresh.failed, '');
  assert.equal(fresh.message, 'Context usage shows after the first reply.');
  const used = U.usageView({ contextUsed: 1000, contextWindow: 100000 }, { breakdown: true, ask });
  assert.equal(used.failed, 'Couldn’t load context usage: the agent gave no breakdown', 'after a reply it still is');
});

test('Account and usage keeps its section words for a screen reader and sets each value at the right edge', () => {
  const title = rule(EX, `${SCOPE}.cl-usage-box .cl-section > .cl-section-title`);
  assert.equal(title.position, 'absolute');
  assert.equal(title['clip-path'], 'inset(50%)');
  assert.equal(rule(EX, `${SCOPE}.cl-usage-box .cl-rows`)['grid-template-columns'], 'max-content minmax(0, 1fr)');
  assert.equal(rule(EX, `${SCOPE}.cl-usage-box .cl-rows > .cl-value`)['text-align'], 'right');
  assert.equal(rule(EX, `${SCOPE}.cl-usage-models > .cl-label`)['font-weight'], '600');
  assert.equal(rule(EX, `${SCOPE}.cl-usage-models > .cl-label`).color, 'var(--at-ink-read)');
  assert.equal(rule(EX, `${SCOPE}.cl-usage-counts > span`)['white-space'], 'nowrap');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-none`)['text-align'], 'center');
});

test('each model\'s counts are drawn in pieces that break between them, and an empty MCP list is marked', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'claude-extras.js'), 'utf8');
  assert.match(src, /el\('span', 'cl-help cl-usage-counts'\)/);
  assert.match(src, /split\(\/\(\?<=,\) \/\)/);
  assert.match(src, /'cl-dialog-message cl-mcp-none', 'No MCP servers configured'/);
});

test('in a high contrast theme the bar and Free space\'s swatch are an edge with no ground', () => {
  const r = rule(CU, 'body.vscode-high-contrast:not([data-agent="Codex"]) .cu-track,\nbody.vscode-high-contrast:not([data-agent="Codex"]) .cu-row:not(.cu-head) .cu-sw:not([class*="sw-"])');
  assert.equal(r['box-shadow'], 'inset 0 0 0 1px var(--at-hairline-strong)');
  assert.equal(r.background, 'none');
});

test('Usage by model names each model as the panel does, and keeps the id of one that names no Claude model', () => {
  const N = require('../../media/claude-model-name.js');
  const src = fs.readFileSync(path.join(MEDIA, 'claude-extras.js'), 'utf8');
  assert.match(src, /el\('span', 'cl-value', \(names && names\.fromId\(m\.label, ''\)\) \|\| m\.label\)/);
  assert.equal(N.fromId('claude-opus-5-5', ''), 'Opus 5.5');
  assert.equal(N.fromId('claude-haiku-5-5', ''), 'Haiku 5.5');
  assert.equal(N.fromId('not-a-claude-model', ''), '');
});

test('Add server is in the MCP servers title bar with no server too, and a hairline parts the empty line from Learn more', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'claude-extras.js'), 'utf8');
  assert.match(src, /button\(dialog\.slot \? 'cl-text-btn cl-hook-add' : 'cl-action cl-hook-add', null, add\)/);
  assert.match(src, /if \(dialog\.slot\) dialog\.slot\.append\(b\); else out\.push\(b\);/);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-hook-foot`)['border-top'], '1px solid var(--at-hairline)', 'the hairline over Learn more, on every page of the dialog');
});
