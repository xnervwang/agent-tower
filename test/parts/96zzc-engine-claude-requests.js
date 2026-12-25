// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation puts to the user besides a message, as Claude Code's own panel puts it
 * (src/engines/claude/mapper.js, program-dialogs.js, extras.js, conversation.js and launch.js): the fields and questions
 * of a permission request by its tool, the place a grant is kept in, the turns an outside event begins, a message from
 * another session the program holds for review and its answers, the Session paused and MCP form cards and the waits they
 * make, an MCP server turned off or connected again, the question asked when Bypass permissions is chosen after the
 * program started in auto mode in its place, the permission modes offered, a background subagent's prompt still
 * waiting once the turn is over, and plan mode kept after a plan is turned down. The messages are shaped like those of Claude Code 2.1.346 run with stream-json, with made-up ids; the program is
 * a stand-in in this process (scripted() below).
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c';

/*
 * A spawn that starts a stand-in program in this process: `script(api)` runs once per start, api.next(pred) resolves
 * with the next line the conversation writes that `pred` accepts, api.out(msg) writes one to it. `answers` gives the
 * response to a control request by its subtype (a function of the request, or a value); the others are answered with
 * success.
 */
function scripted(script, answers = {}) {
  const starts = [];
  const spawn = (command, args, o = {}) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, env: o.env || {}, seen,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub) {
          const a = answers[sub];
          const r = typeof a === 'function' ? a(m.request) : a !== undefined ? a
            : sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }], current_permission_mode: 'default' }
              : sub === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          api.out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, ok, tmp, wait, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const T0 = Date.parse('2026-12-10T09:00:00.000Z');
  const reply = (api, id) => withTimeout(api.next((m) => m.type === 'control_response' && m.response.request_id === id), 3000, `the answer to ${id}`);
  const asked = (api, subtype) => withTimeout(api.next((m) => m.type === 'control_request' && m.request.subtype === subtype), 3000, `the ${subtype} request`);
  const until = async (fn, what, ms = 3000) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error(`${what} timed out`); await wait(10); } };
  /* An engine whose conversations run the stand-in program with `answers`, with the window's settings `settings`. */
  const engineWith = (answers, settings = {}) => {
    const config = tmp('requests-config');
    const fake = scripted(async () => {}, answers);
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp('requests-store'), log: () => {},
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, claudeSettings: () => ({ ...settings }) });
    return { engine, fake, config };
  };
  /* A started conversation of `engine` in a new folder, its events and its program. */
  const started = async ({ engine, fake }) => {
    const c = await engine.createSession(tmp('requests-work'), {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.start(), 5000, 'the start');
    return { c, evs, api: fake.starts[fake.starts.length - 1] };
  };
  const init = (api, mode = 'default') => api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: mode, tools: [], cwd: '/w' });
  /* One turn of message `text`, as the program runs it. */
  const turn = async (api, c, text, mode = 'default') => {
    const sending = c.send(text);
    const user = await withTimeout(api.next((m) => m.type === 'user'), 3000, 'the message');
    init(api, mode);
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    await withTimeout(sending, 3000, 'the turn');
  };

  /* ---------- a permission request's fields and question, by its tool ---------- */
  {
    const r = (tool_name, input, extra = {}) => M.permissionOf({ tool_name, input, ...extra });
    const fetch = r('WebFetch', { url: 'https://example.com/a', prompt: 'Summarize it' });
    eq([fetch.kind, fetch.question, fetch.url, fetch.detail], ['other', 'Allow fetching this URL?', 'https://example.com/a', 'https://example.com/a'],
      'a page to fetch is asked about as Claude Code\'s panel asks, with its address and not the call\'s whole input');
    const search = r('WebSearch', { query: 'node streams', allowed_domains: ['nodejs.org', 'developer.mozilla.org'], blocked_domains: 'example.com' });
    eq([search.question, search.questionClassic, search.query, search.allowedDomains, search.blockedDomains, search.detail],
      ['Allow this web search?', 'Allow searching for this query?', 'node streams', ['nodejs.org', 'developer.mozilla.org'], ['example.com'], 'node streams\nOnly on nodejs.org, developer.mozilla.org · Not on example.com'],
      'a web search has its query and the sites it is limited to, in the words of both of the panel\'s looks');
    const host = r('SandboxNetworkAccess', { host: 'registry.npmjs.org' });
    eq([host.question, host.host, host.detail], ['Allow network connection to this host?', 'registry.npmjs.org', 'registry.npmjs.org'], 'a connection out of the sandbox names its host');
    const outside = r('Bash', { command: 'curl -s https://x.example', dangerouslyDisableSandbox: true });
    const noSandbox = r('Bash', { command: 'curl -s https://x.example', dangerouslyDisableSandbox: true }, { no_sandbox: true });
    const plain = r('Bash', { command: 'ls' });
    eq([outside.kind, outside.outsideSandbox, outside.question, noSandbox.outsideSandbox, noSandbox.question, plain.outsideSandbox, plain.question],
      ['command', true, 'Run outside sandbox?', undefined, undefined, undefined, undefined],
      'a command asked to run outside the sandbox says so, unless the session runs none in it; any other command is asked about as before');
    const enter = r('EnterPlanMode', {});
    eq([enter.kind, enter.summary, enter.question, 'detail' in enter], ['other', 'Enter plan mode', 'Enter plan mode?', false], 'entering plan mode is asked in words, with no input shown');
    eq([r('CronCreate', { cron: '0 9 * * *', prompt: 'x', recurring: false }).question, r('CronCreate', { cron: '0 9 * * *', prompt: 'x' }).question, r('Monitor', { command: 'tail -f a.log' }).question,
      r('ExitWorktree', { action: 'keep' }).question, r('RemoteTrigger', { action: 'run' }).question, r('mcp__fs__read', { path: '/a' }).question, r('mcp__fs__read', { path: '/a' }).detail, 'detail' in r('mcp__fs__list', {})],
    ['Schedule this prompt?', 'Schedule this prompt to repeat?', 'Run and monitor this command?', 'Leave this worktree?', 'Run this cloud scheduled task?', undefined, '{"path":"/a"}', false],
    'the other tools the panel names in words get its question; a tool it names by its name keeps its input, and an empty input is not shown');
  }

  /* ---------- the place a grant is kept in ---------- */
  {
    const sugg = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test *' }], behavior: 'allow', destination: 'localSettings' }];
    const req = M.permissionOf({ tool_name: 'Bash', input: { command: 'npm test' }, permission_suggestions: sugg });
    eq(req.places.map((p) => [p.destination, p.label, p.hint]), [
      ['localSettings', 'Bash(npm test *) for this project (just you)', 'Saves to .claude/settings.local.json (gitignored)'],
      ['userSettings', 'Bash(npm test *) for all projects', 'Saves to ~/.claude/settings.json'],
      ['projectSettings', 'Bash(npm test *) for this project (shared)', 'Saves to .claude/settings.json (shared with team)'],
      ['session', 'Bash(npm test *) for this session', 'Only for this session (not saved)']],
    'a grant of rules says what it would be in each place the panel goes through with the arrow keys, in its order');
    const mixed = [...sugg, { type: 'addDirectories', directories: ['/x'], destination: 'localSettings' }];
    eq([M.grantOf(mixed, 'session').map((s) => s.destination), M.grantOf([{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }], 'userSettings')[0].destination,
      M.grantOf(sugg, 'cliArg')[0].destination, M.allowSessionOf(mixed, 'userSettings').label],
    [['session', 'session'], 'session', 'localSettings', 'Bash(npm test *) for all projects, and lasting access to /x'],
    'a place chosen moves every rule and folder there, a switch of mode keeps its own, and a place a page cannot choose is not taken');
    eq(M.permissionOf({ tool_name: 'Edit', input: { file_path: '/w/a', old_string: 'a', new_string: 'b' }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }).places,
      undefined, 'a grant that only switches the mode has no place to choose');
  }

  /* ---------- the turn an outside event begins ---------- */
  {
    eq(['task-notification', 'channel'].flatMap((kind) => [{ kind }, { kind, subkind: 'check_in' }, { kind, source: 'webhook' }]).map((origin) => M.syntheticOrigin({ origin })),
      ['task-notification', 'event', 'event', 'event', 'event', 'event'],
      'a task notification with a subkind or a source, and a channel\'s message, are an outside event and not a task\'s end');
    const m = M.createMapper({ now: () => T0, durable: () => [], claudeDir: () => '', newTurnId: () => 'own-1' });
    const evs = m.feed({ type: 'user', message: { role: 'user', content: '<task-notification>\n<summary>Check in on the build</summary>\n</task-notification>' }, isReplay: true, isSynthetic: true,
      origin: { kind: 'task-notification', subkind: 'check_in' }, uuid: 'u-ev1', session_id: SID });
    eq(evs.map((e) => [e.type, e.origin, e.unsolicited === true, e.synthetic === true]), [['turnStart', 'event', true, false], ['userMessage', 'event', false, true]],
      'a periodic check-in begins a turn of its own whose origin is event, so that its end is not told as a background task\'s');
    const m2 = M.createMapper({ now: () => T0, durable: () => [], claudeDir: () => '', newTurnId: () => 'own-2' });
    const evs2 = m2.feed({ type: 'user', message: { role: 'user', content: 'The deploy finished.' }, isReplay: true, origin: { kind: 'channel', server: 'ci' }, uuid: 'u-ev2', session_id: SID });
    eq(evs2.map((e) => [e.type, e.origin, e.synthetic === true]), [['turnStart', 'event', false], ['userMessage', 'event', true]], 'so does a channel\'s message, which is not the user\'s');
  }

  /* ---------- a message from another session held for review ---------- */
  {
    const m = M.createMapper({ now: () => T0, durable: () => [], claudeDir: () => '' });
    const hold = (fields) => ({ type: 'system', subtype: 'peer_message_hold', hold_id: 'h1', message_uuid: 'mu1', from: 'session "build"', from_name: '@builder', session_id: SID, ...fields });
    const evs = m.feed(hold({ state: 'held', cause: 'explicit-setting', can_deliver: true, preview: { text: 'Please run the tests', is_whole: true, total_chars: 20 }, always_scope: 'mine', session_class: 'prompting', verified_pid: 4242 }));
    const card = evs.find((e) => e.type === 'heldMessage');
    eq(card && [card.holdId, card.state, card.sender, card.canDeliver, card.preview, card.alwaysScope, card.sessionClass, card.verifiedPid, card.cause],
      ['h1', 'held', 'session "build" (calls itself @builder)', true, { text: 'Please run the tests', isWhole: true, totalChars: 20 }, 'mine', 'prompting', 4242, 'explicit-setting'],
      'a held message the user can deliver is a heldMessage event with its sender, its text and what an always answer covers');
    const lines = (msgs) => msgs.flatMap((x) => m.feed(x)).filter((e) => e.type === 'other').map((e) => e.title);
    eq([evs.find((e) => e.type === 'other').title, ...lines([hold({ state: 'held', cause: 'explicit-setting' }), hold({ state: 'released' }), hold({ state: 'released' }),
      hold({ state: 'dropped', message_uuid: 'mu2', outcome: 'denied' }), hold({ state: 'held', message_uuid: 'mu3', cause: 'mode-unknown' })])], [
      'Held a message from session "build" (calls itself @builder) for your review.',
      'Still holding the message from session "build" (calls itself @builder). Your "crossSessionInbound" setting is "hold", so Claude hasn\'t seen it.',
      'Released the held message from session "build" (calls itself @builder) to Claude.',
      'Dropped the held message from session "build" (calls itself @builder) without delivering it: you denied it.'],
    'each hold has the grey line Claude Code\'s panel shows: held for review or why, still held, released once, dropped and why; a hold of no known cause has none');
    eq(M.heldMessageOf(hold({ state: 'held', can_deliver: true }), T0).canDeliver, false, 'a held message without its text for a card cannot be delivered from one');
    const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
    const shown = JSON.stringify(VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items);
    eq(shown.includes('Held a message from session'), true, 'a chat page that knows no held message card still shows its line');
  }

  /* ---------- what program-dialogs.js words ---------- */
  {
    const models = [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: false }, { value: 'opus', resolvedModel: 'claude-opus-4-7', supportsAutoMode: true }];
    const sw = { pause_days: 7, offers_setup: false, introduces_setup: false, has_switched: true, asks_reason: true };
    const a = D.autoModeOf({ models, bypass_auto_switch: sw, current_permission_mode: 'auto' });
    eq([a.available, a.unavailable, a.bypassSwitch.pauseDays, a.bypassSwitch.hasSwitched, a.bypassSwitch.choices.map((x) => x.id)],
      ['model', 'Not available for the selected model', 7, true, ['plan', 'manual', 'stay', 'bypass_now', 'bypass_always']],
      'the offer to switch back to Bypass permissions comes with the panel\'s answers, auto mode left out where it cannot run');
    eq([D.autoModeOf({ models, bypass_auto_switch: sw }, { switchAnswered: true }).bypassSwitch, D.autoModeOf({ models, bypass_auto_switch: { ...sw, pause_days: -1 } }).bypassSwitch,
      D.autoModeOf({ models, bypass_auto_switch: sw }, { mode: 'bypassPermissions' }).bypassSwitch, D.autoModeOf({ models: [{ value: 'default', supportsAutoMode: false }] }).unavailable],
    [undefined, undefined, undefined, undefined], 'it is not asked once answered, for a malformed offer or in Bypass permissions, and no reason is given where no model runs auto mode');
    eq(D.autoModeOf({ models: [{ value: 'default', supportsAutoMode: true }], bypass_auto_switch: sw, current_permission_mode: 'default' }).bypassSwitch.choices.map((x) => x.label),
      ['Switch to auto mode', 'Switch to plan mode', 'Stay in manual mode', 'Use bypass permissions for 7 days', 'Always start in bypass permissions when your settings ask for it'],
      'the answers are worded as the panel words them');
    eq([D.switchedWords('bypass_now', { pauseDays: 0, from: 'auto', to: 'bypassPermissions', outcome: 'applied' }), D.switchedWords('bypass_always', { from: 'auto', to: 'bypassPermissions', outcome: 'applied' }),
      D.switchedWords('stay', { from: 'auto' }), D.switchedWords('plan', { from: 'auto', to: 'plan', outcome: 'refused' })],
    ['Switched to bypass permissions for this session', 'Switched to bypass permissions, now and whenever your settings ask for it', 'Stayed in auto mode', 'Stayed in auto mode · couldn\'t switch to plan mode'],
    'what the panel says once it was answered');
    const paused = D.dialogOf({ dialog_kind: 'refusal_fallback_prompt', payload: { originalModel: 'claude-opus-4-7', fallbackModel: 'claude-sonnet-4-6', apiRefusalCategory: 'cyber', retractedMessageUuids: ['m1', 'm1', 3] } }, 'r1',
      { models: [{ value: 'claude-sonnet-4-6', displayName: 'Sonnet 4.6' }] });
    eq(paused && [paused.kind, paused.title, paused.paragraphs, paused.helpUrl, paused.closable, paused.retractedMessageIds, paused.choices], ['sessionPaused', 'Session paused',
      ['Opus 4.7\'s safeguards flagged this message. Our intentionally broad safeguards allow us to deliver more capabilities faster, but can sometimes flag legitimate coding and cybersecurity tasks.'],
      'https://support.claude.com/en/articles/8106465', true, ['m1'], [{ id: 'retry_fallback', label: 'Switch to Sonnet 4.6' }, { id: 'edit_prompt', label: 'Edit prompt and retry with Opus 4.7', declines: true }]],
    'a paused session is a card with the panel\'s words, its link and its two answers');
    eq([D.dialogOf({ dialog_kind: 'refusal_fallback_prompt', payload: { originalModel: 'x' } }, 'r2'), D.dialogOf({ dialog_kind: 'refusal_fallback_prompt',
      payload: { originalModel: 'claude-opus-4-7', fallbackModel: 'claude-sonnet-4-6', servedNotice: { text: '{model} paused this {chat}.' } } }, 'r3').paragraphs[0]],
    [null, 'Opus 4.7\'s safeguards flagged this message. This sometimes happens with safe, normal conversations.'], 'without its two models there is no card, and the program\'s own words are taken only when plain');
    const form = D.mcpFormOf({ mcp_server_name: 'issues', message: 'Which board?', mode: 'form', requested_schema: { properties: { board: { type: 'string', enum: ['a', 'b'] } }, required: ['board'] } }, 'e1');
    const link = D.mcpFormOf({ mcp_server_name: 'issues', message: 'Sign in', mode: 'url', url: 'https://auth.example.com/login?x=1' }, 'e2');
    eq([form.kind, form.title, form.schema.required, form.choices.map((x) => x.id), link.title, link.link, link.choices.map((x) => x.id),
      D.mcpFormOf({ mcp_server_name: 'issues', mode: 'url', url: 'https://claude.ai/login' }, 'e3').unsafe, D.mcpFormOf({ mcp_server_name: 'issues', mode: 'url', url: 'javascript:alert(1)' }, 'e4').unsafe],
    ['mcpForm', 'MCP server “issues” asks for your input', ['board'], ['accept', 'decline'], 'MCP server “issues” asks you to open a link', 'https://auth.example.com/login?x=1', ['open', 'accept', 'decline'], true, true],
    'an MCP server\'s request for input is a form card or a link card; a link to Claude\'s own pages or not to a web page is not put to the user');
    eq([D.formContentOf({ a: 'x', b: 2, c: true, d: ['y'] }), D.formContentOf({ a: { nested: 1 } }), D.formContentOf(null)], [{ a: 'x', b: 2, c: true, d: ['y'] }, null, null],
      'a form\'s content is taken only as the program takes it back');
    const held = new Map([['h1', { cause: 'explicit-setting', always_scope: 'mine' }], ['h2', { cause: 'repo-setting', always_scope: 'any' }], ['h3', { cause: undefined, always_scope: 'any' }]]);
    eq([D.alwaysTargets(held, { choice: 'always-in-session', scope: 'any' }), D.alwaysTargets(held, { choice: 'always-on-computer' })], [['h1', 'h2', 'h3'], ['h1']],
      'an always answer delivers the held messages it covers as Claude Code\'s panel counts them');
    const conf = D.heldConfirmations({ choice: 'always-on-computer' }, 2);
    eq([conf.map((x) => x.title), conf[0].detail.split('\n\n')[0], D.heldConfirmations({ choice: 'always-in-session', scope: 'mine', sessionClass: 'bypass' }, 1)[0].detail.split('\n\n')[0]],
      [['Always deliver in every session on this computer?', 'Save this choice for every session?'], 'Turning this on delivers 2 held messages now. It also delivers messages held in your other open sessions.',
        'Messages from any program running as you on this computer will reach Claude without your review, and this session runs commands without asking. A session that has read something malicious could pass instructions on.'],
      'always deliver on this computer is confirmed twice, in the panel\'s words');
    const cfgDir = tmp('requests-inbound');
    fs.writeFileSync(path.join(cfgDir, 'settings.json'), JSON.stringify({ model: 'x' }));
    D.writeInboundAccept(cfgDir);
    const kept = JSON.parse(fs.readFileSync(path.join(cfgDir, 'settings.json'), 'utf8'));
    fs.writeFileSync(path.join(cfgDir, 'settings.json'), JSON.stringify({ crossSessionInbound: 'hold' }));
    let refused = '';
    try { D.writeInboundAccept(cfgDir); } catch (e) { refused = e.message; }
    eq([kept, refused], [{ model: 'x', crossSessionInbound: 'accept' }, 'crossSessionInbound is already set'], 'Always deliver in every session sets crossSessionInbound to accept, but not over another value');
    eq([L.MODES.includes('dontAsk'), L.argsFor({ permissionMode: 'dontAsk' }).slice(-3, -1)], [true, ['--permission-mode', 'dontAsk']], 'Don\'t ask is a mode the program is started and run in');
  }

  /* ---------- a conversation: grants, dialogs, MCP, held messages ---------- */
  {
    const decided = [];
    const setup = engineWith({
      mcp_status: { mcpServers: [{ name: 'fs', status: 'connected' }] },
      decide_held_peer_message: (req) => (decided.push(req), { outcome: 'delivered', always_deliver: { session: req.always ? { scope: req.always.scope, paused: false, session_id: SID } : null } }),
      set_peer_delivery: (req) => ('session' in req && req.session === null ? { always_deliver: { session: null } } : { always_deliver: { session: null } }),
    });
    const { engine } = setup;
    eq([await engine.setUserDialogs(['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form']), await engine.showHeldMessages(true)],
      [['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form'], true], 'a window names the dialogs it draws and that it shows held messages');
    const { c, evs, api } = await started(setup);
    const initReq = api.seen.find((m) => m.type === 'control_request' && m.request.subtype === 'initialize');
    eq(initReq && initReq.request.supportedDialogKinds, ['auto_mode_server_fallback', 'refusal_fallback_prompt'], 'the program is told the dialog kinds of its own, not the engine\'s MCP form');
    const told = await asked(api, 'set_peer_delivery');
    eq(told.request, { subtype: 'set_peer_delivery', shows_held_messages: true }, 'and once it has the initialize request, that a page shows the messages it holds');
    await turn(api, c, 'hello');

    /* A grant kept where the page chose. */
    api.out({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' }, tool_use_id: 'tu-1',
      permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test *' }], behavior: 'allow', destination: 'localSettings' }] } });
    await until(() => evs.some((e) => e.type === 'permission'), 'the permission');
    eq(c.respondPermission('p1', 'allowSession', { destination: 'userSettings' }), true, 'the grant is answered');
    const granted = await reply(api, 'p1');
    eq(granted.response.response.updatedPermissions.map((p) => [p.type, p.destination]), [['addRules', 'userSettings']], 'and kept in the place the page chose');

    /* auto mode's dialog makes the conversation wait for a choice. */
    api.out({ type: 'control_request', request_id: 'd1', request: { subtype: 'request_user_dialog', dialog_kind: 'auto_mode_server_fallback', payload: { title: 'Auto mode', paragraphs: ['Billed.'] } } });
    await until(() => evs.some((e) => e.type === 'dialog' && e.requestId === 'd1'), 'the dialog');
    const during = [c.status, c.waitingKind];
    c.respondDialog('d1', 'continue');
    await reply(api, 'd1');
    eq([during, [c.status, c.waitingKind]], [['waiting', 'choice'], ['idle', '']], 'while the dialog is open the conversation waits for the user to choose, and not once it is answered');
    const row = (await engine.listSessions()).find((s) => s.id === c.id);
    api.out({ type: 'control_request', request_id: 'd2', request: { subtype: 'request_user_dialog', dialog_kind: 'refusal_fallback_prompt',
      payload: { originalModel: 'claude-opus-4-7', fallbackModel: 'claude-sonnet-4-6', retractedMessageUuids: ['m1'] } } });
    await until(() => evs.some((e) => e.type === 'dialog' && e.requestId === 'd2'), 'the paused card');
    const rows = await engine.listSessions();
    const waitingRow = rows.find((s) => s.id === c.id);
    eq([!!row, waitingRow && waitingRow.waitingFor], [true, { kind: 'choice', tool: '' }], 'the conversation\'s row says it waits for a choice');
    eq([c.respondDialog('d2', 'open'), c.respondDialog('d2', '')], [false, true], 'the Session paused card is closed with no choice');
    eq((await reply(api, 'd2')).response.response, { behavior: 'cancelled' }, 'which the program hears as cancelled');

    /* An MCP server's form and link. */
    api.out({ type: 'control_request', request_id: 'e1', request: { subtype: 'elicitation', mcp_server_name: 'issues', message: 'Which board?', mode: 'form',
      requested_schema: { properties: { board: { type: 'string' }, count: { type: 'integer' } }, required: ['board'] } } });
    await until(() => evs.some((e) => e.type === 'dialog' && e.requestId === 'e1'), 'the MCP form');
    eq([c.waitingKind, c.respondDialog('e1', 'accept', { board: 'core', count: 3 })], ['choice', true], 'an MCP form waits for the user and is answered with its content');
    eq((await reply(api, 'e1')).response.response, { action: 'accept', content: { board: 'core', count: 3 } }, 'the program gets the form\'s content');
    api.out({ type: 'control_request', request_id: 'e2', request: { subtype: 'elicitation', mcp_server_name: 'issues', message: 'Sign in', mode: 'url', url: 'https://claude.ai/oauth/x' } });
    eq((await reply(api, 'e2')).response.response, { action: 'cancel' }, 'a link to Claude\'s own pages is cancelled');
    await until(() => evs.some((e) => e.type === 'other' && /may be unsafe/.test(e.title)), 'the line about it');
    ok('and a line says the MCP server\'s request was canceled');

    /* MCP servers turned off and connected again. */
    const toggled = c.mcpToggle('fs', false);
    const t = await asked(api, 'mcp_toggle');
    eq([t.request, (await toggled).mcpServers.map((s) => s.name)], [{ subtype: 'mcp_toggle', serverName: 'fs', enabled: false }, ['fs']], 'an MCP server is turned off through the program, and the servers are read again');
    const again = c.mcpReconnect('fs');
    eq((await asked(api, 'mcp_reconnect')).request, { subtype: 'mcp_reconnect', serverName: 'fs' }, 'and connected again');
    await again;
    eq(await c.mcpReconnect('nope').then(() => '', (e) => e.message), 'This session has no MCP server named nope.', 'a server the program does not list is refused');

    /* A message from another session held for review. */
    const hold = (fields) => ({ type: 'system', subtype: 'peer_message_hold', hold_id: 'h1', message_uuid: 'mu1', from: 'session "build"', session_id: SID, ...fields });
    api.out(hold({ state: 'held', cause: 'explicit-setting', can_deliver: true, preview: { text: 'Run the tests', is_whole: true, total_chars: 13 }, always_scope: 'mine', session_class: 'prompting' }));
    await until(() => c.waitingKind === 'heldMessage', 'the wait for the held message');
    eq([c.status, c.heldMessages().map((h) => [h.holdId, h.preview.text])], ['waiting', [['h1', 'Run the tests']]], 'the conversation waits for the user to review it, and its card is at hand for a page opened later');
    const ask = await c.answerHeldMessage('h1', 'always-in-session');
    eq([ask.result, ask.holds, ask.confirm.map((x) => x.title)], ['confirm', ['h1'], ['Always deliver in this session?']], 'always delivering in this session is confirmed first');
    const answer = await c.answerHeldMessage('h1', 'always-in-session', { confirmed: ask.holds });
    eq([answer.result, decided.pop()], ['answered', { subtype: 'decide_held_peer_message', hold_id: 'h1', decision: 'deliver', always: { scope: 'mine', made_in: 'prompting' } }],
      'then the program is told to deliver it and the ones it covers');
    eq([c.alwaysDeliver(), evs.filter((e) => e.type === 'alwaysDeliver').pop()], [{ scope: 'mine', paused: false }, { type: 'alwaysDeliver', scope: 'mine', paused: false }], 'and what is on for this session is said');
    api.out(hold({ state: 'released' }));
    await until(() => c.waitingKind !== 'heldMessage', 'the end of the wait');
    eq([c.status, c.heldMessages()], ['idle', []], 'once the program released it nothing waits');
    api.out(hold({ hold_id: 'h2', message_uuid: 'mu2', state: 'held', cause: 'explicit-setting', can_deliver: true, preview: { text: 'Again', is_whole: true, total_chars: 5 }, always_scope: 'any', session_class: 'prompting' }));
    await until(() => c.heldMessages().length === 1, 'the second hold');
    api.out(hold({ hold_id: 'h3', message_uuid: 'mu3', state: 'held', cause: 'explicit-setting', can_deliver: true, preview: { text: 'More', is_whole: true, total_chars: 4 }, always_scope: 'any', session_class: 'prompting' }));
    await until(() => c.heldMessages().length === 2, 'the third hold');
    const twice = await c.answerHeldMessage('h2', 'always-on-computer');
    eq([twice.confirm.length, twice.holds], [2, ['h2', 'h3']], 'always delivering on this computer is confirmed twice and delivers both');
    eq((await c.answerHeldMessage('h2', 'always-on-computer', { confirmed: ['h2'] })).result, 'more-held', 'one held while the user chose stops it');
    const saved = await c.answerHeldMessage('h2', 'always-on-computer', { confirmed: twice.holds });
    eq([saved.result, JSON.parse(fs.readFileSync(path.join(setup.config, 'settings.json'), 'utf8')).crossSessionInbound], ['setting-saved', 'accept'], 'and saves crossSessionInbound as accept');
    eq((await c.answerHeldMessage('nope', 'drop')).result, 'already-decided', 'a hold the program no longer keeps is already decided');
    await engine.dispose();
  }

  /* ---------- Bypass permissions after the program started in auto mode in its place ---------- */
  {
    const sw = { pause_days: 7, offers_setup: false, introduces_setup: false, has_switched: true, asks_reason: false };
    const setup = engineWith({ initialize: { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }], current_permission_mode: 'auto', bypass_auto_switch: sw } });
    const { c, evs, api } = await started(setup);
    await turn(api, c, 'hello', 'auto');
    await until(() => evs.some((e) => e.type === 'other' && e.title === D.SWITCHED_LINE), 'the line on starting in auto mode');
    ok('a program started in auto mode in place of Bypass permissions says how to switch back, as Claude Code\'s panel does');
    eq(c.autoMode().bypassSwitch.choices.map((x) => x.id), ['plan', 'manual', 'stay', 'bypass_now', 'bypass_always'], 'choosing Bypass permissions then asks the panel\'s question');
    const answered = c.answerBypassSwitch('bypass_now', { confirmed: true });
    const sent = await asked(api, 'set_permission_mode');
    const r = await answered;
    eq([sent.request, r], [{ subtype: 'set_permission_mode', mode: 'bypassPermissions', answers_bypass_switch_back: 'bypass_now' }, { outcome: 'applied', line: 'Switched to bypass permissions for 7 days' }],
      'switching back tells the program which answer, and says what it did');
    eq([c.autoMode().bypassSwitch, c.permissionMode()], [undefined, 'bypassPermissions'], 'and it is not asked again');
    eq(await c.answerBypassSwitch('bypass_now', { confirmed: true }).then(() => '', (e) => /Not an answer/.test(e.message)), true, 'a question no longer open is not answered');
    await setup.engine.dispose();
  }

  /* ---------- the permission modes offered ---------- */
  {
    const setup = engineWith({ initialize: { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: false }, { value: 'opus', resolvedModel: 'claude-opus-4-7', supportsAutoMode: true }],
      current_permission_mode: 'default' } });
    const { c, api } = await started(setup);
    const mode = () => c.options().find((o) => o.id === 'mode');
    eq([mode().values.map((v) => v.value), mode().unavailable], [['default', 'acceptEdits', 'plan', 'bypassPermissions'], [{ value: 'auto', name: 'Auto mode', reason: 'Not available for the selected model' }]],
      'auto mode the model cannot run is not offered, nor reached with Shift+Tab, and the option says why');
    init(api, 'dontAsk');
    await until(() => mode().value === 'dontAsk', 'the mode the program runs in');
    eq([mode().values.map((v) => [v.value, v.name])[0], mode().values.length], [['dontAsk', 'Don’t ask'], 5], 'Don\'t ask, the program\'s mode, is offered first while the conversation is in it');
    eq(c.runsUnasked(), false, 'and it does not run tools without asking');
    await setup.engine.dispose();
  }

  /* ---------- a background subagent's prompt that comes before the turn's result ---------- */
  {
    const setup = engineWith({});
    const { c, api } = await started(setup);
    const asst = (content, parent = null) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${content[0].id || 'text'}`, role: 'assistant', content }, parent_tool_use_id: parent, session_id: SID });
    const sending = c.send('Go.');
    const user = await withTimeout(api.next((m) => m.type === 'user'), 3000, 'the message');
    init(api);
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out(asst([{ type: 'tool_use', id: 'tu-ag', name: 'Agent', input: { description: 'asker', prompt: 'Run touch', subagent_type: 'general-purpose', run_in_background: true } }]));
    api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-ag', content: 'Async agent launched successfully.' }] }, parent_tool_use_id: null, session_id: SID });
    api.out(asst([{ type: 'tool_use', id: 'tu-sb', name: 'Bash', input: { command: 'touch a.txt' } }], 'tu-ag'));
    api.out({ type: 'control_request', request_id: 'cr-sub', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'touch a.txt' }, tool_use_id: 'tu-sb' } });
    await wait(20);
    api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    await withTimeout(sending, 3000, 'the turn');
    const after = [c.status, c.waitingKind, c.waitingTool];
    c.respondPermission('cr-sub', 'allowOnce');
    await reply(api, 'cr-sub');
    eq([after, [c.status, c.waitingKind]], [['waiting', 'permission', 'Bash'], ['idle', '']],
      'a background subagent\'s prompt that came before the turn\'s result keeps the conversation waiting once the turn is over, until it is answered');
    await setup.engine.dispose();
  }

  /* ---------- plan mode: whether it runs tools unasked, and kept after a plan is turned down ---------- */
  {
    const setup = engineWith({ initialize: { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'plan' } });
    const work = tmp('requests-plan');
    const c = await setup.engine.createSession(work, {});
    const evs = [];
    c.on((ev) => evs.push(ev));
    await withTimeout(c.start(), 5000, 'the start');
    const api = setup.fake.starts[setup.fake.starts.length - 1];
    init(api, 'plan');
    await until(() => c.permissionMode() === 'plan', 'plan mode');
    const unconfirmed = c.runsUnasked();
    await c.setOption('mode', 'bypassPermissions', { confirmed: true });
    await asked(api, 'set_permission_mode');
    await c.setOption('mode', 'plan');
    await asked(api, 'set_permission_mode');
    const allowed = c.runsUnasked();
    /* The folder is not one Claude Code trusts, so its own settings are not read; the user's are. */
    fs.writeFileSync(path.join(setup.config, 'settings.json'), JSON.stringify({ permissions: { disableBypassPermissionsMode: 'disable' } }));
    const turnedOff = c.runsUnasked();
    fs.writeFileSync(path.join(setup.config, 'settings.json'), '{}');
    eq([unconfirmed, allowed, turnedOff, c.runsUnasked()], [false, true, false, true],
      'plan mode counts as running tools unasked only once Bypass permissions was confirmed in the conversation and while no settings file turns it off, as Claude Code counts it');
    api.out({ type: 'control_request', request_id: 'x1', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: '1. Do it.' }, tool_use_id: 'tu-plan' } });
    await until(() => evs.some((e) => e.type === 'permission' && e.requestId === 'x1'), 'the plan');
    await c.setOption('mode', 'default');
    await asked(api, 'set_permission_mode');
    c.respondPermission('x1', 'deny', { message: 'Use smaller steps.' });
    const back = await asked(api, 'set_permission_mode');
    const denied = await reply(api, 'x1');
    const settled = evs.find((e) => e.type === 'permissionSettled' && e.requestId === 'x1');
    eq([back.request.mode, denied.response.response.behavior, settled && settled.backToPlan], ['plan', 'deny', true],
      'a plan turned down after the mode was switched away puts the conversation back in plan mode first, and its settled event says so');
    await setup.engine.dispose();
  }
};
