// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex supervisor with every VS Code window closed: the conversation host, asked once to carry the supervisors'
 * requests out (src/agent-host/modules.js), takes the requests the Codex plugin's own MCP server writes
 * (chat/codex-plugin/agent-work-plan/hooks/plan-mcp.js, started as Codex starts it, by Agent Tower's Node launcher)
 * and carries them out, confirmed by
 * the supervisor's own work_plan_supervise_* call in its events (src/agent-host/checks.js), as the supervisor skill of
 * that plugin says. A list change and a message are carried out; a message the supervisor made no call for is refused,
 * and so is a close request in its name whose call names the relay script rather than its supervise_close tool.
 * With the Codex engine in a host started in this process, the stand-in app-server of test/fake-codex-app-server.js
 * and its part test/fake-codex/supervise-call.js, which reports a turn's call of a work_plan tool.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const modules = H('modules.js');
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const plugin = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan');
  const base = tmp('codex-sup-nowin');
  const shared = tmp('codex-sup-nowin-shared');
  const codexHome = tmp('codex-sup-nowin-home');
  const d = dirs(base);
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  /* The work plan runs in this Codex home, as the host asks before its Codex source lists 'supervise'
     (src/codex-plan-on.js): a version of the plugin installed. */
  const names = require(path.join(root, 'src', 'engines', 'codex', 'plugin-names'));
  fs.mkdirSync(path.join(names.cacheDir(codexHome), '1.0.0', '.codex-plugin'), { recursive: true });
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  let api = null, mods = null;
  const make = modules.create({ engines: ['codex'], shared, confirmMs: 2000, pollMs: 50, passMs: 100, claimLaterMs: 0, verifyMs: 4000, messagePollMs: 100,
    log: (l) => hostLog.push(l) });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000, actionMs: 1000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {},
    modules: [(a) => { api = a; mods = make(a); return mods; }], runsUnasked: () => false });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine and the supervisors listens');

  /* The plugin's MCP server, as Codex runs it for one call: it writes the request and waits for its answer. */
  const callTool = (name, args) => new Promise((resolve) => {
    const child = cp.spawn(process.execPath, [path.join(plugin, 'hooks', 'plan-mcp.js')], { cwd: plugin,
      env: { ...process.env, CODEX_HOME: codexHome, AGENT_WORK_PLAN_HOME: shared, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', () => {});
    const timer = setTimeout(() => child.kill(), 90000);
    child.on('close', () => {
      clearTimeout(timer);
      const answer = out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } }).find((a) => a.id === 2);
      const r = (answer && answer.result) || {};
      resolve({ text: ((r.content || [])[0] || {}).text || '', isError: r.isError === true });
    });
    const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/call', params: { name, arguments: args } }];
    child.stdin.end(lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n');
  });

  /* A chat window configures the host with the Codex engine, then closes. */
  const chat = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_LOG: path.join(base, 'requests.jsonl'), FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'supervise-call.js') } }],
    storageDir: base, codexSettings: () => ({}) } } });
  try {
    await chat.listSessions();
    await chat.dispose();
    await until(() => api && api.windows() === 0);
    const S = (await api.create(base, { engine: 'codex' })).id, C = (await api.create(base, { engine: 'codex' })).id, D = (await api.create(base, { engine: 'codex' })).id;
    const kS = `codex:${S}`, kC = `codex:${C}`, kD = `codex:${D}`;
    const link = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
    eq(await link.module('modules.run', { on: true }), { running: true }, 'a window asks the host to carry the supervisors\' requests out');
    await until(() => mods.supervisors.service());
    const svc = mods.supervisors.service();
    for (const k of [kC, kD]) await link.module('supervisors.panel', { op: 'tick', args: [kS, k, true] });
    eq(svc.state().table[kS].manages, [kC, kD], 'the panel makes the Codex conversation the supervisor of two others');
    link.dispose();
    await until(() => api.windows() === 0);
    eq(api.windows(), 0, 'then every window closes');

    /* The supervisor's turn calls a work_plan tool, and Codex runs the plugin's MCP server for that call. */
    const turnCalling = async (tool, args) => {
      const before = Number((svc.sessions().find((c) => c.key === kS) || {}).lastUserAt) || 0;
      await api.send(kS, `call ${JSON.stringify({ tool, arguments: args })}`);
      await until(() => (api.record(kS) || {}).status === 'idle' && (Number((svc.sessions().find((c) => c.key === kS) || {}).lastUserAt) || 0) > before);
      return callTool(tool, args);
    };
    const userTexts = (k) => ((api.events(k, 0) || { events: [] }).events).filter((e) => e.type === 'userMessage').map((e) => String(e.text || ''));

    const drop = await turnCalling('supervise_manage', { thread: S, op: 'drop', key: kD });
    eq([drop.isError, table.read(path.join(shared, 'supervisors'))[kS].manages], [false, [kC]],
      'with no window, the host carries out the Codex supervisor\'s supervise_manage request: the conversation is unticked');

    const sent = await turnCalling('supervise_relay', { thread: S, to: kC, text: 'Check the build.' });
    eq([sent.isError, sent.text.split('\n')[0]], [false, "Sent: it reached the conversation as the user's message."],
      'with no window, the host carries out its supervise_relay request, and the tool says the message reached the conversation');
    await until(() => userTexts(kC).some((t) => t.endsWith('\nCheck the build.')));
    eq(userTexts(kC).filter((t) => t.endsWith('\nCheck the build.')).length, 1, 'and the conversation it leads gets the message once, after the line naming the supervisor');

    const unasked = await callTool('supervise_relay', { thread: S, to: kC, text: 'Never called for.' });
    eq([unasked.isError, /Codex does not confirm that this conversation itself ran supervise_relay/.test(unasked.text), userTexts(kC).some((t) => t.endsWith('Never called for.'))],
      [true, true, false], 'a request the supervisor made no call for is refused, and nothing reaches the conversation');

    /* A close request from a Codex conversation has to name its tool, supervise_close: one whose call names the relay
       script, which a Codex conversation does not run, is refused. */
    const id = crypto.randomUUID();
    const relayDir = path.join(shared, 'supervisors', 'relay');
    fs.writeFileSync(path.join(relayDir, `${id}.v4.json`), JSON.stringify({ id, action: 'close', to: kC, text: '', at: Date.now(), seq: 1, steward: kS,
      term: (svc.state().leads[kC] || {}).term, caller: kS, via: 'tool', call: { tool: 'steward-relay.py', text: '', to: kC, confirmed: false } }));
    const closeFile = path.join(relayDir, `${id}.result.json`);
    await until(() => fs.existsSync(closeFile));
    let closed = null;
    try { closed = JSON.parse(fs.readFileSync(closeFile, 'utf8')); } catch (_) { closed = null; }
    eq([closed && closed.outcome, closed && closed.reason, !!api.record(kC)],
      ['refused', 'the call the request carries does not ask for what the request says', true], 'a close request in the Codex supervisor\'s name whose call names the relay script is refused');

    /* The same close made with its tool: the host takes it as the supervisor's own call and carries it out, and with no
       window, no tab of it is open anywhere, so there is none to close; with no call for it, it is refused. An open of
       another agent with a model needs no window, and gets as far as the model, which that agent does not list. */
    const byTool = await turnCalling('supervise_close', { thread: S, to: kC });
    const uncalled = await callTool('supervise_close', { thread: S, to: kC, confirmed: true });
    const opened = await turnCalling('supervise_open', { thread: S, folder: base, text: 'Start on the docs.', agent: 'codex', model: 'gpt-5.1' });
    eq([byTool.isError, byTool.text, uncalled.isError, /Codex does not confirm that this conversation itself ran supervise_close/.test(uncalled.text),
      opened.isError, /^Not done: Codex cannot start a conversation with gpt-5\.1; it can start with: /.test(opened.text)],
    [true, 'Not done: no VS Code window on this machine has a tab of it open, so there is no tab to close; it goes on in the background as before.', true, true, true, true],
    'the Codex supervisor\'s supervise_close is confirmed from its own call and carried out by the host, one it did not call is refused, and its supervise_open reaches the host\'s checks');

    /* What the plugin's supervisor skill tells the model, which the above bears out. */
    const skill = fs.readFileSync(path.join(plugin, 'skills', 'supervisor', 'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
    eq(['`agentTower.chat.runInBackground` is on', 'Agent Tower\'s background process carries out these requests, also with every VS Code window closed',
      'To close a conversation, call `supervise_close`', '`supervise_open` starts a new conversation of any agent'].filter((w) => !skill.includes(w)), [],
    'the Codex plugin\'s supervisor skill says that the background process carries the requests out with every window closed, and that the supervisor closes a tab and opens a conversation with its tools');
  } finally {
    await chat.dispose().catch(() => {});
    await host.close({});
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
