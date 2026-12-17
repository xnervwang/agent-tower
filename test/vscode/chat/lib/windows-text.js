// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Windows run of the chat window test sees other paths and other copied text than a Linux run does, the
 * difference Windows' own and not the page's, for the steps that compare them with what they expect:
 *   programFolder(folder)  the workspace folder `folder` as the program a conversation runs works in it, the folder
 *                          its calls' paths are in: VS Code's Uri.fsPath of the folder, which on Windows writes the
 *                          drive letter in lower case. The host starts the program there, as the Claude Code
 *                          extension starts it in the folder's fsPath; the page writes a call's path as the program
 *                          gave it.
 *   asCopied(text)         a text the clipboard holds after a copy in the page, its line ends as the page wrote them:
 *                          on Windows the browser writes each line end of a copied text as CRLF, for any page's copy.
 *   crlfOnly(text)         whether each line end of `text` is CRLF.
 * Elsewhere programFolder and asCopied give their text as it is. `platform` is process.platform unless given.
 */

/* `folder` with the drive letter in lower case on Windows, as Uri.fsPath writes it. */
function programFolder(folder, platform = process.platform) {
  const s = String(folder == null ? '' : folder);
  return platform === 'win32' ? s.replace(/^([A-Za-z]):/, (m, d) => `${d.toLowerCase()}:`) : s;
}

/* `text` with its CRLF line ends as LF on Windows; null and other values as they are. */
function asCopied(text, platform = process.platform) {
  return platform === 'win32' && typeof text === 'string' ? text.replace(/\r\n/g, '\n') : text;
}

/* Whether no line end of `text` is a lone LF or CR. */
const crlfOnly = (text) => typeof text === 'string' && !/\r(?!\n)|(?<!\r)\n/.test(text);

module.exports = { programFolder, asCopied, crlfOnly };
