// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Up and Down go through on a Claude Code or an OpenCode page: the conversation's own messages, and before them the
 * messages typed in other conversations of the same kind (src/host/prompt-recall.js), as the claude and opencode
 * programs' terminal UIs go on to the prompts of their other sessions once those of the session have been gone through.
 * One the conversation has of its own is not listed twice, and a slash command the page does not have is left out.
 *
 *   slashName(text)              the command a text starts with ("/name …"), '' for other text
 *   history(own, others, known)  the texts, oldest first: `others` (oldest first) without those in `own` and without
 *                                the slash commands `known(name)` does not take, then `own`
 *   create({ post, later })      the list the host gives: list() (null until it has come), ask(then) posts
 *                                'promptHistory' { seq } and runs `then` once the list has come, or once ASK_MS have
 *                                gone by without it (the list is then empty until it comes), and take(m) takes a
 *                                'promptHistory' message: true when `m` is one
 *
 * No DOM of its own, so the tests can require it. The pages load it as window.PromptRecall.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PromptRecall = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const MAX = 100;
  const MAX_TEXT = 20000;
  const ASK_MS = 3000;

  function slashName(text) {
    const m = /^\/([^\s/]+)/.exec(String(text == null ? '' : text));
    return m ? m[1] : '';
  }

  function history(own, others, known) {
    const mine = (Array.isArray(own) ? own : []).filter((t) => typeof t === 'string');
    const has = new Set(mine);
    const fits = (Array.isArray(others) ? others : []).filter((t) => typeof t === 'string' && t.trim() && !has.has(t)
      && (!slashName(t) || (typeof known === 'function' && known(slashName(t)) === true)));
    return [...fits.slice(-MAX), ...mine];
  }

  function create({ post, later = (fn, ms) => setTimeout(fn, ms) } = {}) {
    let texts = null;
    let seq = 0;
    let asked = false;
    let waiting = [];
    const settle = () => {
      const w = waiting;
      waiting = [];
      for (const f of w) { try { f(texts || []); } catch (_) { /* the next waiter still runs */ } }
    };
    return {
      list: () => texts,
      ask(then) {
        if (texts) { if (typeof then === 'function') then(texts); return; }
        if (typeof then === 'function') waiting.push(then);
        if (asked) return;
        asked = true;
        seq += 1;
        const mine = seq;
        if (typeof post === 'function') post({ type: 'promptHistory', seq: mine });
        later(() => { if (asked && seq === mine && !texts) { asked = false; texts = []; settle(); } }, ASK_MS);
      },
      take(m) {
        if (!m || m.type !== 'promptHistory') return false;
        if (Number(m.seq) !== seq) return true;
        texts = (Array.isArray(m.texts) ? m.texts : []).filter((t) => typeof t === 'string').slice(-MAX).map((t) => t.slice(0, MAX_TEXT));
        asked = false;
        settle();
        return true;
      },
    };
  }

  return { MAX, ASK_MS, slashName, history, create };
}));
