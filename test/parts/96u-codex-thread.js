// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's requests of its own and what the engine does with a conversation in the list, against the
 * stand-in app-server with test/fake-codex/thread.js and test/fake-codex/conv.js: the memory switches of Codex's
 * /memories dialog, resuming a turn that was stopped or failed, /init while a turn runs, the suggestion of Approve for
 * me and the turns it holds, Codex suggesting settings for the task, a history Codex cannot read, deleting a
 * conversation whose sub-agent is open or running, a conversation Codex will not take out of its archive, and a
 * wake-up in the conversation's pending list.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'thread.js'), path.join(root, 'test', 'fake-codex', 'conv.js')];
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-thread-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-thread-state'), 'state.json');
  const home = tmp('codex-thread-home');
  const codexHome = tmp('codex-thread-codex-home');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const engineWith = (opts = {}) => createEngine({ home, storageDir: opts.storageDir, log: opts.log,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extras.join(path.delimiter), FAKE_CODEX_LOG: log, FAKE_CONV_STATE: state, CODEX_HOME: codexHome, ...(opts.env || {}) } }],
    env: process.env, wakeupTiming: { tickMs: 0 } });
  const release = (conv) => conv._server.request('fake/release', {});

  await section('the memory switches', async () => {
    const store = tmp('codex-thread-store');
    const engine = engineWith({ storageDir: store });
    try {
      const plain = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq([plain.memories(), ((sent('thread/start').pop() || {}).config || {})['memories.use_memories']], [{ useMemories: true, generateMemories: true, started: false }, undefined],
        'a new conversation starts with config.toml\'s memory switches, both on unless it turns them off, and nothing is sent for them');
      eq(await plain.setMemories({ generateMemories: false }), true, 'Generate memories can be turned off');
      eq(sent('thread/memoryMode/set').pop(), { threadId: plain.id, mode: 'disabled' }, 'with thread/memoryMode/set, as Codex\'s /memories dialog sends it');
      eq(await plain.setMemories({ useMemories: false }), true, 'and Use memories, before the first message');
      const next = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const cfg = (sent('thread/start').pop() || {}).config || {};
      eq([cfg['memories.use_memories'], cfg['memories.generate_memories'], next.memories().useMemories], [false, false, false],
        'the next new conversation starts with the switches picked, which thread/start carries as Codex\'s panel gives its composer\'s');
      const given = await engine.createSession('/w', { model: 'codex/gpt-test', memories: { useMemories: true, generateMemories: false } });
      const cfg2 = (sent('thread/start').pop() || {}).config || {};
      eq([cfg2['memories.use_memories'], cfg2['memories.generate_memories'], given.memories()], [true, false, { useMemories: true, generateMemories: false, started: false }],
        'switches given with createSession go with its thread/start');
      await next.send('one');
      eq([await next.setMemories({ useMemories: true }), next.memories().useMemories, next.memories().started], [false, false, true],
        'once a turn has run, Use memories no longer changes, as Codex\'s dialog greys it out');
      eq([await next.setMemories({ generateMemories: true }), sent('thread/memoryMode/set').pop()], [true, { threadId: next.id, mode: 'enabled' }], 'while Generate memories still does');
      await next.setMemoryMode('disabled');
      eq([sent('thread/memoryMode/set').pop(), next.memories().generateMemories], [{ threadId: next.id, mode: 'disabled' }, false], 'setMemoryMode sends the mode as it is given');
      eq(['memories', 'resumable'].every((k) => next.remoteFields.includes(k))
        && ['setMemories', 'setMemoryMode', 'resumeInterrupted', 'resumeTurn', 'dismissNudge'].every((k) => next.remoteCalls.includes(k)), true,
      'a window reaches them through the conversation host');
      [plain, next, given].forEach((c) => c.dispose());
    } finally { await engine.dispose(); }
  });

  await section('resuming a stopped or failed turn', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const ends = () => evs.filter((e) => e.type === 'turnEnd');
      await conv.send('one');
      eq([ends().pop().reason, conv.resumable()], ['endTurn', false], 'a turn that ended well is not one to resume');
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      conv.abort();
      await holding;
      eq([ends().pop().reason, conv.resumable()], ['aborted', true], 'a turn the user stopped is, as Codex\'s panel then offers Resume');
      const n = sent('turn/start').length;
      const end = await conv.resumeInterrupted();
      const start = sent('turn/start').slice(n);
      eq([start.length, start[0] && start[0].input, start[0] && start[0].turnTrigger, !!(start[0] && start[0].additionalContext && start[0].additionalContext.codex_apps_client_time_context), end && end.reason, conv.resumable()],
        [1, [], 'resume_interrupted_task', true, 'endTurn', false], 'Resume starts a turn with no input, of trigger resume_interrupted_task, as that panel\'s does');
      eq(evs.filter((e) => e.type === 'userMessage').length, 2, 'and no message of the user\'s comes with it');
      await conv.send('overloaded');
      eq([ends().pop().error.resumable, conv.resumable()], [true, true], 'a turn that failed as the model was overloaded is resumable too, its error says');
      await conv.send('over quota');
      eq([ends().pop().error.resumable, conv.resumable()], [undefined, false], 'one that failed for the account\'s quota is not');
      const m = sent('turn/start').length;
      await conv.resumeTurn({ turnTrigger: 'capacity_retry_manual' });
      eq(sent('turn/start').slice(m).map((p) => [p.input, p.turnTrigger]), [[[], 'capacity_retry_manual']], 'an empty turn of another trigger, as Codex\'s panel\'s Retry after a busy server');
      conv.dispose();
    } finally { await engine.dispose(); }
    const { resumableOf } = require(path.join(dir, 'conversation.js'));
    const failed = (codexErrorInfo, message = 'x') => ({ status: 'failed', error: { message, codexErrorInfo } });
    eq([resumableOf({ status: 'interrupted' }), resumableOf({ status: 'completed' }), resumableOf(failed('internalServerError')), resumableOf(failed({ responseStreamDisconnected: { httpStatusCode: null } })),
      resumableOf(failed('other', 'stream disconnected before completion: we\'re currently processing too many requests')), resumableOf(failed('other', 'The model is temporarily unavailable')),
      resumableOf(failed('other', 'model is temporarily unavailable: rate limited')), resumableOf(failed('usageLimitExceeded')), resumableOf(failed('contextWindowExceeded'))],
    [true, false, true, true, true, true, false, false, false], 'each failure is judged as Codex\'s panel judges whether to offer Resume');
  });

  await section('/init while a turn runs, and with an AGENTS.md there', async () => {
    const repo = tmp('codex-thread-repo');
    const engine = engineWith();
    try {
      const conv = await engine.createSession(repo, { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const names = () => conv.commands().map((c) => c.name);
      eq(names(), ['compact', 'init'], 'with no turn running, /init is offered');
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      await until(() => evs.some((e) => e.type === 'commands'));
      eq([names(), (evs.filter((e) => e.type === 'commands').pop() || {}).commands.map((c) => c.name)], [['compact'], ['compact']],
        'while a turn runs it is not, as Codex\'s panel does not offer it then, and a commands event says so');
      await release(conv);
      await holding;
      eq([names(), evs.filter((e) => e.type === 'commands').pop().commands.map((c) => c.name)], [['compact', 'init'], ['compact', 'init']], 'it is offered again once the turn is over');
      fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# Repository Guidelines\n');
      const n = sent('turn/start').length;
      eq(await conv.send('/init'), null, 'with an AGENTS.md there already');
      eq([sent('turn/start').length - n, evs.filter((e) => e.type === 'other' && e.kind === 'init').length, (evs.filter((e) => e.type === 'toast').pop() || {}).text],
        [0, 0, 'AGENTS.md already exists here. Skipping /init to avoid overwriting it'], 'nothing is sent, and a passing note says why, with no row in the timeline');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the suggestion of Approve for me', async () => {
    /* The stand-in reports Codex's default mode: Codex's panel counts approvals in no other mode. */
    const engine = engineWith({ env: { FAKE_CODEX_MODE: 'auto' } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv._picksRead();
      const evs = watch(conv);
      /* The suggestions themselves, leaving out the rows that come again marked withdrawn once a suggestion is
         answered. */
      const nudges = () => evs.filter((e) => e.type === 'other' && e.kind === 'autoReviewNudge' && e.withdrawn !== true);
      const child = '01a2cccc-0000-7000-8000-0000000000c1';
      const ask = async (k, from) => {
        const answer = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: from ? child : conv.id, itemId: `c${k}`, kind: 'command', command: `echo ${k}`, cwd: '/w' },
          `rq-${k}`, from ? { childId: child, title: 'Hubble' } : null);
        await until(() => evs.some((e) => e.type === 'permission' && e.requestId === `rq-${k}`));
        conv.respondPermission(`rq-${k}`, 'allowOnce');
        return answer;
      };
      for (let k = 1; k <= 3; k++) await ask(k, true);
      eq(nudges().length, 0, 'approvals given to a sub-agent\'s requests are not counted, as Codex\'s panel counts only the conversation\'s own');
      for (let k = 4; k <= 6; k++) await ask(k, false);
      eq([nudges().length, conv.holdsAutomaticTurns()], [1, true], 'the third of its own suggests Approve for me, and while it stands the turns nobody asked for wait');
      const told = await conv.sendNotice('Agent Tower notice, not a message from the user: a command ended');
      eq([!!told && told.type === 'turnEnd', conv.holdsAutomaticTurns()], [true, true],
        'a notice goes all the same, being no turn Codex\'s panel defers, and the suggestion still stands');
      conv.dismissNudge();
      eq(conv.holdsAutomaticTurns(), false, 'once the suggestion is answered they go on');
      for (let k = 7; k <= 8; k++) await ask(k, false);
      eq([nudges().length, conv.holdsAutomaticTurns()], [1, false], 'and two more approvals suggest nothing');
      await ask(9, false);
      eq([nudges().length, conv.holdsAutomaticTurns()], [2, true], 'the third after it suggests Approve for me again, as Codex\'s panel does');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('Codex suggesting settings for the task', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const end = conv.send('settings');
      await until(() => evs.some((e) => e.type === 'question'));
      const q = evs.find((e) => e.type === 'question');
      eq([q.server, q.message, Object.keys(q.schema.properties)], ['codex_settings', 'Update my settings?\n\nReasoning effort · medium → high\nSubagent limit · 4 → 6', ['scope', 'reasoning_effort', 'max_concurrent_subagents']],
        'it comes as the codex_settings form with Codex\'s own words, from which the page reads the values now and proposed, as Codex\'s panel does');
      conv.respondQuestion(q.requestId, { action: 'accept', content: { scope: 'now', reasoning_effort: 'high', max_concurrent_subagents: 6 } });
      await end;
      eq((evs.filter((e) => e.type === 'text').map((e) => e.delta).join('')), 'The settings were {"action":"accept","content":{"scope":"now","reasoning_effort":"high","max_concurrent_subagents":6},"_meta":null}.',
        'and the values picked reach Codex');
      conv.dispose();
    } finally { await engine.dispose(); }
    const { settingsAskOf } = require(path.join(dir, 'approvals.js'));
    const base = { serverName: 'codex_settings', mode: 'form', message: 'Update my settings?\n\nReasoning effort · medium → high',
      requestedSchema: { type: 'object', required: ['scope', 'reasoning_effort'], properties: { scope: { type: 'string', oneOf: [{ const: 'now' }, { const: 'no' }] },
        reasoning_effort: { type: 'string', title: 'Reasoning effort', enum: ['low', 'high'], default: 'high' } } } };
    eq([settingsAskOf(base), settingsAskOf({ ...base, serverName: 'ledger' }), settingsAskOf({ ...base, message: 'Update my settings?\n\nReasoning effort · medium → low' }),
      settingsAskOf({ ...base, message: 'Update my settings?\n\nApply the change\n\nmore' })],
    [true, false, false, false], 'only a request of the shape Codex\'s panel draws its card for is taken for one');
  });

  await section('a history Codex cannot read', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('one');
      eq((await conv.reload()).filter((e) => e.type === 'userMessage').length, 1, 'it reads as long as Codex can');
      await conv._server.request('fake/failHistory', {});
      const failed = await conv.reload().then(() => null, (e) => e);
      const ev = evs.find((e) => e.type === 'historyFailed');
      eq([!!failed, ev && ev.message], [true, 'the state database is locked'], 'when it cannot, the conversation says so with a historyFailed event before reload() rejects, for the page\'s Couldn\'t load messages');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('deleting a conversation whose sub-agent is open or running', async () => {
    const parent = '01a2cccc-0000-7000-8000-0000000000d1';
    const child = '01a2cccc-0000-7000-8000-0000000000d2';
    let engine = engineWith({ env: { FAKE_THREAD_CHILD: `${parent}:${child}:Hubble:active` } });
    try {
      const refused = await engine.deleteSession(parent).then(() => null, (e) => e && [e.code, e.message]);
      eq([refused, sent('thread/delete').length], [['elsewhere', 'Not deleted: its sub-agent "Hubble" is open or running.'], 0],
        'a sub-agent still running refuses the deletion, naming it by its nickname, and nothing is deleted');
    } finally { await engine.dispose(); }
    engine = engineWith({ env: { FAKE_THREAD_CHILD: `${parent}:${child}:Hubble` } });
    try {
      const kid = await engine.session(child, { cwd: '/w' });
      const refused = await engine.deleteSession(parent).then(() => null, (e) => e && [e.code, e.message]);
      eq([refused, sent('thread/delete').length], [['elsewhere', 'Not deleted: its sub-agent "Hubble" is open or running.'], 0], 'so does one open in this window');
      kid.dispose();
      const done = await engine.deleteSession(parent);
      eq([done, sent('thread/delete').map((p) => p.threadId)], [{ children: [child] }, [parent]],
        'once it is not, the conversation is deleted, and the sub-agents that go with it are named, for their plans and records to go too');
    } finally { await engine.dispose(); }
  });

  await section('a conversation Codex will not take out of its archive', async () => {
    const id = '01a2cccc-0000-7000-8000-0000000000e1';
    const lines = [];
    const engine = engineWith({ env: { FAKE_THREAD_ARCHIVED: id }, log: (l) => lines.push(l) });
    try {
      const failed = await engine.session(id, { cwd: '/w' }).then(() => null, (e) => e);
      eq([failed && failed.message, failed && failed.detail], ['Codex could not take this conversation out of its archive: the archived rollout could not be moved: permission denied',
        { warning: '1 conversation could not be unarchived; the output "Agent Tower Chat" lists them.', reason: 'the archived rollout could not be moved: permission denied' }],
      'opening fails, and the error carries the warning that counts it, as Codex\'s own unarchive does');
      eq(lines.filter((l) => l.startsWith('Could not unarchive')), [`Could not unarchive:\n  "Old work" (${id}): the archived rollout could not be moved: permission denied`], 'and the log names it and why');
    } finally { await engine.dispose(); }
  });

  await section('a wake-up in the pending list', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('one');
      const folder = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower');
      fs.mkdirSync(folder, { recursive: true });
      const at = Math.floor(Date.now() / 1000);
      fs.writeFileSync(path.join(folder, `${conv.id}.wakeup`), JSON.stringify({ thread: conv.id, everyMinutes: 30, prompt: 'Look at the build again', setAt: at, expiresAt: at + 3600 }));
      const items = (await conv.pendingItems()).filter((x) => x.kind === 'wakeUp');
      eq(items.map((x) => [x.label, x.prompt, x.armed, x.until > Date.now()]), [['Look at the build again', 'Look at the build again', true, true]],
        'a wake-up not yet due is in the pending list with its prompt, armed, which the session table keeps as the conversation\'s own alarm');
      fs.writeFileSync(path.join(folder, `${conv.id}.wakeup`), JSON.stringify({ thread: conv.id, everyMinutes: 30, prompt: 'Look at the build again', setAt: at - 7200, expiresAt: at - 60 }));
      eq((await conv.pendingItems()).filter((x) => x.kind === 'wakeUp'), [], 'one past its expiry is not');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
