// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The questions Codex's model asks in a reply (request_user_input_async), as Codex's own page answers them. While the
 * turn that asked runs, the questions wait in a card over the message box, not in the log: "Question" at its top with
 * "1 of 2" and its arrows when there are more and a × (Dismiss) that puts it away as Esc does, the question's words,
 * its options numbered, a box for an answer of one's own ("Or write your own response", "Reply…" for a question with no
 * options), Skip, and Send, which stays disabled until something is picked or typed; Next in its place on a question
 * before the last. An option picked answers its question 180 ms later: the next comes, or the answers go on the last.
 * Skip leaves the question out, and on the last sends the answers given before it; with none the card goes. The answers
 * go to the conversation at once ('codexAnswerQuestions' { itemId, answers: [{ index, question, answer }] }, which the
 * host hands to the engine's answerQuestions: steered into the running turn as Codex's page sends them), never into the
 * queue.
 *
 * In the log the questions read as the reply's words, each question on its own, and while the turn that asked still
 * runs with the card put away, Answer question under them opens it again. The card goes once the questions are
 * answered, or once the turn that asked is over and nothing was picked or typed in it, and Answer question goes with
 * the turn, as on Codex's page: the questions are then answered by the user's next message. Answers picked or typed
 * before the turn ended still go from the card, as a turn of their own. A failure to send is said in the card
 * ('codexAnswerFailed' { itemId }), and the answers can go again.
 *
 * While the card is open the message box keeps every control, as the Claude Code panel's message box does under its
 * question card. As the card of a question on Codex's page, the card takes the focus as it first comes in, unless a
 * field is being typed in (the message box too), is in the Tab order, and keeps it from a press on it where it has no
 * control; its number keys answer only while the focus is in it and not on its question's words. As on Codex's card, Up
 * and Down pick an option there without answering it and go into and out of the box for one's own answer, Left and
 * Right turn its questions, Enter on the card itself answers with the option picked, and Esc puts the card away with
 * what was picked or typed kept, the keyboard going nowhere (arrowKey, putAway); no key is the card's while something
 * is open over the page, and none reaches it from out of the card, as Codex's page turns its page keys off for this
 * card.
 *
 * The first part is logic only, no DOM: the tests require it. The page loads the file as window.CodexAsk before
 * codex-composer.js, which creates the page part (create) for a Codex page and paints it as the log changes.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexAsk = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({ header: 'Question', other: 'Or write your own response', reply: 'Reply…', skip: 'Skip', send: 'Send', next: 'Next',
    answer: 'Answer question', failed: 'Couldn’t send response', dismiss: 'Dismiss', prev: 'Previous question', nextPage: 'Next question' });
  const PICK_MS = 180;
  const MAX_OPTIONS = 9;
  /* What takes typed text, which keeps the focus as a card comes in. */
  const TYPED = 'input, textarea, [contenteditable]:not([contenteditable="false" i])';
  /* The card's parts that take Enter themselves: its buttons, links and fields. */
  const CONTROLS = 'button, a[href], input, textarea, select, [role="button"], [role="link"]';

  const str = (v) => (v == null ? '' : String(v));
  function detailOf(item) {
    let d = item && item.detail;
    if (typeof d === 'string' && d.trim().startsWith('{')) { try { d = JSON.parse(d); } catch (_) { d = null; } }
    return d && typeof d === 'object' ? d : null;
  }
  /* The questions of a log item the engine gave as a reply's questions with the message they belong to:
     { itemId, questions: [{ title, options }] }, or null for any other item or one whose message is not named. */
  function askOf(item) {
    if (!item || item.kind !== 'other' || item.otherKind !== 'agentMessage') return null;
    const d = detailOf(item);
    const itemId = d && typeof d.itemId === 'string' ? d.itemId : '';
    const questions = (d && Array.isArray(d.questions) ? d.questions : []).map((q) => ({
      title: str(q && q.title).trim(),
      options: (q && Array.isArray(q.options) ? q.options : []).map((o) => str(o).trim()).filter(Boolean).slice(0, MAX_OPTIONS),
    })).filter((q) => q.title);
    return itemId && questions.length ? { itemId, questions } : null;
  }

  /* The newest of `items` that asks questions not yet answered, with whether the turn that asked still runs (the
     conversation `busy` and no later turn begun): { item, ask, running }, or null. */
  function openAsk(items, busy) {
    const list = Array.isArray(items) ? items : [];
    let lastTurn = null;
    for (const it of list) if (it && it.turn != null) lastTurn = it.turn;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      const ask = askOf(it);
      if (!ask) continue;
      if (it.answered === true) return null;
      return { item: it, ask, running: !!busy && it.turn != null && it.turn === lastTurn };
    }
    return null;
  }

  /* The answers to send from the card's `drafts` (one per question, by place): those with words, trimmed. */
  function answersOut(ask, drafts) {
    const out = [];
    (ask ? ask.questions : []).forEach((q, index) => {
      const answer = str(drafts && drafts[index]).trim();
      if (answer) out.push({ index, question: q.title, answer });
    });
    return out;
  }

  /* What the card's buttons say and allow: Send (Next before the last question) only with an answer to the question
     shown, and nothing while the answers are on their way. */
  function buttons({ answer, last, sending }) {
    return { send: { label: last ? WORDS.send : WORDS.next, disabled: !!sending || !str(answer).trim() }, skip: { disabled: !!sending } };
  }

  function create(deps) {
    const { api, el, icon } = deps;
    const later = typeof deps.later === 'function' ? deps.later : (fn, ms) => setTimeout(fn, ms);
    /* By message id: { page, drafts, sending, failed, dismissed, reopened, timer }. */
    const states = new Map();
    let card = null;
    let shown = null;
    /* The questions whose card has come in once, for takeFocus. */
    const cameIn = new Set();
    const stateOf = (id) => {
      if (!states.has(id)) states.set(id, { page: 0, drafts: [], sending: false, failed: false, dismissed: false, reopened: false, timer: null });
      return states.get(id);
    };
    const typedIn = (st) => st.drafts.some((d) => str(d).trim());

    function remove() {
      if (card) card.box.remove();
      card = null;
      if (deps.dock && deps.dock.classList) deps.dock.classList.remove('cx-ask-open');
    }

    function build(open) {
      const box = el('div', 'cx-ask-card');
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', WORDS.header);
      const head = el('div', 'cx-ask-head');
      const label = el('span', 'cx-ask-label');
      label.append(icon('question'), el('span', '', WORDS.header));
      const side = el('span', 'cx-ask-side');
      const pages = el('span', 'cx-ask-pages');
      const arrow = (words, name, step) => {
        const b = el('button', 'cx-ask-page');
        b.type = 'button';
        b.title = words;
        b.setAttribute('aria-label', words);
        b.append(icon(name));
        b.addEventListener('click', () => turn(step));
        return b;
      };
      const prev = arrow(WORDS.prev, 'chevron-left', -1);
      const of = el('span', 'cx-ask-of');
      const next = arrow(WORDS.nextPage, 'chevron-right', 1);
      pages.append(prev, of, next);
      /* Codex's card has Dismiss at its head, named for a screen reader only: it puts the card away as Esc does. */
      const x = el('button', 'cx-ask-x');
      x.type = 'button';
      x.setAttribute('aria-label', WORDS.dismiss);
      x.append(icon('close'));
      x.addEventListener('click', () => putAway());
      side.append(pages, x);
      head.append(label, side);
      const title = el('div', 'cx-ask-title');
      const options = el('div', 'cx-ask-options');
      const foot = el('div', 'cx-ask-foot');
      const own = el('input', 'cx-ask-own');
      own.type = 'text';
      own.addEventListener('input', () => {
        const st = stateOf(card.id);
        st.drafts[st.page] = own.value;
        paintCard();
      });
      own.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        go();
      });
      const pen = el('span', 'cx-ask-pen');
      pen.append(icon('edit'));
      const skipBtn = el('button', 'secondary cx-ask-skip', WORDS.skip);
      skipBtn.type = 'button';
      skipBtn.addEventListener('click', () => skip());
      const send = el('button', 'primary cx-ask-send', WORDS.send);
      send.type = 'button';
      send.addEventListener('click', () => go());
      foot.append(pen, own, skipBtn, send);
      const note = el('div', 'cx-ask-note', WORDS.failed);
      note.hidden = true;
      box.append(head, title, options, foot, note);
      box.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        /* No key is the card's while something is open over the page, as Codex's card takes none then. */
        if (typeof deps.covered === 'function' && deps.covered(box)) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); putAway(); return; }
        if (arrowKey(e)) return;
        if (e.target === own || title.contains(e.target)) return;
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.target && !(e.target !== box && typeof e.target.closest === 'function' && e.target.closest(CONTROLS))) {
          e.preventDefault();
          e.stopPropagation();
          go();
          return;
        }
        const n = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
        if (n >= 0 && pick(n)) { e.preventDefault(); e.stopPropagation(); }
      });
      const where = deps.dock && typeof deps.dock.querySelector === 'function' ? deps.dock.querySelector('.cx-where') : null;
      if (deps.dock) deps.dock.insertBefore(box, where && where.parentNode === deps.dock ? where : deps.form);
      if (deps.dock && deps.dock.classList) deps.dock.classList.add('cx-ask-open');
      card = { id: open.ask.itemId, ask: open.ask, box, pages, prev, of, next, title, options, own, skipBtn, send, note, optionRows: [] };
    }

    function paintCard() {
      if (!card) return;
      const st = stateOf(card.id);
      const count = card.ask.questions.length;
      st.page = Math.min(Math.max(0, st.page), count - 1);
      const q = card.ask.questions[st.page];
      const draft = str(st.drafts[st.page]);
      card.pages.hidden = count < 2;
      card.of.textContent = `${st.page + 1} of ${count}`;
      card.prev.disabled = st.page === 0;
      card.next.disabled = st.page >= count - 1;
      card.title.textContent = q.title;
      if (card.optionsFor !== st.page) {
        card.optionsFor = st.page;
        card.optionRows = q.options.map((o, n) => {
          const row = el('button', 'cx-ask-opt');
          row.type = 'button';
          row.append(el('span', 'cx-ask-num', String(n + 1)), el('span', 'cx-ask-word', o));
          row.addEventListener('click', () => pick(n));
          return row;
        });
        card.options.replaceChildren(...card.optionRows);
        card.own.value = q.options.includes(draft) ? '' : draft;
      }
      card.optionRows.forEach((row, n) => {
        const on = q.options[n] === draft && !!draft;
        row.classList.toggle('picked', on);
        row.setAttribute('aria-pressed', on ? 'true' : 'false');
        row.disabled = st.sending;
      });
      card.options.hidden = !q.options.length;
      card.own.placeholder = q.options.length ? WORDS.other : WORDS.reply;
      card.own.disabled = st.sending;
      const b = buttons({ answer: draft, last: st.page >= count - 1, sending: st.sending });
      card.send.textContent = b.send.label;
      card.send.disabled = b.send.disabled;
      card.send.classList.toggle('busy', st.sending);
      card.skipBtn.disabled = b.skip.disabled;
      card.note.hidden = !st.failed;
    }

    function turn(step) {
      if (!card) return;
      const st = stateOf(card.id);
      clearTimeout(st.timer);
      st.timer = null;
      st.page = Math.min(Math.max(0, st.page + step), card.ask.questions.length - 1);
      paintCard();
    }
    /* Picks option `n` of the question shown, as a click on it: 180 ms later the next question, or the answers. */
    function pick(n) {
      if (!card) return false;
      const st = stateOf(card.id);
      const q = card.ask.questions[st.page];
      if (st.sending || !q || !q.options[n]) return false;
      st.drafts[st.page] = q.options[n];
      card.own.value = '';
      paintCard();
      clearTimeout(st.timer);
      const id = card.id;
      st.timer = later(() => { st.timer = null; if (card && card.id === id && !st.sending) go(); }, PICK_MS);
      return true;
    }
    /* Picks option `n` of the question shown without answering it, as an arrow picks on Codex's card. */
    function choose(n) {
      const st = stateOf(card.id);
      const q = card.ask.questions[st.page];
      if (st.sending || !q || !q.options[n]) return;
      clearTimeout(st.timer);
      st.timer = null;
      st.drafts[st.page] = q.options[n];
      card.own.value = '';
      paintCard();
    }
    /* The arrows on the card, as Codex's card takes them (keydown `e` anywhere on it; true once the key is the card's).
       Up and Down pick the option before or after the one with the focus, else the one picked, the focus going along
       when an option had it and the option picked brought into sight when the card scrolls. With none picked Down goes
       to the box for an answer of one's own and Up picks the last; Down from the last goes to that box too, and Up
       from the first does nothing, with no going round. Up in the box picks the last option and puts the focus on the
       card; the box keeps every other key, and so do the question's words. Left and Right show the question before or
       after on a card of several, the focus on the card, nothing past the first or the last; on a card of one they are
       not the card's. None with a modifier held, nor while the answers are on their way. */
    function arrowKey(e) {
      if (!card || !/^Arrow(Up|Down|Left|Right)$/.test(String(e.key)) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      const st = stateOf(card.id);
      const t = e.target;
      if (t && card.title.contains(t)) return false;
      const q = card.ask.questions[st.page];
      const options = q ? q.options : [];
      if (t === card.own) {
        if (e.key !== 'ArrowUp' || !options.length || st.sending) return false;
        e.preventDefault();
        choose(options.length - 1);
        card.box.focus({ preventScroll: true });
        return true;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const count = card.ask.questions.length;
        if (count < 2) return false;
        e.preventDefault();
        const n = st.page + (e.key === 'ArrowRight' ? 1 : -1);
        if (n < 0 || n >= count) return true;
        turn(n - st.page);
        card.box.focus({ preventScroll: true });
        return true;
      }
      e.preventDefault();
      if (st.sending || !options.length) return true;
      const on = card.optionRows.indexOf(t);
      const draft = str(st.drafts[st.page]);
      const at = on >= 0 ? on : draft ? options.indexOf(draft) : -1;
      const last = options.length - 1;
      const down = e.key === 'ArrowDown';
      if (down && (at === -1 || at === last)) { card.own.focus(); return true; }
      const to = at === -1 ? last : at + (down ? 1 : -1);
      if (to < 0 || to > last) return true;
      choose(to);
      if (on >= 0) card.optionRows[to].focus();
      else intoView(card.optionRows[to]);
      return true;
    }
    /* Brings option row `row` into sight when the card scrolls in the room it has, as Codex's card does on a page too
       short for it. Only the part of the card that scrolls moves, by as little as brings the row in: scrollIntoView
       would move the page too. */
    function intoView(row) {
      if (!row || typeof row.getBoundingClientRect !== 'function') return;
      const scrolls = (x) => x.scrollHeight > x.clientHeight + 1 && (typeof getComputedStyle !== 'function' || /^(auto|scroll)$/.test(getComputedStyle(x).overflowY));
      for (let x = row.parentElement || row.parentNode; x; x = x.parentElement || x.parentNode) {
        if (scrolls(x)) {
          const box = x.getBoundingClientRect(), r = row.getBoundingClientRect();
          if (r.top < box.top) x.scrollTop -= box.top - r.top;
          else if (r.bottom > box.bottom) x.scrollTop += Math.min(r.bottom - box.bottom, r.top - box.top);
          return;
        }
        if (x === card.box) return;
      }
    }
    /* Esc on the card, or its Dismiss, puts it away with what was picked or typed kept, as Codex's card goes on Esc and
       Dismiss; Answer question in the log opens it again while the turn that asked runs. Not while the answers are on
       their way. As on Codex's page the keyboard goes nowhere then: the focus leaves the card it was in, and the
       message box does not get it. */
    function putAway() {
      if (!card) return;
      const st = stateOf(card.id);
      if (st.sending) return;
      clearTimeout(st.timer);
      st.timer = null;
      st.dismissed = true;
      st.reopened = false;
      const doc = card.box.ownerDocument || (typeof document !== 'undefined' ? document : null);
      const at = doc ? doc.activeElement : null;
      if (at && typeof card.box.contains === 'function' && card.box.contains(at) && typeof at.blur === 'function') at.blur();
      remove();
      paint(lastEntries);
    }
    /* Send, or Next before the last question. */
    function go() {
      if (!card) return;
      const st = stateOf(card.id);
      if (st.sending || !str(st.drafts[st.page]).trim()) return;
      if (st.page < card.ask.questions.length - 1) { turn(1); return; }
      submit();
    }
    /* Skip: the question shown is left out; on the last one the answers before it go, and with none the card goes. */
    function skip() {
      if (!card) return;
      const st = stateOf(card.id);
      if (st.sending) return;
      clearTimeout(st.timer);
      st.timer = null;
      st.drafts[st.page] = '';
      if (st.page < card.ask.questions.length - 1) { turn(1); return; }
      if (answersOut(card.ask, st.drafts).length) { submit(); return; }
      st.dismissed = true;
      st.reopened = false;
      remove();
      paint(lastEntries);
      if (deps.input && typeof deps.input.focus === 'function') deps.input.focus();
    }
    function submit() {
      const st = stateOf(card.id);
      const answers = answersOut(card.ask, st.drafts);
      if (!answers.length) return;
      st.sending = true;
      st.failed = false;
      paintCard();
      api.postMessage({ type: 'codexAnswerQuestions', itemId: card.id, answers });
    }

    /* Each question row in the log: the reply's words, and Answer question while the turn that asked runs with no
       card shown. */
    function paintRow(entry, docked, running) {
      const ask = askOf(entry.item);
      if (!ask || !entry.el) return;
      if (!entry.cxAskText) {
        entry.cxAskText = el('div', 'cx-ask-text');
        entry.cxAskText.append(...ask.questions.map((q) => el('p', '', q.title)));
        entry.cxAskBtn = el('button', 'cx-ask-answer');
        entry.cxAskBtn.type = 'button';
        entry.cxAskBtn.append(icon('question'), el('span', '', WORDS.answer));
        entry.cxAskBtn.addEventListener('click', () => {
          const st = stateOf(ask.itemId);
          st.dismissed = false;
          st.reopened = true;
          paint(lastEntries);
          if (card && card.id === ask.itemId) {
            const first = card.optionRows[0] || card.own;
            if (first && typeof first.focus === 'function') first.focus();
          }
        });
        entry.el.append(entry.cxAskText, entry.cxAskBtn);
      }
      entry.el.classList.add('cx-ask-row');
      entry.cxAskBtn.hidden = entry.item.answered === true || docked === ask.itemId || running !== ask.itemId;
    }

    let lastEntries = [];
    /* Draws the card and the rows for the log's entries ([{ item, el, ask? }], chat.js's order). */
    function paint(entries) {
      lastEntries = Array.isArray(entries) ? entries : [];
      const open = openAsk(lastEntries.map((e) => e && e.item), typeof deps.busy === 'function' && deps.busy());
      let docked = '';
      if (open) {
        const st = stateOf(open.ask.itemId);
        const wanted = !st.dismissed && (open.running || st.reopened || typedIn(st) || st.sending);
        if (wanted) docked = open.ask.itemId;
      }
      if (card && card.id !== docked) remove();
      if (docked && !card) build(open);
      if (card) paintCard();
      takeFocus();
      shown = docked || null;
      const running = open && open.running ? open.ask.itemId : '';
      for (const e of lastEntries) if (e && e.ask && e.item) paintRow(e, docked, running);
    }

    /* The card puts the focus on itself the first time it comes in for its questions, as the card of a question on
       Codex's page does, while the page has the focus and no field that takes typed text has it. */
    function takeFocus() {
      if (!card || cameIn.has(card.id)) return;
      cameIn.add(card.id);
      if (typeof document === 'undefined' || typeof document.hasFocus !== 'function' || !document.hasFocus()) return;
      const at = document.activeElement;
      if (at && typeof at.closest === 'function' && at.closest(TYPED)) return;
      if (typeof card.box.focus === 'function') card.box.focus({ preventScroll: true });
    }

    function onMessage(m) {
      if (!m || m.type !== 'codexAnswerFailed') return false;
      const st = stateOf(str(m.itemId));
      st.sending = false;
      st.failed = true;
      paintCard();
      return true;
    }
    return { paint, onMessage, shown: () => shown, states };
  }

  return { create, askOf, openAsk, answersOut, buttons, WORDS, PICK_MS };
}));
