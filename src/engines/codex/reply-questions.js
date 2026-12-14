// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Questions Codex left in a reply that the user has not answered, for the session list. The model asks them with
 * request_user_input_async, which Codex gives as an agent message with `questions`, and the user answers with the next
 * message; the turn that asked is over by then and Codex's own status of the thread says nothing of them. A listed
 * conversation whose newest questions have had no message of the user's since gets
 * `status: 'waiting', waitingFor: { kind: 'question' }`.
 *
 * Codex's thread/list does not carry them, so a row's newest items are read with thread/items/list, newest first, a page
 * of ITEMS_PAGE at a time and at most PAGES of them, until a message of the user's or the questions come; a notice of
 * the engine's (src/engines/codex/conversation.js NOTICE_HEAD) answers nothing, and when neither comes the row is not
 * waiting. A reading is kept until the conversation's updatedAt changes, which every turn moves: a row read for the
 * first time, or whose conversation changed since, waits for its reading (the listing waits a little for such fields,
 * src/engines/codex/index.js), and one that comes later and finds the row waiting tells the list to read again. Only an
 * idle conversation a person started is read: an active one has a turn under way, and a background run has nobody to
 * ask. A conversation open in this window is listed as it is there, without reading. An app-server without
 * thread/items/list is asked once.
 *
 * A conversation the engine opens while its row was last read as waiting waits from the start, before its history is
 * read (the conversation's own reading of it then holds).
 */
const { NOTICE_HEAD } = require('./conversation');
const { questionsOf } = require('./native');
const { userInputOf } = require('./mapper');

const ITEMS_PAGE = 20;
const PAGES = 3;
const READS_AT_ONCE = 8;
/* Conversations whose reading is kept; the oldest are forgotten first. */
const KEPT = 5000;
const UNKNOWN_METHOD = /unknown (?:method|variant)|method not found/i;
const waitingRow = () => ({ status: 'waiting', waitingFor: { kind: 'question' } });

/* Whether the items `entries` (thread/items/list's, newest first) end with questions no message of the user's has
   answered since: true or false, or null when neither is among them. */
function asksOpenIn(entries) {
  for (const e of Array.isArray(entries) ? entries : []) {
    const item = e && e.item;
    if (!item) continue;
    if (item.type === 'userMessage' && !userInputOf(item.content).text.startsWith(NOTICE_HEAD)) return false;
    if (item.type === 'agentMessage' && questionsOf(item).length) return true;
  }
  return null;
}

function create(api) {
  const log = (line) => api.log(`questions in a reply: ${line}`);
  /* id -> { updatedAt, waiting }, as last read. */
  const known = new Map();
  /* The readings under way, by id and updatedAt. */
  const reading = new Map();
  const queue = [];
  let active = 0;
  let unsupported = false;
  let disposed = false;
  const told = new Set();
  let telling = false;

  const keep = (id, entry) => {
    known.delete(id);
    known.set(id, entry);
    while (known.size > KEPT) known.delete(known.keys().next().value);
  };
  /* Tells the list once for the rows found waiting in a batch of readings. */
  const tell = (id) => {
    told.add(id);
    if (telling) return;
    telling = true;
    setImmediate(() => {
      telling = false;
      const ids = [...told];
      told.clear();
      if (!disposed && ids.length) api.fireSessions(ids.length === 1 ? { sessionId: ids[0] } : {});
    });
  };
  const pump = () => {
    while (active < READS_AT_ONCE && queue.length) {
      const job = queue.shift();
      active++;
      job().finally(() => { active--; pump(); });
    }
  };
  const later = (fn) => new Promise((resolve) => { queue.push(() => fn().then(resolve, () => resolve(null))); pump(); });

  /* true or false for conversation `id`, or null when it could not be read. */
  async function readOne(id) {
    if (unsupported || disposed) return null;
    const s = await api.server();
    let cursor = null;
    for (let i = 0; i < PAGES; i++) {
      let r;
      try {
        r = await s.request('thread/items/list', { threadId: id, limit: ITEMS_PAGE, sortDirection: 'desc', ...(cursor ? { cursor } : {}) });
      } catch (e) {
        if (UNKNOWN_METHOD.test(String((e && e.message) || e)) || (e && e.code === -32601)) unsupported = true;
        else log(`thread/items/list ${id}: ${(e && e.message) || e}`);
        return null;
      }
      const open = asksOpenIn(r && r.data);
      if (open !== null) return open;
      cursor = r && r.nextCursor;
      if (!cursor) return false;
    }
    return false;
  }

  function read(id, updatedAt) {
    const key = `${id}|${updatedAt}`;
    if (reading.has(key)) return reading.get(key);
    const was = known.get(id);
    const p = later(() => readOne(id)).then((open) => {
      reading.delete(key);
      if (open === null || disposed) return {};
      keep(id, { updatedAt, waiting: open });
      if (open && !(was && was.waiting)) tell(id);
      return open ? waitingRow() : {};
    });
    reading.set(key, p);
    return p;
  }

  return {
    sessionInfo(info, t) {
      const id = String((info && info.id) || '');
      if (!id) return {};
      const conv = api.open.get(id);
      if (conv) return conv.status === 'waiting' && conv.waitingKind === 'question' && conv.turnRunning === false ? waitingRow() : {};
      if (unsupported || info.status !== 'idle' || info.kind !== 'user') return {};
      const updatedAt = t && t.updatedAt !== undefined ? t.updatedAt : null;
      const k = known.get(id);
      if (k && k.updatedAt === updatedAt) return k.waiting ? waitingRow() : {};
      return read(id, updatedAt);
    },
    conversation(conv) {
      const k = known.get(conv.id);
      if (k && k.waiting && typeof conv._noteAsks === 'function') conv._noteAsks(true);
      return {};
    },
    dispose() { disposed = true; queue.length = 0; known.clear(); reading.clear(); },
  };
}

module.exports = { create, asksOpenIn, ITEMS_PAGE, PAGES };
