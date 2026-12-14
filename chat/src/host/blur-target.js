// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Back to the Editor goes from a chat tab: the file editor last used (`last`), else one shown (`visible`), else
 * the file tab in front of a group, else any file tab (`groups`, VS Code's tab groups); { editor } or { uri, viewColumn }
 * to show, or null when there is none, for the first editor group, as Claude Code's panel goes there.
 * `isFileTab(tab)` says whether a tab is a text file's.
 */
function blurTarget({ last = null, visible = [], groups = [], isFileTab = () => false } = {}) {
  const fileEditor = (ed) => !!(ed && ed.document && ed.document.uri && ed.document.uri.scheme === 'file');
  if (fileEditor(last)) return { editor: last };
  const shown = (Array.isArray(visible) ? visible : []).find(fileEditor);
  if (shown) return { editor: shown };
  const list = Array.isArray(groups) ? groups : [];
  const tab = list.map((g) => g.activeTab).concat(list.flatMap((g) => g.tabs || [])).find((t) => t && isFileTab(t));
  return tab ? { uri: tab.input.uri, viewColumn: tab.group && tab.group.viewColumn } : null;
}

module.exports = { blurTarget };
