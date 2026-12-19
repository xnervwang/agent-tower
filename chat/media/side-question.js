// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The side question box of a Claude Code page, as the Claude Code panel's (/btw, Side question on selected reply text,
 * Ask Side Question About Reply Text): above the message box, titled "Side question", a thread of the questions asked
 * here and their answers, and a box to ask another. A side question runs beside the conversation, in no turn, so a turn
 * that runs goes on. One is asked at a time: asking another withdraws the one waiting.
 *
 * The page posts 'sideQuestion' { id, question, history } (history: the answers in the thread, for the model to read
 * first) and 'cancelSideQuestion' { id }; the host answers 'sideAnswer' { id, ...what conversation.sideQuestion()
 * resolved to } (src/engines/claude/conversation.js). chat.js loads this file as window.SideQuestion and makes one
 * with create(); entryOf(), historyOf() and quoteDraft() are the logic, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SideQuestion = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The Claude Code panel's words. */
  const TITLE = 'Side question';
  const EMPTY = 'Asking here doesn’t interrupt Claude.';
  const PENDING = 'Answering…';
  const NO_ANSWER = "Claude didn't return an answer for this side question.";
  const REPLACED = 'Replaced by your next question.';
  const ASK = 'Ask a side question';
  const SEND = 'Send side question';
  const CLEAR = 'Clear side questions from this editor';
  /* The keys that start a new line (enter-keys.js), looked up as a key comes, whichever of the two files the page loads
     first. */
  const enterKeys = () => (typeof module === 'object' && module.exports ? require('./enter-keys.js') : (typeof self !== 'undefined' && self.EnterKeys) || null);

  /* What the host's answer `r` to `question` is in the thread, as the panel sorts one: an answer (with what the program
     said when another model answered), a note the program wrote, no answer, an error, or a question withdrawn. */
  function entryOf(question, r) {
    const q = String(question || '');
    if (!r || typeof r !== 'object') return { kind: 'no-answer', question: q };
    if (typeof r.error === 'string') {
      return r.code === 'superseded' || r.code === 'cancelled' ? { kind: 'cancelled', question: q } : { kind: 'error', question: q, message: r.error };
    }
    if (typeof r.response !== 'string' || !r.response.trim()) return { kind: 'no-answer', question: q };
    if (r.synthetic === true) return { kind: 'synthetic', question: q, notice: r.response };
    return { kind: 'answer', question: q, response: r.response, ...(typeof r.fallbackNotice === 'string' && r.fallbackNotice ? { fallbackNotice: r.fallbackNotice } : {}) };
  }
  /* The answered questions of `thread`, as the history the next question carries. */
  const historyOf = (thread) => (Array.isArray(thread) ? thread : []).filter((e) => e && e.kind === 'answer')
    .map((e) => ({ question: e.question, response: e.response, ...(e.fallbackNotice ? { fallbackNotice: e.fallbackNotice } : {}) }));
  /* Selected reply text as the start of a side question: each line after "> ", then a blank line for the question. */
  function quoteDraft(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n');
    return lines.join('').trim() ? `${lines.map((l) => (l.trim() ? `> ${l}` : '>')).join('\n')}\n\n` : '';
  }
  /* The words under a question of `e` that is no answer. */
  function wordsOf(e) {
    if (e.kind === 'synthetic') return e.notice;
    if (e.kind === 'no-answer') return NO_ANSWER;
    if (e.kind === 'error') return e.message;
    if (e.kind === 'cancelled') return REPLACED;
    return '';
  }

  /* deps: { api, el, icon, dock, before, render(target, markdown), ctrlEnter() }. */
  function create({ api, el, icon, dock, before, render, ctrlEnter }) {
    const box = el('div', 'side-q');
    box.hidden = true;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', TITLE);
    const head = el('div', 'side-q-head');
    const clear = el('button', 'side-q-clear icon-btn');
    clear.type = 'button';
    clear.title = CLEAR;
    clear.setAttribute('aria-label', CLEAR);
    clear.append(icon('clear-all'));
    const close = el('button', 'side-q-close icon-btn');
    close.type = 'button';
    close.title = 'Close';
    close.setAttribute('aria-label', 'Close');
    close.append(icon('close'));
    head.append(icon('sparkle'), el('span', 'side-q-title', TITLE), clear, close);
    const thread = el('div', 'side-q-thread');
    const field = el('div', 'side-q-field');
    const area = el('textarea', 'side-q-input');
    area.rows = 2;
    area.placeholder = ASK;
    area.setAttribute('aria-label', ASK);
    const send = el('button', 'side-q-send icon-btn');
    send.type = 'button';
    send.title = SEND;
    send.setAttribute('aria-label', SEND);
    send.append(icon('arrow-up'));
    field.append(area, send);
    box.append(head, thread, field);
    if (dock) dock.insertBefore(box, before && before.parentNode === dock ? before : dock.firstChild);

    let seq = 0;
    let done = [];
    let pending = null;
    /* Questions withdrawn by a newer one, kept until the host's answer for them comes. */
    const asked = new Map();

    function paint() {
      clear.disabled = !done.length && !pending;
      send.disabled = !area.value.trim();
      const rows = [];
      if (!done.length && !pending) rows.push(el('p', 'side-q-msg', EMPTY));
      for (const e of done) {
        const ex = el('div', 'side-q-exchange');
        const q = el('div', 'side-q-question', e.question);
        q.title = e.question;
        ex.append(q);
        if (e.kind === 'answer') {
          const a = el('div', 'side-q-answer');
          if (e.fallbackNotice) a.append(el('p', 'side-q-msg', `⚠ ${e.fallbackNotice}`));
          const mdBox = el('div', 'md');
          render(mdBox, e.response);
          a.append(mdBox);
          ex.append(a);
        } else {
          const p = el('p', `side-q-msg${e.kind === 'error' ? ' error' : ''}`, wordsOf(e));
          ex.append(p);
        }
        rows.push(ex);
      }
      if (pending) {
        const ex = el('div', 'side-q-exchange pending');
        const q = el('div', 'side-q-question', pending.question);
        q.title = pending.question;
        const p = el('p', 'side-q-msg');
        p.append(icon('loading'), document.createTextNode(` ${PENDING}`));
        ex.append(q, p);
        rows.push(ex);
      }
      thread.replaceChildren(...rows);
      thread.scrollTop = thread.scrollHeight;
    }
    function open(o = {}) {
      box.hidden = false;
      if (typeof o.draft === 'string' && o.draft) {
        const v = area.value;
        area.value = `${v}${v && !v.endsWith('\n') ? '\n\n' : ''}${o.draft}`;
      }
      paint();
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
    }
    function ask(question) {
      const q = String(question || '').trim();
      if (!q) return false;
      if (pending) asked.set(pending.id, pending.question);
      pending = { id: `s${++seq}`, question: q };
      api.postMessage({ type: 'sideQuestion', id: pending.id, question: q, history: historyOf(done) });
      paint();
      return true;
    }
    function answer(m) {
      const id = String((m && m.id) || '');
      const question = pending && pending.id === id ? pending.question : asked.get(id);
      if (question === undefined) return;
      asked.delete(id);
      if (pending && pending.id === id) pending = null;
      done.push(entryOf(question, m));
      paint();
    }
    function sendNow() {
      if (ask(area.value)) { area.value = ''; paint(); }
    }
    function hide() {
      box.hidden = true;
    }
    clear.addEventListener('click', () => {
      if (pending) api.postMessage({ type: 'cancelSideQuestion', id: pending.id });
      pending = null;
      asked.clear();
      done = [];
      paint();
      area.focus();
    });
    close.addEventListener('click', hide);
    send.addEventListener('click', sendNow);
    area.addEventListener('input', () => { send.disabled = !area.value.trim(); });
    area.addEventListener('keydown', (e) => {
      /* Alt+Enter (Option+Enter on a Mac) starts a new line and sends nothing, as in the panel's box. */
      const keys = enterKeys();
      if (keys && keys.altEnterIn(e, area, area.ownerDocument)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); return; }
      if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if ((typeof ctrlEnter === 'function' && ctrlEnter()) ? !ctrl : ctrl) return;
      e.preventDefault();
      if (!e.repeat) sendNow();
    });
    paint();
    return { open, ask, answer, hide, isOpen: () => !box.hidden, box };
  }

  return { entryOf, historyOf, quoteDraft, create, TITLE, EMPTY, PENDING, NO_ANSWER, REPLACED, ASK, SEND, CLEAR };
}));
