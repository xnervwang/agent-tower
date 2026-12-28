// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning over a Claude Code page's message box that a variable turns prompt caching off, as Claude Code's panel
 * shows it, for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * helper/stand-in-profiles/claude-notices.js, which, as the real program, says nothing of it to a program started as the
 * engine starts one: the warning comes from the variables in the channel's environment alone.
 *   shown     with DISABLE_PROMPT_CACHING=1, once the program has started, the warning is on top of the message box in
 *             the program's words, with a warning sign and × (Don't show again), its words neither cut nor under ×,
 *             and the conversation has no line of them
 *   closed    × takes it away, and a new conversation started the same way does not show it again
 *   some      with DISABLE_PROMPT_CACHING_OPUS=1 alone, the warning for some models, which that × did not close
 * The unit checks are test/parts/96ox-claude-caching-off.js and test/parts/96oxa-claude-caching-vars.js.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { CACHING_OFF } = require('../helper/stand-in-profiles/claude-notices');
/* The words for some models, as the engine words them (src/engines/claude/program-notes.js cachingOffFrom()). */
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SOME = require(path.join(ROOT, 'src', 'engines', 'claude', 'program-notes.js')).cachingOffFrom((n) => (n === 'DISABLE_PROMPT_CACHING_OPUS' ? '1' : undefined)).text;

const TAG = '[turn:claude-notices]';

/* In the page: the warning, and what of its words the log shows. */
function cachingState() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const b = document.querySelector('.cl-caching-banner');
  const log = document.getElementById('log');
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  let banner = null;
  if (shown(b)) {
    const words = b.querySelector('.cl-limit-words');
    const x = b.querySelector('.cl-banner-close');
    const form = b.closest('#composer');
    const first = form ? [...form.children].find((k) => shown(k)) : null;
    banner = { text: flat(b.innerText), tag: b.dataset.tag || '', sign: !!b.querySelector('.codicon-warning'), close: x ? x.getAttribute('aria-label') : '', title: x ? x.title : '',
      inForm: !!form, first: first === b, cut: !!words && words.scrollWidth > words.clientWidth + 1,
      overlaps: !!words && !!x && box(words).right > box(x).left + 0.5, role: b.getAttribute('role') || '' };
  }
  let kept = '';
  try { kept = localStorage.getItem('claude-vscode-prompt-caching-off-dismissed:prompt_caching_off') || ''; } catch (_) { kept = 'unreadable'; }
  return { status: document.body.dataset.status || '', banner, inLog: !!log && flat(log.textContent).includes('Prompt caching is off'), kept };
}
/* In the page: presses the warning's ×. */
function close() {
  const x = document.querySelector('.cl-caching-banner .cl-banner-close');
  if (!x) return false;
  x.click();
  return true;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const conversation = async (name, body, vars = { DISABLE_PROMPT_CACHING: '1' }) => {
    const c = await common.open(t, name, { CLAUDE_STAND_IN_PROFILE: 'claude-notices', ...vars });
    if (!c) return;
    const state = () => c.f.evaluate(cachingState).catch(() => null);
    const seen = (pred, ms = 20000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 150);
    try {
      await c.send(`${TAG} hello`);
      await until(() => c.received().some((r) => r.received === `${TAG} hello`) || null, 20000, 150);
      await seen((s) => s.status === 'idle', 20000);
      await body(c, state, seen);
    } finally { await c.close(); }
  };

  await conversation('caching-off-first', async (c, state, seen) => {
    let s = await seen((x) => !!x.banner, 15000);
    check(!!s && s.banner.text === CACHING_OFF && s.banner.tag === 'prompt_caching_off' && s.banner.sign && s.banner.inForm && s.banner.first && s.banner.role === 'status',
      'with DISABLE_PROMPT_CACHING set, the warning is on top of the message box with the program\'s words and a warning sign', s && s.banner);
    check(!!s && s.banner.close === 'Don\u2019t show again' && s.banner.title === 'Don\u2019t show again', 'its × says Don\u2019t show again', s && s.banner);
    check(!!s && !s.banner.cut && !s.banner.overlaps, 'its words wrap rather than being cut, and do not run under ×', s && s.banner);
    check(!!s && !s.inLog, 'the conversation has no line of those words: they are the warning\'s alone', s);
    await shot('claude-caching-off-01-shown', { features: ['claude-caching-off'], part: common.EDITOR,
      expect: 'A Claude Code chat tab whose message box has, on top of it, a banner in a warning tint: a warning sign, "Prompt caching is off, so requests can be slower and cost more. If that isn\'t intended, remove DISABLE_PROMPT_CACHING from your settings or environment, then restart your editor.", the words wrapping onto a second line where the box is narrow, and × at the right. Not: the words cut, or running under ×.' });
    await c.f.evaluate(close);
    s = await seen((x) => !x.banner, 5000);
    check(!!s, '× takes the warning away', await state());
    check(!!s && s.kept === 'true', 'and the page keeps it closed under the tag, as the panel does', s && s.kept);
    common.drewCleanly(check, await c.state(), 'the prompt caching warning');
  });

  await conversation('caching-off-again', async (c, state) => {
    await new Promise((r) => setTimeout(r, 1500));
    const s = await state();
    check(!!s && s.status === 'idle' && !s.banner && !s.inLog, 'a new conversation started the same way does not show the warning again', s);
  });

  await conversation('caching-off-some', async (c, state, seen) => {
    const s = await seen((x) => !!x.banner, 15000);
    check(!!s && s.banner.text === SOME && s.banner.tag === 'prompt_caching_partly_off' && s.banner.first && !s.banner.cut && !s.banner.overlaps,
      'with DISABLE_PROMPT_CACHING_OPUS alone, the warning for some models shows; closing the other one did not close it', s && s.banner);
  }, { DISABLE_PROMPT_CACHING_OPUS: '1' });
}

module.exports = { run, cachingState, TAG };
