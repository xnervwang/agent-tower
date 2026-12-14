// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page does with its message box as Codex's own panel does, beside media/codex-composer.js
 * (the host's side is src/host/codex-cmds.js):
 *
 *   focus     the page tells the host when its message box gains or loses the focus, for the context key of Ctrl+N,
 *             which in a Codex tab starts a new Codex conversation in the sidebar while the box has the focus
 *   Enter     agentTower.chat.codex.composerEnterBehavior, as the host sends it ('codexEnter'): `enter`, Enter sends;
 *             `cmdIfMultiline`, Enter sends while the text is one line and makes a new line once it has more, when Ctrl
 *             or Cmd+Enter sends; `cmdAlways`, Ctrl or Cmd+Enter sends. The other follow-up behavior is Ctrl or
 *             Cmd+Enter with `enter`, Ctrl or Cmd+Shift+Enter with the other two
 *   Sleeping  while a turn runs in Persistent mode (the effort `persistent`) and its last item is a sleep Codex has not
 *             woken from, the status line over the box says "Sleeping" and the time left, and the box says that a
 *             message wakes Codex up
 *   place     where the page is, as the host says it ('codexPlace'): body[data-cx-place] is 'tab' or 'sidebar', for
 *             the page's background, which is the editor's in a tab and the side bar's in the sidebar, as on Codex's
 *             own page (codex-chrome.css)
 *
 * The page loads it as window.CodexCmds; chat.js creates it for a Codex page only.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexCmds = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const BEHAVIORS = ['enter', 'cmdIfMultiline', 'cmdAlways'];
  const WAKE_PLACEHOLDER = 'Send a message to wake Codex up';

  /* Whether Enter alone leaves a new line, so that Ctrl or Cmd+Enter sends: `base` is the page's own
     (agentTower.chat.useCtrlEnterToSend) until the host has said the behavior. */
  function sendsWithCtrl(behavior, text, base) {
    if (!BEHAVIORS.includes(behavior)) return !!base;
    if (behavior === 'cmdAlways') return true;
    return behavior === 'cmdIfMultiline' && String(text || '').includes('\n');
  }
  /* Whether the other follow-up behavior is Ctrl or Cmd+Shift+Enter rather than Ctrl or Cmd+Enter. */
  function reverseWithShift(behavior, base) {
    if (!BEHAVIORS.includes(behavior)) return !!base;
    return behavior !== 'enter';
  }
  /* The words of the message box's hover and of the send button for the behavior, or null for the page's own. */
  function sendKeyWords(behavior, mac) {
    const key = `${mac ? 'Cmd' : 'Ctrl'}+Enter`;
    if (behavior === 'cmdIfMultiline') return { hint: `Enter to send one line, ${key} to send several; Shift+Enter for a new line`, button: `Send (Enter; ${key} for several lines)` };
    if (behavior === 'cmdAlways') return { hint: `${key} to send, Enter for a new line`, button: `Send (${key})` };
    if (behavior === 'enter') return { hint: 'Enter to send, Shift+Enter for a new line', button: 'Send (Enter)' };
    return null;
  }

  /* Where the page is, from the host's 'codexPlace': 'sidebar' or else 'tab'. */
  const placeOf = (where) => (where === 'sidebar' ? 'sidebar' : 'tab');

  /* The milliseconds of a sleep item's input, which the view model keeps as JSON text. */
  function durationOf(input) {
    if (input && typeof input === 'object') return Number(input.durationMs) > 0 ? Number(input.durationMs) : 0;
    try { const o = JSON.parse(String(input || '')); return o && Number(o.durationMs) > 0 ? Number(o.durationMs) : 0; } catch (_) { return 0; }
  }
  /*
   * The sleep a Persistent turn waits in: { at, durationMs } of the turn's last item when it is a sleep still running,
   * else null. `entries` are the log's rows in order ({ item }); `busy` whether a turn runs; `effort` the conversation's
   * effort.
   */
  function sleepOf(entries, { busy = false, effort = '' } = {}) {
    if (!busy || effort !== 'persistent') return null;
    const list = Array.isArray(entries) ? entries : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i] && list[i].item;
      if (!it) continue;
      if (it.kind === 'tool' && it.name === 'sleep' && it.state === 'running') return { at: Number(it.at) || 0, durationMs: durationOf(it.input) };
      return null;
    }
    return null;
  }
  /* "Sleeping" and the whole seconds left, as Codex's status says it; `secs(ms)` writes a span of time. */
  function sleepWords(sleep, now, secs) {
    if (!sleep) return '';
    if (!sleep.at || !sleep.durationMs) return 'Sleeping';
    const left = 1000 * Math.ceil((sleep.durationMs - Math.max(0, now - sleep.at)) / 1000);
    return `Sleeping ${secs(Math.max(0, left))}`;
  }

  /*
   * The page's part. deps: api (the VS Code API), form (the message box's form), input (its text area), busy(),
   * effort(), entries(), now(), secs(ms), repaint() to draw the box's placeholder again.
   */
  function create(deps) {
    let behavior = '';
    let sleeping = false;
    const post = (m) => { try { deps.api.postMessage(m); } catch (_) { /* the host is gone */ } };
    let focused = false;
    const tell = (on) => { if (on !== focused) { focused = on; post({ type: 'codexComposerFocus', on }); } };
    const box = deps.form || deps.input;
    if (box && typeof box.addEventListener === 'function') {
      box.addEventListener('focusin', () => tell(true));
      box.addEventListener('focusout', (e) => { if (!e.relatedTarget || !box.contains(e.relatedTarget)) tell(false); });
    }
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') window.addEventListener('blur', () => tell(false));
    const sleepNow = () => sleepOf(deps.entries(), { busy: deps.busy(), effort: deps.effort() });
    post({ type: 'codexCmdsReady' });
    return {
      handles: (type) => type === 'codexEnter' || type === 'codexPlace',
      onMessage(m) {
        if (m && m.type === 'codexEnter') { behavior = BEHAVIORS.includes(m.behavior) ? m.behavior : ''; if (deps.repaint) deps.repaint(); }
        if (m && m.type === 'codexPlace' && typeof document === 'object' && document && document.body) document.body.dataset.cxPlace = placeOf(m.where);
      },
      sendCtrl: (base, text) => sendsWithCtrl(behavior, text, base),
      reverseShift: (base) => reverseWithShift(behavior, base),
      /* The status line's words while Codex sleeps, else ''. A change of whether it sleeps redraws the placeholder. */
      status() {
        const s = sleepNow();
        if (!!s !== sleeping) { sleeping = !!s; if (deps.repaint) deps.repaint(); }
        return sleepWords(s, deps.now(), deps.secs);
      },
      /* Puts the behavior's words on the box and the send button, and the wake-up placeholder while Codex sleeps. */
      placeholder(input, sendBtn, mac) {
        const words = sendKeyWords(behavior, mac);
        if (words && input) input.title = [words.hint, ...String(input.title || '').split('; ').slice(1)].filter(Boolean).join('; ');
        if (words && sendBtn) sendBtn.title = words.button;
        sleeping = !!sleepNow();
        if (sleeping && input) input.placeholder = WAKE_PLACEHOLDER;
      },
    };
  }

  return { create, sendsWithCtrl, reverseWithShift, sendKeyWords, sleepOf, sleepWords, durationOf, placeOf, BEHAVIORS, WAKE_PLACEHOLDER };
}));
