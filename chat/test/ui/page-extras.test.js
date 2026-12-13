// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the buttons and commands the chat page has as the Codex page does (media/page-extras.js and how
 * media/chat.js and the panel use it): a code block's Wrap button.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

/* The body of the CSS rule whose selector list is exactly `selector`. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `chat.css has a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};
/* The source of the page function `name`, up to the next function at the same depth. */
const fn = (name) => {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, `chat.js has ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at);
  return PAGE.slice(at, end + 4);
};

test('the page loads page-extras.js before its own script, and takes it as window.ChatExtras', () => {
  const extras = PANEL.indexOf("<script src=\"${media('page-extras.js')}\"></script>");
  assert.ok(extras > 0, 'the panel loads the file');
  assert.ok(extras < PANEL.indexOf("<script src=\"${media('chat.js')}\"></script>"), 'before chat.js');
  assert.match(PAGE, /\n {2}const X = window\.ChatExtras;\n/);
});

/* ---------- a code block's Wrap button ---------- */

test("a code block's Wrap button says what a click does, pressed or not", () => {
  assert.match(X.codeWrapTitle(false), /^Wrap long lines/);
  assert.match(X.codeWrapTitle(true), /^Stop wrapping/);
  assert.notEqual(X.codeWrapTitle(false), X.codeWrapTitle(true));
});

test('each code block gets a Wrap button left of its copy button, and keeps it pressed when the reply is drawn again', () => {
  const draw = fn('renderMarkdown');
  assert.ok(draw.indexOf('wrappedCodeBlocks(target)') < draw.indexOf('target.innerHTML ='), 'the pressed blocks are read before the reply is drawn again');
  assert.ok(draw.indexOf('addWrapButton(wrap, wrappedBlocks.has(block++))') < draw.indexOf("el('button', 'copy')"), 'ahead of the copy button, so the focus reaches it first');
  const add = fn('addWrapButton');
  assert.match(add, /el\('button', 'wrap-code'\)/);
  assert.match(add, /icon\('word-wrap'\)/, "the codicon VS Code's own Word Wrap uses");
  const set = fn('setCodeWrap');
  assert.match(set, /wrap\.classList\.toggle\('wrapped', on\)/);
  assert.match(set, /aria-pressed/);
  assert.match(set, /X\.codeWrapTitle\(on\)/);
  assert.match(PAGE, /const wrapCode = target\.closest\('button\.wrap-code'\);\n {4}if \(wrapCode\) \{\n {6}setCodeWrap\(wrapCode\.parentElement, wrapCode, !wrapCode\.parentElement\.classList\.contains\('wrapped'\)\);\n {6}return;/,
    'a click flips the block it is on');
  assert.ok(PAGE.indexOf("target.closest('button.wrap-code')") < PAGE.indexOf("target.closest('button.copy')"), 'a click on it is not taken for Copy');
});

test('a wrapped block breaks its lines at the edge, and the button is drawn as the copy button is, in theme colours', () => {
  const wrapped = rule('.code.wrapped pre');
  assert.match(wrapped, /white-space: pre-wrap;/);
  assert.match(wrapped, /overflow-wrap: anywhere;/);
  const btn = rule('.code .wrap-code');
  assert.match(btn, /top: 4px;/);
  assert.match(btn, /right: 32px;/, 'one button and a 4px gap left of the copy button');
  assert.match(btn, /width: 24px;/);
  assert.match(btn, /border-radius: 6px;/);
  assert.match(rule('.code:has(> .wrap-code) > .code-lang'), /right: 62px;/, 'the language name moves left of both buttons');
  const pressed = rule('.code .wrap-code[aria-pressed="true"]');
  for (const body of [btn, pressed]) assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b|rgb\(/, 'theme colours only');
  assert.match(pressed, /--vscode-inputOption-activeBackground/, "pressed, it looks as VS Code's own toggle buttons do");
});
