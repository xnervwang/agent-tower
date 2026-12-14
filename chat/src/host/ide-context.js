// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The IDE context a Codex conversation's messages carry while its toggle is on, as Codex's own panel sends it: the file
 * in front, its selection and the files activated last, written as Codex's panel writes them and passed to the
 * conversation's send() as `extra.ideContext` (src/engines/codex, which gives Codex it as its untrusted context entry
 * ide_context). One toggle for every chat page, on until the user turns it off, kept in the extension's global state.
 *
 * createIdeContext({ vscode, memo, key, selection, folders }) returns { on(), set(on), onDidChange(fn), text(cwd),
 * dispose() }. `memo` is a Memento (context.globalState); `selection` is src/host/selection.js's tracker, whose
 * lastEditor() is the file editor the user was in before the chat tab; folders() gives the window's folder paths.
 */
const path = require('path');

/* Codex's panel sends at most this much of a selection, and the files activated last up to TABS. */
const MAX_SELECTION = 200000;
const TABS = 5;

/* `file`, relative to the folder of `roots` it is in (the first that holds it), else as it is. */
function shown(file, roots) {
  for (const r of roots) {
    if (!r) continue;
    const rel = path.relative(r, file);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  return file;
}

/*
 * The text Codex's panel writes: `active` the file in front, `selection` its selected text ('' for none), `tabs` the
 * files activated last ([{ label, path }], the latest first), paths already relative where they can be. '' when there is
 * nothing to say.
 */
function ideContextText({ active = '', selection = '', tabs = [] } = {}) {
  const list = (Array.isArray(tabs) ? tabs : []).filter((t) => t && t.path).slice(0, TABS);
  if (!active && !list.length) return '';
  const out = ['# Context from my IDE setup:', ''];
  if (active) out.push(`## Active file: ${active}`, '');
  if (active && selection) out.push('## Active selection of the file:', String(selection).slice(0, MAX_SELECTION));
  if (list.length) {
    out.push('## Open tabs:');
    for (const t of list) out.push(`- ${t.label || path.basename(t.path)}: ${t.path}`);
  }
  return out.join('\n');
}

function createIdeContext({ vscode, memo, key = 'agentTower.chat.ideContext', selection, folders = () => [] }) {
  const listeners = new Set();
  /* Files activated last, the latest first. */
  let recent = [];
  const isFile = (ed) => !!ed && !!ed.document && !!ed.document.uri && ed.document.uri.scheme === 'file';
  const noteEditor = (ed) => {
    if (!isFile(ed)) return;
    const file = ed.document.uri.fsPath;
    recent = [file, ...recent.filter((f) => f !== file)].slice(0, TABS * 4);
  };
  const subs = [];
  const w = vscode.window || {};
  noteEditor(w.activeTextEditor);
  if (typeof w.onDidChangeActiveTextEditor === 'function') subs.push(w.onDidChangeActiveTextEditor(noteEditor));
  const open = () => {
    const tabs = w.tabGroups && Array.isArray(w.tabGroups.all) ? w.tabGroups.all.flatMap((g) => g.tabs || []) : null;
    if (!tabs || typeof vscode.TabInputText !== 'function') return null;
    return new Set(tabs.filter((t) => t.input instanceof vscode.TabInputText && t.input.uri && t.input.uri.scheme === 'file').map((t) => t.input.uri.fsPath));
  };

  return {
    on() {
      try { return !memo || memo.get(key, true) !== false; } catch (_) { return true; }
    },
    set(on) {
      const v = on === true;
      return Promise.resolve(memo && typeof memo.update === 'function' ? memo.update(key, v) : undefined).then(() => {
        for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } }
      });
    },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    text(cwd) {
      const roots = [...(typeof folders === 'function' ? folders() || [] : []), cwd].filter(Boolean);
      let ed = null;
      try { ed = selection && typeof selection.lastEditor === 'function' ? selection.lastEditor() : null; } catch (_) { ed = null; }
      if (!isFile(ed)) ed = isFile(w.activeTextEditor) ? w.activeTextEditor : null;
      const active = ed ? shown(ed.document.uri.fsPath, roots) : '';
      let selected = '';
      if (ed && ed.selection && !ed.selection.isEmpty) {
        try { selected = ed.document.getText(ed.selection); } catch (_) { selected = ''; }
      }
      /* The files activated last that a tab still shows, when the tabs can be read. */
      const still = open();
      const tabs = recent.filter((f) => !still || still.has(f)).slice(0, TABS).map((f) => ({ label: path.basename(f), path: shown(f, roots) }));
      return ideContextText({ active, selection: selected, tabs });
    },
    dispose() {
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      listeners.clear();
    },
  };
}

module.exports = { createIdeContext, ideContextText, MAX_SELECTION, TABS };
