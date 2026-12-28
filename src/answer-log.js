// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record of the answers sent from the Answer view (src/answer-view.js), which every VS Code window on this machine
 * reads: each answer with its conversation (source and session id), its row, the question as it was asked, the answer
 * as typed, when it was sent and what became of it. The view lists from it the answers sent to the question on screen,
 * whichever window sent them. What reaches a conversation any other way (typed in its own box, or a message from
 * another conversation) is not in it.
 *
 * Each answer is a file of its own, <id>.json in ~/.agent-work-plan/answer-log (src/files.js sharedHome()), in a folder
 * readable by this user alone, as the answers folder beside it is (src/answers.js). Only the window that sent an answer
 * writes its file: when it is sent and each time its state changes, always whole (writeAtomic), so no two windows
 * write one file. Once an answer has its outcome its file does not change again. Any window removes the files past the
 * limits below. A file in a newer format is a newer build's, and is neither read nor removed.
 *
 * This window's own answers are also kept in memory and listed from there, with their latest state, whether or not the
 * folder could be written. A window that closes while one of its answers is on its way records what became of it
 * (close()); one that stopped without doing so leaves an answer on its way that will never move, and past STALE_MS it
 * is listed as such.
 *
 * An answer left in the conversation's input box ('drafted') can be sent from there later, from a chat page of this
 * extension, which may be in another window than the one that sent the answer. That page does not touch the answer's
 * file: it writes one of its own beside it, <id>.sent.json, naming the answer, its conversation, when it went and
 * whether it was changed in the box (markSent()), and the answer is listed as sent from the box. Such a file goes with
 * the answer it names, or once it is older than KEEP_MS.
 *
 * No editor API here: the tests load it directly.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { usableId } = require('./sources');
const { privateDir, writeAtomic } = require('./files');
const { message } = require('./answers');
const { LANGUAGES, textFor } = require('./conversations-text');

/* The folder in the shared home, and the format of its files. */
const DIR = 'answer-log';
const FORMAT = 1;
/* The answers kept of one question, the latest; the questions kept, those answered last; how long an answer is kept;
   and how long after its last answer a question no row asks any more is kept. */
const PER_QUESTION = 100;
const QUESTIONS = 200;
const KEEP_MS = 30 * 86400e3;
const GONE_MS = 86400e3;
/* An answer still on its way this long after it was sent belongs to a window that stopped without saying what became
   of it: none is on its way for more than about three minutes (src/window-open.js READY_MS, then src/answers.js TAKE_MS
   and SEND_MS). */
const STALE_MS = 10 * 60e3;
/* The least time between two removals of what is past the limits, and the age of a temporary file left by a writer that
   stopped halfway. */
const SWEEP_MS = 10 * 60e3;
const TMP_MS = 3600e3;
const MAX_TEXT = 20000;
const MAX_QUESTION = 4000;
const MAX_REASON = 200;
const MAX_ROW = 40;

/* An answer's states, as AnswerView.setState() has them, and 'withdrawn': not sent and not copied to the clipboard,
   such as one taken back because its window closed, or because its row asked something else before any window took
   it. */
const KINDS = ['waiting', 'opening', 'submitted', 'drafted', 'notReceived', 'uncertain', 'error', 'withdrawn'];
const ON_ITS_WAY = ['waiting', 'opening'];
const NAME = /^([0-9a-z]+-[0-9a-f]{8})\.json$/;
/* A chat page's word that an answer left in its box was sent from there. */
const SENT = /^([0-9a-z]+-[0-9a-f]{8})\.sent\.json$/;
const ID = /^[0-9a-z]+-[0-9a-f]{8}$/;
const NEWER = Symbol('newer');
/* The first line of the message the Answer view sends (conversations-text.js answerMessage), in each language: the row
   and the question are left open. */
const HEADS = LANGUAGES.map((lang) => {
  const head = textFor(lang).answerMessage('\u0001', '\u0002', '');
  const re = head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\u0001', '[^\\n]+?').replace('\u0002', '[\\s\\S]*?');
  return new RegExp('^' + re);
});

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
/* When an answer last changed. */
const lastOf = (e) => Math.max(e.at, e.done);
/* The question an answer belongs to, whichever asking of it. */
const questionOf = (e) => JSON.stringify([e.sourceId, e.sessionId, e.row, e.question]);

/* An answer as a file of `name` holds it, NEWER for one of a newer format, null for one that is not an answer. */
function entryOf(raw, name) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.format) || raw.format < 1) return null;
  if (raw.format > FORMAT) return NEWER;
  const m = NAME.exec(name);
  if (!m || raw.id !== m[1] || !usableId(raw.sourceId) || !usableId(raw.sessionId) || typeof raw.row !== 'string' || !raw.row
    || typeof raw.text !== 'string' || !KINDS.includes(raw.kind) || !(num(raw.at) > 0)) return null;
  return { format: FORMAT, id: raw.id, window: str(raw.window, 64), sourceId: raw.sourceId, sessionId: raw.sessionId,
    row: raw.row.slice(0, MAX_ROW), question: str(raw.question, MAX_QUESTION), since: num(raw.since), text: raw.text.slice(0, MAX_TEXT),
    at: num(raw.at), kind: raw.kind, reason: str(raw.reason, MAX_REASON), done: num(raw.done) };
}

/* A page's word as a file of `name` holds it: { id, window, entry, sourceId, sessionId, at, edited }, NEWER for one of
   a newer format, null for one that is not such a word. */
function markOf(raw, name) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.format) || raw.format < 1) return null;
  if (raw.format > FORMAT) return NEWER;
  const m = SENT.exec(name);
  if (!m || raw.id !== m[1] || typeof raw.entry !== 'string' || !ID.test(raw.entry) || !usableId(raw.sourceId) || !usableId(raw.sessionId)
    || !(num(raw.at) > 0)) return null;
  return { format: FORMAT, id: raw.id, window: str(raw.window, 64), entry: raw.entry, sourceId: raw.sourceId, sessionId: raw.sessionId,
    at: num(raw.at), edited: raw.edited === true };
}

/** Whether `text` begins as a message the Answer view sends does, in any language. */
function looksLikeAnswer(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n');
  return HEADS.some((re) => re.test(t));
}

/**
 * A chat page sent `text` from the box of conversation `sessionId`, whose source ids `sourceOk(sourceId)` accepts: if it
 * is an answer the Answer view left in that box (still 'drafted' in the record of folder `dir`, and not already said to
 * have gone), writes the file that says it went from there, and resolves with what it wrote, else with null. The text
 * is that answer when it is the message the Answer view sent (answers.js message()); one that keeps that message's
 * first line, naming the row and question, with the answer changed, is that answer changed there (`edited`). Of
 * several, one sent as it was goes before one changed, and the latest before the older. Never rejects.
 */
async function markSent(dir, { sessionId, sourceOk = () => true, text, window = '', now = Date.now() } = {}) {
  try {
    const sent = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!dir || !usableId(sessionId) || !looksLikeAnswer(sent)) return null;
    let names = [];
    try { names = await fs.promises.readdir(dir); } catch (_) { return null; }
    const said = new Set();
    const left = [];
    for (const n of names) {
      const s = SENT.exec(n);
      if (!s && !NAME.test(n)) continue;
      let raw;
      try { raw = JSON.parse(await fs.promises.readFile(path.join(dir, n), 'utf8')); } catch (_) { continue; }
      if (s) {
        const k = markOf(raw, n);
        if (k && k !== NEWER) said.add(k.entry);
        continue;
      }
      const e = entryOf(raw, n);
      let ours = false;
      try { ours = !!e && e !== NEWER && e.kind === 'drafted' && e.sessionId === sessionId && sourceOk(e.sourceId) === true; } catch (_) { ours = false; }
      if (ours) left.push(e);
    }
    const latest = (list) => list.filter((e) => !said.has(e.id)).sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))[0] || null;
    const same = latest(left.filter((e) => message(e.row, e.question, e.text) === sent));
    const changed = same ? null : latest(left.filter((e) => (sent + '\n').startsWith(message(e.row, e.question, '').trim() + '\n')));
    const e = same || changed;
    if (!e) return null;
    const mark = { format: FORMAT, id: now.toString(36) + '-' + crypto.randomBytes(4).toString('hex'), window: str(window, 64), entry: e.id,
      sourceId: e.sourceId, sessionId: e.sessionId, at: now, edited: !same };
    privateDir(dir);
    writeAtomic(path.join(dir, mark.id + '.sent.json'), JSON.stringify(mark), 0o600);
    return mark;
  } catch (_) { return null; }
}

/** Takes back `mark`, what markSent() wrote, for a message that came back to its page unsent. */
function unmark(dir, mark) {
  if (!dir || !mark || typeof mark.id !== 'string' || !ID.test(mark.id)) return;
  try { fs.unlinkSync(path.join(dir, mark.id + '.sent.json')); } catch (_) { /* gone already */ }
}

/*
 * The ids among answers `entries` that are past the limits at time `now`: older than KEEP_MS, past the PER_QUESTION
 * latest of their question, of a question past the QUESTIONS answered last, or of a question `asked(target)` says no
 * row asks any more and last answered more than GONE_MS ago. `asked` returns false only when it knows; target is
 * { sourceId, sessionId, row, question }.
 */
function expired(entries, now, asked = null) {
  const drop = new Set();
  const groups = new Map();
  for (const e of entries) {
    if (now - lastOf(e) > KEEP_MS) { drop.add(e.id); continue; }
    const k = questionOf(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const latest = (list) => Math.max(...list.map(lastOf));
  const order = [...groups.values()].sort((a, b) => latest(b) - latest(a));
  order.forEach((list, i) => {
    list.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
    let gone = i >= QUESTIONS;
    if (!gone && typeof asked === 'function' && now - latest(list) > GONE_MS) {
      const e = list[0];
      try { gone = asked({ sourceId: e.sourceId, sessionId: e.sessionId, row: e.row, question: e.question }) === false; } catch (_) { gone = false; }
    }
    list.forEach((e, n) => { if (gone || n >= PER_QUESTION) drop.add(e.id); });
  });
  return drop;
}

class AnswerLog {
  /** `windowId` names this window in what it writes; `say(line)` hears what went wrong. The record is only in memory
      until open() gives it its folder. */
  constructor({ windowId = '', now = Date.now, say = () => {} } = {}) {
    Object.assign(this, { windowId: String(windowId), now, say });
    this.dir = null;
    /* This window's answers, by id. */
    this.mine = new Map();
    /* What was read of each file in the folder, by name: { mtimeMs, size, entry }, entry null for a file that is not an
       answer and NEWER for one of a newer format. */
    this.files = new Map();
    /* The pages' words that an answer went from the box, by name: the word, null for a file that is not one, NEWER for
       one of a newer format. Such a file does not change, so it is read once. */
    this.marks = new Map();
    this.swept = 0;
  }

  /** Starts keeping the record in folder `dir`: writes what this window has so far, reads the folder, and removes what
      is past the limits. */
  open(dir) {
    if (!dir || this.dir === dir) return;
    this.dir = dir;
    this.files.clear();
    this.marks.clear();
    try { privateDir(dir); } catch (e) { this.say(`${dir}: ${(e && e.message) || e}`); }
    for (const e of this.mine.values()) this.write(e);
    this.sweep(null, true);
  }

  /** Records an answer this window is sending ({ sourceId, sessionId, row, question, since, text, kind, reason }), and
      returns its id. */
  add(a) {
    const at = this.now();
    const id = at.toString(36) + '-' + crypto.randomBytes(4).toString('hex');
    const kind = KINDS.includes(a.kind) ? a.kind : 'waiting';
    const e = { format: FORMAT, id, window: this.windowId, sourceId: String(a.sourceId || ''), sessionId: String(a.sessionId || ''),
      row: String(a.row || '').slice(0, MAX_ROW), question: str(a.question, MAX_QUESTION), since: num(a.since), text: str(a.text, MAX_TEXT),
      at, kind, reason: str(a.reason, MAX_REASON), done: ON_ITS_WAY.includes(kind) ? 0 : at };
    this.mine.set(id, e);
    this.write(e);
    /* Memory is held to the same limits as the folder, also where there is none. */
    if (this.mine.size > PER_QUESTION) for (const gone of expired([...this.mine.values()], at)) this.mine.delete(gone);
    return id;
  }

  /** What became of this window's answer `id`, or where it is on its way. An answer with its outcome keeps it. */
  update(id, { kind, reason = '' } = {}) {
    const e = this.mine.get(id);
    if (!e || !KINDS.includes(kind) || e.done || (e.kind === kind && e.reason === str(reason, MAX_REASON))) return;
    Object.assign(e, { kind, reason: str(reason, MAX_REASON), done: ON_ITS_WAY.includes(kind) ? 0 : this.now() });
    this.write(e);
  }

  /** The window is closing: each of its answers still on its way was not sent. */
  close() {
    for (const e of this.mine.values()) if (!e.done) this.update(e.id, { kind: 'withdrawn', reason: 'this window closed before it was sent' });
  }

  write(e) {
    if (!this.dir) return;
    try {
      privateDir(this.dir);
      writeAtomic(path.join(this.dir, e.id + '.json'), JSON.stringify(e), 0o600);
    } catch (err) { this.say(`${e.id}: ${(err && err.message) || err}`); }
  }

  /**
   * Reads what changed in the folder since the last read: new files, files of answers that were on their way, and
   * files gone. Returns whether another window's answers, or what the pages said of any answer, changed. This window's
   * own answers are not read: memory has them.
   */
  read() {
    if (!this.dir) return false;
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch (_) { names = []; }
    let changed = false;
    const seen = new Set();
    for (const n of names) {
      if (SENT.test(n)) {
        seen.add(n);
        if (this.marks.has(n)) continue;
        let raw;
        try { raw = JSON.parse(fs.readFileSync(path.join(this.dir, n), 'utf8')); } catch (_) { continue; }
        const mark = markOf(raw, n);
        this.marks.set(n, mark);
        if (mark && mark !== NEWER) changed = true;
        continue;
      }
      const m = NAME.exec(n);
      if (!m) continue;
      seen.add(n);
      if (this.mine.has(m[1])) continue;
      const had = this.files.get(n);
      /* An answer with its outcome does not change, and a newer build's file is not read. */
      if (had && (had.entry === NEWER || (had.entry && had.entry.done))) continue;
      let st;
      try { st = fs.statSync(path.join(this.dir, n)); } catch (_) { continue; }
      if (had && had.mtimeMs === st.mtimeMs && had.size === st.size) continue;
      let raw;
      try { raw = JSON.parse(fs.readFileSync(path.join(this.dir, n), 'utf8')); } catch (_) { continue; }
      const entry = entryOf(raw, n);
      this.files.set(n, { mtimeMs: st.mtimeMs, size: st.size, entry });
      if (entry && entry !== NEWER) changed = true;
    }
    for (const [n, f] of [...this.files]) {
      if (seen.has(n)) continue;
      this.files.delete(n);
      if (f.entry && f.entry !== NEWER) changed = true;
    }
    for (const [n, mark] of [...this.marks]) {
      if (seen.has(n)) continue;
      this.marks.delete(n);
      if (mark && mark !== NEWER) changed = true;
    }
    return changed;
  }

  /** What a page said of answer `e` ({ id, sourceId, sessionId }), the first of its words: { at, edited }, or null. */
  boxSent(e) {
    if (!e) return null;
    let first = null;
    for (const mark of this.marks.values()) {
      if (!mark || mark === NEWER || mark.entry !== e.id || mark.sourceId !== e.sourceId || mark.sessionId !== e.sessionId) continue;
      if (!first || mark.at < first.at) first = mark;
    }
    return first ? { at: first.at, edited: first.edited } : null;
  }

  /** What a page said of this window's answer `id` (boxSent()). */
  boxSentOf(id) {
    const e = this.mine.get(id);
    return e && e.kind === 'drafted' ? this.boxSent(e) : null;
  }

  /* Every answer known: this window's, and the others' as last read. */
  entries() {
    const out = [...this.mine.values()];
    for (const f of this.files.values()) if (f.entry && f.entry !== NEWER && !this.mine.has(f.entry.id)) out.push(f.entry);
    return out;
  }

  /*
   * The answers to question `q` ({ sourceId, sessionId, row, question, since }) as it is asked now, oldest first, the
   * latest PER_QUESTION, as [{ id, text, at, kind, reason }]: those sent since it was asked, and one sent to the same
   * words asked before that was still on its way when they were asked again. Another window's answer that stays on its
   * way past STALE_MS is listed as not sent ('withdrawn') when its conversation was still being opened, since it was
   * never handed over, and as 'lost' when it was. One left in the input box that a page says it sent from there is
   * 'sentFromBox', or 'editedInBox' when it was changed there first.
   */
  answersOf(q) {
    if (!q) return [];
    const since = Number(q.since) || 0, question = q.question || '', now = this.now();
    const out = [];
    for (const e of this.entries()) {
      if (e.sourceId !== q.sourceId || e.sessionId !== q.sessionId || e.row !== String(q.row) || e.question !== question) continue;
      const stale = !e.done && !this.mine.has(e.id) && now - e.at > STALE_MS;
      if (!(e.at >= since || e.since === since || (e.done ? e.done >= since : !stale))) continue;
      const box = e.kind === 'drafted' ? this.boxSent(e) : null;
      const kind = stale ? (e.kind === 'opening' ? 'withdrawn' : 'lost') : box ? (box.edited ? 'editedInBox' : 'sentFromBox') : e.kind;
      out.push({ id: e.id, text: e.text, at: e.at, kind, reason: e.reason });
    }
    return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-PER_QUESTION);
  }

  /**
   * Removes the answers past the limits (expired()), with `asked` as there, at most once in SWEEP_MS unless `force`;
   * the pages' words about an answer no longer in the folder or older than KEEP_MS; and temporary files a writer left
   * behind. Returns how many files went.
   */
  sweep(asked = null, force = false) {
    const now = this.now();
    if (!force && now - this.swept < SWEEP_MS) return 0;
    this.swept = now;
    this.read();
    let gone = 0;
    for (const id of expired(this.entries(), now, asked)) {
      this.mine.delete(id);
      if (!this.dir) continue;
      this.files.delete(id + '.json');
      try { fs.unlinkSync(path.join(this.dir, id + '.json')); gone++; } catch (_) { /* another window removed it */ }
    }
    if (!this.dir) return gone;
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch (_) { names = []; }
    /* An answer's file is gone only when the limits took it: a page names an answer it read from the folder. */
    const there = new Set(names);
    for (const [n, mark] of [...this.marks]) {
      if (!mark || mark === NEWER || (there.has(mark.entry + '.json') && now - mark.at <= KEEP_MS)) continue;
      this.marks.delete(n);
      try { fs.unlinkSync(path.join(this.dir, n)); gone++; } catch (_) { /* another window removed it */ }
    }
    for (const n of names) {
      if (!n.endsWith('.tmp')) continue;
      try { if (now - fs.statSync(path.join(this.dir, n)).mtimeMs > TMP_MS) { fs.unlinkSync(path.join(this.dir, n)); gone++; } } catch (_) { /* gone */ }
    }
    return gone;
  }
}

module.exports = { AnswerLog, expired, entryOf, markOf, looksLikeAnswer, markSent, unmark, DIR, FORMAT, PER_QUESTION, QUESTIONS, KEEP_MS, GONE_MS,
  STALE_MS, SWEEP_MS, KINDS, ON_ITS_WAY };
