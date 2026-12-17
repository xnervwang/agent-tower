// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the editor offers the chat page: the lines selected in a file, and the file open in the editor, which a message
 * takes along (agentTower.chat.attachSelection, attachOpenFile) or the page's selection button adds. The chat tab is
 * an editor itself, so no text editor is active while the user is in it. As the Claude Code panel takes them, the file
 * is the one in the file editor that was active last, while it is still visible, and the selection is that editor's:
 * an editor that only appeared beside the chat tab, never active, is not it, and once it is hidden nothing goes.
 * The file editor may also be an untitled document, a notebook (its tab, or a cell of it) or a custom editor of a file
 * such as the image preview, which the Claude Code panel takes as the open file too; a tab of something that is not a
 * file, such as a Markdown preview or a conversation, is none. A selection is taken from a text file alone.
 * lastEditor() is looser, for Codex's IDE context, the file search and the way back from the chat tab: the file editor
 * active last or one that has just appeared, else another one still visible.
 * VS Code's listeners are added only while a chat panel listens, but for the one that follows the active editor, which
 * is there from the start so that the editor the user was in before the first chat tab opened counts.
 */
const path = require('path');

const MAX_CHARS = 100000;
const MAX_ASIDES = 100;
const SETTLE_MS = 150;

function createSelectionTracker({ vscode, maxChars = MAX_CHARS, settleMs = SETTLE_MS }) {
  const listeners = new Set();
  let lastFile = null;
  let hooks = [];
  let timer = null;
  /* Files the chat opened for the user to read beside it (aside), such as a subagent's transcript: no editor of one
     is the editor's file or selection a message takes. */
  const asides = new Set();

  const isFile = (ed) => !!ed && !!ed.document && !!ed.document.uri && ed.document.uri.scheme === 'file' && !asides.has(ed.document.uri.fsPath);
  const usable = (ed) => isFile(ed) && ed.selection && !ed.selection.isEmpty;
  const visible = (ed) => (vscode.window.visibleTextEditors || []).includes(ed);
  const win = vscode.window || {};
  /* A document that can be the open file: a file on disk or an untitled document. */
  const isDocument = (uri) => !!uri && (uri.scheme === 'file' || uri.scheme === 'untitled') && !asides.has(uri.fsPath);
  const isInput = (input, name) => typeof vscode[name] === 'function' && input instanceof vscode[name];
  /* The document of a notebook's or a custom editor's tab (a notebook diff's modified side), or null. */
  function tabDocument(tab) {
    const input = tab && tab.input;
    if (!input) return null;
    const uri = isInput(input, 'TabInputNotebook') || isInput(input, 'TabInputCustom') ? input.uri
      : isInput(input, 'TabInputNotebookDiff') ? input.modified : null;
    return isDocument(uri) ? uri : null;
  }
  /* What text editor `ed` offers as the open file: { ed, uri } for a file or an untitled document, the notebook's
     { uri } for a cell of one, else null. */
  function offered(ed) {
    const uri = ed && ed.document && ed.document.uri;
    if (!uri) return null;
    if (uri.scheme === 'vscode-notebook-cell') {
      const key = String(uri);
      const nb = ((vscode.workspace && vscode.workspace.notebookDocuments) || []).find((n) => {
        try { return n.getCells().some((c) => c.document === ed.document || String(c.document.uri) === key); } catch (_) { return false; }
      });
      return nb && isDocument(nb.uri) ? { uri: nb.uri } : null;
    }
    return isDocument(uri) ? { ed, uri } : null;
  }
  const groups = () => (win.tabGroups && Array.isArray(win.tabGroups.all) ? win.tabGroups.all : []);
  /* The notebook or custom editor of a file in front of the editor group with the focus, as { uri }, or null. */
  const tabInFront = () => { const g = win.tabGroups && win.tabGroups.activeTabGroup; const uri = g && tabDocument(g.activeTab); return uri ? { uri } : null; };
  const same = (a, b) => !!a && !!b && (a.ed || b.ed ? a.ed === b.ed : String(a.uri) === String(b.uri));
  /* A text editor while it is visible; a notebook or custom editor while it is in front of one of the groups. */
  const shown = (o) => (o.ed ? visible(o.ed) : groups().some((g) => { const uri = tabDocument(g.activeTab); return !!uri && String(uri) === String(o.uri); }));
  /* The file editor active last: what goes with a message is its file and selection, while it is visible. */
  let front = offered(win.activeTextEditor) || tabInFront();
  const take = (o) => { if (o && !same(o, front)) { front = o; if (listeners.size) fire(); return true; } return false; };
  const watch = [];
  if (typeof win.onDidChangeActiveTextEditor === 'function') watch.push(win.onDidChangeActiveTextEditor((ed) => take(offered(ed))));
  /* A notebook or a custom editor coming to the front of the group with the focus has no text editor of its own (a
     notebook has one only while a cell of it has the focus); one leaving the front of its group is no longer visible. */
  const onTabs = () => { if (!take(tabInFront()) && listeners.size && front && !front.ed) fire(); };
  for (const name of ['onDidChangeTabs', 'onDidChangeTabGroups']) {
    if (win.tabGroups && typeof win.tabGroups[name] === 'function') watch.push(win.tabGroups[name](onTabs));
  }
  const inFront = () => (front && shown(front) ? front : null);
  const selected = () => { const o = inFront(); return o && o.ed && usable(o.ed) ? o.ed : null; };
  function fire() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the others still run */ } }
    }, settleMs);
    if (typeof timer.unref === 'function') timer.unref();
  }
  function note(ed) {
    if (isFile(ed) && ed === vscode.window.activeTextEditor) lastFile = ed;
    fire();
  }
  function hook() {
    const w = vscode.window;
    if (hooks.length || typeof w.onDidChangeTextEditorSelection !== 'function') return;
    lastFile = isFile(w.activeTextEditor) ? w.activeTextEditor : (w.visibleTextEditors || []).find(isFile) || null;
    hooks = [w.onDidChangeTextEditorSelection((e) => note(e.textEditor))];
    if (typeof w.onDidChangeVisibleTextEditors === 'function') {
      /* For lastEditor(), a file editor that has just appeared, for example one opened beside the chat tab, also counts
         as the one in front. */
      let seen = new Set(w.visibleTextEditors || []);
      hooks.push(w.onDidChangeVisibleTextEditors(() => {
        const now = w.visibleTextEditors || [];
        let moved = !!front && !!front.ed && seen.has(front.ed) !== now.includes(front.ed);
        const fresh = now.filter((ed) => isFile(ed) && !seen.has(ed));
        seen = new Set(now);
        if (fresh.length) { lastFile = fresh[fresh.length - 1]; moved = true; }
        else if (lastFile && !visible(lastFile)) { lastFile = now.find(isFile) || null; moved = true; }
        if (moved) fire();
      }));
    }
    /* Moving into the chat tab leaves no text editor active; the file that was active last is kept. */
    if (typeof w.onDidChangeActiveTextEditor === 'function') {
      hooks.push(w.onDidChangeActiveTextEditor((ed) => { if (isFile(ed) && ed !== lastFile) { lastFile = ed; fire(); } }));
    }
  }
  function unhook() {
    for (const d of hooks) { try { d.dispose(); } catch (_) { /* gone */ } }
    hooks = [];
    lastFile = null;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  /* 1-based lines; a selection ending at the start of a line does not take that line. */
  function lines(sel) {
    const start = sel.start.line + 1;
    const end = sel.end.line + 1 - (sel.end.character === 0 && sel.end.line > sel.start.line ? 1 : 0);
    return { startLine: start, endLine: Math.max(start, end) };
  }

  return {
    describe() {
      const ed = selected();
      if (!ed) return null;
      const { startLine, endLine } = lines(ed.selection);
      return { label: `${path.basename(ed.document.uri.fsPath)}:${startLine}${endLine > startLine ? `-${endLine}` : ''}` };
    },
    /* What the button sends: a contracts.js FileRef with the selected text, plus the label. */
    current() {
      const ed = selected();
      if (!ed) return null;
      const { startLine, endLine } = lines(ed.selection);
      let text = ed.document.getText(ed.selection);
      if (text.length > maxChars) text = text.slice(0, maxChars);
      const name = path.basename(ed.document.uri.fsPath);
      return { path: ed.document.uri.fsPath, name, startLine, endLine, text, label: `${name}:${startLine}${endLine > startLine ? `-${endLine}` : ''}` };
    },
    /*
     * What can go with a message automatically: { selection, file }, each null or { path, name, key,
     * label } (the selection also { startLine, endLine }). `key` tells one apart from the next.
     */
    context() {
      const ed = selected();
      let selection = null;
      if (ed) {
        const { startLine, endLine } = lines(ed.selection);
        const name = path.basename(ed.document.uri.fsPath);
        selection = { path: ed.document.uri.fsPath, name, startLine, endLine, label: `${name}:${startLine}${endLine > startLine ? `-${endLine}` : ''}`,
          key: `${ed.document.uri.fsPath}:${startLine}-${endLine}` };
      }
      const fe = inFront();
      /* An untitled document goes by its name, Untitled-1, as the Claude Code panel names it. */
      const file = fe ? { path: fe.uri.fsPath, name: path.basename(fe.uri.fsPath), label: path.basename(fe.uri.fsPath),
        key: fe.uri.scheme === 'file' ? fe.uri.fsPath : String(fe.uri) } : null;
      return { selection, file };
    },
    lastEditor() { return lastFile && visible(lastFile) ? lastFile : null; },
    /* File `fsPath` was opened beside the chat for reading, not by the user's pick: its editors do not count. */
    aside(fsPath) {
      if (typeof fsPath !== 'string' || !fsPath) return;
      asides.delete(fsPath);
      asides.add(fsPath);
      while (asides.size > MAX_ASIDES) asides.delete(asides.values().next().value);
    },
    onDidChange(fn) {
      listeners.add(fn);
      hook();
      return { dispose: () => { listeners.delete(fn); if (!listeners.size) unhook(); } };
    },
    dispose() {
      listeners.clear();
      unhook();
      for (const d of watch.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createSelectionTracker };
