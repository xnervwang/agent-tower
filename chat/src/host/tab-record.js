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
 * the sidebar shows, is not held by another window and is not left out by the caller gets its tab again, in the column
 * it had, without taking the focus. The tabs that were in front of their groups open first, each in front of its group
 * again; the others open behind them, each before the next one recorded after it in its group, as VS Code restores a
 * tab behind another: with no page until it is shown, so that a reply nobody has looked at stays unread. A tab opened
 * behind into an empty group would be put in front there instead, which is why the front tabs go first. Only then does
 * this window's record start to be written. Each tab's agent goes with it, for the words that
 * name the tabs opened again: one whose agent this window does not know yet, as a tab not shown since the start, keeps
 * the one recorded.
 *
 *   { format: 1, at, tabs: [{ sessionId, title, viewColumn, active?, engine? }] }   engine 'opencode', 'claude', 'codex'
 *
 * deps:
 *   file                  the record's path, or '' when the window has no workspace storage (no folder open)
 *   tabs()                [{ sessionId, title, viewColumn, active, engine }]: the chat tabs open now, in the order of
 *                         their groups, `active` for the tab in front of its group, `engine` its agent or '' when not
 *                         known
 *   shown(sessionId)      optional: true when this window shows the conversation outside a tab (the sidebar)
 *   elsewhere(sessionId)  optional: true when another window holds the conversation
 *   skip(sessionId)       optional: true for a conversation not to open again (a temporary one)
 *   reopen(tab, { later }) Promise: opens a chat tab of `tab` without taking the focus: in front of its group when
 *                         `tab.active`, else behind the tab in front, before the first chat tab of a conversation in
 *                         `later` (the ones recorded after it in its group), or last when there is none
 *   onDidChangeTabs(fn)   { dispose }
 *   log(line)             optional
 */
const fs = require('fs');
const path = require('path');

const FORMAT = 1;
/* More at once is more likely a record gone wrong than tabs a person had open. */
const LIMIT = 20;
const MAX_FILE = 1024 * 1024;
const WRITE_MS = 500;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENGINE = /^[a-z][a-z0-9-]{0,31}$/;
const engineOf = (t) => (t && typeof t.engine === 'string' && ENGINE.test(t.engine) ? t.engine : '');

function read(file) {
  if (!file) return [];
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_FILE) return [];
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!r || r.format !== FORMAT || !Array.isArray(r.tabs)) return [];
    return r.tabs.filter((t) => t && typeof t.sessionId === 'string' && ID.test(t.sessionId))
      .map((t) => ({ sessionId: t.sessionId, title: typeof t.title === 'string' ? t.title.slice(0, 200) : '',
        viewColumn: Number.isInteger(t.viewColumn) && t.viewColumn > 0 ? t.viewColumn : 0, ...(t.active === true ? { active: true } : {}),
        ...(engineOf(t) ? { engine: engineOf(t) } : {}) }));
  } catch (_) { return []; }
}

/* The record's entries to open again, the tabs that were in front of their groups first and then the others, each
   part in the record's order: each conversation once, none with a chat tab now, shown, held elsewhere or skipped; at
   most LIMIT. */
function dropped(record, { open = [], shown = () => false, elsewhere = () => false, skip = () => false, limit = LIMIT } = {}) {
  const have = new Set(open);
  const out = [];
  const seen = new Set();
  for (const t of Array.isArray(record) ? record : []) {
    if (!t || seen.has(t.sessionId) || have.has(t.sessionId)) continue;
    seen.add(t.sessionId);
    const left = (fn) => { try { return fn(t.sessionId) === true; } catch (_) { return true; } };
    if (left(shown) || left(elsewhere) || left(skip)) continue;
    out.push(t);
    if (out.length >= limit) break;
  }
  return [...out.filter((t) => t.active === true), ...out.filter((t) => t.active !== true)];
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
  const atStart = read(file);
  let writing = false;
  let timer = null;
  /* The chat tabs as they were at the last change the record has not been written for yet. */
  let pending = null;
  let last = '';
  let sub = null;
  let disposed = false;

  const now = () => { try { return (deps.tabs() || []).filter((t) => t && ID.test(t.sessionId)); } catch (_) { return []; } };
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
    const key = JSON.stringify(tabs);
    if (key === last) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify({ format: FORMAT, at: Date.now(), tabs }, null, 1)}\n`);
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
    /* Opens the tabs VS Code dropped, then starts writing this window's record. Resolves with the sessions opened. With
       `reopen` false (agentTower.chat.reopenDroppedTabs off) it opens none and only starts the record. */
    async restore({ reopen = true } = {}) {
      if (disposed) return [];
      const lost = reopen === false ? [] : dropped(atStart, { open: now().map((t) => t.sessionId), shown: deps.shown, elsewhere: deps.elsewhere, skip: deps.skip });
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

module.exports = { createTabRecord, dropped, laterIn, read, LIMIT, FORMAT };
