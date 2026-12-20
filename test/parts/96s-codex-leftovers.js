// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation tells the page besides its turns, tested against the stand-in app-server with
 * test/fake-codex/leftovers.js: the approval policy and sandbox it runs with; a model or effort picked here, which is
 * kept in the conversation's own settings, and one changed elsewhere, which the page follows; the four answers to a
 * file change; how a question waits (one Codex answers by itself, an MCP tool's call waiting for approval); a
 * sub-agent's request, shown in the conversation that started it; a conversation unarchived elsewhere; a rename Codex
 * cannot keep; a replay that reads a page of turns at a time; and a listed row's goal, read once the row is on the
 * screen.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'leftovers.js');
  const goalsExtra = path.join(root, 'test', 'fake-codex', 'goals.js');
  const { CHILD, EPHEMERAL, UNARCHIVED, THEN_READ } = require(extra);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-leftovers-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const channel = (env = {}) => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, ...env } });
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');

  await section('what a tool call carries', async () => {
    const mapper = require(path.join(dir, 'mapper.js'));
    eq([
      mapper.toolCallOf({ type: 'webSearch', id: 'w1', query: '', action: { type: 'openPage', url: 'https://example.com/a' } }).input,
      mapper.toolCallOf({ type: 'webSearch', id: 'w2', query: '', action: { type: 'findInPage', url: 'https://example.com/a', pattern: 'install' } }).input,
      mapper.toolCallOf({ type: 'webSearch', id: 'w3', query: 'node streams', action: { type: 'search', query: 'node streams', queries: ['node streams', 'node pipes'] } }).input,
      mapper.toolCallOf({ type: 'webSearch', id: 'w4', query: 'one' }).input,
    ], [{ query: '', url: 'https://example.com/a' }, { query: '', url: 'https://example.com/a', pattern: 'install' }, { query: 'node streams', queries: ['node streams', 'node pipes'] }, { query: 'one' }],
    'a web search says the page it opened and what it looked for there, or the queries it ran');
    eq([mapper.toolCallOf({ type: 'sleep', id: 's1', durationMs: 4000 }).input, mapper.toolCallOf({ type: 'imageGeneration', id: 'g1', revisedPrompt: 'A red fox' }).input],
      [{ durationMs: 4000 }, { prompt: 'A red fox' }], 'a sleep says how long, and a generated image the prompt Codex used');
    eq([
      mapper.toolResultOf({ type: 'imageGeneration', id: 'g1', status: 'completed', savedPath: '/w/.codex/fox.png' }),
      mapper.toolResultOf({ type: 'imageGeneration', id: 'g2', status: 'failed', failure: { message: 'The prompt was refused' } }),
      mapper.toolResultOf({ type: 'mcpToolCall', id: 'm1', server: 'db', tool: 'q', status: 'completed', result: { content: [], structuredContent: { rows: 2 } } }),
    ], [{ id: 'g1', content: '/w/.codex/fox.png', isError: false, display: { image: { path: '/w/.codex/fox.png' } } }, { id: 'g2', content: 'The prompt was refused', isError: true }, { id: 'm1', content: '{"rows":2}', isError: false, display: { mcp: { content: [], structuredContent: { rows: 2 } } } }],
    'a generated image\'s result is where Codex saved it or why it failed, and an MCP tool that answers with structured content alone shows that');
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'a1', text: '', phase: 'commentary' } });
    m.handle('item/agentMessage/delta', { threadId: 'th', turnId: 't1', itemId: 'a1', delta: 'Looking at it.' });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'a1', text: 'Looking at it.', phase: 'commentary' } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'a2', text: 'Done.', phase: 'final_answer' } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'a3', text: 'Old model.' } });
    eq(got.filter((e) => e.type === 'text').map((e) => [e.delta, e.phase]), [['Looking at it.', 'commentary'], ['Done.', 'final_answer'], ['Old model.', undefined]],
      'a reply\'s text says whether Codex calls it commentary or the answer, live, and nothing when Codex does not say');
    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [{ type: 'agentMessage', id: 'a1', text: 'Narrating.', phase: 'commentary' }] }] });
    eq(replay.filter((e) => e.type === 'text').map((e) => e.phase), ['commentary'], 'and in a replay');
  });

  const engine = createEngine({ channels: () => [channel()], env: process.env });
  try {
    await section('the approval policy and sandbox', async () => {
      const conv = await engine.createSession('/w');
      const sandbox = { type: 'readOnly', networkAccess: false };
      eq(conv.policy(), { approvalPolicy: 'on-request', sandbox, approvalsReviewer: 'user' }, 'policy() is the approval policy, sandbox and reviewer Codex reported when the conversation started');
      const mode = conv.options().find((o) => o.id === 'mode');
      eq([mode.value, mode.values.find((v) => v.value === 'ask').description], ['ask', 'Always ask to edit external files and use the internet'],
        'a read-only sandbox is Ask for approval, described as Codex\'s menu describes it');
      await conv.setOption('mode', 'full-access');
      eq(conv.policy(), { approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' }, approvalsReviewer: 'user', profile: ':danger-full-access' }, 'a mode gives its own policy, sandbox and reviewer');
      eq(conv.remoteFields.includes('policy'), true, 'and a window reads it through the conversation host, as it reads runsUnasked');
      conv.dispose();
    });

    await section('a model or effort picked here, and one changed elsewhere', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.setModel('codex/gpt-mini');
      await conv.setOption('effort', 'low');
      await until(() => sent('thread/settings/update').filter((p) => p.threadId === conv.id).length >= 2);
      eq(sent('thread/settings/update').filter((p) => p.threadId === conv.id), [{ threadId: conv.id, model: 'gpt-mini', effort: 'medium' }, { threadId: conv.id, model: 'gpt-mini', effort: 'low' }],
        'a model or effort picked here goes into the conversation\'s own settings at once, so a reload before the next message keeps it');
      await conv.setModel('codex/gpt-test');
      const before = evs.filter((e) => e.type === 'options').length;
      await conv.send('settings-elsewhere');
      eq([conv.getModel(), conv.options().find((o) => o.id === 'effort').value, evs.filter((e) => e.type === 'options').length > before],
        ['codex/gpt-mini', 'low', true], 'a model and effort another client sets become the conversation\'s, and its options are sent again');
      conv.dispose();
    });

    await section('an answer read together with the lines after it', async () => {
      /* The stand-in writes a thread/settings/update's answer, the settings another client sets right after it and
         the name THEN_READ in one write, and with FAKE_CODEX_ONE_WRITE a turn's answer and all of its turn in one
         write, so that the engine reads each in one chunk, as it does when it is slow to read. */
      const oneLog = path.join(tmp('codex-one-read-log'), 'requests.jsonl');
      const oneSent = (method) => readJsonLines(oneLog).filter((r) => r.method === method).map((r) => r.params);
      const then = JSON.stringify({ model: 'gpt-test', effort: 'high' });
      const effortOf = (conv) => conv.options().find((o) => o.id === 'effort').value;
      const allRead = (evs) => until(() => evs.some((e) => e.type === 'title' && e.title === THEN_READ));
      const took = createEngine({ channels: () => [channel({ FAKE_CODEX_LOG: oneLog, FAKE_CODEX_SETTINGS_THEN: then })], env: process.env });
      try {
        const conv = await took.createSession('/w');
        const evs = watch(conv);
        await conv.setModel('codex/gpt-mini');
        await allRead(evs);
        eq([conv.getModel(), effortOf(conv)], ['codex/gpt-test', 'high'],
          'a model and effort another client sets right after Codex took the ones picked here become the conversation\'s, read in the same chunk as that answer');
        conv.dispose();
      } finally { await took.dispose(); }
      const refused = createEngine({ channels: () => [channel({ FAKE_CODEX_LOG: oneLog, FAKE_CODEX_SETTINGS_THEN: then, FAKE_CODEX_SETTINGS_REFUSE: '1', FAKE_CODEX_ONE_WRITE: '1' })],
        env: process.env });
      try {
        const conv = await refused.createSession('/w');
        const evs = watch(conv);
        await conv.setModel('codex/gpt-mini');
        await allRead(evs);
        eq([conv.getModel(), effortOf(conv)], ['codex/gpt-mini', 'medium'],
          'a pick Codex refused to keep is not taken as kept: what another client sets after the refusal does not undo it');
        await conv.send('settings-elsewhere');
        eq([oneSent('turn/start').filter((p) => p.threadId === conv.id).map((p) => [p.model, p.effort]), conv.getModel(), effortOf(conv)],
          [[['gpt-mini', 'medium']], 'codex/gpt-mini', 'low'],
          'the next message carries that pick, and the settings another client sets after Codex took the message become the conversation\'s, read in the same chunk as its answer');
        conv.dispose();
      } finally { await refused.dispose(); }
    });

    await section('a mode another client sets right after Codex took the one picked here', async () => {
      /* The stand-in writes a thread/settings/update's answer and another client's settings right after it in one
         write: Full access, set elsewhere after Codex took Approve for me picked here. */
      const modeLog = path.join(tmp('codex-mode-read-log'), 'requests.jsonl');
      const then = JSON.stringify({ approvalPolicy: 'never', sandboxPolicy: { type: 'dangerFullAccess' }, approvalsReviewer: 'user' });
      const modeOf = (conv) => conv.options().find((o) => o.id === 'mode').value;
      const allRead = (evs) => until(() => evs.some((e) => e.type === 'title' && e.title === THEN_READ));
      const eng = createEngine({ channels: () => [channel({ FAKE_CODEX_LOG: modeLog, FAKE_CODEX_SETTINGS_THEN: then })], env: process.env });
      try {
        const conv = await eng.createSession('/w');
        const evs = watch(conv);
        await conv.setOption('mode', 'auto-review');
        await allRead(evs);
        const asked = readJsonLines(modeLog).filter((r) => r.method === 'thread/settings/update' && r.params.threadId === conv.id).map((r) => r.params.approvalsReviewer);
        eq([asked, modeOf(conv)], [['auto_review'], 'full-access'],
          'a mode another client sets right after Codex took the one picked here becomes the conversation\'s, read in the same chunk as that answer');
        conv.dispose();
      } finally { await eng.dispose(); }
    });

    await section('a file change\'s answers', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('edit-choice');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq([ask.request.choices.map((c) => c.id), /under \/w\/src for the rest of the conversation/.test(ask.request.detail || '')],
        [['accept', 'acceptForSession', 'decline', 'cancel'], false], 'a file change offers Codex\'s four answers, and, as Codex\'s panel, says nothing of a folder Codex asks to write anywhere under');
      conv.respondPermission(ask.requestId, 'cancel');
      await end;
      eq([replyOf(evs), evs.find((e) => e.type === 'permissionSettled')], ['The file change was told cancel.', { type: 'permissionSettled', requestId: ask.requestId, decision: 'deny', choice: 'cancel' }],
        'No, and stop the turn reaches Codex as its cancel');
      conv.dispose();
    });

    await section('how a question waits', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      let end = conv.send('nonblocking');
      await until(() => evs.some((e) => e.type === 'question'));
      const q = evs.find((e) => e.type === 'question');
      eq([q.blocking, q.autoResolveMs, conv.status], [false, 30000, 'working'],
        'a question Codex answers by itself when nobody does says so, with its countdown, and leaves the conversation working');
      conv.respondQuestion(q.requestId, { action: 'accept', content: { pick: 'b' } });
      await end;
      eq(replyOf(evs), 'Picked b.', 'it can still be answered');

      evs.length = 0;
      end = conv.send('mcp-approval');
      await until(() => evs.some((e) => e.type === 'permission'));
      const m = evs.find((e) => e.type === 'permission');
      eq([m.request.tool, m.request.choices.map((c) => c.id), conv.status, conv.waitingKind, conv.waitingTool], ['mcp__docs__search', ['accept', 'decline'], 'waiting', 'permission', 'mcp__docs__search'],
        'Codex asking to approve an MCP tool\'s call is waiting for a permission, named as Codex\'s hooks name the tool');
      conv.respondPermission(m.requestId, 'accept');
      await end;
      eq(replyOf(evs), 'The tool call was accept.', 'and accepting it approves the call');
      conv.dispose();
    });

    await section('a sub-agent\'s request', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('subagent');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq([ask.subagent, ask.request.command, conv.status], [{ childId: CHILD, title: 'Check the tests' }, 'make test', 'waiting'],
        'an approval a sub-agent asks for is shown in the conversation that started it, naming the sub-agent');
      conv.respondPermission(ask.requestId, 'allowOnce');
      await end;
      eq(replyOf(evs), 'The sub-agent was told accept.', 'and the answer reaches the sub-agent');
      conv.dispose();
    });

    await section('a conversation unarchived elsewhere', async () => {
      const conv = await engine.createSession('/w');
      const heard = [];
      const sub = engine.onDidChangeSessions((ev) => heard.push(ev));
      await conv.send('unarchived');
      await until(() => heard.some((ev) => ev.sessionId === UNARCHIVED));
      sub.dispose();
      eq(heard.some((ev) => ev.sessionId === UNARCHIVED), true, 'a conversation taken out of Codex\'s archive elsewhere has the list read again');
      conv.dispose();
    });

    await section('a rename Codex cannot keep', async () => {
      let err = null;
      try { await engine.renameSession(EPHEMERAL, 'New name'); } catch (e) { err = e; }
      eq(err && [err.code, err.message], ['unsupported', 'This conversation cannot be renamed: Codex keeps no record of it to hold the name.'],
        'renaming a conversation Codex keeps nothing of is refused in words the user can read');
    });

    await section('a replay', async () => {
      const id = '01a2bbbb-0000-7000-8000-0000000000b1';
      const conv = await engine.session(id, { cwd: '/w' });
      const events = await conv.history();
      const lists = sent('thread/turns/list').filter((p) => p.threadId === id);
      eq([events.filter((e) => e.type === 'userMessage').map((e) => e.text), events.filter((e) => e.type === 'text').map((e) => e.delta)], [['Earlier question'], ['Earlier answer']],
        'a conversation opened again replays its turns');
      eq([lists.length > 0 && lists.every((p) => p.itemsView === 'full'), sent('thread/read').filter((p) => p.threadId === id && p.includeTurns === true).length],
        [true, 0], 'read a page of turns at a time with every item, not with the thread/read that Codex marks deprecated');
      eq((await engine.userMessages(id)).map((m) => m.text), ['Earlier question'], 'the user\'s messages are read the same way');
      conv.dispose();
      const old = createEngine({ channels: () => [{ ...channel(), env: { FAKE_CODEX_LOG: log } }], env: process.env });
      try {
        const replay = await old.readHistory(id);
        eq([replay.filter((e) => e.type === 'userMessage').map((e) => e.text), sent('thread/read').filter((p) => p.threadId === id && p.includeTurns === true).length > 0],
          [[], true], 'an app-server without thread/turns/list is read the old way');
      } finally { await old.dispose(); }
    });
  } finally {
    await engine.dispose();
  }

  await section('a supervisor\'s choice for a conversation no window shows', async () => {
    const storageDir = tmp('codex-leftovers-storage');
    const kept = createEngine({ channels: () => [channel()], env: process.env, storageDir });
    try {
      const id = '01a2bbbb-0000-7000-8000-0000000000b2';
      eq([await kept.keepSupervisorChoice(id, { model: 'codex/gpt-mini', effort: 'low' }), await kept.keepSupervisorChoice('ses_x', { model: 'gpt-mini' })], [true, false],
        'a supervisor\'s model and effort are kept for a Codex conversation, and not for an id that is not one');
      const conv = await kept.session(id, { cwd: '/w' });
      await until(() => conv.getModel() === 'codex/gpt-mini' && sent('thread/settings/update').filter((p) => p.threadId === id).some((p) => p.effort === 'low'));
      const last = sent('thread/settings/update').filter((p) => p.threadId === id).pop();
      eq([conv.getModel(), conv.options().find((o) => o.id === 'effort').value, last], ['codex/gpt-mini', 'low', { threadId: id, model: 'gpt-mini', effort: 'low' }],
        'opening it sets them, and they go into the conversation\'s own settings');
      const file = path.join(storageDir, 'supervisor-choices.json');
      eq(id in JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}'), false, 'then the kept choice goes');
      conv.dispose();
    } finally { await kept.dispose(); }
  });

  await section('Sign in link', async () => {
    const account = require(path.join(dir, 'account.js'));
    const out = { read: true, account: null, requiresOpenaiAuth: true };
    eq([account.viewOf({ state: out }).links, account.viewOf({ state: out, channel: 'Work' }).links],
      [[{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['codex'] }], [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['codex', 'Work'] }]],
      'signed out, the part has a Sign in link, for the channel it names, as Claude Code\'s part has one');
  });

  await section('the work plan plugin', async () => {
    const plugin = require(path.join(dir, 'plugin.js'));
    const status = require(path.join(dir, 'status.js'));
    const home = tmp('codex-leftovers-plugin-home');
    const want = plugin.pluginVersion();
    const copy = path.join(home, 'plugins', 'cache', 'agent-tower', 'agent-work-plan', want);
    fs.mkdirSync(path.join(copy, '.codex-plugin'), { recursive: true });
    fs.writeFileSync(path.join(copy, plugin.DIGEST_FILE), `${plugin.sourceDigest()}\n${plugin.SHIPPED}\n`);
    fs.writeFileSync(path.join(home, 'config.toml'), '[plugins."agent-work-plan@agent-tower"]\nenabled = true\n');
    eq(status.pluginLine(home), `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); the same as the copy Agent Tower ships (${want})`,
      'Show Status says when the copy Codex loads is the one Agent Tower ships, and which version that is');
    fs.writeFileSync(path.join(copy, plugin.DIGEST_FILE), 'another digest\npython3\n');
    eq(status.pluginLine(home), `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); NOT the copy Agent Tower ships (files differ: Agent Tower ships ${want})`,
      'and when it is not, why');
    eq([status.shown('C:\\hostedtoolcache\\node\\node.exe'), status.shown('/opt/my tools/codex'), status.shown('')], ['C:\\hostedtoolcache\\node\\node.exe', '"/opt/my tools/codex"', '""'],
      'Show Status writes a Windows path as it is and quotes only an argument with a space or a quote in it');
    /* Windows writes a folder with an 8.3 short name too, and only the native realpath gives its long name: a stand-in
       for it shows which one the comparison uses. The stand-in gives what the native one gives for the long name, since
       the temporary folder it lies in may itself be written with a short name, as on GitHub's Windows runners. */
    const native = fs.realpathSync.native;
    const long = tmp('codex-leftovers-long-name');
    const short = path.join(path.dirname(long), 'LONGNA~1');
    fs.realpathSync.native = (p, ...rest) => (path.resolve(String(p)) === short ? native(long, ...rest) : native(p, ...rest));
    try {
      eq(plugin.samePath(short, long), true, 'a marketplace folder written with its short name is the same folder as with its long one');
    } finally { fs.realpathSync.native = native; }
    const hooks = JSON.parse(fs.readFileSync(path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'hooks.json'), 'utf8')).hooks;
    eq((hooks.Interrupt || []).flatMap((g) => g.hooks || []).filter((h) => !(h.timeout <= 3)).map((h) => h.timeout), [],
      'an Interrupt hook takes 3 seconds at most, the most Codex gives one, so Codex has no warning to repeat each turn');
  });

  await section('the skill list beside a conversation\'s plan', async () => {
    const sl = require(path.join(dir, 'skill-list.js'));
    const md = path.join(tmp('codex-leftovers-skills'), 'deploy', 'SKILL.md');
    fs.mkdirSync(path.dirname(md), { recursive: true });
    fs.writeFileSync(md, '---\nname: deploy\ndescription: Deploys the site\n---\n');
    const skills = [{ name: 'deploy', path: md, enabled: true, description: 'Deploys the site' }, { name: 'gone', path: '/nowhere/SKILL.md', enabled: true, description: 'x' },
      { name: 'off', path: md, enabled: false, description: 'x' }];
    const usable = sl.usable({ skills });
    const shown = { features: { omit_skill_descriptions: false } };
    eq([usable.map((s) => s.name), sl.judge(usable, {}, 400000).fits, sl.judge(usable, { ...shown, skills: { max_context_tokens: 1000 } }).fits,
      sl.judge(usable, { ...shown, skills: { max_context_tokens: 5 } }).fits, sl.judge(usable, shown, 0)],
    [['deploy'], false, true, false, null],
    'before a turn the fit follows Codex\'s renderer: names only by default, whole descriptions within the budget, and no judgement without a budget');
    const line = (text) => JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: `<skills_instructions>\n${text}\n</skills_instructions>` }] } });
    eq([sl.judgeFromCatalog(usable, sl.lastCatalog(line(`- deploy: Deploys the site (file: ${md})`))).fits,
      sl.judgeFromCatalog(usable, sl.lastCatalog(`${line(`- deploy: Deploys the site (file: ${md})`)}\n${line(`- deploy: Deploys... (file: ${md})`)}`)).fits],
    [true, false], 'after one, the list Codex last gave the model decides, and a shortened description does not fit');

    const agentTowerHome = tmp('codex-leftovers-agent-tower');
    const codexHome = tmp('codex-leftovers-codex-home');
    const rollout = path.join(tmp('codex-leftovers-rollout'), 'rollout.jsonl');
    fs.writeFileSync(rollout, `${line(`- deploy: Deploys the site (file: ${md})`)}\n`);
    const env = { CODEX_HOME: codexHome, FAKE_CODEX_SKILL_LIST: JSON.stringify(skills), FAKE_CODEX_CONFIG: JSON.stringify(shown), FAKE_CODEX_ROLLOUT: rollout };
    const listed = async (aph) => {
      const e = createEngine({ channels: () => [channel(env)], env: process.env, agentTowerHome: aph });
      try {
        const conv = await e.createSession('/w');
        await e._writeSkillList(conv.id);
        const file = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', `${conv.id}.skills`);
        return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
      } finally { await e.dispose(); }
    };
    const got = await listed(agentTowerHome);
    eq(got && [got.format, got.agent, got.fits, got.skills], [1, 'codex', true, [{ name: 'deploy', path: md }]],
      'each open conversation gets its usable skills beside its plan, with whether Codex shows them whole');

    /* An engine of its own for each case, with the stand-in's answers in `more` and its context in `ctx`; fn(engine,
       conversation, file of its list). */
    const planDir = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower');
    const withConv = async (more, ctx, fn) => {
      const e = createEngine({ channels: () => [channel({ ...env, ...more })], env: process.env, agentTowerHome, skillListTiming: { tickMs: 0 }, ...ctx });
      try {
        const conv = await e.createSession('/w');
        const file = path.join(planDir, `${conv.id}.skills`);
        /* The stand-in gives the same id to the first conversation of each app-server: an earlier case's list goes. */
        try { fs.unlinkSync(file); } catch (_) { /* none */ }
        await fn(e, conv, file);
      } finally { await e.dispose(); }
    };
    const readList = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
    const writePluginConfig = (c) => { fs.mkdirSync(planDir, { recursive: true }); fs.writeFileSync(path.join(planDir, 'config.json'), JSON.stringify(c)); };
    for (const [c, why] of [[{ enabled: false, unloaded: false }, 'the token mode or its switch turns the work plan off'], [{ enabled: false, unloaded: true }, 'Interface features unloads the plugin']]) {
      writePluginConfig(c);
      await withConv({}, {}, async (e, conv, file) => {
        eq([await e._writeSkillList(conv.id), fs.existsSync(file)], [null, false], `no skill list is written while ${why}`);
      });
    }
    writePluginConfig({ enabled: true, unloaded: false });
    await withConv({}, { codexSettings: () => ({ trusted: false }) }, async (e, conv, file) => {
      eq([await e._writeSkillList(conv.id), fs.existsSync(file)], [null, false], 'nor while the window\'s workspace is not trusted');
    });
    await withConv({}, {}, async (e, conv, file) => {
      eq(!!(await e._writeSkillList(conv.id)) && readList(file).fits, true, 'and one is written once the plugin\'s settings have the work plan on');
    });

    /* Before the first turn Codex keeps no rollout: the list is judged from config.toml. */
    await withConv({ FAKE_CODEX_ROLLOUT: '', FAKE_CODEX_CONFIG: JSON.stringify({ ...shown, skills: { max_context_tokens: 1000 } }) }, {}, async (e, conv, file) => {
      const r = await e._writeSkillList(conv.id);
      const l = readList(file);
      eq([!!r, l && l.fits, l && /Codex's 1000 tokens/.test(l.why)], [true, true, true], 'a conversation with no rollout yet gets its list, judged from config.toml');
    });

    /* The last list Codex gave lies more than 4 MB before the rollout's end. */
    const longRollout = path.join(tmp('codex-leftovers-long-rollout'), 'rollout.jsonl');
    const filler = `${JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: 'x'.repeat(1000) } })}\n`;
    fs.writeFileSync(longRollout, `${line(`- deploy: Deploys... (file: ${md})`)}\n${filler.repeat(Math.ceil((4.5 * 1024 * 1024) / filler.length))}`);
    await withConv({ FAKE_CODEX_ROLLOUT: longRollout, FAKE_CODEX_CONFIG: JSON.stringify({ ...shown, skills: { max_context_tokens: 1000 } }) }, {}, async (e, conv, file) => {
      await e._writeSkillList(conv.id);
      const l = readList(file);
      eq(l && [l.fits, /the list Codex last gave the model shortens/.test(l.why)], [false, true],
        'the last list Codex gave is found however far before the rollout\'s end it is, and decides');
    });

    /* A conversation left idle is looked at again a minute after the last look. */
    const idleRollout = path.join(tmp('codex-leftovers-idle-rollout'), 'rollout.jsonl');
    fs.writeFileSync(idleRollout, `${line(`- deploy: Deploys the site (file: ${md})`)}\n`);
    let clock = Date.now();
    await withConv({ FAKE_CODEX_ROLLOUT: idleRollout }, { now: () => clock }, async (e, conv, file) => {
      await e._writeSkillList(conv.id);
      const first = readList(file);
      fs.appendFileSync(idleRollout, `${line(`- deploy: Deploys... (file: ${md})`)}\n`);
      clock += 30000;
      await e._skillListPass();
      const early = readList(file);
      clock += 31000;
      await e._skillListPass();
      const later = readList(file);
      eq([first.fits, early.fits, later.fits], [true, true, false], 'the timer looks at an idle conversation again once a minute has passed since the last look, and not before');
    });
  });

  await section('an approval asked for in another window', async () => {
    const wm = require(path.join(dir, 'waiting-marks.js'));
    const codexHome = tmp('codex-leftovers-marks-home');
    const marksDir = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', 'waiting');
    fs.mkdirSync(marksDir, { recursive: true });
    /* The stand-in lists this one, idle, for the folder /old-project, as last written at 1797000100 s. */
    const listedId = '01a2ffff-0000-7000-8000-0000000000f0';
    const written = 1797000100000;
    const mark = (id, at, tool, key = 'a1b2c3d4e5f60718') => fs.writeFileSync(path.join(marksDir, `${id}.${key}.json`), JSON.stringify({ at, session: id, thread: id, turn: 't', tool }));
    eq([wm.currentMark([{ at: written - 60000, tool: 'Bash' }], written), wm.currentMark([{ at: written + 1000, tool: 'Bash' }], written)],
      [null, { at: written + 1000, tool: 'Bash' }], 'a mark counts until the conversation is written after it, as it is once the call goes on');
    mark(listedId, written + 1000, 'Bash');
    const e = createEngine({ channels: () => [channel({ CODEX_HOME: codexHome })], env: process.env, waitingPollMs: 50, now: () => written + 5000 });
    try {
      /* The stand-in's thread/read says a conversation whose folder is gone went on in /w, and the engine lists only rows
         in the window's folders. */
      const row = (await e.listSessions({ folders: ['/old-project', '/w'] })).find((r) => r.id === listedId);
      eq(row && [row.status, row.waitingFor], ['waiting', { kind: 'permission', tool: 'Bash' }],
        'a conversation another window or the terminal interface has asking for an approval is listed as waiting for it');
      const heard = [];
      const sub = e.onDidChangeSessions((ev) => heard.push(ev));
      fs.rmSync(path.join(marksDir, `${listedId}.a1b2c3d4e5f60718.json`));
      await until(() => heard.some((ev) => ev.sessionId === listedId));
      sub.dispose();
      const again = (await e.listSessions({ folders: ['/old-project', '/w'] })).find((r) => r.id === listedId);
      eq([heard.some((ev) => ev.sessionId === listedId), again && again.status, again && again.waitingFor], [true, 'idle', undefined],
        'once its mark goes the list is told, and the row is as Codex lists it again');
    } finally { await e.dispose(); }
  });

  await section('what the work plan adds to the context', async () => {
    const page = require(path.join(dir, 'page-info.js'));
    const dev = (text) => JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text }] } });
    const plan = (rows) => `This conversation's work plan (${rows}). Only open rows are shown.`;
    const rollout = path.join(tmp('codex-leftovers-plan-rollout'), 'rollout.jsonl');
    fs.writeFileSync(rollout, [dev(plan('1 doing')), JSON.stringify({ type: 'compacted', payload: { message: 'summary' } }), dev(plan('2 doing')), dev(plan('3 open')),
      JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: plan('typed') }] } })].join('\n') + '\n');
    const got = page.planInjections(rollout);
    eq([got.count, got.chars, got.sinceCompaction], [2, plan('2 doing').length + plan('3 open').length, true],
      'the plan the plugin gave the model is counted back to the last compaction, and a user\'s own text is not');
    eq(page.planLine(got, 2000), `injected 2 times since the last compaction: ${got.chars} characters, about ${Math.round(got.chars / 4)} tokens, ${Math.round(100 * Math.round(got.chars / 4) / 2000)}% of the 2,000 in context`,
      'as the information box says it, with its share of the context');
    const e = createEngine({ channels: () => [channel({ FAKE_CODEX_ROLLOUT: rollout })], env: process.env });
    try {
      const conv = await e.createSession('/w');
      const row = (await conv.info()).find((r) => r.label === 'Work plan');
      eq(row && row.value.startsWith('injected 2 times since the last compaction'), true, 'and the information box of a Codex conversation has that row');
      conv.dispose();
    } finally { await e.dispose(); }
  });

  await section('a listed row\'s goal, once its row is on the screen', async () => {
    const goalsFile = path.join(tmp('codex-leftovers-goals'), 'goals.json');
    const listedId = '01a2ffff-0000-7000-8000-000000000001';
    fs.writeFileSync(goalsFile, JSON.stringify({ [listedId]: { threadId: listedId, objective: 'Keep the build green', status: 'paused', tokenBudget: null, tokensUsed: 10,
      timeUsedSeconds: 1, createdAt: 1797000000, updatedAt: 1797000050 } }));
    const withGoals = createEngine({ channels: () => [channel({ FAKE_CODEX_EXTRA: [extra, goalsExtra].join(path.delimiter), FAKE_CODEX_GOALS: goalsFile })], env: process.env,
      listReuseMs: 0, quietListMs: 0 });
    try {
      const first = (await withGoals.listSessions()).find((r) => r.id === listedId);
      await withGoals.goalsOnScreen([listedId], 'window');
      await withGoals._goalReads();
      const row = (await withGoals.listSessions()).find((r) => r.id === listedId);
      eq([!!first && 'goal' in first, row && row.goal && [row.goal.status, row.goal.objective]], [false, ['paused', 'Keep the build green']],
        'a row listed before it is on the screen has no goal; once the row is on the screen its goal is read, and the next listing includes it');
    } finally { await withGoals.dispose(); }
  });
};
