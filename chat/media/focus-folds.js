// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's folds as the Claude Code panel makes them, for a page that folds a turn's thinking with its calls: every
 * step between two rows Focus view keeps (a reply's words, your message, a request still waiting) is one fold, its
 * thoughts among its calls, with one row for it all. The page loads it as window.FocusFolds after focus-view.js and
 * before chat.js; the tests require it. A page that does not use it keeps media/focus-view.js's rows for its runs of
 * calls alone, a thought with words in a row of its own.
 *
 *   folded(items, hidden)  the ids Focus view hides (chat.js focusHidden's set) and every thought besides, but for a
 *                          narration and a thought that came with the model's words
 *   lines(items, hidden, opts)
 *                          the folds, by the id of each one's first row, in the shape of chat.js focusLines' runs and
 *                          with a fold's own counts (lines below)
 *   title(fold)            the fold's name where it has no call, as the panel writes it (titleOf below)
 *   words(calls, fold, opts)
 *                          the row's words, in the shape of media/focus-view.js lineWords
 *   stampOf(fold, itemOf, live, opts)
 *                          the one time line the row has for the whole fold: { at, end, item }
 *   toggled(fold, expanded, sub)
 *                          what a click that opens or folds the row records, by the panel's event's fields
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FocusFolds = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const FV = typeof module === 'object' && module.exports ? require('./focus-view.js') : root.FocusView;
  const plural = (n, one) => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  /*
   * The name of fold `f`, as the Claude Code panel writes its folded row: with calls "N tool calls", and " · N failed"
   * when some failed; with nothing but thinking "Thinking…" while it thinks, then "Thought for Ns", at least a second,
   * once how long it thought is known, and "Thought" otherwise; anything else "N hidden steps", at least one.
   * `f` has the panel's fields: toolCallCount, errorCount, thinkingOnly, thinkingStreaming, thinkingMillis (null when
   * not known) and hiddenRenderableCount.
   */
  function titleOf(f) {
    if (f.toolCallCount > 0) {
      const n = plural(f.toolCallCount, 'tool call');
      return f.errorCount > 0 ? `${n} \u00b7 ${f.errorCount.toLocaleString('en-US')} failed` : n;
    }
    if (f.thinkingOnly) {
      if (f.thinkingStreaming) return 'Thinking\u2026';
      return f.thinkingMillis !== null ? `Thought for ${Math.max(1, Math.round(f.thinkingMillis / 1000))}s` : 'Thought';
    }
    return plural(Math.max(f.hiddenRenderableCount, 1), 'hidden step');
  }

  /* `hidden` with every thought of `items` in it: a fold takes each thought into the steps between two kept rows, the
     words of one too, but for a narration (Claude Code's `narration`, the model's words to the user between its steps),
     which the panel keeps out of its folds, and a thought that came in one message with the model's words (Claude
     Code's `besideWords`), as the panel keeps a message that holds words whole, its thinking with them: a row kept, it
     ends the fold before it. Focus view hides such a thought where it hides one with no words (chat.js focusHidden). */
  function folded(items, hidden) {
    if (!hidden) return hidden;
    const out = new Set(hidden);
    for (const it of items || []) if (it && it.kind === 'reasoning' && it.narration !== true && it.besideWords !== true) out.add(it.id);
    return out;
  }

  /* Whether hidden row `it`, neither a call nor a thought, is a notice: a line of the program's or of Agent Tower's
     (a background task that ended, a turn the agent began itself, a limit it reached), a hook's feedback, or a message
     another conversation or a subagent sent the agent, which a fold takes in with nothing to open for. The other rows
     (the problems an edit brought, a rewind of the code, a request or form answered, a subagent's card with no call)
     are steps to open and read. */
  const noticeRow = (it) => it.kind === 'notice' || it.kind === 'aside' || it.kind === 'user';

  /*
   * The folds of `items`, `hidden` the ids Focus view hides with the thoughts in it (folded). A fold is the rows of a
   * turn that Focus view hides with none it keeps between them; a row the page never shows (a hidden row, a quiet reply,
   * a quiet turn's work, the figures) neither ends a fold nor is in one, and the todo list Focus view keeps stays out of
   * it, as in chat.js focusLines. Each fold has focusLines' fields (before, last, rows, turn, ids, calls, running,
   * failed, latest, until) and:
   *   steps          how many rows it holds, the panel's count of hidden steps;
   *   thoughts       the ids of its thoughts;
   *   thinkingMillis how long they thought in all, from opts.thoughtMs(item) (a number, or null when not known), or
   *                  null when none says;
   *   thinkingOnly   whether it holds thoughts and nothing else;
   *   opens          how many of its rows are neither a call, a thought nor a notice (noticeRow), steps to open;
   *   progress       'live' while its turn is the one in progress (opts.busy, the turn of the last row with one),
   *                  'provisionallySettled' while that turn has no call running and a message of yours has come
   *                  after it, else 'settled', as the panel keeps a fold's progress.
   * A fold with neither a call of its own, a thought nor a step to open gets no row: notices alone fold away unseen, as
   * they mostly come just before your message, which a row would sit on. One with a step to open has the panel's row,
   * "N hidden steps".
   */
  function lines(items, hidden, opts = {}) {
    const out = new Map();
    if (!hidden) return out;
    const ms = typeof opts.thoughtMs === 'function' ? opts.thoughtMs : (it) => num(it.durationMs);
    let busy = null;
    if (opts.busy === true) for (let i = (items || []).length - 1; i >= 0; i--) { const it = items[i]; if (it && !it.subagent && it.turn != null) { busy = it.turn; break; } }
    let line = null;
    let yours = false;
    const ofBusy = [];
    for (const it of items || []) {
      if (!it || it.hidden === true || it.quiet === true || it.quietTurn === true || it.kind === 'figures') continue;
      /* The todo list Focus view keeps (chat.js focusKept), a TodoWrite or a todowrite, stays after the fold it is in. */
      if (it.kind === 'tool' && /^todo_?write$/i.test(String(it.name || '')) && !hidden.has(it.id)) continue;
      if (!hidden.has(it.id)) {
        if (line && line.turn === it.turn && Number(it.at) > 0) line.until = Number(it.at);
        if (it.kind === 'user' && ofBusy.length) yours = true;
        line = null;
        continue;
      }
      if (it.turn == null) continue;
      if (!line || line.turn !== it.turn) {
        line = { before: it.id, last: it.id, rows: [], turn: it.turn, ids: [], calls: 0, running: 0, failed: 0, latest: null,
          steps: 0, thoughts: [], thinkingMillis: null, thinkingOnly: false, other: 0, opens: 0, progress: 'settled' };
        out.set(it.id, line);
        if (busy != null && it.turn === busy) ofBusy.push(line);
      }
      line.last = it.id;
      line.rows.push(it.id);
      line.steps += 1;
      if (it.kind === 'reasoning') {
        line.thoughts.push(it.id);
        const m = num(ms(it));
        if (m !== null) line.thinkingMillis = (line.thinkingMillis || 0) + m;
        continue;
      }
      if (it.kind !== 'tool') { line.other += 1; if (!noticeRow(it)) line.opens += 1; continue; }
      if (it.subagent) continue;
      line.ids.push(it.id);
      line.calls += 1;
      if (it.state === 'running') line.running += 1;
      if (it.state === 'error') line.failed += 1;
      if (!line.latest || it.state === 'running' || line.latest.state !== 'running') line.latest = it;
    }
    const pending = ofBusy.some((l) => l.running > 0);
    for (const [key, run] of out) {
      if (!run.calls && !run.thoughts.length && !run.opens) { out.delete(key); continue; }
      run.thinkingOnly = !run.calls && !run.other;
      if (ofBusy.includes(run)) run.progress = !pending && yours ? 'provisionallySettled' : 'live';
    }
    return out;
  }

  /*
   * Fold `fold`'s row words, `calls` its own calls as they are now, in the shape of media/focus-view.js lineWords. With
   * calls (or `opts.sub`, the calls of the subagents they started) they are lineWords', but for what the calls did
   * ("Read 2 files, ran a command"), which the row says only once the fold has settled or a row of its turn came after
   * it, the panel writing "N tool calls" before; "Thinking…" only while the fold is live. Without, its name (titleOf),
   * "Thinking…" while the model thinks on it (`opts.thinking`); `dot` false for a fold of thinking alone that is done,
   * which the panel draws with no dot.
   */
  function words(calls, fold, opts = {}) {
    const f = fold || {};
    const live = f.progress === 'live';
    const sub = Array.isArray(opts.sub) ? opts.sub.filter(Boolean) : [];
    if ((calls || []).filter(Boolean).length || sub.length) {
      const w = FV.lineWords(calls, { ...opts, thinking: live && opts.thinking === true, says: f.progress === 'settled' || f.until != null });
      return { ...w, dot: true };
    }
    const streaming = live && opts.thinking === true;
    const t = titleOf({ toolCallCount: 0, errorCount: 0, thinkingOnly: !!f.thinkingOnly, thinkingStreaming: streaming,
      thinkingMillis: f.thinkingMillis == null ? null : f.thinkingMillis, hiddenRenderableCount: f.steps || 0 });
    return { live: streaming ? 'Thinking\u2026' : '', rest: '', words: null, lines: null, states: [], count: t, state: streaming ? 'running' : 'done',
      waiting: false, goesOn: false, collapse: `Collapse ${t}`, text: t, dot: !(f.thinkingOnly && !streaming) };
  }

  /*
   * The one time line of fold `fold`'s row, `itemOf(id)` giving a row's item: { at, end, item }, `at` the time its first
   * step started, `end` the time its last ended once the fold is not `live` (else null: the row then has the time and
   * the delay after your message, as a step still running does, and a span once it has ended), and `item` the newest
   * of its steps that has figures (a call's callFigures, a thought's rowModel), whose figures the line has; null when
   * none of its steps has a time. A thought ends as long after it started as it thought by `opts.thoughtMs(item)`, the
   * measure lines() gives the fold's thinkingMillis by (its durationMs without one), and where it started when that is
   * not known.
   */
  function stampOf(fold, itemOf, live, opts = {}) {
    if (!fold || typeof itemOf !== 'function') return null;
    const ms = typeof opts.thoughtMs === 'function' ? opts.thoughtMs : (it) => num(it.durationMs);
    const steps = (fold.rows || []).map((id) => itemOf(id)).filter((it) => it && !it.subagent);
    const timed = steps.filter((it) => Number(it.at) > 0);
    if (!timed.length) return null;
    const at = Math.min(...timed.map((it) => Number(it.at)));
    const ends = timed.map((it) => (it.kind === 'reasoning' ? Number(it.at) + (num(ms(it)) || 0) : Math.max(Number(it.at), Number(it.doneAt) || 0)));
    const open = live || steps.some((it) => it.kind === 'tool' && it.state === 'running');
    const item = [...steps].reverse().find((it) => String((it.kind === 'tool' ? it.callFigures : it.rowModel) || '')) || null;
    return { at, end: open ? null : Math.max(...ends), item };
  }

  /* What a click on fold `fold`'s row records, as the panel logs focus_fold_toggled: whether it opened it, how many calls
     it has, its own and its subagents' (`sub`), how many steps and how many calls failed. */
  function toggled(fold, expanded, sub) {
    const f = fold || {};
    const subs = Array.isArray(sub) ? sub.filter(Boolean) : [];
    return { event: 'focus_fold_toggled', expanded: expanded === true, tool_call_count: (f.calls || 0) + subs.length,
      hidden_step_count: (f.steps || 0) + subs.length, error_count: (f.failed || 0) + subs.filter((it) => it.state === 'error').length };
  }

  return { titleOf, title: titleOf, folded, lines, words, stampOf, toggled };
}));
