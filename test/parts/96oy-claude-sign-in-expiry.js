// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning over a Claude Code page's message box in the last 3 days before the sign-in expires, as Claude Code's
 * panel shows it (src/engines/claude/program-notes.js expiresAtOf(), extras.js signInExpiry, chat/src/host/claude-extras.js,
 * chat/media/claude-banners.js): a result's credential_expires_at is kept for the conversation; the page says "Your
 * sign-in expires within N days · Sign in again", the days rounded up, for a claude.ai sign-in while the prompt to sign
 * in is not turned off; Sign in again shows the sign-in page, and × (Dismiss warning) keeps it away for the rest of the
 * day. The messages are shaped like those of Claude Code 2.1.352; the times are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };
  const HOUR = 3600000;
  const NOW = new Date(2026, 11, 20, 10, 0, 0).getTime();
  const iso = (h) => new Date(NOW + h * HOUR).toISOString();
  const result = (at) => ({ type: 'result', subtype: 'success', is_error: false, result: '', session_id: 's', uuid: 'u', ...(at === undefined ? {} : { credential_expires_at: at }) });

  /* ── the engine keeps when the sign-in expires ── */
  await block('the engine keeps when the sign-in expires', async () => {
    const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
    eq([N.expiresAtOf(result(iso(30))), N.expiresAtOf(result('not a time')), N.expiresAtOf(result()), N.expiresAtOf({ type: 'system', credential_expires_at: iso(30) })],
      [iso(30), '', '', ''], 'engine: a result\'s credential_expires_at is read when it is a time, nothing else is');
    const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
    const ex = X.createExtras({});
    const evs = [];
    const c = { id: '00000000-0000-4000-8000-00000000e091', cwd: '/w', status: 'idle', channel: () => 'Default', emitOwn: (ev) => evs.push(ev) };
    const wired = ex.wire(() => c);
    ex.attach(c);
    const proto = () => ({ closed: false, handle() {}, request: async () => ({}) });
    wired.onProtocol(proto());
    const before = c.signInExpiresAt();
    wired.onMessage(result(iso(30)));
    wired.onMessage(result(iso(30)));
    wired.onMessage(result());
    wired.onProtocol(proto());
    const kept = c.signInExpiresAt();
    wired.onMessage(result(iso(50)));
    eq([before, kept, c.signInExpiresAt(), evs.filter((e) => e.type === 'signInExpiry'), c.remoteFields.includes('signInExpiresAt')],
      ['', iso(30), iso(50), [{ type: 'signInExpiry', at: iso(30) }, { type: 'signInExpiry', at: iso(50) }], true],
      'engine: the time is told when a result gives a new one, kept for a page that opens later and across programs');
  });

  /* ── the host passes it on with the sign-in, and Sign in again shows the sign-in page ── */
  await block('the host passes it on with the sign-in, and Sign in again shows the sign-in page', async () => {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const make = (promptOff) => {
      const vscode = createFakeVscode();
      if (promptOff) vscode.workspace.getConfiguration = () => ({ get: (k, d) => (k === 'disableLoginPrompt' || k === 'claude.disableLoginPrompt' ? true : d), inspect: () => undefined });
      const posted = [];
      const conv = { id: 'conv-expiry', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [],
        signInExpiresAt: () => iso(30) };
      const engine = { accountInfo: () => ({ rows: [], links: [], details: { signIn: { method: 'claudeAi' }, subscription: 'pro', account: { email: 'e@example.invalid', organization: 'Org' }, limits: [] } }) };
      const x = X.createClaudeExtras({ vscode, conversation: conv, engine: () => engine, post: (m) => posted.push(m), limitFile: path.join(tmp('expiry-limits'), 'l.json'),
        noticeFile: path.join(tmp('expiry-notices'), 'n.json') });
      return { x, posted, said: (t) => posted.filter((m) => m.type === t).map(({ type, ...rest }) => rest) };
    };
    const h = make(false);
    h.x.onMessage({ type: 'claudeReady' });
    h.x.onEvent({ type: 'signInExpiry', at: iso(20) });
    const pageBefore = h.said('claudeSignIn').filter((m) => m.needed).length;
    h.x.onMessage({ type: 'claudeSignInAgain' });
    await wait(10);
    const off = make(true);
    off.x.onEvent({ type: 'signInExpiry', at: iso(20) });
    eq([h.said('claudeSignInExpiry'), pageBefore, h.said('claudeSignIn').filter((m) => m.needed).length, off.said('claudeSignInExpiry')],
      [[{ at: iso(30), signIn: 'claudeAi', promptOff: false }, { at: iso(20), signIn: 'claudeAi', promptOff: false }], 0, 1, [{ at: iso(20), signIn: 'claudeAi', promptOff: true }]],
      'host: the page hears when the sign-in expires as it opens and as a result says it, with how the program signs in and whether the prompt to sign in is off; Sign in again shows the sign-in page');
    h.x.dispose();
    off.x.dispose();
  });

  /* ── the words and when they show ── */
  await block('the words and when they show', async () => {
    const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
    const e = (h, more = {}) => ({ at: iso(h), signIn: 'claudeAi', promptOff: false, ...more });
    const v = (x, closed) => { const r = B.expiryView(x, NOW, closed); return r ? r.words : null; };
    eq([v(e(71)), v(e(72)), v(e(73)), v(e(30)), v(e(3)), v(e(-1)), v(e(30, { signIn: 'apiKey' })), v(e(30, { signIn: '' })), v(e(30, { promptOff: true })),
      v(e(30), new Date(NOW).toDateString()), v(e(30), new Date(NOW - 24 * HOUR).toDateString()), v({ at: 'later', signIn: 'claudeAi' })],
    ['Your sign-in expires within 3 days', 'Your sign-in expires within 3 days', null, 'Your sign-in expires within 2 days', 'Your sign-in expires within 1 day', null, null, null, null,
      null, 'Your sign-in expires within 2 days', null],
    'page: in the last 3 days, rounded up, for a claude.ai sign-in with the prompt to sign in on; not closed today (one closed yesterday shows again)');
    const midnight = new Date(NOW); midnight.setHours(24, 0, 0, 0);
    eq([B.expiryNextAt(e(100), NOW), B.expiryNextAt(e(30), NOW), B.expiryNextAt(e(5), NOW), B.expiryNextAt(e(-1), NOW)],
      [Math.min(NOW + 28 * HOUR, midnight.getTime()), Math.min(NOW + 6 * HOUR, midnight.getTime()), NOW + 5 * HOUR, undefined],
      'page: it is looked at again when the days left change, at midnight, or not once the sign-in has expired');
  });

  /* ── the page draws it ── */
  await block('the page draws it', async () => {
    const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
    const { Doc } = require(path.join(root, 'chat', 'test', 'ui', 'home-dom.js'));
    const doc = new Doc();
    const saved = { document: global.document, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
    const timers = [];
    let clock = NOW;
    global.document = doc;
    global.setTimeout = (fn, ms) => { const t = { at: clock + (Number(ms) || 0), fn }; timers.push(t); return t; };
    global.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    const step = (ms) => { const to = clock + ms; for (;;) { timers.sort((p, q) => p.at - q.at); const t = timers[0]; if (!t || t.at > to) break; timers.shift(); clock = t.at; t.fn(); } clock = to; };
    try {
      const el = (tag, cls, text) => { const x = doc.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
      const icon = (name) => el('i', `codicon codicon-${name}`);
      const dock = el('div', 'dock');
      const form = el('form', 'composer');
      form.append(el('textarea', 'box'));
      dock.append(form);
      doc.body.append(dock);
      const out = { again: 0 };
      const bn = B.create({ el, icon, dock, form, now: () => clock, signInAgain: () => { out.again += 1; }, closeNotice: () => {}, busy: () => false, quiet: () => true, family: () => 'opus' });
      const bar = () => doc.querySelector('.cl-expiry-banner');
      const flat = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null);
      bn.onMessage({ type: 'claudeSignInExpiry', at: iso(100), signIn: 'claudeAi', promptOff: false });
      const early = bar();
      step(28 * HOUR + 1000);
      const entered = flat(bar());
      bn.onMessage({ type: 'claudeCachingOff', tag: 'prompt_caching_off', text: 'Caching words.', closed: [] });
      const order = form.children.map((k) => k.className.split(' ').slice(0, 2).join(' '));
      const again = bar() && bar().querySelectorAll('button').find((b) => b.textContent === 'Sign in again');
      if (again) again.click();
      const x = bar() && bar().querySelector('.cl-banner-close');
      const tooltip = x && x.getAttribute('aria-label');
      if (x) x.click();
      const closed = bar();
      const midnight = new Date(clock); midnight.setHours(24, 0, 0, 0);
      step(midnight.getTime() - clock + 1000);
      const nextDay = flat(bar());
      eq([early, entered, order, out.again, tooltip, closed, nextDay],
        [null, 'Your sign-in expires within 3 days \u00b7 Sign in again', ['cl-notice-banner cl-expiry-banner', 'cl-notice-banner cl-caching-banner', 'box'], 1, 'Dismiss warning', null,
          'Your sign-in expires within 3 days \u00b7 Sign in again'],
        'page: the warning comes as the last 3 days begin, above the prompt caching warning; Sign in again asks for the sign-in page; × (Dismiss warning) hides it until the next day');
    } finally {
      global.document = saved.document;
      global.setTimeout = saved.setTimeout;
      global.clearTimeout = saved.clearTimeout;
    }
  });
};
