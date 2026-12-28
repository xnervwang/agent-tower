// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What an OpenCode page decides for the "Implement this plan?" question, which a Codex page asks once a turn in plan
 * mode has proposed a plan (codex-turn.js implementTarget). OpenCode writes its plan as the reply of a turn run in its
 * plan mode, so the question is about such a turn: the last one after your last message, run in plan mode (its figures'
 * `mode`, which the OpenCode engine names live and replayed), ended normally (reason endTurn) and with words of the
 * agent's. It is asked once, while the conversation is idle and still in plan mode. Its key is the OpenCode message of
 * the turn's last words (`replyId`), which stays the same when a page is drawn again from the conversation's records,
 * so that a question answered stays answered. Logic only, no DOM: the tests require it, and the page loads it as
 * window.OpenCodePlan before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenCodePlan = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const PLAN = 'plan';
  const MODE_OPTION = 'mode';

  /* The conversation's mode among its options ({ id: 'mode', value }), '' when OpenCode offers none. */
  function modeOf(options) {
    const o = (Array.isArray(options) ? options : []).find((x) => x && x.id === MODE_OPTION);
    return o && typeof o.value === 'string' ? o.value : '';
  }

  /*
   * The key of the turn to ask Implement this plan? about, '' for none. `rows` are the log's last rows in order
   * ({ kind, turn, reason, mode, replyId, text, hidden }), from your last message on as the page gives them (that
   * message first), of which only those after your last message count; `idle` whether the conversation is idle, `mode`
   * its mode now (modeOf), `answered` a Set of the keys answered already.
   */
  function implementTarget(rows, { idle = false, mode = '', answered = null } = {}) {
    if (!idle || mode !== PLAN) return '';
    const all = Array.isArray(rows) ? rows.filter(Boolean) : [];
    let from = 0;
    for (let i = all.length - 1; i >= 0; i--) if (all[i].kind === 'user') { from = i + 1; break; }
    const list = all.slice(from);
    let end = null;
    for (let i = list.length - 1; i >= 0 && !end; i--) if (list[i].kind === 'figures') end = list[i];
    if (!end || end.mode !== PLAN || end.reason !== 'endTurn' || !end.turn) return '';
    const said = list.filter((r) => r.kind === 'text' && r.turn === end.turn && r.hidden !== true && String(r.text || '').trim());
    if (!said.length) return '';
    const last = said[said.length - 1];
    const key = typeof last.replyId === 'string' && last.replyId ? last.replyId : `turn:${end.turn}`;
    return answered && typeof answered.has === 'function' && answered.has(key) ? '' : key;
  }

  return { PLAN, MODE_OPTION, modeOf, implementTarget };
}));
