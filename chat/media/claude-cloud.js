// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page shows of the calls that reach claude.ai for the user, as Claude Code's own panel shows them:
 * the request of SendToProject, by which the program's /send-to-project posts one message as the user in a Claude
 * Project. Its card asks "Create the Claude Project “<name>” and send this message?" when the project is made first,
 * else "Send this message to the Claude Project “<name>”?", shows the message whole in a box of its own with "Scroll to
 * the end of the message before approving it." under it until the box has been seen to its end, and, for a project made
 * with the folder's GitHub origin, says so. The call's row is named "Send to project".
 *
 * The request reaches the page as any other Claude Code request does (src/engines/claude/mapper.js requestOf()): the
 * call's input is its `detail`, as JSON. An input of any other shape (sendToProjectOf()) leaves the card as it is drawn
 * for any call. The program posts a message Claude drafted only when the allow says that the person read all of it
 * where it was shown; readToEnd(entry) says whether that is so of an open card, which the page sends with its answer
 * (src/engines/claude/cloud.js approvalOf()).
 *
 * chat.js creates it for a Claude Code page (window.ClaudeCloud.create) and calls paint() as it paints a permission
 * request, ownRow() as it names a call's row and readToEnd() as it answers.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCloud = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TOOL = 'SendToProject';
  const ROW_NAME = 'Send to project';
  const FROM = Object.freeze(['typed', 'drafted']);
  const READ_NOTE = 'Scroll to the end of the message before approving it.';
  /* The share of the message's box that has to be in view for it to count as seen, as the panel counts it. */
  const SEEN_RATIO = 0.99;

  const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  /* The message and the project of a SendToProject input, as the panel reads them: { words, from, projectName,
     creates, attachedOrigin }, or null for an input of another shape. */
  function sendToProjectOf(input) {
    if (!plain(input)) return null;
    const { message_from: from, proposal, project_name: projectName } = input;
    if (!FROM.includes(from) || !plain(proposal) || Object.keys(proposal).join() !== 'summary' || typeof projectName !== 'string') return null;
    const words = proposal.summary;
    if (typeof words !== 'string' || !words.trim()) return null;
    const creates = typeof input.project_id !== 'string';
    const origin = input.detected_origin;
    const attachedOrigin = creates && input.attach_git_remote === true && typeof origin === 'string' && origin !== '' ? origin : '';
    return { words, from, projectName, creates, attachedOrigin };
  }

  /* The question of a request `req` of the page's (its `tool` and its input as JSON in `detail`), and what its card
     shows besides: { question, words, originLine, ...sendToProjectOf() }, or null for a request of another call or of
     another shape. */
  function projectAsk(req) {
    const r = plain(req) ? req : {};
    if (r.tool !== TOOL || typeof r.detail !== 'string') return null;
    let input;
    try { input = JSON.parse(r.detail); } catch (_) { return null; }
    const ask = sendToProjectOf(input);
    if (!ask) return null;
    const question = ask.creates ? `Create the Claude Project “${ask.projectName}” and send this message?`
      : `Send this message to the Claude Project “${ask.projectName}”?`;
    const originLine = ask.attachedOrigin
      ? `This folder’s GitHub origin, ${ask.attachedOrigin}, is added as the project’s repository, so its threads start from what’s on GitHub.` : '';
    return { ...ask, question, originLine };
  }

  /* Whether the message's box counts as read to its end, from what is measured of it: the page is visible, the box is
     in view (`ratio` the share of it the page shows, its `top` and `bottom` within the window's `viewHeight`), it has
     room (`clientHeight`) and it is scrolled to its last line. */
  function seenToEnd(m) {
    const x = plain(m) ? m : {};
    const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
    return x.visible === true && n(x.ratio) >= SEEN_RATIO && n(x.top) >= -1 && n(x.bottom) <= n(x.viewHeight) + 1 && n(x.clientHeight) > 0
      && n(x.scrollHeight) - n(x.scrollTop) - n(x.clientHeight) <= 1;
  }

  /* The name a SendToProject call's row starts with, as the panel names it; null for any other call. */
  function ownRow(item) {
    return plain(item) && item.name === TOOL ? { name: ROW_NAME, summary: '' } : null;
  }

  /*
   * deps:
   *   el(tag, cls, text)   makes an element, as chat.js does
   *   doc, win             the page's document and window
   */
  function create({ el, doc = typeof document !== 'undefined' ? document : null, win = typeof window !== 'undefined' ? window : null } = {}) {
    /* Stops watching the box of `entry`'s card. */
    const unwatch = (entry) => {
      const w = entry.projectWatch;
      if (!w) return;
      entry.projectWatch = null;
      for (const off of w) { try { off(); } catch (_) { /* gone */ } }
    };
    /* Looks again at whether the box of `entry`'s card has been seen to its end; once it has, it stays read. */
    const look = (entry) => {
      const box = entry.projectMessage;
      if (!box || entry.projectRead) return;
      const rect = typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : null;
      const viewHeight = win && Number.isFinite(win.innerHeight) ? win.innerHeight : 0;
      const ratio = Number.isFinite(entry.projectRatio) ? entry.projectRatio
        : rect && rect.top >= -1 && rect.bottom <= viewHeight + 1 ? 1 : 0;
      const read = seenToEnd({ visible: !doc || doc.visibilityState === undefined || doc.visibilityState === 'visible', ratio,
        top: rect ? rect.top : NaN, bottom: rect ? rect.bottom : NaN, viewHeight, clientHeight: box.clientHeight, scrollHeight: box.scrollHeight, scrollTop: box.scrollTop });
      box.tabIndex = box.scrollHeight > box.clientHeight ? 0 : -1;
      if (!read) return;
      entry.projectRead = true;
      if (entry.projectNote) entry.projectNote.hidden = true;
      unwatch(entry);
    };
    /* Watches the box as the panel does: as it scrolls, changes size, comes into view or the page is shown again. */
    const watch = (entry) => {
      const box = entry.projectMessage;
      const offs = [];
      const again = () => look(entry);
      const on = (target, type) => {
        if (!target || typeof target.addEventListener !== 'function') return;
        target.addEventListener(type, again);
        offs.push(() => target.removeEventListener(type, again));
      };
      on(box, 'scroll');
      on(win, 'resize');
      on(doc, 'visibilitychange');
      const RO = win && win.ResizeObserver;
      if (typeof RO === 'function') { const ro = new RO(again); ro.observe(box); offs.push(() => ro.disconnect()); }
      const IO = win && win.IntersectionObserver;
      if (typeof IO === 'function') {
        const io = new IO((seen) => {
          const last = seen && seen.length ? seen[seen.length - 1] : null;
          if (last) entry.projectRatio = last.intersectionRatio;
          again();
        }, { threshold: [SEEN_RATIO, 1] });
        io.observe(box);
        offs.push(() => io.disconnect());
      }
      entry.projectWatch = offs;
    };

    /*
     * Paints what a SendToProject request shows on `entry`'s card under its heading, and sets `lines` (chat.js's lines
     * of the request) to its question in place of the call's input; an answered one keeps the row's name. Returns
     * whether the request is one; for any other the card is left as it is.
     */
    function paint(entry, req, decided, lines) {
      const ask = projectAsk(req);
      if (!ask) {
        if (entry.project) { entry.project.hidden = true; unwatch(entry); }
        return false;
      }
      if (decided) {
        Object.assign(lines, { tool: ROW_NAME });
        if (entry.project) entry.project.hidden = true;
        unwatch(entry);
        return true;
      }
      Object.assign(lines, { label: ask.question, tool: '', summary: '', what: '', desc: '', detail: '', headed: true });
      if (!entry.project) {
        entry.project = el('div', 'cc-project');
        entry.projectMessage = el('blockquote', 'cc-project-message');
        entry.projectMessage.setAttribute('aria-label', 'Message');
        entry.projectNote = el('div', 'perm-desc cc-project-note', READ_NOTE);
        entry.projectOrigin = el('div', 'perm-desc cc-project-origin');
        entry.project.append(entry.projectMessage, entry.projectNote, entry.projectOrigin);
        if (entry.heading && typeof entry.heading.after === 'function') entry.heading.after(entry.project);
      }
      entry.project.hidden = false;
      if (entry.projectWords !== ask.words) {
        entry.projectWords = ask.words;
        entry.projectMessage.textContent = ask.words;
        entry.projectRead = false;
        entry.projectRatio = undefined;
        unwatch(entry);
      }
      entry.projectNote.hidden = !!entry.projectRead;
      entry.projectOrigin.textContent = ask.originLine;
      entry.projectOrigin.hidden = !ask.originLine;
      if (!entry.projectRead && !entry.projectWatch) { watch(entry); look(entry); }
      return true;
    }

    /* Whether the open SendToProject card of `entry` was seen to the end of its message, which its allow says. */
    function readToEnd(entry) {
      return !!(entry && entry.item && !entry.item.decision && entry.projectRead && projectAsk(entry.item.request));
    }

    return { paint, readToEnd, look, ownRow };
  }

  return { TOOL, ROW_NAME, READ_NOTE, SEEN_RATIO, sendToProjectOf, projectAsk, seenToEnd, ownRow, create };
}));
