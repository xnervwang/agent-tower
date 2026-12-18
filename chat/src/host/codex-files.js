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
 *   folder of the conversation's own folder, attachments/<new id>/, as Codex's panel writes one to attachments/<new
 *   id>/ of its home, and that file goes with the message. The conversation's own folder is the one the work plan
 *   plugin keeps for it (shared/plugin/codex/plan_agent.py scratch_dir): $CODEX_HOME/scratch/<its working folder with
 *   every character other than a letter or digit replaced by "-">/<its id>. A Codex conversation has its id from the
 *   moment Codex starts it, before its first message, as the record of the ones sent no message is kept by it
 *   (src/engines/unsent-ids.js); a page with no id keeps the paste as words in its box. A paste the user takes back
 *   before sending (its card's Show in text field or ×) has its folder removed, and deleting the conversation, as an
 *   ordinary or a temporary one, removes those of its pastes that went (dropConversation, called by
 *   src/host/engine-source.js): under any working folder, so that one that changed folder loses each. Only folders this
 *   module made are ever removed, and the conversation's own folder only once nothing is left in it.
 * - A file dropped or pasted into the message box, which goes as a copy (src/engines/codex/documents.js), is the same
 *   file as one a card in the box already names when their bytes are the same: the page asks before it adds the copy,
 *   or as a card comes for a file a copy of which it holds, and keeps one of the two, as Codex's panel keeps a file
 *   picked twice once (sameFile).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PASTE_NAME = 'Pasted text.txt';
/* A paste longer than this is refused rather than written. */
const PASTE_MAX_CHARS = 4 * 1024 * 1024;
const PASTE_DIR = 'attachments';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/* A Codex conversation's id, as Codex gives it. */
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Codex's home: $CODEX_HOME, ~/.codex without it. */
const codexHomeOf = (env = process.env, home = os.homedir()) => env.CODEX_HOME || path.join(home, '.codex');
/* The conversation's own folder under `codexHome`, named as plan_agent.py scratch_dir names it, or '' for an id that
   is not a Codex conversation's. */
function conversationFolder(codexHome, cwd, id) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return '';
  return path.join(codexHome, 'scratch', String(cwd || '').replace(/[^A-Za-z0-9]/gu, '-') || '-', String(id));
}
/* Where `chat`'s (src/ui/chat-panel.js) conversation keeps its pastes, or '' when it has no id yet. */
const pastesFolderOf = (chat, { env, home } = {}) => {
  const c = (chat && chat.conversation) || {};
  const dir = conversationFolder(codexHomeOf(env, home), typeof c.cwd === 'string' ? c.cwd : '', typeof c.id === 'string' ? c.id : '');
  return dir ? path.join(dir, PASTE_DIR) : '';
};

/* Writes a paste of `text` as <dir>/<new id>/Pasted text.txt, `dir` the conversation's (pastesFolderOf); resolves
   { path, name }. */
async function writePaste(text, dir) {
  const words = String(text == null ? '' : text);
  if (!words) throw new Error('There is nothing to attach.');
  if (words.length > PASTE_MAX_CHARS) throw new Error('The pasted text is too large to attach.');
  if (!dir) throw new Error('This conversation has no folder of its own yet.');
  const folder = path.join(dir, crypto.randomUUID());
  await fs.promises.mkdir(folder, { recursive: true });
  const file = path.join(folder, PASTE_NAME);
  await fs.promises.writeFile(file, words, 'utf8');
  return { path: file, name: PASTE_NAME };
}

/* Whether `folder` is one writePaste() made: <codexHome>/scratch/<folder>/<a conversation's id>/attachments/<uuid>. */
function madeFolder(folder, codexHome) {
  const f = path.resolve(folder);
  const list = path.dirname(f), conv = path.dirname(list), work = path.dirname(conv);
  return UUID.test(path.basename(f)) && path.basename(list) === PASTE_DIR && THREAD_ID.test(path.basename(conv))
    && path.dirname(work) === path.resolve(codexHome, 'scratch');
}
/* Removes `folder` with the paste in it, then its attachments/ folder and the conversation's own folder when nothing
   is left in them. */
async function removeMade(folder) {
  await fs.promises.rm(folder, { recursive: true, force: true });
  for (const up of [path.dirname(folder), path.dirname(path.dirname(folder))]) {
    try { await fs.promises.rmdir(up); } catch (_) { return; }
  }
}

/* Removes the folder of a paste writePaste() made, when `file` is one; anything else is left alone. Resolves whether it
   removed one. */
async function dropPaste(file, { env, home } = {}) {
  const f = typeof file === 'string' && file ? path.resolve(file) : '';
  if (!f || path.basename(f) !== PASTE_NAME || !madeFolder(path.dirname(f), codexHomeOf(env, home))) return false;
  await removeMade(path.dirname(f));
  return true;
}

/* Removes the pastes of the deleted conversation `id` under `codexHome`, in each of its own folders (one per working
   folder it had), with what writePaste() made around them. A folder under attachments/ that holds anything but one
   paste is not one of them and stays. Resolves the folders removed. */
async function dropConversation(id, codexHome) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return [];
  const top = path.join(codexHome, 'scratch');
  let works = [];
  try { works = (await fs.promises.readdir(top, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; }
  const removed = [];
  for (const w of works) {
    const list = path.join(top, w, String(id), PASTE_DIR);
    let names = [];
    try { names = await fs.promises.readdir(list, { withFileTypes: true }); } catch (_) { continue; }
    for (const d of names) {
      if (!d.isDirectory() || !UUID.test(d.name)) continue;
      const folder = path.join(list, d.name);
      let inside = [];
      try { inside = await fs.promises.readdir(folder); } catch (_) { continue; }
      if (inside.length !== 1 || inside[0] !== PASTE_NAME) continue;
      await removeMade(folder);
      removed.push(folder);
    }
  }
  return removed;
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

/* The largest file sameFile() reads, as the largest document the page takes (media/composer.js MAX_DOCUMENT_BYTES). */
const SAME_MAX_BYTES = 32 * 1024 * 1024;
/* How many of a card's files the page may name for one copy. */
const SAME_MAX_PATHS = 16;
/* Whether one of the files `paths` names holds `bytes`: a file, not a folder, of the same size whose bytes are the
   same. Resolves false for anything that cannot be read. */
async function sameFile(paths, bytes) {
  const want = Buffer.isBuffer(bytes) ? bytes : Buffer.alloc(0);
  if (!want.length || want.length > SAME_MAX_BYTES) return false;
  for (const p of (Array.isArray(paths) ? paths : []).slice(0, SAME_MAX_PATHS)) {
    if (typeof p !== 'string' || !p || p.length > 1024 || /[\0\r\n]/.test(p) || !path.isAbsolute(p)) continue;
    try {
      const st = await fs.promises.stat(p);
      if (!st.isFile() || st.size !== want.length) continue;
      if ((await fs.promises.readFile(p)).equals(want)) return true;
    } catch (_) { /* not there, or not readable */ }
  }
  return false;
}

/* The page's messages about long pastes and dropped files, for the chat panel `chat`: 'pasteFile' { id, text } is
   answered with 'pastedFile' { id, path, name } or { id, error }; 'pasteDrop' { path } removes a paste taken back;
   'sameFile' { id, paths, data } (`data` a dropped file's bytes in base64) is answered with 'sameFile' { id, same }.
   Returns whether `msg` was one of them. */
function onMessage(chat, msg, opts = {}) {
  if (!msg || (msg.type !== 'pasteFile' && msg.type !== 'pasteDrop' && msg.type !== 'sameFile')) return false;
  if (msg.type === 'sameFile') {
    const id = String(msg.id || '').slice(0, 40);
    const data = typeof msg.data === 'string' && msg.data.length <= Math.ceil(SAME_MAX_BYTES / 3) * 4 ? msg.data : '';
    Promise.resolve().then(() => sameFile(msg.paths, Buffer.from(data, 'base64')))
      .then((same) => chat.post({ type: 'sameFile', id, same }), () => chat.post({ type: 'sameFile', id, same: false }));
    return true;
  }
  if (msg.type === 'pasteFile') {
    const id = String(msg.id || '').slice(0, 40);
    Promise.resolve().then(() => writePaste(typeof msg.text === 'string' ? msg.text : '', pastesFolderOf(chat, opts)))
      .then((f) => chat.post({ type: 'pastedFile', id, path: f.path, name: f.name }),
        (e) => chat.post({ type: 'pastedFile', id, error: String((e && e.message) || e).slice(0, 300) }));
  } else dropPaste(String(msg.path || ''), opts).catch(() => {});
  return true;
}

module.exports = { PASTE_NAME, PASTE_MAX_CHARS, codexHomeOf, conversationFolder, pastesFolderOf, writePaste, dropPaste, dropConversation, isFolder, openOptions, openFile, sameFile, onMessage };
