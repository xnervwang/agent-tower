// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file an Edit's row names on a Claude Code or OpenCode page, opened with the call's new text selected and in the middle of
 * the editor, as the Claude Code panel opens it (src/ui/chat-panel.js openFile, for the searchText the page sends,
 * media/claude-edit-search.js). The text is looked for with the line endings of the document, so a file of CRLF lines
 * finds the text the call wrote with LF ones. Where the file no longer holds it, edited again since, the file opens as
 * any other: a file that was not open at its first line, one that was where its editor had it. An open file may still
 * show what it held before the edit; once VS Code reads it again, the text is looked for again, unless the selection
 * was moved meanwhile. One such wait is kept at a time, ended by the next file opened this way.
 *
 *   searchTextOf(msg, engine)                       the text an openFile message asks to select, '' for none
 *   openAt(vscode, uri, options, text, fallback)    opens the file and selects the text; fallback() opens a file the
 *                                                   text editor cannot show
 */
const fs = require('fs');

/* The longest text the page sends: it reads it from the call's input as the page keeps it, at most 20000 characters
   (src/ui/view-model.js clip). */
const MAX_TEXT = 20000;
/* A file larger than this is not read again to compare with what its editor shows. */
const MAX_COMPARE = 50 * 1024 * 1024;

function searchTextOf(msg, engine) {
  const text = msg && msg.searchText;
  return (engine === 'claude' || engine === 'opencode') && typeof text === 'string' && text && text.length <= MAX_TEXT ? text : '';
}

/* `text` with its line endings made `eol`. */
function withEol(text, eol) {
  const lf = text.replace(/\r\n/g, '\n');
  return eol === '\n' ? lf : lf.replace(/\n/g, '\r\n');
}

/* Selects the first place editor `editor` holds `text`, brought to the middle; whether it holds it. */
function select(vscode, editor, text) {
  const doc = editor.document;
  const find = withEol(text, doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
  const at = doc.getText().indexOf(find);
  if (at < 0) return false;
  const start = doc.positionAt(at);
  const end = doc.positionAt(at + find.length);
  editor.revealRange(new vscode.Range(start, end), vscode.TextEditorRevealType.InCenter);
  editor.selection = new vscode.Selection(start, end);
  return true;
}

/* File `file` as text with LF line endings and no byte order mark; undefined when it is too large or cannot be read. */
async function diskText(file) {
  try {
    if ((await fs.promises.stat(file)).size > MAX_COMPARE) return undefined;
    return withEol((await fs.promises.readFile(file, 'utf8')).replace(/^\uFEFF/, ''), '\n');
  } catch (_) {
    return undefined;
  }
}

/* The listener waiting for an open file to be read again. */
let waiting = null;

async function openAt(vscode, uri, options, text, fallback) {
  const { window, workspace } = vscode;
  if (!window || typeof window.showTextDocument !== 'function') return fallback();
  const key = uri.toString();
  const known = !!workspace && Array.isArray(workspace.textDocuments) && workspace.textDocuments.some((d) => d.uri.toString() === key);
  let editor;
  try {
    editor = await window.showTextDocument(uri, options);
  } catch (_) {
    return fallback();
  }
  if (waiting) { waiting.dispose(); waiting = null; }
  select(vscode, editor, text);
  const doc = editor.document;
  if (!known || doc.isDirty || typeof workspace.onDidChangeTextDocument !== 'function') return undefined;
  const left = [editor.selection, doc.validateRange(editor.selection)];
  const disk = diskText(uri.fsPath);
  const current = async () => withEol(doc.getText(), '\n') === await disk;
  const sub = workspace.onDidChangeTextDocument(async (change) => {
    if (change.document !== doc) return;
    const kept = left.some((s) => editor.selection.isEqual(s));
    if (kept && !await current()) return;
    sub.dispose();
    if (waiting !== sub) return;
    waiting = null;
    if (kept) select(vscode, editor, text);
  });
  waiting = sub;
  if (await current()) {
    sub.dispose();
    if (waiting === sub) waiting = null;
  }
  return undefined;
}

module.exports = { searchTextOf, openAt, withEol, MAX_TEXT };
