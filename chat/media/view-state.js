// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a chat page's saved state that are about its conversation: the list of the user's messages left open
 * (outline), the subagent filter (hideSubagents, subagentView), the folded permission requests (foldedRequests), the
 * bookmarks, and the plans Implement this plan? was answered for (planAnswered). A tab shows one conversation, but the
 * sidebar shows one at a time in one webview view, and VS Code keeps one saved state for the view, whichever
 * conversation it shows. So each conversation's parts are kept under its id (`views`), and a page reads and writes only
 * those of its own conversation, the one its body names (media/chat.js), as its draft is kept with the conversation it is
 * for. A state saved before the parts were kept this way is the page's own, as a tab's restored after a reload. At most
 * MAX conversations are kept, the ones saved last.
 *
 * The page loads this file as window.ViewState before chat.js. own(state, id) is what the saved state holds for
 * conversation `id`, an object with some of KEYS; put(state, id, patch) is the state to save with `patch`, some of
 * KEYS, saved for conversation `id`, the rest of the state as it was.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ViewState = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const KEYS = Object.freeze(['outline', 'hideSubagents', 'subagentView', 'foldedRequests', 'bookmarks', 'planAnswered']);
  const MAX = 20;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  function parts(o) {
    const out = {};
    if (isObject(o)) for (const k of KEYS) if (has(o, k)) out[k] = o[k];
    return out;
  }

  function own(state, id) {
    const s = isObject(state) ? state : {};
    if (!isObject(s.views)) return parts(s);
    const key = String(id || '');
    return has(s.views, key) ? parts(s.views[key]) : {};
  }

  function put(state, id, patch) {
    const s = isObject(state) ? { ...state } : {};
    const key = String(id || '');
    const views = isObject(s.views) ? { ...s.views } : {};
    const was = isObject(s.views) ? (has(views, key) ? parts(views[key]) : {}) : parts(s);
    for (const k of KEYS) delete s[k];
    /* The conversation saved last goes last, so that the first ones are the ones to drop. */
    delete views[key];
    views[key] = { ...was, ...parts(patch) };
    const ids = Object.keys(views);
    for (const old of ids.slice(0, Math.max(0, ids.length - MAX))) delete views[old];
    s.views = views;
    return s;
  }

  return { own, put, KEYS, MAX };
}));
