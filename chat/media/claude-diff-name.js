// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls a change's lines on a Claude Code or OpenCode page, as the Claude Code panel's new look
 * names its diff: a group named for the file, on a call's row and on its request card (media/chat.js). The tests
 * require this file; the page loads it as window.ClaudeDiffName before chat.js.
 *
 * - A whole file's text (media/claude-whole-file.js) is "New file report.js" when it is known to be a file the call
 *   makes: a Claude Code call that has ended without an error, or a Claude Code request whose texts say there is no
 *   file there now, its lines added. Any other whole text, one not written yet or never written, or one written over
 *   a file, is "Text of report.js". Any other change is "Diff of report.js: 3 lines added, 1 removed", "up to" before
 *   each count when its lines were too many to compare in full. The file is named by the last part of its path,
 *   "file" when it has none.
 * - Before that, "Stopped: " for the change of a call that was stopped (stopped with Esc, or still running when its
 *   turn ended), and "Not applied: " for one that ended in any other error or was declined; on a request card,
 *   "Not applied: " for Claude's change once a review in its diff tab left something else to be made.
 * - A request card's box around the lines is a group of its own, "Proposed change".
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeDiffName = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The name of the request card's box. */
  const CARD = 'Proposed change';

  /* The file `path` names, by the last part of it. */
  function fileName(path) {
    return String(path || '').split(/[\\/]/).pop() || 'file';
  }

  const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0).toLocaleString('en-US');
  /* How many lines change `change` ({ added, removed, rough }) adds and removes, in the panel's words: "up to" each when
     the lines were too many to compare in full (`rough`). */
  function counts(change) {
    const c = change && typeof change === 'object' ? change : {};
    const most = c.rough === true ? 'up to ' : '';
    return `${most}${count(c.added)} ${c.added === 1 ? 'line' : 'lines'} added, ${most}${count(c.removed)} removed`;
  }

  /* The name of change `change` ({ path, added, removed }): `o.whole` when it is drawn as a whole file's text,
     `o.isNew` when that is a file known to be new, `o.stopped` and `o.notApplied` what became of its call. */
  function nameOf(change, o = {}) {
    const name = fileName(change && change.path);
    const before = o.stopped ? 'Stopped: ' : o.notApplied ? 'Not applied: ' : '';
    return `${before}${o.whole ? `${o.isNew ? 'New file' : 'Text of'} ${name}` : `Diff of ${name}: ${counts(change)}`}`;
  }

  const INTERRUPTED = /^\[Request interrupted by user/;
  /* What became of call `item` ({ state, outcome, result }), for its change's name: stopped when the user stopped it or
     its turn ended while it ran, not applied when it ended in any other error or was declined. */
  function callEnd(item) {
    const it = item && typeof item === 'object' ? item : {};
    const ended = it.state === 'error' || it.state === 'aborted';
    const stopped = it.state === 'aborted' || it.outcome === 'interrupted' || (ended && INTERRUPTED.test(String(it.result || '').trim()));
    return { stopped, notApplied: !stopped && (it.state === 'error' || it.outcome === 'declined') };
  }

  /* Element `node` a group named `words` for a screen reader, or neither once `words` is ''. */
  function nameGroup(node, words) {
    if (!node || typeof node.setAttribute !== 'function') return;
    if (!words) {
      if (node.getAttribute('role') === 'group') node.removeAttribute('role');
      node.removeAttribute('aria-label');
      return;
    }
    if (node.getAttribute('role') !== 'group') node.setAttribute('role', 'group');
    if (node.getAttribute('aria-label') !== words) node.setAttribute('aria-label', words);
  }

  /* Whether `change` is drawn as a whole file's text by `wf` (window.ClaudeWholeFile), worked out once a change. */
  const wholes = new WeakMap();
  function isWhole(wf, change) {
    if (!wf || !change || typeof change !== 'object') return false;
    if (!wholes.has(change)) wholes.set(change, !!wf.wholeFile(change));
    return wholes.get(change);
  }

  /* A call's row: its box `box` named for change `change` of call `item`, which is a Claude Code call when `o.claude`;
     `o.wf` is window.ClaudeWholeFile. Not named without a change. */
  function nameRow(box, change, item, o = {}) {
    if (!change) { nameGroup(box, ''); return; }
    const end = callEnd(item);
    /* A whole text whose lines are not added, a file's text shown in place of its lines changed, is never new. */
    const added = Array.isArray(change.rows) && !!change.rows[0] && change.rows[0].k === '+';
    const done = !!o.claude && !!item && item.state === 'done' && !end.stopped && !end.notApplied && added;
    nameGroup(box, nameOf(change, { ...end, whole: isWhole(o.wf, change), isNew: done }));
  }

  /* A request card: its box `box` the group CARD, and the lines drawn in it (.diff-rows, drawChange's) named for change
     `change`; `o.isNew` when the request's texts say there is no file there now, `o.notApplied` when Claude's change is
     not what Yes makes. Neither named without a change. */
  function nameCard(box, change, o = {}) {
    nameGroup(box, change ? CARD : '');
    const list = box && box.children ? [...box.children].find((c) => /\bdiff-rows\b/.test(String(c.className || ''))) : null;
    nameGroup(list, change ? nameOf(change, { whole: isWhole(o.wf, change), isNew: !!o.isNew, notApplied: !!o.notApplied }) : '');
  }

  return { CARD, fileName, counts, nameOf, callEnd, nameGroup, isWhole, nameRow, nameCard };
}));
