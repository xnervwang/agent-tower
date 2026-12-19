// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tabs this window has open, kept in a file in the workspace's storage folder, and the tabs VS Code did not
 * bring back when the window opened again.
 *
 * VS Code saves a window's tabs every minute or so and when it quits, and keeps a webview tab only if the extension that
 * restores tabs of that kind is running at that moment. A chat tab is dropped when the window saves while it has lost
 * its extension host (over Remote-SSH, a connection that is down), and every tab is lost where VS Code cannot keep its
 * state at all (its state database does not load on a system older than it supports). Nothing reports it; the tab is
 * missing the next time the window opens.
 *
 * The record is written as the chat tabs change, a moment after the last change, as a temporary file renamed into
 * place; when the extension goes before that moment (the window reloads or closes right after a tab closed), it is
 * written as the tabs were at that last change, so that a tab closed just before is not taken for one VS Code dropped
 * and opened again by the next start. At start it is read before anything writes it: a conversation in it that has no chat tab now, is not the one
 * the sidebar shows and is not held by another window gets its tab again, in the column
 * it had, without taking the focus. The tabs that were in front of their groups open first, each in front of its group
 * again; the others open behind them, each before the next one recorded after it in its group, as VS Code restores a
 * tab behind another: with no page until it is shown, so that a reply nobody has looked at stays unread. A tab opened
 * behind into an empty group would be put in front there instead, which is why the front tabs go first. Only then does
 * this window's record start to be written. Each tab's agent goes with it, for the words that
 * name the tabs opened again: one whose agent this window does not know yet, as a tab not shown since the start, keeps
 * the one recorded.
 *
 * The other way round, VS Code brings back a tab closed after its last save of the window's tabs when it did not save
 * them as it went (it was made to quit, or the machine went down): a temporary conversation's tab closed with no
 * message, whose conversation was deleted then, comes back as an empty tab, in front where it was in front at that
 * save. So the record also keeps the conversations whose chat tabs it saw close, the last CLOSED_LIMIT of them, each
 * until a chat tab of it opens again; a tab VS Code brought back whose conversation is among them and not among the
 * recorded tabs is closed again at start, before the dropped ones open. A record that lacks the list (one an earlier
 * version wrote) closes none.
 *
 *   { format: 1, at, tabs: [{ sessionId, title, viewColumn, active?, engine? }], closed?: [sessionId] }
 *   engine 'opencode', 'claude', 'codex'; closed, the last closed first
 *
 * deps:
 *   file                  the record's path, or '' when the window has no workspace storage (no folder open)
 *   tabs()                [{ sessionId, title, viewColumn, active, engine }]: the chat tabs open now, in the order of
 *                         their groups, `active` for the tab in front of its group, `engine` its agent or '' when not
 *                         known
 *   shown(sessionId)      optional: true when this window shows the conversation outside a tab (the sidebar)
 *   elsewhere(sessionId)  optional: true when another window holds the conversation
 *   reopen(tab, { later }) Promise: opens a chat tab of `tab` without taking the focus: in front of its group when
 *                         `tab.active`, else behind the tab in front, before the first chat tab of a conversation in
 *                         `later` (the ones recorded after it in its group), or last when there is none
 *   close(sessionIds)     optional, Promise: closes every chat tab of those conversations
 *   onDidChangeTabs(fn)   { dispose }
 *   log(line)             optional
 */
const fs = require('fs');
const path = require('path');

const FORMAT = 1;
/* More at once is more likely a record gone wrong than tabs a person had open. */
const LIMIT = 20;
/* The closed tabs' conversations the record keeps: more than a person closes in the minute between two of VS Code's
   saves. */
const CLOSED_LIMIT = 50;
const MAX_FILE = 1024 * 1024;
const WRITE_MS = 500;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENGINE = /^[a-z][a-z0-9-]{0,31}$/;
const engineOf = (t) => (t && typeof t.engine === 'string' && ENGINE.test(t.engine) ? t.engine : '');

/* The record in `file`: its tabs, and the conversations whose tabs it saw close. */
function readRecord(file) {
  const none = { tabs: [], closed: [] };
  if (!file) return none;
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_FILE) return none;
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!r || r.format !== FORMAT || !Array.isArray(r.tabs)) return none;
    const tabs = r.tabs.filter((t) => t && typeof t.sessionId === 'string' && ID.test(t.sessionId))
      .map((t) => ({ sessionId: t.sessionId, title: typeof t.title === 'string' ? t.title.slice(0, 200) : '',
        viewColumn: Number.isInteger(t.viewColumn) && t.viewColumn > 0 ? t.viewColumn : 0, ...(t.active === true ? { active: true } : {}),
        ...(engineOf(t) ? { engine: engineOf(t) } : {}) }));
    const closed = Array.isArray(r.closed) ? [...new Set(r.closed.filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, CLOSED_LIMIT) : [];
    return { tabs, closed };
  } catch (_) { return none; }
}
const read = (file) => readRecord(file).tabs;

/* The record's entries to open again, the tabs that were in front of their groups first and then the others, each
   part in the record's order: each conversation once, none with a chat tab now, shown or held elsewhere; at most
   LIMIT. */
function dropped(record, { open = [], shown = () => false, elsewhere = () => false, limit = LIMIT } = {}) {
  const have = new Set(open);
  const out = [];
  const seen = new Set();
  for (const t of Array.isArray(record) ? record : []) {
    if (!t || seen.has(t.sessionId) || have.has(t.sessionId)) continue;
    seen.add(t.sessionId);
    const left = (fn) => { try { return fn(t.sessionId) === true; } catch (_) { return true; } };
    if (left(shown) || left(elsewhere)) continue;
    out.push(t);
    if (out.length >= limit) break;
  }
  return [...out.filter((t) => t.active === true), ...out.filter((t) => t.active !== true)];
}

/* The conversations of `back`, the chat tabs there as the window opened, to close again: those the record saw close
   (`closed`) and does not list among its tabs, each once, still open (`open`); none where that is more than LIMIT. */
function reclosed(record, closed, back, open, limit = LIMIT) {
  const listed = new Set((Array.isArray(record) ? record : []).map((t) => t && t.sessionId));
  const gone = new Set(Array.isArray(closed) ? closed : []);
  const now = new Set(Array.isArray(open) ? open : []);
  const out = [...new Set(Array.isArray(back) ? back : [])].filter((id) => gone.has(id) && !listed.has(id) && now.has(id));
  return out.length > limit ? [] : out;
}

/* The conversations recorded after `tab` in its group, in the record's order. */
function laterIn(record, tab) {
  const all = Array.isArray(record) ? record : [];
  const at = all.indexOf(tab);
  return at < 0 ? [] : all.slice(at + 1).filter((t) => t && t.viewColumn === tab.viewColumn && t.sessionId !== tab.sessionId).map((t) => t.sessionId);
}

function createTabRecord(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const file = deps.file || '';
  const start = readRecord(file);
  const atStart = start.tabs;
  /* The conversations whose chat tabs closed, the last first, as the record keeps them. */
  let closed = start.closed.slice();
  /* The conversations of the chat tabs at the last write, to tell the ones that closed since. */
  let lastIds = null;
  let writing = false;
  let timer = null;
  /* The chat tabs as they were at the last change the record has not been written for yet. */
  let pending = null;
  let last = '';
  let sub = null;
  let disposed = false;

  const now = () => { try { return (deps.tabs() || []).filter((t) => t && ID.test(t.sessionId)); } catch (_) { return []; } };
  /* The chat tabs there as this extension started: the ones VS Code brought back. */
  const back = now().map((t) => t.sessionId);
  const recorded = new Map(atStart.filter((t) => t.engine).map((t) => [t.sessionId, t.engine]));
  function write(open = null) {
    timer = null;
    pending = null;
    if (!file || disposed) return;
    const tabs = (open || now()).map((t) => {
      const engine = engineOf(t) || recorded.get(t.sessionId) || '';
      return { sessionId: t.sessionId, title: String(t.title || '').slice(0, 200), ...(t.viewColumn > 0 ? { viewColumn: t.viewColumn } : {}),
        ...(t.active === true ? { active: true } : {}), ...(engine ? { engine } : {}) };
    });
    const ids = new Set(tabs.map((t) => t.sessionId));
    const went = lastIds ? lastIds.filter((id) => !ids.has(id)) : [];
    lastIds = [...ids];
    closed = [...new Set([...went, ...closed])].filter((id) => !ids.has(id)).slice(0, CLOSED_LIMIT);
    const key = JSON.stringify([tabs, closed]);
    if (key === last) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify({ format: FORMAT, at: Date.now(), tabs, ...(closed.length ? { closed } : {}) }, null, 1)}\n`);
      fs.renameSync(tmp, file);
      last = key;
    } catch (e) { log(`writing the record of the chat tabs failed: ${(e && e.message) || e}`); }
  }
  const soon = () => {
    if (!writing || disposed) return;
    pending = now();
    if (!timer) { timer = setTimeout(() => write(), WRITE_MS); if (timer.unref) timer.unref(); }
  };

  return {
    atStart,
    /* Closes again the tabs VS Code brought back that were closed before the window went, opens the tabs VS Code
       dropped, then starts writing this window's record. Resolves with the sessions opened. With `reopen` false
       (agentTower.chat.reopenDroppedTabs off) it closes and opens none and only starts the record. */
    async restore({ reopen = true } = {}) {
      if (disposed) return [];
      const again = reopen === false || typeof deps.close !== 'function' ? [] : reclosed(atStart, start.closed, back, now().map((t) => t.sessionId));
      if (again.length) {
        try { await deps.close(again); log(`closed ${again.length} chat tab(s) VS Code brought back that were closed before the window went: ${again.join(', ')}`); } catch (e) { log(`closing the chat tabs VS Code brought back failed: ${(e && e.message) || e}`); }
      }
      if (disposed) return [];
      const lost = reopen === false ? [] : dropped(atStart, { open: now().map((t) => t.sessionId), shown: deps.shown, elsewhere: deps.elsewhere });
      const opened = [];
      for (const t of lost) {
        if (disposed) break;
        try { await deps.reopen(t, { later: laterIn(atStart, t) }); opened.push(t.sessionId); } catch (e) { log(`opening the chat tab of ${t.sessionId} again failed: ${(e && e.message) || e}`); }
      }
      if (opened.length) log(`opened ${opened.length} chat tab(s) VS Code did not bring back: ${opened.join(', ')}`);
      if (disposed) return opened;
      writing = true;
      if (typeof deps.onDidChangeTabs === 'function' && !sub) { try { sub = deps.onDidChangeTabs(soon); } catch (_) { sub = null; } }
      write();
      return opened;
    },
    /* Writes the record now, as when the window is going. */
    flush() { if (timer) { clearTimeout(timer); timer = null; } if (writing) write(); },
    dispose() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (writing && pending) write(pending);
      disposed = true;
      try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
    },
  };
}

module.exports = { createTabRecord, dropped, reclosed, laterIn, read, readRecord, LIMIT, CLOSED_LIMIT, FORMAT };
