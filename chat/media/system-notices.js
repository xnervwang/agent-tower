// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A page's side of the notifications of the operating system that Agent Tower's core puts up while no VS Code window
 * has the focus (src/system-notices.js, which names the messages). Every chat page loads it, Claude Code's, Codex's,
 * OpenCode's and Antigravity's alike, and so does the Conversations list (src/page/session-list-page.js): the page
 * runs in the VS Code client, so the browser's Notification it uses shows on the user's own computer, a Remote-SSH
 * window's too.
 *
 * follow({ post, listen, root }) says the page's Notification.permission at once and whenever the core asks. Told to
 * put one up, it checks the permission again: with anything but 'granted' it puts nothing up and says so. A click on
 * one takes it down and says which it was; the core opens the conversation. The page asks for no permission: what the
 * client grants a page is what it has.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SystemNotices = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ASK = 'systemNoticeAsk', SHOW = 'systemNotice', CLOSE = 'systemNoticeClose';
  const PERMISSION = 'systemNoticePermission', CLICKED = 'systemNoticeClicked', SHOWN = 'systemNoticeShown';
  const KNOWN = ['granted', 'denied', 'default'];

  /* deps: { post(message), listen(fn), root }, `root` the page's window, whose Notification is read each time. */
  function follow({ post, listen, root }) {
    const Notice = () => (root && typeof root.Notification === 'function' ? root.Notification : null);
    const permission = () => {
      const N = Notice();
      if (!N) return 'unsupported';
      try { return KNOWN.includes(N.permission) ? N.permission : 'unsupported'; } catch (_) { return 'unsupported'; }
    };
    const say = (m) => { try { post(m); } catch (_) { /* the host has gone */ } };
    /* tag -> the notification this page has up for it. */
    const up = new Map();
    const takeDown = (tag) => {
      const n = up.get(tag);
      if (!n) return;
      up.delete(tag);
      try { n.onclick = null; n.close(); } catch (_) { /* already gone */ }
    };
    const putUp = (m) => {
      const tag = m.tag;
      const p = permission();
      if (p !== 'granted') { say({ type: SHOWN, tag, shown: false, permission: p }); return; }
      takeDown(tag);
      let n;
      try { n = new (Notice())(typeof m.title === 'string' ? m.title : '', { body: typeof m.body === 'string' ? m.body : '', tag }); } catch (_) {
        say({ type: SHOWN, tag, shown: false, permission: p });
        return;
      }
      up.set(tag, n);
      n.onclick = () => {
        if (up.get(tag) === n) up.delete(tag);
        try { n.close(); } catch (_) { /* already gone */ }
        try { if (typeof root.focus === 'function') root.focus(); } catch (_) { /* the core brings the window forward */ }
        say({ type: CLICKED, tag });
      };
      n.onclose = () => { if (up.get(tag) === n) up.delete(tag); };
      say({ type: SHOWN, tag, shown: true, permission: p });
    };
    listen((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === ASK) say({ type: PERMISSION, permission: permission() });
      else if (m.type === CLOSE) for (const tag of Array.isArray(m.tags) ? m.tags.map(String) : [...up.keys()]) takeDown(tag);
      else if (m.type === SHOW && typeof m.tag === 'string' && m.tag) putUp(m);
    });
    /* A page that goes away takes down what it has up. */
    try { if (root && typeof root.addEventListener === 'function') root.addEventListener('pagehide', () => { for (const tag of [...up.keys()]) takeDown(tag); }); } catch (_) { /* nothing to listen to */ }
    say({ type: PERMISSION, permission: permission() });
    return { permission, up: () => [...up.keys()] };
  }

  return { follow, ASK, SHOW, CLOSE, PERMISSION, CLICKED, SHOWN };
}));
