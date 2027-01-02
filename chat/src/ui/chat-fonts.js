// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * again on a theme change. Once the page is up, a change of one of KEYS is sent to it as { type: 'fonts', css, codeSize,
 * codeSizeSet } (ChatPanel postFonts, message()), which the page's inline script (inline()) puts in that element.
 *
 * The size the user chose for the chat's code, as the panel's page takes it (its chosenFontSize): chat.editor.fontSize
 * when it is not VS Code's default for it (12, or 14 on a system other than macOS) or the user set it in their settings.
 * The page decides that, as the system it is drawn on is the one VS Code took the default from, which on a remote
 * window is not the extension host's; it puts the size on its body as CHOSEN, which a Claude Code or OpenCode page's
 * diffs are drawn in at any width (media/chat.css), and takes it off when there is none. A Codex page has none.
 */

const ID = 'at-font-configuration';
/* The variable the size the user chose for the code is put in on the page's body, the panel's --chosen-code-size. */
const CHOSEN = '--cc-chosen-code-size';
const KEYS = Object.freeze(['chat.fontFamily', 'chat.fontSize', 'chat.editor.fontFamily', 'chat.editor.fontSize']);
/* The panel's own fonts while chat.fontFamily is "default". */
const DEFAULT_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif";
const DEFAULT_SIZE = 13;
const DEFAULT_CODE_SIZE = 12;

/* A setting's words without anything that could end the rule or the style element. */
const words = (v, fallback) => String(v || fallback).replace(/[<;{}]/g, '');
const size = (v, fallback) => { const n = Number(v); return n > 0 ? n : fallback; };

/* { chatFontFamily, chatFontSize, editorFontFamily, editorFontSize, isEditorFontSizeSet } from `vscode`'s settings;
   editorFontFamily is '' while chat.editor.fontFamily is "default", which leaves the editor's font; isEditorFontSizeSet
   whether the user's settings hold chat.editor.fontSize at the size in use, as the panel's host reads it. */
function read(vscode) {
  const section = (name) => {
    try { return vscode && vscode.workspace && typeof vscode.workspace.getConfiguration === 'function' ? vscode.workspace.getConfiguration(name) : null; } catch (_) { return null; }
  };
  const get = (c, key) => { try { return c && typeof c.get === 'function' ? c.get(key) : undefined; } catch (_) { return undefined; } };
  const inUser = (c, key) => { try { const i = c && typeof c.inspect === 'function' ? c.inspect(key) : null; return i ? i.globalValue : undefined; } catch (_) { return undefined; } };
  const chat = section('chat');
  const editor = section('chat.editor');
  const family = words(get(chat, 'fontFamily'), 'default');
  const code = words(get(editor, 'fontFamily'), 'default');
  const editorFontSize = size(get(editor, 'fontSize'), DEFAULT_CODE_SIZE);
  return {
    chatFontFamily: family === 'default' ? DEFAULT_FAMILY : family,
    chatFontSize: size(get(chat, 'fontSize'), DEFAULT_SIZE),
    editorFontFamily: code === 'default' ? '' : code,
    editorFontSize,
    isEditorFontSizeSet: Number(inUser(editor, 'fontSize')) === editorFontSize,
  };
}

/* The style element's text for fonts `f` (read()). The editor's font is taken over with !important, which outweighs
   the value VS Code puts in the root's style attribute. A page in Codex's look is left out by the selectors, of the
   chat's font and size too: what its style sheets size by the chat's size (a row's time, say) then keeps the size it
   has with that setting at its default, as its words keep the workbench's. */
function css(f) {
  const code = [`  --vscode-editor-font-size: ${f.editorFontSize}px !important;`];
  if (f.editorFontFamily) code.push(`  --vscode-editor-font-family: ${f.editorFontFamily} !important;`);
  return `:root:not(:has(> body[data-look="codex"])) {\n  --vscode-chat-font-size: ${f.chatFontSize}px;\n  --vscode-chat-font-family: ${f.chatFontFamily};\n}\n`
    + `:root:has(> body[data-look="panel"]) {\n${code.join('\n')}\n}\n`;
}

/* The style element for fonts `f`, the code's size and whether the user set it on it for the page to choose from. */
const style = (f) => `<style id="${ID}" data-code-size="${Number(f.editorFontSize) || DEFAULT_CODE_SIZE}" data-code-size-set="${f.isEditorFontSizeSet === true}">\n${css(f)}</style>`;

/* The message that hands an open page fonts `f`. */
const message = (f) => ({ type: 'fonts', css: css(f), codeSize: Number(f.editorFontSize) || DEFAULT_CODE_SIZE, codeSizeSet: f.isEditorFontSizeSet === true });

/* Runs in the page as `(${fontUpdates})(window, ID, CHOSEN)`, so it uses nothing from this module: it puts the size
   chosen for the code on the body once the page is there and again with each message of new fonts. */
function fontUpdates(win, id, chosen) {
  if (!win || typeof win.addEventListener !== 'function') return;
  const doc = win.document;
  const own = () => (doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null);
  /* The panel's chosenFontSize: the code's size unless it is the default of the system the page is drawn on and the
     user did not set it. */
  const choose = () => {
    const el = own();
    const body = doc && doc.body;
    if (!el || !body || !body.style) return;
    const n = Number(el.getAttribute('data-code-size'));
    const set = el.getAttribute('data-code-size-set') === 'true';
    const mac = /Macintosh/.test(String((win.navigator && win.navigator.userAgent) || ''));
    const picked = n > 0 && (set || !(n === 12 || (n === 14 && !mac))) && body.getAttribute('data-look') !== 'codex';
    if (picked) body.style.setProperty(chosen, `${n}px`);
    else body.style.removeProperty(chosen);
  };
  win.addEventListener('message', (e) => {
    const m = e && e.data;
    if (!m || m.type !== 'fonts' || typeof m.css !== 'string') return;
    const el = own();
    if (!el) return;
    el.textContent = m.css;
    if (Number(m.codeSize) > 0) el.setAttribute('data-code-size', String(Number(m.codeSize)));
    el.setAttribute('data-code-size-set', String(m.codeSizeSet === true));
    choose();
  });
  if (doc && doc.readyState === 'loading' && typeof doc.addEventListener === 'function') doc.addEventListener('DOMContentLoaded', choose);
  else choose();
}

/* Its source for the page's inline script. */
const inline = () => `(${fontUpdates})(window, ${JSON.stringify(ID)}, ${JSON.stringify(CHOSEN)});`;

module.exports = { ID, CHOSEN, KEYS, DEFAULT_FAMILY, read, css, style, message, fontUpdates, inline };
