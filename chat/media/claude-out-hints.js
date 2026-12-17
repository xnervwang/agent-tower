// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two kinds of git message that a command's output on a Claude Code or OpenCode page hides, as the Claude Code panel's
 * new look does (media/chat.js showOutput; claude-out-hints.css):
 *
 *   warnings()      the warnings about line endings a git command that touches files prints first, one for each
 *                   file, more than SPARE of them: they fold into one line over the rest of the output, "5 line ending
 *                   warnings", with Open in editor at its right, the count showing them and then reading Show less
 *                   (paintWarnings). The rest of the output folds as it would on its own.
 *   hints()/fold()  the lines of advice git status prints among its own ("  (use "git add <file>..." to ...)", the
 *                   blank lines between its parts and "no changes added to commit ..."): while its output folds, they
 *                   are left out of the lines shown and counted among the lines under the count (hide). An output with
 *                   SPARE or fewer lines left out once they are, or of a status git is in the middle of (a merge, a
 *                   rebase), shows as it would.
 *   status()        whether an output is such a status, one that folds and has advice among its lines: its tabs are
 *                   then two characters wide, folded or not.
 *
 * Everything but paintWarnings and hide works on text alone, so the tests can require this file; the pages load it as
 * window.ClaudeOutHints before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeOutHints = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* At most SPARE lines of a kind show as they are; git status shows at most STATUS_MOST lines once its advice is left
     out, and STATUS_SHOWN when that is still too many. */
  const SPARE = 3;
  const STATUS_MOST = SPARE + 8;
  const STATUS_SHOWN = 8;

  /* A git command, optionally after one cd or Set-Location, that touches files and so may warn of their line endings.
     */
  const TOUCHES = /^\s*(?:(?:cd|Set-Location) [^;&|\n]+(?:&&|;|\n)\s*)?git (?:--no-pager |-[Cc] \S+ )*(?:add|checkout|commit|diff|reset|restore|stash|status|switch)(?![\w-])/;
  /* A warning about a file's line endings, in git's newer and older words, and the line that may follow one. */
  const TURN = '(?:LF will be replaced by CRLF|CRLF will be replaced by LF)';
  const WARNING = new RegExp(`^warning: (?:in the working copy of '.{1,260}', ${TURN} the next time Git touches it|${TURN} in .{1,260}\\.)$`);
  const KEPT = /^The file will have its original line endings in your working directory\.?$/;

  /* The line-ending warnings at the start of `text`, the output of `command`: { lines, rest, words }, `lines` those
     lines, `rest` the output after them and `words` the count's label, "5 line ending warnings"; null for a command
     that does not touch files or an output that starts with SPARE such lines or fewer. */
  function warnings(command, text) {
    if (!TOUCHES.test(String(command || ''))) return null;
    const lines = String(text == null ? '' : text).split('\n');
    let n = lines.findIndex((l, i) => !WARNING.test(l) && !(i > 0 && KEPT.test(l)));
    if (n === -1) n = lines.length;
    if (n <= SPARE) return null;
    const count = lines.slice(0, n).filter((l) => WARNING.test(l)).length;
    return { lines: lines.slice(0, n), rest: lines.slice(n).join('\n'), words: `${count.toLocaleString('en-US')} line ending warning${count === 1 ? '' : 's'}` };
  }

  /* git status, after a cd or Set-Location at most. */
  const STATUS = /^\s*(?:(?:cd|Set-Location) [^;&|\n]+(?:&&|;|\n)\s*)?git status(?![\w-])/;
  /* A line of git status's own; one of a status in the middle of something, which leaves its advice in; a line of
     advice or a blank one; the advice that ends its output. */
  const OWN = /^(?:On branch |HEAD detached |Not currently on any branch|Your branch |and have \d|No commits yet$|(?:Changes to be committed|Changes not staged for commit|Untracked files|Ignored files):$|\t| {2}\()/;
  const BUSY = /^(?:Unmerged paths:|You (?:have|are) |All conflicts fixed|[\w -]+ in progress)/;
  const ADVICE = /^(?: {2}\(use "git (?:add|checkout|pull|push|reset|restore|rm)\b[^"]*" (?:to|if) [^"]+\))?$/;
  const LAST = /^no(?: changes|thing) added to commit .*\(use "git add"/;

  /* The indexes of the lines of advice among `lines`, what `command` printed: those after the first, until a line that
     is neither git status's own nor advice, and the last advice; none for any other command, or a status in the
     middle of something. */
  function hints(command, lines) {
    const out = new Set();
    if (!STATUS.test(String(command || '')) || lines.some((l) => BUSY.test(l))) return out;
    for (const [i, l] of lines.entries()) {
      const last = LAST.test(l);
      if (i > 0 && (last || ADVICE.test(l))) out.add(i);
      else if (!OWN.test(l)) break;
      if (last) break;
    }
    return out;
  }

  /* The fold of `text`, the output of `command`, with its lines of advice left out: `base` as the page folds a listing
     (ClaudeOutLines.foldOf: { head, hidden, rest, total }), or null for an output that does not fold; base as it is for
     an output with no advice or a fold over the middle. Once the advice is left out the lines shown are those up to the
     last of STATUS_SHOWN lines of git's own when more than STATUS_MOST of them are left, all of them otherwise, and
     `hints` the indexes of the lines of advice among them, which the box holds but does not show; `hidden` counts them
     with those left out under the count. An output left with SPARE lines or fewer out of sight shows whole (null). */
  function fold(command, text, base) {
    if (!base || typeof base.tail === 'string') return base;
    const lines = String(text == null ? '' : text).split('\n');
    const advice = hints(command, lines);
    if (!advice.size) return base;
    const kept = [...lines.keys()].filter((i) => !advice.has(i));
    if (kept.length > STATUS_MOST) kept.length = STATUS_SHOWN;
    if (lines.length - kept.length <= SPARE) return null;
    const upTo = kept[kept.length - 1] + 1;
    const inHead = [...advice].filter((i) => i < upTo);
    return { head: lines.slice(0, upTo).join('\n'), hidden: lines.length - upTo + inHead.length, rest: lines.slice(upTo).join('\n'), total: lines.length, hints: inHead };
  }

  /* Whether `text`, the output of `command`, is a git status with advice that folds (`base`, the page's own fold of it,
     is one under the box). */
  function status(command, text, base) {
    return !!base && typeof base.tail !== 'string' && hints(command, String(text == null ? '' : text).split('\n')).size > 0;
  }

  /* Hides the advice lines of `fold` (from fold()) among the lines the page drew in `pre` (span.out-line, one for each
     line of the fold's head), and shows any it hid before. */
  function hide(pre, fold) {
    if (!pre) return;
    const set = new Set(fold && Array.isArray(fold.hints) ? fold.hints : []);
    [...pre.children].filter((c) => c.classList.contains('out-line')).forEach((line, i) => {
      const on = set.has(i);
      if (line.hidden !== on) line.hidden = on;
      line.classList.toggle('out-hint', on);
    });
  }

  /* The line of `warned` (warnings(), or null for none) over the output in the box of `entry`, made the first time:
     div.out-warn, its count, a button that shows the warnings (pre.out-warn-lines under it) and then reads Show less,
     and Open in editor, which calls `open`. A box with no warnings has neither. */
  function paintWarnings(entry, warned, open) {
    const pre = entry && entry.outPre;
    if (!pre) return;
    let bar = entry.outWarn;
    if (!warned) { if (bar) { bar.hidden = true; entry.outWarnLines.hidden = true; } return; }
    const doc = pre.ownerDocument;
    if (!bar || !bar.isConnected) {
      bar = doc.createElement('div');
      bar.className = 'out-warn';
      const count = doc.createElement('button');
      count.type = 'button';
      count.className = 'out-more';
      const opens = doc.createElement('button');
      opens.type = 'button';
      opens.className = 'out-open';
      opens.textContent = 'Open in editor';
      bar.append(count, opens);
      const lines = doc.createElement('pre');
      lines.className = 'out-warn-lines';
      lines.hidden = true;
      pre.before(bar, lines);
      count.addEventListener('click', (e) => {
        e.stopPropagation();
        entry.outWarnOpen = !entry.outWarnOpen;
        paintWarnings(entry, entry.outWarned, entry.outWarnOpens);
      });
      opens.addEventListener('click', (e) => { e.stopPropagation(); if (typeof entry.outWarnOpens === 'function') entry.outWarnOpens(); });
      entry.outWarn = bar;
      entry.outWarnLines = lines;
    }
    entry.outWarned = warned;
    entry.outWarnOpens = open;
    bar.hidden = false;
    const count = bar.querySelector('.out-more');
    const words = entry.outWarnOpen ? 'Show less' : warned.words;
    if (count.textContent !== words) count.textContent = words;
    count.classList.toggle('out-foot-less', !!entry.outWarnOpen);
    const text = warned.lines.join('\n');
    if (entry.outWarnLines.textContent !== text) entry.outWarnLines.textContent = text;
    entry.outWarnLines.hidden = !entry.outWarnOpen;
  }

  return { warnings, hints, fold, status, hide, paintWarnings, SPARE };
}));
