// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's page while Claude Code has no sign-in: the sign-in page the kinds of conversation share
 * (signin-page.js), over the whole page, as the Claude Code panel shows its own: the panel's welcome art over it (the
 * dark theme's file unless the page is in a light theme, the page's template#welcomeArt naming both, chat-panel.js
 * WELCOME_ART; no art on a page that names none), Claude Code's official wordmark as its heading (a copy of the one the
 * page's empty view holds, chat-panel.js wordmarkOf; the name in words on a page with none) and the ways in the panel
 * lists under "How do you want to sign in?".
 *
 *   Claude.ai subscription        the host signs in in a terminal, as Sign In to Claude Code does ('claudeSignIn')
 *   Anthropic Console             the same, for Console's sign-in ('claudeSignIn' { method: 'console' })
 *   Bedrock, Foundry, or Vertex   opens the guide to setting them up
 *
 * While the managed settings force one of the first two (forceLoginMethod, which the host gives as `forced`), the page
 * lists that one alone, in the primary colour, with the guide under it, and says which way is pre-selected in place of
 * the question, in the panel's words.
 *
 * A way that signs in shows "Signing in…" with Back, and once the host says the terminal is open, where to finish; it
 * goes back to the ways in when the host says the sign-in ended without one, and the page goes once one is found.
 * After a turn Claude Code refused for want of a sign-in the page says so over the question, as the panel does, with
 * its Troubleshooting link. Cancel, and Esc on the ways in, put the page away to show the conversation, where the
 * refused turn says why; it comes back after the next turn refused so. Esc while signing in is Back. The heading has
 * the focus on each step, and Esc works with the focus anywhere on the page or on nothing, as on the panel. The page's
 * colours are media/claude-signin.css.
 *
 * The part hears claudeSignIn { needed, failed, forced } (chat/src/host/claude-extras.js) and claudeSignInState { state:
 * 'pending' | 'idle' }; it asks with claudeSignIn { method? } and claudeSignInClose.
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./signin-page.js') : null, root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeSignIn = api;
}(typeof self !== 'undefined' ? self : this, (required, root) => {
  /* The page's words, as the Claude Code panel's: its name and its line after a refused turn. */
  const WORDS = Object.freeze({
    title: 'Claude Code', signInTo: 'Sign in to Claude Code', welcome: 'Welcome to Claude Code', question: 'How do you want to sign in?',
    refused: 'The last request was refused. Select Cancel to see why. If your sign-in expired, sign in again.',
    troubleshooting: 'Troubleshooting', terminal: 'Complete the sign-in in the terminal.',
    /* In place of the question while the managed settings force a way in. */
    preselected: Object.freeze({
      claudeai: 'Sign-in method pre-selected: Claude subscription (claude.ai account)',
      console: 'Sign-in method pre-selected: API usage billing (Anthropic Console)',
    }),
  });
  const LINKS = Object.freeze({
    cloud: 'https://code.claude.com/docs/en/vs-code#use-third-party-providers',
    troubleshooting: 'https://code.claude.com/docs/en/vs-code#troubleshooting',
  });
  /* The ways the panel lists, in its order, each with the line under it. */
  const METHODS = Object.freeze([
    Object.freeze({ id: 'claudeai', label: 'Claude.ai subscription', note: 'Individual, Team, or Enterprise', primary: true }),
    Object.freeze({ id: 'console', label: 'Anthropic Console', note: 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.', method: 'console' }),
    Object.freeze({ id: 'cloud', label: 'Bedrock, Foundry, or Vertex', note: 'Setup guide', url: LINKS.cloud, external: true }),
  ]);
  const pageModule = () => required || (root && root.SignInPage) || null;

  /* The way in the host says the managed settings force, as the panel takes it: 'claudeai' or 'console', else ''. */
  const forcedOf = (v) => (v === 'claudeai' || v === 'console' ? v : '');
  /* The ways the page lists while `forced` is the one the managed settings leave: of the first two only that one, in
     the primary colour, then the guide; all of them while none is. */
  function methodsFor(forced) {
    if (!forcedOf(forced)) return METHODS;
    return METHODS.filter((m) => m.id === forced || m.url).map((m) => (m.id === forced ? { ...m, primary: true } : m));
  }

  /* What the page shows for `s`: 'none', 'start' (the ways in) or 'pending' ("Signing in…"). */
  function viewOf(s) {
    if (!s || !s.needed || s.closed) return 'none';
    return s.step === 'start' ? 'start' : 'pending';
  }

  /*
   * api (postMessage), doc, openLink(url), and input, the message box, which has the focus again once the page goes.
   * While the page shows, the body's other children are inert: the page covers them, and the focus stays on it.
   */
  function create({ api, doc = typeof document !== 'undefined' ? document : null, openLink = () => {}, input = null } = {}) {
    const Page = pageModule();
    if (!doc || !doc.body || !Page) return null;
    const K = Page.kit(doc);
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* gone */ } };
    /* step: 'start', 'starting' (a way was picked and the host has not said the terminal is open) or 'pending'. */
    const s = { needed: false, failed: false, forced: '', closed: false, step: 'start' };
    const box = K.root('clSignIn', 'cl-signin');
    let shownView = 'none';
    let covered = [];
    function cover(on) {
      for (const n of covered) n.inert = false;
      covered = on ? Array.from(doc.body.children || doc.body.childNodes || []).filter((n) => n !== box && n.tagName !== 'SCRIPT' && !n.inert) : [];
      for (const n of covered) n.inert = true;
    }

    function pick(w) {
      if (w.url) { openLink(w.url); return; }
      s.step = 'starting';
      post(w.method ? { type: 'claudeSignIn', method: w.method } : { type: 'claudeSignIn' });
      paint();
    }
    function back() { s.step = 'start'; paint(); }
    function cancel() {
      s.closed = true;
      post({ type: 'claudeSignInClose' });
      paint();
    }
    /* Esc is heard on the body, as the panel hears it, so that it works with the focus on nothing, as after the terminal
       of a sign-in took it and a click on an empty part of the page brought it back, as well as on the page; not with
       the focus in a dialog over the page, and not with a modifier, a repeat or while composing. */
    doc.body.addEventListener('keydown', (e) => {
      if (!e || e.key !== 'Escape' || e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const v = viewOf(s);
      if (v === 'none') return;
      const at = e.target;
      if (at && at !== doc.body && at !== doc.documentElement && !(typeof box.contains === 'function' && box.contains(at))) return;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      if (v === 'pending') back(); else cancel();
    });

    /* The panel's order: the pre-selected way, the reason the last turn was refused, then the question where no way
       is pre-selected, and the ways in. */
    function paintStart(at) {
      if (s.forced) at.append(K.el('p', 'signin-preselected', WORDS.preselected[s.forced]));
      if (s.failed) {
        const help = K.link(WORDS.troubleshooting, () => openLink(LINKS.troubleshooting), LINKS.troubleshooting);
        at.append(K.errorBox(WORDS.refused, { lead: true, after: [help] }));
      }
      const list = K.methods(methodsFor(s.forced), pick, 'clSignInWay');
      list.append(K.action(Page.WORDS.cancel, cancel));
      if (!s.forced) at.append(K.question(WORDS.question));
      at.append(list);
    }
    /* The heading stays the same element while the page shows, as the panel's does, so a step drawn again leaves the
       focus on it; only the part under it is drawn anew. */
    const art = typeof doc.querySelector === 'function' ? doc.querySelector('#welcome .wordmark-graphic') : null;
    const logo = K.logo(WORDS.title, WORDS.signInTo, art && typeof art.cloneNode === 'function' ? art.cloneNode(true) : null);
    logo.tabIndex = -1;
    const head = K.el('div', 'signin-head');
    /* The welcome art over the heading, with the panel's alt text for it; its file is set once the page shows, the
       theme's, and again when the theme changes. */
    const named = typeof doc.getElementById === 'function' ? doc.getElementById('welcomeArt') : null;
    const files = named && named.dataset && named.dataset.dark && named.dataset.light ? { dark: named.dataset.dark, light: named.dataset.light } : null;
    const picture = files ? K.el('img') : null;
    if (picture) {
      picture.alt = WORDS.welcome;
      const frame = K.el('div', 'signin-art');
      frame.append(picture);
      head.append(frame);
    }
    head.append(logo);
    const lightTheme = () => { const c = doc.body.classList; return !!c && (c.contains('vscode-light') || c.contains('vscode-high-contrast-light')); };
    function showArt() {
      if (!picture || box.hidden) return;
      const want = lightTheme() ? files.light : files.dark;
      if (picture.getAttribute('src') !== want) picture.setAttribute('src', want);
    }
    const Watch = (root && root.MutationObserver) || (typeof MutationObserver === 'function' ? MutationObserver : null);
    if (picture && Watch) new Watch(showArt).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    let drawn = null;
    function paint() {
      const view = viewOf(s);
      const was = shownView;
      shownView = view;
      box.hidden = view === 'none';
      if (box.hidden) {
        box.replaceChildren();
        drawn = null;
        if (was !== 'none') { cover(false); if (input && typeof input.focus === 'function') input.focus(); }
        return;
      }
      if (was === 'none') cover(true);
      const focused = doc.activeElement;
      const hadFocus = !focused || focused === doc.body || (typeof box.contains === 'function' && box.contains(focused));
      const at = K.el('div', `signin-page ${view}`);
      if (view === 'start') paintStart(at);
      else at.append(K.signing(back, s.step === 'pending' ? WORDS.terminal : ''));
      if (head.parentNode !== box) box.replaceChildren(head);
      showArt();
      if (drawn) drawn.remove();
      box.append(at);
      drawn = at;
      /* The heading takes the focus on each step, as the panel's does, for the keys to reach the page, and takes it back
         when the step is drawn again with the focus on the page or on nothing. */
      if ((view !== was || hadFocus) && typeof logo.focus === 'function' && doc.activeElement !== logo) logo.focus();
    }

    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'claudeSignIn') {
        s.needed = m.needed === true;
        s.failed = s.needed && m.failed === true;
        s.forced = s.needed ? forcedOf(m.forced) : '';
        if (s.needed) s.closed = false;
        else s.step = 'start';
        paint();
        return true;
      }
      if (m.type === 'claudeSignInState') {
        if (m.state === 'pending') { if (s.step === 'starting') s.step = 'pending'; }
        else s.step = 'start';
        paint();
        return true;
      }
      return false;
    }
    return { onMessage, state: () => ({ ...s, view: viewOf(s) }), element: box };
  }

  return { create, viewOf, methodsFor, WORDS, LINKS, METHODS };
}));
