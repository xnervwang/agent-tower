// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line of a turn whose model call the agent retries, on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look writes its spinner row and the note under it (media/chat.js renderStatus, retry-note.css):
 *
 * - The row names why the call is retried when the program's words say (the retry's `reason`, src/engines/claude
 *   mapper.js retryReason, src/opencode/mapper.js retryReason): "No answer from the server", in the strong ink with its
 *   dots in the warning colour, or "Server overloaded" or "Server error", with its dots in the quiet ink; in place of
 *   the turn's word and how long it has worked, its dots still until 2 seconds after the retry is due. Without a reason
 *   the row is the turn's usual one.
 * - Under it, in small quiet figures lined up with the row's words, "Retrying in 15s · attempt 7 of 15": the time left
 *   while there is any, and "of" the attempts the program allows when it says them and the attempt is not past them.
 *   A retry that names no reason but gives the error's words (`cause`, which OpenCode's engine gives) ends with them,
 *   cut to CAUSE_SHOWN characters.
 * - 2 seconds after the retry is due, a program that does not say when it sends a request (the retry's `hears`) is
 *   taken to have sent it: the row and the note go back to the turn's usual line. One that does say keeps the reason,
 *   its dots moving again, until the retried call answers.
 *
 * The page loads it as window.ChatRetryNote before chat.js; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatRetryNote = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The words for each reason, and whether the row warns of it. */
  const REASONS = Object.freeze({
    noAnswer: Object.freeze({ words: 'No answer from the server', warns: true }),
    overloaded: Object.freeze({ words: 'Server overloaded', warns: false }),
    serverError: Object.freeze({ words: 'Server error', warns: false }),
  });
  /* How long after a retry is due the row takes it to be under way. */
  const UNDER_WAY_MS = 2000;
  /* How many characters of the error's words the note shows; past that they are cut and end with an ellipsis. */
  const CAUSE_SHOWN = 80;

  /* When retry `r` ({ at, waitMs }) is due. */
  const dueAt = (r) => Number(r.at || 0) + Math.max(0, Number(r.waitMs) || 0);

  /* A wait of `ms` as the panel writes it: 15s, 1m 5s, then 1h 20m from an hour on. */
  function waitWords(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`;
    return m ? `${m}m ${s % 60}s` : `${s}s`;
  }

  /* The words of retry `r`'s error on one line, cut to CAUSE_SHOWN characters; '' for a retry that names a reason
     or gives no words. */
  function causeWords(r) {
    if (Object.prototype.hasOwnProperty.call(REASONS, r.reason) || typeof r.cause !== 'string') return '';
    const line = r.cause.replace(/\s+/g, ' ').trim();
    return line.length > CAUSE_SHOWN ? `${line.slice(0, CAUSE_SHOWN - 1).trimEnd()}\u2026` : line;
  }

  /* The note under the row for retry `r` ({ at, waitMs, attempt, maxAttempts, cause }) at `now`. */
  function noteWords(r, now) {
    const left = Math.ceil((dueAt(r) - now) / 1000);
    const n = Number(r.attempt) || 1;
    const most = Number(r.maxAttempts);
    const cause = causeWords(r);
    return `Retrying${left > 0 ? ` in ${waitWords(left * 1000)}` : ''} · attempt ${n}${Number.isFinite(most) && most > 0 && n <= most ? ` of ${most}` : ''}${cause ? ` · ${cause}` : ''}`;
  }

  /* When retry `r` is over: 2 seconds past its time, from a program that does not say when it sends; never (Infinity)
     from one that does, or for no retry. */
  const overAt = (r) => (!r || r.hears === true ? Infinity : dueAt(r) + UNDER_WAY_MS);
  /* Whether retry `r` is over at `now`. */
  const lapsed = (r, now) => now >= overAt(r);

  /* What the row says of retry `r` at `now`: { words, warns, still } (`still` while its dots stand), or null when it
     names no reason. */
  function reasonOf(r, now) {
    const said = r && Object.prototype.hasOwnProperty.call(REASONS, r.reason) ? REASONS[r.reason] : null;
    if (!said || lapsed(r, now)) return null;
    return { words: said.words, warns: said.warns, still: now < dueAt(r) + UNDER_WAY_MS };
  }

  /* Paints line `el` (the page's #status, as chat.js paintWorking left it) for retry `r`, null for none, at `now`: the
     reason, when it names one, in its word's place (.st-word) with its time (.st-time) hidden, and its data-retry
     ('warns' or 'quiet'); data-retry-still while the dots stand; and the note as its last part. */
  function paint(el, r, now) {
    const why = r ? reasonOf(r, now) : null;
    if (why) {
      el.dataset.retry = why.warns ? 'warns' : 'quiet';
      const word = el.querySelector(':scope > .st-word');
      const time = el.querySelector(':scope > .st-time');
      if (word && word.textContent !== why.words) word.textContent = why.words;
      if (time) time.hidden = true;
    } else delete el.dataset.retry;
    el.toggleAttribute('data-retry-still', !!why && why.still);
    let note = el.querySelector(':scope > .st-note');
    if (!r) { if (note) note.remove(); el.removeAttribute('data-retry-note'); return; }
    if (!note) { note = el.ownerDocument.createElement('span'); note.className = 'st-note'; }
    if (note !== el.lastElementChild) el.appendChild(note);
    const words = noteWords(r, now);
    if (note.textContent !== words) note.textContent = words;
    el.setAttribute('data-retry-note', '');
  }

  /* What to tell a screen reader of retry `r` (null for none), given `kept` ({ attempt, reason }, what was told last,
     which it updates): the reason's words and the note as it reads once the retry is due, when a retry begins (after
     none, or at an attempt lower than the last) or its reason changes; '' otherwise, as the panel tells it. */
  function speech(kept, r) {
    if (!r) { kept.attempt = Infinity; kept.reason = ''; return ''; }
    const n = Number(r.attempt) || 1;
    const begins = n < kept.attempt;
    const reason = Object.prototype.hasOwnProperty.call(REASONS, r.reason) ? r.reason : begins ? '' : kept.reason;
    const say = begins || reason !== kept.reason ? `${reason ? `${REASONS[reason].words}. ` : ''}${noteWords(r, dueAt(r))}` : '';
    kept.attempt = n;
    kept.reason = reason;
    return say;
  }

  return { REASONS, UNDER_WAY_MS, CAUSE_SHOWN, waitWords, causeWords, noteWords, overAt, lapsed, reasonOf, paint, speech };
}));
