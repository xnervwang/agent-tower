// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The three ways a Claude Code page shows the request that waits first, as the Claude Code panel's new look shows its
 * card (media/chat.js wires them to its request cards and to its question card, which waits in the same line when no
 * request waits; the look is media/claude-card-states.css). The tests require this file; the page loads it as
 * window.ClaudeCardStates before chat.js. A number key in the box under a card over it answers while the box is empty
 * or holds what it held when a card was last answered (numberAnswers); a message sent from the box under a request
 * over it, by whichever key sends, leaves Up in the empty box to the box (sent).
 *
 * - over: the card over the message box, which stays. A request comes in over while the box is empty.
 * - folded: the card folded to its title over the message box. A request comes in folded while the box holds text or
 *   a file, unless a request was answered since the box last changed (firstState).
 * - opened: the card in the message box's place, the box out of the page, its text, files and caret kept for when it
 *   comes back, once the request is answered or withdrawn. A folded card opens to it, and the request that waits next
 *   comes in opened when the one before it was answered opened.
 *
 * The card's fold button folds an over or an opened card and opens a folded one (foldTo). Folded or over, the card is a
 * group named for what it waits for and the message box says that Shift+Tab goes to the request, which it does: to the
 * card's first part that opens something and is shut, the fold button of a folded card (shiftTabTo), else a request's
 * answer lit, from which Shift+Tab goes on to its command or change box, its fold button and out of it, else the card. A
 * key typed on such a card, out of its text fields, goes to the box (typesToBox). As the card comes to sit over the
 * box, a screen reader hears that Shift+Tab goes to it, or, with the focus on the card, that the box is back, the focus
 * then going to the box when the card was folded with the pointer. Opened, the card is no group, and the focus goes to
 * it from the box, from nowhere or from the card answered before it. The box's Enter and number keys leave a folded
 * card alone (keepsKeys), held from the page's own keys here. Over the box, Esc in the empty box is the card's and Up and
 * Down there go into its answers, Up not once a message was sent under it; a question's card is handed them where it
 * puts the focus (askLanding), its own keys taking them from there. On an open card Up and Down go round its answers
 * and its box for other words from the one lit, as the panel's: on the card the focus is in, a request waiting after
 * the first one too (cardAt), as the keys answer the card with the focus in it. The card's state is on it (data-card-state), where claude-command-cap.js viewFor reads it:
 * the view takes off the blocks under the log only while the card is over. When the page receives its whole view again
 * (media/reset-dock.js), the cards it had are gone (forget) and no old card is filled again; the state of the request
 * that waited first is kept only while that request is still in the view, as the panel keeps a card's state with its
 * conversation.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCardStates = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const FOLDED = 'folded';
  const OVER = 'over';
  const OPENED = 'opened';
  /* The card's attribute that holds its state, and the bar's that marks the message box out of the page. */
  const STATE = 'data-card-state';
  const COVERED = 'data-covered';
  const BACK = 'The message box is back.';
  const TO_REQUEST = 'Shift+Tab in the message box goes to the request.';

  /* The state a request comes in in once it waits first: opened when the request before it (`before`) was answered
     opened, folded while the message box holds something (`holds`) unless a request was answered since the box last
     changed (`answered`), else over. */
  function firstState({ before = '', holds = false, answered = false } = {}) {
    if (before === OPENED) return OPENED;
    return holds && !answered ? FOLDED : OVER;
  }
  /* The state the fold button leaves a card in: folded, or opened once it unfolds. */
  const foldTo = (folded) => (folded ? FOLDED : OPENED);
  /* Whether a card in `state` sits over the message box. */
  const overBox = (state) => state === FOLDED || state === OVER;
  /* The message box's description while it is under a card waiting for `waits` ("Waiting for permission"). */
  const boxWords = (waits) => `${waits}. Shift+Tab goes to the request.`;
  /* What a screen reader hears as a card waiting for `waits` comes to sit over the message box, `onCard` with the
     focus on the card. */
  const sitWords = (waits, onCard) => (onCard ? `${waits}. ${BACK}` : TO_REQUEST);
  const inTextField = (el) => !!el && (/^(INPUT|TEXTAREA)$/.test(el.tagName || '') || el.isContentEditable === true);
  /* Whether key event `e`, typed with the focus on a card over the message box but out of the card's text fields,
     goes to the box: one being composed, a dead key, or a letter or sign with neither Cmd nor Ctrl but as AltGr. */
  function typesToBox(e) {
    if (!e || e.defaultPrevented) return false;
    if (e.isComposing || e.keyCode === 229 || e.key === 'Dead') return true;
    const altGr = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
    if (e.metaKey || (e.ctrlKey && !altGr)) return false;
    return typeof e.key === 'string' && /^[^\s\d]$/u.test(e.key);
  }
  /* Where Shift+Tab in the message box puts the focus on card `card`: its first part shown that opens something and is
     shut (the fold button of a folded card, the arrow of an answer's list on an over one), else the card itself. */
  const drawn = (e) => !e.hidden && (typeof e.getClientRects !== 'function' || e.getClientRects().length > 0);
  function shiftTabTo(card) {
    if (!card) return null;
    const all = typeof card.querySelectorAll === 'function' ? [...card.querySelectorAll('[aria-expanded="false"]')] : [];
    const one = !all.length && typeof card.querySelector === 'function' ? card.querySelector('[aria-expanded="false"]') : null;
    return all.find(drawn) || one || card;
  }
  /* Whether key event `e` is Shift+Tab alone. */
  const shiftTab = (e) => !!e && e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  /* Where a question's card `entry` ({ el, submit, form }) puts the focus a key from the message box brings to it, as
     the panel's card hands it on: to its main button (Submit answer, Next question) while that can be pressed, else to
     the answer picked of the question shown, else to that question's first answer, else the card itself. Up and Down
     then go round the question's answers from an answer, and stay on the main button. */
  function askLanding(entry) {
    if (!entry) return null;
    const main = entry.submit;
    if (main && !main.disabled && drawn(main)) return main;
    const fields = entry.form && typeof entry.form.querySelectorAll === 'function' ? [...entry.form.querySelectorAll('.q-field')] : [];
    const field = fields.find((f) => !f.hidden);
    const answers = field ? [...field.querySelectorAll('input')].filter((i) => i.type === 'radio' || i.type === 'checkbox') : [];
    return answers.find((i) => i.checked) || answers[0] || entry.el;
  }

  /*
   * The states of a page's request cards. `o`:
   * - doc, box (the message box), bar (the bar under the log, #bottom), listOpen(): whether a list of the box is open;
   * - first(): the entry of the request that waits first ({ el, fold, item }), or null;
   * - cardAt(element): the entry of the request waiting whose card holds `element`, or null (optional);
   * - holds(): whether the message box holds text or a file;
   * - isFolded(id), setFolded(id, on): the page's own list of folded requests, which it keeps across a reload;
   * - waits(entry): what the card waits for, "Waiting for permission" or "Waiting for your review";
   * - say(words): words for a screen reader; repaint(entry): fills a card whose state changed.
   */
  function create(o) {
    const states = new Map();
    let first = '';
    let firstEntry = null;
    let answered = false;
    /* The request and the state last painted, and whether the fold button was last pressed with the pointer. */
    let painted = { id: '', state: '' };
    let pointer = false;
    const idOf = (entry) => (entry && entry.item && entry.item.requestId) || '';
    /* The state of request `id`: folded while the page has it folded, else the one it came in in or was left in. */
    function stateOf(id) {
      if (!id) return '';
      if (o.isFolded(id)) return FOLDED;
      const s = states.get(id) || '';
      return s === FOLDED ? OVER : s;
    }
    /* The state request card `entry` shows: none but for the request that waits first. */
    const shownOf = (entry) => (idOf(entry) && idOf(entry) === first ? stateOf(first) : '');
    function paintBox(state, entry) {
      const box = o.box;
      if (box && overBox(state)) {
        box.setAttribute('aria-description', boxWords(o.waits(entry)));
        box.setAttribute('data-under-fold', state === OVER ? 'open' : '');
      } else if (box) {
        box.removeAttribute('aria-description');
        box.removeAttribute('data-under-fold');
      }
      if (o.bar) o.bar.toggleAttribute(COVERED, state === OPENED);
    }
    /* What follows a card coming to a state: words as it comes to sit over the box, and the focus to the box when the
       pointer folded it; the focus to an opened card from the box, from nowhere or from the card `was` before it. */
    function settled(entry, state, was) {
      const active = o.doc.activeElement;
      const onCard = !!active && entry.el.contains(active);
      const fromBefore = !!active && !!was && was !== entry && !!was.el && was.el.contains(active);
      if (overBox(state)) {
        o.say(sitWords(o.waits(entry), onCard));
        if (onCard && pointer && o.box) o.box.focus();
      } else if (state === OPENED && (!active || active === o.doc.body || active === o.box || fromBefore)) {
        /* A question's card takes the focus too, as the panel's whole card does. */
        if (!entry.el.hasAttribute('tabindex')) entry.el.setAttribute('tabindex', '-1');
        entry.el.focus({ preventScroll: true });
      }
    }
    /* Works out which request waits first and gives a new one its state; paints the message box, and the cards whose
       state changed but `filling`, the one being filled. The request that waited first and is now marked sent was
       answered on this page. */
    function sync(filling) {
      if (firstEntry && firstEntry.sent) answered = true;
      const entry = o.first();
      const id = idOf(entry);
      if (id && !states.has(id)) {
        const s = o.isFolded(id) ? FOLDED : firstState({ before: stateOf(first), holds: !!o.holds(), answered });
        states.set(id, s);
        if (s === FOLDED) o.setFolded(id, true);
      }
      for (const k of [...states.keys()]) if (k !== id) states.delete(k);
      for (const k of [...sentUnder]) if (k !== id) sentUnder.delete(k);
      const was = firstEntry;
      first = id;
      firstEntry = entry || null;
      const state = stateOf(id);
      paintBox(state, entry);
      if (painted.id === id && painted.state === state) return state;
      painted = { id, state };
      if (was && was !== entry && was !== filling && was.el && was.el.hasAttribute(STATE)) o.repaint(was);
      if (entry && entry !== filling) o.repaint(entry);
      if (entry && entry.el) settled(entry, state, was);
      return state;
    }
    /* Card `entry` folded (`on`) or unfolded with its fold button, `withPointer` by a click of the pointer; the page
       fills the card next. */
    function folded(entry, on, withPointer) {
      const id = idOf(entry);
      if (!id) return;
      if (id === first || !first) states.set(id, foldTo(on));
      pointer = !!withPointer;
      try { sync(entry); } finally { pointer = false; }
    }
    /* The card's own state on it, for its look and its view; none on a card that does not wait first. */
    function paint(entry) {
      if (!entry || !entry.el) return '';
      const s = shownOf(entry);
      if (s) entry.el.setAttribute(STATE, s);
      else entry.el.removeAttribute(STATE);
      return s;
    }
    /* Whether the message box's Enter and number keys leave request `entry` alone: while it is folded. */
    const keepsKeys = (entry) => shownOf(entry) === FOLDED;
    /* Whether key event `e` would answer a folded card on the page: Enter in the empty box, a number key in the box or
       out of every text field. It is kept from the page's own keys, the box typing the number; Enter in the empty box
       then does nothing, as the panel's. */
    const answers = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false;
      if (e.key === 'Enter') return !e.shiftKey && e.target === o.box && !String(o.box.value || '').trim();
      return /^[1-9]$/.test(e.key) && (e.target === o.box || !inTextField(e.target));
    };
    /* The parts of card `entry` Up and Down go round, as the panel's: its answers shown that can be pressed, then its box
       for other words; and the one lit among them, where they start from. */
    const shown = (e) => !!e && !e.hidden && !e.disabled && (typeof e.getClientRects !== 'function' || e.getClientRects().length > 0);
    function answersOf(entry) {
      const list = [...entry.el.querySelectorAll('.perm-actions button[data-decision]')].filter(shown);
      if (shown(entry.denyBox)) list.push(entry.denyBox);
      return list;
    }
    function litOf(entry, list) {
      if (entry.lit === 'reason' && list.includes(entry.denyBox)) return list.indexOf(entry.denyBox);
      const i = list.findIndex((b) => b.classList && b.classList.contains('primary'));
      return i >= 0 ? i : 0;
    }
    /* Up or Down (`key`) from part `from` of the card's list, or from the one lit: the focus to the next one round. */
    function step(entry, from, key) {
      const list = answersOf(entry);
      if (!list.length) return false;
      const at = from >= 0 ? from : litOf(entry, list);
      list[(at + (key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus();
      return true;
    }
    /* The requests a message was sent under while they were over the box: Up in the empty box is then the box's own. */
    const sentUnder = new Set();
    const routed = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    /* Key event `e` from the box handed on to part `to` of the card, as the panel's box hands a key to its card: the
       focus to that part, and the key again there, for the card's own keys to take. */
    function handOn(e, to) {
      routed(e);
      to.focus({ preventScroll: true });
      const K = o.doc.defaultView && o.doc.defaultView.KeyboardEvent;
      if (K) to.dispatchEvent(new K('keydown', { key: e.key, code: e.code || e.key, bubbles: true, cancelable: true }));
    }
    const isAsk = (entry) => !!entry && !!entry.item && entry.item.kind === 'question';
    /* Where Shift+Tab in the message box puts the focus on card `entry`, as the panel's: its first part shown that
       opens something and is shut, the fold button of a folded card among them (shiftTabTo); else, on a request's
       card, the answer lit, Shift+Tab then going on through the card's command or change box and its fold button, and
       out of the card; else the card. */
    function shiftTabLanding(entry) {
      const shut = shiftTabTo(entry.el);
      if (shut && shut !== entry.el) return shut;
      if (!isAsk(entry) && typeof entry.el.querySelectorAll === 'function') {
        const list = answersOf(entry);
        if (list.length) return list[litOf(entry, list)];
      }
      return entry.el;
    }
    o.doc.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || !firstEntry || !firstEntry.el) return;
      const state = stateOf(first);
      if (!state) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing;
      const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      /* Over the box, Esc and the arrows in the empty box are the card's, as the panel gives them to its card: a
         request's card takes them itself, a question's where it puts the focus (askLanding). */
      if (state === OVER && e.target === o.box && plain && !o.holds() && !(o.listOpen && o.listOpen())) {
        const ask = isAsk(firstEntry);
        if (e.key === 'Escape' && !e.repeat) { handOn(e, ask ? askLanding(firstEntry) : firstEntry.el); return; }
        if (arrow && !(e.key === 'ArrowUp' && sentUnder.has(first))) {
          if (ask) handOn(e, askLanding(firstEntry));
          else if (step(firstEntry, -1, e.key)) routed(e);
          return;
        }
      }
      /* On an open card the arrows go round its answers from its fold button, the card itself or an answer: on the card
         the focus is in, the one the keys answer (claude-card-gap.js keyCard), the first or another one waiting after it
         (cardAt), which is open unless folded. */
      const onCard = firstEntry.el.contains(e.target) ? firstEntry : (typeof o.cardAt === 'function' ? o.cardAt(e.target) : null);
      const open = onCard === firstEntry ? state === OVER || state === OPENED : !!onCard && !!onCard.el && !o.isFolded(idOf(onCard));
      if (open && arrow && plain) {
        const list = answersOf(onCard);
        const i = list.indexOf(e.target);
        const own = e.target === onCard.el || e.target === onCard.fold || (i >= 0 && !inTextField(e.target));
        if (own && step(onCard, i, e.key)) routed(e);
        return;
      }
      if (!overBox(state)) return;
      if (state === FOLDED && answers(e)) { if (e.key === 'Enter') e.preventDefault(); e.stopImmediatePropagation(); return; }
      /* Held from the box's own Shift+Tab too, which would move the permission mode on (chat.js stepMode). */
      if (shiftTab(e) && e.target === o.box) {
        routed(e);
        shiftTabLanding(firstEntry).focus();
        return;
      }
      if (firstEntry.el.contains(e.target) && !inTextField(e.target) && typesToBox(e) && o.box) o.box.focus();
    }, true);
    /* A message sent from the box, by Enter or by Ctrl+Enter, while the request that waits first is over the box: Up in
       the empty box is the box's own after it, as the panel's counts a send under its card, a question's aside. */
    function sent() {
      if (!first || stateOf(first) !== OVER) return;
      if (firstEntry && firstEntry.item && firstEntry.item.kind === 'question') return;
      sentUnder.add(first);
    }
    /* Whether a number key with the focus `active` answers the card waiting first, as the panel's while its card is over
       the box: from the box, once no list of it is open, while it is empty, or while it holds what it held when a card
       was last answered; null while no card is over the box or the focus is out of the box, the page's own rule then
       deciding. */
    function numberAnswers(active, listOpen) {
      if (!first || stateOf(first) !== OVER || active !== o.box) return null;
      if (listOpen) return false;
      return o.holds() ? answered : true;
    }
    /* The page received its whole view again (media/reset-dock.js): its cards are gone and the view's rows are drawn
       anew. If the request that waited first is still among the view's requests (`ids`), its state is kept, for its new
       card and for the request that waits after it; otherwise every state this file keeps starts over, as for another
       conversation. */
    function forget(ids) {
      firstEntry = null;
      if (first && ids && typeof ids.has === 'function' && ids.has(first)) return;
      states.clear();
      sentUnder.clear();
      first = '';
      answered = false;
      painted = { id: '', state: '' };
    }
    return { sync, paint, folded, stateOf, shownOf, keepsKeys, sent, numberAnswers, forget, edited: () => { answered = false; } };
  }


  return { FOLDED, OVER, OPENED, STATE, COVERED, BACK, TO_REQUEST, firstState, foldTo, overBox, boxWords, sitWords, typesToBox, shiftTab, shiftTabTo, askLanding, create };
}));
