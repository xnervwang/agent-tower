// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-side-notes] <what> [ms]`, used by the
 * window test of the program's side notes: sign-in progress, usage warnings, refusal fallbacks and notifications
 * (lib/claude-side-notes.js). Each `what` sends what Claude Code 2.1.352 sends in that situation, with made-up words
 * and ids, and ends the turn with a result; no reply is streamed unless the entry below says so:
 *   auth-ok      auth_status: the sign-in command starts and prints a line, prints another `ms` (default 2500) later,
 *                and ends without an error `ms` after that; then a reply streams
 *   auth-fail    auth_status: the command starts, prints a line and an error, and `ms` later ends with that error
 *   limit        rate_limit_event: the 5-hour window at 82% with a warning (allowed_warning) and all its windows, then
 *                at 91% `ms` later
 *   limit-off    rate_limit_event: the 5-hour window allowed again
 *   refuse       the model's first answer (sent whole, not streamed), then a model_refusal_fallback that takes it back
 *                and says the turn runs on the fallback model, then the fallback model's answer, streamed
 *   undo, fast, hybrid, other   a system notification of key model-pick-undone, fast-mode-overage-rejected,
 *                hybrid-connection-changed, or one the Claude Code panel leaves alone
 * Once a limit turn has reported the 5-hour window, the profile stand-in-profiles/claude-side-notes.js answers
 * get_usage (usageAnswer()) with that window as the latest event reported it, on a Max plan whose usage credits
 * CREDITS have hit their monthly spend limit ($50.00 of $50.00 spent). Before that, get_usage gets no answer.
 */
const WORDS = Object.freeze({
  authFirst: 'Opening the browser to sign in to AWS.',
  authSecond: 'Waiting for the sign-in to finish in the browser.',
  authError: 'The SSO session has expired.',
  authFailed: 'aws sso login exited with code 1',
  signedIn: 'Signed in, the reply goes on.',
  partial: 'A first answer the model gives before it refuses.',
  fallbackSaid: 'Opus 5.5\'s safeguards flagged this message, so Sonnet 5.5 answered instead.',
  fallbackReply: 'The answer of the fallback model.',
  undone: 'Your model pick was undone: the organization does not allow that model.',
  fastOff: 'Fast mode is unavailable because usage credits are unavailable',
  hybrid: 'The hybrid connection changed. [Learn more](https://example.invalid/hybrid)',
  other: 'A notice of a key the panel leaves alone.',
});
const ORIGINAL = 'claude-opus-5-5';
const FALLBACK = 'claude-sonnet-5-5';
const KEYS = Object.freeze({ undo: 'model-pick-undone', fast: 'fast-mode-overage-rejected', hybrid: 'hybrid-connection-changed', other: 'some-other-key' });
const NOTICE_WORDS = Object.freeze({ undo: WORDS.undone, fast: WORDS.fastOff, hybrid: WORDS.hybrid, other: WORDS.other });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CREDITS = Object.freeze({ is_enabled: false, spend_limit_reached: true, monthly_limit: 5000, used_credits: 5000, currency: 'USD' });
/* The 5-hour window as the last limit event reported it ({ utilization, resetsAt, warning }); null before any. */
let fiveHour = null;

/* The program's get_usage answer once a limit turn has run: no cost yet, the 5-hour window in get_usage's shape, the
   warning share, and CREDITS on a Max plan; undefined before. */
function usageAnswer() {
  if (!fiveHour) return undefined;
  return { session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 1000, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
    subscription_type: 'max', rate_limits_available: true,
    rate_limits: { five_hour: { utilization: Math.round(fiveHour.utilization * 1e4) / 100, resets_at: new Date(fiveHour.resetsAt * 1000).toISOString() },
      ...(fiveHour.warning ? { meter: { warning: fiveHour.warning } } : {}), extra_usage: { ...CREDITS } } };
}

async function play(ctx, words) {
  const [what, msArg] = String(words || '').trim().split(/\s+/);
  const ms = Number(msArg) > 0 ? Number(msArg) : 2500;
  const auth = (isAuthenticating, output, error) => ctx.out({ type: 'auth_status', isAuthenticating, output, ...(error ? { error } : {}), ...ctx.base() });
  if (what === 'auth-ok') {
    auth(true, [WORDS.authFirst]);
    await sleep(ms);
    auth(true, [WORDS.authFirst, WORDS.authSecond]);
    await sleep(ms);
    auth(false, []);
    ctx.answer([{ type: 'text', text: WORDS.signedIn }], 'end_turn');
    ctx.end(WORDS.signedIn);
    return;
  }
  if (what === 'auth-fail') {
    auth(true, [WORDS.authFirst], WORDS.authError);
    await sleep(ms);
    auth(false, [], WORDS.authFailed);
    ctx.end('');
    return;
  }
  if (what === 'limit' || what === 'limit-off') {
    const resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
    const warned = (utilization) => ({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization, resetsAt, overageEnabled: false,
      unifiedWindows: { five_hour: { utilization, resetsAt }, meter: { warning: 80 } } }, ...ctx.base() });
    if (what === 'limit') {
      fiveHour = { utilization: 0.82, resetsAt, warning: 80 };
      ctx.out(warned(0.82));
      await sleep(ms);
      fiveHour = { utilization: 0.91, resetsAt, warning: 80 };
      ctx.out(warned(0.91));
    } else {
      fiveHour = { utilization: 0.1, resetsAt, warning: fiveHour ? fiveHour.warning : 0 };
      ctx.out({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour', resetsAt, unifiedWindows: { five_hour: { utilization: 0.1, resetsAt } } }, ...ctx.base() });
    }
    ctx.end('');
    return;
  }
  if (what === 'refuse') {
    const first = ctx.base();
    const message = { model: ORIGINAL, id: ctx.id('msg'), type: 'message', role: 'assistant', content: [{ type: 'text', text: WORDS.partial }], stop_reason: 'refusal' };
    ctx.out({ type: 'assistant', message, parent_tool_use_id: null, ...first });
    ctx.keep({ type: 'assistant', message, uuid: first.uuid });
    await sleep(ms);
    const fallback = { type: 'system', subtype: 'model_refusal_fallback', trigger: 'refusal', direction: 'retry', scope: 'session', original_model: ORIGINAL, fallback_model: FALLBACK,
      request_id: null, api_refusal_category: 'cyber', retracted_message_uuids: [first.uuid], content: WORDS.fallbackSaid, ...ctx.base() };
    ctx.out(fallback);
    ctx.keep({ type: 'system', subtype: 'model_refusal_fallback', content: WORDS.fallbackSaid, retracted_message_uuids: [first.uuid], uuid: fallback.uuid });
    ctx.answer([{ type: 'text', text: WORDS.fallbackReply }], 'end_turn');
    ctx.end(WORDS.fallbackReply);
    return;
  }
  if (KEYS[what]) {
    ctx.out({ type: 'system', subtype: 'notification', key: KEYS[what], text: NOTICE_WORDS[what], priority: 'high', ...ctx.base() });
    ctx.end('');
    return;
  }
  ctx.end('');
}

module.exports = { play, usageAnswer, WORDS, KEYS, NOTICE_WORDS, ORIGINAL, FALLBACK, CREDITS };
