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
 *   send      the send button's name, as Codex's panel gives it: Send; while a turn runs, when the button shows only
 *             with something to send, Queue or Steer by agentTower.chat.codex.followUpQueueMode, which the host sends
 *             with the Enter behavior ('codexEnter' followUp); Resume, with the play mark of Codex's panel, once the
 *             host has said the conversation can resume ('codexResumeOffer') and while the box is empty, no turn runs,
 *             no goal is set and the last turn was interrupted or failed in a way Codex offers to resume. A click on
 *             Resume asks the host to resume ('codexResume') and leaves the button busy until the turn starts or the
 *             host says it is over ('codexResumeEnd'). The button and the box have no hover, as on Codex's panel
 *   Sleeping  while a turn runs in Persistent mode (the turn started with the effort `persistent`) and its last item is
 *             a sleep Codex has not woken from, the status line over the box says "Sleeping" and the time left, or the
 *             time slept for a sleep with no length, and the box says that a message wakes Codex up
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
  /* The send button's names on Codex's panel. */
  const SEND_WORDS = Object.freeze({ send: 'Send', queue: 'Queue', steer: 'Steer', resume: 'Resume' });
  /* The send button's hover while a new conversation's page holds its first message back, as Codex's composer words it
     while it reads the settings of the folder. */
  const READING_WORDS = 'Loading\u2026';
  /* The mark of Codex's Resume button, a play triangle in a 20 by 20 box. */
  const RESUME_PATH = 'M6 14.7227V5.27693C6 4.29057 7.08894 3.6928 7.9211 4.22235L15.3428 8.94526C16.1147 9.43645 16.1147 10.5632 15.3428 11.0544L7.92109 15.7773C7.08894 16.3069 6 15.7091 6 14.7227Z';
  const SVG_NS = 'http://www.w3.org/2000/svg';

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
  /*
   * The send button's name: while a turn runs, the follow-up behavior's, Queue or Steer; Resume when the box offers to
   * resume; else Send. The key that sends with the other behavior leaves it as it is, as on Codex's panel, which names
   * the button by the setting alone.
   */
  function sendWord({ busy = false, followUp = 'queue', resume = false } = {}) {
    if (busy) return followUp === 'steer' ? SEND_WORDS.steer : SEND_WORDS.queue;
    return resume ? SEND_WORDS.resume : SEND_WORDS.send;
  }
  /* The figures item that closed the log's latest turn, or null before a turn ended. `entries` are the log's rows. */
  function lastTurnEnd(entries) {
    const list = Array.isArray(entries) ? entries : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i] && list[i].item;
      if (it && it.kind === 'figures') return it;
    }
    return null;
  }
  /*
   * Whether Codex's panel offers to resume after the turn `end` closed: one the user interrupted, or one that failed
   * for a reason Codex retries, which the engine marks on the turn's error (`resumable`) and the figures carry.
   */
  const resumableEnd = (end) => !!end && (end.reason === 'aborted' || (end.reason === 'error' && end.resumable === true));
  /* Whether `goal`, the page's goal mode (true) or the conversation's goal, is a goal not yet complete. */
  const goalSet = (goal) => goal === true || (!!goal && typeof goal === 'object' && goal.status !== 'complete');

  /* Where the page is, from the host's 'codexPlace': 'sidebar' or else 'tab'. */
  const placeOf = (where) => (where === 'sidebar' ? 'sidebar' : 'tab');

  /* The milliseconds of a sleep item's input, which the view model keeps as JSON text. */
  function durationOf(input) {
    if (input && typeof input === 'object') return Number(input.durationMs) > 0 ? Number(input.durationMs) : 0;
    try { const o = JSON.parse(String(input || '')); return o && Number(o.durationMs) > 0 ? Number(o.durationMs) : 0; } catch (_) { return 0; }
  }
  /*
   * The sleep a Persistent turn waits in: { at, durationMs } of the turn's last item when it is a sleep still running,
   * else null. `entries` are the log's rows in order ({ item }); `busy` whether a turn runs; `effort` the effort the
   * turn started with.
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
  /*
   * A span of time as Codex's panel writes it: whole seconds rounded down, 0s under one second, then 5m, 5m 3s, 1h 2m
   * or 2d 1h, without the units that are zero.
   */
  function spanWords(ms) {
    const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    if (s < 60) return `${s}s`;
    const d = Math.floor(s / 86400);
    const h = Math.floor(s / 3600) % 24;
    const m = Math.floor((s % 3600) / 60);
    const rest = s % 60;
    if (d > 0 || h > 0) return [d && `${d}d`, h && `${h}h`, m && `${m}m`, rest && `${rest}s`].filter(Boolean).join(' ');
    return rest ? `${m}m ${rest}s` : `${m}m`;
  }
  /*
   * As Codex's status says it: "Sleeping" and the whole seconds left, rounded up; the time slept for a sleep with no
   * length; "Sleeping" alone when its start is not known.
   */
  function sleepWords(sleep, now) {
    if (!sleep) return '';
    if (!sleep.at) return 'Sleeping';
    const slept = Math.max(0, now - sleep.at);
    if (!sleep.durationMs) return `Sleeping ${spanWords(slept)}`;
    return `Sleeping ${spanWords(1000 * Math.ceil((sleep.durationMs - slept) / 1000))}`;
  }

  const setAttr = (node, name, value) => {
    if (!node || typeof node.setAttribute !== 'function') return;
    if (value == null) node.removeAttribute(name);
    else node.setAttribute(name, value);
  };

  /*
   * The page's part. deps: api (the VS Code API), form (the message box's form), input (its text area), busy(),
   * effort(), entries(), now(), repaint() to draw the box's placeholder again, and goal(), true in the page's goal mode
   * or else the conversation's goal, if any.
   */
  function create(deps) {
    let behavior = '';
    let followUp = 'queue';
    let sleeping = false;
    /* Whether a turn ran when last looked, and the effort it started with. */
    let wasBusy = false;
    let turnEffort = '';
    /* Whether the host can resume the conversation, and whether a Resume asked of it is under way. */
    let resumeOffered = false;
    let resuming = false;
    /* The send button, as placeholder() is handed it, and the Resume mark put in it. */
    let btn = null;
    let mark = null;
    const post = (m) => { try { deps.api.postMessage(m); } catch (_) { /* the host is gone */ } };
    let focused = false;
    const tell = (on) => { if (on !== focused) { focused = on; post({ type: 'codexComposerFocus', on }); } };
    const box = deps.form || deps.input;
    if (box && typeof box.addEventListener === 'function') {
      box.addEventListener('focusin', () => tell(true));
      box.addEventListener('focusout', (e) => { if (!e.relatedTarget || !box.contains(e.relatedTarget)) tell(false); });
    }
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') window.addEventListener('blur', () => tell(false));
    /* Whether a turn runs. A turn seen starting keeps the effort it started with, as Codex's panel reads the effort the
       turn asked for: a pick of another effort meanwhile is for the next turn. */
    const busyNow = () => {
      const busy = !!deps.busy();
      if (busy && !wasBusy) { turnEffort = String(deps.effort() || ''); resuming = false; }
      if (!busy) turnEffort = '';
      wasBusy = busy;
      return busy;
    };
    const sleepNow = () => {
      const busy = busyNow();
      return sleepOf(deps.entries(), { busy, effort: (busy && turnEffort) || deps.effort() });
    };
    /* Whether there is something to send, words or attachments, which the page marks on the button (#send.empty). */
    const typed = () => {
      if (btn && btn.classList && typeof btn.classList.contains === 'function') return !btn.classList.contains('empty');
      return !!String((deps.input && deps.input.value) || '').trim();
    };
    const goalNow = () => { try { return goalSet(typeof deps.goal === 'function' ? deps.goal() : null); } catch (_) { return false; } };
    const resumeNow = () => resumeOffered && !busyNow() && !typed() && !goalNow() && resumableEnd(lastTurnEnd(deps.entries()));

    /* Resume's mark in place of the button's own while `on`, and the button lit as for a message to send. */
    function showMark(on) {
      const doc = btn.ownerDocument || (typeof document === 'object' ? document : null);
      if (on && !mark && doc && typeof doc.createElementNS === 'function') {
        mark = doc.createElementNS(SVG_NS, 'svg');
        mark.setAttribute('class', 'cx-resume-mark');
        mark.setAttribute('viewBox', '0 0 20 20');
        mark.setAttribute('width', '16');
        mark.setAttribute('height', '16');
        mark.setAttribute('aria-hidden', 'true');
        const path = doc.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', RESUME_PATH);
        path.setAttribute('fill', 'currentColor');
        mark.append(path);
        btn.append(mark);
      }
      for (const child of Array.from(btn.children || [])) {
        if (child && child.style) child.style.display = (child === mark) === on ? '' : 'none';
      }
      if (btn.style) btn.style.opacity = on ? '1' : '';
    }
    /* Names the send button for what a click on it does. While a new conversation's page holds its first message back
       (data-cx-reading, codex-composer.js) it has Codex's hover then, READING_WORDS, and is busy. */
    function paintButton() {
      if (!btn) return;
      const busy = busyNow();
      const reading = !!btn.dataset && btn.dataset.cxReading !== undefined;
      const resume = !reading && (resuming ? !busy : resumeNow());
      setAttr(btn, 'aria-label', sendWord({ busy, followUp, resume }));
      setAttr(btn, 'aria-busy', reading || (resuming && !busy) ? 'true' : null);
      btn.title = reading ? READING_WORDS : '';
      showMark(resume);
    }
    /* The page draws the button again for what is typed and whether a turn runs (paintSend in chat.js), and for whether
       a first message is held back (codex-composer.js). */
    function watch() {
      if (typeof MutationObserver !== 'function') return;
      try { new MutationObserver(() => paintButton()).observe(btn, { attributes: true, attributeFilter: ['class', 'hidden', 'data-cx-reading'] }); } catch (_) { /* not watched */ }
    }
    /* A click on Resume: chat.js sends nothing for an empty box, and the host resumes the conversation. */
    if (deps.form && typeof deps.form.addEventListener === 'function') {
      deps.form.addEventListener('submit', () => {
        if (resuming || !resumeNow()) return;
        resuming = true;
        post({ type: 'codexResume' });
        paintButton();
      });
    }
    post({ type: 'codexCmdsReady' });
    return {
      handles: (type) => type === 'codexEnter' || type === 'codexPlace' || type === 'codexResumeOffer' || type === 'codexResumeEnd',
      onMessage(m) {
        if (m && m.type === 'codexEnter') {
          behavior = BEHAVIORS.includes(m.behavior) ? m.behavior : '';
          followUp = m.followUp === 'steer' ? 'steer' : 'queue';
          if (deps.repaint) deps.repaint();
        }
        if (m && m.type === 'codexResumeOffer') { resumeOffered = m.on === true; if (deps.repaint) deps.repaint(); }
        if (m && m.type === 'codexResumeEnd') { resuming = false; paintButton(); }
        if (m && m.type === 'codexPlace' && typeof document === 'object' && document && document.body) document.body.dataset.cxPlace = placeOf(m.where);
      },
      sendCtrl: (base, text) => sendsWithCtrl(behavior, text, base),
      reverseShift: (base) => reverseWithShift(behavior, base),
      /* The status line's words while Codex sleeps, else ''. A change of whether it sleeps redraws the placeholder. */
      status() {
        const s = sleepNow();
        if (!!s !== sleeping) { sleeping = !!s; if (deps.repaint) deps.repaint(); }
        return sleepWords(s, deps.now());
      },
      /* Takes the hover off the box and the send button, names the button, and puts the wake-up placeholder in the
         box while Codex sleeps. */
      placeholder(input, sendBtn) {
        if (input) input.title = '';
        if (sendBtn && sendBtn !== btn) { btn = sendBtn; mark = null; watch(); }
        paintButton();
        sleeping = !!sleepNow();
        if (sleeping && input) input.placeholder = WAKE_PLACEHOLDER;
      },
    };
  }

  return { create, sendsWithCtrl, reverseWithShift, sendWord, lastTurnEnd, resumableEnd, goalSet, spanWords, sleepOf, sleepWords, durationOf, placeOf, BEHAVIORS, WAKE_PLACEHOLDER, SEND_WORDS, READING_WORDS, RESUME_PATH };
}));
