// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page's fonts, as the Claude Code panel takes its own: the page's text in VS Code's chat font and size
 * (chat.fontFamily, chat.fontSize), which VS Code does not give a webview, so the host writes them into the page as
 * --vscode-chat-font-family and --vscode-chat-font-size; the code in the chat font chat.editor's (chat.editor.fontFamily,
 * chat.editor.fontSize) in place of the editor's. A Codex page keeps the workbench's font and the editor's, as Codex's
 * own page does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const fonts = require('../../src/ui/chat-fonts');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');
const CSS = chatText.style();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const OFFICIAL_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif";

/* A vscode whose settings are `values` ({ 'chat.fontSize': 15, … }); none of them set reads as VS Code's defaults. */
function vscodeWith(values = {}) {
  const defaults = { 'chat.fontFamily': 'default', 'chat.fontSize': 13, 'chat.editor.fontFamily': 'default', 'chat.editor.fontSize': 14 };
  const all = { ...defaults, ...values };
  const uri = (p) => ({ fsPath: p });
  return {
    Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) },
    workspace: { getConfiguration: (section) => ({ get: (key) => all[`${section}.${key}`] }) },
  };
}

function pageHtml(engine, vscode = vscodeWith()) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode, extensionUri: uri(ROOT), conversation: { engine, cwd: '' }, parentOf: () => null },
    { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}

/* The declarations of the rule whose selector is exactly `sel` in `css`. */
function rule(css, sel) {
  const at = css.indexOf(`\n${sel} {\n`);
  assert.ok(at >= 0, `a rule for ${sel}`);
  return css.slice(at + sel.length + 3, css.indexOf('\n}', at));
}
/* Every rule of `css` as [selector, declarations], at-rules' own rules included. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim(), m[2]]);
  return out;
}

test("the fonts are VS Code's chat settings, read as the Claude Code panel's host reads them", () => {
  assert.deepEqual(fonts.read(vscodeWith()), { chatFontFamily: OFFICIAL_FAMILY, chatFontSize: 13, editorFontFamily: '', editorFontSize: 14, isEditorFontSizeSet: false },
    "chat.fontFamily's default is the panel's own list of fonts; chat.editor.fontFamily's leaves the editor's font");
  assert.deepEqual(fonts.read(vscodeWith({ 'chat.fontFamily': 'Noto Serif, serif', 'chat.fontSize': 16, 'chat.editor.fontFamily': 'Fira Code', 'chat.editor.fontSize': 15 })),
    { chatFontFamily: 'Noto Serif, serif', chatFontSize: 16, editorFontFamily: 'Fira Code', editorFontSize: 15, isEditorFontSizeSet: false });
  assert.deepEqual(fonts.read(vscodeWith({ 'chat.fontFamily': 'A;}{<b', 'chat.fontSize': 0, 'chat.editor.fontFamily': '', 'chat.editor.fontSize': 'x' })),
    { chatFontFamily: 'Ab', chatFontSize: 13, editorFontFamily: '', editorFontSize: 12, isEditorFontSizeSet: false },
    'nothing that could end the rule or the style element, and a size that is not a positive number taken as the default');
  assert.deepEqual(fonts.read({}), { chatFontFamily: OFFICIAL_FAMILY, chatFontSize: 13, editorFontFamily: '', editorFontSize: 12, isEditorFontSizeSet: false }, 'no settings to read');
  assert.deepEqual([...fonts.KEYS].sort(), ['chat.editor.fontFamily', 'chat.editor.fontSize', 'chat.fontFamily', 'chat.fontSize']);
});

test("every agent's page carries them in a style element of its own, after its style sheets", () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const html = pageHtml(engine, vscodeWith({ 'chat.fontSize': 15, 'chat.editor.fontFamily': 'Fira Code' }));
    const head = html.slice(0, html.indexOf('</head>'));
    const at = head.indexOf(`<style id="${fonts.ID}" data-code-size="14" data-code-size-set="false">`);
    assert.ok(at > head.lastIndexOf('<link rel="stylesheet"'), `${engine}: the style element after the page's style sheets`);
    const text = head.slice(at, head.indexOf('</style>', at));
    assert.match(text, /:root:not\(:has\(> body\[data-look="codex"\]\)\) \{\n {2}--vscode-chat-font-size: 15px;\n {2}--vscode-chat-font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif;\n\}/,
      `${engine}: the chat font and size on the root of a page that is not Codex's`);
    assert.match(text, /:root:has\(> body\[data-look="panel"\]\) \{\n {2}--vscode-editor-font-size: 14px !important;\n {2}--vscode-editor-font-family: Fira Code !important;\n\}/,
      `${engine}: the code's font and size, for a page that is not Codex's`);
  }
  const plain = fonts.css(fonts.read(vscodeWith()));
  assert.ok(!plain.includes('--vscode-editor-font-family'), 'with chat.editor.fontFamily at its default the code keeps the editor\'s font');
  assert.ok(plain.includes('--vscode-editor-font-size: 14px !important;'), "chat.editor.fontSize's value in place of the editor's");
});

/* Fails for a rule that gives VS Code's chat font or size to every page's root: a Codex page's times, which every page
   sizes at .8 of the chat's size (chat-log.css --at-stamp-size), and its other parts sized by it would grow with
   chat.fontSize while its words keep the workbench's size. */
test("a Codex page is given none of VS Code's chat fonts, so nothing on it follows them", () => {
  const css = fonts.css(fonts.read(vscodeWith({ 'chat.fontSize': 16, 'chat.editor.fontFamily': 'Fira Code', 'chat.editor.fontSize': 15 })));
  const setting = rules(css).filter(([, body]) => /--vscode-(?:chat|editor)-font-/.test(body));
  assert.ok(setting.length >= 2, 'the rules that set them are read');
  for (const [sel] of setting) {
    assert.ok(/:root:not\(:has\(> body\[data-look="codex"\]\)\)|:root:has\(> body\[data-look="panel"\]\)/.test(sel), `${sel}: not on a Codex page's root`);
    assert.ok(!/^:root$/.test(sel), `${sel}: not on every page's root`);
  }
  assert.match(CSS, /\n {2}--at-stamp-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.8\);/,
    "a time's size follows the chat's size where a page is given it, and 13px's on a Codex page");
});

test('a change of those settings reaches an open page, which puts it in that style element', () => {
  const listeners = [];
  const attrs = {};
  const style = { textContent: 'old', getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
  const win = { addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    document: { getElementById: (id) => (id === fonts.ID ? style : null) } };
  vm.runInNewContext(fonts.inline(), { window: win });
  assert.equal(listeners.length, 1, 'the page listens for it');
  listeners[0]({ data: { type: 'other', css: 'no' } });
  listeners[0]({ data: { type: 'fonts', css: 42 } });
  assert.equal(style.textContent, 'old', 'nothing else is taken');
  listeners[0]({ data: { type: 'fonts', css: ':root { --vscode-chat-font-size: 16px; }' } });
  assert.equal(style.textContent, ':root { --vscode-chat-font-size: 16px; }');

  const html = pageHtml('claude');
  const script = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(script && script[1].includes(fonts.inline()), "in the page's inline script, which runs before its other scripts");

  const { ChatPanel } = require('../../src/ui/chat-panel');
  const sent = [];
  ChatPanel.prototype.postFonts.call({ vscode: vscodeWith({ 'chat.fontSize': 17 }), post: (m) => sent.push(m) });
  assert.deepEqual(sent, [{ type: 'fonts', css: fonts.css(fonts.read(vscodeWith({ 'chat.fontSize': 17 }))), codeSize: 14, codeSizeSet: false }]);
  assert.match(PANEL, /\n {2}postFonts\(\) \{\n/, 'the panel sends them');
  assert.match(INDEX, /chatFonts\.KEYS\.some\(\(k\) => e\.affectsConfiguration\(k\)\)\) for \(const c of chats\) c\.postFonts\(\)/,
    'each open page is sent them again once one of the settings changes');
});

test("a Claude Code or OpenCode page's text is in the chat font and size, a Codex page's in the workbench's", () => {
  const base = rule(CSS, 'body');
  assert.match(base, /\n {2}--at-page-font: var\(--vscode-font-family\);/);
  assert.match(base, /\n {2}font-family: var\(--at-page-font\);/);
  assert.match(base, /\n {2}font-size: var\(--vscode-font-size\);/, "Codex's page in the workbench's size, as Codex's own");
  const own = rules(CSS).filter(([sel, body]) => sel === 'body[data-look="panel"]' && /--at-page-font:/.test(body));
  assert.equal(own.length, 1, 'one rule sets the page font of a Claude Code or OpenCode page');
  assert.match(own[0][1], /\n {2}--at-page-font: var\(--vscode-chat-font-family, var\(--vscode-font-family\)\);/);
  assert.match(own[0][1], /\n {2}font-size: var\(--vscode-chat-font-size, 13px\);/);
  assert.ok(CSS.indexOf(own[0][1]) > CSS.indexOf(base), 'after the body rule');
  assert.match(CSS, /\n {2}--mono: var\(--vscode-editor-font-family, monospace\);/, "the code's font as the panel's --app-monospace-font-family");
});

test("no rule of a page's style sheets puts the workbench's font on a Claude Code or OpenCode page", () => {
  const own = pageFiles.STYLES.filter(([dir, file]) => dir === 'media' && !/^codex-/.test(file)).map(([, file]) => file);
  const found = [];
  for (const file of own) {
    for (const [sel, body] of rules(fs.readFileSync(path.join(ROOT, 'media', file), 'utf8'))) {
      if (!/var\(--vscode-font-(?:family|size)\b/.test(body)) continue;
      if (file === 'chat.css' && sel === 'body') continue;
      if (sel.split(',').every((s) => /\[data-look="(?:codex|panel)"\]/.test(s))) continue;
      /* Only a Claude Code page draws a Claude Code request card's file box (.cc-card), and the box takes the chat's
         font through its own formula, the one its call row's rules use. */
      if (sel.split(',').every((s) => /\.perm-diff\.cc-card\b/.test(s))) continue;
      found.push(`${file}: ${sel}`);
    }
  }
  assert.deepEqual(found, [], 'each takes the page\'s font (--at-page-font), the body\'s, or the chat size');
  for (const sel of ['.tool-out .plan-reason, .tool-out .plan-feedback', '.code > .code-lang', '.perm-diff.cc-card .diff-row.d-gap']) {
    assert.match(rule(CSS, sel), /\n {2}font-family: var\(--at-page-font\);/, `${sel}: in the page's font within the code's`);
  }
});
