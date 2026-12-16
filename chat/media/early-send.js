// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message sent before the chat page has heard from the host goes once it has.
 *
 * The host answers the page's ready with the page's state (src/ui/chat-panel.js sendReset), and in it the slash
 * commands it carries out for the page ('commands'), what the conversation can do ('caps') and how the message box
 * sends ('composer'). Before all three have come, Enter in the box, or a click on the send button, would send with
 * what the page had then: a command of the host's such as /tasks would go to the agent as a message, and Enter would
 * send where the user has Ctrl+Enter send. So the page keeps the first Enter or click until they have come, together
 * with the one pressed before its scripts ran (src/ui/early-keys.js), and then does it as it was pressed: the Enter
 * goes to the box again as the same key, after the command menu has caught up with the words, and the click submits
 * the box's form. The box keeps its words meanwhile, and one pressed for words the box no longer holds by then is
 * dropped. Shift+Enter and keys an input method takes are the box's at any time.
 *
 * media/chat.js loads this as window.EarlySend and makes one with create({ win, input, form, update, keeper }) once its
 * own keys are in place, `update` bringing its command menu up to date with the box; it tells hear(type) the type of
 * each message from the host, after its own listener has taken the message.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EarlySend = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The host's messages a page waits for before it sends. */
  const NEEDS = Object.freeze(['commands', 'caps', 'composer']);

  /* Whether keydown `e` is one a page that has not heard from the host keeps: Enter without Shift, not one an input
     method takes. */
  const keeps = (e) => !!e && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229;

  /* A press as early-keys.js keeps one: { key: 'Enter', ctrlKey, metaKey, altKey, text, at } or { button: true, text };
     null for anything else. */
  function pressOf(p) {
    if (!p || typeof p !== 'object' || typeof p.text !== 'string') return null;
    if (p.button === true) return { button: true, text: p.text };
    if (p.key !== 'Enter') return null;
    return { key: 'Enter', ctrlKey: p.ctrlKey === true, metaKey: p.metaKey === true, altKey: p.altKey === true, text: p.text,
      at: Number.isInteger(p.at) ? p.at : -1 };
  }

  /*
   * Does press `p` again on the page of window `win`: 'gone' when box `input` no longer holds the words it held then,
   * 'click' for the send button (form `form` is submitted), 'key' for an Enter the page took, and 'line' for one it
   * left to the box, which then gets the new line the key would have put at the caret.
   */
  function again(p, { win, input, form, update }) {
    if (!p || String(input.value) !== p.text) return 'gone';
    if (p.button) {
      form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
      return 'click';
    }
    try { if (typeof update === 'function') update(); } catch (_) { /* the menu as it was */ }
    const key = new win.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', ctrlKey: p.ctrlKey, metaKey: p.metaKey, altKey: p.altKey, bubbles: true, cancelable: true });
    input.dispatchEvent(key);
    if (key.defaultPrevented) return 'key';
    const at = p.at >= 0 && p.at <= input.value.length ? p.at : input.value.length;
    input.setRangeText('\n', at, at, 'end');
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    return 'line';
  }

  /*
   * The page's keeping of a press until it has heard from the host: { open(), hear(type), kept() }. `keeper` is
   * window.ChatEarlyKeys, whose press is taken at once. `done(what)` is told what again() did once the press is done.
   */
  function create({ win, input, form, update, keeper = null, needs = NEEDS, done = () => {} } = {}) {
    const missing = new Set(needs);
    let pressed = null;
    try { pressed = keeper && typeof keeper.take === 'function' ? pressOf(keeper.take()) : null; } catch (_) { pressed = null; }
    const open = () => missing.size === 0;
    const onKey = (e) => {
      if (open() || !e || e.target !== input || !keeps(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!pressed) pressed = pressOf({ key: 'Enter', ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, text: String(input.value), at: input.selectionStart });
    };
    const onSubmit = (e) => {
      if (open() || !e || e.target !== form) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!pressed) pressed = { button: true, text: String(input.value) };
    };
    win.addEventListener('keydown', onKey, true);
    win.addEventListener('submit', onSubmit, true);
    return {
      open,
      /* What is kept, or null. */
      kept: () => pressed,
      hear(type) {
        if (!missing.delete(type) || missing.size) return;
        win.removeEventListener('keydown', onKey, true);
        win.removeEventListener('submit', onSubmit, true);
        const p = pressed;
        pressed = null;
        if (p) done(again(p, { win, input, form, update }));
      },
    };
  }

  return { create, keeps, pressOf, again, NEEDS };
}));
