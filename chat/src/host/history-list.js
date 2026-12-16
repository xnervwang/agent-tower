// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the history list (media/history-list.js), the list of conversations a chat page opens over itself
 * from the history button under its message box, from /history, and in the sidebar from the history button in the view's
 * title bar or the Session History command. The sidebar's page without a conversation has the list too. While the
 * sidebar's list is open that button is Hide Session History, as Claude Code's (deps.sidebarOpen), which closes it.
 *
 * The rows are the session list's, from Agent Tower's core (sessionHistory in src/host.js, src/session-history.js), so
 * the list holds what the Conversations view holds in this window, of every agent. A page gets them while its list is
 * open, and again whenever they change.
 *
 * Messages, in the chat page's way (media/chat.js and src/ui/chat-panel.js):
 *   page -> host  historyReady              the list's script has loaded; a show asked for before then goes now
 *                 historyOpen, historyClose the list opened or closed: rows are sent while it is open
 *                 historyPick { key }       open that row's conversation
 *                 historyArchive { key }    archive it, as the session list's Archive button does
 *   host -> page  historyShow { at, toggle } open the list, at the page's 'top' or at its 'bottom', above the message
 *                                           box; with `toggle`, close it when it is open
 *                 historyHide               close it
 *                 historyRows { list }      the rows: the core's snapshot, with `self` the page's own conversation
 *
 * The sidebar's home page (src/host/chat-sidebar.js) attaches with `always`: it gets the rows from the start and whenever
 * they change, open or not, for the conversations active last that it lists itself.
 *
 * A pick in the sidebar shows the conversation in the sidebar and one in a tab opens it in a tab, both as the chat
 * pages open a conversation (openSession in index.js), which brings it forward where this window already shows it. A
 * conversation of a source the chat pages do not open, or one shown here by another extension, is opened by the session
 * list as its row menu's Open in Sidebar or Open in Tab would.
 */
const sourceIds = require('../../../src/source-ids');

/* Whether a pick of `row` goes to the chat pages ('chat') or to the session list ('list'). `ownId` is the id of the
   chat pages' own OpenCode source. A row shown in this window goes to the list, which brings it forward wherever it is
   shown, also in another extension's tab. */
function routeOf(row, ownId) {
  if (!row || typeof row.id !== 'string' || !row.id) return 'list';
  if (row.here) return 'list';
  return row.chatOpen || (ownId && row.s === ownId) || sourceIds.isOpencode(row.s) ? 'chat' : 'list';
}

/* How long a show asked for a page that is still being built waits for it. */
const PENDING_MS = 10000;

/* The history list's part of a page other than the chat page, as the sidebar's empty one (src/host/chat-sidebar.js):
   { roots, csp, head, tail }, the folders its files load from, the content security policy's source for them, and the
   tags that load its styles and its scripts. `extensionUri` is the chat pages' folder. */
function pageParts(vscode, webview, extensionUri) {
  const media = vscode.Uri.joinPath(extensionUri, 'media'), rows = vscode.Uri.joinPath(extensionUri, '..', 'src', 'page');
  const uri = (dir, file) => String(webview.asWebviewUri(vscode.Uri.joinPath(dir, file))).replace(/"/g, '%22');
  return {
    roots: [media, rows], csp: webview.cspSource,
    head: `<link rel="stylesheet" href="${uri(rows, 'session-row.css')}"><link rel="stylesheet" href="${uri(media, 'history-list.css')}">`,
    tail: `<script src="${uri(rows, 'session-row.js')}"></script><script src="${uri(media, 'history-list.js')}"></script>`,
  };
}

/*
 * deps:
 *   core            Agent Tower's interface, or null
 *   ownId()         the id of the chat pages' own OpenCode source
 *   openChat(id, where)   opens a conversation as the chat pages do, 'tab' or 'sidebar'
 *   sidebarOpen(open)     optional: told whether the list of the sidebar's page is open, each time that changes
 *   log(line)       optional
 *   now()           optional, the clock
 */
function createHistoryList({ core, ownId = () => '', openChat, sidebarOpen = null, log = () => {}, now = Date.now }) {
  const feed = () => { try { return core && core.sessionHistory && typeof core.sessionHistory.snapshot === 'function' ? core.sessionHistory : null; } catch (_) { return null; } };
  /* Every page with the list, newest last: { webview, where, self, ready, open, show, posted, subs }. */
  const pages = new Set();
  /* Shows asked for a webview whose page has not attached yet: webview -> { opts, at }. */
  const pending = new Map();
  let snap = null;
  const snapshot = () => {
    if (snap) return snap;
    const f = feed();
    try { snap = f ? f.snapshot() : null; } catch (e) { log(`history list: ${(e && e.message) || e}`); snap = null; }
    return snap;
  };
  const post = (p, msg) => { Promise.resolve().then(() => p.webview.postMessage(msg)).catch(() => {}); };
  const sendRows = (p) => {
    const got = snapshot();
    const list = Object.assign({ rows: [], total: 0, running: 0, waiting: 0, sources: [], logos: {}, restricted: false }, got || {}, { self: p.self() || '' });
    const json = JSON.stringify(list);
    if (json === p.posted) return;
    p.posted = json;
    post(p, { type: 'historyRows', list });
  };
  /* Whether the sidebar's page has its list open, as last told to deps.sidebarOpen. */
  let sideOpen = false;
  const inSidebar = (p) => { try { return p.where() === 'sidebar'; } catch (_) { return false; } };
  const sideNow = () => {
    const on = [...pages].some((p) => p.open && inSidebar(p));
    if (on === sideOpen) return;
    sideOpen = on;
    try { if (typeof sidebarOpen === 'function') sidebarOpen(on); } catch (e) { log(`history list: ${(e && e.message) || e}`); }
  };
  const showIn = (p) => {
    const o = p.show || {};
    p.show = null;
    post(p, { type: 'historyShow', at: o.at === 'bottom' ? 'bottom' : 'top', toggle: o.toggle === true });
  };

  let changes = null;
  const f0 = feed();
  if (f0 && typeof f0.onDidChange === 'function') {
    try {
      changes = f0.onDidChange(() => {
        snap = null;
        for (const p of pages) if (p.open || p.always) sendRows(p);
      });
    } catch (_) { changes = null; }
  }

  async function pick(p, key) {
    const got = snapshot();
    const row = got && Array.isArray(got.rows) ? got.rows.find((r) => r && r.key === key) : null;
    const where = p.where() === 'sidebar' ? 'sidebar' : 'tab';
    if (row && routeOf(row, ownId()) === 'chat') return openChat(row.id, where);
    const f = feed();
    return f ? f.open(key, where) : false;
  }

  function receive(p, msg) {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('history')) return;
    const key = typeof msg.key === 'string' ? msg.key.slice(0, 2000) : '';
    switch (msg.type) {
      case 'historyReady':
        p.ready = true;
        p.open = false;
        p.posted = '';
        if (p.always) sendRows(p);
        if (p.show) showIn(p);
        sideNow();
        break;
      case 'historyOpen':
        p.open = true;
        p.posted = '';
        sendRows(p);
        sideNow();
        break;
      case 'historyClose':
        p.open = false;
        sideNow();
        break;
      case 'historyPick':
        if (key) Promise.resolve().then(() => pick(p, key)).catch((e) => log(`history list: opening ${key}: ${(e && e.message) || e}`));
        break;
      case 'historyArchive': {
        const f = feed();
        if (key && f) Promise.resolve().then(() => f.archive(key)).catch((e) => log(`history list: archiving ${key}: ${(e && e.message) || e}`));
        break;
      }
      default:
        break;
    }
  }

  return {
    /* Whether the core gives the rows; without them the callers fall back to their quick pick. */
    available: () => !!feed() && !!snapshot(),
    /*
     * Gives the list of the page in `webview` its rows. `where()` is 'sidebar' for the sidebar's page, `self()` the page's
     * own conversation or ''; with `always` the page gets them while its list is closed too. Returns { dispose }, for
     * when the page goes.
     */
    attach(webview, { where = () => 'tab', self = () => '', always = false } = {}) {
      if (!webview || typeof webview.onDidReceiveMessage !== 'function') return { dispose() {} };
      const p = { webview, where, self, always: always === true, ready: false, open: false, show: null, posted: '', sub: null };
      p.sub = webview.onDidReceiveMessage((msg) => receive(p, msg));
      pages.add(p);
      const asked = pending.get(webview);
      pending.delete(webview);
      if (asked && now() - asked.at < PENDING_MS) p.show = asked.opts;
      return { dispose: () => { pages.delete(p); try { if (p.sub) p.sub.dispose(); } catch (_) { /* gone */ } sideNow(); } };
    },
    /* Opens the list on the page in `webview`, at once when its script has loaded, else once it has; a page still being
       built there gets it once it attaches. `opts`: { at: 'top' or 'bottom', toggle }. */
    show(webview, opts = {}) {
      if (!webview) return false;
      const o = { at: opts.at === 'bottom' ? 'bottom' : 'top', toggle: opts.toggle === true };
      const p = [...pages].reverse().find((x) => x.webview === webview);
      if (!p) { pending.set(webview, { opts: o, at: now() }); return true; }
      p.show = o;
      if (p.ready) showIn(p);
      return true;
    },
    /* Closes the list on the page in `webview`, as the sidebar's Hide Session History. False when that page has no
       list loaded. */
    hide(webview) {
      const p = webview ? [...pages].reverse().find((x) => x.webview === webview) : null;
      if (!p || !p.ready) return false;
      post(p, { type: 'historyHide' });
      return true;
    },
    dispose() {
      for (const p of pages) { try { if (p.sub) p.sub.dispose(); } catch (_) { /* gone */ } }
      pages.clear();
      pending.clear();
      try { if (changes) changes.dispose(); } catch (_) { /* gone */ }
    },
  };
}

module.exports = { createHistoryList, routeOf, pageParts, PENDING_MS };
