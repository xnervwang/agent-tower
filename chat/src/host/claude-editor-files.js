// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What this window's editor does to files, told to the Claude Code engine (its noteEditorFiles, in
 * src/engines/claude/extras.js), as Claude Code's panel keeps it for its session changes: a file saved, and files and
 * folders created, deleted or renamed in the editor (the Explorer, a refactoring), with the time it happened. A
 * conversation's shell command that runs meanwhile is then not taken to have changed them
 * (src/engines/claude/command-changes.js). Only files on disk (the file scheme) are told. While the engine is not
 * there, or not yet able to take them, what happens is not told: none of its commands runs then.
 */

/* engine() gives the Claude Code engine or null. Returns { dispose() }. */
function tellEditorFiles({ vscode, engine, log = () => {}, now = Date.now }) {
  const tell = (what) => {
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (!e || typeof e.noteEditorFiles !== 'function') return;
    Promise.resolve().then(() => e.noteEditorFiles({ ...what, at: now() }))
      .catch((err) => log(`the editor's file changes could not be told to the Claude Code engine: ${(err && err.message) || err}`));
  };
  const onDisk = (uris) => (Array.isArray(uris) ? uris : []).filter((u) => u && u.scheme === 'file' && typeof u.fsPath === 'string').map((u) => u.fsPath);
  const subs = [];
  const on = (event, fn) => { if (typeof event === 'function') { const s = event(fn); if (s) subs.push(s); } };
  const ws = (vscode && vscode.workspace) || {};
  const saved = (doc) => { const files = onDisk([doc && doc.uri]); if (files.length) tell({ saved: files }); };
  on(ws.onDidSaveTextDocument, saved);
  on(ws.onDidSaveNotebookDocument, saved);
  on(ws.onDidCreateFiles, (ev) => { const created = onDisk(ev && ev.files); if (created.length) tell({ created }); });
  on(ws.onDidDeleteFiles, (ev) => { const removed = onDisk(ev && ev.files); if (removed.length) tell({ removed }); });
  on(ws.onDidRenameFiles, (ev) => {
    const files = ev && Array.isArray(ev.files) ? ev.files : [];
    const removed = onDisk(files.map((f) => f && f.oldUri));
    const created = onDisk(files.map((f) => f && f.newUri));
    if (removed.length || created.length) tell({ removed, created });
  });
  return { dispose() { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { tellEditorFiles };
