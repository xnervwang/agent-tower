// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage banner over a Claude Code page's message box, with the wording and states of Claude Code's panel, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the turns of
 * helper/stand-in-turns/claude-limit-words.js and a claude.ai account (helper/stand-in-profiles/claude-limit-words.js):
 *   offer       a window reached with a credit offer: its label, in green, before Get more usage
 *   grace       a grace period at the limit: "Usage limit reached · wrapping up" with Learn more while the turn runs,
 *               then the window it is limited to once the turn is over, and × closes the banner
 *   reset       a window reached that resets while the conversation is quiet: "Your 5-hour limit has reset", in the
 *               quiet tint with a done sign, and × takes it away
 *   Fable       the Fable limit's warning, shown while Fable is picked, hides when Opus is picked and returns with
 *               Fable; when usage credits come into use on Fable, a single warning notification says so
 *   closed      a warning closed in one conversation does not show in another of the same account, and its later
 *               warning does
 *   admin       a window reached where the admin sets the usage (a Team plan): Request more asks to confirm, Send
 *               request sends admin_limit_request to the program and shows it is sending, and once the program
 *               answers, the banner says "Request sent"
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pickModel } = require('./window');
const { OFFER_LABEL, ASK } = require('../helper/stand-in-turns/claude-limit-words');

const TAG = '[turn:claude-limit-words]';

/* In the page: what the banner on top of the message box shows. */
function limitState() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const b = document.querySelector('.cl-limit-banner');
  const model = document.getElementById('model');
  return {
    status: document.body.dataset.status || '',
    model: model ? flat(model.innerText) : '',
    banner: shown(b) ? { text: flat(b.innerText), over: b.classList.contains('cl-limit-over'), done: !!b.querySelector('.codicon-pass'), inForm: !!b.closest('#composer'),
      pill: (b.querySelector('.cl-offer-pill') || {}).textContent || '', pillColor: b.querySelector('.cl-offer-pill') ? getComputedStyle(b.querySelector('.cl-offer-pill')).color : '',
      ink: getComputedStyle(b).color, close: (b.querySelector('.cl-banner-close') || { getAttribute: () => '' }).getAttribute('aria-label'),
      buttons: [...b.querySelectorAll('button')].map((x) => x.getAttribute('aria-label') || flat(x.textContent)) } : null,
  };
}
/* In the page: presses the banner button whose text or aria-label is `words`. */
function press(words) {
  const b = document.querySelector('.cl-limit-banner');
  const x = b && [...b.querySelectorAll('button')].find((y) => y.textContent.trim() === words || y.getAttribute('aria-label') === words);
  if (!x) return false;
  x.click();
  return true;
}
/* In the workbench: the text of the visible notifications. */
function toasts() {
  return [...document.querySelectorAll('.notifications-toasts .notification-toast')].filter((e) => e.getClientRects().length > 0)
    .map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim());
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, root } = t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reset = Math.floor(Date.now() / 60000) * 60 + 3 * 3600;
  const askLog = path.join(root, 'claude-limit-words-asks.jsonl');
  const env = (plan) => ({ CLAUDE_STAND_IN_PROFILE: 'claude-limit-words', CLAUDE_LIMIT_WORDS_RESET: String(reset), CLAUDE_LIMIT_WORDS_PLAN: plan, CLAUDE_LIMIT_WORDS_LOG: askLog });
  const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const shownToasts = () => page.evaluate(toasts).catch(() => []);
  const asks = () => { try { return fs.readFileSync(askLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const conversation = async (name, plan, body) => {
    const c = await common.open(t, name, env(plan));
    if (!c) return;
    const state = () => c.f.evaluate(limitState).catch(() => null);
    const seen = (pred, ms = 20000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 150);
    /* Sends `words` and waits for the stand-in to have read them and the page to be idle again. */
    const turn = async (words, ms = 20000) => {
      await c.send(words);
      await until(() => c.received().some((r) => r.received === words) || null, ms, 150);
      return seen((s) => s.status === 'idle', ms);
    };
    try { await body(c, state, seen, turn); }
    finally { await c.close(); }
  };

  await conversation('limit-words-pro', 'pro', async (c, state, seen, turn) => {
    /* ── a credit offer ── */
    await c.send(`${TAG} offer`);
    let s = await seen((x) => !!x.banner && x.banner.text.includes(OFFER_LABEL));
    check(!!s && /^You've hit your 5-hour limit \u00b7 resets (at |soon)/.test(s.banner.text) && s.banner.text.endsWith(`\u00b7 ${OFFER_LABEL} \u00b7 Get more usage \u00b7 View usage`)
      && s.banner.pill === OFFER_LABEL && s.banner.pillColor !== s.banner.ink && s.banner.inForm,
      'with a credit offer, the banner at the limit shows the offer\'s label, in its own colour, before Get more usage', s && s.banner);
    await shot('claude-limit-words-01-offer', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: `A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: a warning sign, "You've hit your 5-hour limit · resets at <time> · ${OFFER_LABEL} · Get more usage · View usage", "${OFFER_LABEL}" in green and bold, the two actions underlined, × at the right. Not: the words cut or running over ×.` });

    /* ── a grace period ── */
    await c.send(`${TAG} grace 8000`);
    s = await seen((x) => !!x.banner && x.banner.text.startsWith('Usage limit reached \u00b7 wrapping up'));
    check(!!s && s.status !== 'idle' && s.banner.text === 'Usage limit reached \u00b7 wrapping up \u00b7 Get more usage \u00b7 View usage \u00b7 Learn more',
      'while the turn the grace period came in runs, the banner says it is wrapping up, with Learn more', s && s.banner);
    await shot('claude-limit-words-02-grace', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: 'A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: "Usage limit reached · wrapping up · Get more usage · View usage · Learn more", the actions underlined, × at the right.' });
    s = await seen((x) => x.status === 'idle' && !!x.banner && x.banner.text.startsWith('Usage limit reached \u00b7 5-hour limit resets'), 30000);
    check(!!s && s.banner.text.endsWith('\u00b7 Get more usage \u00b7 View usage \u00b7 Learn more'), 'once the turn is over, the banner names the window it is limited to and when that resets', s && s.banner);
    await c.f.evaluate(press, 'Dismiss warning');
    s = await seen((x) => !x.banner, 5000);
    check(!!s, '× closes the grace period\'s banner', (await state() || {}).banner);
    s = await turn(`${TAG} grace-end`);
    check(!!s && !s.banner, 'and it stays away until the grace period is over', s && s.banner);

    /* ── a reached limit resets ── */
    await c.send(`${TAG} reset-soon 5000`);
    s = await seen((x) => !!x.banner && x.banner.text.startsWith("You've hit your 5-hour limit \u00b7 resets soon"));
    check(!!s && !s.banner.over, 'a reached limit that resets soon says "resets soon"', s && s.banner);
    s = await seen((x) => !!x.banner && x.banner.over, 110000);
    check(!!s && s.banner.text === 'Your 5-hour limit has reset \u00b7 View usage' && s.banner.done && s.banner.close === 'Dismiss',
      'a minute after the reset, in a quiet conversation, the banner reads "Your 5-hour limit has reset" with a done sign and Dismiss', s && s.banner);
    await shot('claude-limit-words-03-reset', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: 'A Claude Code chat tab whose message box has, on top of it, a banner in a quiet blue tint (not the warning tint): a green check sign, "Your 5-hour limit has reset · View usage", × at the right.' });
    await c.f.evaluate(press, 'Dismiss');
    s = await seen((x) => !x.banner, 5000);
    check(!!s, '× takes that line away', (await state() || {}).banner);

    /* ── a warning closed ──
       Run before the turns that turn usage credits on: once the program has said credits are on, a warning closed in
       this conversation no longer stays closed in the others, as in the panel. */
    await c.send(`${TAG} warn`);
    s = await seen((x) => !!x.banner && x.banner.text.startsWith("You've used 85% of your 5-hour limit"));
    check(!!s && s.banner.close === 'Dismiss warning', 'a warning of the 5-hour window shows, with Dismiss warning', s && s.banner);
    await c.f.evaluate(press, 'Dismiss warning');
    s = await seen((x) => !x.banner, 5000);
    check(!!s, '× closes it', (await state() || {}).banner);

    /* ── Fable ── */
    await pickModel(c.f, 'claude/claude-fable-5-2');
    s = await seen((x) => x.model.includes('Fable'), 15000);
    check(!!s, 'Fable 5.2 is picked', (await state() || {}).model);
    s = await turn(`${TAG} fable`);
    s = await seen((x) => !!x.banner && x.banner.text.includes('Fable limit'));
    check(!!s && s.banner.text.startsWith("You've used 80% of your Fable limit \u00b7 resets "), 'with Fable picked, the Fable limit\'s warning shows', s && s.banner);
    await shot('claude-limit-words-04-fable', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: 'A Claude Code chat tab with Fable 5.2 on its model button, and on top of its message box a banner in a warning tint: "You\'ve used 80% of your Fable limit · resets <day> at <time> · Get more usage · View usage".' });
    await pickModel(c.f, 'claude/claude-opus-5-5');
    s = await seen((x) => x.model.includes('Opus') && !x.banner, 15000);
    check(!!s, 'with Opus picked, the Fable limit\'s warning is hidden', await state());
    await pickModel(c.f, 'claude/claude-fable-5-2');
    s = await seen((x) => x.model.includes('Fable') && !!x.banner && x.banner.text.includes('Fable limit'), 15000);
    check(!!s, 'picking Fable again brings the warning back', await state());
    await clearToasts();
    await turn(`${TAG} credits`);
    const told = await until(async () => { const l = await shownToasts(); return l.some((x) => x.includes('Now using usage credits for Fable')) ? l : null; }, 20000, 200);
    check(!!told, 'a warning notification says usage credits are in use on Fable', told || await shownToasts());
    await clearToasts();
    await turn(`${TAG} credits`);
    await wait(2000);
    const again = (await shownToasts()).filter((x) => x.includes('Now using usage credits for Fable'));
    check(again.length === 0, 'and only once', again);
    await pickModel(c.f, 'claude/claude-opus-5-5');

    common.drewCleanly(check, await c.state(), 'the usage banner in a conversation of a Pro plan');
  });

  await conversation('limit-words-other', 'pro', async (c, state, seen, turn) => {
    let s = await turn(`${TAG} warn`);
    await new Promise((r) => setTimeout(r, 1500));
    s = await state();
    check(!!s && s.status === 'idle' && !s.banner, 'in another conversation of the same account, the warning closed in the first does not show', s);
    s = await turn(`${TAG} warn-late`);
    s = await seen((x) => !!x.banner && x.banner.text.startsWith("You've used 95% of your 5-hour limit"));
    check(!!s, 'and the later warning of that window does', (await state() || {}).banner);
  });

  await conversation('limit-words-team', 'team', async (c, state, seen) => {
    await c.send(`${TAG} admin`);
    let s = await seen((x) => !!x.banner && x.banner.text.includes(ASK.label));
    check(!!s && /^You've hit your spend limit \u00b7 your 5-hour limit resets (at |soon)/.test(s.banner.text) && s.banner.text.endsWith(`\u00b7 ${ASK.label} \u00b7 View usage`)
      && !s.banner.text.includes('Get more usage'), 'with the admin setting the usage, the banner at the limit offers Request more instead of Get more usage', s && s.banner);
    await c.f.evaluate(press, ASK.label);
    s = await seen((x) => !!x.banner && x.banner.text.includes(ASK.confirmPrompt));
    check(!!s && s.banner.text.includes(`${ASK.confirmPrompt} Send request \u00b7 Cancel \u00b7 View usage`), 'Request more asks to confirm first, with Send request and Cancel', s && s.banner);
    await shot('claude-limit-words-05-admin-confirm', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: `A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: "You've hit your spend limit · your 5-hour limit resets at <time> · ${ASK.confirmPrompt} Send request · Cancel · View usage", the three actions underlined.` });
    const before = asks().length;
    await c.f.evaluate(press, 'Send request');
    s = await seen((x) => !!x.banner && x.banner.text.includes('Sending request\u2026'), 5000);
    check(!!s, 'pressing Send request puts the banner in its sending state', (await state() || {}).banner);
    const sent = await until(() => (asks().length > before ? asks().slice(before) : null), 10000, 150);
    check(!!sent && sent.some((a) => a.server === 'claude-vscode' && a.method === 'admin_limit_request'), 'and sends the program admin_limit_request from the editor\'s MCP server', sent || asks());
    await c.send(`${TAG} admin-sent`);
    s = await seen((x) => !!x.banner && x.banner.pill === ASK.doneLabel);
    check(!!s && s.banner.text.endsWith(`\u00b7 ${ASK.doneLabel} \u00b7 View usage`), 'once the program confirms the request, the banner says "Request sent", in green', s && s.banner);
    await shot('claude-limit-words-06-admin-sent', { features: ['claude-limit-words'], part: common.EDITOR,
      expect: `A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: "You've hit your spend limit · your 5-hour limit resets at <time> · ${ASK.doneLabel} · View usage", "${ASK.doneLabel}" in green and bold.` });
    common.drewCleanly(check, await c.state(), 'the usage banner in a conversation of a Team plan');
  });
}

module.exports = { run, limitState, TAG };
