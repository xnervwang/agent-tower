// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's page in the chat sidebar while Codex has no credentials and its model provider takes an OpenAI sign-in, laid
 * over the whole home page (chat/src/host/chat-sidebar.js embeds this file; the host says when, with
 * homeCodex { signIn: true }). It is the sign-in page the three kinds of conversation share, laid out as the Claude
 * Code panel's new look lays out its own: the name over each step; on the first, the question "How do you want to sign
 * in?" over Codex's ways in, the first a card in the primary colour and the others one framed list under it, each way
 * its name with a line beneath that says what it does.
 *
 *   Sign in with ChatGPT   Codex's own sign-in: the host starts it and opens its page in the browser; the page says
 *                          "Signing in…" with Back, which cancels it, until Codex says it ended, and "Continue in
 *                          browser" with the sign-in URL to copy when the host gives the URL
 *   Use API Key            a step with a box for the key, the one OPENAI_API_KEY holds put in when there is one, Get
 *                          API Key (OpenAI's page of keys), Continue, which gives the key to Codex, and Back
 *   Use device code        the host starts a device code sign-in and opens its page; the page shows "Continue in
 *                          browser" with the code and a button that copies it, the URL of the page, and Back
 *
 * A sign-in that ends well shows the step Codex's page shows after one, once for each way of signing in: three lines on
 * what to keep in mind and Continue, which goes to the home page. When the host gives the reason a sign-in failed with
 * the state, the page says it over the question until another way in is picked.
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
    title: 'Codex', signInTo: 'Sign in to Codex', question: 'How do you want to sign in?',
    chatgpt: 'Sign in with ChatGPT', chatgptNote: 'Use your ChatGPT plan and its rate limits',
    apiKey: 'Use API Key', apiKeyNote: 'Pay for API usage with an OpenAI API key',
    device: 'Use device code', deviceNote: 'Sign in with ChatGPT by entering a code in the browser, for remote and headless machines',
    signingIn: 'Signing in…', back: 'Back', browser: 'Continue in browser',
    urlSaysLocal: 'If the browser didn\'t open, or shows a connection error for localhost, visit this URL:',
    urlSays: 'If the browser didn\'t open, visit this URL:', urlLabel: 'Sign-in URL', codeSays: 'Enter this code on the sign-in page:',
    keyLabel: 'Enter your OpenAI API key', keyHint: 'sk-...', cloud: 'Cloud chats disabled with API key', getKey: 'Get API Key',
    copy: 'Copy', copied: 'Copied',
    autonomy: 'Decide how much autonomy you want to grant', autonomyMore: 'For more details, see the ', docs: 'Codex docs',
    mistakes: 'Codex can make mistakes', review: 'Review the code it writes and commands it runs',
    powered: 'Powered by your ChatGPT account', limits: 'Uses your plan’s rate limits and ', training: 'training data preferences', next: 'Continue',
  });
  const LINKS = Object.freeze({ keys: 'https://platform.openai.com/api-keys', docs: 'https://developers.openai.com/codex/ide', training: 'https://chatgpt.com/#settings/DataControls' });
  /* Codex's ways in, in the order the page lists them; `id` is the homeSignIn `how` a pick sends. */
  const METHODS = Object.freeze([
    Object.freeze({ id: 'chatgpt', label: WORDS.chatgpt, note: WORDS.chatgptNote, primary: true }),
    Object.freeze({ id: 'apiKey', label: WORDS.apiKey, note: WORDS.apiKeyNote, primary: false }),
    Object.freeze({ id: 'deviceCode', label: WORDS.device, note: WORDS.deviceNote, primary: false }),
  ]);
  /* What the page shows over its ways in: { title, question, methods: [{ id, label, note, primary }] }. */
  const page = () => ({ title: WORDS.title, question: WORDS.question, methods: METHODS.map((m) => ({ ...m })) });
  /* How long Copy says Copied. */
  const COPIED_MS = 2000;
  const COPY_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
  const ERROR_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.75v4M8 11h.01" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const COPIED_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* What the page shows for `s`: 'start' (the ways in), 'pending' ("Signing in…"), 'browser' ("Continue in browser"
     with the sign-in URL), 'device', 'apiKey', 'legal' (the step after a sign-in), or 'none'. */
  function viewOf(s) {
    if (!s || !s.signIn) return s && s.legal ? 'legal' : 'none';
    if (s.legal) return 'legal';
    if (s.state === 'starting') return 'pending';
    if (s.state === 'pending') return s.url ? 'browser' : 'pending';
    if (s.state === 'device') return 'device';
    if (s.apiKey) return 'apiKey';
    return 'start';
  }
  /* Whether Continue takes the key: not while it is blank or on its way. */
  const keyReady = (s) => !!s && String(s.key || '').trim().length > 0 && !s.keyBusy;

  function create({ api, doc = typeof document !== 'undefined' ? document : null, setTimeout: later = (fn, ms) => setTimeout(fn, ms) } = {}) {
    if (!doc) return null;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* gone */ } };
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    /* state: 'idle', 'starting' (a way in was picked and Codex has not said it began), 'pending', 'device'. `dropped`:
       Back was pressed while starting, so the sign-in that begins after it is cancelled as soon as Codex names it. */
    const s = { signIn: false, state: 'idle', apiKey: false, key: '', keyBusy: false, loginId: '', userCode: '', url: '', copied: '', legal: null, error: '', dropped: false };
    const box = el('div', 'cx-signin');
    box.id = 'cxSignIn';
    box.hidden = true;
    doc.body.append(box);
    const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
    /* Back, Continue: a button as wide as its words. */
    const action = (text, onClick, primary) => button(`cx-signin-button${primary ? ' primary' : ''}`, text, onClick);
    const link = (text, href) => { const a = el('a', 'cx-signin-link', text); a.href = href; a.addEventListener('click', (e) => { e.preventDefault(); post({ type: 'homeSignIn', how: 'open', url: href }); }); return a; };
    const errorBox = () => {
      const e = el('div', 'cx-signin-error');
      e.setAttribute('role', 'alert');
      const mark = el('span', 'cx-signin-error-mark');
      mark.innerHTML = ERROR_SVG;
      e.append(mark, el('span', null, s.error));
      return e;
    };

    function pick(id) {
      s.error = '';
      if (id === 'apiKey') {
        Object.assign(s, { apiKey: true, key: '', keyBusy: false });
        post({ type: 'homeSignIn', how: 'envKey' });
      } else {
        Object.assign(s, { state: 'starting', dropped: false, loginId: '', userCode: '', url: '', copied: '' });
        post({ type: 'homeSignIn', how: id });
      }
      paint();
    }
    function back() {
      if (s.state === 'starting') s.dropped = true;
      post({ type: 'homeSignIn', how: 'cancel', loginId: s.loginId });
      Object.assign(s, { state: 'idle', loginId: '', userCode: '', url: '', copied: '' });
      paint();
    }

    /* The name over every step, where the Claude Code panel has its own. */
    function head() {
      const h = el('div', 'cx-signin-head');
      const logo = el('div', 'cx-signin-logo', WORDS.title);
      logo.setAttribute('role', 'heading');
      logo.setAttribute('aria-level', '2');
      logo.setAttribute('aria-label', WORDS.signInTo);
      h.append(logo);
      return h;
    }
    function paintStart(at) {
      if (s.error) at.append(errorBox());
      const q = el('p', 'cx-signin-question', WORDS.question);
      q.dataset.question = '';
      at.append(q);
      const list = el('div', 'cx-signin-methods');
      METHODS.forEach((m, i) => {
        const card = el('div', `cx-signin-method${m.primary ? ' main' : ''}`);
        const b = button('cx-signin-way', m.label, () => pick(m.id));
        const note = el('p', 'cx-signin-note', m.note);
        note.id = `cxSignInWay${i}`;
        b.setAttribute('aria-describedby', note.id);
        card.append(b, note);
        list.append(card);
      });
      at.append(list);
    }
    function paintPending(at) {
      const wrap = el('div', 'cx-signin-signing');
      wrap.append(el('p', 'cx-signin-busy', WORDS.signingIn), action(WORDS.back, back));
      at.append(wrap);
    }
    /* A value to read and its Copy button side by side: the device code, or the sign-in URL. */
    function field(shown, which, onCopy) {
      const row = el('div', 'cx-signin-field');
      const done = s.copied === which;
      const copy = button('cx-signin-copy', '', (e) => { if (e && e.stopPropagation) e.stopPropagation(); onCopy(); });
      copy.dataset.copy = which;
      copy.title = done ? WORDS.copied : WORDS.copy;
      copy.setAttribute('aria-label', done ? WORDS.copied : WORDS.copy);
      copy.innerHTML = done ? COPIED_SVG : COPY_SVG;
      row.append(shown, copy);
      return row;
    }
    function copied(which) {
      s.copied = which;
      paint();
      later(() => { if (s.copied !== which) return; s.copied = ''; const v = viewOf(s); if (v === 'device' || v === 'browser') paint(); }, COPIED_MS);
    }
    function urlField(says) {
      const input = el('input', 'cx-signin-url');
      input.type = 'text';
      input.readOnly = true;
      input.value = s.url;
      input.setAttribute('aria-label', WORDS.urlLabel);
      input.addEventListener('click', () => input.select());
      const copyUrl = () => {
        if (!s.url) return;
        let put = false;
        try {
          const c = typeof navigator !== 'undefined' ? navigator.clipboard : null;
          if (c && typeof c.writeText === 'function') { Promise.resolve(c.writeText(s.url)).catch(() => {}); put = true; }
        } catch (_) { put = false; }
        if (!put) { try { input.select(); if (typeof doc.execCommand === 'function') doc.execCommand('copy'); } catch (_) { /* nothing to copy with */ } }
        copied('url');
      };
      return [el('p', null, says), field(input, 'url', copyUrl)];
    }
    function paintBrowser(at) {
      const wrap = el('div', 'cx-signin-browser');
      wrap.append(el('h3', 'cx-signin-busy', WORDS.browser), ...urlField(WORDS.urlSaysLocal), action(WORDS.back, back));
      at.append(wrap);
    }
    function paintDevice(at) {
      const wrap = el('div', 'cx-signin-browser');
      wrap.append(el('h3', 'cx-signin-busy', WORDS.browser), el('p', null, WORDS.codeSays));
      const code = el('div', 'cx-signin-usercode', s.userCode || '…');
      wrap.append(field(code, 'code', () => {
        if (!s.userCode) return;
        post({ type: 'homeSignIn', how: 'copy', text: s.userCode });
        copied('code');
      }));
      if (s.url) wrap.append(...urlField(WORDS.urlSays));
      wrap.append(action(WORDS.back, back));
      at.append(wrap);
    }
    function paintKey(at) {
      const wrap = el('div', 'cx-signin-browser cx-signin-key');
      const close = () => { Object.assign(s, { apiKey: false, keyBusy: false, error: '' }); paint(); };
      const label = el('label', 'cx-signin-label', WORDS.keyLabel);
      const input = el('input', 'cx-signin-input');
      input.type = 'text';
      input.placeholder = WORDS.keyHint;
      input.value = s.key;
      input.spellcheck = false;
      input.addEventListener('input', () => { s.key = input.value; go.disabled = !keyReady(s); });
      input.addEventListener('focus', () => input.select());
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && keyReady(s)) { e.preventDefault(); submit(); } if (e.key === 'Escape') { e.preventDefault(); close(); } });
      label.append(input);
      wrap.append(label);
      const note = el('p', 'cx-signin-note cx-signin-keynote');
      const get = link(WORDS.getKey, LINKS.keys);
      get.classList.add('cx-signin-getkey');
      get.insertAdjacentHTML('beforeend', '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5v3.5a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1H7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      note.append(el('span', null, WORDS.cloud), get);
      wrap.append(note);
      if (s.error) wrap.append(errorBox());
      const go = action(WORDS.next, submit, true);
      go.disabled = !keyReady(s);
      if (s.keyBusy) go.classList.add('busy');
      const row = el('div', 'cx-signin-actions');
      row.append(go, action(WORDS.back, close));
      wrap.append(row);
      at.append(wrap);
      later(() => { if (doc.activeElement !== input && input.isConnected) { input.focus(); input.select(); } }, 0);
    }
    function submit() {
      if (!keyReady(s)) return;
      s.keyBusy = true;
      s.error = '';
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
      if (view === 'legal') {
        const col = el('div', 'cx-signin-col');
        const foot = el('div', 'cx-signin-foot');
        paintLegal(foot);
        col.append(el('div', 'cx-signin-top'), foot);
        box.replaceChildren(col);
        return;
      }
      const at = el('div', `cx-signin-page ${view}`);
      if (view === 'start') paintStart(at);
      else if (view === 'pending') paintPending(at);
      else if (view === 'browser') paintBrowser(at);
      else if (view === 'device') paintDevice(at);
      else paintKey(at);
      box.replaceChildren(head(), at);
    }

    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        const was = s.signIn;
        s.signIn = m.on === true && m.signIn === true;
        if (!s.signIn && was) Object.assign(s, { state: 'idle', apiKey: false, keyBusy: false, error: '', dropped: false, copied: '' });
        paint();
        return false;
      }
      if (m.type === 'homeSignInKey') {
        if (s.apiKey && !s.key && typeof m.value === 'string') { s.key = m.value.slice(0, 1000); paint(); }
        return true;
      }
      if (m.type !== 'homeSignInState') return false;
      const st = String(m.state || '');
      if (st === 'pending' || st === 'device') {
        if (s.dropped) {
          s.dropped = false;
          post({ type: 'homeSignIn', how: 'cancel', loginId: String(m.loginId || '') });
          return true;
        }
        Object.assign(s, { state: st, loginId: String(m.loginId || ''), userCode: String(m.userCode || ''), url: String(m.url || ''), apiKey: false, copied: '' });
      } else if (st === 'done') {
        const kind = m.kind === 'apiKey' ? 'apiKey' : 'chatgpt';
        const seen = Array.isArray(m.accepted) && m.accepted.includes(kind);
        Object.assign(s, { state: 'idle', apiKey: false, keyBusy: false, error: '', legal: seen ? null : kind });
        if (seen) post({ type: 'homeSignIn', how: 'refresh' });
      } else {
        /* `dropped` stays: the idle that answers Back can come before the sign-in Back was pressed for. */
        Object.assign(s, { state: 'idle', keyBusy: false, loginId: '', userCode: '', url: '', copied: '' });
        if (typeof m.error === 'string' && m.error.trim()) s.error = m.error.trim().slice(0, 500);
      }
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

  return { create, viewOf, keyReady, page, WORDS, LINKS, METHODS };
}));
