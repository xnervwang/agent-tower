// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's own page does that the engine gives the page, against the stand-in app-server:
 *   - a turn stopped at the account's usage limit ends with Codex's page's own sentence, worded for the account
 *     (src/engines/codex/usage-limit.js), not with Codex's message under a "Throttled" label;
 *   - a stop of a conversation pauses the active goal of each sub-agent it interrupts, after interrupting it, as an
 *     automatic change (src/engines/codex/goals.js subagentStopped);
 *   - an MCP server that wants a new sign-in is prompted for while the desktop setting says so
 *     (src/engines/codex/mcp-reauth.js);
 *   - Codex is signed in from its page through its own login (src/engines/codex/sign-in.js);
 *   - a conversation opened again has the model's request_user_input questions where they came, settled with the
 *     answers Codex gave the model, none for a question left without (src/engines/codex/items.js, mapper.js);
 *   - Codex's warning about under-development features turned on, as any warning about a conversation, gives no row,
 *     as Codex's page draws none (src/engines/codex/native.js).
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const until = async (test, n = 300) => { for (let i = 0; i < n && !test(); i++) await wait(10); return test(); };
  const within = (p, ms = 4000) => Promise.race([p, wait(ms).then(() => null)]);

  /* ── the usage limit's line ── */
  let U;
  try { U = require(path.join(dir, 'usage-limit.js')); } catch (e) { bad(`src/engines/codex/usage-limit.js does not load: ${e.message}`); }
  const { errorOf } = require(path.join(dir, 'mapper.js'));
  const MESSAGE = require(path.join(root, 'test', 'fake-codex', 'usage-limit.js')).MESSAGE;
  eq(errorOf({ message: MESSAGE, codexErrorInfo: 'usageLimitExceeded' }), { kind: 'usageLimit', message: "You've hit your usage limit. Try again later." },
    'Codex\'s usage limit error is its own kind, and its line is Codex\'s page\'s sentence, not Codex\'s message');
  eq(errorOf({ message: 'Rate limited', codexErrorInfo: 'rateLimitExceeded' }), { kind: 'throttled', message: 'Rate limited' },
    'the other limits keep their kind and Codex\'s message');
  if (U) {
    const now = Date.UTC(2026, 11, 14, 18, 0, 0);
    const soon = Math.floor(Date.UTC(2026, 11, 14, 21, 30, 0) / 1000);
    const later = Math.floor(Date.UTC(2026, 11, 17, 9, 5, 0) / 1000);
    const at = (s) => U.usageLimitText(s, { now, zone: 'UTC' });
    eq([at(null), at({ planType: null, windows: [] })], ["You've hit your usage limit. Try again later.", "You've hit your usage limit. Try again later."],
      'with nothing known of the account (no ChatGPT sign-in), the line is Codex\'s page\'s fallback');
    eq([
      at({ planType: 'free', windows: [] }),
      at({ planType: 'go', windows: [{ usedPercent: 100, resetsAt: soon }] }),
      at({ planType: 'plus', windows: [{ usedPercent: 100, resetsAt: later }, { usedPercent: 40, resetsAt: soon }] }),
      at({ planType: 'prolite', windows: [] }),
      at({ planType: 'pro', windows: [{ usedPercent: 100, resetsAt: soon }] }),
      at({ planType: 'promax', windows: [] }),
      at({ planType: 'team', reachedType: 'workspace_owner_usage_limit_reached', windows: [{ usedPercent: 100, resetsAt: soon }] }),
      at({ planType: 'business', reachedType: 'workspace_member_credits_depleted', windows: [] }),
      at({ planType: 'enterprise', windows: [{ usedPercent: 100, resetsAt: soon }] }),
    ], [
      "You've hit your usage limit. Upgrade your plan to continue, or try again later.",
      "You've hit your usage limit. Upgrade your plan to continue, or try again at 9:30 PM.",
      "You've hit your usage limit. Upgrade your plan or add credits to continue, or try again at Dec 17, 2026, 9:05 AM.",
      "You've hit your usage limit. Upgrade your plan or add credits to continue, or try again later.",
      "You've hit your usage limit. Add credits to continue, or try again at 9:30 PM.",
      "You've hit your usage limit. Add credits to continue, or try again later.",
      "You've hit your usage limit. Review your workspace's usage settings to continue.",
      "You've hit your usage limit. Contact your workspace owner for more access.",
      "You've hit your usage limit. Try again at 9:30 PM.",
    ], 'as Codex\'s page words it: by plan (upgrade, credits or both), by who reached a workspace\'s limit, and with the time the most used window resets, the time alone on the same day');
    eq(U.resetOf({ windows: [{ usedPercent: 100, resetsAt: soon }, { usedPercent: 100, resetsAt: later }] }), later, 'of two windows used alike, the one that resets later');
  }

  /* The page's line of it: no label in front, and the row knows it is the usage limit's. */
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const ended = (error, engine) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error }], vm.initialState(), 3)
    .items.filter((it) => it.kind === 'notice').map((it) => [it.level, it.text, it.errorKind || null]);
  eq([ended({ kind: 'usageLimit', message: "You've hit your usage limit. Try again later." }, 'codex'), ended({ kind: 'throttled', message: 'Slow down' }, 'opencode')],
    [[['info', "You've hit your usage limit. Try again later.", 'usageLimit']], [['error', 'Throttled: Slow down', null]]],
    'the page\'s line of a turn stopped at the usage limit is the sentence alone, information as on Codex\'s page and marked as the usage limit\'s; other limits keep their label');

  /* Against the stand-in: the line with no sign-in, and worded for a Plus account whose 5-hour window is used up. */
  const { createEngine } = require(path.join(dir, 'index.js'));
  const usageExtra = path.join(root, 'test', 'fake-codex', 'usage-limit.js');
  const reset = Math.floor(Date.now() / 1000) + 2 * 3600;
  for (const [given, want, what] of [
    [null, "You've hit your usage limit. Try again later.", 'with no ChatGPT sign-in'],
    [{ account: { type: 'chatgpt', email: 'a@example.com', planType: 'plus' }, rateLimits: { limitId: 'codex', primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: reset }, secondary: null, rateLimitReachedType: 'rate_limit_reached' } },
      `You've hit your usage limit. Upgrade your plan or add credits to continue, or try again at ${U ? U.resetWords(reset) : ''}.`, 'for a Plus account at its 5-hour limit'],
  ]) {
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: usageExtra, ...(given ? { FAKE_CODEX_USAGE_ACCOUNT: JSON.stringify(given) } : {}) } }], env: process.env });
    try {
      const conv = await engine.createSession('/w', {});
      if (given && typeof engine._accountSettled === 'function') await engine._accountSettled(conv.id);
      const events = [];
      conv.on((ev) => events.push(ev));
      const end = await within(conv.send('usage limit'));
      eq(end && [end.reason, end.error], ['error', { kind: 'usageLimit', message: want }], `a turn stopped at the usage limit ends with Codex's page's line ${what}`);
      conv.dispose();
    } catch (e) {
      bad(`the usage limit run failed: ${(e && e.stack) || e}`);
    } finally {
      await engine.dispose();
    }
  }

  /* ── a stop pauses the active goals of the sub-agents it interrupts ── */
  const log = path.join(tmp('codex-gap9-stop'), 'requests.jsonl');
  const goalsFile = path.join(tmp('codex-gap9-goals'), 'goals.json');
  const requests = () => readJsonLines(log);
  const kid = (k) => `01a2cccc-0000-7000-8000-0000000009${String(k).padStart(2, '0')}`;
  const goal = (id, status) => ({ threadId: id, objective: `Goal of ${id.slice(-2)}`, status, tokenBudget: null, tokensUsed: 0, timeUsedSeconds: 0, createdAt: 1797000000, updatedAt: 1797000050 });
  fs.writeFileSync(goalsFile, JSON.stringify({ [kid(1)]: goal(kid(1), 'active'), [kid(2)]: goal(kid(2), 'active'), [kid(3)]: goal(kid(3), 'paused'), [kid(5)]: goal(kid(5), 'active'),
    [kid(6)]: goal(kid(6), 'active') }));
  const extras = [path.join(root, 'test', 'fake-codex', 'stop.js'), path.join(root, 'test', 'fake-codex', 'goals.js')].join(path.delimiter);
  const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extras, FAKE_CODEX_GOALS: goalsFile } }], env: process.env });
  try {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    /* Sub-agents 1, 3 and 6 listed active with a turn in progress, 2 listed idle, 4 active with its turn over, and 5 known
       from the turn only; 1, 2, 5 and 6 have an active goal, 3 a paused one. The engine has read the goals of 1, 2, 3
       and 5 (their pages were open), not that of 6. */
    await conv._server.request('test/stopChildren', { parent: conv.id,
      listed: [{ id: kid(1), active: true, turn: { id: 'ta', status: 'inProgress' } }, { id: kid(2), active: false, turn: { id: 'tb', status: 'inProgress' } },
        { id: kid(3), active: true, turn: { id: 'tg', status: 'inProgress' } }, { id: kid(4), active: true, turn: { id: 'td', status: 'completed' } },
        { id: kid(6), active: true, turn: { id: 'tz', status: 'inProgress' } }],
      known: [{ id: kid(5), turn: { id: 'tk', status: 'inProgress' } }] });
    for (const k of [1, 2, 3, 5]) await engine.goalOf(kid(k));
    const sent = conv.send('stop: agents');
    await until(() => events.some((e) => e.type === 'subagent' && e.childId === kid(5)));
    await conv.abort();
    await within(sent);
    await until(() => requests().filter((r) => r.method === 'thread/goal/set').length >= 2);
    await wait(50);
    const kids = new Set([1, 2, 3, 4, 5, 6].map(kid));
    const sets = requests().filter((r) => r.method === 'thread/goal/set' && kids.has(r.params.threadId)).map((r) => r.params).sort((a, b) => a.threadId.localeCompare(b.threadId));
    eq(sets, [{ threadId: kid(1), status: 'paused', origin: 'automatic' }, { threadId: kid(5), status: 'paused', origin: 'automatic' }],
      'the stop pauses the active goal it knows of each sub-agent it interrupts, as an automatic change: not the idle one\'s, nor a goal already paused, nor one it never read');
    const order = requests().map((r, i) => [i, r]).filter(([, r]) => r.params && r.params.threadId === kid(1) && ['turn/interrupt', 'thread/goal/set'].includes(r.method)).map(([, r]) => r.method);
    eq(order, ['turn/interrupt', 'thread/goal/set'], 'and pauses it after interrupting the sub-agent, as Codex\'s panel does for a sub-agent');
    const saved = JSON.parse(fs.readFileSync(goalsFile, 'utf8'));
    eq([1, 2, 3, 5, 6].map((k) => saved[kid(k)].status), ['paused', 'active', 'paused', 'paused', 'active'], 'Codex keeps those goals paused, so it starts no turn toward them');
    eq(requests().some((r) => r.method === 'turn/interrupt' && r.params.threadId === kid(6)), true, 'the sub-agent whose goal it never read is interrupted all the same');
    conv.dispose();
  } catch (e) {
    bad(`the stop run failed: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* ── the answers of a conversation opened again ── */
  {
    const { historyEvents } = require(path.join(dir, 'mapper.js'));
    const rollout = path.join(tmp('codex-gap9-asks'), 'rollout.jsonl');
    const at = (s) => `2026-12-13T10:00:${String(s).padStart(2, '0')}.000Z`;
    const ask = (id, s, questions) => ({ timestamp: at(s), type: 'response_item', payload: { type: 'function_call', name: 'request_user_input', call_id: id,
      arguments: JSON.stringify({ questions }), internal_chat_message_metadata_passthrough: { turn_id: 'turn-q' } } });
    const answered = (id, s, answers) => ({ timestamp: at(s), type: 'response_item', payload: { type: 'function_call_output', call_id: id, output: JSON.stringify({ answers }) } });
    const done = (id, s) => ({ timestamp: at(s), type: 'event_msg', payload: { type: 'item_completed', turn_id: 'turn-q', item: { type: 'X', id } } });
    const color = { id: 'color', header: 'Color', question: 'Which color should the chart use?', options: [{ label: 'Blue', description: 'Calm' }, { label: 'Red', description: 'Loud' }] };
    const title = { id: 'title', header: 'Title', question: 'What title should it have?', options: [{ label: 'Totals', description: 'Short' }, { label: 'October totals', description: 'Long' }], isOther: false };
    fs.writeFileSync(rollout, [
      { timestamp: at(0), type: 'session_meta', payload: { id: 'th-asks' } },
      { timestamp: at(0), type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-q' } },
      done('u1', 1),
      ask('ask1', 2, [color, title]), answered('ask1', 3, { color: { answers: ['Blue'] } }),
      { timestamp: at(4), type: 'response_item', payload: { type: 'message', id: 'a1', role: 'assistant', content: [] } }, done('a1', 4),
      ask('ask2', 5, [color]), answered('ask2', 6, {}),
      ask('ask3', 7, [color, title]), answered('ask3', 8, { color: { answers: ['Teal'] }, title: { answers: ['Totals', 'Short one'] } }),
      ask('ask4', 9, [color]),
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
    const thread = { id: 'th-asks', cwd: '/w', path: rollout, turns: [{ id: 'turn-q', status: 'completed', startedAt: 1797000000, completedAt: 1797000010, items: [
      { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Make the chart.' }] },
      { type: 'agentMessage', id: 'a1', text: 'Asking once more.' },
    ] }] };
    const evs = historyEvents(thread);
    eq(evs.filter((e) => ['userMessage', 'text', 'question'].includes(e.type)).map((e) => (e.type === 'question' ? `question ${e.requestId}` : e.type)),
      ['userMessage', 'question ask:turn-q:ask1', 'text', 'question ask:turn-q:ask2', 'question ask:turn-q:ask3', 'question ask:turn-q:ask4'],
      'a conversation opened again has each of the model\'s questions where it came, as Codex\'s panel keeps it');
    const qs = evs.filter((e) => e.type === 'question');
    eq(qs.map((e) => [e.settled, e.answer]), [['accept', { color: 'Blue' }], ['cancel', {}], ['accept', { color_custom: 'Teal', title: 'Totals, Short one' }], ['accept', {}]],
      'settled with the answers Codex gave the model, several joined with commas as Codex\'s panel writes them, and text that matches no option in the box for the user\'s own answer; questions given an empty answer are cancelled');
    eq(qs.map((e) => e.blocking === false), [false, true, false, false], 'and the cancelled ones were not blocking, so the page says Codex went on without the answer');
    eq(qs[0] ? [Object.keys(qs[0].schema.properties), qs[0].message] : null, [['color', 'title', 'color_custom'], 'Which color should the chart use?\nWhat title should it have?'],
      'in the form the live question had: an answer of the user\'s own unless the model said none');
    const page = vm.reduceAll(evs, vm.initialState(), 20).items.filter((it) => it.kind === 'question').map((it) => [it.decision, it.answer || null]);
    eq(page, [['answered', { color: 'Blue' }], ['dismissed', {}], ['answered', { color_custom: 'Teal', title: 'Totals, Short one' }], ['answered', {}]],
      'and the page has them answered, with their answers, or dismissed');
  }

  /* Answered live, the answer goes with the question's settling, which a tab opened again in the same window draws from. */
  {
    const { createEngine } = require(path.join(dir, 'index.js'));
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: {} }], env: process.env });
    try {
      const conv = await engine.createSession('/w', {});
      const evs = [];
      conv.on((ev) => { evs.push(ev); if (ev.type === 'question') conv.respondQuestion(ev.requestId, { action: 'accept', content: { color: 'blue' } }); });
      await within(conv.send('ask'));
      const settled = evs.find((e) => e.type === 'questionSettled');
      eq(settled && [settled.action, settled.answer], ['accept', { color: 'blue' }], 'the question\'s settling carries the answer Codex was given');
      const row = vm.reduceAll(evs.filter((e) => ['turnStart', 'question', 'questionSettled', 'turnEnd'].includes(e.type)), vm.initialState(), 9).items.find((it) => it.kind === 'question');
      eq(row && [row.decision, row.answer], ['answered', { color: 'blue' }], 'and the question\'s row keeps it, drawn again from the events');
      conv.dispose();
    } catch (e) {
      bad(`the live answer run failed: ${(e && e.stack) || e}`);
    } finally {
      await engine.dispose();
    }
  }

  /* ── Codex's warnings about a conversation ── */
  {
    const native = require(path.join(dir, 'native.js'));
    const tracker = native.createTracker();
    const said = [
      ...tracker.notice('warning', { threadId: 'th', turnId: 't1', message: 'Under-development features enabled: default_mode_request_user_input. Under-development features are incomplete and may behave unpredictably. To suppress this warning, set `suppress_unstable_features_warning = true` in /home/u/.codex/config.toml.' }, 1) || [],
      ...tracker.notice('warning', { threadId: 'th', turnId: 't1', message: 'Another warning.' }, 2) || [],
    ];
    eq(said, [], 'Codex\'s warning about under-development features turned on gives no row, nor does any other warning about the conversation, as Codex\'s page draws none');
  }

  /* ── an MCP server that wants a new sign-in ── */
  const reauth = require(path.join(dir, 'mcp-reauth.js'));
  const features = require(path.join(dir, 'features.js'));
  eq([features.includes(reauth), features.includes(require(path.join(dir, 'sign-in.js')))], [true, true], 'both are parts of the engine');
  /* A stand-in app-server: config/read's desktop setting, and the list of MCP servers. */
  const handle = ({ gate = true, list = [] } = {}) => {
    const sent = [];
    const h = { sent, gate, list, request: async (method, params) => {
      sent.push([method, params]);
      if (method === 'config/read') return { config: h.gate ? { desktop: { mcp_startup_authentication: true } } : { desktop: { other: 1 } } };
      if (method === 'mcpServerStatus/list') return { data: h.list.map((x) => ({ name: x[0], authStatus: x[1], serverInfo: x[2] || null })), nextCursor: null };
      if (method === 'mcpServer/oauth/login') {
        if (params.name === 'docs') throw new Error("failed to login to MCP server 'docs': Metadata error: OAuth metadata discovery failed");
        if (params.name === 'stdio') throw new Error('OAuth login is only supported for streamable HTTP servers.');
        return { authorizationUrl: 'http://127.0.0.1:47311/authorize?x=1', loginId: 'm1' };
      }
      throw new Error(`no ${method}`);
    } };
    return h;
  };
  const partWith = (h) => {
    const p = reauth.create({ log: () => {}, server: async () => h, open: new Map([['cv', { _channel: 'Codex' }]]), pick: () => ({ name: 'Codex' }) });
    const changes = [];
    p.engine.onDidChangeMcpReauth((c) => changes.push(c));
    return { p, changes };
  };
  const failure = (name, extra = {}) => ({ name, status: 'failed', error: 'expired', failureReason: 'reauthenticationRequired', threadId: null, ...extra });
  /* Codex's list is read a moment after Codex says how a server started. */
  const quiet = () => wait(300);
  {
    const h = handle({ list: [['secure', 'notLoggedIn'], ['docs', 'unknown'], ['work_plan', 'unsupported', { name: 'wp' }]] });
    const { p, changes } = partWith(h);
    eq(p.engine.mcpReauthPrompts({ sessionId: 'cv', list: true }), [], 'nothing before Codex\'s list is read');
    await quiet();
    eq([p.engine.mcpReauthPrompts({ sessionId: 'cv' }).map((x) => x.server), changes.length], [['secure'], 1], 'a server Codex lists as not signed in wants a sign-in, as Codex\'s page prompts for it');
    const lists = () => h.sent.filter((x) => x[0] === 'mcpServerStatus/list').length;
    const before = lists();
    p.engine.mcpReauthPrompts({ sessionId: 'cv', list: true });
    p.engine.mcpReauthPrompts({ sessionId: 'cv' });
    eq(lists(), before, 'the list is read at most once a while for pages, and not for a page reading the prompts again');
    p.onNotification('mcpServer/startupStatus/updated', failure('docs', { threadId: 't9' }), 'Codex');
    await quiet();
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }).map(({ channel, server, threadId, listed, at }) => ({ channel, server, threadId, listed, at: typeof at })),
      [{ channel: 'Codex', server: 'secure', threadId: '', listed: true, at: 'number' }, { channel: 'Codex', server: 'docs', threadId: 't9', listed: false, at: 'number' }],
      'one whose sign-in Codex says expired wants it too, with the conversation Codex named');
    p.onNotification('mcpServer/startupStatus/updated', failure('tracker'), 'Codex');
    await quiet();
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }).map((x) => x.server), ['secure', 'docs', 'tracker'], 'Codex saying so is enough, as on Codex\'s page, whether or not a list has the server');
    p.onNotification('mcpServer/startupStatus/updated', { name: 'docs', status: 'failed', error: 'boom', failureReason: null }, 'Codex');
    p.onNotification('mcpServer/oauthLogin/completed', { name: 'secure', success: false, error: 'access_denied' }, 'Codex');
    eq(changes.pop(), { channel: 'Codex', failed: 'secure' }, 'a sign-in that did not finish is said');
    p.onNotification('mcpServer/oauthLogin/completed', { name: 'secure', success: true }, 'Codex');
    eq([changes.pop(), p.engine.mcpReauthPrompts({ channel: 'Codex' }).map((x) => x.server)], [{ channel: 'Codex', done: 'secure' }, ['docs', 'tracker']], 'one that finished lets the server go');
    await quiet();
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }).map((x) => x.server), ['docs', 'tracker', 'secure'],
      'a list read after that still saying the server is not signed in wants its sign-in again, as Codex\'s page prompts again then');
    p.onNotification('mcpServer/startupStatus/updated', { name: 'docs', status: 'ready' }, 'Codex');
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }).map((x) => x.server), ['tracker', 'secure'], 'and a server that started lets it go');
    await quiet();
    h.list = h.list.filter((x) => x[0] !== 'secure');
    p.onNotification('mcpServer/startupStatus/updated', { name: 'other', status: 'starting' }, 'Codex');
    await quiet();
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }).map((x) => x.server), ['tracker'], 'one only a list said wants a sign-in is let go once a whole list no longer has it');
    p.onNotification('mcpServer/startupStatus/updated', failure('docs', { threadId: 't9' }), 'Codex');
    await quiet();
    let refused = '';
    try { await p.engine.mcpReconnect({ sessionId: 'cv', server: 'docs' }); } catch (e) { refused = e.message; }
    eq([refused, h.sent.filter((x) => x[0] === 'mcpServer/oauth/login').pop()[1]], ['Couldn’t connect to MCP server “docs”. Try again.', { name: 'docs', threadId: 't9' }],
      'Reconnect asks Codex to sign in to the server for the conversation Codex named, and says in Codex\'s page\'s words when it cannot');
    try { await p.engine.mcpReconnect({ channel: 'Codex', server: 'stdio' }); } catch (e) { refused = e.message; }
    eq(refused, 'Can’t reconnect to MCP server “stdio”. Sign-in requires Streamable HTTP.', 'a server not reached over HTTP');
    eq(await p.engine.mcpReconnect({ channel: 'Codex', server: 'secure' }), { url: 'http://127.0.0.1:47311/authorize?x=1' }, 'and gives the sign-in\'s page to open');
    p.dispose();
  }
  {
    const h = handle({ gate: false, list: [['secure', 'notLoggedIn']] });
    const { p } = partWith(h);
    p.engine.mcpReauthPrompts({ channel: 'Codex', list: true });
    p.onNotification('mcpServer/startupStatus/updated', failure('secure'), 'Codex');
    await quiet();
    eq(p.engine.mcpReauthPrompts({ channel: 'Codex' }), [], 'with the desktop setting off, as it is unless set, nothing is prompted for');
    eq([reauth.startupAuthOn({ config: { desktop: { mcp_startup_authentication: 'true' } } }), reauth.startupAuthOn({ config: {} })], [false, false], 'only a true turns it on');
  }

  /* ── signing Codex in from its page ── */
  {
    const asked = [];
    const s = { request: async (method, params) => {
      asked.push([method, params]);
      if (method === 'account/read') return { account: null, requiresOpenaiAuth: true };
      if (method === 'account/login/start' && params.type === 'chatgpt') return { type: 'chatgpt', loginId: 'l1', authUrl: 'https://auth.openai.com/oauth/authorize?x=1' };
      if (method === 'account/login/start' && params.type === 'chatgptDeviceCode') return { type: 'chatgptDeviceCode', loginId: 'l2', userCode: 'ABCD-1234', verificationUrl: 'https://auth.openai.com/codex/device' };
      if (method === 'account/login/start' && params.type === 'apiKey') return { type: 'apiKey' };
      if (method === 'account/login/cancel') return { status: 'canceled' };
      throw new Error(`no ${method}`);
    } };
    const p = require(path.join(dir, 'sign-in.js')).create({ log: () => {}, server: async () => s, open: new Map(), pick: () => ({ name: 'Codex' }) });
    eq(await p.engine.signInState({}), { needed: true, channel: 'Codex' }, 'no account, and a provider that takes an OpenAI sign-in: Codex wants one');
    eq([await p.engine.signInStart({ how: 'chatgpt' }), await p.engine.signInStart({ how: 'deviceCode' })],
      [{ loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' }, { loginId: 'l2', url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' }],
      'a ChatGPT sign-in and a device code one are Codex\'s own (account/login/start)');
    eq([await p.engine.signInCancel({ loginId: 'l1' }), await p.engine.signInApiKey({ apiKey: ' sk-made-up ' })], [true, {}], 'cancelled, and an API key given to Codex');
    eq(asked.filter((a) => a[0] !== 'account/read').map((a) => a[1]), [{ type: 'chatgpt' }, { type: 'chatgptDeviceCode' }, { loginId: 'l1' }, { type: 'apiKey', apiKey: 'sk-made-up' }],
      'each with what Codex takes: the key with no blanks around it');
    const ends = [];
    p.engine.onDidChangeSignIn((c) => ends.push(c));
    p.onNotification('account/login/completed', { loginId: 'l1', success: true, error: null }, 'Codex');
    eq(ends, [{ channel: 'Codex', loginId: 'l1', success: true, error: '' }], 'and Codex saying a sign-in ended is told');
    let refused = '';
    try { await p.engine.signInStart({ how: 'magic' }); } catch (e) { refused = e.message; }
    eq(refused, 'Codex signs in with ChatGPT, a device code or an API key.', 'no other way');
  }
};
