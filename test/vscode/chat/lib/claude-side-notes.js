// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices a Claude Code conversation's program sends outside its messages, drawn to match Claude Code's panel, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the turns of
 * helper/stand-in-turns/claude-side-notes.js:
 *   sign-in     the program runs its sign-in command (auth_status): a box over the message box says Authenticating…
 *               with the command's output as it comes; a page reloaded meanwhile shows the box again; the box goes
 *               once the command ends, and a command that ends with an error leaves "Sign-in command failed: <error>"
 *               until the model streams again
 *   usage       a usage window near its limit (rate_limit_event): a warning banner on top of the message box with View
 *               usage, which opens Account and usage. Until the program answers get_usage (held,
 *               CLAUDE_STAND_IN_HOLD) the dialog shows the account and "Loading usage data…" after a ring in Claude's
 *               orange, with no bars, as the panel's chat dialog does. Then it shows the bar "5-hour limit", the name
 *               the panel's new look uses, in the warning colour past the program's warning threshold, with the reset
 *               time and the time left until it; under it, the usage credits row of the Max plan that get_usage
 *               returns: its bar at its limit in the error colour, "$50 / $50 spent", and "You've hit your monthly
 *               spend limit" after a warning sign, in the strong ink. While open, the dialog follows the next event's
 *               window, and the banner goes once the window is allowed again
 *   fallback    the model refuses and the program answers on a fallback model (model_refusal_fallback): the answer it
 *               took back leaves the log, its words stay as a warning line, and a band over the message box says
 *               "Switched to Sonnet 5.5" with Why?; the next message takes the band away
 *   notices     model-pick-undone, fast-mode-overage-rejected and hybrid-connection-changed each show a VS Code
 *               notification with the words the panel shows; a notice of another key shows none
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const palette = require('../../../../chat/test/ui/palette');
const { WORDS, NOTICE_WORDS } = require('../helper/stand-in-turns/claude-side-notes');

const TAG = '[turn:claude-side-notes]';

/* In the page: the contents of the boxes over the message box, and the log's visible text (hidden rows left out). */
function sideState() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const q = (sel) => document.querySelector(sel);
  const auth = q('.cl-auth-box');
  const banner = q('.cl-limit-banner');
  const band = q('.cl-refusal-band');
  const usage = q('.cl-usage-box');
  const log = document.getElementById('log');
  /* A colour as the page paints it, [r, g, b]: a computed oklch() stays oklch() in getComputedStyle. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const usageBar = (b) => {
    const pct = b.querySelector('.cl-usage-pct'), fill = b.querySelector('.cl-usage-fill'), stop = b.querySelector('.cl-usage-stop');
    const sign = stop ? getComputedStyle(stop, '::before') : null;
    return { text: flat(b.innerText), level: b.dataset.level || '', weight: pct ? Number(getComputedStyle(pct).fontWeight) : 0, fill: fill ? rgb(getComputedStyle(fill).backgroundColor) : [],
      left: flat((b.querySelector('.cl-usage-left') || {}).textContent), credits: b.classList.contains('cl-usage-credits'),
      stop: stop ? { text: flat(stop.textContent), weight: Number(getComputedStyle(stop).fontWeight), ink: rgb(getComputedStyle(stop).color),
        sign: { width: parseFloat(sign.width) || 0, mask: sign.maskImage || sign.webkitMaskImage || '', colour: rgb(sign.backgroundColor) } } : null };
  };
  return {
    status: document.body.dataset.status || '',
    auth: shown(auth) ? { text: flat(auth.innerText), failed: auth.classList.contains('cl-auth-failed'), spinner: shown(auth.querySelector('.cl-auth-spin')),
      help: !!auth.querySelector('a.cl-auth-help') } : null,
    banner: shown(banner) ? { text: flat(banner.innerText), inForm: !!banner.closest('#composer'), buttons: [...banner.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || flat(b.textContent)) } : null,
    band: shown(band) ? { text: flat(band.innerText), why: (band.querySelector('.cl-refusal-why') || {}).textContent || '', expanded: (band.querySelector('.cl-refusal-why') || { getAttribute: () => '' }).getAttribute('aria-expanded') } : null,
    usage: shown(usage) ? flat(usage.innerText) : null,
    usageBars: shown(usage) ? [...usage.querySelectorAll('.cl-usage-bar')].map(usageBar) : [],
    /* While the program's answer is awaited: the account's names, and the loading words after the spinner. */
    usageAccount: shown(usage) ? [...usage.querySelectorAll('.cl-usage-account .cl-label')].map((n) => flat(n.textContent)) : [],
    usageLoading: (() => {
      const l = shown(usage) ? usage.querySelector('.cl-usage-loading') : null;
      if (!l) return null;
      const r = getComputedStyle(l, '::before'), a = usage.querySelector('.cl-usage-account');
      return { text: flat(l.textContent), ring: parseFloat(r.width) || 0, turns: r.animationName, open: /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(r.borderTopColor),
        ink: rgb(r.borderLeftColor), under: !!a && a.getBoundingClientRect().bottom <= l.getBoundingClientRect().top };
    })(),
    dark: document.body.classList.contains('vscode-dark'),
    log: log ? flat(log.innerText) : '',
    warningLines: [...document.querySelectorAll('#log .line-warning')].filter(shown).map((n) => flat(n.innerText)),
  };
}
/* In the page: clicks the button, in a box over the message box, whose words or name match. */
function pressIn({ sel, words }) {
  const box = document.querySelector(sel);
  const b = box && [...box.querySelectorAll('button')].find((x) => x.textContent.trim() === words || x.getAttribute('aria-label') === words);
  if (!b) return false;
  b.click();
  return true;
}
/* In the page: Esc, which closes a dialog. */
function escape() {
  const t = document.activeElement || document.body;
  t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}
/* In the workbench: the text of each visible notification. */
function toasts() {
  return [...document.querySelectorAll('.notifications-toasts .notification-toast')].filter((e) => e.getClientRects().length > 0)
    .map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim());
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /* The program holds its get_usage answers while this file is missing. It is removed while View usage opens Account
     and usage, so that the dialog can be checked as it looks before the answer arrives. */
  const letGo = path.join(t.root, 'claude-side-notes-get-usage');
  fs.writeFileSync(letGo, '');
  const c = await common.open(t, 'side-notes', { CLAUDE_STAND_IN_PROFILE: 'claude-side-notes', CLAUDE_STAND_IN_HOLD: `get_usage=${letGo}` });
  if (!c) return;
  const state = () => c.f.evaluate(sideState).catch(() => null);
  const seen = (pred, ms = 20000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 150);
  const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const shownToasts = () => page.evaluate(toasts).catch(() => []);
  try {
    /* ── sign-in ── */
    await c.send(`${TAG} auth-ok 6000`);
    let s = await seen((x) => !!x.auth && x.auth.text.includes(WORDS.authFirst));
    check(!!s && s.auth.text.startsWith('Authenticating\u2026') && s.auth.spinner && !s.auth.failed,
      'while the sign-in command runs, a box over the message box says Authenticating… with a spinner and the command\'s output', s && s.auth);
    await shot('claude-side-notes-01-signing-in', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: `A Claude Code chat tab with, over the message box, a framed box: a small spinner and "Authenticating…" in bold, under them a darker well with "${WORDS.authFirst}". Not: the words cut, the spinner missing, the box inside the message box.` });
    /* The page before the reload can stay a while after it: the mark tells it apart from the reloaded page. */
    await c.f.evaluate(() => { window.__sideNotesMark = true; });
    await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
    const fresh = await until(async () => {
      const f = await c.again(5000);
      return f && !(await f.evaluate(() => !!window.__sideNotesMark).catch(() => true)) ? f : null;
    }, 30000, 300);
    check(!!fresh, 'the page reloads while the command runs');
    s = await seen((x) => !!x.auth && x.auth.text.includes(WORDS.authFirst));
    check(!!s && s.auth.text.startsWith('Authenticating\u2026'), 'a page that opens while the command runs shows the box with the program\'s latest output', s && s.auth);
    s = await seen((x) => !!x.auth && x.auth.text.includes(WORDS.authSecond));
    check(!!s && s.auth.text.includes(WORDS.authFirst), 'the box adds the output as it comes and keeps the earlier line', s && s.auth);
    s = await seen((x) => !x.auth && x.log.includes(WORDS.signedIn) && x.status === 'idle', 30000);
    check(!!s, 'once the command ends without an error, the box is removed and the reply appears', s);

    await c.send(`${TAG} auth-fail 2500`);
    s = await seen((x) => !!x.auth && x.auth.text.includes(WORDS.authError));
    check(!!s && s.auth.help && s.auth.text.includes('Troubleshooting'), 'an error the command prints shows in the box, with Troubleshooting', s && s.auth);
    s = await seen((x) => !!x.auth && x.auth.failed, 20000);
    check(!!s && s.auth.text === `Sign-in command failed: ${WORDS.authFailed}`, 'once the command ends with its error, the box says "Sign-in command failed: <error>"', s && s.auth);
    await shot('claude-side-notes-02-sign-in-failed', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: `A Claude Code chat tab with, over the message box, a red-framed line with a red error sign and "Sign-in command failed: ${WORDS.authFailed}" in red. Not: a spinner, "Authenticating…".` });
    s = await state();
    check(!!s && !!s.auth && s.auth.failed && s.status === 'idle', 'the failure stays once the turn is over', s && s.auth);
    await c.send('Answer with the single word ready');
    await c.ended('ready', 30000);
    s = await state();
    check(!!s && !s.auth, 'and goes once the model streams again', s && s.auth);

    /* ── usage ── */
    await c.send(`${TAG} limit 12000`);
    s = await seen((x) => !!x.banner && x.banner.text.includes('82%'));
    check(!!s && /^You've used 82% of your 5-hour limit \u00b7 resets (at |soon)/.test(s.banner.text) && s.banner.text.includes('View usage') && s.banner.inForm
      && s.banner.buttons.includes('Dismiss warning'), 'a window near its limit has a warning banner on top of the message box with the usage, the reset time, View usage and Dismiss warning', s && s.banner);
    await shot('claude-side-notes-03-usage-warning', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: 'A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: a warning sign, "You\'ve used 82% of your 5-hour limit · resets at <time> · View usage" in bold, "View usage" underlined, and × at its right. Not: the words cut or running over ×.' });
    fs.unlinkSync(letGo);
    await c.f.evaluate(pressIn, { sel: '.cl-limit-banner', words: 'View usage' });
    s = await seen((x) => !!x.usageLoading && x.usageAccount.length > 0);
    const loading = s && s.usageLoading;
    check(!!loading && loading.text === 'Loading usage data\u2026' && s.usageAccount.includes('Sign-in') && loading.under && s.usageBars.length === 0,
      'until the program answers, Account and usage shows the account the conversation has and, under it, Loading usage data… in place of the bars, as the panel\'s chat dialog does', s && { account: s.usageAccount, loading, bars: s.usageBars, text: s.usage });
    check(!!loading && loading.ring >= 8 && loading.turns === 'cl-usage-turn' && loading.open && (!s.dark || loading.ink.join() === palette.rgb(palette.colour('claude-code', 'orange')).join()),
      'the loading words follow a spinning ring, open at the top, in Claude\'s orange', loading);
    await shot('claude-side-notes-04-usage-waiting', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: 'The Account and usage dialog over a Claude Code chat tab while Claude Code has not answered yet: the title and its close button, the line "Sign-in" with how the conversation signs in, a rule under it, and under that a small orange ring open at its top before "Loading usage data…" in quiet grey. Not: any bar, "Couldn\u2019t load usage data", the words alone at the top of the dialog without the sign-in line.' });
    fs.writeFileSync(letGo, '');
    s = await seen((x) => !!x.usage && x.usage.includes('82%'));
    const five = s && s.usageBars[0];
    check(!!five && /^5-hour limit 82% Resets (at \d{1,2}:\d{2} [AP]M in (3h|2h \d{1,2}m)|soon)$/.test(five.text) && !/Session \(5hr\)|Weekly \(7 day\)/.test(s.usage),
      'View usage opens Account and usage, whose "5-hour limit" bar shows the usage, the reset time and the time left until then', s && s.usageBars);
    check(!!five && five.level === 'high' && five.weight >= 600 && (!s.dark || five.fill.join() === '229,165,75'),
      'past the program\'s warning threshold, the bar is in a Claude Code page\'s warning colour, its percentage in bold', five);
    const credits = s && s.usageBars[s.usageBars.length - 1];
    const red = credits ? credits.fill : [];
    check(!!credits && credits.credits && credits.text === 'Usage credits 100% $50 / $50 spent You\u2019ve hit your monthly spend limit' && credits.level === 'full' && credits.weight >= 600
      && red[0] > red[1] + 60 && red[0] > red[2] + 60,
    'under the 5-hour bar, the plan\'s usage credits row has a full bar in the error colour, the amount spent and the monthly spend limit notice', s && s.usageBars);
    const stop = credits && credits.stop;
    check(!!stop && stop.text === 'You\u2019ve hit your monthly spend limit' && stop.weight === 500 && stop.sign.width >= 14 && /url\(/.test(stop.sign.mask)
      && (!s.dark || stop.sign.colour.join() === '225,192,141'),
    'the monthly spend limit words follow a warning sign in the caution colour, one weight step heavier than the text above them', stop);
    s = await seen((x) => !!x.usage && x.usage.includes('91%'), 20000);
    check(!!s, 'while Account and usage is open, its bar follows the next event\'s window', s && s.usage);
    await shot('claude-side-notes-04-usage-follows', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: 'The Account and usage dialog over a Claude Code chat tab, its "5-hour limit" bar at 91%, the percent in bold amber and the fill amber, and under it "Resets at <time>", a dot and "in 2h 59m" or so on one line; under that a "Usage credits" bar at 100% in bold red with a red fill, "$50 / $50 spent", and an amber warning triangle before "You\u2019ve hit your monthly spend limit" in brighter, heavier words. Not: "Session (5hr)", a blue fill, the warning words wrapped under the triangle.' });
    await c.f.evaluate(escape).catch(() => {});
    s = await seen((x) => !x.usage && !!x.banner && x.banner.text.includes('91%'), 20000);
    check(!!s, 'the banner shows the newer percentage too', s && s.banner);
    await c.send(`${TAG} limit-off`);
    s = await seen((x) => !x.banner && x.status === 'idle', 20000);
    check(!!s, 'once the program says the window is allowed again, the banner goes', s);

    /* ── fallback model ── */
    await c.send(`${TAG} refuse 2500`);
    s = await seen((x) => x.log.includes(WORDS.partial), 20000);
    check(!!s, 'the first answer shows as it comes', s && s.log.slice(-300));
    s = await seen((x) => !!x.band && x.log.includes(WORDS.fallbackReply) && x.status === 'idle', 30000);
    check(!!s && !s.log.includes(WORDS.partial), 'the program\'s withdrawn answer is removed from the log', s && s.log.slice(-400));
    check(!!s && s.warningLines.some((l) => l.includes(WORDS.fallbackSaid)), 'the program\'s words stay in the turn as a warning line', s && s.warningLines);
    check(!!s && s.band.text.startsWith('Switched to Sonnet 5.5') && s.band.why === 'Why?' && s.band.expanded === 'false',
      'a band over the message box says which model answers, with Why?', s && s.band);
    await c.f.evaluate(pressIn, { sel: '.cl-refusal-band', words: 'Why?' });
    s = await seen((x) => !!x.band && x.band.expanded === 'true');
    check(!!s && s.band.text.includes('Opus 5.5\'s safeguards flagged this') && s.band.why === 'Hide', 'Why? opens the band\'s explanation and turns into Hide', s && s.band);
    await shot('claude-side-notes-05-fallback-band', { features: ['claude-side-notes'], part: common.EDITOR,
      expect: `A Claude Code chat tab: in the log a warning sign and "${WORDS.fallbackSaid}", then "${WORDS.fallbackReply}"; on top of the message box a band in a quiet blue tint: an info sign, "Switched to Sonnet 5.5" in bold, "· Hide" underlined, × at the right, and under them a paragraph that begins "Opus 5.5's safeguards flagged this". Not: "${WORDS.partial}" anywhere.` });
    await c.send('Answer with the single word after');
    s = await seen((x) => !x.band, 10000);
    check(!!s, 'the next message takes the band away', (await state() || {}).band);
    await c.ended('after', 30000);

    /* ── notices ── */
    const want = { undo: NOTICE_WORDS.undo, fast: `${NOTICE_WORDS.fast}. Type /fast on in the message box to turn it back on once usage credits are available again.`,
      hybrid: NOTICE_WORDS.hybrid.replace(/\]\(/g, '] (') };
    for (const [what, words] of Object.entries(want)) {
      await clearToasts();
      await c.send(`${TAG} ${what}`);
      const got = await until(async () => { const l = await shownToasts(); return l.some((x) => x.includes(words)) ? l : null; }, 20000, 200);
      check(!!got, `the program's ${what} notice brings up a notification with the words Claude Code's panel uses`, got || await shownToasts());
      if (what === 'fast') {
        await shot('claude-side-notes-06-notification', { features: ['claude-side-notes'],
          expect: `A VS Code window with, at its bottom right, an error notification: "${words}". Not: the words cut short in the middle.` });
      }
    }
    await clearToasts();
    await c.send(`${TAG} other`);
    await c.ended('', 20000);
    await wait(2000);
    const none = (await shownToasts()).filter((x) => x.includes(NOTICE_WORDS.other));
    check(none.length === 0, 'a notice with a key the panel ignores shows no notification', none);
    await clearToasts();
    common.drewCleanly(check, await c.state(), 'what the program said beside the conversation');
  } finally {
    await c.close();
  }
}

module.exports = { run, sideState, toasts, TAG };
