// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page decides for the controls a Codex conversation has beside its message box, as Codex's own panel
 * has them: the Plan toggle (the conversation's collaborationMode option), the question Implement this plan? once a
 * turn in plan mode has proposed one, the IDE context toggle, and Branch in new chat under a reply. Logic only, no
 * DOM: the tests require it, and the page loads it as window.ChatTurn before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatTurn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const PLAN_OPTION = 'collaborationMode';
  /* Codex's panel's words for the box while plan mode is on. */
  const PLAN_PLACEHOLDER = 'Describe your task to generate a plan...';
  /* The switch's hover, in Codex's words: it shows only while plan mode is on, so a click turns it off. */
  const PLAN_TITLE_ON = 'Turn plan mode off';
  const PLAN_TITLE_OFF = 'Turn plan mode on';
  const IMPLEMENT_QUESTION = 'Implement this plan?';
  const IDE_LABEL = 'IDE context';
  const IDE_TITLE_ON = 'IDE context is on: each message tells Codex the file in front, its selection and the files opened last. Click to turn it off';
  const IDE_TITLE_OFF = 'IDE context is off: messages go without the state of the editor. Click to turn it on';
  const BRANCH_TITLE = 'Branch in new chat: a new conversation with everything up to this reply, in a new tab';
  /* Codex's own page's words for its queue: its rows' buttons as a screen reader names them, and its menu's items. */
  const QUEUE_WORDS = Object.freeze({ label: 'Queued', steer: 'Submit without interrupting the model', remove: 'Delete queued message',
    more: 'Queued message actions', edit: 'Edit message', turnOff: 'Turn off queueing', turnOn: 'Turn on queueing', paused: 'Queue paused because you interrupted', resume: 'Resume',
    moveUp: 'Move up', moveDown: 'Move down', reorder: (position, preview) => `Reorder queued message ${position}: ${preview}`,
    sendAll: 'Send all now', sendAllTitle: 'Send all now, in the order queued, without interrupting the model' });

  /* Codex's own page's words for its goal mode, which the next message sets as the conversation's goal. */
  const GOAL_PLACEHOLDER = 'Describe your goal, define measurable outcomes for best results';
  const GOAL_SENT = 'Sent as goal';

  /* The two ways /review runs, as Codex's own page lists them under Code review: Review uncommitted changes in a
     section with no title, then the section titled Review against a base branch (`section`), whose rows are the
     branches; a page that draws it as a row opens the list of branches from it (`next`). */
  const REVIEW_ROWS = Object.freeze([
    Object.freeze({ id: 'uncommitted', label: 'Review uncommitted changes', text: '/review' }),
    Object.freeze({ id: 'base', label: 'Review against a base branch', next: true, section: true }),
  ]);

  /* Whether a key press sends the message with the other follow-up behaviour (agentTower.chat.codex.followUpQueueMode),
     as Codex's own page has it while a turn runs: Ctrl or Cmd+Enter where Enter sends, Ctrl or Cmd+Shift+Enter where
     Ctrl or Cmd+Enter sends. `running` is whether a turn runs, `queue` whether the conversation has Codex's queue. */
  function reverseKey(e, { ctrlEnter = false, running = false, queue = false } = {}) {
    if (!e || !queue || !running || e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.altKey) return false;
    if (!(e.ctrlKey || e.metaKey)) return false;
    return ctrlEnter ? !!e.shiftKey : !e.shiftKey;
  }

  /* The conversation's plan-mode option ({ id: 'collaborationMode', value, values }) among `options`, or null when its
     agent has none, as an agent without Codex's plan preset. */
  function planOption(options) {
    const o = (Array.isArray(options) ? options : []).find((x) => x && x.id === PLAN_OPTION);
    return o && Array.isArray(o.values) && o.values.some((v) => v && v.value === 'plan') ? o : null;
  }
  const planOn = (options) => { const o = planOption(options); return !!o && o.value === 'plan'; };

  /* The value a click on the Plan toggle sets: plan, or the mode without a plan Codex lists beside it. */
  function planToggleValue(options) {
    const o = planOption(options);
    if (!o) return '';
    if (o.value !== 'plan') return 'plan';
    const other = o.values.find((v) => v && v.value && v.value !== 'plan');
    return other ? other.value : 'default';
  }

  /* The toggle as the page draws it: { shown, on, title, label }. */
  function planToggle(options) {
    const o = planOption(options);
    const on = !!o && o.value === 'plan';
    const named = o && o.values.find((v) => v && v.value === 'plan');
    return { shown: !!o, on, title: on ? PLAN_TITLE_ON : PLAN_TITLE_OFF, label: (named && named.name) || 'Plan' };
  }

  /*
   * The plan to ask Implement this plan? about: the id of the proposed plan (an other row of kind plan, done) that came
   * after your last message, while the conversation is idle and in plan mode and that plan was not answered already
   * (`answered`, a Set of plan ids); '' for none. `rows` are the log's rows in order ({ id, kind, otherKind, state }).
   */
  function implementTarget(rows, { idle = false, plan = false, answered = null } = {}) {
    if (!idle || !plan) return '';
    const list = Array.isArray(rows) ? rows : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (!r) continue;
      if (r.kind === 'user') return '';
      if (r.kind === 'other' && r.otherKind === 'plan') {
        if (r.state !== 'done' || !r.id) return '';
        return answered && typeof answered.has === 'function' && answered.has(r.id) ? '' : r.id;
      }
    }
    return '';
  }

  /*
   * Whether Implement this plan?, now asking about plan `id` (implementTarget), opens the plan beside the conversation,
   * as the Claude Code panel's new look opens a plan it asks you to accept: once for each plan (`opened`, a Set of the
   * plan ids it opened), and only once the page has seen the conversation at work since it loaded (`live`), so that a
   * plan from before the page was loaded, as after a reload, is not opened by itself.
   */
  function opensPlanBeside(id, { live = false, opened = null } = {}) {
    if (!id || live !== true) return false;
    return !(opened && typeof opened.has === 'function' && opened.has(id));
  }

  /* The IDE context toggle under the box: { shown, on, title, label }. `state` is the 'ideContext' message's
     { shown, on }. */
  function ideToggle(state) {
    const shown = !!state && state.shown === true;
    const on = shown && state.on !== false;
    return { shown, on, title: on ? IDE_TITLE_ON : IDE_TITLE_OFF, label: IDE_LABEL };
  }

  /*
   * Where Branch in new chat goes for each reply of a Codex conversation: a Map from the id of a turn's reply (`rows`
   * as page-extras.js replyForks takes them, with `turn`, the reply's turn id) to { turn }, the turn the copy goes
   * through. None while the conversation is not idle, and none for a reply whose turn did not end (`ended`, a Set of
   * turn ids), as Codex's panel leaves the item out while a turn runs or a reply is unfinished.
   */
  function branchTurns(rows, { idle = false, ended = null } = {}) {
    const out = new Map();
    if (!idle) return out;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || !r.id || !r.reply || !r.turn) continue;
      if (ended && typeof ended.has === 'function' && !ended.has(r.turn)) continue;
      out.set(r.id, { turn: r.turn });
    }
    return out;
  }

  return { PLAN_OPTION, PLAN_PLACEHOLDER, IMPLEMENT_QUESTION, IDE_LABEL, BRANCH_TITLE, planOption, planOn, planToggleValue, planToggle,
    implementTarget, opensPlanBeside, ideToggle, branchTurns, QUEUE_WORDS, reverseKey, REVIEW_ROWS, GOAL_PLACEHOLDER, GOAL_SENT };
}));
