// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The IDE context a Codex conversation's messages carry while its toggle is on, as Codex's own panel sends it: the text
 * editor in front, its selection and the files activated last, written as Codex's panel writes them and passed to the
 * conversation's send() as `extra.ideContext` (src/engines/codex, which gives Codex it as its untrusted context entry
 * ide_context). As Codex's panel reads VS Code's active text editor, a page in an editor tab, which is the active editor
 * while you type in it, sends only the files activated last; a page in the sidebar sends the editor beside it and its
 * selection too. One toggle for every chat page, on until the user turns it off, kept in the extension's global state.
 * The global state is one for every window, but VS Code tells a window nothing when another one changes it, and the
 * change reaches this window's copy of the state a moment after the other window wrote it: when the window comes to the
 * front, and every RECHECK_MS while it has the focus, the switch is read again and its pages are told when it changed
 * meanwhile, so that what a page shows is what its next message carries.
 *
 * The chat settings attachOpenFile and attachSelection (under `section`) each keep their part out on their own: the
 * first the file in front and the open tabs (the lines selected in a file still go, named by it), the second the
 * selection; with both off nothing of the editor goes, and the toggle reads as off, as the pages show it.
 *
 * createIdeContext({ vscode, memo, key, folders, section }) returns { on(), set(on), onDidChange(fn), text(cwd),
 * dispose() }. `memo` is a Memento (context.globalState); folders() gives the window's folder paths; `section` is the
 * settings' section (agentTower.chat), without which both settings count as on.
 */
const path = require('path');

/* Codex's panel sends at most this much of a selection, and the files activated last up to TABS. */
const MAX_SELECTION = 200000;
const TABS = 5;
/* How often a window with the focus reads the switch again for a change another window made. */
const RECHECK_MS = 2000;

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
    /* Each tab's line ends with a line break, as Codex's panel writes them. */
    out.push('');
  }
  return out.join('\n');
}

function createIdeContext({ vscode, memo, key = 'agentTower.chat.ideContext', folders = () => [], section = '', every = setInterval, stop = clearInterval }) {
  const listeners = new Set();
  const ws = vscode.workspace || {};
  /* What the two settings let go: { file, selection }. */
  const attach = () => {
    let cfg = null;
    try { cfg = section && typeof ws.getConfiguration === 'function' ? ws.getConfiguration(section) : null; } catch (_) { cfg = null; }
    const get = (k) => { try { return !cfg || cfg.get(k) !== false; } catch (_) { return true; } };
    return { file: get('attachOpenFile'), selection: get('attachSelection') };
  };
  const switched = () => { try { return !memo || memo.get(key, true) !== false; } catch (_) { return true; } };
  const on = () => { const a = attach(); return switched() && (a.file || a.selection); };
  /* What the pages were told last (on() as the window had it). */
  let told = on();
  const tell = () => { const v = on(); told = v; for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } };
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
  if (section && typeof ws.onDidChangeConfiguration === 'function') {
    subs.push(ws.onDidChangeConfiguration((e) => {
      if (e && typeof e.affectsConfiguration === 'function' && ['attachOpenFile', 'attachSelection'].some((k) => e.affectsConfiguration(`${section}.${k}`))) tell();
    }));
  }
  if (typeof w.onDidChangeWindowState === 'function') {
    const again = () => { if (on() !== told) tell(); };
    subs.push(w.onDidChangeWindowState((st) => { if (st && st.focused) again(); }));
    const timer = every(() => { if (w.state && w.state.focused) again(); }, RECHECK_MS);
    if (timer && typeof timer.unref === 'function') timer.unref();
    subs.push({ dispose: () => stop(timer) });
  }
  const open = () => {
    const tabs = w.tabGroups && Array.isArray(w.tabGroups.all) ? w.tabGroups.all.flatMap((g) => g.tabs || []) : null;
    if (!tabs || typeof vscode.TabInputText !== 'function') return null;
    return new Set(tabs.filter((t) => t.input instanceof vscode.TabInputText && t.input.uri && t.input.uri.scheme === 'file').map((t) => t.input.uri.fsPath));
  };

  return {
    on,
    set(value) {
      const v = value === true;
      return Promise.resolve(memo && typeof memo.update === 'function' ? memo.update(key, v) : undefined).then(tell);
    },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    text(cwd) {
      const roots = [...(typeof folders === 'function' ? folders() || [] : []), cwd].filter(Boolean);
      const ed = isFile(w.activeTextEditor) ? w.activeTextEditor : null;
      const a = attach();
      let selected = '';
      if (a.selection && ed && ed.selection && !ed.selection.isEmpty) {
        try { selected = ed.document.getText(ed.selection); } catch (_) { selected = ''; }
      }
      const active = ed && (a.file || selected) ? shown(ed.document.uri.fsPath, roots) : '';
      /* The files activated last that a tab still shows, when the tabs can be read. */
      const still = a.file ? open() : null;
      const tabs = a.file ? recent.filter((f) => !still || still.has(f)).slice(0, TABS).map((f) => ({ label: path.basename(f), path: shown(f, roots) })) : [];
      return ideContextText({ active, selection: selected, tabs });
    },
    dispose() {
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      listeners.clear();
    },
  };
}

module.exports = { createIdeContext, ideContextText, MAX_SELECTION, TABS, RECHECK_MS };
