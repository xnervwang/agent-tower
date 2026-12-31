// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What each table that names the engines gives for each of the four engines, and what a few of their callers make of
 * it: the display names, the source ids, the lists of engine ids, the instructions files, the engines a new
 * conversation can start with, the ones that run in the conversation host, and the router's choices by model, by id
 * and without one. The tables are written once, in src/engines/registry.js; these values are what they gave when each
 * file kept its own, and a table made from the registry gives the same.
 *
 * It also pins what an engine none of them knows, a record that names none, a model with no engine prefix and a
 * question about what an engine can do asked without a conversation get: a record that names no engine is OpenCode's
 * (an Agent Plus record), a model with no engine prefix is OpenCode's (its models name their provider alone), and what
 * the router is asked without a conversation goes to the default engine; an engine none of them knows gets no name, no
 * instructions file, no find bar, no title requests and no answer for what it can do.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const FOUR = ['opencode', 'claude', 'codex', 'antigravity'];

module.exports = async ({ eq, root, tmp }) => {
  const R = (...p) => require(path.join(root, ...p));
  /* An object's entries sorted by key, so that a table is compared by what it holds rather than by the order its
     keys were written in. */
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  /* ── Display names ── */
  {
    const LABEL = { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };
    eq(sorted(R('src', 'agent-host', 'context.js').LABELS), sorted(LABEL), "the conversation host's context names every engine");
    const { createChecks } = R('src', 'agent-host', 'checks.js');
    const moduleApi = R('src', 'agent-host', 'module-api.js');
    const api = { conversations: () => [], onEvent: () => ({ dispose() {} }), sourceIdOf: moduleApi.sourceIdOf, engineOfSource: moduleApi.engineOfSource,
      record: () => null, deliver: async () => {} };
    const checks = createChecks(api, { engines: FOUR, codexHome: () => tmp('engine-tables-codex') });
    try {
      eq(checks.registry.list().map((x) => [x.id, x.source.label]),
        [['opencode-plus', 'OpenCode'], ['claude-code', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity']],
        "the host's sources of the four engines, under their source ids and with their names");
    } finally { checks.dispose(); }
    const { LENS_AGENTS, lensTitle, droppedNote } = R('chat', 'src', 'host', 'codex-cmds.js');
    eq([LENS_AGENTS, ...FOUR.map(lensTitle), lensTitle('nope')],
      [{ claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' }, 'Implement with OpenCode', 'Implement with Claude Code', 'Implement with Codex',
        'Implement with Codex', 'Implement with Codex'],
      "the comment's code lens offers the three agents agentTower.chat.commentCodeLens names, Codex for any other");
    eq([...FOUR, 'nope'].map((e) => droppedNote(2, [e, e])), ['Reopened 2 conversation tabs VS Code did not restore', 'Reopened 2 Claude Code tabs VS Code did not restore',
      'Reopened 2 Codex tabs VS Code did not restore', 'Reopened 2 conversation tabs VS Code did not restore', 'Reopened 2 conversation tabs VS Code did not restore'],
    'the reopened tabs are named for Claude Code or Codex, as their own extensions word it, and as conversation tabs for any other');
    const splash = R('chat', 'src', 'ui', 'opening-splash.js');
    eq([splash.AGENT_NAMES, ...[...FOUR, 'nope'].map((e) => [splash.nameLine(e, 'T'), (/data-engine="([^"]*)"/.exec(splash.markup({ engine: e })) || [])[1]])],
      [{ opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }, ['OpenCode · T', 'opencode'], ['Claude Code · T', 'claude'], ['Codex · T', 'codex'],
        ['Antigravity · T', 'antigravity'], ['Agent Tower · T', '']],
      "the opening block names the four agents, each with a page of its own, and Agent Tower for any other");
    const vm = R('chat', 'src', 'ui', 'view-model.js');
    eq([...FOUR, 'nope'].map((e) => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: e }).engine), ['opencode', 'claude', 'codex', 'antigravity', 'opencode'],
      "a page's state takes the agent of a page of its own, Antigravity's too; one of an agent not known is drawn as OpenCode's");
    const { notOffered } = R('chat', 'src', 'host', 'set-model.js');
    eq([...FOUR, 'nope'].map((e) => notOffered(e, 'm', []).split(' ')[0]), ['OpenCode', 'Claude', 'Codex', 'Antigravity', 'This'],
      "a refused model change names the conversation's agent, and none for an agent not known");
    const { createBackend } = R('src', 'engines', 'index.js');
    const lines = [];
    createBackend({ engines: Object.fromEntries(FOUR.map((id) => [id, {}])), log: (l) => lines.push(l), loadEngine: () => { throw new Error('gone'); } });
    eq(lines, ['the OpenCode engine could not be loaded: gone', 'the Claude Code engine could not be loaded: gone', 'the Codex engine could not be loaded: gone',
      'the Antigravity engine could not be loaded: gone'], 'the router names each engine it could not load, in the order it loads them');
    const warned = [];
    const fakeVscode = { window: { showWarningMessage: async (t) => { warned.push(String(t).replace(/^\[[^\]]*\] /, '')); } } };
    const signIn = R('chat', 'src', 'host', 'sign-in.js').createSignIn({ vscode: fakeVscode, engines: () => [] });
    for (const e of [...FOUR, 'nope']) await signIn(e);
    eq(warned, ['There is no agent named opencode to sign in to here.', 'Claude Code is not available here.', 'Codex is not available here.', 'Antigravity is not available here.',
      'There is no agent named nope to sign in to here.'], 'a sign-in names the agents that sign in from a terminal; OpenCode is not one of them');
  }

  /* ── Source ids ── */
  {
    const moduleApi = R('src', 'agent-host', 'module-api.js');
    const alive = R('src', 'agent-host', 'alive.js');
    eq([...FOUR, 'nope'].map(moduleApi.sourceIdOf), ['opencode-plus', 'claude-code', 'codex', 'antigravity', ''],
      "the host's source id of each engine's conversations: OpenCode's id in use, '' for none");
    eq([...FOUR, 'nope'].map(alive.sourceIdOf), ['opencode-plus', 'claude-code', 'codex', 'antigravity', ''], "and the same in the host's state file");
    eq(['opencode', 'opencode-plus', 'claude-code', 'codex', 'antigravity', 'claude', 'nope'].map(moduleApi.engineOfSource),
      ['opencode', 'opencode', 'claude', 'codex', 'antigravity', '', ''], 'the engine of each source id, OpenCode under either of its ids');
    const ne = R('chat', 'src', 'host', 'new-engine.js');
    eq([ne.ORDER, [...FOUR, 'nope'].map(ne.sourceOf), ['opencode', 'opencode-plus', 'claude-code', 'codex', 'antigravity', 'nope'].map(ne.engineOfSource)],
      [['claude', 'codex', 'antigravity', 'opencode'], ['opencode', 'claude-code', 'codex', 'antigravity', ''], ['opencode', 'opencode', 'claude', 'codex', 'antigravity', '']],
      'a new conversation starts with Claude Code, Codex, Antigravity or OpenCode, in that order, each under its source id');
    const keys = R('src', 'supervisors', 'keys.js');
    eq([keys.CLAUDE, keys.OTHER_SOURCES, sorted(keys.LABELS)],
      ['claude-code', ['codex', 'antigravity', 'opencode', 'opencode-plus'], sorted({ codex: 'Codex', antigravity: 'Antigravity', opencode: 'OpenCode', 'opencode-plus': 'OpenCode' })],
      "the supervisors' keys: Claude Code's are its session ids alone, the other agents' are keyed by source id, each with its name");
    const { NEW_ORDER } = R('src', 'session-list.js');
    eq(NEW_ORDER, ['claude-code', 'codex', 'antigravity', 'opencode', 'opencode-plus'], "the New bar's agents, by source id");
    const es = R('chat', 'src', 'host', 'engine-source.js');
    const home = path.join(os.tmpdir(), 'h');
    eq(es.AGENTS.map((a) => [a.engine, a.id, a.label, a.planDir, a.home({}, home), a.home({ CLAUDE_CONFIG_DIR: '/c', CODEX_HOME: '/x' }, home)]),
      [['claude', 'claude-code', 'Claude Code', 'agent-work-plan-agent-tower', path.join(home, '.claude'), '/c'],
        ['codex', 'codex', 'Codex', 'agent-work-plan-agent-tower', path.join(home, '.codex'), '/x'],
        ['antigravity', 'antigravity', 'Antigravity', 'agent-work-plan-agent-tower', path.join(home, '.gemini'), path.join(home, '.gemini')]],
      'the chat pages register a source of their own for Claude Code, Codex and Antigravity, each with its plans folder in its home');
    eq(es.AGENTS.map((a) => [a.engine, a.rename, a.remove, a.temporary]),
      [['claude', undefined, undefined, undefined], ['codex', undefined, undefined, undefined], ['antigravity', false, undefined, undefined]],
      "Antigravity's rows offer no Rename, as agy cannot rename one, and keep Delete and the temporary conversations, which go by the agy there (engine-source.js deleteWhy); the others' offer all three");
    eq(es.AGENTS.find((a) => a.engine === 'codex').extension, 'openai.chatgpt', "the notice that Codex is missing points at OpenAI's extension");
    const { sessionOf } = R('src', 'session-list.js');
    const s = sessionOf({ sessionId: 'x1', title: 't', elsewhere: [...FOUR, 'nope'].map((e) => ({ kind: 'panel', label: e, official: e })) });
    eq(s.elsewhere.map((e) => e.official || ''), ['', 'claude', 'codex', '', ''], "a row says it is open in Claude Code's or Codex's own extension, the agents that have one");
  }

  /* ── Lists of engine ids ── */
  {
    eq(R('src', 'engines', 'contract.js').ENGINE_IDS, ['opencode', 'claude', 'codex', 'antigravity'], 'the router loads the four engines, OpenCode first');
    eq(R('src', 'list-wanted.js').ENGINES, ['opencode', 'claude', 'codex', 'antigravity'], 'a listing may name any of the four');
    eq(R('src', 'agent-host', 'remote.js').HOST_ENGINES, ['opencode', 'claude', 'codex', 'antigravity'], 'all four run in the conversation host');
    eq([...R('src', 'agent-host', 'handoff.js').TAKES.programs].sort(), ['antigravity', 'claude', 'codex', 'opencode'],
      "a host takes on the programs of every engine that runs in it");
    eq(R('src', 'switchover', 'gather.js').MACHINE_ENGINES, ['claude', 'codex'], "a switchover moves Agent Plus's folders of Claude Code and Codex into the machine's");
    const { findBarTab, ENGINES } = R('chat', 'src', 'host', 'find-bar-tab.js');
    eq([[...ENGINES].sort(), ...[...FOUR, 'nope', undefined].map((e) => findBarTab('a', [{ conversation: { id: 'a', engine: e }, panel: {} }]))],
      [['antigravity', 'claude', 'codex', 'opencode'], true, true, true, true, false, false],
      "every agent's chat tab has the conversation's find bar; one that names no engine has none");
    const { byAgent } = R('chat', 'src', 'host', 'models.js');
    eq(byAgent(['antigravity/g', 'amazon-bedrock/m', 'codex/c', 'claude/o'].map((id) => ({ id }))).map((m) => m.id),
      ['claude/o', 'codex/c', 'antigravity/g', 'amazon-bedrock/m'], "the model picker lists Claude Code's, Codex's, Antigravity's and OpenCode's models in that order");
  }

  /* ── Other tables by engine ── */
  {
    const pe = R('chat', 'src', 'host', 'page-entries.js');
    eq([sorted(pe.INSTRUCTIONS), ...[...FOUR, 'nope'].map((e) => path.basename(pe.instructionsFile(e, path.join(os.tmpdir(), 'w'))))],
      [sorted({ claude: 'CLAUDE.md', codex: 'AGENTS.md', opencode: 'AGENTS.md', antigravity: 'GEMINI.md' }), 'AGENTS.md', 'CLAUDE.md', 'AGENTS.md', 'GEMINI.md', ''],
      "each agent's instructions file, and none for an agent not known");
    const { pack } = R('src', 'agent-host', 'context.js');
    const packed = pack(Object.fromEntries(FOUR.map((id) => [id, { channels: () => [], claudeSettings: () => ({ c: 1 }), codexSettings: () => ({ x: 1 }) }])));
    eq(FOUR.map((id) => Object.keys(packed[id]).sort()),
      [['channels', 'storageDir'], ['channels', 'claudeSettings', 'storageDir'], ['channels', 'codexSettings', 'storageDir'], ['channels', 'storageDir']],
      "a window's contexts carry Claude Code's and Codex's own settings to the host, and no other engine's");
    eq(pack({ nope: { channels: () => [] } }), {}, 'a context of an engine not known does not cross');
  }

  /* ── The router ── */
  {
    const { createBackend, engineOfModel, bare } = R('src', 'engines', 'index.js');
    eq(['claude/o', 'codex/c', 'antigravity/g', 'amazon-bedrock/m', 'gpt', 'opencode/x', 'nope/x'].map(engineOfModel),
      ['claude', 'codex', 'antigravity', 'opencode', 'opencode', 'opencode', 'opencode'], "a model's engine prefix names its engine; a model without one is OpenCode's");
    eq(['claude/o', 'codex/c', 'antigravity/g', 'amazon-bedrock/m'].map(bare), ['o', 'c', 'g', 'amazon-bedrock/m'], 'bare() drops the engine prefix alone');
    const calls = [];
    const fake = (id, over = {}) => ({ id, label: id, owns: async (sid) => sid.startsWith(`${id}-`), listSessions: async () => [], listModels: async () => [],
      session: async (sid) => { calls.push([id, 'session', sid]); return { id: sid }; }, createSession: async (cwd) => { calls.push([id, 'create', cwd]); return { id: `${id}-n` }; },
      renameSession: async () => {}, defaultModel: () => `${id}-model`, ...over });
    const OC_ONLY = { bedrockStatus: () => 'bedrock', detect: () => 'found', restart: (n) => `restarted ${n}`, info: () => 'info', mcpList: () => 'mcp',
      dataPaths: () => 'paths', credentials: () => 'creds', sessionStore: () => 'store', savedData: (op) => `saved ${op}` };
    const engines = { opencode: fake('opencode', OC_ONLY), claude: fake('claude'), codex: fake('codex'), antigravity: fake('antigravity', OC_ONLY) };
    const make = (ids) => createBackend({ engines: Object.fromEntries(ids.map((id) => [id, {}])), loadEngine: (id) => ({ createEngine: () => engines[id] }) });
    const b = make(FOUR);
    await b.session('claude-1');
    await b.session('mystery');
    await b.session('0190c3a4-1111-7222-8333-444455556666');
    await b.createSession('/w', {});
    eq(calls.splice(0), [['claude', 'session', 'claude-1'], ['opencode', 'session', 'mystery'], ['codex', 'session', '0190c3a4-1111-7222-8333-444455556666'],
      ['opencode', 'create', '/w']], "an id no engine owns goes to OpenCode, one of Codex's shape to Codex, and a new conversation without a model or an engine to OpenCode");
    eq([b.canRename(), b.defaultModel(), b.engineOf('mystery')], [true, 'opencode-model', 'opencode'], 'without an id the questions answer for the default engine, OpenCode');
    eq([b.canRename('never-seen'), b.canRename('ses_neverSeen0001'), b.canRename('claude-1')], [false, true, true],
      "a question about a conversation the router has not seen gets no, unless its id has an engine's shape (OpenCode's ses_); one it has, its engine's answer");
    const kids = make(FOUR);
    engines.codex.isChild = (sid) => sid === 'codex-child';
    engines.opencode.isChild = () => false;
    eq([kids.isChild('codex-child'), kids.isChild('nobody')], [true, false], "whether an id the router has not seen is a subagent's is any engine's answer, not the default engine's alone");
    delete engines.codex.isChild; delete engines.opencode.isChild;
    eq([b.bedrockStatus(), b.detect(), b.restart(1), b.info(), b.mcpList(), b.dataPaths(), b.credentials(), b.sessionStore(), b.savedData('r')],
      ['bedrock', 'found', 'restarted 1', 'info', 'mcp', 'paths', 'creds', 'store', 'saved r'], "the calls that name no conversation reach OpenCode's program");
    const without = make(['claude', 'codex', 'antigravity']);
    let threw = '';
    try { without.detect(); } catch (e) { threw = e.code; }
    eq([without.bedrockStatus(), without.restart(1), without.info(), without.credentials(), without.sessionStore(), threw],
      [null, undefined, null, null, null, 'notFound'], "without OpenCode they answer nothing, or throw, and never reach Antigravity's");
    const { withModelChoice } = R('chat', 'src', 'host', 'model-choice.js');
    const conv = (over) => ({ id: 'a', on: () => () => {}, ...over });
    eq([withModelChoice(conv({ engine: 'claude' }), {}).engine, withModelChoice(conv({}), {}).engine], ['claude', ''],
      'a conversation object that names no engine is no engine\'s');
  }

  /* ── Retitle requests: each agent's watcher answers the requests that name its agent ── */
  {
    const { createRetitles, DIR } = R('chat', 'src', 'host', 'retitle.js');
    const ids = { opencode: 'ses_abcdefgh1234', claude: '00000000-0000-4000-8000-000000000001', codex: '0190c3a4-1111-7222-8333-444455556666',
      antigravity: '00000000-0000-4000-8000-000000000002' };
    const LABEL = { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };
    const got = [];
    for (const engine of [...FOUR, undefined, 'nope']) {
      const plans = tmp('engine-tables-retitle');
      fs.mkdirSync(path.join(plans, DIR), { recursive: true });
      const r = createRetitles({ engine, dir: () => plans, ids: () => Object.values(ids), records: { get: () => null, set() {} }, confirmMs: 0,
        rename: async () => {} });
      try {
        r.opened();
        const takes = [];
        for (const [e, sid] of Object.entries(ids)) {
          const key = `${e}aaaaaaaaaaaaaaaa`.replace(/[^0-9a-z]/g, 'a').slice(0, 16);
          const name = `${key}.json`;
          fs.writeFileSync(path.join(plans, DIR, name), JSON.stringify({ format: 1, key, agent: LABEL[e], sessionId: sid, title: `Named ${e}`, at: Date.now(), via: 'tool' }));
          await r.take(name);
          if (fs.existsSync(path.join(plans, DIR, `${key}.result.json`))) takes.push(e);
        }
        got.push([engine === undefined ? '(none)' : engine, r.watching(), takes]);
      } finally { r.dispose(); }
    }
    eq(got, [['opencode', true, ['opencode']], ['claude', true, ['claude']], ['codex', true, ['codex']], ['antigravity', false, []],
      ['(none)', true, ['opencode']], ['nope', false, []]],
    "each agent's watcher takes its own agent's requests; Antigravity's takes none; one for no engine named takes the default engine's, and one not known none");
  }
};
