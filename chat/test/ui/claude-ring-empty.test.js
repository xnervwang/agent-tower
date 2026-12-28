// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context ring of a Claude Code or OpenCode page before the conversation has anything in it, as the Claude Code
 * panel's new look has its own: named "0% context used", its box saying all of the context is left and what a click
 * does, without asking the agent what fills the window; an agent that keeps no such account answers with nothing,
 * which is not a failure; the box drawn as the panel draws the box over its ring; and the hover of the buttons in the
 * row under the message box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const U = require('../../media/context-usage.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const PAGE = chatText.script();
const FOOTER = read('claude-composer-footer.css');
const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');

test('a new conversation\'s ring is named 0% used and its box says all of the context is left', () => {
  const empty = { contextUsed: 0, contextWindow: 200000 };
  assert.equal(U.ringShare(empty), null);
  assert.equal(U.ringName(U.ringShare(empty)), '0% context used. Opens the context breakdown');
  assert.equal(U.ringName(null), '0% context used. Opens the context breakdown');
  assert.equal(U.remainingLine(empty), '100% of context remaining until auto-compact.');
  /* What a click or Enter does: open what fills the context, from which the conversation is compacted; a click on the
     ring compacts nothing. */
  assert.equal(U.hintLine(false, true), 'Click to see what fills the context. You can compact from there.');
  assert.equal(U.hintLine(true, true), 'Press Enter to see what fills the context. You can compact from there.');
  assert.equal(U.hintLine(false, false), 'Click to see what fills the context.', 'an agent without a compact command');
  assert.equal(U.hintLine(true, false), 'Press Enter to see what fills the context.');
  const used = { contextUsed: 8000, contextWindow: 200000 };
  assert.equal(U.ringName(U.ringShare(used)), '4% context used. Opens the context breakdown');
  assert.equal(U.remainingLine(used), '96% of context remaining.');
});

test('a Claude Code page offers to compact before its program has listed its commands', () => {
  assert.match(PAGE, /const usageCompacts = \(\) => AGENT === 'Claude Code' \|\| agentHas\('compact'\) \|\| caps\.compact === true;/);
});

test('the box asks the agent what fills the window only once the conversation has something in it', () => {
  assert.equal(P.ctxAsksOnOpen({ contextUsed: 0 }, false), false, 'a new conversation');
  assert.equal(P.ctxAsksOnOpen(null, false), false);
  assert.equal(P.ctxAsksOnOpen({}, false), false);
  assert.equal(P.ctxAsksOnOpen({ contextUsed: 0 }, true), true, 'a message was sent');
  assert.equal(P.ctxAsksOnOpen({ contextUsed: 12 }, false), true, 'tokens are in use, as in a resumed conversation');
  assert.match(PAGE, /if \(caps\.contextUsage && P\.ctxAsksOnOpen\(head, !!lastEntry\(\(e\) => e\.item && e\.item\.kind === 'user'\)\)\) api\.postMessage\(\{ type: 'contextUsage' \}\);/);
});

test('an agent with no account of its window answers with nothing, which the box and the dialog do not call a failure', () => {
  assert.match(HOST, /this\.post\(\{ type: 'contextUsage', state: ev \? 'done' : 'none' \}\);/);
  assert.doesNotMatch(HOST, /the agent gave no breakdown/);
  assert.equal(P.ctxAskLine(null, false), '', 'the page keeps no ask for an answer that is neither loading nor failed');
  assert.match(PAGE, /ctxAsk = m\.state === 'loading' \|\| m\.state === 'failed' \?/);
  const v = U.usageView({ contextUsed: 900, contextWindow: 100000, model: { id: 'x', name: 'X' } }, { breakdown: true, ask: null });
  assert.equal(v.failed, '');
  assert.equal(v.message, '');
});

const rule = (css, sel) => {
  const i = css.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return css.slice(i, css.indexOf('}', i));
};

test('the box over the ring is drawn as the panel draws the box over its own', () => {
  const box = rule(FOOTER, 'body[data-look="panel"] #ctxBox');
  assert.match(box, /padding: 5px 10px;/);
  assert.match(box, /border: 1px solid color-mix\(in srgb, var\(--cc-quiet, var\(--muted\)\) 75%, transparent\);/);
  assert.match(box, /border-radius: 8px;/);
  assert.match(box, /background: var\(--vscode-menu-background, var\(--at-raised\)\);/);
  assert.match(box, /box-shadow: 0 1px 3px rgba\(0, 0, 0, 0\.2\), 0 8px 24px rgba\(0, 0, 0, 0\.32\);/);
  const hc = rule(FOOTER, 'body.vscode-high-contrast[data-look="panel"] #ctxBox');
  assert.match(hc, /border-color: var\(--vscode-contrastBorder\);/);
  assert.match(hc, /box-shadow: none;/);
  assert.match(rule(FOOTER, 'body[data-look="panel"] #ctxBox.ctx-brief'), /width: min\(286px, 100%\);/);
  assert.match(rule(FOOTER, 'body.vscode-light[data-look="panel"] #ctxBox'), /box-shadow: 0 1px 3px rgba\(0, 0, 0, 0\.08\), 0 8px 24px rgba\(0, 0, 0, 0\.1\);/);
  assert.match(rule(FOOTER, 'body.vscode-high-contrast[data-look="panel"] #ctxBox > .ctx-remaining.ctx-click'), /color: var\(--vscode-foreground\);/);
  const first = rule(FOOTER, 'body[data-look="panel"] #ctxBox > .ctx-remaining:first-child');
  assert.match(first, /color: var\(--at-ink-read, var\(--vscode-foreground\)\);/);
  assert.match(first, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  const hint = rule(FOOTER, 'body[data-look="panel"] #ctxBox > .ctx-remaining.ctx-click');
  assert.match(hint, /margin-top: 2px;/);
  assert.match(hint, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.85\);/);
  assert.match(PAGE, /ctxBox\.classList\.toggle\('ctx-brief', LOOK === 'panel' && out\.length <= 2\);/);
  assert.match(PAGE, /const over = codex \? r\.top - 6 : Math\.min\(r\.top - 4, c\.top - \(window\.innerWidth < 340 \? 6 : 8\)\);/);
});

test('the row\'s buttons take the panel\'s hover fill, and a dashed outline in a high contrast theme', () => {
  assert.match(rule(FOOTER, 'body[data-look="panel"] #tools button.tool-btn:hover'), /background: var\(--at-fill-hover\);/);
  assert.match(rule(FOOTER, 'body.vscode-high-contrast[data-look="panel"] #tools button.tool-btn:hover'), /background: transparent;/);
  const hc = rule(FOOTER, 'body.vscode-high-contrast[data-look="panel"] #tools button.tool-btn:hover:not(:focus-visible)');
  assert.match(hc, /outline: 1px dashed var\(--at-accent\);/);
  assert.match(hc, /outline-offset: -1px;/);
  const css = chatText.style();
  assert.match(css, /--at-fill-hover: color-mix\(in srgb, var\(--at-fg\) 14%, transparent\);/);
  assert.match(css, /--at-fill-hover: color-mix\(in srgb, var\(--at-fg\) 11%, transparent\);/);
});
