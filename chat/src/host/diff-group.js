// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor group a diff with no tab yet opens in, as Claude Code's panel picks one for a request's proposed change
 * and for Open diff on an edit's row.
 *
 * pickGroup(): of the groups other than `own`, from the left, one with an editor in front: the one showing the file,
 * else that of the text editor last in front (lastEditorColumn()), else the leftmost; failing those the leftmost with a
 * web view or nothing in front; else BESIDE, a new group.
 *
 * diffColumn(): the column for the diff, given the conversation's tab, { active, viewColumn }, or null for one in the
 * side bar, which is in no group; undefined is the active group.
 *   - With the conversation in front, pickGroup() from its group, and for BESIDE the group with a terminal in front
 *     if there is one, else Beside.
 *   - Behind: with a plan, a diagram or a picture tab of this extension in front of the active group, pickGroup()
 *     from the conversation's group, or the active group where that finds none. With the conversation or a terminal
 *     in front there, pickGroup() from the active group; where that finds none, the active group for a terminal, and
 *     for the conversation a group with a terminal in front, else Beside. With anything else or nothing in front
 *     there, the active group.
 *   - When the main window's layout has fewer groups than VS Code lists (groups of other windows), Beside, or the active
 *     group when a terminal is in front of a group or, with `lock`, the conversation's group holds chat tabs alone.
 *     With a single group in the layout and the conversation's (not the first) holding chat tabs alone, Beside when
 *     `wide` and `lock`, else the active group.
 *
 * toolDiffColumn(): Open diff's: diffColumn() with the conversation taken as in front, as Open diff is pressed there.
 * { column, inPage }: `inPage` where Claude Code's panel shows the change in the conversation instead of opening a tab,
 * as when no group fits or the one picked holds the diff of a request (`isRequestDiff`).
 *
 * The checks of a tab's kind are by instanceof against `vscode`'s classes, so that the stand-in VS Codes of the tests
 * give theirs.
 */
const brand = require('../brand');

const BESIDE = 'beside';
const CHAT_VIEW = `${brand.prefix}.chat`;
const PLAN_VIEW = `${brand.prefix}.planPreview`;
const DIAGRAM_VIEW = `${brand.prefix}.diagram`;
const PICTURE_VIEW = `${brand.prefix}.picture`;
/* What a tab may show of a file, by the class of its input. */
const FILE_INPUTS = ['TabInputText', 'TabInputCustom', 'TabInputNotebook'];

const inputIs = (vscode, name, input) => typeof vscode[name] === 'function' && input instanceof vscode[name];

function isChatTab(vscode, tab) {
  return !!tab && inputIs(vscode, 'TabInputCustom', tab.input) && String(tab.input.viewType || '').endsWith(CHAT_VIEW);
}
const webviewOf = (vscode, tab, view) => !!tab && inputIs(vscode, 'TabInputWebview', tab.input) && String(tab.input.viewType || '').includes(view);

/* What is in front of a group, by its tab in front: 'none', 'chat', 'webview', 'terminal' or 'editor', any other. */
function frontOf(vscode, tab) {
  if (!tab) return 'none';
  if (isChatTab(vscode, tab)) return 'chat';
  if (inputIs(vscode, 'TabInputWebview', tab.input)) return 'webview';
  if (inputIs(vscode, 'TabInputTerminal', tab.input)) return 'terminal';
  return 'editor';
}

/* The window's groups: [{ viewColumn, front, showsFile, chatsOnly }], `showsFile` when the tab in front shows `file`
   (a Uri, or null) in a text, custom or notebook editor, `chatsOnly` when every tab of the group is a chat tab. */
function groupsOf(vscode, file) {
  const key = file ? file.toString() : '';
  return (vscode.window.tabGroups.all || []).map((g) => {
    const t = g.activeTab;
    const shows = !!key && !!t && FILE_INPUTS.some((n) => inputIs(vscode, n, t.input)) && !!t.input.uri && t.input.uri.toString() === key;
    return { viewColumn: g.viewColumn, front: frontOf(vscode, t), showsFile: shows, chatsOnly: (g.tabs || []).every((x) => isChatTab(vscode, x)) };
  });
}

function pickGroup(groups, own, last) {
  const others = groups.filter((g) => g.viewColumn !== own).sort((a, b) => a.viewColumn - b.viewColumn);
  const editors = others.filter((g) => g.front === 'editor');
  const pick = editors.find((g) => g.showsFile) || editors.find((g) => g.viewColumn === last) || editors[0]
    || others.find((g) => g.front === 'webview' || g.front === 'none');
  return pick && pick.viewColumn !== undefined ? pick.viewColumn : BESIDE;
}

/* How many groups the main window's layout has; Infinity when VS Code does not say. */
async function layoutGroups(vscode) {
  const count = (node) => (Array.isArray(node.groups) ? node.groups.reduce((n, g) => n + count(g || {}), 0) : 1);
  try {
    const layout = await vscode.commands.executeCommand('vscode.getEditorLayout');
    return layout && typeof layout === 'object' ? count(layout) : Infinity;
  } catch (_) {
    return Infinity;
  }
}

function diffColumn(vscode, chat, file, { lock = true, wide = false, last, shown } = {}) {
  if (!chat || !Number.isInteger(chat.viewColumn) || chat.viewColumn <= 0) return undefined;
  const Beside = vscode.ViewColumn ? vscode.ViewColumn.Beside : undefined;
  /* A VS Code that lists no groups: beside. */
  if (!vscode.window || !vscode.window.tabGroups) return Beside;
  if (shown === undefined) shown = shownGroups(vscode);
  const own = chat.viewColumn;
  const all = vscode.window.tabGroups.all || [];
  const activeGroup = vscode.window.tabGroups.activeTabGroup || {};
  const allShown = all.length === shown;
  const groups = groupsOf(vscode, file);
  const terminal = (groups.find((g) => g.front === 'terminal') || {}).viewColumn;
  const outOfLayout = (column, behind) => {
    const chats = lock && groups.some((g) => g.viewColumn === column && g.chatsOnly);
    if (shown === 1) return behind && chats && column > 1 ? undefined : Beside;
    return terminal === undefined && !chats ? Beside : undefined;
  };
  if (!chat.active) {
    const tab = activeGroup.activeTab;
    const front = frontOf(vscode, tab);
    if (front === 'chat' && !allShown) return outOfLayout(activeGroup.viewColumn, true);
    if (allShown && (webviewOf(vscode, tab, PLAN_VIEW) || webviewOf(vscode, tab, DIAGRAM_VIEW) || webviewOf(vscode, tab, PICTURE_VIEW))) {
      const p = pickGroup(groups, own, last);
      return p === BESIDE ? undefined : p;
    }
    if (!allShown || (front !== 'terminal' && front !== 'chat')) return undefined;
    const p = pickGroup(groups, activeGroup.viewColumn, last);
    if (p !== BESIDE) return p;
    if (front === 'terminal') return activeGroup.viewColumn;
    return terminal !== undefined ? terminal : Beside;
  }
  const alone = all.some((g) => g.viewColumn > 1 && g.viewColumn === own && (g.tabs || []).every((t) => isChatTab(vscode, t)));
  if (shown === 1 && alone) return wide && lock ? Beside : undefined;
  if (!allShown) return outOfLayout(own, false);
  const p = pickGroup(groups, own, last);
  if (p !== BESIDE) return p;
  return terminal !== undefined ? terminal : Beside;
}

function toolDiffColumn(vscode, chat, file, { isRequestDiff = () => false, ...opts } = {}) {
  if (!vscode.window || !vscode.window.tabGroups) return { column: vscode.ViewColumn ? vscode.ViewColumn.Beside : undefined, inPage: false };
  let column;
  if (chat) {
    column = diffColumn(vscode, { active: true, viewColumn: chat.viewColumn }, file, opts);
    if (column === undefined) return { column, inPage: true };
  }
  const all = vscode.window.tabGroups.all || [];
  const activeGroup = vscode.window.tabGroups.activeTabGroup || {};
  const near = column !== undefined ? [column]
    : ['editor', 'none'].includes(frontOf(vscode, activeGroup.activeTab)) ? [activeGroup.viewColumn] : all.map((g) => g.viewColumn);
  const holds = (c) => all.some((g) => g.viewColumn === c && (g.tabs || []).some((t) => isRequestDiff(t)));
  return { column, inPage: near.some(holds) };
}

/*
 * What VS Code tells of the window as it changes, so that a group is picked at once, before the diff opens, rather
 * than after asking VS Code: the text editor last in front that had a column, and the number of groups in the main
 * window's layout, read again each time the groups change. watchEditors() starts listening, once for every one who will
 * call unwatchEditors() when done.
 *
 * lastEditorColumn(): that editor's column now, undefined before there was one.
 * shownGroups(): the number of groups in the layout as last read, while VS Code lists as many groups as it did then;
 * else, before the read of the change is in, as many as it lists.
 */
const seen = { users: 0, editor: null, subs: [], layout: null, reads: 0 };
function readLayout(vscode) {
  const at = ++seen.reads;
  const groups = ((vscode.window.tabGroups || {}).all || []).length;
  return layoutGroups(vscode).then((count) => { if (at === seen.reads && seen.users > 0) seen.layout = { groups, count }; });
}
function watchEditors(vscode) {
  if (seen.users++ > 0) return;
  const w = vscode.window || {};
  const note = (ed) => { if (ed && ed.viewColumn !== undefined) seen.editor = ed; };
  note(w.activeTextEditor);
  if (typeof w.onDidChangeActiveTextEditor === 'function') seen.subs.push(w.onDidChangeActiveTextEditor(note));
  if (!w.tabGroups) return;
  if (typeof w.tabGroups.onDidChangeTabGroups === 'function') seen.subs.push(w.tabGroups.onDidChangeTabGroups(() => { readLayout(vscode); }));
  readLayout(vscode);
}
function unwatchEditors() {
  if (seen.users === 0 || --seen.users > 0) return;
  for (const s of seen.subs) if (s && typeof s.dispose === 'function') s.dispose();
  seen.subs = [];
  seen.editor = null;
  seen.layout = null;
}
function lastEditorColumn() {
  return seen.editor ? seen.editor.viewColumn : undefined;
}
function shownGroups(vscode) {
  const listed = ((vscode.window && vscode.window.tabGroups && vscode.window.tabGroups.all) || []).length;
  return seen.layout && seen.layout.groups === listed ? seen.layout.count : listed;
}

module.exports = { pickGroup, groupsOf, frontOf, isChatTab, layoutGroups, shownGroups, diffColumn, toolDiffColumn, watchEditors, unwatchEditors, lastEditorColumn, BESIDE };
