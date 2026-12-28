// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Notifications of the operating system (agentTower.systemNotifications, docs/notifications.md), put up while no VS
 * Code window on this machine has the focus. Which window puts one up, for what and when, is decided in
 * src/attention.js; this file only carries them to a page and back.
 *
 * Only a page can put one up: the browser's Notification runs in the VS Code client, so in a Remote-SSH window it
 * shows on the user's own computer while this extension runs on the remote one. Each page of Agent Tower that lives in
 * the window links itself here (link()): the chat pages, in their tabs and in the side bar, and the Conversations list
 * while it is in view. A page says what its Notification.permission is when it loads and whenever it is asked; a
 * notification goes to the page that linked last of those that can take one now and said 'granted', and the page checks
 * the permission again before it puts it up.
 *
 *   createRegistry({ log }) -> {
 *     offer({ post, alive, from }) -> { permission(p), clicked(tag), shown(tag, ok, permission), dispose() }
 *                    a page: `post(message)` sends it a message, `alive()` says whether it can take one now, `from`
 *                    names it in the log and in pages()
 *     ready()        whether a page can take a notification now and said 'granted'
 *     show(notice)   puts up notice { tag, title, body, sourceId, sessionId, kind } on such a page; false when none
 *                    took it. A notice with the tag of one already up replaces it.
 *     close(tags)    takes down the notifications of those tags, or every one with null
 *     ask()          asks every page for its permission again
 *     onClick(fn)    fn(notice) when the user clicks one; returns { dispose }
 *     pages()        [{ from, permission, alive }], newest last
 *   }
 *   link(registry, { post, webview, alive, from }) -> stop()
 *                  a page's side of offer(): reads the page's messages from `webview` and offers the page once it has
 *                  said its permission. stop() takes it out and takes down what it has up.
 *
 * The messages, as chat/media/system-notices.js sends and reads them:
 *   to the page    { type: ASK }, { type: SHOW, tag, title, body }, { type: CLOSE, tags }   (tags null for all)
 *   from the page  { type: PERMISSION, permission }, { type: CLICKED, tag }, { type: SHOWN, tag, shown, permission }
 */

const ASK = 'systemNoticeAsk';
const SHOW = 'systemNotice';
const CLOSE = 'systemNoticeClose';
const PERMISSION = 'systemNoticePermission';
const CLICKED = 'systemNoticeClicked';
const SHOWN = 'systemNoticeShown';
const PERMISSIONS = ['granted', 'denied', 'default', 'unsupported'];
const MAX_TAG = 600;
const MAX_TITLE = 200;
const MAX_BODY = 300;
const MAX_FROM = 60;

const permissionOf = (v) => (PERMISSIONS.includes(v) ? v : 'unsupported');
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

function createRegistry({ log = () => {} } = {}) {
  /* The pages linked now, oldest first: { post, alive, from, permission }. */
  const pages = [];
  /* tag -> { page, notice }: what is up, by the page that put it up. */
  const up = new Map();
  const clicks = new Set();
  const say = (line) => { try { log(`system notification: ${line}`); } catch (_) { /* not logged */ } };
  const send = (page, message) => { try { page.post(message); return true; } catch (e) { say(`a page could not be reached: ${(e && e.message) || e}`); return false; } };
  const alive = (page) => { try { return page.alive() !== false; } catch (_) { return false; } };
  const usable = (page) => page.permission === 'granted' && alive(page);

  function offer({ post, alive: isAlive = () => true, from = '' } = {}) {
    if (typeof post !== 'function') return Object.freeze({ permission() {}, clicked() {}, shown() {}, dispose() {} });
    const page = { post, alive: typeof isAlive === 'function' ? isAlive : () => true, from: str(from, MAX_FROM) || 'a page', permission: 'unsupported' };
    pages.push(page);
    let gone = false;
    return Object.freeze({
      permission(p) {
        if (gone) return;
        const next = permissionOf(p);
        if (next !== page.permission) say(`${page.from} says its permission is ${next}`);
        page.permission = next;
      },
      clicked(tag) {
        if (gone) return;
        const had = up.get(str(tag, MAX_TAG));
        if (!had || had.page !== page) return;
        up.delete(str(tag, MAX_TAG));
        say(`clicked: ${had.notice.sourceId}/${had.notice.sessionId}`);
        for (const fn of [...clicks]) { try { fn(Object.assign({}, had.notice)); } catch (e) { say(`opening it: ${(e && e.message) || e}`); } }
      },
      /* The page put it up or, with `ok` false, could not, as when its permission changed since it last said. */
      shown(tag, ok, p) {
        if (gone) return;
        if (p !== undefined) page.permission = permissionOf(p);
        const had = up.get(str(tag, MAX_TAG));
        if (ok === false && had && had.page === page) { up.delete(str(tag, MAX_TAG)); say(`${page.from} did not put it up; its permission is ${page.permission}`); }
      },
      dispose() {
        if (gone) return;
        gone = true;
        const i = pages.indexOf(page);
        if (i >= 0) pages.splice(i, 1);
        for (const [tag, had] of [...up]) if (had.page === page) { up.delete(tag); send(page, { type: CLOSE, tags: [tag] }); }
      },
    });
  }

  function show(notice) {
    if (!notice || typeof notice !== 'object') return false;
    const tag = str(notice.tag, MAX_TAG);
    if (!tag) return false;
    const page = [...pages].reverse().find(usable);
    if (!page) return false;
    const had = up.get(tag);
    if (had && had.page !== page) send(had.page, { type: CLOSE, tags: [tag] });
    const kept = { tag, title: str(notice.title, MAX_TITLE), body: str(notice.body, MAX_BODY), sourceId: String(notice.sourceId || ''),
      sessionId: String(notice.sessionId || ''), kind: String(notice.kind || '') };
    if (!send(page, { type: SHOW, tag, title: kept.title, body: kept.body })) return false;
    up.delete(tag);
    up.set(tag, { page, notice: kept });
    say(`${kept.kind || 'notice'} of ${kept.sourceId}/${kept.sessionId} put up on ${page.from}`);
    return true;
  }

  function close(tags) {
    const which = tags == null ? [...up.keys()] : (Array.isArray(tags) ? tags : [tags]).map((t) => str(t, MAX_TAG)).filter((t) => up.has(t));
    const byPage = new Map();
    for (const tag of which) {
      const had = up.get(tag);
      up.delete(tag);
      if (!byPage.has(had.page)) byPage.set(had.page, []);
      byPage.get(had.page).push(tag);
    }
    for (const [page, list] of byPage) send(page, { type: CLOSE, tags: list });
    return which.length;
  }

  return Object.freeze({
    offer,
    ready: () => pages.some(usable),
    show,
    close,
    ask: () => { for (const page of [...pages]) send(page, { type: ASK }); },
    onClick: (fn) => { if (typeof fn !== 'function') return Object.freeze({ dispose() {} }); clicks.add(fn); return Object.freeze({ dispose: () => { clicks.delete(fn); } }); },
    pages: () => pages.map((p) => ({ from: p.from, permission: p.permission, alive: alive(p) })),
  });
}

/* A page's side: its messages from `webview` go to the registry, and it is offered once it has said its permission. */
function link(registry, { post, webview, alive = () => true, from = '' } = {}) {
  if (!registry || typeof registry.offer !== 'function' || typeof post !== 'function' || !webview || typeof webview.onDidReceiveMessage !== 'function') return () => {};
  let handle = null, stopped = false;
  let sub = null;
  try {
    sub = webview.onDidReceiveMessage((m) => {
      if (stopped || !m || typeof m !== 'object') return;
      if (m.type === PERMISSION) {
        if (!handle) handle = registry.offer({ post, alive, from });
        handle.permission(m.permission);
      } else if (m.type === CLICKED && handle) handle.clicked(m.tag);
      else if (m.type === SHOWN && handle) handle.shown(m.tag, m.shown !== false, m.permission);
    });
  } catch (_) { return () => {}; }
  /* A page that loaded before this link (a side bar view brought back into view) says its permission when asked. */
  try { post({ type: ASK }); } catch (_) { /* it says it when it loads */ }
  return () => {
    if (stopped) return;
    stopped = true;
    if (handle) handle.dispose();
    try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ }
  };
}

module.exports = { createRegistry, link, ASK, SHOW, CLOSE, PERMISSION, CLICKED, SHOWN, PERMISSIONS };
