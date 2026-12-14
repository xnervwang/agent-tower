// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a Codex conversation's page opens and makes as Codex's own panel does (media/codex-messages.js draws them):
 *
 * - A reply's link to a file opens it in the editor group the conversation is in, as a tab of its own rather than a
 *   preview, at the line the link names. A link to a folder opens nothing and says nothing, as in Codex's panel; only
 *   a link to something that is not there says so.
 * - A long paste goes with the message as a file of its own: its words are written to "Pasted text.txt" in a new
 *   folder of $CODEX_HOME/attachments/, as Codex's panel keeps them, and that file goes with the message. A paste the
 *   user takes back before sending (its card's Show in text field or ×) has its folder removed; only such a folder,
 *   one this module made under attachments/, is ever removed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PASTE_NAME = 'Pasted text.txt';
/* A paste longer than this is refused rather than written. */
const PASTE_MAX_CHARS = 4 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/* Where Codex keeps the files that went with messages: $CODEX_HOME/attachments, ~/.codex/attachments without it. */
const attachmentsRoot = (env = process.env, home = os.homedir()) => path.join(env.CODEX_HOME || path.join(home, '.codex'), 'attachments');

/* Writes a paste of `text` as attachments/<new id>/Pasted text.txt; resolves { path, name }. */
async function writePaste(text, { env, home } = {}) {
  const words = String(text == null ? '' : text);
  if (!words) throw new Error('There is nothing to attach.');
  if (words.length > PASTE_MAX_CHARS) throw new Error('The pasted text is too large to attach.');
  const dir = path.join(attachmentsRoot(env, home), crypto.randomUUID());
  await fs.promises.mkdir(dir, { recursive: true });
  const file = path.join(dir, PASTE_NAME);
  await fs.promises.writeFile(file, words, 'utf8');
  return { path: file, name: PASTE_NAME };
}

/* Removes the folder of a paste writePaste() made, when `file` is one; anything else is left alone. Resolves whether it
   removed one. */
async function dropPaste(file, { env, home } = {}) {
  const f = typeof file === 'string' ? path.resolve(file) : '';
  if (!f || path.basename(f) !== PASTE_NAME) return false;
  const dir = path.dirname(f);
  if (path.dirname(dir) !== path.resolve(attachmentsRoot(env, home)) || !UUID.test(path.basename(dir))) return false;
  await fs.promises.rm(dir, { recursive: true, force: true });
  return true;
}

/* Whether `ref` names a folder, absolute or under one of `roots`. */
async function isFolder(ref, roots) {
  const candidates = path.isAbsolute(ref) ? [path.normalize(ref)] : (roots || []).map((r) => path.resolve(r, ref))
    .filter((abs, i) => { const rel = path.relative(roots[i], abs); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); });
  for (const c of candidates) {
    try { if ((await fs.promises.stat(c)).isDirectory()) return true; } catch (_) { /* not there */ }
  }
  return false;
}

/* The options vscode.open takes for a file a Codex reply links: the conversation's own editor group (`panel`'s, or the
   group in front when it has none, as in the side bar), as a tab of its own. */
function openOptions(vscode, panel) {
  const options = { preview: false };
  const column = panel && Number.isInteger(panel.viewColumn) && panel.viewColumn > 0 ? panel.viewColumn : (vscode.ViewColumn ? vscode.ViewColumn.Active : undefined);
  if (column !== undefined) options.viewColumn = column;
  return options;
}

/* Opens the file `ref` a Codex reply links, for the chat panel `chat` (src/ui/chat-panel.js), at `line` and `col`. */
async function openFile(chat, ref, line, col) {
  const file = ref ? await chat.resolveFile(ref, true) : '';
  if (!file) {
    if (ref && await isFolder(ref, chat.fileRoots())) return;
    chat.post({ type: 'paths', results: [{ path: ref, ok: false }] });
    throw new Error(`${ref || 'That file'} is not there any more.`);
  }
  const { Uri, Range, commands } = chat.vscode;
  const options = openOptions(chat.vscode, chat.panel);
  if (line > 0 && typeof Range === 'function') {
    const c = col > 0 ? col - 1 : 0;
    options.selection = new Range(line - 1, c, line - 1, c);
  }
  await commands.executeCommand('vscode.open', Uri.file(file), options);
}

/* The page's messages about long pastes, for the chat panel `chat`: 'pasteFile' { id, text } is answered with
   'pastedFile' { id, path, name } or { id, error }; 'pasteDrop' { path } removes a paste taken back. Returns whether
   `msg` was one of them. */
function onMessage(chat, msg, opts = {}) {
  if (!msg || (msg.type !== 'pasteFile' && msg.type !== 'pasteDrop')) return false;
  if (msg.type === 'pasteFile') {
    const id = String(msg.id || '').slice(0, 40);
    writePaste(typeof msg.text === 'string' ? msg.text : '', opts)
      .then((f) => chat.post({ type: 'pastedFile', id, path: f.path, name: f.name }),
        (e) => chat.post({ type: 'pastedFile', id, error: String((e && e.message) || e).slice(0, 300) }));
  } else dropPaste(String(msg.path || ''), opts).catch(() => {});
  return true;
}

module.exports = { PASTE_NAME, PASTE_MAX_CHARS, attachmentsRoot, writePaste, dropPaste, isFolder, openOptions, openFile, onMessage };
