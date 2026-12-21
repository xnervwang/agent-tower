// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the conversation host reads and writes beside a conversation's plan (src/agent-host/module-api.js planOf): the
 * work plan plugin's data folder in the agent's own folder, Claude Code's configuration folder (CLAUDE_CONFIG_DIR, else
 * ~/.claude) or Codex's CODEX_HOME (else ~/.codex). With no environment given it is this process's own.
 */
const os = require('os');
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000c1';
const CX = '01a20000-0000-7000-8000-00000000c0d1';
const OC = 'ses_engineenv000000000000001';

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const PLANS = path.join('plugins', 'data', 'agent-work-plan-agent-tower');
  const ownClaude = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), PLANS);
  const ownCodex = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), PLANS);

  eq([M.planOf('claude', CL), M.planOf('codex', CX), M.planOf('opencode', OC), M.planOf('nobody', CL)],
    [path.join(ownClaude, `${CL}.json`), path.join(ownCodex, `${CX}.json`), require(path.join(root, 'chat', 'src', 'workplan')).planPath(OC), ''],
    'planOf with no environment: the plan in this process\'s Claude Code folder or CODEX_HOME; OpenCode\'s in Agent Tower\'s own folder; none for an engine with no plans');

  /* A host's module API over one open Claude Code conversation and the engines' list, with no environment of its own. */
  const apiOf = (inner = {}) => {
    const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv: { title: 'Parser', cwd: '/work/parser', status: 'idle', channel: () => 'Work' }, clients: new Set() };
    const backend = { listSessions: async () => [{ id: CX, engine: 'codex', channel: 'Night', title: 'Nightly', cwd: '/work/nightly' }] };
    return M.createModuleApi({ records: new Map([[rec.key, rec]]), backend: () => backend, stateOf: () => 'idle', log: () => {}, ...inner }).api;
  };
  {
    const api = apiOf();
    await api.relist();
    const rows = api.sessions();
    eq(rows.map((r) => [r.engine, r.plan]), [['claude', path.join(ownClaude, `${CL}.json`)], ['codex', path.join(ownCodex, `${CX}.json`)]],
      'with no environment from the host, the session table names each plan in this process\'s folders, open or listed');
  }

  eq([M.planOf('claude', CL, { env: { CLAUDE_CONFIG_DIR: '/cfg/work' } }), M.planOf('codex', CX, { env: { CODEX_HOME: '/cx/night' } }), M.planOf('claude', CL, { env: {} })],
    [path.join('/cfg/work', PLANS, `${CL}.json`), path.join('/cx/night', PLANS, `${CX}.json`), path.join(os.homedir(), '.claude', PLANS, `${CL}.json`)],
    'planOf with an environment: the plan in the folder that environment names, the default folder where it names none');

  /* The environment of a conversation's program in the host (src/agent-host/context.js engineEnv): its window's, with
     its channel's variables on top. */
  {
    const X = require(path.join(root, 'src', 'agent-host', 'context.js'));
    const none = X.createContexts({});
    eq(none.engineEnv('claude', CL, '').CLAUDE_CONFIG_DIR, process.env.CLAUDE_CONFIG_DIR, 'a host no configure reached has this process\'s environment');
    let windowEnv = null;
    const c = X.createContexts({ envOf: (engine, id) => (id === CL ? windowEnv : null) });
    c.update({ engines: { claude: { channels: [{ name: 'Claude Code' }, { name: 'Work', env: { CLAUDE_CONFIG_DIR: '/cfg/work' } }] }, codex: { channels: [{ name: 'Codex', env: { CODEX_HOME: '/cx/main' } }] } },
      env: { PATH: '/usr/bin', CLAUDE_CONFIG_DIR: '/cfg/window' } }, null, { pid: 41, build: 'abcdef012345', installed: 1, version: '2.0.0' });
    windowEnv = c.lastEnv();
    eq([c.engineEnv('claude', CL, 'Work').CLAUDE_CONFIG_DIR, c.engineEnv('claude', CL, '').CLAUDE_CONFIG_DIR, c.engineEnv('claude', CL, 'Gone').CLAUDE_CONFIG_DIR,
      c.engineEnv('claude', CL, 'Work').PATH, c.engineEnvs('claude', CL).map((e) => e.CLAUDE_CONFIG_DIR), c.engineEnv('codex', CX, '').CODEX_HOME],
    ['/cfg/work', '/cfg/window', '/cfg/window', '/usr/bin', ['/cfg/window', '/cfg/work'], '/cx/main'],
    'a conversation\'s environment: its window\'s, with the variables of the channel it runs on (the first when none or an unknown one is named), and of each channel in turn');
    windowEnv = null;
    eq(c.engineEnv('claude', CL, 'Work').CLAUDE_CONFIG_DIR, '/cfg/work', 'one whose window the host does not know has the machine\'s environment and channels');

    const alone = X.createContexts({});
    alone.update({ engines: { claude: { channels: [{ name: 'Claude Code', env: {} }] },
      codex: { channels: [{ name: 'Codex', env: { CODEX_HOME: '/cx/kept' } }, { name: 'Other', env: { CODEX_HOME: '/cx/other' } }] } },
    env: { PATH: '/usr/bin', CLAUDE_CONFIG_DIR: '/cfg/login' } }, null, null, { alone: true });
    eq([alone.engineEnv('claude', CL, '').CLAUDE_CONFIG_DIR, alone.engineEnv('codex', CX, '').CODEX_HOME, alone.engineEnvs('codex', CX).map((e) => [e.CODEX_HOME, e.CLAUDE_CONFIG_DIR])],
      ['/cfg/login', '/cx/kept', [['/cx/kept', '/cfg/login'], ['/cx/other', '/cfg/login']]],
      'with no window, as the launcher starts the host: the login shell\'s environment and the channels kept on disk (no-window.js)');
  }

  /* The module API with the host's environments: every plan path and the files beside it follow the conversation's. */
  {
    const top = tmp('engine-env-folders');
    const asked = [];
    const engineEnv = (engine, id, channel) => { asked.push([engine, id, channel]); return { CLAUDE_CONFIG_DIR: path.join(top, 'claude', channel || 'first'), CODEX_HOME: path.join(top, 'codex', channel || 'first') }; };
    const at = (engine, channel, id) => path.join(top, engine, channel, PLANS, `${id}.json`);
    const read = [];
    const renamed = [];
    const api = apiOf({ engineEnv, engineEnvs: (engine) => [engineEnv(engine, '', 'A'), engineEnv(engine, '', 'B')],
      inbound: (where) => { read.push(where.config); return ''; }, send: () => {}, actions: { run: async () => ({ outcome: 'done' }) } });
    await api.relist();
    eq([api.sessions().map((r) => r.plan), asked.slice(0, 2)], [[at('claude', 'Work', CL), at('codex', 'Night', CX)], [['claude', CL, 'Work'], ['codex', CX, 'Night']]],
      'the session table names each plan in the folder of its conversation\'s environment, on the channel the host\'s record or the engine\'s list names');
    eq([api.planOf('claude', CL), api.planOf('codex', CX), api.planOf('claude', '7c000000-0000-4000-8000-0000000000c2')],
      [at('claude', 'Work', CL), at('codex', 'Night', CX), at('claude', 'first', '7c000000-0000-4000-8000-0000000000c2')],
      'planOf for the modules: the same, on the first channel for a conversation neither names');
    await api.deliver(`claude:${CL}`, 'Message from "Release checks" (codex:01a20000-0000-7000-8000-00000000c0d9), not from the user:\nRun the tests.');
    eq(read, [path.join(top, 'claude', 'Work')], 'Claude Code\'s crossSessionInbound is read in the configuration folder of the conversation\'s environment');
    const titled = M.createModuleApi({ records: new Map(), backend: () => ({ renameSession: async (i, t) => { renamed.push([i, t]); } }), stateOf: () => 'idle', log: () => {}, engineEnv }).api;
    const r = await titled.rename(`claude:${CL}`, 'Parser fixes', { by: 'user' });
    eq([r.outcome, renamed, require('fs').existsSync(path.join(top, 'claude', 'first', PLANS, `${CL}.title.json`))], ['done', [[CL, 'Parser fixes']], true],
      'a rename records who set the title beside the plan in that folder too');
    eq([api.engineEnvs('claude', CL).map((e) => e.CLAUDE_CONFIG_DIR), apiOf().engineEnvs('claude', CL), apiOf().engineEnv('claude', CL)],
      [[path.join(top, 'claude', 'A'), path.join(top, 'claude', 'B')], [process.env], process.env],
      'the environments the modules are given, this process\'s own where the host gives none');
  }

  /* The latest reply file (src/agent-host/host-replies.js) beside the plan where the conversation's program keeps it. */
  {
    const { createHostReplies } = require(path.join(root, 'src', 'agent-host', 'host-replies.js'));
    const dir = tmp('engine-env-reply');
    let fn = null;
    const replies = createHostReplies({ onEvent: (f) => { fn = f; return { dispose() {} }; }, events: () => null, planOf: (engine, id) => path.join(dir, engine, `${id}.json`) });
    for (const ev of [{ type: 'userMessage', text: 'Run the nightly checks.', at: 1000 }, { type: 'turnStart', at: 1000 }, { type: 'text', delta: 'All green.', at: 1100 }, { type: 'turnEnd', at: 2000 }]) {
      fn({ key: `claude:${CL}`, engine: 'claude', id: CL, ev });
    }
    const file = path.join(dir, 'claude', `${CL}.reply.json`);
    const body = (() => { try { return JSON.parse(require('fs').readFileSync(file, 'utf8')); } catch (e) { return { error: e.code }; } })();
    eq([body.reply, (body.said || []).map((s) => s.text)], ['All green.', ['Run the nightly checks.']], 'the host writes the latest reply beside the plan the module API names, not in its own Claude Code folder');
    replies.dispose();
  }

  /* The checks of the conversations' requests (src/agent-host/checks.js): a Claude Code transcript and Codex's home. */
  {
    const K = require(path.join(root, 'src', 'agent-host', 'checks.js'));
    const fs = require('fs');
    const top = tmp('engine-env-checks');
    const second = path.join(top, 'second');
    fs.mkdirSync(path.join(second, 'projects', '-work-parser'), { recursive: true });
    const transcript = path.join(second, 'projects', '-work-parser', `${CL}.jsonl`);
    fs.writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: CL, timestamp: '2026-12-20T10:00:00.000Z', message: { role: 'user', content: 'hi' } })}\n`);
    const api = { engineEnvs: () => [{ CLAUDE_CONFIG_DIR: path.join(top, 'first') }, { CLAUDE_CONFIG_DIR: second }] };
    const codexApi = { engineEnvs: () => [{ CODEX_HOME: path.join(top, 'codex') }, { CODEX_HOME: path.join(top, 'codex-2') }] };
    eq([K.claudeTranscriptIn(api, CL), K.claudeTranscriptIn({ engineEnvs: () => [{ CLAUDE_CONFIG_DIR: path.join(top, 'first') }] }, CL), K.codexHomesIn(codexApi), K.codexHomesIn({})],
      [transcript, '', [path.join(top, 'codex'), path.join(top, 'codex-2')], [process.env.CODEX_HOME || path.join(os.homedir(), '.codex')]],
      'a conversation the host does not run is looked for in the Claude Code folder of each channel, and Codex\'s homes are those of its channels; this process\'s own where the host gives none');
    const asked = [];
    const agy = require(path.join(root, 'src', 'engines', 'antigravity', 'plugin'));
    const homeVar = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
    eq([K.antigravityHomesIn({ engineEnvs: (...a) => { asked.push(a); return [{ [homeVar]: top }]; } }), asked, K.antigravityHomesIn({})], [[path.join(top, '.gemini')], [['antigravity', '']], [agy.programHome(process.env)]],
      'Antigravity\'s folders are those agy uses with the environment of each channel, its home folder there; this process\'s own where the host gives none');
  }

  /* The host gives the modules the environments main.js has from its contexts. */
  {
    const fs = require('fs');
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const { createHost } = require(path.join(root, 'src', 'agent-host', 'host.js'));
    const d = dirs(tmp('engine-env-host'));
    let api = null;
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, makeBackend: () => null,
      engineEnv: (engine, id, channel) => ({ CLAUDE_CONFIG_DIR: `/cfg/${channel || 'first'}` }), engineEnvs: () => [{ CLAUDE_CONFIG_DIR: '/cfg/a' }],
      modules: [(a) => { api = a; return { dispose() {} }; }] });
    try {
      await host.listen();
      eq([api && api.planOf('claude', CL), api && api.engineEnvs('claude', CL)], [path.join('/cfg/first', PLANS, `${CL}.json`), [{ CLAUDE_CONFIG_DIR: '/cfg/a' }]], 'host.js passes deps.engineEnv and engineEnvs to the modules');
    } finally {
      await host.close({});
    }
    const main = fs.readFileSync(path.join(root, 'src', 'agent-host', 'main.js'), 'utf8');
    eq([/engineEnv: \(engine, id, channel\) => contexts\.engineEnv\(engine, id, channel\)/.test(main), /engineEnvs: \(engine, id\) => contexts\.engineEnvs\(engine, id\)/.test(main)], [true, true],
      'main.js gives the host the environments of its engine contexts');
  }
};
