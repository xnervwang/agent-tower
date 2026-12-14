// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dialog a chat page shows in place of sending when its conversation takes no message, as Codex's own page shows
 * it for one started with no folder open: "Unable to send message", the reason under it, a wide OK and a close button
 * at its corner. OK, the close button, Escape and a click beside it each close it; the message stays in the box, which
 * has the focus again. The host's side is chat/src/host/send-blocked.js: the page's caps carry `sendBlock`
 * ({ title, message } or null), and a 'sendBlocked' message brings the dialog up for a send the engine refused.
 *
 * The page loads this file as window.SendBlocked before chat.js, which asks refuse() before it sends what is in the
 * box: true when the message is not to be sent (the dialog is then up). blockOf(caps) is the logic, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SendBlocked = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE = 'Unable to send message';

  /* { title, message } from a caps or 'sendBlocked' message, or null when it says sending is not blocked. */
  function blockOf(m) {
    const b = m && typeof m === 'object' ? (m.type === 'sendBlocked' ? m : m.sendBlock) : null;
    if (!b || typeof b !== 'object' || typeof b.message !== 'string' || !b.message.trim()) return null;
    return { title: typeof b.title === 'string' && b.title.trim() ? b.title : TITLE, message: b.message };
  }

  let block = null;
  let cover = null;
  let lastFocus = null;

  function close() {
    if (!cover || cover.hidden) return;
    cover.hidden = true;
    const input = document.getElementById('input');
    const back = lastFocus && lastFocus.isConnected ? lastFocus : input;
    lastFocus = null;
    if (back && typeof back.focus === 'function') back.focus();
  }

  function build() {
    cover = document.createElement('div');
    cover.className = 'sb-cover';
    cover.hidden = true;
    const box = document.createElement('div');
    box.className = 'sb-dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'sbTitle');
    box.setAttribute('aria-describedby', 'sbText');
    box.tabIndex = -1;
    const title = document.createElement('h2');
    title.id = 'sbTitle';
    title.className = 'sb-title';
    const text = document.createElement('p');
    text.id = 'sbText';
    text.className = 'sb-text';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'sb-ok';
    ok.textContent = 'OK';
    ok.addEventListener('click', close);
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'sb-close';
    shut.title = 'Close dialog';
    shut.setAttribute('aria-label', 'Close dialog');
    const mark = document.createElement('i');
    mark.className = 'codicon codicon-close';
    mark.setAttribute('aria-hidden', 'true');
    shut.append(mark);
    shut.addEventListener('click', close);
    box.append(title, text, ok, shut);
    cover.append(box);
    /* A click beside the dialog closes it, as one outside Codex's own does. */
    cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
    /* Escape closes it wherever the focus is, before the page's own keys see it. */
    window.addEventListener('keydown', (e) => {
      if (!cover || cover.hidden) return;
      if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      /* Tab stays in the dialog, between OK and the close button. */
      if (e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); (document.activeElement === ok ? shut : ok).focus(); }
    }, true);
    document.body.append(cover);
  }

  /* Brings the dialog up with `b` ({ title, message }). */
  function show(b) {
    if (!b) return;
    if (!cover) build();
    cover.querySelector('.sb-title').textContent = b.title || TITLE;
    cover.querySelector('.sb-text').textContent = b.message;
    if (cover.hidden) lastFocus = document.activeElement;
    cover.hidden = false;
    const ok = cover.querySelector('.sb-ok');
    ok.focus();
    /* Again once the key that sent has been handled, which may give the box the focus back. */
    setTimeout(() => { if (!cover.hidden) ok.focus(); }, 0);
  }

  /* Whether what is in the box is not to be sent; the dialog is up when it is not. */
  function refuse() {
    if (!block) return false;
    show(block);
    return true;
  }

  if (typeof window === 'object' && window && typeof window.addEventListener === 'function' && typeof document === 'object') {
    window.addEventListener('message', (e) => {
      const m = (e && e.data) || {};
      if (m.type === 'caps') block = blockOf(m);
      else if (m.type === 'sendBlocked') show(blockOf(m));
    });
  }

  return { blockOf, refuse, show, close, TITLE };
}));
