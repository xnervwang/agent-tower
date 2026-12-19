// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-side-notes] <what> [ms]`, used by the
 * window test of what the program says beside the conversation (lib/claude-side-notes.js). Each `what` sends what
 * Claude Code 2.1.352 sends then, with made-up words and ids, and ends the turn with a result and no reply streamed,
 * so that nothing streams after it but where it says:
 *   auth-ok      auth_status: the sign-in command starts and prints a line, then another `ms` (default 2500) later,
 *                then ends without an error; then a reply streams
 *   auth-fail    auth_status: the command starts, prints a line and an error, and `ms` later ends with that error
 *   limit        rate_limit_event: the 5-hour window at 82%, warned of (allowed_warning), with its windows, and `ms` later
 *                at 91%
 *   limit-off    rate_limit_event: the 5-hour window allowed again
 *   refuse       the model's first answer (sent whole, not streamed), then a model_refusal_fallback that takes it back
 *                and says the turn runs on the fallback model, then the fallback model's answer, streamed
 *   undo, fast, hybrid, other   a system notification of key model-pick-undone, fast-mode-overage-rejected,
 *                hybrid-connection-changed, or one the Claude Code panel leaves alone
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
      ctx.out(warned(0.82));
      await sleep(ms);
      ctx.out(warned(0.91));
    } else ctx.out({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', rateLimitType: 'five_hour', resetsAt, unifiedWindows: { five_hour: { utilization: 0.1, resetsAt } } }, ...ctx.base() });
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

module.exports = { play, WORDS, KEYS, NOTICE_WORDS, ORIGINAL, FALLBACK };
