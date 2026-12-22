// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * While resource registration is off (Essential and Interface features, or Custom with agentTower.chat.resources off),
 * a new Claude Code or Codex conversation is not offered the resources skill, nor Codex's resources tool; while it is
 * on, both are there. Claude Code reads the plugin from Agent Tower's staged copy, so the copy is staged without
 * skills/resources, following the latest choice among the windows that share it. Codex's copy is left whole, since the
 * trust Codex keeps for each hook covers every file of the plugin: the skill is turned off by name in config.toml
 * instead (skill-settings.js), and the MCP server leaves the tool out of tools/list by config.json.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const THREAD = '5e000000-0000-7000-8000-0000000000c4';
const RESOURCES_SKILL = 'agent-work-plan:resources';

module.exports = async ({ eq, note, tmp, root }) => {
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
  const py3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' };
  const skillsOf = (home) => { try { return fs.readdirSync(path.join(cw.marketDir(home), cw.PLUGIN, 'skills')).sort(); } catch (_) { return null; } };
  const stagedBy = (home) => { try { return JSON.parse(fs.readFileSync(path.join(cw.marketDir(home), cw.STAGED_BY), 'utf8')); } catch (_) { return null; } };

  /* ── Claude Code: the staged copy ── */
  {
    const home = fs.realpathSync(tmp('res-claude-stage'));
    const off = cw.stage({ home, python: py3, platform: 'linux', resources: false });
    const withoutIt = skillsOf(home);
    const on = cw.stage({ home, python: py3, platform: 'linux', resources: true });
    const withIt = skillsOf(home);
    const plain = cw.stage({ home, python: py3, platform: 'linux' });
    eq([off.changed, withoutIt && withoutIt.includes('resources'), withoutIt && withoutIt.includes('maintain'), on.changed, withIt && withIt.includes('resources'), plain.changed],
      [true, false, true, true, true, false],
      'with registration off the Claude Code copy is staged without skills/resources and keeps the other skills; on, or not said, it has it');
    const bare = fs.realpathSync(tmp('res-claude-bare'));
    cw.stage({ home: bare, python: null, platform: 'linux', resources: true });
    const win = fs.realpathSync(tmp('res-claude-win'));
    cw.stage({ home: win, python: { launcher: ['py', '-3'], executable: 'C:/Py/python.exe' }, platform: 'win32', resources: false });
    eq([skillsOf(bare), (skillsOf(win) || []).includes('resources'), (skillsOf(win) || []).includes('maintain')], [null, false, true],
      'with no Python the copy still keeps no skills at all; on Windows the copy fitted to another Python leaves skills/resources out too');
  }

  /* ── Claude Code: windows that share the copy, the latest choice deciding ── */
  {
    const home = fs.realpathSync(tmp('res-claude-choice'));
    const a = { on: true, at: 1000, writer: 'aaaa' };
    const b = { on: false, at: 2000, writer: 'bbbb' };
    cw.stage({ home, python: py3, platform: 'linux', resources: a });
    const first = [skillsOf(home).includes('resources'), stagedBy(home).resources];
    const byB = cw.stage({ home, python: py3, platform: 'linux', resources: b });
    const afterB = [byB.changed, skillsOf(home).includes('resources'), stagedBy(home).resources];
    const aAgain = cw.stage({ home, python: py3, platform: 'linux', resources: a });
    const afterA = [aAgain.changed, aAgain.resources, skillsOf(home).includes('resources')];
    const aLater = cw.stage({ home, python: py3, platform: 'linux', resources: { ...a, at: 3000 } });
    const afterLater = [aLater.changed, skillsOf(home).includes('resources'), stagedBy(home).resources];
    eq([first, afterB, afterA, afterLater],
      [[true, a], [true, false, b], [false, false, false], [true, true, { ...a, at: 3000 }]],
      'the copy follows the latest choice of the windows sharing it, noted beside it: a window whose choice is older and the other way leaves it, and takes it over once its choice is the later');
    const mineBack = cw.stage({ home, python: py3, platform: 'linux', resources: { on: false, at: 2500, writer: 'aaaa' } });
    eq([mineBack.changed, skillsOf(home).includes('resources')], [true, false], 'a window\'s own later choice replaces its own earlier one');
  }

  /* ── Claude Code: the window stages the copy again when the setting or the token mode changes ── */
  {
    const fake = require(path.join(root, 'chat', 'test', 'host', 'fake-vscode'));
    const { createClaudeWorkPlan } = require(path.join(root, 'chat', 'src', 'host', 'claude-work-plan'));
    const home = fs.realpathSync(tmp('res-claude-window-home'));
    const config = fs.realpathSync(tmp('res-claude-window-config'));
    const { vscode, control } = fake.create();
    const plan = createClaudeWorkPlan({ vscode, storage: fs.realpathSync(tmp('res-claude-window-storage')), find: async () => py3, claude: '',
      env: { ...process.env, CLAUDE_CONFIG_DIR: config }, home });
    const until = async (want) => { const end = Date.now() + 8000; while (((skillsOf(home) || []).includes('resources')) !== want && Date.now() < end) await new Promise((r) => setTimeout(r, 25)); return (skillsOf(home) || []).includes('resources'); };
    try {
      await plan.start();
      const seen = [(skillsOf(home) || []).includes('resources')];
      control.setConfig('agentTower.tokenMode', 'essential');
      seen.push(await until(false));
      control.setConfig('agentTower.tokenMode', 'custom');
      seen.push(await until(true));
      control.setConfig('agentTower.chat.resources', false);
      seen.push(await until(false));
      control.setConfig('agentTower.chat.resources', true);
      seen.push(await until(true));
      control.setConfig('agentTower.tokenMode', 'interface');
      seen.push(await until(false));
      control.setConfig('agentTower.tokenMode', 'all');
      seen.push(await until(true));
      eq([seen, plan.values().resources], [[true, false, true, false, true, false, true], true],
        'a change of the token mode or of agentTower.chat.resources stages the copy again at once: All and Custom with the switch on have skills/resources, Essential, Interface and the switch off do not');
    } finally { plan.dispose(); }
  }

  /* ── Codex: the staged copy is the same whatever the setting ── */
  {
    const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
    const stage = path.join(fs.realpathSync(tmp('res-codex-stage')), 'codex');
    plugin.stageMarketplace(stage, { python: py3, platform: 'linux' });
    eq(fs.existsSync(path.join(stage, 'agent-work-plan', 'skills', 'resources', 'SKILL.md')), true,
      'the Codex copy keeps skills/resources whatever the setting: Codex keeps each hook\'s trust by a hash of every file of the plugin, which a copy without it would change');
  }

  /* ── Codex: the skill turned off by name in config.toml ── */
  {
    const skillSettings = require(path.join(root, 'src', 'engines', 'codex', 'skill-settings.js'));
    const toml = { skills: {} };
    const sent = [];
    const server = {
      async request(method, params) {
        sent.push({ method, ...params });
        if (method === 'config/read') return { config: JSON.parse(JSON.stringify(toml)) };
        if (method === 'skills/config/write') {
          const list = (toml.skills.config || []).filter((e) => e.name !== params.name);
          if (params.enabled === false) list.push({ name: params.name, enabled: false });
          if (list.length) toml.skills.config = list; else delete toml.skills.config;
          return { effectiveEnabled: params.enabled !== false };
        }
        return {};
      },
    };
    let settings = { resources: false };
    const make = () => skillSettings.create({ ctx: { codexSettings: () => settings, dataDir: fs.realpathSync(tmp('res-codex-skill-state')) }, codexHomeOf: () => '/codex-home' });
    const part = make();
    const writes = () => sent.filter((r) => r.method === 'skills/config/write').map((r) => [r.name, r.enabled]);
    const offNow = () => (toml.skills.config || []).some((e) => e.name === RESOURCES_SKILL && e.enabled === false);
    await part.skillSettings.apply(server);
    const first = [writes(), offNow()];
    settings = { resources: true };
    await part.skillSettings.apply(server);
    const back = [writes().slice(1), offNow()];
    eq([first, back], [[[[RESOURCES_SKILL, false]], true], [[[RESOURCES_SKILL, true]], false]],
      'with registration off the resources skill is turned off by name in config.toml before a conversation opens, and turned on again, the entry taken out, once it is on');
    toml.skills.config = [{ name: RESOURCES_SKILL, enabled: false }];
    sent.length = 0;
    await make().skillSettings.apply(server);
    const stale = [writes(), offNow()];
    sent.length = 0;
    settings = { resources: true, disabledSkills: [RESOURCES_SKILL] };
    await make().skillSettings.apply(server);
    const listed = offNow();
    sent.length = 0;
    delete toml.skills.config;
    settings = {};
    await make().skillSettings.apply(server);
    eq([stale, listed, writes(), offNow()], [[[[RESOURCES_SKILL, true]], false], true, [], false],
      'with it on, an entry left from before that turns it off is taken out, unless agentTower.chat.codex.disabledSkills names it; settings that do not say leave it on and write nothing');

    /* Removing the plugin takes that entry out with it, and leaves the user's own. */
    const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
    const removed = async (entries) => {
      toml.skills.config = entries.map((e) => ({ ...e }));
      sent.length = 0;
      await plugin.uninstall({ server, home: fs.realpathSync(tmp('res-codex-uninstall')) });
      return [writes(), toml.skills.config || []];
    };
    eq([await removed([{ name: RESOURCES_SKILL, enabled: false }, { name: 'Mine:two', enabled: false }]), await removed([{ name: 'Mine:two', enabled: false }])],
      [[[[RESOURCES_SKILL, true]], [{ name: 'Mine:two', enabled: false }]], [[], [{ name: 'Mine:two', enabled: false }]]],
      'removing the Codex plugin takes out the entry that turned its resources skill off, and leaves the user\'s own entries');
  }

  /* ── Codex: the window's settings say whether registration runs, and a change of the switch is heard ── */
  {
    const fake = require(path.join(root, 'chat', 'test', 'host', 'fake-vscode'));
    const codexSettings = require(path.join(root, 'chat', 'src', 'host', 'codex-settings'));
    const { vscode, control } = fake.create();
    const seen = [codexSettings.codexSettings(vscode).resources];
    control.setConfig('agentTower.tokenMode', 'essential');
    seen.push(codexSettings.codexSettings(vscode).resources);
    control.setConfig('agentTower.tokenMode', 'custom');
    seen.push(codexSettings.codexSettings(vscode).resources);
    control.setConfig('agentTower.chat.resources', false);
    seen.push(codexSettings.codexSettings(vscode).resources);
    const ev = (key) => ({ affectsConfiguration: (s) => key === s || key.startsWith(`${s}.`) });
    eq([seen, codexSettings.affects(ev('agentTower.chat.resources'))], [[true, false, true, false], true],
      'codexSettings() gives resources as the token mode has it, and a change of agentTower.chat.resources counts as a change of the settings');
  }

  /* ── Codex: the MCP server's tools/list, in Node, which Agent Tower's launcher starts, and in Python, kept for the
     conversations that started it before ── */
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  for (const script of ['plan-mcp.js', 'plan-mcp.py']) {
    if (script.endsWith('.py') && !python) { note('no Python 3.7 or later here: the Codex MCP server\'s Python form was not run'); continue; }
    const base = fs.realpathSync(tmp(`res-codex-mcp-${script}`));
    const made = path.join(base, 'made');
    fs.mkdirSync(made);
    const home = path.join(base, 'codex-home');
    const dataDir = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
    const plan = path.join(dataDir, `${THREAD}.json`);
    fs.mkdirSync(dataDir, { recursive: true });
    const run = (config) => {
      const file = path.join(dataDir, 'config.json');
      if (config === undefined) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, JSON.stringify(config));
      const call = (id, args) => ({ id, method: 'tools/call', params: { name: 'resources', arguments: args } });
      const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} },
        call(3, { plan, action: 'add', path: made }), call(4, { plan, action: 'list' })];
      const r = cp.spawnSync(script.endsWith('.js') ? process.execPath : python, [path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', script)], {
        cwd: base, input: lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
        env: { ...process.env, CODEX_HOME: home, AGENT_TOWER_CHAT_HOME: path.join(base, 'chat-home'), PYTHONDONTWRITEBYTECODE: '1', ELECTRON_RUN_AS_NODE: '1' },
        encoding: 'utf8', timeout: 60000 });
      const answers = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
      const of = (id) => (answers.find((x) => x.id === id) || {}).result || {};
      const text = (id) => ((of(id).content || [])[0] || {}).text || '';
      const names = (of(2).tools || []).map((t) => t.name);
      return { listed: names.includes('resources'), others: names.includes('set_row') && names.includes('set_title'), added: [!!of(3).isError, text(3)], list: [!!of(4).isError, text(4)] };
    };
    const off = run({ resources: false });
    const on = run({ resources: true });
    const unsaid = run(undefined);
    eq([off.listed, off.others, on.listed, unsaid.listed], [false, true, true, true],
      `tools/list (${script}) leaves resources out while config.json's resources is false, and lists it while it is true or not written`);
    eq([off.added[0], /switched off/.test(off.added[1]), off.list[0]], [true, true, false],
      `a call of resources while it is off (${script}) is still refused with the reason, and list still answers`);
  }
};
