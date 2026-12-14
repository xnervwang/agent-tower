// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's page in the chat sidebar while Codex has no credentials and its model provider takes an OpenAI sign-in, as
 * Codex's own sidebar shows it in their place: "Codex" over the ways in, laid over the whole home page
 * (chat/src/host/chat-sidebar.js embeds this file; the host says when, with homeCodex { signIn: true }).
 *
 *   Sign in with ChatGPT   Codex's own sign-in: the host starts it and opens its page in the browser, and the page is
 *                          left with Cancel Sign-in until Codex says it ended
 *   Use API Key            a box for the key, with the one OPENAI_API_KEY holds put in when there is one, Get API Key
 *                          (OpenAI's page of keys), Cancel and OK, which gives the key to Codex
 *   More options           shows, and Less options hides, Use device code: the host starts a device code sign-in and
 *                          opens its page, and the page shows the code with a button that copies it, Cancel and Open
 *                          browser
 *
 * A sign-in that ends well shows the step Codex's page shows after one, once for each way of signing in: three lines on
 * what to keep in mind and Continue, which goes to the home page. One that fails says "Sign-in failed: <why>" in the home
 * page's note.
 *
 * The page asks with homeSignIn { how }: 'chatgpt', 'deviceCode', 'cancel' { loginId }, 'apiKey' { apiKey }, 'envKey',
 * 'open' { url }, 'copy' { text }, 'accepted' { kind }, and 'refresh' for the home page drawn anew; it hears
 * homeSignInState { state: 'idle' | 'pending' | 'device' | 'done' | 'failed', loginId?, userCode?, url?, kind?, error?,
 * accepted? } and homeSignInKey { value }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexSignIn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    title: 'Codex', chatgpt: 'Sign in with ChatGPT', cancelSignIn: 'Cancel Sign-in', apiKey: 'Use API Key', device: 'Use device code',
    more: 'More options', less: 'Less options', keyLabel: 'Enter your OpenAI API key', keyHint: 'sk-...', cloud: 'Cloud chats disabled with API key',
    getKey: 'Get API Key', cancel: 'Cancel', ok: 'OK', deviceSays: 'To use a device code to log in, click the open browser button and paste the code below.',
    deviceLabel: 'Device code', openBrowser: 'Open browser', copy: 'Copy', copied: 'Copied',
    autonomy: 'Decide how much autonomy you want to grant', autonomyMore: 'For more details, see the ', docs: 'Codex docs',
    mistakes: 'Codex can make mistakes', review: 'Review the code it writes and commands it runs',
    powered: 'Powered by your ChatGPT account', limits: 'Uses your plan’s rate limits and ', training: 'training data preferences', next: 'Continue',
  });
  const LINKS = Object.freeze({ keys: 'https://platform.openai.com/api-keys', docs: 'https://developers.openai.com/codex/ide', training: 'https://chatgpt.com/#settings/DataControls' });
  /* How long Copy says Copied, as Codex's page keeps it. */
  const COPIED_MS = 2000;

  /* What the page shows for `s`: { view: 'start' | 'pending' | 'device' | 'apiKey' | 'legal', more, key, keyBusy, device }. */
  function viewOf(s) {
    if (!s || !s.signIn) return s && s.legal ? 'legal' : 'none';
    if (s.legal) return 'legal';
    if (s.state === 'pending') return 'pending';
    if (s.state === 'device') return 'device';
    if (s.apiKey) return 'apiKey';
    return 'start';
  }
  /* Whether OK takes the key: not while it is blank or on its way. */
  const keyReady = (s) => !!s && String(s.key || '').trim().length > 0 && !s.keyBusy;

  function create({ api, doc = typeof document !== 'undefined' ? document : null, setTimeout: later = (fn, ms) => setTimeout(fn, ms) } = {}) {
    if (!doc) return null;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* gone */ } };
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const s = { signIn: false, state: 'idle', more: false, apiKey: false, key: '', keyBusy: false, loginId: '', userCode: '', url: '', copied: false, legal: null, accepted: [] };
    const box = el('div', 'cx-signin');
    box.id = 'cxSignIn';
    box.hidden = true;
    doc.body.append(box);
    const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
    const link = (text, href) => { const a = el('a', 'cx-signin-link', text); a.href = href; a.addEventListener('click', (e) => { e.preventDefault(); post({ type: 'homeSignIn', how: 'open', url: href }); }); return a; };

    function paintStart(foot) {
      const col = el('div', 'cx-signin-ways');
      col.append(button('cx-signin-btn primary', WORDS.chatgpt, () => post({ type: 'homeSignIn', how: 'chatgpt' })));
      col.append(button('cx-signin-btn', WORDS.apiKey, () => { s.apiKey = true; s.key = ''; post({ type: 'homeSignIn', how: 'envKey' }); paint(); }));
      const fold = el('div', `cx-signin-fold${s.more ? ' open' : ''}`);
      fold.setAttribute('aria-hidden', s.more ? 'false' : 'true');
      const inner = el('div', 'cx-signin-fold-in');
      const dev = button('cx-signin-btn', WORDS.device, () => post({ type: 'homeSignIn', how: 'deviceCode' }));
      dev.tabIndex = s.more ? 0 : -1;
      inner.append(dev);
      fold.append(inner);
      col.append(fold);
      const toggle = button('cx-signin-more', s.more ? WORDS.less : WORDS.more, () => { s.more = !s.more; paint(); });
      col.append(toggle);
      foot.append(col);
    }
    function paintPending(foot) {
      const col = el('div', 'cx-signin-ways pending');
      col.append(button('cx-signin-btn primary', WORDS.cancelSignIn, () => post({ type: 'homeSignIn', how: 'cancel', loginId: s.loginId })));
      foot.append(col);
    }
    function paintDevice(foot) {
      const panel = el('div', 'cx-signin-panel');
      panel.append(el('p', 'cx-signin-says', WORDS.deviceSays));
      const code = el('div', 'cx-signin-code');
      code.setAttribute('role', 'presentation');
      const copy = button('cx-signin-copy', '', (e) => { e.stopPropagation(); copyCode(); });
      copy.setAttribute('aria-label', s.copied ? WORDS.copied : WORDS.copy);
      copy.title = s.copied ? WORDS.copied : WORDS.copy;
      copy.innerHTML = s.copied
        ? '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
      code.addEventListener('click', copyCode);
      code.append(copy, el('p', 'cx-signin-code-label', WORDS.deviceLabel), el('p', 'cx-signin-code-value', s.userCode || '......'));
      panel.append(code);
      const row = el('div', 'cx-signin-row');
      row.append(button('cx-signin-ghost', WORDS.cancel, () => post({ type: 'homeSignIn', how: 'cancel', loginId: s.loginId })));
      const open = button('cx-signin-ok', WORDS.openBrowser, () => { if (s.url) post({ type: 'homeSignIn', how: 'open', url: s.url }); });
      open.disabled = !s.url;
      row.append(open);
      panel.append(row);
      foot.append(panel);
    }
    function copyCode() {
      if (!s.userCode) return;
      post({ type: 'homeSignIn', how: 'copy', text: s.userCode });
      s.copied = true;
      paint();
      later(() => { s.copied = false; if (viewOf(s) === 'device') paint(); }, COPIED_MS);
    }
    function paintKey(foot) {
      const panel = el('div', 'cx-signin-panel');
      const label = el('label', 'cx-signin-label', WORDS.keyLabel);
      const input = el('input', 'cx-signin-input');
      input.type = 'text';
      input.placeholder = WORDS.keyHint;
      input.value = s.key;
      input.spellcheck = false;
      input.addEventListener('input', () => { s.key = input.value; ok.disabled = !keyReady(s); });
      input.addEventListener('focus', () => input.select());
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && keyReady(s)) { e.preventDefault(); submit(); } if (e.key === 'Escape') { e.preventDefault(); close(); } });
      label.append(input);
      panel.append(label, el('p', 'cx-signin-cloud', WORDS.cloud));
      const row = el('div', 'cx-signin-row');
      const get = link(WORDS.getKey, LINKS.keys);
      get.classList.add('cx-signin-getkey');
      get.insertAdjacentHTML('beforeend', '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5v3.5a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1H7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      const end = el('div', 'cx-signin-row-end');
      const close = () => { s.apiKey = false; s.keyBusy = false; paint(); };
      end.append(button('cx-signin-ghost', WORDS.cancel, close));
      const ok = button('cx-signin-ok', WORDS.ok, submit);
      ok.disabled = !keyReady(s);
      if (s.keyBusy) ok.classList.add('busy');
      end.append(ok);
      row.append(get, end);
      panel.append(row);
      foot.append(panel);
      later(() => { if (doc.activeElement !== input && input.isConnected) { input.focus(); input.select(); } }, 0);
    }
    function submit() {
      if (!keyReady(s)) return;
      s.keyBusy = true;
      post({ type: 'homeSignIn', how: 'apiKey', apiKey: String(s.key).trim() });
      paint();
    }
    function paintLegal(foot) {
      const list = el('ul', 'cx-signin-legal');
      const item = (icon, title, body) => {
        const li = el('li', 'cx-signin-legal-row');
        const i = el('span', 'cx-signin-legal-icon');
        i.innerHTML = icon;
        const words = el('div', 'cx-signin-legal-words');
        words.append(el('div', 'cx-signin-legal-title', title));
        const d = el('div', 'cx-signin-legal-body');
        for (const part of body) d.append(typeof part === 'string' ? doc.createTextNode(part) : part);
        words.append(d);
        li.append(i, words);
        list.append(li);
      };
      const stroke = (d) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      item(stroke('M5 3.5h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM8 3.5V1.5M6 7h.01M10 7h.01M6.5 9.5h3'), WORDS.autonomy, [WORDS.autonomyMore, link(WORDS.docs, LINKS.docs)]);
      item(stroke('M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 7.5v4M8 5h.01'), WORDS.mistakes, [WORDS.review]);
      item(stroke('M8 1.5l1.8 3.7 4 .6-2.9 2.8.7 4L8 10.7l-3.6 1.9.7-4-2.9-2.8 4-.6z'), WORDS.powered, [WORDS.limits, link(WORDS.training, LINKS.training)]);
      const next = button('cx-signin-btn primary cx-signin-next', WORDS.next, () => {
        post({ type: 'homeSignIn', how: 'accepted', kind: s.legal });
        s.legal = null;
        post({ type: 'homeSignIn', how: 'refresh' });
        paint();
      });
      const wrap = el('div', 'cx-signin-legal-wrap');
      wrap.append(list, next);
      foot.append(wrap);
    }

    function paint() {
      const view = viewOf(s);
      box.hidden = view === 'none';
      doc.body.classList.toggle('cx-signing-in', !box.hidden);
      box.classList.toggle('legal', view === 'legal');
      if (box.hidden) { box.replaceChildren(); return; }
      const col = el('div', 'cx-signin-col');
      const top = el('div', 'cx-signin-top');
      if (view !== 'legal') top.append(el('h1', 'cx-signin-title', WORDS.title));
      const foot = el('div', 'cx-signin-foot');
      if (view === 'start') paintStart(foot);
      else if (view === 'pending') paintPending(foot);
      else if (view === 'device') paintDevice(foot);
      else if (view === 'apiKey') paintKey(foot);
      else paintLegal(foot);
      col.append(top, foot);
      box.replaceChildren(col);
    }

    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        const was = s.signIn;
        s.signIn = m.on === true && m.signIn === true;
        if (!s.signIn && was) Object.assign(s, { state: 'idle', apiKey: false, keyBusy: false, more: false });
        paint();
        return false;
      }
      if (m.type === 'homeSignInKey') {
        if (s.apiKey && !s.key && typeof m.value === 'string') { s.key = m.value.slice(0, 1000); paint(); }
        return true;
      }
      if (m.type !== 'homeSignInState') return false;
      const st = String(m.state || '');
      if (st === 'pending' || st === 'device') Object.assign(s, { state: st, loginId: String(m.loginId || ''), userCode: String(m.userCode || ''), url: String(m.url || ''), apiKey: false });
      else if (st === 'done') {
        const kind = m.kind === 'apiKey' ? 'apiKey' : 'chatgpt';
        const seen = Array.isArray(m.accepted) && m.accepted.includes(kind);
        Object.assign(s, { state: 'idle', apiKey: false, keyBusy: false, more: false, legal: seen ? null : kind });
        if (seen) post({ type: 'homeSignIn', how: 'refresh' });
      } else Object.assign(s, { state: 'idle', keyBusy: false, loginId: '', userCode: '', url: '' });
      paint();
      return true;
    }
    return { onMessage, state: () => ({ ...s, view: viewOf(s) }), element: box };
  }

  /* On the sidebar's home page, the part attaches itself to the page's own messages once the page's script, which comes
     after this one, has given out the page's API. */
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const attach = () => {
      if (!document.getElementById('home') || typeof window.ChatVsCodeApi !== 'function') return;
      const part = create({ api: window.ChatVsCodeApi() });
      if (part) window.addEventListener('message', (ev) => part.onMessage(ev.data));
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach, { once: true });
    else attach();
  }

  return { create, viewOf, keyReady, WORDS, LINKS };
}));
