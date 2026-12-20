// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code says beside the conversation, handled as Claude Code's own panel handles it
 * (src/engines/claude/program-notes.js): auth_status (the sign-in command's box over the message box, and the time the
 * program has to answer initialize not counted while the command runs), rate_limit_event (the usage warning, and
 * Account & usage kept up to date with the event's windows), system notifications with the three keys the panel acts on
 * (model-pick-undone, fast-mode-overage-rejected, hybrid-connection-changed), and model_refusal_fallback (the messages
 * the event retracts leave the page and the replay, a warning line, the band that names the fallback model, the model
 * the conversation runs on).
 * The engine part runs on the stand-in claude program of the window tests with its turns of
 * stand-in-turns/claude-side-notes.js; the messages are shaped like those of Claude Code 2.1.352, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
  const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
  const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const S = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
  const base = (n) => ({ session_id: S, uuid: `00000000-1111-4111-8111-${String(n).padStart(12, '0')}` });

  /* ── auth_status: the sign-in command's state ── */
  {
    const run1 = N.authStatusOf(N.NO_AUTH, { type: 'auth_status', isAuthenticating: true, output: ['Opening the browser.'], ...base(1) });
    const run2 = N.authStatusOf(run1, { type: 'auth_status', isAuthenticating: true, output: ['Opening the browser.', 'Waiting.'], error: 'Expired.', ...base(2) });
    const failed = N.authStatusOf(run2, { type: 'auth_status', isAuthenticating: false, output: [], error: 'exited with code 1', error_source: 'awsAuthRefresh', ...base(3) });
    const kept = N.authStatusOf(failed, { type: 'assistant', message: { content: [] }, ...base(4) });
    const cleared = N.authStatusOf(failed, { type: 'stream_event', event: { type: 'message_start' }, ...base(5) });
    const done = N.authStatusOf(run1, { type: 'auth_status', isAuthenticating: false, output: [], ...base(6) });
    eq([run1, run2.output, run2.error, failed, kept === failed, cleared, done],
      [{ state: 'running', output: ['Opening the browser.'], error: '' }, ['Opening the browser.', 'Waiting.'], 'Expired.', { state: 'failed', error: 'exited with code 1', source: 'awsAuthRefresh' }, true, N.NO_AUTH, N.NO_AUTH],
      'auth_status: the command runs with its output and error, fails with its error, which stays until the model streams again, or ends without one');
  }

  /* ── the time limit for the answer to initialize ── */
  {
    let t = 0;
    const timers = [];
    const fake = { setTimeout: (fn, ms) => { const x = { at: t + ms, fn }; timers.push(x); return x; }, clearTimeout: (x) => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); } };
    const step = (to) => { for (;;) { timers.sort((a, b) => a.at - b.at); const x = timers[0]; if (!x || x.at > to) break; timers.shift(); t = x.at; x.fn(); } t = to; };
    const clock = (fn) => { t = 0; timers.length = 0; let at = -1; const c = N.createStartClock({ limitMs: 60000, graceMs: 600000, onExpire: () => { at = t; }, timers: fake, now: () => t }); fn(c); return at; };
    eq(clock(() => step(100000)), 60000, 'initialize clock: with no sign-in it runs out at 60 seconds');
    eq(clock((c) => { step(10000); c.signingIn(true); step(110000); c.signingIn(false); step(400000); }), 160000,
      'initialize clock: the 100 seconds the program says it signs in are not counted');
    eq(clock((c) => { step(5000); c.signingIn(true); step(2000000); }), 660000, 'initialize clock: at most 10 minutes are not counted, then it counts again whatever the program says');
    /* (times are the fake clock's, from 0) 5 minutes signing in, 30 seconds counted, then signing in again: 5 minutes more
       are not counted, and the 30 seconds left run out at 11 minutes. */
    eq(clock((c) => { c.signingIn(true); step(300000); c.signingIn(false); step(330000); c.signingIn(true); step(2000000); }), 660000,
      'initialize clock: the 10 minutes are counted across sign-ins');
    eq(clock((c) => { step(30000); c.stop(); step(2000000); }), -1, 'initialize clock: once stopped it never runs out');
    const src = fs.readFileSync(path.join(root, 'src', 'engines', 'claude', 'conversation.js'), 'utf8');
    eq([/createStartClock\(\{ limitMs: INIT_TIMEOUT_MS, graceMs: SIGN_IN_GRACE_MS/.test(src), /\{ timeout: 0, signal: giveUp\.signal \}\)\.then/.test(src),
      /msg\.type === 'auth_status' && startClock\) startClock\.signingIn\(msg\.isAuthenticating === true\)/.test(src)], [true, true, true],
      'initialize clock: the conversation asks initialize with no timeout of its own, kept by this clock, which the sign-in command stops');
  }

  /* ── rate_limit_event, notification, model_refusal_fallback as the program says them ── */
  {
    const r = N.rateLimitOf({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.82, resetsAt: 2000000000, overageEnabled: false, secret: 'x',
      unifiedWindows: { five_hour: { utilization: 0.82, resetsAt: 2000000000 }, seven_day: null, meter: { warning: 80 } } }, ...base(10) });
    eq(r, { info: { status: 'allowed_warning', rateLimitType: 'five_hour', resetsAt: 2000000000, utilization: 0.82, overageEnabled: false },
      windows: { five_hour: { utilization: 0.82, resetsAt: 2000000000 }, seven_day: null, meter: { warning: 80 } } }, 'rate_limit_event: the fields the banner reads and the windows, nothing else');
    eq(N.rateLimitOf({ type: 'rate_limit_event', rate_limit_info: { status: 'odd' } }), null, 'rate_limit_event: a status the panel does not know is left alone');
    const merged = N.withWindows({ five_hour: { utilization: 10, resets_at: '2033-05-18T03:33:20.000Z' }, seven_day: { utilization: 40, resets_at: '2033-05-20T00:00:00.000Z' }, model_scoped: [] },
      { five_hour: { utilization: 0.825 }, seven_day: null });
    eq(merged, { five_hour: { utilization: 10, resets_at: '2033-05-18T03:33:20.000Z' }, model_scoped: [] },
      'Account & usage: a window sent without a reset time does not replace a held one that has it, as in the panel, and a window the program reports gone is dropped');
    eq(N.withWindows({ five_hour: { utilization: 1 } }, { five_hour: { utilization: 0.5, resetsAt: 2000000000 } }).five_hour, { utilization: 50, resets_at: '2033-05-18T03:33:20.000Z' },
      'Account & usage: a window\'s share is in percent and its reset an ISO time, as get_usage gives them');
    const note = (key, text) => N.noticeOf({ type: 'system', subtype: 'notification', key, text, priority: 'high', ...base(11) });
    eq([note('model-pick-undone', 'Undone.'), note('fast-mode-overage-rejected', 'x') && note('fast-mode-overage-rejected', 'x').key, note('hybrid-connection-changed', 'y').key, note('some-other-key', 'z')],
      [{ key: 'model-pick-undone', text: 'Undone.', id: base(11).uuid }, 'fast-mode-overage-rejected', 'hybrid-connection-changed', null], 'notification: the three keys the panel acts on, and no other');
    eq([N.fastOffWords('Fast mode is unavailable.'), N.fastOffWords(''), N.hybridWords('Changed. [Learn more](https://example.invalid/x)')],
      ['Fast mode is unavailable. Type /fast on in the message box to turn it back on once usage credits are available again.',
        'Fast mode was turned off because usage credits are unavailable. Type /fast on in the message box to turn it back on once they are available again.', 'Changed. [Learn more] (https://example.invalid/x)'],
      'notification: the words the panel shows for fast mode turned off and for the hybrid connection');
    const config = tmp('side-notes-fast');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'opus' }));
    eq([N.writeFastModeOff(config), JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8'))], [true, { model: 'opus', fastMode: false }],
      'notification: fast mode is turned off in the user settings, the rest of them kept');
    const refusal = N.refusalOf({ type: 'system', subtype: 'model_refusal_fallback', trigger: 'refusal', direction: 'retry', original_model: 'claude-opus-5-5', fallback_model: 'claude-sonnet-5-5',
      request_id: null, api_refusal_category: 'cyber', retracted_message_uuids: ['w1', 'w1', 'w2'], content: 'Switched.', ...base(12) });
    eq([refusal.retracted, refusal.scope, refusal.category], [['w1', 'w2'], 'session', 'cyber'], 'model_refusal_fallback: what it takes back, once each, for the session');
    const models = [{ value: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' }];
    const w = N.refusalWords(refusal, models);
    eq([w.headline, /^Opus 5\.5's safeguards flagged this session\. You may be seeing this for the first time: Opus 5\.5 is more capable/.test(w.why),
      w.why.endsWith('Sonnet 5.5 is answering instead, or you can edit and retry with Opus 5.5.')], ['Switched to Sonnet 5.5', true, true],
      'model_refusal_fallback: the band names the fallback model, and Why? shows what the panel says the first time Opus 5.5 flags a coding task');
    eq(N.refusalWords({ ...refusal, originalModel: 'claude-haiku-5-1', category: '' }, models).why,
      'Haiku 5.1\'s safeguards flagged this message. This sometimes happens with safe, normal conversations. You can continue with a different model.', 'model_refusal_fallback: and the general words for any other refusal');
  }

  /* ── the mapper's events ── */
  {
    let clock = Date.parse('2026-12-19T09:00:00.000Z');
    const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => 't-own', claudeDir: () => '' });
    const kinds = (evs) => evs.map((e) => e.type);
    eq(kinds(m.feed({ type: 'auth_status', isAuthenticating: true, output: ['a'], ...base(20) })), ['authStatus'], 'mapper: auth_status is an authStatus event');
    eq(m.feed({ type: 'auth_status', isAuthenticating: true, output: ['a'], ...base(21) }), [], 'mapper: and the same state again is none');
    eq(m.processEnded().filter((e) => e.type === 'authStatus'), [{ type: 'authStatus', state: '' }], 'mapper: a sign-in command running ends with the program');
    m.feed({ type: 'auth_status', isAuthenticating: false, output: [], error: 'denied', ...base(22) });
    eq(m.feed({ type: 'stream_event', event: { type: 'message_start', message: { id: 'msg_s', model: 'claude-opus-5-5' } }, parent_tool_use_id: null, ...base(23) }).filter((e) => e.type === 'authStatus'),
      [{ type: 'authStatus', state: '' }], 'mapper: a failed sign-in command\'s box goes once the model streams');
    eq(kinds(m.feed({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.9 }, ...base(24) })), ['rateLimit'], 'mapper: rate_limit_event is a rateLimit event');
    eq([kinds(m.feed({ type: 'system', subtype: 'notification', key: 'hybrid-connection-changed', text: 'x', priority: 'low', ...base(25) })),
      m.feed({ type: 'system', subtype: 'notification', key: 'some-other-key', text: 'x', priority: 'low', ...base(26) })], [['programNotice'], []],
      'mapper: a notification of a key the panel acts on is a programNotice event, and any other is no event');
    m.startTurn('t1');
    m.feed({ type: 'assistant', message: { id: 'msg_r', model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'Taken back.' }, { type: 'tool_use', id: 'toolu_r', name: 'Bash', input: { command: 'ls' } }] }, parent_tool_use_id: null, ...base(27) });
    m.feed({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_r', content: 'a', is_error: false }] }, parent_tool_use_id: null, ...base(28) });
    m.feed({ type: 'assistant', message: { id: 'msg_sub', model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'A subagent.' }] }, parent_tool_use_id: 'toolu_agent', ...base(29) });
    const evs = m.feed({ type: 'system', subtype: 'model_refusal_fallback', trigger: 'refusal', direction: 'retry', original_model: 'claude-opus-5-5', fallback_model: 'claude-sonnet-5-5', request_id: null,
      retracted_message_uuids: [base(27).uuid, base(28).uuid, base(29).uuid, 'unknown'], content: 'Opus 5.5 refused; Sonnet 5.5 answers.', ...base(30) });
    eq(evs.map((e) => [e.type, e.type === 'retracted' ? [e.replyIds, e.toolIds] : e.type === 'other' ? [e.kind, e.level, e.text] : e.type === 'refusalFallback' ? [e.fallbackModel, e.scope] : null]),
      [['retracted', [['msg_r'], ['toolu_r']]], ['other', ['localCommand', 'warning', 'Opus 5.5 refused; Sonnet 5.5 answers.']], ['refusalFallback', ['claude-sonnet-5-5', 'session']]],
      'mapper: a refusal fallback takes back the main thread\'s reply and the tool calls it made, keeps the program\'s words as a warning line, and gives the band\'s event');
  }

  /* ── the page removes what the program takes back ── */
  {
    const s = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't', at: 1 }, { type: 'reasoning', delta: 'Thinking.', replyId: 'msg_r', at: 2 },
      { type: 'text', delta: 'Taken back.', replyId: 'msg_r', at: 3 }, { type: 'toolCall', id: 'toolu_r', name: 'Bash', input: { command: 'ls' }, replyId: 'msg_r', at: 4 },
      { type: 'retracted', replyIds: ['msg_r'], toolIds: ['toolu_r'], at: 5 }, { type: 'text', delta: 'Kept.', replyId: 'msg_k', at: 6 }], null, 7);
    eq(s.items.filter((it) => ['text', 'reasoning', 'tool'].includes(it.kind)).map((it) => [it.kind, it.hidden === true]),
      [['reasoning', true], ['text', true], ['tool', true], ['text', false]], 'page: the rows of the reply taken back are hidden, the fallback model\'s answer after them shows');
  }

  /* ── a replay leaves out what the program took back ── */
  {
    const dir = tmp('side-notes-replay');
    const R = 'd1e2f3a4-b5c6-4d7e-8f9a-0b1c2d3e4f5a';
    let n = 0;
    const T0 = Date.parse('2026-12-19T08:00:00.000Z');
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/w', uuid: `r-${++n}`, timestamp: new Date(T0 + n * 1000).toISOString(), ...o });
    const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const lines = [rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Do the thing.' }] } }),
      rec({ type: 'assistant', message: { id: 'h1', model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'text', text: 'Taken back.' }], usage } }),
      rec({ type: 'system', subtype: 'model_refusal_fallback', content: 'Sonnet 5.5 answered instead.', retracted_message_uuids: ['r-2'] }),
      rec({ type: 'assistant', message: { id: 'h2', model: 'claude-sonnet-5-5', role: 'assistant', content: [{ type: 'text', text: 'Kept.' }], stop_reason: 'end_turn', usage } })];
    const file = path.join(dir, `${R}.jsonl`);
    fs.writeFileSync(file, `${lines.join('\n')}\n`);
    const h = await H.historyOf(file);
    eq([h.filter((e) => e.type === 'text').map((e) => e.delta), h.filter((e) => e.type === 'other').map((e) => [e.kind, e.level, e.text])],
      [['Kept.'], [['localCommand', 'warning', 'Sonnet 5.5 answered instead.']]], 'replay: the reply taken back is left out, and the program\'s words are the turn\'s warning line');
    const forked = H.withoutRetracted([{ r: { uuid: 'x' } }, { r: { type: 'system', subtype: 'model_refusal_fallback', neutralizedByFork: true, retracted_message_uuids: ['x'] } }]);
    eq(forked.length, 2, 'replay: a copy\'s record takes nothing back, its uuids being the copy\'s');
  }

  /* ── the host posts what the page draws, and the notifications ── */
  {
    const conv = { id: 'conv-side', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [] };
    const make = (method) => {
      const vscode = createFakeVscode();
      const posted = [];
      const engine = { accountInfo: () => ({ rows: [], links: [], details: { signIn: { method }, subscription: 'max', account: {}, limits: [] } }) };
      const x = X.createClaudeExtras({ vscode, conversation: conv, engine: () => engine, post: (m) => posted.push(m) });
      return { vscode, posted, x };
    };
    const h = make('claudeAi');
    h.x.onEvent({ type: 'authStatus', state: 'running', output: ['a'], error: '' });
    h.x.onEvent({ type: 'rateLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.9 }, windows: null });
    h.x.onEvent({ type: 'refusalFallback', id: 'f1', words: { headline: 'Switched to Sonnet 5.5', why: 'Because.' } });
    eq(h.posted.filter((m) => /^claude(Auth|Limit|Refusal)$/.test(m.type)), [{ type: 'claudeAuth', status: { state: 'running', output: ['a'], error: '' } },
      { type: 'claudeLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.9 }, windows: null, signIn: 'claudeAi', plan: 'max' },
      { type: 'claudeRefusal', id: 'f1', headline: 'Switched to Sonnet 5.5', why: 'Because.' }], 'host: the sign-in box, the usage warning with the sign-in method and plan, and the band go to the page');
    const cloud = make('bedrock');
    cloud.x.onEvent({ type: 'rateLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.9 }, windows: null });
    eq(cloud.posted.filter((m) => m.type === 'claudeLimit'), [], 'host: no usage warning where the program signs in through a cloud provider');
    const other = make('claudeAi');
    h.x.onEvent({ type: 'notify', level: 'error', text: 'Your model pick was undone.', id: 'n-1' });
    other.x.onEvent({ type: 'notify', level: 'error', text: 'Your model pick was undone.', id: 'n-1' });
    h.x.onEvent({ type: 'notify', level: 'warning', text: 'The connection changed.', id: 'n-2' });
    await wait(10);
    eq([h.vscode.rec.errors, other.vscode.rec.errors, h.vscode.rec.warnings.map((w) => w[0])], [['Your model pick was undone.'], [], ['The connection changed.']],
      'host: each notice is shown once as a notification, at the level the panel gives it, however many pages show the conversation');
    h.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 4 });
    await wait(20);
    h.posted.length = 0;
    h.x.onEvent({ type: 'rateLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.91 }, windows: { five_hour: { utilization: 0.91 } } });
    await wait(20);
    eq(h.posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.kind, m.seq, m.again, m.state]), [['usage', 4, true, 'ready']], 'host: Account and usage, once opened, is filled again with the windows of each event');
    for (const x of [h, cloud, other]) x.x.dispose();
  }

  /* ── the page's words ── */
  {
    const now = Date.parse('2026-12-19T10:00:00.000Z');
    const at = (h) => now / 1000 + h * 3600;
    const reset = (h, day) => require(path.join(root, 'chat', 'media', 'claude-extras.js')).resetText(at(h) * 1000, day, now);
    eq([B.limitWords({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.82, resetsAt: at(3) }, now),
      B.limitWords({ status: 'allowed_warning', rateLimitType: 'seven_day', surpassedThreshold: 0.75, resetsAt: at(72) }, now),
      B.limitWords({ status: 'allowed_warning', rateLimitType: 'seven_day' }, now),
      B.limitWords({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2) }, now),
      B.limitWords({ status: 'rejected', rateLimitType: 'seven_day_sonnet' }, now, 'pro'),
      B.limitWords({ status: 'rejected', dailyCapPaused: true, rateLimitType: 'five_hour' }, now),
      B.limitWords({ status: 'allowed', rateLimitType: 'five_hour' }, now)],
      [`You've used 82% of your 5-hour limit \u00b7 resets ${reset(3, false)}`, `Over 75% of your weekly limit used \u00b7 resets ${reset(72, true)}`, 'Approaching weekly limit',
        `You've hit your 5-hour limit \u00b7 resets ${reset(2, false)}`, 'You\'ve hit your weekly limit', 'Usage is paused for your organization. For help, please contact support.', ''],
      'page: the usage warning describes each window in the panel\'s words');
    eq([B.limitKey({ status: 'allowed_warning', rateLimitType: 'five_hour', resetsAt: 9 }), B.resetSince({ rateLimitType: 'five_hour', resetsAt: 1000 }, { five_hour: { resetsAt: 2800 } }),
      B.resetSince({ rateLimitType: 'five_hour', resetsAt: 1000 }, { five_hour: { resetsAt: 2000 } })], ['allowed_warning:five_hour:9', true, false],
      'page: a dismissed warning is known by its state, window and reset, and one whose window was reset well after it is dropped');
    eq([B.moreUsageUrl({ status: 'rejected' }, 'claudeAi', 'free'), B.moreUsageUrl({ status: 'rejected' }, 'claudeAi', 'max'), B.moreUsageUrl({ status: 'rejected', overageStatus: 'allowed' }, 'claudeAi', 'max'),
      B.moreUsageUrl({ status: 'rejected' }, 'apiKey', 'max')], [B.UPGRADE, B.USAGE_SETTINGS, '', ''], 'page: Get more usage for a claude.ai plan its credits do not cover');
    eq([B.authView({ state: 'running', output: ['a'], error: '' }), B.authView({ state: 'failed', error: 'exit 1', source: '' }), B.authView({ state: 'failed', error: 'bad key', source: 'apiKeyHelper' }), B.authView({ state: '' })],
      [{ kind: 'running', output: ['a'], error: '' }, { kind: 'failed', words: 'Sign-in command failed: exit 1' }, { kind: 'failed', words: 'bad key' }, null],
      'page: the box says the command\'s failure in the panel\'s words, an apiKeyHelper\'s by its error alone');
    const files = require(path.join(root, 'chat', 'src', 'ui', 'page-files.js'));
    const scripts = (files.SCRIPTS || []).map((x) => x[1]);
    eq([scripts.indexOf('claude-banners.js') > scripts.indexOf('claude-extras.js'), (files.STYLES || []).some((x) => x[1] === 'claude-banners.css')], [true, true],
      'page: the page loads claude-banners.js and its style after claude-extras.js, whose reset wording claude-banners.js uses');
  }

  /* ── a conversation on the stand-in program ── */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const standIn = path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
    const config = tmp('side-notes-config');
    fs.writeFileSync(path.join(config, 'settings.json'), '{}');
    const flagLog = path.join(tmp('side-notes-log'), 'flags.jsonl');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDECODE: '', CLAUDE_CODE_SESSION_ID: '' };
    const engine = createEngine({ env, storageDir: tmp('side-notes-store'), log: () => {},
      channels: () => [{ name: 'Stand-in', program: process.execPath, args: [standIn], env: { CLAUDE_STAND_IN_PROFILE: 'claude-side-notes', CLAUDE_SIDE_NOTES_LOG: flagLog } }] });
    const c = await engine.createSession(tmp('side-notes-cwd'), {});
    const events = [];
    c.on((ev) => events.push(ev));
    const since = (n) => events.slice(n);
    const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await wait(50); } return null; };
    const TAG = '[turn:claude-side-notes]';
    try {
      let n = events.length;
      await c.send(`${TAG} auth-fail 100`);
      eq([since(n).filter((e) => e.type === 'authStatus').map((e) => e.state), c.authStatus().state], [['running', 'failed'], 'failed'],
        'conversation: the sign-in command\'s state comes as it changes, and is kept for a page that opens later');
      n = events.length;
      await c.send('Answer with the single word ok');
      eq([since(n).filter((e) => e.type === 'authStatus').map((e) => e.state), c.authStatus().state], [[''], ''], 'conversation: the failure goes once the model streams');

      await c.setModel('claude/claude-sonnet-5-5');
      const picked = c.modelSelection();
      n = events.length;
      await c.send(`${TAG} undo`);
      const undone = await until(() => since(n).find((e) => e.type === 'notify'));
      await until(() => c.modelSelection() !== picked, 5000);
      eq([picked, c.modelSelection(), undone && [undone.level, undone.text]], ['claude/claude-sonnet-5-5', 'claude/default', ['error', 'Your model pick was undone: the organization does not allow that model.']],
        'conversation: a model pick the program undid goes back to the previous model, with an error notification saying why');

      n = events.length;
      await c.send(`${TAG} fast`);
      const fastOff = await until(() => since(n).find((e) => e.type === 'notify'));
      const flags = fs.existsSync(flagLog) ? fs.readFileSync(flagLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
      eq([fastOff && fastOff.text, flags.some((f) => f.settings && f.settings.fastMode === false), JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8')).fastMode],
        ['Fast mode is unavailable because usage credits are unavailable. Type /fast on in the message box to turn it back on once usage credits are available again.', true, false],
        'conversation: fast mode refused for want of credits is turned off in the program and the user settings, with a notification');
      n = events.length;
      await c.send(`${TAG} fast`);
      await wait(300);
      eq(since(n).filter((e) => e.type === 'notify').length, 0, 'conversation: and is not turned off or announced again until fast mode is back on');

      n = events.length;
      await c.send(`${TAG} hybrid`);
      const hybrid = await until(() => since(n).find((e) => e.type === 'notify'));
      n = events.length;
      await c.send(`${TAG} other`);
      await wait(300);
      eq([hybrid && [hybrid.level, hybrid.text], since(n).filter((e) => e.type === 'notify' || e.type === 'programNotice').length],
        [['warning', 'The hybrid connection changed. [Learn more] (https://example.invalid/hybrid)'], 0], 'conversation: a hybrid connection\'s change is a warning, and a key the panel ignores gives no event');

      n = events.length;
      await c.send(`${TAG} refuse 50`);
      const evs = since(n);
      const band = evs.find((e) => e.type === 'refusalFallback');
      eq([evs.filter((e) => e.type === 'retracted').map((e) => e.replyIds.length), band && band.words.headline, c.getModel()], [[1], 'Switched to Sonnet 5.5', 'claude/claude-sonnet-5-5'],
        'conversation: a refusal fallback takes the first answer back, names the fallback model by its display name, and the conversation runs on that model from then on');

      n = events.length;
      await c.send(`${TAG} limit 50`);
      const limits = since(n).filter((e) => e.type === 'rateLimit').map((e) => e.info.utilization);
      const info = engine.accountInfo(c.id);
      eq([limits, info && info.details && info.details.limits.map((l) => [l.label, l.percent])], [[0.82, 0.91], [['5-hour limit', 91]]],
        'conversation: each usage event comes, and Account & usage shows the window of the latest');
    } finally {
      try { c.stop('the check ended'); } catch (_) { /* gone */ }
      await engine.dispose();
    }
  }
};
