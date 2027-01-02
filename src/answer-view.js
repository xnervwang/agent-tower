// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Answer view, beside the Conversations tree in the same panel tab: the question clicked in the tree, the row it is
 * on, and a box to answer it in, several lines long. Sending hands the answer to src/answers.js, which gets it to the
 * window showing that conversation. What was typed and not sent is kept for each question while the window is open.
 *
 * Only an answer known to have been submitted clears its draft, and only while the box still holds exactly what was
 * sent: the reader can keep typing while one is on its way, and what they typed next is theirs. While one is on its
 * way, Send is disabled for that question, so a second click cannot send it twice. The page also reports the reader's
 * time zone, which it alone knows in a remote window.
 *
 * The question itself is not this view's to keep. The row it is on belongs to a plan another process writes, so the
 * wording can change, the row can be finished and the conversation can stop while the question sits here. revise() is
 * how the Conversations tree says what the row looks like now, and a row that is no longer asking is shown as one that
 * cannot be answered rather than quietly taking an answer to a question nobody is asking.
 *
 * When a conversation's row is clicked and its source supports briefs, it shows that conversation instead (showBrief),
 * on a page src/brief.js builds. reviseBrief() updates it on each pass of the tree, as revise() does for a question.
 * While a brief is up, the view is titled Brief instead of the name package.json gives it.
 *
 * A supervisor can suggest an answer (suggest()): it becomes the question's draft unless the reader has typed or cleared
 * one, and the reader may change it and send it as their own.
 *
 * A question whose conversation is not running can be answered too: the host opens the conversation first (state
 * 'opening', which counts as on its way), and sends the answer once the conversation can take it.
 *
 * Between the question and the box, the view lists the answers sent from the Answer view of any window on this machine
 * to this asking of the question, oldest first, each with when it was sent and what became of it. They come from the
 * record of those answers (src/answer-log.js), to which each sending here is added (begin()) and whose state follows
 * its outcome (setState()); the host reads the other windows' part again when it changes and says so (logChanged()).
 * The list stays once the row stops asking, under a line that says so. A row that asks something else, or the same
 * words again later, is a new question, as for the status line, and starts with an empty list but for an answer still
 * on its way to those same words.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { textFor } = require('./conversations-text');
const { page } = require('./brief');
const { keyPart } = require('./sources');
const { AnswerLog } = require('./answer-log');
const editMenu = require('./edit-menu');

/* How many questions' drafts are kept. A draft is only ever dropped to keep this from growing without end in a window
   left open for days, and the oldest goes first. */
const KEEP_DRAFTS = 200;
/* The states of an answer on its way, and those of one listed without the colour of a failure. */
const ON_ITS_WAY = ['waiting', 'opening'];
const NOT_FAILED = ['submitted', 'drafted', 'sentFromBox', 'editedInBox', 'uncertain', 'lost', ...ON_ITS_WAY];

/* How a question is named: its source, its conversation and its row. Encoded so that two different triples cannot
   give the same name. */
const questionKey = (sourceId, sessionId, row) => keyPart(sourceId || '') + '/' + keyPart(sessionId) + '/' + row;

/* The chat pages' keys of a box of several lines (chat/media/enter-keys.js), embedded in the view's page, which loads
   no file of its own; read once. */
let enterKeysText = null;
const enterKeys = () => {
  if (enterKeysText === null) {
    try { enterKeysText = fs.readFileSync(path.join(__dirname, '..', 'chat', 'media', 'enter-keys.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { enterKeysText = ''; }
  }
  return enterKeysText;
};
/* The editing keys and the right-click menu of the box, which every page's boxes share (chat/media/edit-keys.js),
   embedded the same way; read once. */
let editKeysText = null;
const editKeys = () => {
  if (editKeysText === null) {
    try { editKeysText = fs.readFileSync(path.join(__dirname, '..', 'chat', 'media', 'edit-keys.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { editKeysText = ''; }
  }
  return editKeysText;
};

class AnswerView {
  /** `send(question, text)` sends an answer, `open(target)` goes to a conversation, `age(ms)` says how long ago,
      `clock(ms)` gives the reader's local time and `onTimeZone(zone)` hears the reader's time zone. `log` is the record
      of the answers sent (src/answer-log.js AnswerLog), one in memory alone when not given. */
  constructor({ send, open, age, clock, onTimeZone = () => {}, log = null }) {
    this.send = send;
    this.open = open;
    this.age = age;
    this.clock = clock;
    this.onTimeZone = onTimeZone;
    this.log = log || new AnswerLog();
    /* The record's id of each sending (begin()), by ticket, and where each question is: { sourceId, sessionId, row }. */
    this.entries = new Map();
    this.where = new Map();
    /* The list last shown, so that a change in the record repaints only when it changes the list. */
    this.shownLog = '';
    this.view = null;
    this.lang = 'en';
    this.current = null;
    this.restricted = false;
    this.drafts = new Map();
    this.states = new Map();
    /* What was sent for each question, so a draft is cleared only if it is still that text. */
    this.sent = new Map();
    /* What each state was recorded against, as { question, since }: a row asked something else now, or the same words
       again later, is a different question, and the outcome of the last one does not belong to it (ask()). */
    this.asked = new Map();
    /* Which sending each question's state belongs to. The key is the row, and an answer to what the row asked before
       can still be on its way when it asks something new and that is answered too; its outcome is not this one's. */
    this.tickets = new Map();
    this.ticketSeq = 0;
    /* Each question's suggested answer: { text, question, from }. */
    this.suggested = new Map();
  }

  /* Remembers the keys whose drafts and states may be kept, oldest first. */
  trim() {
    for (const map of [this.drafts, this.states, this.sent, this.asked, this.tickets, this.suggested, this.entries, this.where]) {
      while (map.size > KEEP_DRAFTS) {
        const oldest = map.keys().next();
        if (oldest.done) break;
        map.delete(oldest.value);
      }
    }
  }

  resolveWebviewView(view) {
    this.view = view;
    /* html before options: setting options reloads the current page, which before any html is an empty one without a
       content security policy, and VS Code reports that. */
    view.webview.html = this.html();
    view.webview.options = { enableScripts: true };
    this.shownBrief = '';
    const menu = editMenu.watch(view.webview);
    view.webview.onDidReceiveMessage((m) => this.receive(m));
    view.onDidDispose(() => { menu.dispose(); if (this.view === view) this.view = null; });
    this.paint();
  }

  receive(m) {
    if (m && m.type === 'tz' && typeof m.timeZone === 'string' && m.timeZone.length <= 64) {
      try { this.onTimeZone(m.timeZone); } catch (_) { /* the host's own zone stays */ }
      return;
    }
    if (!m) return;
    /*
     * A draft is kept for whichever question it names, not only for the one on screen. In a remote window the page's
     * last keystrokes can still be on their way when the reader clicks the next question, and a draft thrown away
     * because it arrived a moment late is text the reader typed and would not find again.
     */
    if (m.type === 'draft' && typeof m.text === 'string' && typeof m.key === 'string' && this.drafts.has(m.key)) {
      this.drafts.set(m.key, m.text);
      return;
    }
    if (!this.current || m.key !== this.current.key) return;
    if (this.current.mode === 'brief') {
      if (m.type === 'open' && this.current.open) this.open(this.current.open);
      return;
    }
    if (m.type === 'draft' && typeof m.text === 'string') {
      this.drafts.set(m.key, m.text);
      this.trim();
    } else if (m.type === 'send' && typeof m.text === 'string' && m.text.trim() && !this.current.gone && !this.restricted
      && !this.sending(m.key)) {
      this.drafts.set(m.key, m.text);
      this.sent.set(m.key, m.text);
      this.suggested.delete(m.key);
      this.trim();
      this.send(this.current, m.text);
    } else if (m.type === 'open' && this.current.open) {
      this.open(this.current.open);
    }
  }

  /** Shows `q`, a question from the Conversations tree, ready to be answered. */
  show(q) {
    if (!q || !q.sessionId || !q.row) return;
    const key = questionKey(q.sourceId, q.sessionId, q.row);
    this.current = Object.assign({}, q, { key });
    this.ask(key, q);
    this.place(key, q);
    if (!this.drafts.has(key)) this.drafts.set(key, '');
    this.trim();
    /* What the other windows have sent may have changed while no question was on screen. */
    try { this.log.read(); } catch (_) { /* listed as last read */ }
    this.paint(true);
  }

  /* Remembers where question `key` is, for the record of the answers sent to it. */
  place(key, q) {
    this.where.delete(key);
    this.where.set(key, { sourceId: q.sourceId || '', sessionId: q.sessionId, row: String(q.row) });
  }

  /*
   * What the Conversations tree now says about the question on screen. `find(key)` gives the question as it stands, or
   * nothing when that row is no longer asking: the agent reworded it, finished the row, or the conversation stopped.
   */
  revise(find) {
    if (!this.current || this.current.mode === 'brief') return;
    let fresh = null;
    try { fresh = find(this.current.key); } catch (_) { fresh = null; }
    if (!fresh) {
      if (!this.current.gone) {
        this.current = Object.assign({}, this.current, { running: false, gone: true });
        this.paint();
      } else if (this.age(this.current.since) !== this.shownAge) this.paint();
      return;
    }
    const next = Object.assign({}, fresh, { key: this.current.key, gone: false });
    const was = this.current;
    /* The page says how long ago the question was asked, so it is redrawn when that age changes, even if nothing
       else has. */
    const same = ['question', 'rowTitle', 'note', 'detail', 'running', 'since', 'conversation']
      .every((k) => next[k] === was[k]) && !was.gone && this.age(next.since) === this.shownAge;
    this.current = next;
    this.ask(next.key, next);
    if (!same) this.paint();
  }

  /*
   * Records what row `key` asks now, from `q` as the Conversations tree gives it. A row asks one question at a time, and
   * the key is the row. A row that has gone on to ask something else, or that asks the same words again later (its
   * `since` is when it was asked), is a question of its own, so the outcome recorded against the last one is dropped;
   * the draft stays, since the reader typed it and only they can say whether it still fits. An answer still on its way
   * when the same words are asked again keeps its outcome: it answers those words as they are asked now. The list of
   * answers goes the same way (answer-log.js answersOf()).
   */
  ask(key, q) {
    const now = { question: q.question || '', since: Number(q.since) || 0 };
    const was = this.asked.get(key);
    if (was && (was.question !== now.question || (was.since !== now.since && !this.sending(key)))) {
      this.states.delete(key);
      this.sent.delete(key);
      this.tickets.delete(key);
    }
    this.asked.set(key, now);
  }

  /**
   * Makes `text` the draft of question `q` (as the Conversations tree gives it), suggested by the supervisor whose
   * title is `from`. Returns { outcome, reason }: 'drafted'; 'kept' when the reader has typed or cleared the draft
   * since, so it stays theirs; 'notReceived' in Restricted Mode or while an answer to it is on its way.
   */
  suggest(q, text, from = '') {
    const key = questionKey(q.sourceId, q.sessionId, q.row);
    if (this.restricted) return { outcome: 'notReceived', reason: 'this window is in Restricted Mode' };
    if (this.sending(key)) return { outcome: 'notReceived', reason: 'an answer to it is on its way' };
    const now = this.drafts.get(key) || '';
    const before = this.suggested.get(key);
    if (before ? now !== before.text : now.trim() !== '') return { outcome: 'kept', reason: 'the user has written their own answer to it' };
    this.drafts.set(key, text);
    this.suggested.set(key, { text, question: q.question || '', from: String(from || '') });
    /* The status line reports the last answer; left in place, it would seem to report this draft. */
    this.states.delete(key);
    if (!this.asked.has(key)) this.asked.set(key, { question: q.question || '', since: Number(q.since) || 0 });
    this.place(key, q);
    this.trim();
    if (this.view && this.current && this.current.key === key && this.current.mode !== 'brief') {
      this.view.webview.postMessage({ type: 'suggest', key, text, old: now });
      this.paint();
    }
    return { outcome: 'drafted', reason: '' };
  }

  /*
   * Drops each suggestion whose row no longer asks the question it was made for; `find(key)` is as in revise(). Its
   * draft goes too, unless the reader has changed it.
   */
  prune(find) {
    for (const [key, s] of [...this.suggested]) {
      let fresh = null;
      try { fresh = find(key); } catch (_) { fresh = null; }
      if (fresh && (fresh.question || '') === s.question) continue;
      this.suggested.delete(key);
      if (this.drafts.get(key) !== s.text) continue;
      this.drafts.set(key, '');
      if (this.view && this.current && this.current.key === key) this.view.webview.postMessage({ type: 'clear', key, text: s.text });
    }
  }

  /** Shows `b`, a conversation from the Conversations tree (briefOf in src/conversations-view.js). */
  showBrief(b) {
    if (!b || !b.key || !b.sessionId) return;
    this.current = Object.assign({}, b, { mode: 'brief', gone: false });
    this.shownBrief = '';
    this.paint();
  }

  /*
   * `find(key)` returns the latest data for the conversation on screen, or null once it has left the list; the last
   * page then stays up with a line saying so.
   */
  reviseBrief(find) {
    if (!this.current || this.current.mode !== 'brief') return;
    let fresh = null;
    try { fresh = find(this.current.key); } catch (_) { fresh = null; }
    this.current = fresh ? Object.assign({}, fresh, { mode: 'brief', gone: false })
      : Object.assign({}, this.current, { running: false, gone: true });
    this.paint();
  }

  setLanguage(lang) {
    if (lang === this.lang) return;
    this.lang = lang;
    if (this.view) this.view.webview.html = this.html();
    this.shownBrief = '';
    this.paint();
  }

  /** Puts the caret in the box of the question on screen. Called once the view has the focus: the box show() focuses
      while VS Code is still moving the focus to the view does not keep it, and the page's body has the focus instead. */
  focusBox() {
    if (!this.view || !this.current || this.current.mode === 'brief') return;
    this.view.webview.postMessage({ type: 'focus', key: this.current.key });
  }

  setRestricted(on) {
    if (!!on === this.restricted) return;
    this.restricted = !!on;
    this.paint();
  }

  sending(key) {
    const st = this.states.get(key);
    return !!(st && (st.kind === 'waiting' || st.kind === 'opening'));
  }

  /** Marks an answer to question `key` as on its way, or as waiting for its conversation to open (`kind` 'opening'), and
      returns the ticket its outcome is to come back with. */
  begin(key, kind = 'waiting') {
    const ticket = ++this.ticketSeq;
    this.tickets.set(key, ticket);
    this.note(key, kind, ticket);
    this.setState(key, { kind }, ticket);
    return ticket;
  }

  /* Adds the answer being sent for question `key`, the text receive() kept for it, to the record, in state `kind`;
     the record's id goes with `ticket` when there is one. */
  note(key, kind, ticket) {
    const text = String(this.sent.get(key) || '').trim();
    const where = this.where.get(key), asked = this.asked.get(key);
    if (!text || !where || !asked) return;
    try {
      const id = this.log.add(Object.assign({}, where, { question: asked.question, since: asked.since, text, kind }));
      if (ticket !== undefined) { this.entries.set(ticket, id); this.trim(); }
    } catch (_) { /* the list goes without it */ }
  }

  /*
   * Records what became of the answer of `ticket` (`state` as in setState()) without saying so on the status line: for
   * an answer whose outcome the view does not show there, such as one whose window is closing.
   */
  record(ticket, state) {
    this.mark(ticket, state);
    this.logChanged();
  }

  /* Puts the outcome of the answer of `ticket` in the record. */
  mark(ticket, state) {
    const id = ticket !== undefined ? this.entries.get(ticket) : undefined;
    if (!id) return;
    /* An answer that was not sent and not put on the clipboard. */
    const kind = ['notReceived', 'error'].includes(state.kind) && state.copied === false ? 'withdrawn' : state.kind;
    try { this.log.update(id, { kind, reason: state.reason || '' }); } catch (_) { /* the list keeps the last state */ }
  }

  /** Whether the record matters to the view now: a question is on screen and it is not in Restricted Mode. */
  wantsLog() {
    return !!this.current && this.current.mode !== 'brief' && !this.restricted;
  }

  /** The record has changed (another window has sent, or has its outcome): repaints if the list on screen changes. */
  logChanged() {
    if (!this.wantsLog() || !this.view) return;
    if (JSON.stringify(this.answersShown(this.current, textFor(this.lang))) !== this.shownLog) this.paint();
  }

  /** Whether `ticket` still belongs to the answer being sent for question `key`: false once the row asks something
      else. */
  holds(key, ticket) {
    return this.tickets.get(key) === ticket;
  }

  /**
   * Shows the outcome of the answer to question `key`, and clears its draft once it was submitted and the box still
   * holds the text that was sent. Anything typed while the answer was on its way is a draft of its own and is kept.
   * With a `ticket` (begin()), an outcome for any other sending of that question, or for what the row asked before, is
   * not shown.
   */
  setState(key, state, ticket) {
    /* One that failed and was not put on the clipboard is withdrawn: the window took it back because its row stopped
       asking before any window took it (src/views.js finish), and the status line says that, not "copied". */
    if (['notReceived', 'error'].includes(state.kind) && state.copied === false) state = Object.assign({}, state, { kind: 'withdrawn' });
    /* The record follows the answer's outcome also once the row asks something else: other windows may still show
       what it asked. One that failed before it got a ticket is recorded as it is. */
    if (ticket !== undefined) this.mark(ticket, state);
    else if (!ON_ITS_WAY.includes(state.kind)) this.note(key, state.copied === false ? 'withdrawn' : state.kind);
    if (ticket !== undefined && this.tickets.get(key) !== ticket) return;
    this.states.set(key, Object.assign({ at: Date.now() }, state));
    if (state.kind === 'submitted') {
      const text = this.sent.get(key);
      this.sent.delete(key);
      if (text !== undefined && this.drafts.get(key) === text) {
        this.drafts.set(key, '');
        if (this.view && this.current && this.current.key === key) this.view.webview.postMessage({ type: 'clear', key, text });
      }
    }
    this.trim();
    if (this.current && this.current.key === key) this.paint();
  }

  /* The list of answers of the question on screen, for the page: { head, gone, items: [{ when, text, failed }] }. In
     Restricted Mode the record is not read, and only this window's answers are listed. */
  answersShown(q, t) {
    let list = [];
    try { list = this.log.answersOf(q); } catch (_) { list = []; }
    const items = list.map((a) => ({
      when: t.answerLogState(a.kind, a.at ? this.clock(a.at) : ''),
      text: a.text,
      failed: !NOT_FAILED.includes(a.kind),
    }));
    return { head: t.answerLog, gone: q.gone && items.length ? t.answerGone : '', items };
  }

  paint(focus) {
    if (!this.view) return;
    const t = textFor(this.lang);
    const q = this.current;
    /* undefined gives the view back its name from package.json. The check reads the view's own title, since a view
       VS Code resolves again starts with the title last set on it, not with that name. */
    const title = q && q.mode === 'brief' ? t.briefTitle : undefined;
    if (this.view.title !== title) this.view.title = title;
    if (!q) { this.view.webview.postMessage({ type: 'empty', text: t.answerEmpty }); return; }
    if (q.mode === 'brief') {
      const shown = page(q, t, this.age);
      const said = JSON.stringify(shown);
      if (said !== this.shownBrief) { this.shownBrief = said; this.view.webview.postMessage(shown); }
      return;
    }
    this.shownBrief = '';
    const state = this.states.get(q.key);
    /* An answer left in the input box that its chat page then sent from there, in this window or another (the record's
       word, answer-log.js), is reported as sent from the box. */
    let box = null;
    if (state && state.kind === 'drafted') {
      try { box = this.log.boxSentOf(this.entries.get(this.tickets.get(q.key))); } catch (_) { box = null; }
    }
    /* It was sent, so the box is cleared as for an answer the conversation took, while it still holds what was sent. */
    if (box) {
      const text = this.sent.get(q.key);
      this.sent.delete(q.key);
      if (text !== undefined && this.drafts.get(q.key) === text) {
        this.drafts.set(q.key, '');
        this.view.webview.postMessage({ type: 'clear', key: q.key, text });
      }
    }
    const ago = this.age(q.since);
    this.shownAge = ago;
    const hint = this.suggested.get(q.key);
    const log = this.answersShown(q, t);
    this.shownLog = JSON.stringify(log);
    this.view.webview.postMessage({
      type: 'show',
      key: q.key,
      focus: !!focus,
      conversation: q.conversation || '',
      row: t.answerRow(q.row, q.rowTitle || '', ago),
      gone: q.gone ? t.answerGone : '',
      question: q.question || '',
      note: q.note || '',
      detail: q.detail || '',
      draft: this.drafts.get(q.key) || '',
      suggested: hint ? hint.text : '',
      suggestedBy: hint ? t.answerSuggested(hint.from) : '',
      running: !!q.running && !this.restricted,
      can: !q.gone && !this.restricted,
      busy: this.sending(q.key),
      notRunning: this.restricted ? t.answerRestricted : q.gone ? t.answerGone : t.answerNotRunning,
      status: box ? t.answerState(box.edited ? 'editedInBox' : 'sentFromBox', this.clock(box.at), '')
        : state ? t.answerState(state.kind, this.clock(state.at), state.reason || '') : '',
      failed: !!(state && !['submitted', 'drafted', 'waiting', 'opening'].includes(state.kind)),
      log,
    });
  }

  html() {
    const t = textFor(this.lang);
    const nonce = crypto.randomBytes(16).toString('base64');
    const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
    const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
  html, body { height: 100%; margin: 0; }
  /* VS Code's style for a webview gives html a scrollbar-color, and with one set Chromium draws its own scroll bar,
     arrows and all, instead of the thin bar of that style's ::-webkit-scrollbar rules. */
  html { scrollbar-color: auto; }
  body { box-sizing: border-box; padding: 6px 10px; display: flex; flex-direction: column; gap: 6px;
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); }
  /* VS Code keeps views side by side in a panel at a minimum width; in a panel narrower than they need, it lays them
     out wider anyway and the panel cuts off their right end. The page cannot see that cut, so close to that minimum it
     keeps a wider margin on the right. */
  @media (max-width: 240px) { body { padding-right: 26px; } }
  #empty { color: var(--vscode-descriptionForeground); margin-top: 4px; }
  /* Like the brief, the question scrolls inside the page's margins: a scroll bar of the whole page would sit in the
     strip a panel can cut off. */
  #main { display: none; flex-direction: column; gap: 6px; flex: 1; min-height: 0; overflow: auto; }
  #conversation { font-weight: 600; }
  #row { color: var(--vscode-descriptionForeground); }
  /* A question no longer asked says so here as well as on the status line: in a low panel the status line is below what
     the view shows, and the question would read as one still waiting for an answer. */
  #gone { color: var(--vscode-editorWarning-foreground, var(--vscode-descriptionForeground)); }
  #question { white-space: pre-wrap; }
  #suggested { color: var(--vscode-descriptionForeground); font-style: italic; }
  #suggested:empty { display: none; }
  /* The answers sent to the question. The list shows about six lines, fewer in a low view, and scrolls past that, so
     that a long one does not push the box down. While it scrolls, a line above and below shows where it is cut. */
  #log { flex: none; display: none; flex-direction: column; gap: 2px; }
  #loghead { color: var(--vscode-descriptionForeground); }
  #loggone { color: var(--vscode-editorWarning-foreground, var(--vscode-descriptionForeground)); }
  #loggone:empty { display: none; }
  #logitems { display: flex; flex-direction: column; gap: 4px; line-height: 1.4; max-height: min(calc(6 * 1.4em), 30vh); overflow-y: auto; }
  #logitems.scrolls { padding: 2px 0; border-top: 1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent));
    border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent)); }
  .sent { flex: none; }
  .sentwhen { color: var(--vscode-descriptionForeground); }
  .sentwhen.failed { color: var(--vscode-errorForeground); }
  .senttext { white-space: pre-wrap; overflow-wrap: anywhere; padding-left: 6px;
    border-left: 2px solid var(--vscode-textBlockQuote-border, var(--vscode-descriptionForeground)); }
  details { color: var(--vscode-descriptionForeground); }
  details div { white-space: pre-wrap; max-height: 8em; overflow: auto; }
  textarea { flex: 1; min-height: 4em; resize: none; box-sizing: border-box; width: 100%; padding: 4px 6px;
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); }
  textarea:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  textarea:disabled { opacity: 0.5; cursor: default; }
  /* The status keeps at least 60% of the bar's width, so in a narrow view it moves to a line of its own above the
     buttons, and the buttons wrap to the right instead of running out of the view. */
  #bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px 8px; }
  #bar button { flex: none; max-width: 100%; }
  #status { flex: 1 1 60%; min-width: 0; overflow-wrap: anywhere; color: var(--vscode-descriptionForeground); }
  #status:empty { display: none; }
  #status.failed { color: var(--vscode-errorForeground); }
  /* Dark Modern gives a secondary button no background, only the border VS Code draws round its own buttons. */
  button { font-family: inherit; font-size: inherit; padding: 2px 9px; border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 2px; cursor: pointer; color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground);
    border-color: var(--vscode-button-secondaryBorder, var(--vscode-button-border, transparent)); }
  button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  button:disabled { opacity: 0.5; cursor: default; }
  #brief { display: none; flex-direction: column; gap: 8px; flex: 1; min-height: 0; overflow: auto; }
  /* The brief's title likewise keeps some width; the button moves under it when both do not fit. */
  #bhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px 8px; }
  #bhead button { flex: none; max-width: 100%; }
  #btitle { flex: 1 1 8em; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  #bsections { display: flex; flex-direction: column; gap: 8px; }
  .head { font-weight: 600; }
  .when, .label, #bgone { color: var(--vscode-descriptionForeground); font-weight: normal; }
  .when { margin-left: 6px; }
  .label { margin-right: 4px; }
  .auto { color: var(--vscode-descriptionForeground); font-style: italic; }
  .stale { color: var(--vscode-editorWarning-foreground, var(--vscode-descriptionForeground)); }
  .line { white-space: pre-wrap; overflow-wrap: anywhere; }
  #blive { color: var(--vscode-charts-blue, var(--vscode-foreground)); }
</style></head><body>
<div id="empty">${attr(t.answerEmpty)}</div>
<div id="main">
  <div id="conversation"></div>
  <div id="row"></div>
  <div id="gone" style="display: none"></div>
  <div id="question"></div>
  <details id="more"><summary>${attr(t.answerMore)}</summary><div id="detail"></div></details>
  <div id="log"><div id="loggone"></div><div id="loghead"></div><div id="logitems"></div></div>
  <div id="suggested"></div>
  <textarea id="text" placeholder="${attr(t.answerPlaceholder)}"></textarea>
  <div id="bar"><span id="status"></span>
    <button id="open" class="secondary">${attr(t.answerOpen)}</button>
    <button id="send">${attr(t.answerSend)}</button></div>
</div>
<div id="brief">
  <div id="bhead"><span id="btitle"></span><button id="bopen" class="secondary">${attr(t.answerOpen)}</button></div>
  <div id="bgone"></div>
  <div id="blive"></div>
  <div id="bsections"></div>
</div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  let key = '', can = false, busy = false, suggested = '', suggestedBy = '';
  const placeholder = $('text').placeholder;
  /* The line naming who suggested the answer is wrong once the reader edits the text. */
  const hint = () => { $('suggested').textContent = suggested && $('text').value === suggested ? suggestedBy : ''; };
  const ready = () => { $('send').disabled = !can || busy || !$('text').value.trim(); hint(); };
  const send = () => { if (!$('send').disabled) vscode.postMessage({ type: 'send', key, text: $('text').value }); };
  $('text').addEventListener('input', () => { ready(); vscode.postMessage({ type: 'draft', key, text: $('text').value }); });
  /* Alt+Enter (Option+Enter on a Mac) starts a new line, as in the chat pages' boxes (EnterKeys, embedded below). */
  $('text').addEventListener('keydown', (e) => {
    if (window.EnterKeys && window.EnterKeys.altEnterIn(e, $('text'), document)) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
  });
  $('send').addEventListener('click', send);
  $('open').addEventListener('click', () => vscode.postMessage({ type: 'open', key }));
  $('bopen').addEventListener('click', () => vscode.postMessage({ type: 'open', key }));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const brief = (m) => {
    $('btitle').textContent = m.title;
    $('bgone').textContent = m.gone; $('bgone').style.display = m.gone ? '' : 'none';
    $('blive').textContent = m.live; $('blive').style.display = m.live ? '' : 'none';
    const box = $('bsections');
    box.textContent = '';
    for (const s of m.sections) {
      const sec = el('div', 'section');
      const head = el('div', 'head', s.head);
      if (s.when) head.appendChild(el('span', 'when', s.when));
      sec.appendChild(head);
      if (s.auto) sec.appendChild(el('div', 'auto', m.auto));
      if (s.stale) sec.appendChild(el('div', 'stale', s.stale));
      for (const l of s.lines) {
        const line = el('div', 'line');
        if (l.label) line.appendChild(el('span', 'label', l.label));
        line.appendChild(document.createTextNode(l.text));
        sec.appendChild(line);
      }
      box.appendChild(sec);
    }
  };
  /* The answers sent to the question, scrolled to the newest when one is added or the question changes, and left where
     the reader scrolled them otherwise. */
  let listed = { key: '', count: 0 };
  const sentList = (m) => {
    const log = m.log || { items: [] };
    $('log').style.display = log.items.length ? 'flex' : 'none';
    $('loghead').textContent = log.head || '';
    $('loggone').textContent = log.gone || '';
    const box = $('logitems');
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 4;
    box.textContent = '';
    for (const a of log.items) {
      const item = el('div', 'sent');
      item.appendChild(el('div', a.failed ? 'sentwhen failed' : 'sentwhen', a.when));
      item.appendChild(el('div', 'senttext', a.text));
      box.appendChild(item);
    }
    edge();
    if (m.key !== listed.key || log.items.length > listed.count || atEnd) box.scrollTop = box.scrollHeight;
    listed = { key: m.key, count: log.items.length };
  };
  /* Measured without the lines, which take room of their own. A view made lower or higher can start or stop the
     list's scrolling. */
  const edge = () => {
    const box = $('logitems');
    box.className = '';
    box.className = box.scrollHeight > box.clientHeight + 1 ? 'scrolls' : '';
  };
  window.addEventListener('resize', edge);
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    /* Cleared only while the box still holds what was sent: anything typed since belongs to the reader. */
    if (m.type === 'clear') { if (m.key === key && $('text').value === m.text) { $('text').value = ''; ready(); } return; }
    if (m.type === 'suggest') { if (m.key === key && $('text').value === m.old) { $('text').value = m.text; ready(); } return; }
    if (m.type === 'focus') { if (m.key === key && can) $('text').focus(); return; }
    if (m.type === 'empty') {
      $('main').style.display = 'none'; $('brief').style.display = 'none'; $('empty').style.display = ''; $('empty').textContent = m.text;
      return;
    }
    if (m.type === 'brief') {
      $('empty').style.display = 'none'; $('main').style.display = 'none'; $('brief').style.display = 'flex';
      key = m.key;
      brief(m);
      return;
    }
    if (m.type !== 'show') return;
    $('empty').style.display = 'none';
    $('brief').style.display = 'none';
    $('main').style.display = 'flex';
    const fresh = m.key !== key;
    key = m.key;
    can = m.can;
    busy = m.busy;
    $('conversation').textContent = m.conversation;
    $('row').textContent = m.row;
    $('gone').textContent = m.gone || '';
    /* With answers listed, the line that the row no longer asks heads the list instead. */
    $('gone').style.display = m.gone && !(m.log && m.log.gone) ? '' : 'none';
    $('question').textContent = m.question;
    sentList(m);
    const more = [m.note, m.detail].filter(Boolean).join('\\n\\n');
    $('more').style.display = more ? '' : 'none';
    $('detail').textContent = more;
    if (fresh) { $('text').value = m.draft; $('more').open = false; }
    suggested = m.suggested || '';
    suggestedBy = m.suggestedBy || '';
    $('text').disabled = !can;
    $('text').placeholder = can ? placeholder : '';
    $('status').textContent = !can ? m.notRunning : m.status || (m.running ? '' : m.notRunning);
    $('status').className = m.failed ? 'failed' : '';
    ready();
    if (m.focus && can) $('text').focus();
  });
  try { vscode.postMessage({ type: 'tz', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' }); } catch (_) { /* unknown */ }
</script>
<script nonce="${nonce}">${enterKeys()}</script>
<script nonce="${nonce}">${editKeys()}</script>
<script nonce="${nonce}">if (window.EditKeys) window.EditKeys.install(document, { mac: /Mac/.test((typeof navigator !== 'undefined' && navigator.platform) || ''), post: (m) => vscode.postMessage(m) });</script></body></html>`;
  }
}

module.exports = { AnswerView, questionKey };
