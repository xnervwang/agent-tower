// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sign-in page the kinds of conversation share, laid out as the Claude Code panel's new look lays out its own (the
 * look is media/signin-page.css): the agent's name over every step; on the first, the question "How do you want to sign
 * in?" over the agent's ways in, the first a card in the primary colour and the others one framed list under it, each
 * way its name with a line beneath it that says what it does; "Signing in…" with Back while a sign-in runs; "Continue
 * in browser" with the sign-in URL to copy. Each agent's page brings its own name, ways in and steps, and lays the page
 * over its own page: Codex's over the sidebar's home page (codex-signin.js), Claude Code's over a conversation's page
 * (claude-signin.js).
 *
 * kit(doc) gives the parts, each a new element:
 *   root(id, cls)              the page itself, hidden, in the document's body
 *   logo(title, label, art)    the agent's name as the page's heading; `label` is what a screen reader calls it; with
 *                              `art`, an element of the agent's official wordmark, the heading is that drawing in a
 *                              part a screen reader passes over, in place of the name in words
 *   head(title, label)         the row over every step that holds it
 *   question(text)             the question over the ways in
 *   methods(list, pick, base)  a card for each way in ({ id, label, note, primary?, external? }); a click on a card
 *                              gives its way to pick(); the line beneath each is element `${base}${index}`
 *   errorBox(text, opts)       why the last attempt failed, over the question; opts.lead sets its first sentence apart,
 *                              opts.after is what follows it on lines of their own
 *   signing(back, note)        "Signing in…", a line under it when `note` is given, and Back
 *   busy(text)                 a step's heading after the turning ring, as "Continue in browser"
 *   field(shown, which, done, onCopy)    a value to read and its Copy button (data-copy `which`), which says Copied
 *                              while `done`
 *   urlField(url, says, done, onCopied)  the words over a sign-in URL and the URL with its Copy button
 *   action(text, onClick, primary)       Back, Continue, Cancel: a button as wide as its words
 *   link(text, onOpen, href)   a link that gives its click to onOpen()
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SignInPage = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    question: 'How do you want to sign in?', signingIn: 'Signing in…', back: 'Back', cancel: 'Cancel', browser: 'Continue in browser',
    urlSaysLocal: 'If the browser didn\'t open, or shows a connection error for localhost, visit this URL:',
    urlSays: 'If the browser didn\'t open, visit this URL:', urlLabel: 'Sign-in URL', copy: 'Copy', copied: 'Copied',
  });
  /* How long Copy says Copied. */
  const COPIED_MS = 2000;
  const SVG = Object.freeze({
    copy: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
    error: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.75v4M8 11h.01" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    copied: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    external: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M12 9.5v3.5a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1H7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });

  /* The first sentence of `text` and the rest: the lead runs to the first colon or full stop after at least eight
     characters that a space follows; it is a sentence of its own when it ends with a full stop and the rest starts a new
     one. */
  function leadOf(text) {
    const t = String(text || '');
    const m = /^.{8,}?[:.](?=\s)/.exec(t);
    const lead = m ? m[0] : t;
    const rest = t.slice(lead.length);
    return { lead, rest, sentence: lead.endsWith('.') && /^(?: [A-Z]|$)/.test(rest) };
  }

  function kit(doc) {
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
    const action = (text, onClick, primary) => button(`signin-button${primary ? ' primary' : ''}`, text, onClick);
    const link = (text, onOpen, href) => {
      const a = el('a', 'signin-link', text);
      if (href) a.href = href;
      a.addEventListener('click', (e) => { if (e && e.preventDefault) e.preventDefault(); onOpen(); });
      return a;
    };
    function root(id, cls) {
      const box = el('div', `signin-root${cls ? ` ${cls}` : ''}`);
      box.id = id;
      box.hidden = true;
      doc.body.append(box);
      return box;
    }
    function logo(title, label, art) {
      const l = el('div', art ? 'signin-logo signin-wordmark' : 'signin-logo', art ? null : title);
      if (art) {
        const drawn = el('div');
        drawn.setAttribute('aria-hidden', 'true');
        drawn.append(art);
        l.append(drawn);
      }
      l.setAttribute('role', 'heading');
      l.setAttribute('aria-level', '2');
      l.setAttribute('aria-label', label);
      return l;
    }
    function head(title, label) {
      const h = el('div', 'signin-head');
      h.append(logo(title, label));
      return h;
    }
    function question(text) {
      const q = el('p', 'signin-question', text);
      q.dataset.question = '';
      return q;
    }
    function methods(list, pick, base) {
      const box = el('div', 'signin-methods');
      list.forEach((m, i) => {
        const card = el('div', `signin-method${m.primary ? ' main' : ''}`);
        const b = button('signin-way', m.label, () => pick(m));
        if (m.external) {
          const mark = el('span', 'signin-external');
          mark.innerHTML = SVG.external;
          b.append(mark);
        }
        const note = el('p', 'signin-note', m.note);
        note.id = `${base}${i}`;
        b.setAttribute('aria-describedby', note.id);
        card.append(b, note);
        box.append(card);
      });
      return box;
    }
    function errorBox(text, { lead = false, after = [] } = {}) {
      const e = el('div', 'signin-error');
      e.setAttribute('role', 'alert');
      const mark = el('span', 'signin-error-mark');
      mark.innerHTML = SVG.error;
      e.append(mark);
      if (lead) {
        const l = leadOf(text);
        const first = el('span', `signin-error-lead${l.sentence ? ' sentence' : ''}`, l.lead);
        e.append(first);
        if (l.rest) e.append(el('span', null, l.sentence ? l.rest.replace(/^ /, '') : l.rest));
      } else e.append(el('span', null, text));
      for (const n of after) e.append(n);
      return e;
    }
    function signing(back, note) {
      const wrap = el('div', 'signin-signing');
      wrap.append(el('p', 'signin-busy', WORDS.signingIn));
      if (note) wrap.append(el('p', 'signin-signing-note', note));
      wrap.append(action(WORDS.back, back));
      return wrap;
    }
    const busy = (text) => el('h3', 'signin-busy', text);
    function field(shown, which, done, onCopy) {
      const row = el('div', 'signin-field');
      const copy = button('signin-copy', '', (e) => { if (e && e.stopPropagation) e.stopPropagation(); onCopy(); });
      copy.dataset.copy = which;
      copy.title = done ? WORDS.copied : WORDS.copy;
      copy.setAttribute('aria-label', done ? WORDS.copied : WORDS.copy);
      copy.innerHTML = done ? SVG.copied : SVG.copy;
      row.append(shown, copy);
      return row;
    }
    /* The URL goes to the clipboard from the page, as the Claude Code panel copies it; without the page's clipboard, as
       the selected words. */
    function urlField(url, says, done, onCopied) {
      const input = el('input', 'signin-url');
      input.type = 'text';
      input.readOnly = true;
      input.value = url;
      input.setAttribute('aria-label', WORDS.urlLabel);
      input.addEventListener('click', () => input.select());
      const copyUrl = () => {
        if (!url) return;
        let put = false;
        try {
          const c = typeof navigator !== 'undefined' ? navigator.clipboard : null;
          if (c && typeof c.writeText === 'function') { Promise.resolve(c.writeText(url)).catch(() => {}); put = true; }
        } catch (_) { put = false; }
        if (!put) { try { input.select(); if (typeof doc.execCommand === 'function') doc.execCommand('copy'); } catch (_) { /* nothing to copy with */ } }
        onCopied();
      };
      return [el('p', null, says), field(input, 'url', done, copyUrl)];
    }
    return { el, button, action, link, root, logo, head, question, methods, errorBox, signing, busy, field, urlField };
  }

  return { kit, leadOf, WORDS, COPIED_MS, SVG };
}));
