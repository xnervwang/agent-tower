// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode conversation's changes as one button in its page's header, drawn as a Claude Code page draws its own
 * (claude-extras.js; the look is claude-page-head.css's and claude-extras.css's), which opens them in a multi-file diff
 * (src/host/opencode-changes.js). OpenCode counts a conversation's changes in a server started for that alone, so they
 * are read only when the user opens them: the button shows the figures of the last reading, and before any, the Changes
 * mark alone. A turn that ended after that reading leaves the figures in a paler ink, as they may be out of date, until
 * the changes are opened again.
 *
 * The page loads it as window.OpenCodeChanges; chat.js creates it for an OpenCode page only.
 *
 * Messages in:  ocChanges { shown, totals: { count, added, removed } | null, at, stale, reading, note }
 * Messages out: ocChangesReady, ocReview
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenCodeChanges = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
  /* A count on the button: 1.2k from 1,000, 12k from 10,000, as a Claude Code page writes it. */
  const shortCount = (n) => (n >= 1000 ? `${Number((n / 1000).toFixed(n < 1e4 ? 1 : 0))}k` : String(n));
  const LABEL = 'Review changes';
  /* The time of a reading, as the page's clock shows times: "14:05". */
  const clock = (at) => {
    const d = new Date(Number(at) || 0);
    return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  /*
   * The button for state `s` (an ocChanges message): null while it is not shown; otherwise { mark, files, added,
   * removed, label, title, stale, busy }, `mark` true where it shows the Changes mark instead of figures (before the
   * first reading, or one that found no file).
   */
  function buttonOf(s) {
    if (!s || s.shown !== true) return null;
    const busy = s.reading === true;
    const t = s.totals && typeof s.totals === 'object' ? s.totals : null;
    const count = t && Number(t.count) > 0 ? Number(t.count) : 0;
    const when = t ? clock(s.at) : '';
    const note = typeof s.note === 'string' ? s.note.trim().replace(/\.$/, '') : '';
    if (!count) {
      const title = busy ? 'Counting the changes…'
        : !t ? `${LABEL}: OpenCode counts this conversation's changes when you open them.`
          : `${note || 'No changes'}${when ? ` (counted at ${when})` : ''}. Click to count again.`;
      return { mark: true, files: '', added: '', removed: '', label: LABEL, title, stale: false, busy };
    }
    const added = Math.max(0, Number(t.added) || 0);
    const removed = Math.max(0, Number(t.removed) || 0);
    const files = plural(count, 'file');
    const label = [`${LABEL}: ${files}`, added > 0 && `${plural(added, 'line')} added`, removed > 0 && `${plural(removed, 'line')} removed`].filter(Boolean).join(', ');
    const stale = s.stale === true;
    const after = busy ? 'Counting them again…'
      : stale ? `Counted at ${when}, before the latest turn: click to count again.` : `Counted at ${when}.`;
    return { mark: false, files: added === 0 && removed === 0 ? files : '', added: added > 0 ? `+${shortCount(added)}` : '', removed: removed > 0 ? `−${shortCount(removed)}` : '',
      label, title: `${label}. ${after}`, stale, busy };
  }

  /*
   * deps: api (postMessage), el(tag, cls, text), headActs (the header's buttons, else found as #pageHead .page-acts),
   * and for a page with no header the message box's tools and spacer, after which the button goes.
   */
  function create(deps) {
    const { el, api } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    const headActs = deps.headActs || (typeof document !== 'undefined' && typeof document.querySelector === 'function'
      ? document.querySelector('#pageHead .page-acts') : null);
    const btn = el('button', 'cl-review oc-review');
    btn.type = 'button';
    btn.hidden = true;
    btn.addEventListener('click', () => { if (btn.getAttribute('aria-busy') !== 'true') post({ type: 'ocReview' }); });
    if (headActs) headActs.insertBefore(btn, headActs.childNodes[0] || null);
    else if (deps.spacer && deps.spacer.parentNode) deps.spacer.after(btn);
    else if (deps.tools) deps.tools.append(btn);

    function paint(s) {
      const b = buttonOf(s);
      btn.hidden = !b;
      if (!b) return;
      const mark = el('span', 'cl-review-mark');
      mark.setAttribute('aria-hidden', 'true');
      const stats = el('span', 'cl-review-stats');
      if (b.files) stats.append(el('span', 'cl-files', b.files));
      if (b.added) stats.append(el('span', 'n-add', b.added));
      if (b.removed) stats.append(el('span', 'n-del', b.removed));
      btn.replaceChildren(mark, ...(b.mark ? [] : [stats]));
      btn.classList.toggle('oc-unread', b.mark);
      btn.classList.toggle('oc-stale', b.stale);
      btn.setAttribute('aria-busy', b.busy ? 'true' : 'false');
      btn.title = b.title;
      btn.setAttribute('aria-label', b.label);
    }

    post({ type: 'ocChangesReady' });
    return {
      handles: (type) => type === 'ocChanges',
      onMessage(m) { if (m && m.type === 'ocChanges') paint(m); },
      button: btn,
    };
  }

  return { buttonOf, create };
}));
