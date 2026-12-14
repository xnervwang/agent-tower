// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar: a webview view that shows one conversation at a time, of any of the three agents.
 * VS Code 1.106 and later have a secondary side bar to contribute to, and the view is there (VIEW_SECONDARY); earlier
 * ones get it in an activity bar container of its own (VIEW), shown by the context key NO_SECONDARY.
 *
 * A conversation goes into the view through the chat editor (src/host/chat-editor.js), as into a tab: the view is
 * wrapped in an object shaped like a webview panel (viewPanel), so the lock that keeps a conversation to one window, the
 * offer to take it over from another and the page itself work as they do in a tab. A conversation already in a tab of
 * this window is brought forward there instead, so that it is never on two pages here. Opening another conversation in
 * the view closes the one it had, as closing that one's tab would; so does closing the view, and taking the
 * conversation over from another window.
 *
 * The conversation shown is kept in the workspace state, so that the view opens it again after a reload or once the view
 * is shown again. With none, the view shows its home page, as Codex's sidebar does: Chats, the three conversations of
 * the history list (src/host/history-list.js) active last, which open in the view, and View all (N), which opens that
 * list; and a message box at the bottom whose message starts a conversation in the view, of the agent New Conversation
 * starts. Its send button with the box empty starts one with no message.
 */
const crypto = require('crypto');

const VIEW = 'agentTower.chat.sidebar';
const VIEW_SECONDARY = 'agentTower.chat.sidebarSecondary';
const VIEWS = Object.freeze([VIEW, VIEW_SECONDARY]);
/* True where VS Code has no secondary side bar, so the view is in its own activity bar container. */
const NO_SECONDARY = 'agentTower.chat.noSecondarySidebar';
/* True while the view holds a conversation, for its Close button. */
const SHOWS = 'agentTower.chat.sidebarShows';
const KEY = 'agentTower.chat.sidebarConversation';
/* The home page's words: the heading over the conversations active last, their link to the whole list, the message
   box's placeholder, and the send button's name. */
const EMPTY = 'Chats';
const VIEW_ALL = 'View all';
const PLACEHOLDER = 'Do anything';
const START = 'New Conversation';
const HINT = 'Or right-click a conversation in the Conversations sidebar and choose Open in Sidebar.';
/* How many of the conversations active last the home page lists. */
const RECENT = 3;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* `extra`, when given, is the history list's part of the page: { csp, head, tail } (src/host/history-list.js pageParts).
   Without it the page has no list of conversations, and says how to open one in the view instead. */
function emptyPage(nonce = crypto.randomBytes(16).toString('base64'), extra = null) {
  const src = extra && extra.csp ? `${extra.csp} ` : '';
  const arrow = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${src}'unsafe-inline'; script-src ${src}'nonce-${nonce}';${src ? ` img-src ${src}data:;` : ''}">
<style>
html, body { height: 100%; margin: 0; }
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); display: flex; flex-direction: column; box-sizing: border-box; padding: 8px 12px 12px; }
#recent { flex: 0 0 auto; }
#recent[hidden] { display: none; }
.home-head { color: var(--vscode-descriptionForeground); padding: 4px 0 6px; }
.home-row { display: flex; gap: 8px; align-items: baseline; width: 100%; padding: 4px 0; border: none; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.home-row:hover .home-title, .home-row:focus-visible .home-title { color: var(--vscode-textLink-activeForeground, var(--vscode-foreground)); }
.home-row:focus-visible, #all:focus-visible, #start:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
.home-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-time { flex: 0 0 auto; color: var(--vscode-descriptionForeground); }
#all { border: none; background: none; padding: 4px 0; font: inherit; color: var(--vscode-descriptionForeground); cursor: pointer; }
#all:hover { color: var(--vscode-foreground); }
.home-space { flex: 1 1 auto; }
p.hint { color: var(--vscode-descriptionForeground); }
#home { position: relative; flex: 0 0 auto; border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent)); border-radius: 8px; background: var(--vscode-input-background); }
#home:focus-within { border-color: var(--vscode-focusBorder); }
#homeInput { display: block; box-sizing: border-box; width: 100%; min-height: 64px; max-height: 40vh; resize: none; border: none; outline: none; background: transparent; color: var(--vscode-input-foreground); font: inherit; padding: 10px 44px 10px 12px; }
#homeInput::placeholder { color: var(--vscode-input-placeholderForeground); }
#start { position: absolute; right: 8px; bottom: 8px; width: 28px; height: 28px; border: none; border-radius: 50%; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer;
  background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
#start:hover { background: var(--vscode-button-hoverBackground); }
</style>${extra && extra.head ? extra.head : ''}</head>
<body><div id="recent" hidden><div id="empty" class="home-head">${esc(EMPTY)}</div><div id="rows"></div><button id="all" type="button"></button></div>
<div class="home-space">${extra ? '' : `<p class="hint">${esc(HINT)}</p>`}</div>
<form id="home"><textarea id="homeInput" rows="3" placeholder="${esc(PLACEHOLDER)}" aria-label="${esc(PLACEHOLDER)}"></textarea><button id="start" type="submit" title="${esc(START)}" aria-label="${esc(START)}">${arrow}</button></form>
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
window.ChatVsCodeApi = () => vscode;
const box = document.getElementById('homeInput');
const go = () => { vscode.postMessage({ type: 'start', text: box.value }); box.value = ''; };
document.getElementById('home').addEventListener('submit', (e) => { e.preventDefault(); go(); });
box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go(); } });
const recent = document.getElementById('recent'), rowsEl = document.getElementById('rows'), all = document.getElementById('all');
all.addEventListener('click', () => { if (window.ChatHistory) window.ChatHistory.open('top'); });
window.addEventListener('message', (ev) => {
  const m = ev.data;
  if (!m || m.type !== 'historyRows' || !m.list || !Array.isArray(m.list.rows)) return;
  const rows = m.list.rows.filter((r) => r && typeof r.key === 'string').slice(0, ${RECENT});
  rowsEl.replaceChildren(...rows.map((r) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'home-row';
    b.title = String(r.hover || r.title || '');
    const t = document.createElement('span'); t.className = 'home-title'; t.textContent = String(r.title || '');
    const w = document.createElement('span'); w.className = 'home-time'; w.textContent = String(r.time || '');
    b.append(t, w);
    b.addEventListener('click', () => vscode.postMessage({ type: 'historyPick', key: r.key }));
    return b;
  }));
  all.textContent = '${esc(VIEW_ALL)} (' + (Number(m.list.total) || rows.length) + ')';
  recent.hidden = !rows.length;
});
box.focus();</script>${extra && extra.tail ? extra.tail : ''}</body></html>`;
}

/* Whether this VS Code can show the view in its secondary side bar (1.106 and later). */
function hasSecondary(version) {
  const [major, minor] = String(version || '').split('.').map(Number);
  return major > 1 || (major === 1 && minor >= 106);
}

/*
 * A webview view in the shape of the webview panel the chat editor and the chat page use: `active` and `visible` are
 * whether the view is visible, a change of that is onDidChangeViewState, the title goes in the view's description, and
 * reveal() shows the view. dispose() takes the conversation out of the view, not the view itself.
 */
function viewPanel(vscode, view, show) {
  const changed = new vscode.EventEmitter(), disposed = new vscode.EventEmitter();
  let gone = false;
  const subs = [view.onDidChangeVisibility(() => { if (!gone) changed.fire({ webviewPanel: panel }); })];
  const panel = {
    inSidebar: true,
    get webview() { return view.webview; },
    get visible() { return !gone && view.visible === true; },
    get active() { return !gone && view.visible === true; },
    get title() { return view.description || ''; },
    set title(t) { if (!gone) view.description = String(t || ''); },
    iconPath: undefined,
    viewColumn: undefined,
    reveal(_column, preserveFocus) { if (!gone) show(preserveFocus === true); },
    onDidChangeViewState: changed.event,
    onDidDispose: disposed.event,
    get disposed() { return gone; },
    dispose() {
      if (gone) return;
      gone = true;
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      try { disposed.fire(); } finally { disposed.dispose(); changed.dispose(); }
    },
  };
  return panel;
}

/*
 * deps:
 *   vscode
 *   editor          the chat editor (resolveCustomEditor(document, panel)), which opens the conversation in a panel
 *   uriOf(id)       the conversation's agenttowerchat-session URI
 *   tabOf(id)       the panel of the conversation in this window, or null
 *   memo            the workspace state, which keeps the conversation shown
 *   start({ text })  starts a conversation in the view, for the home page's message box, and sends it `text` when
 *                   that is not blank
 *   history         optional: the history list for the home page, { parts(webview), attach(webview, { always }) }
 *   log(line)       optional
 */
function createChatSidebar({ vscode, editor, uriOf, tabOf, memo = null, start = () => {}, history = null, log = () => {} }) {
  const secondary = hasSecondary(vscode.version);
  const viewId = secondary ? VIEW_SECONDARY : VIEW;
  let view = null;
  let viewSubs = [];
  /* The conversation the view holds (its panel), and its id, kept also while the view is not built. */
  let holder = null;
  let shown = memo && typeof memo.get === 'function' ? String(memo.get(KEY, '') || '') : '';
  let blankSub = null;
  let flagged = null;
  /* Waiting for VS Code to build the view, which it does after the command that shows it has returned. */
  const builtWaiters = new Set();
  /* Fired when the view is shown or hidden, or takes or lets go of a conversation. */
  const lookChanged = new vscode.EventEmitter();

  const flag = () => {
    lookChanged.fire();
    const on = !!holder;
    if (on === flagged) return;
    flagged = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', SHOWS, on)).catch(() => { flagged = null; });
  };
  const remember = (id) => {
    shown = id;
    if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(KEY, id || undefined)).catch(() => {});
  };
  let blankHistory = null;
  const offBlank = () => {
    if (blankSub) { try { blankSub.dispose(); } catch (_) { /* gone */ } blankSub = null; }
    if (blankHistory) { try { blankHistory.dispose(); } catch (_) { /* gone */ } blankHistory = null; }
  };
  function blank() {
    if (!view) return;
    offBlank();
    view.description = '';
    let extra = null;
    try { extra = history ? history.parts(view.webview) : null; } catch (e) { log(`the sidebar's history list: ${(e && e.message) || e}`); extra = null; }
    view.webview.options = extra && extra.roots ? { enableScripts: true, localResourceRoots: extra.roots } : { enableScripts: true };
    view.webview.html = emptyPage(undefined, extra);
    blankSub = view.webview.onDidReceiveMessage((m) => {
      if (m && m.type === 'start') {
        const text = typeof m.text === 'string' ? m.text.slice(0, 200000) : '';
        Promise.resolve().then(() => start({ text })).catch((e) => log(`starting a conversation in the sidebar: ${(e && e.message) || e}`));
      }
    });
    /* The home page lists the conversations active last whether or not the history list is open over it. */
    if (extra && history) blankHistory = history.attach(view.webview, { always: true });
  }
  /* Shows the view, which builds it when it has not been: VS Code then calls resolveWebviewView. */
  function showView(preserveFocus = false) {
    if (view && preserveFocus) { try { view.show(true); return Promise.resolve(); } catch (_) { /* by the command */ } }
    return Promise.resolve(vscode.commands.executeCommand(`${viewId}.focus`)).catch((e) => {
      log(`showing the chat sidebar: ${(e && e.message) || e}`);
      if (view) { try { view.show(preserveFocus); } catch (_) { /* not shown */ } }
    });
  }
  /* Takes the conversation out of the view; the chat editor then lets it go as when its tab closes. */
  function drop() {
    const p = holder;
    holder = null;
    if (p) { try { p.dispose(); } catch (e) { log(`closing the sidebar's conversation: ${(e && e.message) || e}`); } }
    flag();
  }
  function attach(id) {
    offBlank();
    const p = viewPanel(vscode, view, (keep) => { showView(keep); });
    holder = p;
    flag();
    /* Taken out from elsewhere, as by a takeover from another window: the view goes back to its empty page. */
    p.onDidDispose(() => {
      if (holder !== p) return;
      holder = null;
      remember('');
      flag();
      blank();
    });
    log(`showing ${id} in the sidebar`);
    Promise.resolve().then(() => editor.resolveCustomEditor({ uri: uriOf(id) }, p))
      .catch((e) => log(`opening ${id} in the sidebar failed: ${(e && e.stack) || e}`));
  }

  const provider = {
    resolveWebviewView(v) {
      if (view && view !== v) drop();
      for (const d of viewSubs) { try { d.dispose(); } catch (_) { /* gone */ } }
      view = v;
      viewSubs = [v.onDidChangeVisibility(() => lookChanged.fire()), v.onDidDispose(() => {
        if (view !== v) return;
        view = null;
        offBlank();
        /* The conversation leaves the view as with a closed tab, and opens again when the view is shown again. */
        const keep = shown;
        drop();
        shown = keep;
      })];
      if (shown) attach(shown);
      else blank();
      for (const w of [...builtWaiters]) w(v.webview);
    },
  };

  return {
    provider,
    viewId,
    secondary,
    /* The conversation the view holds, or ''. */
    current: () => (holder ? shown : ''),
    /* Shows the view, which builds it when it has not been; then webview() is its page's, for the history list. */
    show: () => showView(),
    webview: () => (view ? view.webview : null),
    /* The view's webview once VS Code has built the view, or null after `ms`. */
    whenBuilt(ms = 5000) {
      if (view) return Promise.resolve(view.webview);
      return new Promise((resolve) => {
        const done = (w) => { clearTimeout(timer); builtWaiters.delete(done); resolve(w); };
        const timer = setTimeout(() => done(null), ms);
        builtWaiters.add(done);
      });
    },
    /* The conversation the view holds while the view is on the screen, or ''. */
    visibleOne: () => (holder && holder.visible ? shown : ''),
    /* fn() when visibleOne() may have changed. */
    onDidChangeLook: lookChanged.event,
    /* Whether `panel` is the view's. */
    isSidebar: (panel) => !!panel && panel === holder,
    /*
     * Opens conversation `id` in the view and shows it. One in a tab of this window is brought forward there instead.
     * Resolves true once the view has it, or shows it in its tab.
     */
    async open(id) {
      if (typeof id !== 'string' || !id) return false;
      const tab = tabOf(id);
      if (tab && tab !== holder) { tab.reveal(tab.viewColumn); return true; }
      if (holder && shown === id) { await showView(); return true; }
      drop();
      remember(id);
      if (view) attach(id);
      await showView();
      return true;
    },
    /* Closes the conversation the view holds. False when it holds none. */
    close() {
      if (!holder && !shown) return false;
      drop();
      remember('');
      blank();
      return true;
    },
    dispose() {
      offBlank();
      for (const d of viewSubs) { try { d.dispose(); } catch (_) { /* gone */ } }
      viewSubs = [];
      lookChanged.dispose();
    },
  };
}

module.exports = { createChatSidebar, viewPanel, hasSecondary, emptyPage, VIEW, VIEW_SECONDARY, VIEWS, NO_SECONDARY, SHOWS, KEY, EMPTY, START, HINT, VIEW_ALL, PLACEHOLDER, RECENT };
