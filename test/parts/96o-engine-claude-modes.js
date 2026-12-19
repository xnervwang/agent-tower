// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's permission modes and the lines that tell the user what the program did
 * (src/engines/claude/mapper.js, conversation.js and history.js): plan mode's ExitPlanMode as a plan card and a choice
 * of how to go on, the mode option following the mode the program runs in, a message a hook blocked, the output of a
 * command the program ran itself, a compaction's trigger and size, and what a declined or stopped call's result says.
 * The messages are shaped like those of Claude Code 2.1.346 run with stream-json, with made-up ids; the program is a
 * stand-in in this process (scripted() below).
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process. `script(api)` runs once per start: api.next(pred) resolves with
 * the next message the conversation writes that `pred` accepts (control traffic included), api.out(msg) writes a line to
 * the conversation, api.args the arguments it was started with. A control request the script does not take is answered
 * with success.
 */
function scripted(script, { initialize = {}, refuse = [] } = {}) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 50000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, seen,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        /* It runs in the mode it was started with, as the program does. */
        const asked = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: asked, ...initialize }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub === 'set_permission_mode') {
          if (refuse.includes(m.request.mode)) api.out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `${m.request.mode} is not available` } });
          else { answer(m.request_id, { mode: m.request.mode }); api.out({ type: 'system', subtype: 'status', status: null, permissionMode: m.request.mode, session_id: SID, uuid: `st-${seen.length}` }); }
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

const SID = '7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d';
const PLAN = '**Context:** Create hello.txt.\n\n1. Write hello.txt with "hi".\n2. Read it back.\n';
const PLAN_FILE = '/home/someone/.claude/plans/a-made-up-plan.md';
const DECLINED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';

module.exports = async ({ eq, ok, bad, tmp, wait, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-10T09:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const asst = (content, extra = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${++seq}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID, ...extra });
  const result = (tool, content, isError, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content, ...(isError ? { is_error: true } : {}) }] },
    parent_tool_use_id: null, session_id: SID, ...(meta !== undefined ? { tool_use_result: meta } : {}) });
  const endTurn = { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID };
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* ---------- the mapper, as the program runs ---------- */
  {
    const m = mapper();
    const evs = feedAll(m, [
      { type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'plan', tools: [], cwd: '/w' },
      { type: 'system', subtype: 'status', status: 'requesting', session_id: SID },
      { type: 'system', subtype: 'status', status: null, permissionMode: 'default', session_id: SID },
      { type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: '/w' },
    ]);
    eq(evs.filter((e) => e.type === 'permissionMode').map((e) => e.mode), ['plan', 'default'],
      'the mode the program says it runs in is a permissionMode event each time it changes: from init, and from a status message after a switch');
  }
  {
    const m = mapper();
    m.startTurn('t-plan');
    const evs = feedAll(m, [
      asst([{ type: 'tool_use', id: 'tu-plan', name: 'ExitPlanMode', input: { plan: PLAN, planFilePath: PLAN_FILE } }]),
      result('tu-plan', `User has approved your plan. You can now start coding.\n\n## Approved Plan:\n${PLAN}`),
      asst([{ type: 'tool_use', id: 'tu-w', name: 'Write', input: { file_path: '/w/hello.txt', content: 'hi\n' } }]),
      result('tu-w', DECLINED, true, 'User rejected tool use'),
      asst([{ type: 'tool_use', id: 'tu-e', name: 'Edit', input: { file_path: '/w/a', old_string: 'a', new_string: 'b' } }]),
      result('tu-e', `${C.DECLINED_BECAUSE}use a smaller change`, true, 'User rejected tool use'),
      asst([{ type: 'tool_use', id: 'tu-b', name: 'Bash', input: { command: 'sleep 9' } }]),
      result('tu-b', `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`, true, 'User rejected tool use'),
      asst([{ type: 'tool_use', id: 'tu-x', name: 'Bash', input: { command: 'false' } }]),
      result('tu-x', 'Exit code 1', true, { stdout: '', stderr: '' }),
      asst([{ type: 'tool_use', id: 'tu-plan2', name: 'ExitPlanMode', input: { plan: PLAN } }]),
      result('tu-plan2', DECLINED, true, 'User rejected tool use'),
    ]);
    const card = evs.find((e) => e.type === 'other' && e.kind === 'plan');
    eq(card && [card.id, card.text, card.detail.file, evs.indexOf(card) === evs.findIndex((e) => e.type === 'toolCall' && e.id === 'tu-plan') + 1],
      ['plan:tu-plan', PLAN, PLAN_FILE, true], 'ExitPlanMode\'s plan follows its call as an other event of kind plan, with the plan\'s Markdown and its file');
    const outcomes = evs.filter((e) => e.type === 'toolResult').map((e) => [e.id, e.outcome || null, e.reason || null]);
    eq(outcomes, [['tu-plan', 'approved', null], ['tu-w', 'declined', null], ['tu-e', 'declined', 'use a smaller change'], ['tu-b', 'declined', null], ['tu-x', null, null], ['tu-plan2', 'kept', null]],
      'a result says what became of the call: a plan approved or kept, a call declined (with what the user said instead), and one stopped while it ran declined as the others where the program gives no kind for it (the panel then writes nothing at its row\'s end); a failure of its own says nothing more');
  }
  {
    const m = mapper();
    m.startTurn('t-local');
    const evs = feedAll(m, [
      asst([{ type: 'text', text: 'Set model to `Haiku 4.5` for this session only' }], {
        message: { model: '<synthetic>', id: 'syn-1', role: 'assistant', content: [{ type: 'text', text: 'Set model to `Haiku 4.5` for this session only' }] },
        local_command_source: '<local-command-stdout>Set model to `Haiku 4.5` for this session only</local-command-stdout>', local_command_run: { command: 'model', args: 'haiku', form: 'note' }, uuid: 'lc-1' }),
      asst([], { message: { model: '<synthetic>', id: 'syn-2', role: 'assistant', content: [{ type: 'text', text: 'Session renamed to: Tidy the tests' }] },
        local_command_source: '<local-command-stdout>Session renamed to: Tidy the tests</local-command-stdout>', local_command_run: { command: 'rename', args: 'Tidy the tests' }, uuid: 'lc-2' }),
      { type: 'user', message: { role: 'user', content: '<local-command-stdout>Compacted </local-command-stdout>' }, session_id: SID, uuid: 'lc-3', isReplay: true },
      { type: 'user', message: { role: 'user', content: '<local-command-stdout>Total cost: $0.12</local-command-stdout>' }, session_id: SID, uuid: 'lc-4', isReplay: true },
      { type: 'user', message: { role: 'user', content: '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>' }, session_id: SID, uuid: 'lc-5', isReplay: true },
    ]);
    eq(evs.filter((e) => e.type === 'text').length, 0, 'the output of a command the program ran itself is no reply');
    eq(evs.filter((e) => e.type === 'other' && e.kind === 'localCommand').map((e) => [e.title, e.detail ? e.detail.command : '']),
      [['Set model to Haiku 4.5 for this session only', 'model'], ['Session renamed to: Tidy the tests', 'rename'], ['Total cost: $0.12', '']],
      'it is a localCommand line with its first line as the title and the command it ran; /compact\'s own word and the caveat are not lines');
    eq(evs.filter((e) => e.type === 'title').map((e) => e.title), ['Tidy the tests'], 'a /rename gives the conversation its new title');
    eq(evs.filter((e) => e.type === 'userMessage').length, 0, 'none of it is a message of the user\'s');
  }
  {
    const m = mapper();
    m.startTurn('t-hook');
    const content = 'UserPromptSubmit operation blocked by hook:\n[/hooks/check.sh]: No secrets in prompts.\n\n\nOriginal prompt: Say hello. SECRET';
    const evs = feedAll(m, [
      { type: 'system', subtype: 'informational', content, level: 'warning', prevent_continuation: true,
        prompt_submit_outcome: { kind: 'blocked_by_hook', prompt_kept: false, reason: 'No secrets in prompts.' }, uuid: 'inf-1', session_id: SID },
      { type: 'system', subtype: 'informational', content: 'Opus is not allowed here; Sonnet was used.', level: 'warning', uuid: 'inf-2', session_id: SID },
      { type: 'result', subtype: 'success', is_error: false, num_turns: 0, stop_reason: null, total_cost_usd: 0, usage: {}, result: content, session_id: SID },
    ]);
    const blocked = evs.find((e) => e.type === 'other' && e.kind === 'promptBlocked');
    eq(blocked && [blocked.title, blocked.detail.prompt, blocked.detail.reason, blocked.status],
      ['A UserPromptSubmit hook blocked this message: No secrets in prompts.', 'Say hello. SECRET', 'No secrets in prompts.', 'failed'],
      'a message a UserPromptSubmit hook blocked is a promptBlocked line with the hook\'s reason and the message as it was sent');
    eq([evs.filter((e) => e.type === 'notice').length, evs[evs.length - 1].type], [1, 'turnEnd'], 'another warning stays a notice, and the turn ends');
  }
  {
    const m = mapper();
    const evs = feedAll(m, [{ type: 'system', subtype: 'compact_boundary', session_id: SID, uuid: 'cb-1', compact_metadata: { trigger: 'manual', pre_tokens: 61234, post_tokens: 3202, duration_ms: 5406 } },
      { type: 'user', message: { role: 'user', content: 'Summary:\n1. Primary Request and Intent' }, session_id: SID, parent_tool_use_id: null, isReplay: false, isSynthetic: true }]);
    eq(evs.map((e) => [e.type, e.status, e.trigger, e.preTokens, e.postTokens]), [['compaction', 'completed', 'manual', 61234, 3202]],
      'a compaction says what started it and the context\'s tokens before and after it');
  }

  /* ---------- the conversation, against a stand-in program ---------- */
  const config = tmp('claude-modes-config');
  const cwd = tmp('claude-modes-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake, more = {}) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more });
  const listen = (c) => { const evs = []; c.on((ev) => evs.push(ev)); return evs; };
  const modeOf = (c) => c.options().find((o) => o.id === 'mode').value;

  /* The mode shown before the program starts is the one its settings start it in. */
  {
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'acceptEdits' } }));
    const c = conversation(scripted(async () => {}));
    eq(modeOf(c), 'acceptEdits', 'before the program starts, the mode option shows the mode the user settings start it in');
    fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
    eq(modeOf(c), 'plan', 'the project\'s local settings come before the user\'s');
    fs.unlinkSync(path.join(cwd, '.claude', 'settings.local.json'));
    fs.unlinkSync(path.join(config, 'settings.json'));
    eq(modeOf(c), 'default', 'with none, it is the program\'s own default');
    c.dispose();
  }

  /* A plan: the card's choices, how each answers, and what the conversation waits for meanwhile. */
  const planTurn = async (decision, opts, fakeOpts) => {
    let request = null;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'command_lifecycle', command_uuid: user.uuid, state: 'started', session_id: SID });
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'plan', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(asst([{ type: 'tool_use', id: 'tu-p', name: 'ExitPlanMode', input: { plan: PLAN, planFilePath: PLAN_FILE } }]));
      api.out({ type: 'control_request', request_id: 'cr-plan', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: PLAN, planFilePath: PLAN_FILE },
        tool_use_id: 'tu-p', auto_mode_offered: true, requires_user_interaction: true } });
      const answer = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-plan');
      request = answer.response.response;
      api.out(result('tu-p', request.behavior === 'allow' ? `User has approved your plan.\n\n## Approved Plan:\n${PLAN}` : DECLINED, request.behavior !== 'allow', request.behavior === 'allow' ? undefined : 'User rejected tool use'));
      api.out(endTurn);
    }, fakeOpts);
    const c = conversation(fake, { permissionMode: 'plan' });
    const evs = listen(c);
    let waited = null;
    c.on((ev) => {
      if (ev.type !== 'permission') return;
      waited = [c.status, c.waitingKind, c.waitingTool];
      c.respondPermission(ev.requestId, decision, opts);
    });
    await withTimeout(c.send('Plan the file.'), 10000, `the plan turn (${decision})`);
    const sent = fake.starts[0].seen.filter((x) => x.type === 'control_request' && x.request.subtype === 'set_permission_mode').map((x) => x.request.mode);
    c.dispose();
    return { evs, request, waited, sent, mode: modeOf(c), args: fake.starts[0].args };
  };
  {
    const r = await planTurn('acceptAuto');
    const perm = r.evs.find((e) => e.type === 'permission');
    eq([perm.request.tool, perm.request.summary, perm.request.plan, perm.request.path, perm.request.choices.map((x) => x.id)],
      ['ExitPlanMode', 'Accept this plan?', PLAN, PLAN_FILE, ['acceptAuto', 'acceptManual', 'deny']],
      'ExitPlanMode asks with the plan and the plan card\'s choices: auto mode where the program offers it, manual approval, or keep planning');
    eq(r.waited, ['waiting', 'plan', 'ExitPlanMode'], 'meanwhile the conversation waits for a plan, which the notices word as a plan to review');
    eq([r.sent, r.request.behavior, r.request.updatedPermissions, r.mode], [['auto'], 'allow', undefined, 'auto'],
      'Yes, and use auto mode switches the program to auto mode before allowing the call, and the mode option follows');
    const settled = r.evs.find((e) => e.type === 'permissionSettled');
    eq([settled.decision, settled.choice], ['allowOnce', 'acceptAuto'], 'the request is settled with the choice it took');
    const res = r.evs.find((e) => e.type === 'toolResult' && e.id === 'tu-p');
    eq(res.outcome, 'approved', 'and the call\'s result says the plan was approved');
    eq(r.args.slice(r.args.indexOf('--permission-mode'), r.args.indexOf('--permission-mode') + 2), ['--permission-mode', 'plan'], 'a conversation started in plan mode passes it to the program');
  }
  {
    const r = await planTurn('acceptAuto', undefined, { refuse: ['auto'] });
    eq([r.sent, r.request.behavior, r.mode], [['auto', 'acceptEdits'], 'allow', 'acceptEdits'], 'where the program refuses auto mode, the plan goes on with edits accepted');
  }
  {
    const r = await planTurn('acceptManual');
    eq([r.sent, r.request.updatedPermissions, r.mode], [['default'], [{ type: 'setMode', mode: 'default', destination: 'session' }], 'default'],
      'Yes, and manually approve edits goes on in the default mode, as Claude Code\'s own card switches it');
  }
  {
    const r = await planTurn('deny', { message: 'Read it back twice.' });
    eq([r.sent, r.request.behavior, r.request.message, r.request.interrupt], [[], 'deny', `${C.DECLINED_BECAUSE} Read it back twice.`, false],
      'No, keep planning with words gives them to the model, which goes on planning');
  }
  {
    const r = await planTurn('deny');
    eq([r.request.message, r.request.interrupt, r.evs.find((e) => e.type === 'toolResult').outcome], [C.PLAN_KEEP, true, 'kept'],
      'without words it stops the turn as Claude Code\'s own card does, and the result says the model kept planning');
  }
  {
    const r = await planTurn('allowOnce');
    eq([r.sent, r.request.updatedPermissions[0].mode], [['default'], 'default'], 'a page that draws no choices allows the plan as manual approval');
  }

  /* The mode the program switches to by itself, and one chosen before it started. */
  {
    const kept = [];
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'command_lifecycle', command_uuid: user.uuid, state: 'started', session_id: SID });
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(asst([{ type: 'tool_use', id: 'tu-enter', name: 'EnterPlanMode', input: {} }]));
      api.out({ type: 'system', subtype: 'status', status: null, permissionMode: 'plan', session_id: SID });
      api.out(result('tu-enter', 'Entered plan mode.'));
      api.out(endTurn);
    });
    const c = conversation(fake, { onMode: (m) => kept.push(m) });
    const evs = listen(c);
    await withTimeout(c.send('Think first.'), 10000, 'the turn that enters plan mode');
    const shown = evs.filter((e) => e.type === 'options').map((e) => e.options.find((o) => o.id === 'mode').value);
    eq([shown[shown.length - 1], modeOf(c), kept], ['plan', 'plan', ['plan']],
      'plan mode the model entered shows on the mode option, and the engine hears the mode the program switched to by itself');
    c.dispose();
  }
  {
    const fake = scripted(async () => {}, { initialize: { current_permission_mode: 'default' } });
    const c = conversation(fake, { permissionMode: 'acceptEdits' });
    await withTimeout(c.start(), 10000, 'the start');
    await wait(50);
    const sent = fake.starts[0].seen.filter((x) => x.type === 'control_request' && x.request.subtype === 'set_permission_mode').map((x) => x.request.mode);
    eq([sent, modeOf(c)], [['acceptEdits'], 'acceptEdits'], 'a mode chosen here that the started program does not run in is sent to it again');
    c.dispose();
  }

  /* A slash command shows before its output, and /model's line says the engine keeps the model. */
  {
    const fake = scripted(async (api) => {
      for (;;) {
        const user = await api.next((x) => x.type === 'user');
        const text = user.message.content[0].text;
        api.out({ type: 'command_lifecycle', command_uuid: user.uuid, state: 'started', session_id: SID });
        api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd, user_message_uuids: [user.uuid] });
        const [cmd, ...rest] = text.slice(1).split(' ');
        const said = cmd === 'model' ? `Set model to \`Haiku 4.5\` for this session only` : `Session renamed to: ${rest.join(' ')}`;
        api.out({ type: 'assistant', message: { model: '<synthetic>', id: `syn-${cmd}`, role: 'assistant', content: [{ type: 'text', text: said }] }, parent_tool_use_id: null,
          local_command_source: `<local-command-stdout>${said}</local-command-stdout>`, local_command_run: { command: cmd, args: rest.join(' ') }, session_id: SID, uuid: `out-${cmd}` });
        api.out({ type: 'user', message: { role: 'user', content: `<command-name>/${cmd}</command-name>\n<command-message>${cmd}</command-message>\n<command-args>${rest.join(' ')}</command-args>` },
          session_id: SID, uuid: user.uuid, isReplay: true });
        api.out({ ...endTurn, num_turns: 0, result: said });
        api.out({ type: 'command_lifecycle', command_uuid: user.uuid, state: 'completed', session_id: SID });
      }
    });
    const told = [];
    const c = conversation(fake, { onModelCommand: (n, typed) => told.push([n, typed]) });
    const evs = listen(c);
    await withTimeout(c.send('/rename Tidy the tests'), 10000, '/rename');
    await withTimeout(c.send('/model haiku'), 10000, '/model');
    await wait(50);
    const shape = evs.filter((e) => ['userMessage', 'other', 'title'].includes(e.type)).map((e) => (e.type === 'userMessage' ? `user:${e.text}` : e.type === 'title' ? `title:${e.title}` : `line:${e.title}`));
    eq(shape, ['user:/rename Tidy the tests', 'line:Session renamed to: Tidy the tests', 'title:Tidy the tests', 'user:/model haiku',
      'line:Set model to Haiku 4.5 and saved as your default for new sessions'],
    'a slash command shows as it starts, once, before what it said; /rename names the conversation, and /model\'s line says the model is kept for new sessions');
    eq([told.length > 0, told[told.length - 1][1], c.title], [true, 'haiku', 'Tidy the tests'], 'the engine hears the model /model left with the name the user gave it, and the conversation has the title /rename gave it');
    const items = page(evs);
    eq(items.filter((it) => it.kind === 'user').map((it) => it.text), ['/rename Tidy the tests', '/model haiku'], 'the page draws each command once, as the user typed it');
    c.dispose();
  }

  /* A notice the engine sends begins a turn nobody asked for. */
  {
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'command_lifecycle', command_uuid: user.uuid, state: 'started', session_id: SID });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(asst([{ type: 'text', text: 'Noted.' }]));
      api.out(endTurn);
    });
    const c = conversation(fake);
    const evs = listen(c);
    const text = `${M.NOTICE_HEAD} A detached command ended.`;
    const end = await withTimeout(c.sendNotice(text), 10000, 'the notice');
    const start = evs.find((e) => e.type === 'turnStart');
    const msg = evs.find((e) => e.type === 'userMessage');
    eq([end.type, start.unsolicited, msg.synthetic, msg.text, c.lastUserAt], ['turnEnd', true, true, text, 0],
      'sendNotice begins an unsolicited turn whose message is nobody\'s, and the user has sent nothing');
    const items = page(evs);
    eq(items.filter((it) => it.kind === 'user').length, 0, 'the page draws no message of the user\'s for it');
    c.dispose();
  }

  /* ---------- replayed from the transcript ---------- */
  {
    const dir = tmp('claude-modes-replay');
    const proj = path.join(dir, 'projects', '-w');
    fs.mkdirSync(proj, { recursive: true });
    const R = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f';
    let n = 0;
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/w', uuid: o.uuid || `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, timestamp: iso(ms), isSidechain: false, ...o });
    const user = (ms, content, more = {}) => rec(ms, { type: 'user', message: { role: 'user', content }, ...more });
    const a = (ms, id, content, stop = 'end_turn') => rec(ms, { type: 'assistant', message: { id, model: 'claude-fake-1', role: 'assistant', content, stop_reason: stop,
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } });
    const lines = [
      user(0, [{ type: 'text', text: 'Plan the file.' }]),
      a(1000, 'h1', [{ type: 'tool_use', id: 'tu-p', name: 'ExitPlanMode', input: { plan: PLAN, planFilePath: PLAN_FILE } }], 'tool_use'),
      user(2000, [{ type: 'tool_result', tool_use_id: 'tu-p', content: `User has approved your plan.\n\n## Approved Plan:\n${PLAN}` }]),
      a(3000, 'h2', [{ type: 'tool_use', id: 'tu-w', name: 'Write', input: { file_path: '/w/hello.txt', content: 'hi' } }], 'tool_use'),
      user(4000, [{ type: 'tool_result', tool_use_id: 'tu-w', content: DECLINED, is_error: true }], { toolUseResult: 'User rejected tool use' }),
      user(4001, [{ type: 'text', text: '[Request interrupted by user for tool use]' }]),
      rec(10000, { type: 'system', subtype: 'informational', content: 'UserPromptSubmit operation blocked by hook:\n[/h.sh]: No.\n\n\nOriginal prompt: hello BLOCK', level: 'warning',
        promptSubmitEnding: { ending: { kind: 'blocked_by_hook', reason: 'No.' }, promptKept: false } }),
      rec(20000, { type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual', preTokens: 61234, postTokens: 3202 } }),
      user(20001, 'This session is being continued from a previous conversation.', { isCompactSummary: true }),
      user(20002, '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true }),
      user(20003, '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>'),
      user(20004, '<local-command-stdout>Compacted </local-command-stdout>'),
      user(30000, '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', { isMeta: true }),
      user(30001, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>haiku</command-args>'),
      rec(30002, { type: 'system', subtype: 'local_command', content: '<local-command-stdout>Set model to `Haiku 4.5` for this session only</local-command-stdout>',
        commandRun: { command: 'model', args: 'haiku', form: 'note' } }),
    ];
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), lines.join('\n') + '\n');
    /* A short transcript is opened whole, compaction included, as Claude Code's panel does. */
    const h = await H.historyOf(path.join(proj, `${R}.jsonl`));
    eq(h[0] && h[0].type, 'turnStart', 'the short replay begins with its first turn, not an earlierHistory event');
    const shape = h.filter((e) => !['usage', 'text', 'reasoning'].includes(e.type)).map((e) => {
      if (e.type === 'userMessage') return `user:${e.text}`;
      if (e.type === 'other') return `${e.kind}:${e.kind === 'plan' ? e.id : e.title}`;
      if (e.type === 'toolResult') return `result:${e.id}:${e.outcome || ''}`;
      if (e.type === 'compaction') return `compaction:${e.trigger}:${e.preTokens}:${e.postTokens}`;
      if (e.type === 'turnEnd') return `end:${e.reason}`;
      return e.type;
    });
    eq(shape, ['turnStart', 'user:Plan the file.', 'toolCall', 'plan:plan:tu-p', 'result:tu-p:approved', 'toolCall', 'result:tu-w:declined', 'end:aborted',
      'turnStart', 'promptBlocked:A UserPromptSubmit hook blocked this message: No.', 'end:endTurn',
      'turnStart', 'user:/compact', 'compaction:manual:61234:3202', 'end:endTurn',
      'turnStart', 'user:/model haiku', 'localCommand:Set model to Haiku 4.5 for this session only', 'end:endTurn'],
    'the replay gives the plan card, what became of each call, a blocked message, /compact before its compaction with its trigger and size, and a local command\'s line after the command');
  }

  /* The page keeps each of these lines. */
  {
    const items = page([{ type: 'turnStart', turnId: 'p1', at: T0 }, { type: 'userMessage', text: '/model haiku', at: T0 },
      M.localCommandOf('<local-command-stdout>Set model to Haiku 4.5</local-command-stdout>', { command: 'model', args: 'haiku', id: 'x', at: T0 }),
      M.promptBlockedOf('blocked', { kind: 'blocked_by_hook', prompt_kept: false, reason: 'No.' }, { at: T0 }),
      { type: 'turnEnd', turnId: 'p1', reason: 'endTurn', at: T0 }]);
    eq(items.filter((it) => it.kind === 'other').map((it) => it.otherKind), ['localCommand', 'promptBlocked'], 'the page draws a local command\'s line and a blocked message as rows of their own');
  }
  /* A subagent's end carries its report as the transcript does; one handed back as a message does not. */
  {
    const report = M.noticeText({ task_id: 'a1', tool_use_id: 'tu-a', status: 'completed', summary: 'three', summary_is_report: true }, { type: 'local_agent', title: 'Count to three' });
    const handed = M.noticeText({ task_id: 'a2', tool_use_id: 'tu-b', status: 'completed', summary: 'The report came to you as a message.', handback: 'send' }, { type: 'local_agent', title: 'Count' });
    eq([report.includes('<summary>Agent "Count to three" finished</summary>'), report.includes('<result>three</result>'), handed.includes('<result>')], [true, true, false],
      'the notice of a subagent whose summary is its report carries the report as <result>, and one whose report came as a message does not');
  }

  /* A task's end that comes while the turn's last model call runs is not in that call: it begins the program's next turn. */
  {
    const m = mapper();
    m.startTurn('t-n');
    const stream = (type, extra = {}) => ({ type: 'stream_event', event: { type, ...extra }, parent_tool_use_id: null, api_message_id: 'call-2', session_id: SID });
    const evs = feedAll(m, [
      { type: 'system', subtype: 'task_started', task_id: 'bg1', tool_use_id: 'tu-bg', description: 'Sleep a while', is_backgrounded: true, task_type: 'local_bash', session_id: SID },
      stream('message_start', { message: { model: 'claude-fake-1', usage: { input_tokens: 1 } } }),
      { type: 'system', subtype: 'task_notification', task_id: 'bg1', tool_use_id: 'tu-bg', status: 'completed', summary: 'Background command "Sleep a while" completed (exit code 0)', session_id: SID },
      stream('content_block_delta', { delta: { type: 'text_delta', text: 'Waiting for it.' } }),
      asst([{ type: 'text', text: 'Waiting for it.' }], { message: { model: 'claude-fake-1', id: 'call-2', role: 'assistant', content: [{ type: 'text', text: 'Waiting for it.' }] } }),
      endTurn,
    ]);
    eq(evs.filter((e) => e.type === 'userMessage').length, 0, 'it is not given in the turn whose last call it came during');
    const next = feedAll(m, [
      { type: 'system', subtype: 'status', status: 'requesting', session_id: SID },
      { type: 'stream_event', event: { type: 'message_start', message: { model: 'claude-fake-1', usage: {} } }, parent_tool_use_id: null, api_message_id: 'call-3', session_id: SID },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'It finished.' } }, parent_tool_use_id: null, api_message_id: 'call-3', session_id: SID },
      endTurn,
    ]);
    const start = next.find((e) => e.type === 'turnStart');
    const msg = next.find((e) => e.type === 'userMessage');
    eq([start && start.unsolicited, start && start.origin, msg && msg.origin, msg && /<task-id>bg1<\/task-id>/.test(msg.text)], [true, 'task-notification', 'task-notification', true],
      'the turn the program begins for it says so, with the notice as its message');
  }

  /* The work plan plugin's part of the context is a category of its own. */
  {
    const fake = scripted(async (api) => {
      const q = await api.next((x) => x.type === 'control_request' && x.request.subtype === 'get_context_usage');
      api.out({ type: 'control_response', response: { subtype: 'success', request_id: q.request_id, response: { model: 'claude-fake-1', totalTokens: 5000, maxTokens: 200000, percentage: 3,
        categories: [{ name: 'Messages', tokens: 4000 }, { name: 'Free space', tokens: 195000 }] } } });
    });
    let asked = '';
    const c = conversation(fake, { planCategory: async (file) => { asked = String(file); return { id: 'work_plan', name: 'Work plan', tokens: 300, kind: 'part', count: 3, chars: 1200, since: 0 }; } });
    await withTimeout(c.start(), 10000, 'the start');
    const u = await withTimeout(c.contextUsage(), 10000, 'the context usage');
    eq(u && u.categories.map((x) => [x.id, x.kind, x.tokens]), [['messages', 'used', 4000], ['free_space', 'free', 195000], ['work_plan', 'part', 300]],
      'contextUsage adds the work plan plugin\'s part, a part of the messages, after the program\'s categories');
    eq(typeof asked, 'string', 'and asks for it with the conversation\'s transcript');
    c.dispose();
    const plain = scripted(async (api) => {
      const q = await api.next((x) => x.type === 'control_request' && x.request.subtype === 'get_context_usage');
      api.out({ type: 'control_response', response: { subtype: 'success', request_id: q.request_id, response: { totalTokens: 10, maxTokens: 100, categories: [{ name: 'Messages', tokens: 10 }] } } });
    });
    const c2 = conversation(plain, { planCategory: async () => { throw new Error('no plan'); } });
    await withTimeout(c2.start(), 10000, 'the start');
    const u2 = await withTimeout(c2.contextUsage(), 10000, 'the context usage');
    eq(u2 && u2.categories.map((x) => x.id), ['messages'], 'a plan that cannot be counted leaves the program\'s categories as they are');
    c2.dispose();
  }
  if (typeof ok !== 'function' || typeof bad !== 'function') throw new Error('the harness has no ok or bad');
};
