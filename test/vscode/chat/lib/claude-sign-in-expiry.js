// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning over a Claude Code page's message box in the last 3 days before the sign-in expires, as Claude Code's
 * panel shows it, for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * helper/stand-in-profiles/claude-notices.js, whose `claude auth status --json` reports a claude.ai sign-in that expires
 * CLAUDE_NOTICES_EXPIRES_HOURS hours from now; its results give no credential_expires_at, as on Amazon Bedrock:
 *   far       a sign-in that expires in more than 3 days: no warning
 *   near      one that expires in 40 hours: "Your sign-in expires within 2 days · Sign in again" on top of the message box
 *             as the page opens, before any message, with a warning sign and × (Dismiss warning), its words neither cut
 *             nor under ×
 *   again     Sign in again shows the sign-in page over the conversation; its Cancel puts it away
 *   closed    × takes the warning away, and a turn after it does not bring it back that day
 * The unit checks are test/parts/96oy-claude-sign-in-expiry.js and test/parts/96oya-claude-auth-status.js.
 */
const common = require('./t3-replies-common');
const { REPLY } = require('../helper/stand-in-turns/claude-notices');

const TAG = '[turn:claude-notices]';

/* In the page: the warning, and the sign-in page. */
function expiryState() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const b = document.querySelector('.cl-expiry-banner');
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right }; };
  let banner = null;
  if (shown(b)) {
    const words = b.querySelector('.cl-limit-words');
    const x = b.querySelector('.cl-banner-close');
    const link = [...b.querySelectorAll('button')].find((n) => flat(n.textContent) === 'Sign in again');
    const form = b.closest('#composer');
    const first = form ? [...form.children].find((k) => shown(k)) : null;
    banner = { text: flat(b.innerText), sign: !!b.querySelector('.codicon-warning'), close: x ? x.getAttribute('aria-label') : '', link: !!link,
      linkLooks: link ? getComputedStyle(link).textDecorationLine : '', inForm: !!form, first: first === b,
      cut: !!words && words.scrollWidth > words.clientWidth + 1, overlaps: !!words && !!x && box(words).right > box(x).left + 0.5 };
  }
  const page = document.querySelector('.cl-signin');
  const log = document.getElementById('log');
  return { status: document.body.dataset.status || '', banner, signIn: shown(page) ? flat(page.innerText) : '', replies: log ? flat(log.textContent).split('Hello from the stand-in.').length - 1 : 0 };
}
/* In the page: presses the button of the warning or of the sign-in page whose words or label are `words`. */
function press(words) {
  const scope = [document.querySelector('.cl-expiry-banner'), document.querySelector('.cl-signin')].filter(Boolean);
  for (const s of scope) {
    const x = [...s.querySelectorAll('button')].find((y) => y.textContent.trim() === words || y.getAttribute('aria-label') === words);
    if (x) { x.click(); return true; }
  }
  return false;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const conversation = async (name, hours, body) => {
    const c = await common.open(t, name, { CLAUDE_STAND_IN_PROFILE: 'claude-notices', CLAUDE_NOTICES_EXPIRES_HOURS: String(hours) });
    if (!c) return;
    const state = () => c.f.evaluate(expiryState).catch(() => null);
    const seen = (pred, ms = 20000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 150);
    /* Sends a turn and waits for its reply and for the page to be idle again. */
    const turn = async () => {
      const before = ((await state()) || {}).replies || 0;
      await c.send(`${TAG} hello`);
      await until(async () => (((await state()) || {}).replies > before ? true : null), 30000, 150);
      return seen((s) => s.status === 'idle', 20000);
    };
    try { await body(c, state, seen, turn); } finally { await c.close(); }
  };

  /* ── far ── */
  await conversation('sign-in-expiry-far', 100, async (c, state, seen, turn) => {
    await turn();
    await new Promise((r) => setTimeout(r, 1000));
    const s = await state();
    check(!!s && !s.banner, 'a sign-in that expires in more than 3 days shows no warning', s && s.banner);
  });

  await conversation('sign-in-expiry-near', 40, async (c, state, seen, turn) => {
    /* ── near ── */
    let s = await seen((x) => !!x.banner, 15000);
    check(!!s && s.replies === 0, 'the warning comes as the page opens, before any message, from what claude auth status says', s);
    check(!!s && s.banner.text === 'Your sign-in expires within 2 days \u00b7 Sign in again' && s.banner.sign && s.banner.inForm && s.banner.first,
      'in its last 3 days, the warning is on top of the message box: "Your sign-in expires within 2 days · Sign in again", with a warning sign', s && s.banner);
    check(!!s && s.banner.link && s.banner.linkLooks.includes('underline') && s.banner.close === 'Dismiss warning', 'Sign in again is an underlined button, and × says Dismiss warning', s && s.banner);
    check(!!s && !s.banner.cut && !s.banner.overlaps, 'its words are neither cut nor under ×', s && s.banner);
    await shot('claude-sign-in-expiry-01-shown', { features: ['claude-sign-in-expiry'], part: common.EDITOR,
      expect: 'A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: a warning sign, "Your sign-in expires within 2 days · Sign in again", "Sign in again" underlined, × at the right. Not: the words cut or running under ×.' });

    /* ── again ── */
    await c.f.evaluate(press, 'Sign in again');
    s = await seen((x) => !!x.signIn, 10000);
    check(!!s && s.signIn.includes('How do you want to sign in?') && s.signIn.includes('Claude.ai subscription'), 'Sign in again shows the sign-in page over the conversation', s && s.signIn);
    await c.f.evaluate(press, 'Cancel');
    s = await seen((x) => !x.signIn, 10000);
    check(!!s, 'its Cancel puts the sign-in page away', await state());

    /* ── closed ── */
    await c.f.evaluate(press, 'Dismiss warning');
    s = await seen((x) => !x.banner, 5000);
    check(!!s, '× takes the warning away', await state());
    await turn();
    await new Promise((r) => setTimeout(r, 1000));
    s = await state();
    check(!!s && !s.banner, 'and a turn after it does not bring it back that day', s && s.banner);
    common.drewCleanly(check, await c.state(), 'the sign-in expiry warning');
  });
}

module.exports = { run, expiryState, TAG, REPLY };
