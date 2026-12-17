// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls an open request's card on a Claude Code or OpenCode page, as the Claude Code panel's new
 * look groups its card over the message box (media/chat.js):
 *
 * - The card is a group named for what it waits for: "Waiting for your review" for a plan, "Waiting for your answer"
 *   for a question, "Waiting for permission" for any other request. Answered, or in the message box's place, it is no
 *   group.
 * - On a request's card, what the request is about is a group inside it, "Details of the request": the words of its
 *   title and everything from there to its answers (what it would run, its boxes, its description, its file, its change
 *   and its lines). The button that folds the card comes before that group; why it asks, the answers and the line of
 *   keys come after it. A question's card has no such group.
 *
 * The page lays the card's parts out as its own children (chat.css, claude-look.css, claude-command-cap.css), so they
 * stay where they are: the group is an empty element right after the title that takes them in for a screen reader
 * (aria-owns, each part given an id the first time), and draws nothing (claude-card-groups.css). The tests require this
 * file; the page loads it as window.ClaudeCardGroups before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCardGroups = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WAITING = Object.freeze({ permission: 'Waiting for permission', plan: 'Waiting for your review', question: 'Waiting for your answer' });
  const DETAILS = 'Details of the request';
  /* The class of the details group, and the start of the ids given to the parts it takes in. */
  const CLASS = 'perm-details';
  const PREFIX = 'perm-part-';
  let seq = 0;

  /* Element `node` a group named `words` for a screen reader, or neither once `words` is ''. */
  function nameGroup(node, words) {
    if (!node || typeof node.setAttribute !== 'function') return;
    if (words) {
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', words);
    } else {
      node.removeAttribute('role');
      node.removeAttribute('aria-label');
    }
  }

  /* The name of an open card: `kind` is 'plan', 'question' or anything else for a request. */
  function waitingFor(kind) {
    return WAITING[kind] || WAITING.permission;
  }

  /* The id of element `node`, given one the first time. */
  function idOf(node) {
    if (!node.id) { seq += 1; node.id = `${PREFIX}${seq}`; }
    return node.id;
  }

  /* The parts of card `card` the details group takes in, in their order: the children of its title `heading` but the
     fold button `fold`, then each child of the card after the title up to its answers `end`, but the group itself and
     the parts in `out` (why it asks). */
  function detailsOf(card, { heading, fold, end, group, out = [] } = {}) {
    const parts = heading ? [...heading.children].filter((c) => c !== fold) : [];
    let started = !heading;
    for (const c of card ? [...card.children] : []) {
      if (c === end) break;
      if (c === heading) { started = true; continue; }
      if (started && c !== group && !out.includes(c)) parts.push(c);
    }
    return parts;
  }

  /* Request card `entry` ({ el, heading, fold, actions, reason }): while it waits (`o.pending`) a group named for what
     it waits for, a plan's review when `o.plan`, with the details group right after its title taking its details in;
     in the message box's place (`o.inBoxPlace`, claude-card-states.js) only the details group, as the panel's card
     there is no group of its own. Answered, neither. */
  function paintRequest(entry, o = {}) {
    const card = entry && entry.el;
    if (!card || !entry.heading) return;
    const pending = !!o.pending;
    nameGroup(card, pending && !o.inBoxPlace ? waitingFor(o.plan ? 'plan' : 'permission') : '');
    let group = entry.detailsGroup;
    if (!group) {
      if (!pending) return;
      const doc = o.doc || card.ownerDocument;
      group = doc.createElement('div');
      group.className = CLASS;
      entry.detailsGroup = group;
    }
    if (!pending) {
      nameGroup(group, '');
      group.removeAttribute('aria-owns');
      group.hidden = true;
      return;
    }
    if (group.parentNode !== card || group.previousElementSibling !== entry.heading) entry.heading.after(group);
    group.hidden = false;
    nameGroup(group, DETAILS);
    const parts = detailsOf(card, { heading: entry.heading, fold: entry.fold, end: entry.actions, group, out: [entry.reason] });
    group.setAttribute('aria-owns', parts.map(idOf).join(' '));
  }

  /* Question card `entry` ({ el }): the group "Waiting for your answer" while it waits (`o.pending`), no group once it
     is answered. */
  function paintQuestion(entry, o = {}) {
    nameGroup(entry && entry.el, o.pending ? WAITING.question : '');
  }

  return { WAITING, DETAILS, CLASS, PREFIX, nameGroup, waitingFor, detailsOf, paintRequest, paintQuestion };
}));
