// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Builds a chat page again when one of its scripts or style sheets did not arrive.
 *
 * A webview's page and every file it loads normally go through the editor's webview service worker, and all webviews
 * of every window share one of those workers. The address a worker is registered under includes the remote the window
 * is connected to, so when windows on two different remotes are open, each one that builds a webview registers the
 * worker under its own address and the browser installs it again. A page made while that happens is not served by any
 * worker: its requests for its files go out to the network and fail at once. The answer to a request already in
 * flight when the worker changes goes to the new worker, and the old one, which still holds the request, gives up on
 * it after 30 seconds. Either way the page never gets its files.
 *
 * The worker also serves only so many file requests at once (32 since VS Code 1.130), and gives each one 30 seconds to
 * be answered once it has its place. A page closed while it is loading leaves each of its requests in its place for
 * those 30 seconds, and the requests behind them wait. A request that waited so fails no sooner than 30 seconds after
 * it got its place. Building the page again at once then only adds its requests behind the same ones and leaves those
 * of the page it replaces in the line.
 *
 * Setting the panel's HTML again makes the editor build a new page, served by whichever worker is in place by then, as
 * the editor's Developer: Reload Webviews command does. The page itself reports a script or style sheet that did not
 * arrive, and how long the page had been loading by then (pageWatch, below, runs inline before the page's other
 * scripts); a script that arrived and threw would throw again, and is not reported. Twice at most for one panel, so
 * that a page whose file really is missing stops being rebuilt, with a line in the log: a file that failed within
 * SLOW_MS was not waited for, and the page is built again 2 and 10 seconds after the reports; one that failed later
 * waited for the worker, and the page is built again QUEUED_MS after the report, by when every request that held a
 * place when it failed has been answered or given up on.
 *
 * It also builds the page again when the page asked for its view ('ready') and did not take it. The editor keeps a
 * page it is given in a hidden frame until that page's load event, or for 200 ms after it wrote the page there, and
 * then shows it in place of the page before; until then whatever is posted to the webview waits for the new page.
 * Those 200 ms are one timer for the whole webview, which a load event of any of its frames stops. So when the page
 * on the screen is still loading as the next one is given, as the sidebar's page is when the sidebar takes another
 * conversation just after it showed one, and its load event comes within those 200 ms, the new page is never shown
 * and never gets a message; it still runs, and asks for its view. A page that says it tells which view it took
 * (media/chat.js, 'ready' with tellsTaken) is sent its view with a number, and says 'viewTaken' with that number as
 * soon as the view comes. One that has not said so TAKEN_MS after it asked is built again: setting the HTML again
 * makes the editor put a new page in a new hidden frame, with a timer of its own, which shows it. Twice at most, as for
 * a missing script, and counted apart from those builds.
 */
const DELAYS_MS = [2000, 10000];
/* A view that comes reaches a page that is shown within moments: one held while the page is hidden goes to it once
   the editor shows it, at most 200 ms after the page was written. */
const TAKEN_MS = 3000;
const TAKEN_BUILDS = 2;
/* A failure later than this came from a request the worker held: one with no worker to go to fails within moments,
   and one the worker held fails only after the 30 seconds it gives an answer. */
const SLOW_MS = 20000;
/* The worker's 30 seconds for an answer. */
const QUEUED_MS = 30000;
const MARK = /\n?<!-- built again \d+ -->$/;

/* The editor sends a new page only when the HTML changes. */
function marked(html, n) {
  return String(html).replace(MARK, '') + `\n<!-- built again ${n} -->`;
}

/*
 * Runs in the page, inline and before the page's other scripts, as `(${pageWatch})(window, acquireVsCodeApi)`. Reports
 * the first of the page's <script src> and style sheet <link> elements that fails to load ('scriptNotDelivered'
 * { file, waited }, `waited` the milliseconds since the page started loading). A page may take its VS Code API object
 * only once, so this shares it with media/chat.js as window.ChatVsCodeApi(), taken when either first needs it. Each
 * message posted through it carries the id of the page (`pageId`, its root element's data-page-id when it has one),
 * so that a panel can tell its own page's messages from those of a page another panel built in the same webview
 * (src/ui/chat-panel.js ownsMessage). Its source text is what the page runs, so it uses nothing from this module.
 *
 * A page another panel takes over in place (src/ui/chat-panel.js adoptsPage) goes by that panel's id and names its
 * conversation from then on, as media/chat.js sets them on 'adopt', while the webview's HTML keeps the id and the
 * conversation the page was built with. VS Code builds the page again from that HTML when it reloads the webviews,
 * and keeps only the state the page saved. So media/chat.js keeps the takeover in that state
 * (window.ChatKeepTakeover({ pageId, conversation, cwd })), and a page built again from the same HTML takes it up as it
 * takes the API, before anything is posted: its root goes by the id again, and window.ChatTakeover holds the
 * conversation and folders for media/chat.js to name its body by. A page built from another HTML, with another id,
 * leaves it alone.
 */
function pageWatch(win, acquire) {
  if (!win || typeof acquire !== 'function') return;
  let api = null;
  const rootOf = () => { try { return (win.document && win.document.documentElement) || null; } catch (_) { return null; } };
  const idNow = () => {
    const root = rootOf();
    return root && root.dataset ? root.dataset.pageId || '' : '';
  };
  /* The id the page's HTML gave it, which a takeover kept in its state is told apart by. */
  const builtAs = idNow();
  const named = (real) => ({
    postMessage(message, transfer) {
      const id = idNow();
      const m = id && message && typeof message === 'object' && !Array.isArray(message) ? { ...message, pageId: id } : message;
      return transfer === undefined ? real.postMessage(m) : real.postMessage(m, transfer);
    },
    getState: () => real.getState(),
    setState: (state) => real.setState(state),
  });
  const stateOf = () => { try { const s = api.getState(); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch (_) { return {}; } };
  const takeUp = () => {
    const t = stateOf().takenOver;
    const root = rootOf();
    if (!builtAs || !root || !root.dataset || !t || typeof t !== 'object' || t.builtAs !== builtAs || typeof t.pageId !== 'string' || !t.pageId) return;
    root.dataset.pageId = t.pageId;
    win.ChatTakeover = { pageId: t.pageId, conversation: typeof t.conversation === 'string' ? t.conversation : '', cwd: typeof t.cwd === 'string' ? t.cwd : '' };
  };
  const get = () => {
    if (api) return api;
    api = named(acquire());
    takeUp();
    return api;
  };
  win.ChatVsCodeApi = get;
  win.ChatKeepTakeover = (to) => {
    if (!builtAs || !to || typeof to.pageId !== 'string' || !to.pageId) return;
    try {
      get().setState({ ...stateOf(), takenOver: { builtAs, pageId: to.pageId, conversation: String(to.conversation || ''), cwd: String(to.cwd || '') } });
    } catch (_) { /* not kept */ }
  };
  let told = false;
  win.addEventListener('error', (e) => {
    const el = e && e.target;
    if (told || !el) return;
    const src = el.tagName === 'SCRIPT' ? el.src : el.tagName === 'LINK' && /(^|\s)stylesheet(\s|$)/i.test(String(el.rel || '')) ? el.href : '';
    if (!src) return;
    told = true;
    const file = String(src).split(/[?#]/)[0].split('/').pop();
    const clock = win.performance;
    const waited = clock && typeof clock.now === 'function' ? Math.round(clock.now()) : 0;
    try { get().postMessage({ type: 'scriptNotDelivered', file, waited }); } catch (_) { /* no API to tell with */ }
  }, true);
}

/* The inline script for the page, with the CSP nonce that lets it run; `also`, more of the page's own source that runs
   in it after this (src/ui/early-keys.js), so that the page keeps one inline script. */
function watchScript(nonce, also = '') {
  return `<script nonce="${nonce}">(${pageWatch})(window, typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi : null);${also}</script>`;
}

/*
 * One panel's rebuilds. create({ webview, build, onBuild, log, setTimer, clearTimer, delays, slow, queued, taken, takenBuilds }):
 *   webview     the panel's webview, whose html is set again
 *   build()     the page's HTML, made afresh (its nonce too)
 *   onBuild(n)  called just before the n-th new page is set, so that the caller waits for that page's 'ready'
 *   log(line)   writes a line to the extension's log
 *   gaveUp(file)  optional: called once, when the page still did not get `file` after the last build, so that the user
 *               is told the page will not work, as Claude Code's panel tells it couldn't load
 * notDelivered(file, waited) is called with each report and returns the delay of the build it scheduled, or 0: none
 * while one is waiting, and none after the last delay. asked(tells) is called as the page's 'ready' is answered, and
 * returns the number its view goes with, or 0 for a page that does not tell which view it took (`tells` false);
 * took(n) is called with the page's 'viewTaken'. A later ask stands in for an earlier one, whose view no longer
 * counts; so does a new page built for a missing script, which asks again. dispose() stops a build not yet made, for a
 * panel that was closed.
 */
function create({ webview, build, onBuild = () => {}, log = () => {}, gaveUp = () => {}, setTimer = setTimeout, clearTimer = clearTimeout,
  delays = DELAYS_MS, slow = SLOW_MS, queued = QUEUED_MS, taken = TAKEN_MS, takenBuilds = TAKEN_BUILDS } = {}) {
  let reports = 0;
  let built = 0;
  let timer = null;
  let gone = false;
  /* The pages made so far, whose count ends the HTML (marked). */
  let made = 0;
  /* The views asked for so far, the timer of the latest while it waits to be taken, and the builds for one that was not. */
  let asks = 0;
  let askTimer = null;
  let untaken = 0;
  let untakenGaveUp = false;
  const name = (file) => {
    const f = String(file || '').slice(0, 120);
    return /^[\w.-]+$/.test(f) ? f : 'a script';
  };
  const stopAsk = () => {
    if (askTimer) clearTimer(askTimer);
    askTimer = null;
  };
  /* Sets a new page; false when it could not be made or set. */
  const setPage = (n) => {
    let html;
    try { html = build(); } catch (e) { log(`could not be made again: ${(e && e.message) || e}`); return false; }
    try {
      onBuild(n);
      stopAsk();
      made += 1;
      webview.html = marked(html, made);
      return true;
    } catch (_) { return false; /* the panel was closed meanwhile */ }
  };
  return {
    notDelivered(file, waited = 0) {
      if (gone || timer) return 0;
      reports += 1;
      if (reports > delays.length) {
        if (reports === delays.length + 1) {
          log(`still did not get ${name(file)} after being built again ${delays.length} times; left as it is`);
          try { gaveUp(name(file)); } catch (_) { /* nobody to tell */ }
        }
        return 0;
      }
      const n = reports;
      const held = Number.isFinite(waited) && waited >= slow;
      const ms = held ? Math.max(delays[n - 1], queued) : delays[n - 1];
      timer = setTimer(() => {
        timer = null;
        if (gone || !setPage(n)) return;
        built = n;
        log(held ? `did not get ${name(file)} after waiting ${Math.round(waited / 1000)} s for it; built again ${Math.round(ms / 1000)} s later (${n} of ${delays.length})`
          : `did not get ${name(file)}; built again (${n} of ${delays.length})`);
      }, ms);
      return ms;
    },
    asked(tells) {
      stopAsk();
      if (gone || tells !== true) return 0;
      asks += 1;
      const n = asks;
      askTimer = setTimer(() => {
        askTimer = null;
        if (gone || n !== asks) return;
        if (untaken >= takenBuilds) {
          if (!untakenGaveUp) log(`still did not take the view it asked for after being built again ${takenBuilds} times; left as it is`);
          untakenGaveUp = true;
          return;
        }
        if (!setPage(untaken + 1)) return;
        untaken += 1;
        log(`did not take the view it asked for within ${Math.round(taken / 1000)} s; built again (${untaken} of ${takenBuilds})`);
      }, taken);
      if (askTimer && typeof askTimer.unref === 'function') askTimer.unref();
      return n;
    },
    took(n) {
      if (Number.isInteger(n) && n === asks) stopAsk();
    },
    state() { return { reports, built, waiting: !!timer, gaveUp: reports > delays.length }; },
    /* The views asked for, the builds for one not taken, and whether it gave up on them. */
    views() { return { asked: asks, built: untaken, gaveUp: untakenGaveUp }; },
    dispose() {
      gone = true;
      if (timer) clearTimer(timer);
      timer = null;
      stopAsk();
    },
  };
}

module.exports = { create, marked, pageWatch, watchScript, DELAYS_MS, SLOW_MS, QUEUED_MS, TAKEN_MS, TAKEN_BUILDS };
