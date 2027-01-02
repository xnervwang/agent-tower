// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of the mark of a conversation whose changes overlap another's (src/supervisors/overlap-marks.js): the
 * Supervisor panel's (src/supervisors/view.js) and the dependency graph tab's (src/dep-graph-view.js, which sends them
 * to its page). English, and Simplified or Traditional Chinese (src/l10n/supervisor-overlap.zh-cn.js, .zh-tw.js) while
 * VS Code runs in it. Each entry is a template whose {n} and {y} a caller fills, so that the graph's page gets plain
 * strings.
 *
 *   textFor(lang)      the entries for 'zh-tw', 'zh-cn' or 'en' (src/conversations-text.js language())
 *   langOf(editor)     'zh-tw', 'zh-cn' or 'en' for VS Code's display language
 *   fill(t, n, y)      template `t` with {n} and {y} put in
 *
 * What the hover says and in what order is chat/media/graph-cards.js overlapLines() and overlapWhere(), which the panel
 * and both graphs share.
 *
 * No editor API here.
 */
const { language } = require('../conversations-text');

const EN = Object.freeze({
  /* The first line, which says what the count counts: the other conversations. */
  overlapHead: 'Its changes overlap with {n} other conversations',
  overlapHeadOne: 'Its changes overlap with 1 other conversation',
  /* Where the other conversation is: the same working tree ({n} its folder), another branch ({n} the branch, {y} its
     folder), or another worktree with no branch checked out ({n} its folder). */
  overlapTree: 'Same working tree, {n}: edits and commits there can pick up each other\'s changes',
  overlapBranch: 'Branch {n} in {y}: these files meet when the two branches are merged',
  overlapWorktree: 'Another worktree, {n}: these files meet when the two are merged',
  /* What the paths under it are. */
  overlapBoth: 'Both changed:',
  overlapTheirs: 'No file in common; it changed:',
  overlapMore: 'and {n} more',
  overlapMoreConvs: 'and {n} more conversations',
  overlapUntitled: 'a conversation with no title',
});

const TEXT = Object.freeze({ en: EN, 'zh-cn': Object.freeze({ ...EN, ...require('../l10n/supervisor-overlap.zh-cn') }),
  'zh-tw': Object.freeze({ ...EN, ...require('../l10n/supervisor-overlap.zh-tw') }) });

const textFor = (lang) => TEXT[lang] || TEXT.en;
const langOf = (editor) => language(editor);
const fill = (t, n, y) => String(t || '').replace('{n}', String(n)).replace('{y}', String(y));

module.exports = { textFor, langOf, fill, TEXT };
