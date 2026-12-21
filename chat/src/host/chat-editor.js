// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page is a read-only custom editor (view type agentTower.chat.chat) for agenttowerchat-session:/<session id>
 * URIs. The session id is in the URI, so each tab knows its conversation and VS Code can reopen the tabs after a reload. There is no
 * file behind the URI; the provider hands each webview panel to the chat panel of src/ui/chat-panel.js.
 *
 * A tab whose conversation did not open keeps a page that says why, and tries again when reopen(id) is called, as when
 * the conversation is picked in a list again, or when reopenFailed() takes its reason, as once OpenCode has been
 * downloaded for a tab that found none. One that another program has open (an `elsewhere` error of
 * src/engines/contract.js) shows, where the conversation's engine can read it without opening it (heldPage), its
 * history under a banner that says where it is open, reads that history again as the program there changes the
 * conversation (onHeldChanged), and opens it on its own once that program lets it go (onReleased) or when the banner's
 * Retry is pressed. One the Agent Tower background process has while it is busy there,
 * in a window that runs its conversations itself (src/host/host-let-go.js), shows its history as that process has it
 * under a banner that says what it does there, its icon's dot saying so too as it did while the conversation ran here,
 * answers there a prompt it puts meanwhile (backgroundAnswer), stops there the turn that runs, sends there a message
 * typed meanwhile and moves a call of that turn to the background (backgroundAct), and opens once that process lets
 * it go (watchBackground). A Codex
 * conversation that failed to open otherwise shows the row
 * Codex's own page shows then, over no history, with Retry (src/host/resume-failed.js). One whose failure deps.failAction
 * has something to do about gets a button for it under the text. One an earlier Agent Tower background process still
 * has open (the host's leaseHeld, src/host/held-host.js) opens on its own once that process hands it over or has gone
 * (onReleased).
 *
 * From the moment a tab is resolved until its chat page is made, it shows the block a chat page opens with
 * (src/ui/opening-splash.js): the agent's logo, its name with the conversation's title, and Opening…; the chat page has
 * the same block first, until it has drawn the conversation. Once the opening has taken SLOW_OPEN_MS, a line under it
 * says what the opening waits for (deps.openingStage), and the log says so too. VS Code shows a custom editor's page
 * only once its resolveCustomEditor has resolved, so VS Code is given resolveShown(), which resolves as soon as the tab
 * has the block, while the conversation goes on opening; settled(id) tells when that opening is over.
 */
const crypto = require('crypto');
const vscode = require('vscode');
const { sessionOfUri, nameOfUri, tabTitle } = require('./agenttower-source');
const resumeFailed = require('./resume-failed');
const engineRegistry = require('../../../src/engines/registry');
const openingSplash = require('../ui/opening-splash');

/* The name a tab gets before its conversation has a title; a Codex conversation's is Codex's own tab's. */
const NO_TITLE = 'New conversation';
const CODEX_NO_TITLE = 'Codex';
const CLAUDE_NO_TITLE = 'Claude Code';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BUSY_PAGE = 'This conversation is open in another VS Code window, which may have lost its connection. '
  + 'Choose "Take over here" in the notification to continue it.';
const TAKING_BACK_PAGE = 'Reopening this conversation from before the window reloaded…';
const OPENING = 'Opening this conversation here…';
/* SLOW_OPEN_MS: how long a tab waits for its conversation to open before its block says what the opening waits for.
   SLOW_LOG_MS: how often the log then says how long it has waited and for what (slowOpen()). SPLASH_TICK_MS: how often
   meanwhile the block is redrawn for a change in what it says (what the opening waits for, or the conversation's agent
   or title once the window learns them). */
const SLOW_OPEN_MS = 3000;
/* How often at most a history page of a conversation another program has open reads its history again as that
   program changes it (onHeldChanged): the changes of a turn there come many a second. */
const HELD_READ_MS = 1000;
const SLOW_LOG_MS = 30000;
const SPLASH_TICK_MS = 1000;
const page = (text) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';"></head>
<body><p>${esc(text)}</p></body></html>`;
/* The same page with a button under the text, which posts { type: 'failAction' } when pressed. */
const actionPage = (text, label, nonce = crypto.randomBytes(16).toString('base64')) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
button { font: inherit; padding: 4px 12px; border: none; border-radius: 2px; cursor: pointer;
  background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
button:hover { background: var(--vscode-button-hoverBackground); }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
</style></head>
<body><p>${esc(text)}</p>
<p><button id="failAction" type="button">${esc(label)}</button></p>
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
document.getElementById('failAction').addEventListener('click', () => vscode.postMessage({ type: 'failAction' }));</script></body></html>`;

/* The saved state VS Code restored a tab's page with (acquireVsCodeApi().getState()), read by a stub page put in the
   tab, or null when it does not say within STATE_MS. The stub page shows nothing but the background `look` names
   (src/ui/opening-splash.js's): the tab it is in gives way to one under its conversation's title, which shows the
   opening block, so that the block shows once, in the tab that gets the chat page, and not before an empty editor and
   then again. */
const STATE_MS = 1000;
function savedStateOf(panel, look = null) {
  return new Promise((resolve) => {
    let done = false;
    let sub = null, timer = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
      resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    };
    try {
      sub = panel.webview.onDidReceiveMessage((m) => { if (m && m.type === 'restoredState') finish(m.state); });
      timer = setTimeout(() => finish(null), STATE_MS);
      const nonce = crypto.randomBytes(16).toString('base64');
      panel.webview.options = { ...(panel.webview.options || {}), enableScripts: true };
      const place = look && look.place === 'sidebar' ? 'sidebar' : 'tab';
      panel.webview.html = `<!DOCTYPE html><html lang="en" data-place="${place}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">html, body { margin: 0; height: 100%; background: var(--vscode-editor-background); }
:root[data-place="sidebar"], :root[data-place="sidebar"] body { background: var(--vscode-sideBar-background, var(--vscode-editor-background)); }</style></head><body>
<script nonce="${nonce}">const api = acquireVsCodeApi(); api.postMessage({ type: 'restoredState', state: api.getState() || null });</script></body></html>`;
    } catch (_) { finish(null); }
  });
}

/* The banner text for a conversation that another program has open: over the history on a Claude Code or OpenCode page,
   in the message box's place on a Codex page (chat.js applyReadOnly). `where` is the engine's name for that program
   (its error's `where`); without one the engine could not name it, nor may it follow it, so the banner does not say the
   tab will open the conversation by itself. A Codex conversation's is Codex's own page's, its title over its line (the
   Codex page's stylesheet sets the first line apart), whichever program has it: the session list says where. */
const CODEX_HELD = 'This is open in another app\nClose it there to continue here.';
function heldText(where, engine) {
  if (engine === 'codex') return CODEX_HELD;
  if (where) return `Open in ${where}. This tab opens it here once it is closed there.`;
  const agent = engineRegistry.labelOf(engine);
  return agent ? `Open in another ${agent} process.` : 'Open in another program.';
}

/* What the Agent Tower background process says a conversation does there while its turn runs: the history page's
   message box, Stop and Run in background then reach that turn (backgroundAct). */
const TURN_THERE = new Set(['working', 'waiting']);

/* Where a conversation is open, from the message of an error that names it but carries no `where` of its own, as the
   engines' router words the error it raises before it asks the engine (src/engines/index.js session()). */
const ELSEWHERE = /^This conversation is open in (.+?)\. Close it there to continue it here\.$/;
const whereOf = (message) => { const m = ELSEWHERE.exec(String(message || '').trim()); return m ? m[1] : ''; };

/*
 * deps:
 *   manager                  src/host/session-manager.js
 *   show(panel, entry)       puts the chat page into `panel` for the open conversation `entry`; returns something with
 *                            dispose(), or nothing
 *   focus(sessionId)         the panel came to the front
 *   busy(sessionId, pid)     another window runs it: offer to take it over; resolves true when this window may now
 *                            open it
 *   ownWindow(sessionId)     optional: the holder is this window's own host from before a reload, which busy takes
 *                            back without asking
 *   label(snapshot)          optional: the tab's title for the conversation's snapshot (its title with an envelope
 *                            while a reply is unread); the title alone otherwise
 *   reopened(sessionId)      optional: the conversation is now open in this window; called each time a tab opens it
 *   refresh(sessionId, entry)
 *                            optional: the tab takes up a conversation this window opened with no page
 *                            (manager.openUnshown): reads its history again, for the page to draw what it did since it
 *                            opened; may return a Promise
 *   titleOf(sessionId)       optional: the conversation's title before it is open, or ''
 *   knownTitle(sessionId)    optional: the title this window last knew for the conversation, without marks, or '': the
 *                            tab keeps it, or failing that the title its resource carries, while the open conversation
 *                            reports none, rather than going back to "New conversation"
 *   iconFor(activity, snapshot)
 *                            optional: the tab's icon ({ light, dark } Uris) for the conversation's activity, 'working',
 *                            'waiting', 'background' or 'stopped', and its snapshot; or undefined to leave it. For a
 *                            conversation the Agent Tower background process has, and for one whose resume failed, the
 *                            snapshot is { sessionId, engine } alone, `engine` the agent the failure named ('' for none):
 *                            this window's router may not know the conversation, as after a reload
 *   onDidChangeLook(fn, sessionId)
 *                            optional: fires when the label or icon for the same state changes (the colour theme, the
 *                            conversation's plan)
 *   heldPage(panel, { sessionId, engine, banner, retry, history })
 *                            optional: puts into `panel` the history of a conversation another program has open, with
 *                            `banner` ({ text, retry, busy, error? }) above it and a message box that sends nothing;
 *                            `retry()` opens it again; with `history` false no history is read. Returns
 *                            { banner(next), refresh(), dispose() }, refresh reading the history again, or null when
 *                            the conversation's engine cannot read it unopened
 *   onReleased(sessionId, fn)
 *                            optional: fn() once the program that had the conversation open lets it go; returns
 *                            something with dispose()
 *   onHeldChanged(sessionId, fn)
 *                            optional: fn() each time the engine says the conversation changed while another program
 *                            has it open, as when a turn there writes it: the history page reads its history again
 *                            (at most every HELD_READ_MS, or deps.heldReadMs); returns something with dispose()
 *   watchBackground(sessionId, { gone, changed })
 *                            optional: for a conversation the Agent Tower background process has while it is busy
 *                            there (an `elsewhere` failure with `background`, src/host/host-let-go.js): gone() once that
 *                            process lets go of it, changed({ words }) when its account of it changes; returns
 *                            something with dispose()
 *   backgroundHistory(sessionId)
 *                            optional: Promise of that conversation's events as the background process has them, or
 *                            null
 *   backgroundAnswer(sessionId, method, params)
 *                            optional: answers a prompt of that conversation in the background process (host-let-go.js
 *                            answer()), for the history page's permission and question cards
 *   backgroundAct(sessionId, method, params), backgroundTakes(sessionId)
 *                            optional: does in that conversation's turn in the background process what the history
 *                            page's Stop, message box and Run in background ask for (host-let-go.js act()), and says
 *                            whether that process takes them (takes()); the page's message box is in use while a turn
 *                            runs or waits for an answer there (the banner's `live`)
 *   backgroundLater(sessionId, text, extra)
 *                            optional: keeps a message the history page sent that the background process did not take,
 *                            as it let go of the conversation first, to be sent once the conversation opens here
 *   engineOf(sessionId)      optional: the conversation's engine id, for an error that does not name it
 *   openingStage(sessionId)  optional: what opening the conversation waits for now, in words for the log and the line
 *                            under the block a tab shows meanwhile (the conversation host's answer, its history, the
 *                            model list), or ''
 *   openingLook(sessionId)   optional: { engine, title } for that block before the conversation is open: its agent as
 *                            far as the window knows it ('' when it does not), and its title without marks ('' for a
 *                            new one); engineOf(), and the title the window last knew or the tab's resource carries,
 *                            otherwise
 *   renameRestored(uri, keep, readState)
 *                            optional: whether the tab of `uri` is a restored tab that is moved under a resource
 *                            carrying its title before it has a page (src/host/restored-front.js): its page is not made
 *                            here then, unless keep() is called; readState() resolves with the saved state VS Code
 *                            restored the tab with, read by a stub page, or null
 *   blank(entry)             optional: whether the open conversation `entry` has nothing to show yet, as a new
 *                            conversation's: its page may give its tab to a conversation picked in its Recent sessions
 *                            (handOver)
 *   log(line)                optional
 */
/* Whether the open conversation `entry` is a Codex one that waits for its first message, with no thread (its
   standsBy()). */
function waitsHere(entry) {
  const c = entry && entry.conversation;
  try { return !!c && typeof c.standsBy === 'function' && c.standsBy() === true; } catch (_) { return false; }
}

/*
 * A tab's webview panel in a shape of its own, for a page that may give its tab to another conversation (handOver()):
 * its events follow the tab's, and release() lets the page and its conversation go as the tab's closing would, its own
 * onDidDispose firing, while the tab stays. dispose() closes the tab. `adopt` { text }, for the conversation that takes
 * a page over, is its adoptsPage (src/ui/chat-panel.js).
 */
function relayPanel(panel, adopt = null) {
  const gone = new Set(), changed = new Set();
  let done = false;
  const on = (set) => (fn, thisArg) => {
    const f = (e) => fn.call(thisArg, e);
    set.add(f);
    return { dispose: () => set.delete(f) };
  };
  const fire = (set, e) => { for (const f of [...set]) { try { f(e); } catch (_) { /* the listener's own */ } } };
  let subs = [];
  const relay = {
    get webview() { return panel.webview; },
    get visible() { return !done && panel.visible === true; },
    get active() { return !done && panel.active === true; },
    get viewColumn() { return panel.viewColumn; },
    get title() { return panel.title; },
    set title(t) { if (!done) panel.title = t; },
    get iconPath() { return panel.iconPath; },
    set iconPath(v) { if (!done) panel.iconPath = v; },
    adoptsPage: adopt,
    reveal(column, preserveFocus) { if (!done) panel.reveal(column, preserveFocus); },
    onDidChangeViewState: on(changed),
    onDidDispose: on(gone),
    get disposed() { return done; },
    dispose() { if (!done) panel.dispose(); },
    release() {
      if (done) return;
      done = true;
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      fire(gone);
      gone.clear();
      changed.clear();
    },
  };
  subs = [panel.onDidChangeViewState(() => { if (!done) fire(changed, { webviewPanel: relay }); }), panel.onDidDispose(() => relay.release())];
  return relay;
}

class ChatEditorProvider {
  constructor(deps) {
    this.deps = deps;
    /* Session id -> the tabs that show why it did not open. */
    this.failed = new Map();
    /* The tab resource -> how many tabs of it this extension host resolved and still has (src/host/orphan-tabs.js). */
    this.live = new Map();
    /* Session id -> the tabs still opening it (open()), and the openings themselves. */
    this.opening = new Map();
    this.pending = new Map();
    /* The panel -> { id, tab, release } of the conversation its page shows (attach()). */
    this.shown = new Map();
  }

  /* Whether a tab other than `tab` that is still open is opening `id`: a tab opened again in the place of one that
     closed while it opened (src/host/orphan-tabs.js) waits for the same opening. */
  openingElsewhere(id, tab) {
    const tabs = this.opening.get(id);
    return !!tabs && [...tabs].some((t) => t !== tab && !t.gone);
  }

  /* manager.open(id), opened again when the conversation it gives was closed here before the tab could take it up. */
  async take(id) {
    const { manager } = this.deps;
    let r = await manager.open(id);
    for (let n = 0; n < 2 && r.ok && manager.get(id) !== r.entry; n++) r = await manager.open(id);
    return r;
  }

  /* Whether this extension host resolved a tab of `uri` that is still open. */
  resolved(uri) { return (this.live.get(String(uri)) || 0) > 0; }

  openCustomDocument(uri) { return { uri, dispose() {} }; }

  /* What VS Code is given as resolveCustomEditor() (the file's head says why). The opening has begun by the time it
     resolves, so settled() waits for it. */
  resolveShown(document, panel) {
    let going;
    try { going = this.resolveCustomEditor(document, panel); } catch (e) { going = Promise.reject(e); }
    Promise.resolve(going).catch((e) => this.log(`opening the tab of ${sessionOfUri(document && document.uri) || 'a conversation'} failed: ${(e && e.stack) || e}`));
    return undefined;
  }

  /* Resolves when every opening of `id` begun by a tab of this window is over, whether it opened or failed;
     settledFor() does the same for the conversation of a tab's document. */
  settled(id) {
    const all = this.pending.get(id);
    return all && all.size ? Promise.allSettled([...all]).then(() => undefined) : Promise.resolve();
  }

  settledFor(document) { return this.settled(sessionOfUri(document && document.uri)); }

  async resolveCustomEditor(document, panel) {
    const id = sessionOfUri(document.uri);
    /* view: a history page from heldPage; released: its onReleased subscription; trying: an attempt to open it
       again; again: another was asked for meanwhile. */
    const named = nameOfUri(document.uri);
    const tab = { panel, gone: false, view: null, released: null, trying: null, again: false, uriTitle: named === NO_TITLE ? '' : named };
    const key = String(document.uri);
    this.live.set(key, (this.live.get(key) || 0) + 1);
    panel.onDidDispose(() => {
      const n = (this.live.get(key) || 0) - 1;
      if (n > 0) this.live.set(key, n); else this.live.delete(key);
      tab.gone = true;
      this.settle(id, tab);
    });
    if (!id) { panel.webview.html = page('This tab has no valid conversation id.'); return; }
    /* The tab shows the opening block from now until its chat page is made, except where there is a page to take over
       as it is (the sidebar's, src/ui/chat-panel.js adoptsPage), and where it gives way to a tab under its title
       (renameRestored below), which shows the block in its place. */
    const splashNow = () => { if (!panel.adoptsPage) this.splash(id, tab); };
    /* The title goes on the tab before the conversation opens, and stays there when the conversation cannot open
       (another window has it, or opening failed). */
    const keep = async () => {
      if (tab.gone) return;
      let known = '';
      try { known = (this.deps.titleOf && this.deps.titleOf(id)) || ''; } catch (_) { known = ''; }
      if (known && panel.title !== known) panel.title = known;
      await this.open(id, tab);
    };
    /* A restored tab whose resource does not carry its title gives way to a tab whose resource does, and that tab makes
       the page. */
    let renamed = false;
    try {
      renamed = !!(this.deps.renameRestored && this.deps.renameRestored(document.uri,
        () => { splashNow(); keep().catch((e) => this.log(`opening ${id} where it was restored failed: ${(e && e.stack) || e}`)); }, () => savedStateOf(panel, this.lookOf(id, tab))));
    } catch (_) { renamed = false; }
    if (renamed) return;
    splashNow();
    await keep();
  }

  /* Opens conversation `id` in the tab, or leaves a page there that says why it did not. */
  async open(id, tab) {
    let tabs = this.opening.get(id);
    if (!tabs) this.opening.set(id, (tabs = new Set()));
    tabs.add(tab);
    const going = this.openIn(id, tab);
    let all = this.pending.get(id);
    if (!all) this.pending.set(id, (all = new Set()));
    all.add(going);
    try {
      await going;
    } finally {
      tabs.delete(tab);
      if (!tabs.size && this.opening.get(id) === tabs) this.opening.delete(id);
      all.delete(going);
      if (!all.size && this.pending.get(id) === all) this.pending.delete(id);
    }
  }

  /* While `id` opens in `tab`. After SLOW_OPEN_MS the tab's page is replaced by the opening block with a line saying
     what the opening waits for (deps.openingStage), unless the tab already has a real page (a history page, a page to
     be taken over), and the log names the conversation and that stage, again every SLOW_LOG_MS. Every SPLASH_TICK_MS
     meanwhile, a tab showing the block is redrawn if what the block says has changed. done() ends it and, once the
     opening was slow, logs how long it took. */
  slowOpen(id, tab) {
    const started = Date.now();
    let slow = false;
    const stageNow = () => { try { return this.deps.openingStage ? String(this.deps.openingStage(id) || '') : ''; } catch (_) { return ''; } };
    const stage = () => { const s = stageNow(); return s ? `, waiting for ${s}` : ''; };
    const pageless = () => !tab.gone && !tab.view && !tab.adopt && !tab.panel.adoptsPage;
    const first = setTimeout(() => {
      if (tab.gone) return;
      slow = true;
      if (pageless()) this.splash(id, tab, openingSplash.whyOf(stageNow()), true);
      this.log(`opening ${id} in its tab: nothing yet after ${SLOW_OPEN_MS / 1000} s${stage()}`);
    }, SLOW_OPEN_MS);
    const again = setInterval(() => { if (!tab.gone) this.log(`opening ${id} in its tab has waited ${Math.round((Date.now() - started) / 1000)} s${stage()}`); }, SLOW_LOG_MS);
    const tick = setInterval(() => { if (pageless() && this.showsSplash(tab)) this.splash(id, tab, slow ? openingSplash.whyOf(stageNow()) : ''); }, SPLASH_TICK_MS);
    for (const x of [first, again, tick]) if (x && typeof x.unref === 'function') x.unref();
    return {
      done: () => {
        clearTimeout(first);
        clearInterval(again);
        clearInterval(tick);
        if (slow) this.log(`opening ${id} in its tab took ${Date.now() - started} ms`);
      },
    };
  }

  /* What the opening block of `tab` says for `id` now: { engine, title, place, conversation } (src/ui/opening-splash.js). */
  lookOf(id, tab) {
    let look = null;
    try { look = this.deps.openingLook ? this.deps.openingLook(id) : null; } catch (_) { look = null; }
    let engine = look && typeof look.engine === 'string' ? look.engine : '';
    if (!engine) { try { engine = this.deps.engineOf ? String(this.deps.engineOf(id) || '') : ''; } catch (_) { engine = ''; } }
    const title = String((look && look.title) || this.known(id) || tab.uriTitle || '');
    return { engine, title, place: tab.panel.inSidebar ? 'sidebar' : 'tab', conversation: id };
  }

  /* Puts the opening block's page in `tab`, with the line `why` under the block: only where it says something the tab
     does not show yet, unless `force`, which puts it in place of any page. */
  splash(id, tab, why = '', force = false) {
    if (tab.gone) return;
    const look = { ...this.lookOf(id, tab), why: String(why || '') };
    const key = JSON.stringify(look);
    if (!force && tab.splashKey === key && this.showsSplash(tab)) return;
    const html = openingSplash.page(look);
    try { tab.panel.webview.html = html; } catch (_) { return; }
    tab.splashKey = key;
    tab.splashHtml = html;
  }

  /* Whether `tab` shows the page splash() put in it last. */
  showsSplash(tab) {
    try { return !!tab.splashHtml && tab.panel.webview.html === tab.splashHtml; } catch (_) { return false; }
  }

  async openIn(id, tab) {
    const { manager } = this.deps;
    const { panel } = tab;
    const waiting = this.slowOpen(id, tab);
    let r;
    try { r = await this.take(id); } finally { waiting.done(); }
    if (!tab.gone && !r.ok && r.pid && this.deps.busy) {
      let own = false;
      try { own = !!(this.deps.ownWindow && this.deps.ownWindow(id)); } catch (_) { own = false; }
      this.dropView(tab);
      /* The page it would have taken over is gone. */
      tab.adopt = null;
      panel.webview.html = page(own ? TAKING_BACK_PAGE : BUSY_PAGE);
      let taken = false;
      try { taken = (await this.deps.busy(id, r.pid)) === true; } catch (_) { /* told nothing */ }
      if (taken && !tab.gone) r = await this.take(id);
    }
    /* A tab that closed while it opened lets go of the conversation, unless another tab has it or is opening it. */
    if (tab.gone) {
      if (r.ok && !manager.panelOf(id) && !this.openingElsewhere(id, tab)) manager.close(id);
      return;
    }
    if (!r.ok) { this.fail(id, tab, r); return; }
    /* Taken up first, so that the conversation is not let go of while its history is read again. */
    if (typeof manager.unshown === 'function' && manager.unshown(id) && this.deps.refresh) {
      manager.attach(id, panel);
      try { await this.deps.refresh(id, r.entry); } catch (e) { this.log(`reading ${id} again for its page failed: ${(e && e.message) || e}`); }
      if (tab.gone) { manager.detach(id, panel); return; }
    }
    this.settle(id, tab);
    this.attach(id, tab, r.entry);
  }

  attach(id, tab, entry) {
    const { manager } = this.deps;
    /* Three kinds of page have a panel of their own (relayPanel), which lets go of the page without closing the tab: a
       Codex page that waits for its first message, which may give its tab to the conversation that message starts
       (handOver()); a page of a conversation with nothing to show yet, which may give its tab to one picked in its
       Recent sessions; and the page of the conversation that takes a tab over. */
    let blank = false;
    try { blank = !tab.panel.inSidebar && typeof this.deps.blank === 'function' && this.deps.blank(entry) === true; } catch (_) { blank = false; }
    const relayed = !tab.panel.inSidebar && (!!tab.adopt || waitsHere(entry) || blank);
    const panel = relayed ? relayPanel(tab.panel, tab.adopt || null) : tab.panel;
    tab.adopt = null;
    const subs = [];
    manager.attach(id, panel);
    if (panel !== tab.panel) manager.detach(id, tab.panel);
    try { if (this.deps.reopened) this.deps.reopened(id); } catch (_) { /* best effort */ }
    let view = null;
    try { view = this.deps.show(panel, entry) || null; } catch (e) {
      this.log(`showing ${id} failed: ${(e && e.stack) || e}`);
      panel.webview.html = page(`The chat page could not be shown: ${(e && e.message) || e}`);
    }
    const front = () => {
      if (!panel.active) return;
      manager.seen(id);
      /* As the agent's own interface showing it, which the session list counts as seen at once (a row's viewedAt); not in
         a window without the focus, where nobody is looking. */
      if (typeof manager.viewed === 'function' && !(vscode.window.state && vscode.window.state.focused === false)) manager.viewed(id);
      try { this.deps.focus(id); } catch (_) { /* nobody listening */ }
    };
    let icon;
    const retitle = () => {
      let s = manager.snapshot(id);
      if (!s) return;
      if (!s.named) {
        const kept = this.known(id) || tab.uriTitle;
        if (kept) s = { ...s, title: kept };
      }
      let engine = '';
      try { engine = this.deps.engineOf ? String(this.deps.engineOf(id) || '') : ''; } catch (_) { engine = ''; }
      const codex = engine === 'codex';
      /* A Codex sub-agent's own tab is titled Codex, as Codex's page titles it: the listing that page reads a tab's
         title from leaves sub-agents out. Its page names it on its parent line; the lists keep its title. */
      let sub = false;
      try { sub = codex && !!view && typeof view.parentOf === 'function' && !!view.parentOf(); } catch (_) { sub = false; }
      /* A Claude Code conversation without a title yet is "Claude Code" on its tab, as the Claude Code panel's is. */
      const untitled = !s.named && s.title === NO_TITLE;
      const titled = (codex && untitled) || sub ? { ...s, title: CODEX_NO_TITLE } : engine === 'claude' && untitled ? { ...s, title: CLAUDE_NO_TITLE } : s;
      const named = { ...titled, title: tabTitle(titled.title) };
      let label = named.title;
      try { if (this.deps.label) label = this.deps.label(named) || named.title; } catch (_) { label = named.title; }
      if (label && panel.title !== label) panel.title = label;
      let next;
      try { next = this.deps.iconFor ? this.deps.iconFor(s.activity, s) : undefined; } catch (_) { next = undefined; }
      if (next && next !== icon) { icon = next; panel.iconPath = next; }
      if (s.title && s.title !== NO_TITLE && view && typeof view.dispatch === 'function' && view.state && view.state.title !== s.title) view.dispatch({ type: 'title', title: s.title });
    };
    retitle();
    subs.push(manager.onDidChange((e) => { if (e && e.sessionId === id) retitle(); }));
    if (this.deps.onDidChangeLook) subs.push(this.deps.onDidChangeLook(retitle, id));
    subs.push(panel.onDidChangeViewState(front));
    /* The page lets go of the conversation: the tab closed, or it was handed over to another (handOver()). */
    const record = { id, tab, panel };
    this.shown.set(tab.panel, record);
    subs.push(panel.onDidDispose(() => {
      if (this.shown.get(tab.panel) === record) this.shown.delete(tab.panel);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      try { if (view && typeof view.dispose === 'function') view.dispose(); } catch (_) { /* gone */ }
      manager.detach(id, panel);
    }));
    front();
  }

  /*
   * Hands the tab of this window that shows conversation `from` over to conversation `to`, started for `from`'s first
   * message `text`: `from` lets go of it, and `to` takes over its page as it is, the message shown on it as it sends
   * (src/ui/chat-panel.js adoptsPage), as the chat sidebar's page is taken over (src/host/chat-sidebar.js inPlaceOf).
   * With `adopt` false, `to` is a conversation picked on `from`'s page, which has nothing to show (its Recent sessions):
   * the tab gets a page built for `to`, as the Claude Code panel opens a recent session where it was picked.
   * The tab keeps its resource, which VS Code does not change: the caller names `to` for it first (agenttower-source
   * heirs). Resolves true once `to` has the page, false when it did not open there (the tab says why, as a tab of its
   * own would), and null, with nothing changed, when no tab here shows `from`.
   */
  async handOver(from, to, { text = '', adopt = true } = {}) {
    const record = [...this.shown.values()].find((r) => r.id === from && !r.tab.gone && typeof r.panel.release === 'function');
    if (!record || !to || to === from) return null;
    const real = record.tab.panel;
    record.panel.release();
    const tab = { panel: real, gone: false, view: null, released: null, trying: null, again: false, uriTitle: '', adopt: adopt === false ? null : { text: String(text || '') } };
    real.onDidDispose(() => { tab.gone = true; this.settle(to, tab); });
    this.log(adopt === false ? `the tab of ${from} goes to ${to}, picked on its page` : `the tab of ${from} goes to ${to}, started for its first message`);
    await this.open(to, tab);
    const now = this.shown.get(real);
    return !!now && now.id === to;
  }

  /* The tab keeps a page that says why `id` did not open, and is listed for reopen() and reopenFailed(). */
  fail(id, tab, r) {
    /* The page says why from now on: no page is there to take over (handOver()). */
    tab.adopt = null;
    let tabs = this.failed.get(id);
    if (!tabs) this.failed.set(id, (tabs = new Set()));
    tabs.add(tab);
    let engine = r.engine || '';
    try { if (!engine && this.deps.engineOf) engine = String(this.deps.engineOf(id) || ''); } catch (_) { engine = ''; }
    tab.failure = { code: r.code || '', engine, pid: r.pid || 0, ...(r.notInstalled === true ? { notInstalled: true } : {}) };
    if (r.code === 'elsewhere' && !r.pid && r.background && this.background(id, tab, r)) return;
    if (r.code === 'elsewhere' && !r.pid && this.held(id, tab, r)) return;
    if (this.resumeFailed(id, tab, r)) return;
    this.dropView(tab);
    this.dropReleased(tab);
    this.dropAction(tab);
    /* What the page offers to do about it (deps.failAction), as downloading the OpenCode it lacked. */
    let action = null;
    try { action = !r.pid && this.deps.failAction ? this.deps.failAction(id, tab.failure, r) || null : null; } catch (_) { action = null; }
    if (r.code === 'leaseHeld') this.followRelease(id, tab);
    if (action) {
      tab.panel.webview.options = { ...(tab.panel.webview.options || {}), enableScripts: true };
      tab.panel.webview.html = actionPage(`This conversation could not be opened: ${action.text || r.error || 'unknown error'}`, action.label);
      tab.action = tab.panel.webview.onDidReceiveMessage((m) => {
        if (!m || m.type !== 'failAction') return;
        Promise.resolve().then(() => action.run()).catch((e) => this.log(`${action.label} for ${id} failed: ${(e && e.message) || e}`));
      });
      return;
    }
    tab.panel.webview.html = page(r.pid ? BUSY_PAGE : `This conversation could not be opened: ${r.error || 'unknown error'}`);
  }

  /* A tab of a conversation an earlier Agent Tower background process still has open opens it once that process lets
     it go (onReleased). */
  followRelease(id, tab) {
    if (tab.released || !this.deps.onReleased) return;
    try { const s = this.deps.onReleased(id, () => this.retry(id, tab)); if (s) tab.released = s; } catch (_) { /* opened again by hand */ }
  }

  /* Shows the history of `id`, which another program has open; false when there is no such page for its engine. */
  held(id, tab, r) {
    const where = r.where || whereOf(r.error);
    let engine = r.engine || '';
    try { if (!engine && this.deps.engineOf) engine = String(this.deps.engineOf(id) || ''); } catch (_) { engine = ''; }
    const banner = { text: heldText(where, engine), retry: true, busy: false };
    if (tab.view) {
      try {
        tab.view.banner(banner);
        if (typeof tab.view.refresh === 'function') tab.view.refresh();
      } catch (e) { this.log(`showing where ${id} is open failed: ${(e && e.message) || e}`); }
    } else {
      if (!this.deps.heldPage) return false;
      let view = null;
      try { view = this.deps.heldPage(tab.panel, { sessionId: id, engine, banner, retry: () => this.retry(id, tab) }) || null; } catch (e) {
        this.log(`showing the history of ${id} failed: ${(e && e.stack) || e}`);
        view = null;
      }
      if (!view) return false;
      tab.view = view;
    }
    this.titleHeld(id, tab);
    this.log(`${id} is open elsewhere (${r.where || 'unnamed'}): its tab shows the history`);
    if (!tab.released) {
      const subs = [];
      try { const s = this.deps.onReleased ? this.deps.onReleased(id, () => this.retry(id, tab)) : null; if (s) subs.push(s); } catch (_) { /* tried again by hand */ }
      try { const s = this.deps.onHeldChanged ? this.deps.onHeldChanged(id, () => this.heldChanged(tab)) : null; if (s) subs.push(s); } catch (_) { /* read again by hand */ }
      subs.push({ dispose: () => { if (tab.heldRead) clearTimeout(tab.heldRead); tab.heldRead = null; } });
      tab.released = { dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
    }
    return true;
  }

  /* The program that has the conversation of `tab` open changed it: its history page reads it again, once within
     HELD_READ_MS of the first change, while no attempt to open it here runs (which reads it anew either way). */
  heldChanged(tab) {
    if (tab.gone || tab.heldRead) return;
    tab.heldRead = setTimeout(() => {
      tab.heldRead = null;
      if (tab.gone || tab.trying || !tab.view || typeof tab.view.refresh !== 'function') return;
      try { tab.view.refresh(); } catch (e) { this.log(`reading again the history of a conversation open elsewhere failed: ${(e && e.message) || e}`); }
    }, Number.isFinite(this.deps.heldReadMs) ? this.deps.heldReadMs : HELD_READ_MS);
    if (tab.heldRead && typeof tab.heldRead.unref === 'function') tab.heldRead.unref();
  }

  /* Shows `id`, which the Agent Tower background process has while it is busy there (host-let-go.js): its history as
     that process has it, read again as its account changes, under a banner that says what it does there (the error's
     words), a permission prompt or question in it answered in that process (backgroundAnswer), its turn's Stop, a
     message and Run in background done there while the turn runs (backgroundAct), and opens it once that process lets
     go of it. Where no history page can be made, the words alone. */
  background(id, tab, r) {
    let engine = r.engine || '';
    try { if (!engine && this.deps.engineOf) engine = String(this.deps.engineOf(id) || ''); } catch (_) { engine = ''; }
    const text = String(r.error || '');
    const acts = typeof this.deps.backgroundAct === 'function';
    const liveIn = (state) => (acts && TURN_THERE.has(String(state || '')) ? { live: true } : {});
    const banner = { text, retry: true, busy: false, ...liveIn(r.background) };
    this.heldIcon(id, tab, r.background, engine);
    if (tab.view) {
      try {
        tab.view.banner(banner);
        if (typeof tab.view.refresh === 'function') tab.view.refresh();
      } catch (e) { this.log(`showing what ${id} does in the background process failed: ${(e && e.message) || e}`); }
    } else {
      const read = this.deps.backgroundHistory ? () => this.deps.backgroundHistory(id) : null;
      const answer = this.deps.backgroundAnswer ? (method, params) => this.deps.backgroundAnswer(id, method, params) : undefined;
      const turn = acts ? {
        act: (method, params) => this.deps.backgroundAct(id, method, params),
        ...(this.deps.backgroundTakes ? { takes: () => this.deps.backgroundTakes(id) } : {}),
        ...(this.deps.backgroundLater ? { later: (words, extra) => this.deps.backgroundLater(id, words, extra) } : {}),
      } : {};
      let view = null;
      try { view = this.deps.heldPage && read ? this.deps.heldPage(tab.panel, { sessionId: id, engine, banner, retry: () => this.retry(id, tab), read, answer, ...turn }) || null : null; } catch (e) {
        this.log(`showing the history of ${id} from the background process failed: ${(e && e.stack) || e}`);
        view = null;
      }
      if (view) tab.view = view;
      else tab.panel.webview.html = page(text);
    }
    this.titleHeld(id, tab);
    this.log(`${id} is ${r.background} in the Agent Tower background process: its tab opens it once that lets go of it`);
    if (!tab.released) {
      const subs = [];
      const again = () => this.retry(id, tab);
      const changed = (info) => {
        if (info && typeof info.state === 'string') this.heldIcon(id, tab, info.state, engine);
        if (!tab.view) return;
        try {
          if (info && info.words) tab.view.banner({ text: info.words, retry: true, busy: false, ...liveIn(info.state) });
          if (typeof tab.view.refresh === 'function') tab.view.refresh();
        } catch (_) { /* the next change tells it again */ }
      };
      try { const w = this.deps.watchBackground ? this.deps.watchBackground(id, { gone: again, changed }) : null; if (w) subs.push(w); } catch (_) { /* tried again by hand */ }
      try { const s = this.deps.onReleased ? this.deps.onReleased(id, again) : null; if (s) subs.push(s); } catch (_) { /* tried again by hand */ }
      tab.released = { dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
    }
    return true;
  }

  /* The icon of a tab whose conversation the Agent Tower background process has, by what it does there (`state`, the
     host's: 'working', 'waiting', 'background', or anything else, drawn as stopped), as the tab had it while the
     conversation ran here, the icon of `engine`, the agent that process names for it; once the conversation opens here,
     its own activity gives the icon (attach()). */
  heldIcon(id, tab, state, engine = '') {
    let next;
    try { next = this.deps.iconFor ? this.deps.iconFor(String(state || ''), { sessionId: id, engine: String(engine || '') }) : undefined; } catch (_) { next = undefined; }
    if (next && !tab.gone && tab.panel.iconPath !== next) tab.panel.iconPath = next;
  }

  /* A Codex conversation that did not open, in a tab that says so as Codex's own page does; false when it is not one or
     there is no such page. */
  resumeFailed(id, tab, r) {
    let engine = r.engine || '';
    try { if (!engine && this.deps.engineOf) engine = String(this.deps.engineOf(id) || ''); } catch (_) { engine = ''; }
    const banner = resumeFailed.bannerOf(r, engine);
    if (!banner) return false;
    this.dropReleased(tab);
    if (tab.view) {
      try { tab.view.banner(banner); } catch (e) { this.log(`showing why ${id} did not open failed: ${(e && e.message) || e}`); }
    } else {
      if (!this.deps.heldPage) return false;
      let view = null;
      try { view = this.deps.heldPage(tab.panel, { sessionId: id, engine, banner, retry: () => this.retry(id, tab), history: false, surface: resumeFailed.surfaceOf(engine) }) || null; } catch (e) {
        this.log(`showing why ${id} did not open failed: ${(e && e.stack) || e}`);
        view = null;
      }
      if (!view) return false;
      tab.view = view;
    }
    this.titleHeld(id, tab);
    resumeFailed.dressTab(tab.panel, engine, { known: this.known(id), icon: () => this.deps.iconFor && this.deps.iconFor('stopped', { sessionId: id, engine, running: false }) });
    return true;
  }

  /* The title this window last knew for `id`, or ''. */
  known(id) {
    try { return String((this.deps.knownTitle && this.deps.knownTitle(id)) || ''); } catch (_) { return ''; }
  }

  /* A tab that shows the history of a conversation another program has open takes the title this window knows for it
     (the list's), in place of "New conversation" or an older one. */
  titleHeld(id, tab) {
    let t = '';
    try { t = (this.deps.titleOf && this.deps.titleOf(id)) || ''; } catch (_) { t = ''; }
    if (t && !tab.gone && tab.panel.title !== t) tab.panel.title = t;
  }

  /* Gives every tab that shows why its conversation did not open the title now known for it; call when titles are
     learned, as when the list is read. */
  retitleFailed() {
    for (const [id, tabs] of this.failed) for (const tab of tabs) this.titleHeld(id, tab);
  }

  /* Opens `id` in a tab that shows why it did not open. One attempt at a time; one asked for meanwhile follows it. */
  retry(id, tab) {
    if (tab.gone) return Promise.resolve();
    if (tab.trying) { tab.again = true; return tab.trying; }
    try {
      if (tab.view) tab.view.banner({ text: OPENING, retry: true, busy: true });
      else this.splash(id, tab, '', true);
    } catch (_) { /* the attempt still runs */ }
    tab.trying = this.open(id, tab).catch((e) => this.log(`opening ${id} again failed: ${(e && e.stack) || e}`)).then(() => {
      tab.trying = null;
      const tabs = this.failed.get(id);
      if (tab.again && !tab.gone && tabs && tabs.has(tab)) { tab.again = false; return this.retry(id, tab); }
      tab.again = false;
      return undefined;
    });
    return tab.trying;
  }

  /*
   * Opens `id` again in each tab of this window that shows why it did not open, as when the conversation is picked in a
   * list again. False when no tab does.
   */
  reopen(id) {
    const tabs = this.failed.get(id);
    if (!tabs || !tabs.size) return false;
    for (const tab of [...tabs]) this.retry(id, tab);
    return true;
  }

  /*
   * Opens again each tab of this window whose conversation did not open for a reason `test({ code, engine, pid,
   * notInstalled? }, id)` accepts, as once the program it lacked is in place: `notInstalled` true where the engine said
   * its program is not installed. Returns how many tabs it tried.
   */
  reopenFailed(test) {
    let n = 0;
    for (const [id, tabs] of [...this.failed]) {
      for (const tab of [...tabs]) {
        let take = false;
        try { take = test(tab.failure || { code: '', engine: '', pid: 0 }, id) === true; } catch (_) { take = false; }
        if (take) { n++; this.retry(id, tab); }
      }
    }
    return n;
  }

  /* The tab no longer shows why `id` did not open: it opened, or it closed. */
  settle(id, tab) {
    const tabs = id ? this.failed.get(id) : null;
    if (tabs) { tabs.delete(tab); if (!tabs.size) this.failed.delete(id); }
    this.dropView(tab);
    this.dropReleased(tab);
    this.dropAction(tab);
  }

  dropView(tab) {
    const v = tab.view;
    tab.view = null;
    try { if (v && typeof v.dispose === 'function') v.dispose(); } catch (_) { /* gone */ }
  }

  dropAction(tab) {
    const d = tab.action;
    tab.action = null;
    try { if (d) d.dispose(); } catch (_) { /* gone */ }
  }

  dropReleased(tab) {
    const d = tab.released;
    tab.released = null;
    try { if (d && typeof d.dispose === 'function') d.dispose(); } catch (_) { /* gone */ }
  }

  log(line) { try { if (this.deps.log) this.deps.log(line); } catch (_) { /* not logged */ } }
}

module.exports = { ChatEditorProvider, page, heldText, whereOf, tabTitle, relayPanel };
