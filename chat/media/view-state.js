// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a chat page's saved state that are about its conversation: the list of the user's messages left open
 * (outline), the subagent filter (hideSubagents, subagentView), the folded permission requests (foldedRequests), the
 * bookmarks, the plans Implement this plan? was answered for (planAnswered), and the comments on the plans of open plan
 * requests as the panel last gave them (planNotes, which a page loaded again with the window gives back), and the senders
 * of other conversations' messages in the order their marks were given colours (peerOrder). A tab shows one conversation, but the
 * sidebar shows one at a time in one webview view, and VS Code keeps one saved state for the view, whichever
 * conversation it shows. So each conversation's parts are kept under its id (`views`), and a page reads and writes only
 * those of its own conversation, the one its body names (media/chat.js), as its draft is kept with the conversation it is
 * for. A state saved before the parts were kept this way is the page's own, as a tab's restored after a reload. At most
 * MAX conversations are kept, the ones saved last.
 *
 * A Codex page keeps no list of the user's messages open (UNKEPT): Codex's own page has that list only while the page
 * lives, so it is shut each time the page is drawn again, as when the sidebar shows the conversation again or a tab is
 * reloaded. It keeps the place it was read at instead (`reading`: the row read and how far below the log's top, with
 * the start of the row's words), as Codex's page keeps each conversation's place while it shows another: the sidebar
 * shows one at a time, and a conversation it comes back to is shown where it was left. The other agents' pages keep no
 * place.
 *
 * The page loads this file as window.ViewState before chat.js. own(state, id, agent) is what the saved state holds for
 * conversation `id` on a page of `agent` (the page's agent name), an object with some of KEYS; put(state, id, patch,
 * agent) is the state to save with `patch`, some of KEYS, saved for conversation `id`, the rest of the state as it was.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ViewState = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const KEYS = Object.freeze(['outline', 'hideSubagents', 'subagentView', 'foldedRequests', 'bookmarks', 'planAnswered', 'planNotes', 'reading', 'peerOrder']);
  const MAX = 20;
  /* The parts a page of each agent does not keep. */
  const UNKEPT = Object.freeze({ Codex: Object.freeze(['outline']), 'Claude Code': Object.freeze(['reading']), OpenCode: Object.freeze(['reading']) });
  const unkept = (agent) => (Object.prototype.hasOwnProperty.call(UNKEPT, String(agent)) ? UNKEPT[String(agent)] : []);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  function parts(o, agent) {
    const out = {};
    const skip = unkept(agent);
    if (isObject(o)) for (const k of KEYS) if (has(o, k) && !skip.includes(k)) out[k] = o[k];
    return out;
  }

  function own(state, id, agent) {
    const s = isObject(state) ? state : {};
    if (!isObject(s.views)) return parts(s, agent);
    const key = String(id || '');
    return has(s.views, key) ? parts(s.views[key], agent) : {};
  }

  function put(state, id, patch, agent) {
    const s = isObject(state) ? { ...state } : {};
    const key = String(id || '');
    const views = isObject(s.views) ? { ...s.views } : {};
    const was = isObject(s.views) ? (has(views, key) ? parts(views[key], agent) : {}) : parts(s, agent);
    for (const k of KEYS) delete s[k];
    /* The conversation saved last goes last, so that the first ones are the ones to drop. */
    delete views[key];
    views[key] = { ...was, ...parts(patch, agent) };
    const ids = Object.keys(views);
    for (const old of ids.slice(0, Math.max(0, ids.length - MAX))) delete views[old];
    s.views = views;
    return s;
  }

  return { own, put, KEYS, MAX, UNKEPT };
}));
