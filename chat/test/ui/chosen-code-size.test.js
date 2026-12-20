// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The size the user chose for the chat's code, as the Claude Code panel takes it: chat.editor.fontSize when it is not
 * VS Code's default for it on the system the page is drawn on (12, or 14 on a system other than macOS) or when the user
 * set it in their settings. The host reads the setting and whether the user set it (src/ui/chat-fonts.js read), hands
 * both to the page with its fonts, and the page puts the size it chose on its body as --cc-chosen-code-size, again at
 * each change; a Claude Code or OpenCode page's diffs are drawn in that size at any width, in a call's row and on the
 * request card, as the panel draws them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const fonts = require('../../src/ui/chat-fonts');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* A vscode whose chat.editor.fontSize is `size`, `user` the value the user's settings hold for it (none when undefined). */
function vscodeWith(size, user) {
  const all = { 'chat.fontFamily': 'default', 'chat.fontSize': 13, 'chat.editor.fontFamily': 'default', 'chat.editor.fontSize': size };
  return { workspace: { getConfiguration: (section) => ({ get: (key) => all[`${section}.${key}`],
    inspect: (key) => (section === 'chat.editor' && key === 'fontSize' ? { defaultValue: 14, globalValue: user, workspaceValue: user === undefined ? size : undefined } : undefined) }) } };
}

/* The page's inline script run on a page of `agent` drawn on a system whose user agent is `ua`, its style element
   holding `size` and `set`: { body, send(message), loaded() }. With `loading`, the body comes once the document says it
   has loaded. */
function pageWith({ agent = 'Claude Code', ua = 'Mozilla/5.0 (X11; Linux x86_64)', size = 14, set = false, loading = false } = {}) {
  const props = new Map();
  const body = { style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) }, getAttribute: (k) => (k === 'data-agent' ? agent : k === 'data-look' ? (agent === 'Codex' ? 'codex' : 'panel') : null), props };
  const attrs = { 'data-code-size': String(size), 'data-code-size-set': String(set) };
  const style = { textContent: '', getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
  const on = { message: [], DOMContentLoaded: [] };
  const doc = { readyState: loading ? 'loading' : 'complete', body: loading ? null : body, getElementById: (id) => (id === fonts.ID ? style : null),
    addEventListener: (type, fn) => { if (on[type]) on[type].push(fn); } };
  const win = { navigator: { userAgent: ua }, document: doc, addEventListener: (type, fn) => { if (on[type]) on[type].push(fn); } };
  vm.runInNewContext(fonts.inline(), { window: win });
  return { body, style, send: (m) => on.message.forEach((fn) => fn({ data: m })), loaded: () => { doc.body = body; doc.readyState = 'complete'; on.DOMContentLoaded.forEach((fn) => fn()); } };
}
const chosen = (p) => p.body.props.get(fonts.CHOSEN);

test('the host reads whether the user set chat.editor.fontSize, as the panel\'s host does', () => {
  assert.equal(fonts.CHOSEN, '--cc-chosen-code-size');
  assert.equal(fonts.read(vscodeWith(14)).isEditorFontSizeSet, false, 'the default');
  assert.equal(fonts.read(vscodeWith(16)).isEditorFontSizeSet, false, 'set in the workspace only');
  assert.equal(fonts.read(vscodeWith(14, 14)).isEditorFontSizeSet, true, 'the user set the default size itself');
  assert.equal(fonts.read(vscodeWith(16, 14)).isEditorFontSizeSet, false, 'the user\'s value is not the one in use');
  assert.equal(fonts.read({ workspace: { getConfiguration: () => ({ get: () => undefined }) } }).isEditorFontSizeSet, false, 'no inspect to ask');
});

test('the page is handed the code\'s size and whether the user set it, at its start and with each change', () => {
  const f = fonts.read(vscodeWith(15, 15));
  assert.match(fonts.style(f), new RegExp(`^<style id="${fonts.ID}" data-code-size="15" data-code-size-set="true">\\n`));
  assert.deepEqual(fonts.message(f), { type: 'fonts', css: fonts.css(f), codeSize: 15, codeSizeSet: true });
  assert.ok(fonts.inline().endsWith(`(window, ${JSON.stringify(fonts.ID)}, ${JSON.stringify(fonts.CHOSEN)});`));
});

test('the page chooses the size as the panel\'s page does: the default of its own system is no choice unless the user set it', () => {
  assert.equal(chosen(pageWith({ size: 12 })), undefined, '12 is the default everywhere');
  assert.equal(chosen(pageWith({ size: 14 })), undefined, '14 is the default off macOS');
  assert.equal(chosen(pageWith({ size: 14, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })), '14px', 'but not on macOS, whose default is 12');
  assert.equal(chosen(pageWith({ size: 12, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })), undefined);
  assert.equal(chosen(pageWith({ size: 16 })), '16px', 'another size is chosen');
  assert.equal(chosen(pageWith({ size: 12, set: true })), '12px', 'the default size the user set is chosen');
  assert.equal(chosen(pageWith({ size: 16, agent: 'Codex' })), undefined, 'a Codex page keeps the editor\'s sizes');
});

test('the page chooses once its body is there, and again with each change of the fonts', () => {
  const p = pageWith({ size: 16, loading: true });
  assert.equal(chosen(p), undefined, 'nothing before the body');
  p.loaded();
  assert.equal(chosen(p), '16px');
  p.send({ type: 'fonts', css: ':root {}', codeSize: 14, codeSizeSet: false });
  assert.equal(chosen(p), undefined, 'back to the default: the variable is taken off');
  assert.equal(p.style.textContent, ':root {}');
  p.send({ type: 'fonts', css: ':root {}', codeSize: 14, codeSizeSet: true });
  assert.equal(chosen(p), '14px', 'the user set it');
  p.send({ type: 'other', codeSize: 20 });
  assert.equal(chosen(p), '14px', 'nothing else is taken');
});

test("a Claude Code or OpenCode page's diffs take the chosen size at any width, and their own sizes without one", () => {
  const at = CSS.indexOf('.tool-diff.cc-row > .diff-rows {\n  padding: 6px 0;');
  assert.ok(at >= 0);
  const block = CSS.slice(at, CSS.indexOf('.tool-diff.cc-row .diff-row {', at));
  assert.match(block, /\n {2}font-size: var\(--cc-chosen-code-size, calc\(var\(--vscode-chat-font-size, 13px\) \* \.85\)\);/, 'a narrow box: 0.85 of the chat\'s size');
  assert.match(block, /@container cc-diff \(width >= 448px\) \{\n {2}\.tool-diff\.cc-row > \.diff-rows \{\n {4}font-size: var\(--cc-chosen-code-size, max\(var\(--vscode-editor-font-size, 12px\), calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\)\)\);/,
    'a wide box: the editor\'s size, never under 12/13 of the chat\'s');
  assert.match(block, /\.tool-diff\.cc-row\.not-applied > \.diff-rows \{\n {4}font-size: var\(--cc-chosen-code-size, calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\)\);/, 'a change not applied: 12/13 of the chat\'s');
  assert.equal((block.match(/font-size:/g) || []).length, 3, 'no other size there');
  assert.match(CSS, /\n\.perm-diff\.cc-card > \.diff-rows \{\n {2}font-size: var\(--cc-chosen-code-size, 1em\);\n\}/, 'the request card\'s lines, in the box\'s size without one');
});
