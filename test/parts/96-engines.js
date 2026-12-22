// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines behind the chat pages (src/engines/): which engine a conversation or a model belongs to, how the lists
 * are put together, and the channels a setting gives.
 */
const fs = require('fs');
const path = require('path');

const fakeEngine = (id, over = {}) => {
  const calls = [];
  return {
    calls,
    id, label: { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }[id],
    loginArgs: id === 'codex' ? ['login'] : id === 'antigravity' ? ['acp', '--login'] : ['auth', 'login'],
    program: async () => `/bin/${id}`,
    owns: (sid) => sid.startsWith(`${id}-`),
    listSessions: async () => [{ id: `${id}-a`, cwd: '/w' }],
    createSession: async (cwd, opts) => { calls.push(['create', cwd, opts]); return { id: `${id}-new`, cwd }; },
    session: async (sid) => ({ id: sid }),
    runningElsewhere: async () => '',
    listModels: async () => [{ id: id === 'opencode' ? 'amazon-bedrock/m' : `${id}/m`, providerId: id }],
    renameSession: async (sid, t) => calls.push(['rename', sid, t]),
    ...over,
  };
};

module.exports = async ({ eq, ok, bad, root, tmp }) => {
  const { createBackend, engineOfModel, bare } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { normalizeChannels, pick, launchOf } = require(path.join(root, 'src', 'engines', 'channels.js'));
  const { ENGINE_IDS } = require(path.join(root, 'src', 'engines', 'contract.js'));
  const rejects = async (p, test, msg) => {
    try { await p; bad(`${msg}: it did not reject`); } catch (e) { if (test(e)) ok(msg); else bad(`${msg}: ${e && e.message}`); }
  };
  const make = (over = {}, extra = {}) => {
    const engines = { opencode: fakeEngine('opencode'), claude: fakeEngine('claude'), codex: fakeEngine('codex'), antigravity: fakeEngine('antigravity'), ...over };
    const contexts = {};
    for (const id of Object.keys(engines)) contexts[id] = { channels: () => [{ name: `${id} A`, program: '', args: [], env: {} }] };
    const b = createBackend({ engines: contexts, loadEngine: (id) => ({ createEngine: () => engines[id] }), ...extra });
    return { b, ...engines };
  };

  /* ── Models name their engine ── */
  eq(ENGINE_IDS, ['opencode', 'claude', 'codex', 'antigravity'], 'four engines, Antigravity last');
  eq([engineOfModel('claude/opus'), engineOfModel({ id: 'codex/gpt-6.1' }), engineOfModel('antigravity/gemini-pro'), engineOfModel('amazon-bedrock/us.x'), engineOfModel('claude')],
    ['claude', 'codex', 'antigravity', 'opencode', 'opencode'], "a model's first part names Claude Code, Codex or Antigravity; any other model is OpenCode's");
  eq([bare('claude/opus'), bare('antigravity/gemini-pro'), bare('openai/gpt-6')], ['opus', 'gemini-pro', 'openai/gpt-6'],
    "bare() drops the claude/, codex/ or antigravity/ prefix and keeps an OpenCode model's provider");

  /* ── New conversations ── */
  {
    const { b, opencode, claude, codex } = make();
    const a = await b.createSession('/w', { model: 'claude/opus' });
    eq([claude.calls[0], a.engine], [['create', '/w', { model: 'opus' }], 'claude'], 'a Claude Code model starts a Claude Code conversation');
    await b.createSession('/w', { engine: 'codex', channel: 'W' });
    eq(codex.calls[0], ['create', '/w', { channel: 'W' }], 'the engine asked for gets the rest of the options');
    const o = await b.createSession('/w', {});
    eq([opencode.calls[0], o.engine], [['create', '/w', {}], 'opencode'], 'without a model or an engine, OpenCode');
    eq([b.engineOf('claude-new'), b.engineOf('opencode-new'), b.engineOf('nope')], ['claude', 'opencode', ''], 'the router remembers which engine each new conversation belongs to');
  }

  /* ── Lists and routing ── */
  {
    const { b, claude } = make();
    eq((await b.listSessions()).map((s) => [s.id, s.engine]), [['opencode-a', 'opencode'], ['claude-a', 'claude'], ['codex-a', 'codex'], ['antigravity-a', 'antigravity']],
      'the conversation lists are put together, each marked with its engine');
    await b.renameSession('claude-a', 'T');
    eq(claude.calls[0], ['rename', 'claude-a', 'T'], 'a listed conversation goes to its engine');
    eq((await b.listModels()).map((m) => m.id), ['amazon-bedrock/m', 'claude/m', 'codex/m', 'antigravity/m'], "listModels() puts every engine's models together");
  }
  {
    const asked = [];
    const slow = (id) => fakeEngine(id, { listModels: async () => { asked.push(`list ${id}`); return [{ id: `${id}/m` }]; } });
    const { b } = make({ opencode: fakeEngine('opencode', { listModels: async () => { asked.push('list opencode'); return [{ id: 'amazon-bedrock/m' }]; },
      refreshModels: async () => { asked.push('refresh opencode'); return [{ id: 'amazon-bedrock/m' }, { id: 'amazon-bedrock/n' }]; } }), claude: slow('claude'), codex: slow('codex'), antigravity: slow('antigravity') });
    eq([(await b.listModels('opencode')).map((m) => m.id), asked.splice(0)], [['amazon-bedrock/m'], ['list opencode']],
      "listModels('opencode') asks OpenCode alone");
    eq([(await b.refreshModels('opencode')).map((m) => m.id), asked.splice(0)], [['amazon-bedrock/m', 'amazon-bedrock/n'], ['refresh opencode']],
      "refreshModels('opencode') lists OpenCode's anew and asks no other engine");
    eq([(await b.refreshModels()).map((m) => m.id), asked.splice(0)], [['amazon-bedrock/m', 'amazon-bedrock/n', 'claude/m', 'codex/m', 'antigravity/m'],
      ['refresh opencode', 'list claude', 'list codex', 'list antigravity']],
      'without one, every engine is asked');
  }
  {
    const asked = [];
    const { b } = make({ antigravity: fakeEngine('antigravity', { listModels: async () => { asked.push('list antigravity'); return [{ id: 'antigravity/m' }]; },
      refreshModels: async () => { asked.push('refresh antigravity'); return [{ id: 'antigravity/m' }, { id: 'antigravity/n' }]; } }) });
    eq([(await b.refreshModels('antigravity')).map((m) => m.id), asked.splice(0)], [['antigravity/m', 'antigravity/n'], ['refresh antigravity']],
      "refreshModels('antigravity') lists Antigravity's anew, as agy offers its models for the account signed in");
  }
  {
    const { b, opencode } = make();
    eq((await b.session('codex-zz', {})).engine, 'codex', 'an id not seen yet goes to the engine that owns it');
    await b.renameSession('ses_x', 'T');
    eq(opencode.calls[0], ['rename', 'ses_x', 'T'], "one no engine owns is OpenCode's");
  }
  {
    /* Antigravity's ids are UUIDs of version 4, as Claude Code's are: only owns() says whose one is, never its shape. */
    const v4 = 'ab06cdc4-2af4-44c8-aed7-2633a6b897a3';
    const listed = 'cd06cdc4-2af4-44c8-aed7-2633a6b897a4';
    const v7 = '019b3c1e-1a2b-7c3d-8e4f-0123456789ab';
    const none = (id) => fakeEngine(id, { owns: () => false });
    const { b } = make({ claude: none('claude'), codex: none('codex'), antigravity: fakeEngine('antigravity', { owns: async (sid) => sid === listed }) });
    eq([await b.ownerOf(listed), await b.ownerOf(v4), await b.ownerOf(v7)], ['antigravity', 'opencode', 'codex'],
      "a UUID v4 Antigravity owns is Antigravity's; one nobody owns is OpenCode's, not claimed by its shape; a v7 is still Codex's");
    eq((await b.session(listed, {})).engine, 'antigravity', 'and it opens there');
  }
  {
    const { b } = make({ claude: fakeEngine('claude', { runningElsewhere: async (id) => (id === 'claude-a' ? "Claude Code's panel" : '') }) });
    await rejects(b.session('claude-a', {}), (e) => e.code === 'elsewhere' && /Claude Code's panel/.test(e.message),
      'a conversation running in another program is not opened a second time');
    let refused = null;
    try { await b.session('claude-a', {}); } catch (e) { refused = e; }
    eq(refused && { engine: refused.engine, retryable: refused.retryable, where: refused.where }, { engine: 'claude', retryable: true, where: "Claude Code's panel" },
      "and the router's refusal names the engine and where it is open, and may be tried again, as an engine's own refusal does");
    eq((await b.session('claude-b', {})).id, 'claude-b', 'another one opens');
  }

  /* ── Failures ── */
  {
    const heard = [];
    const boom = Object.assign(new Error('OpenCode was not found'), { code: 'notFound' });
    const { b } = make({ opencode: fakeEngine('opencode', { listSessions: async () => { throw boom; }, listModels: async () => { throw boom; } }) },
      { onListError: (id, e) => heard.push([id, e.code]) });
    eq((await b.listSessions()).map((s) => s.id), ['claude-a', 'codex-a', 'antigravity-a'], "when one engine fails to list, the others' conversations are still listed");
    eq((await b.listModels()).map((m) => m.id), ['claude/m', 'codex/m', 'antigravity/m'], "one engine failing to list its models leaves the others' models");
    eq(heard, [['opencode', 'notFound'], ['opencode', 'notFound']], 'and onListError hears each failure');
  }
  {
    const logs = [];
    const b = createBackend({ log: (l) => logs.push(l), engines: { opencode: {}, claude: {}, codex: {} },
      loadEngine: (id) => { if (id === 'claude') throw new Error('broken'); return { createEngine: () => fakeEngine(id) }; } });
    eq(b.engines().map((e) => e.id), ['opencode', 'codex'], 'an engine that fails to load is left out');
    eq(logs.some((l) => /Claude Code engine could not be loaded: broken/.test(l)), true, 'and the log says why');
    await rejects(b.createSession('/w', { engine: 'claude' }), (e) => e.code === 'notFound', 'asking for it says it is not available');
  }

  /* ── What the commands and pages read ── */
  {
    const { b } = make({ codex: fakeEngine('codex', { renameSession: undefined }) });
    const c = b.engines().find((e) => e.id === 'claude');
    eq([c.label, c.loginArgs, c.channels().map((x) => x.name), await c.program()], ['Claude Code', ['auth', 'login'], ['claude A'], '/bin/claude'],
      "engines() gives each engine's sign-in, channels and program");
    await b.listSessions();
    eq([b.canRename(), b.canRename('claude-a'), b.canRename('codex-a')], [true, true, false],
      "without an id OpenCode answers, and with one the conversation's engine does");
    eq(b.engine('claude').label, 'Claude Code', "engine() gives an engine's own object");
  }
  {
    /* The router's own require of src/engines/antigravity, with no program on this machine: nothing starts. */
    const dir = tmp('antigravity-engine');
    const b = createBackend({ engines: { antigravity: { channels: () => [], dataDir: dir, home: dir, env: { PATH: '' }, log: () => {} } } });
    const e = b.engines().find((x) => x.id === 'antigravity');
    eq(e && [e.label, e.loginArgs, await e.program()], ['Antigravity', ['acp', '--login'], ''], 'the router loads the Antigravity engine, its label and sign-in arguments');
    eq(b.engine('antigravity').canRename(), false, 'which cannot rename a conversation');
    await b.dispose();
    eq(fs.readdirSync(dir), [], 'and writes nothing while it starts no agy');
  }

  /* ── Antigravity's channels setting: Codex's shape, its own default, read as the other engines' are ── */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const props = pkg.contributes.configuration.properties;
    const agy = props['agentTower.chat.antigravity.channels'];
    const codex = props['agentTower.chat.codex.channels'];
    const shape = (x) => ({ ...x.items, properties: Object.fromEntries(Object.entries(x.items.properties).map(([k, v]) => [k, { ...v, description: '', ...(v.markdownDescription ? { markdownDescription: '' } : {}) }])) });
    eq(agy && [agy.type, shape(agy), agy.scope, agy.default], ['array', shape(codex), 'machine', [{ name: 'Antigravity' }]],
      'agentTower.chat.antigravity.channels has the shape of the Codex channels, a machine setting with one channel named Antigravity');
    eq(pkg.capabilities.untrustedWorkspaces.restrictedConfigurations.includes('agentTower.chat.antigravity.channels'), true,
      'and, as the other channels settings, is not read from an untrusted workspace');
    eq(normalizeChannels(agy.default, 'Antigravity').channels, [{ name: 'Antigravity', program: '', args: [], env: {} }], 'its default is one channel of agy found on the machine');
  }

  /* ── Channels ── */
  {
    const { channels, skipped } = normalizeChannels([
      { name: 'Work', program: '/opt/bin/agent', args: ['--profile', 'x'], env: { A: '1' } },
      { name: 'Work' },
      { program: '/x' },
      { name: 'Bad env', env: { 'not a name': '1' } },
      { name: 'Bad args', args: [1] },
      'text',
      { name: 'Plain' },
    ], 'Claude Code');
    eq(channels, [{ name: 'Work', program: '/opt/bin/agent', args: ['--profile', 'x'], env: { A: '1' } }, { name: 'Plain', program: '', args: [], env: {} }],
      'channels from the setting, unusable entries left out');
    eq(skipped.length, 5, 'and each left out with a reason');
    eq(normalizeChannels(undefined, 'Codex').channels, [{ name: 'Codex', program: '', args: [], env: {} }], "a setting with no channels gives one channel that starts the engine's own program");
    eq([pick(channels, 'Plain').name, pick(channels, 'gone').name], ['Plain', 'Work'], 'a channel by name, the default for an unknown one');
    const ch = { name: 'W', program: '/opt/agent', args: ['--aws-profile', 'p'], env: { B: '2' } };
    eq(launchOf(ch, { program: '/usr/bin/claude', args: ['-p'], baseEnv: { A: '1', B: '1' } }),
      { command: '/opt/agent', args: ['--aws-profile', 'p', '-p'], env: { A: '1', B: '2' } }, "a channel's program, its arguments first, its variables on top");
    eq([launchOf({ ...ch, program: '' }, { program: '/usr/bin/claude', baseEnv: {} }).command, launchOf({ ...ch, program: '' }, { program: '', baseEnv: {} })],
      ['/usr/bin/claude', null], "without one, the engine's program, or nothing to start");
  }
};
