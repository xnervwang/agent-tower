// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the right side of a proposed change under review shows of each change left to decide (diff-review.js), as
 * Claude Code's own diff shows it: a bar under the change, a comment thread of the controller CONTROLLER titled
 * "Accept or reject change N of M" (N of all the changes the right side has, accepted ones too; "Accept or reject this
 * change" when it has one) that says how many lines it adds, removes or changes, with Accept this change and
 * Reject this change in its title (package.json, comments/commentThread/title), and a mark down the left of its lines.
 * The first change left is open and the others start folded; once one is decided, the next one opens. A thread's
 * contextValue is `change:<key>`.
 *
 * `reviews()` lists { uri, review } for the diffs under review now, whose documents have the scheme `scheme`; refresh()
 * draws them again, as it does when the visible editors change. Where VS Code has no comments API, only the marks are drawn.
 */
const { labelOf, barLineOf, marksOf } = require('./diff-review');

const CONTROLLER = 'agenttower-changes';
const PREFIX = 'change:';

function createChangeBars(vscode, { reviews, scheme = '' }) {
  const w = vscode.window || {};
  let controller = null;
  const controllerOf = () => {
    if (!controller && vscode.comments && typeof vscode.comments.createCommentController === 'function') {
      controller = vscode.comments.createCommentController(CONTROLLER, 'Proposed changes');
    }
    return controller;
  };
  const mark = typeof w.createTextEditorDecorationType === 'function'
    ? w.createTextEditorDecorationType({ isWholeLine: true, borderWidth: '0 0 0 2px', borderStyle: 'solid', borderColor: new vscode.ThemeColor('editorGutter.modifiedBackground') })
    : null;
  /* uri -> key -> thread */
  const threads = new Map();
  const range = (line) => new vscode.Range(line, 0, line, 0);
  const commentOf = (c) => ({ author: { name: 'Claude' }, body: '', label: labelOf(c), mode: vscode.CommentMode ? vscode.CommentMode.Preview : 1 });

  /* A bar's title, as Claude Code's own diff numbers it: among all the changes the right side still has (`order`, their
     keys), those accepted as well; "this change" when it has only one. */
  const titleOf = (key, order) => {
    const at = order.indexOf(key);
    return order.length > 1 && at >= 0 ? `Accept or reject change ${at + 1} of ${order.length}` : 'Accept or reject this change';
  };

  function drawThreads(uri, left, order) {
    const k = uri.toString();
    const had = threads.get(k) || new Map();
    const next = new Map();
    const ctl = left && left.length ? controllerOf() : controller;
    const folds = vscode.CommentThreadCollapsibleState;
    (left || []).forEach((c, i) => {
      let t = had.get(c.key);
      if (t) {
        t.range = range(barLineOf(c));
      } else if (ctl) {
        t = ctl.createCommentThread(uri, range(barLineOf(c)), [commentOf(c)]);
        t.canReply = false;
        if (vscode.CommentThreadState) t.state = vscode.CommentThreadState.Resolved;
        if (folds) t.collapsibleState = i === 0 ? folds.Expanded : folds.Collapsed;
      }
      if (!t) return;
      /* The change that became the first one left opens. */
      if (i === 0 && !t.first && had.has(c.key) && folds) t.collapsibleState = folds.Expanded;
      t.first = i === 0;
      t.label = titleOf(c.key, order);
      t.contextValue = `${PREFIX}${c.key}`;
      next.set(c.key, t);
    });
    for (const [key, t] of had) if (!next.has(key)) t.dispose();
    if (next.size) threads.set(k, next); else threads.delete(k);
  }

  function refresh() {
    const shown = new Map();
    for (const { uri, review } of reviews()) {
      const left = review.left() || [];
      shown.set(uri.toString(), left);
      drawThreads(uri, left, left.length ? review.changes().map((c) => c.key) : []);
    }
    for (const k of [...threads.keys()]) {
      if (shown.has(k)) continue;
      for (const t of threads.get(k).values()) t.dispose();
      threads.delete(k);
    }
    if (!mark) return;
    for (const ed of w.visibleTextEditors || []) {
      const left = ed && ed.document ? shown.get(ed.document.uri.toString()) : null;
      if (!left && !(ed && ed.document && ed.document.uri.scheme === scheme)) continue;
      ed.setDecorations(mark, (left || []).map((c) => { const m = marksOf(c); return new vscode.Range(m.from, 0, m.to, 0); }));
    }
  }

  const subs = [];
  if (typeof w.onDidChangeVisibleTextEditors === 'function') subs.push(w.onDidChangeVisibleTextEditors(() => refresh()));
  return {
    refresh,
    /* The key of the change a bar stands for, from the thread its title's buttons are given. */
    keyOf: (thread) => {
      const v = thread && typeof thread.contextValue === 'string' ? thread.contextValue : '';
      return v.startsWith(PREFIX) ? v.slice(PREFIX.length) : '';
    },
    dispose() {
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
      for (const m of threads.values()) for (const t of m.values()) t.dispose();
      threads.clear();
      if (controller) controller.dispose();
      controller = null;
      if (mark) mark.dispose();
    },
  };
}

module.exports = { createChangeBars, CONTROLLER };
