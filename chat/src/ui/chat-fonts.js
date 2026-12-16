// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page's fonts, as the Claude Code panel's host gives its page: VS Code gives a webview the workbench's font and
 * the editor's (--vscode-font-family, --vscode-editor-font-*) but not the chat's, so the host writes VS Code's chat
 * settings into the page itself. chat.fontFamily and chat.fontSize become --vscode-chat-font-family and
 * --vscode-chat-font-size, which a Claude Code or OpenCode page's text is in (media/chat.css body); chat.editor.fontSize,
 * and chat.editor.fontFamily once it is set, take the place of the editor's font for the code on such a page. A Codex
 * page keeps the workbench's font and the editor's, as Codex's own page does.
 *
 * They are in a style element of their own rather than on the page's root element, whose style attribute VS Code sets
 * again on a theme change. Once the page is up, a change of one of KEYS is sent to it as { type: 'fonts', css }
 * (ChatPanel postFonts), which the page's inline script (inline()) puts in that element.
 */

const ID = 'at-font-configuration';
const KEYS = Object.freeze(['chat.fontFamily', 'chat.fontSize', 'chat.editor.fontFamily', 'chat.editor.fontSize']);
/* The panel's own fonts while chat.fontFamily is "default". */
const DEFAULT_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif";
const DEFAULT_SIZE = 13;
const DEFAULT_CODE_SIZE = 12;

/* A setting's words without anything that could end the rule or the style element. */
const words = (v, fallback) => String(v || fallback).replace(/[<;{}]/g, '');
const size = (v, fallback) => { const n = Number(v); return n > 0 ? n : fallback; };

/* { chatFontFamily, chatFontSize, editorFontFamily, editorFontSize } from `vscode`'s settings; editorFontFamily is ''
   while chat.editor.fontFamily is "default", which leaves the editor's font. */
function read(vscode) {
  const section = (name) => {
    try { return vscode && vscode.workspace && typeof vscode.workspace.getConfiguration === 'function' ? vscode.workspace.getConfiguration(name) : null; } catch (_) { return null; }
  };
  const get = (c, key) => { try { return c && typeof c.get === 'function' ? c.get(key) : undefined; } catch (_) { return undefined; } };
  const chat = section('chat');
  const editor = section('chat.editor');
  const family = words(get(chat, 'fontFamily'), 'default');
  const code = words(get(editor, 'fontFamily'), 'default');
  return {
    chatFontFamily: family === 'default' ? DEFAULT_FAMILY : family,
    chatFontSize: size(get(chat, 'fontSize'), DEFAULT_SIZE),
    editorFontFamily: code === 'default' ? '' : code,
    editorFontSize: size(get(editor, 'fontSize'), DEFAULT_CODE_SIZE),
  };
}

/* The style element's text for fonts `f` (read()). The editor's font is taken over with !important, which outweighs
   the value VS Code puts in the root's style attribute; a Codex page is left out by the selector. */
function css(f) {
  const code = [`  --vscode-editor-font-size: ${f.editorFontSize}px !important;`];
  if (f.editorFontFamily) code.push(`  --vscode-editor-font-family: ${f.editorFontFamily} !important;`);
  return `:root {\n  --vscode-chat-font-size: ${f.chatFontSize}px;\n  --vscode-chat-font-family: ${f.chatFontFamily};\n}\n`
    + `:root:has(> body:not([data-agent="Codex"])) {\n${code.join('\n')}\n}\n`;
}

const style = (f) => `<style id="${ID}">\n${css(f)}</style>`;

/* Runs in the page as `(${fontUpdates})(window, ID)`, so it uses nothing from this module. */
function fontUpdates(win, id) {
  if (!win || typeof win.addEventListener !== 'function') return;
  win.addEventListener('message', (e) => {
    const m = e && e.data;
    if (!m || m.type !== 'fonts' || typeof m.css !== 'string') return;
    const el = win.document && typeof win.document.getElementById === 'function' ? win.document.getElementById(id) : null;
    if (el) el.textContent = m.css;
  });
}

/* Its source for the page's inline script. */
const inline = () => `(${fontUpdates})(window, ${JSON.stringify(ID)});`;

module.exports = { ID, KEYS, DEFAULT_FAMILY, read, css, style, fontUpdates, inline };
