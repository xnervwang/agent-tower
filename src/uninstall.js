// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * VS Code runs the package.json "vscode:uninstall" hook with plain Node when it deletes this extension's folder.
 * In remote development, deletion happens at the next start of the remote server, so deactivate starts the hook too,
 * in a process of its own, as soon as the extension host restarts after an uninstall (startIfUninstalling). The hook
 * usually runs twice, and has no VS Code API.
 *
 * Cleanup starts only when no editor on this machine holds a copy of Agent Tower (chat/src/shared/installed-copies.js).
 * For each agent, copy the work plan plugin's plans before removing the plugin. If the copy fails, leave that agent
 * registered. The backup directory and removal function for each agent are:
 *   Codex        <CODEX_HOME>/agent-work-plan-plans-<time>/    src/engines/codex/plugin.js uninstall
 *   Claude Code  ~/.agent-tower/backup/plans-<time>/claude/   chat/src/claude-workplan removeSync
 * Antigravity's plans are not copied: removing the plugin's folder from ~/.gemini/config/plugins/ leaves its plans folder,
 * ~/.gemini/plugins/data/agent-work-plan-agent-tower/, where it is (src/engines/antigravity/plugin.js uninstall), and a
 * folder of that name that Agent Tower did not put there is left alone.
 *
 * If the plugin is absent from the agent's folder, skip that agent without starting its program. If no program
 * is available to remove the plugin, leave it registered. Claude Code loads the plugin from ~/.agent-tower/marketplace/
 * claude/, which is deleted whenever the plugin is left registered there, so that no Claude Code loads it any more.
 *
 * Then the entry that starts the conversation host with no window open goes, with the launcher it runs: the crontab
 * lines on Linux, the LaunchAgent on macOS, the scheduled task on Windows (src/agent-host/autostart.js reconcile, forced
 * past a launcher a later build wrote). When it cannot go, the reason is logged; the launcher then removes its entry
 * itself at its next run, as no editor keeps a copy.
 * The scheduled tasks' commands still running are asked to stop (src/agent-host/schedule-commands.js stopAllIn, the
 * reason uninstall), as no conversation host may run to stop them; that is only logged.
 * Each step is safe to run again.
 *
 * The hook cannot read VS Code settings. It uses the program a channel with no program specified would start:
 * codex or claude on PATH, or the program in that agent's VS Code extension. CODEX_HOME and CLAUDE_CONFIG_DIR
 * come from this process's environment. With no window to report where Codex's or Claude Code's extension is, the
 * hook looks first in the extensions folder its own copy is in (beside()): VS Code started with --extensions-dir, or
 * a portable VS Code, keeps every extension there, outside the home folder's extension folders that the engines'
 * searches cover (src/engines/codex/index.js codexExtension, src/engines/claude/launch.js extensionPrograms). For
 * Codex that is the newest such folder, given to the window's opener as the extension VS Code would report.
 *
 *   run()   Resolves to { codex, claude, antigravity, autostart }. Each value is 'removed', 'failed', or the reason it
 *           was left alone: 'no manifest', 'other copies', or 'not installed'; for Claude Code also 'no claude
 *           program', 'not writable' (a file of its folder the removal writes) or 'copy failed' (the plans); for
 *           Antigravity also 'another plugin' (a folder of the plugin's name that Agent Tower did not put there).
 *   startIfUninstalling(extensionPath)
 *           From deactivate: when the editor has marked this copy's folder for deletion with no other copy beside
 *           it, starts this script detached and returns true; a reload, a closing window or an update starts nothing.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

/* The extension ids of the agents whose programs the hook runs, as their folders in an extensions folder start. */
const CLAUDE_CODE = 'anthropic.claude-code';
const CODEX = 'openai.chatgpt';

/* The folders of the extension `id` in the extensions folder `dir` (<id>-<version>[-<platform>]), the newest version
   first, leaving out any the editor marked for deletion in that folder's .obsolete: VS Code deletes those during the
   same start it runs this hook in, so their program may be gone halfway through the removal. */
function beside(dir, id) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  let marked = {};
  try { marked = JSON.parse(fs.readFileSync(path.join(dir, '.obsolete'), 'utf8')) || {}; } catch (_) { marked = {}; }
  const start = `${id}-`;
  const versioned = [];
  for (const n of names) {
    const m = n.startsWith(start) ? /^(\d+(?:\.\d+)*)/.exec(n.slice(start.length)) : null;
    if (m && marked[n] !== true) versioned.push({ v: m[1].split('.').map(Number), dir: path.join(dir, n) });
  }
  const newer = (a, b) => {
    for (let i = 0; i < Math.max(a.v.length, b.v.length); i++) if ((a.v[i] || 0) !== (b.v[i] || 0)) return (b.v[i] || 0) - (a.v[i] || 0);
    return 0;
  };
  return versioned.sort(newer).map((x) => x.dir);
}

async function run({ extensionPath = path.resolve(__dirname, '..'), env = process.env, home = os.homedir(), agentTowerHome,
  log = (line) => console.log(line), copies = require('../chat/src/shared/installed-copies'), plugin = require('./engines/codex/plugin'),
  names = require('./engines/codex/plugin-names'), opener = require('../chat/src/host/codex-work-plan').localOpener,
  claudePlan = require('../chat/src/claude-workplan'),
  findClaude = () => require('./engines/claude/launch').findProgram({ env, home, given: beside(path.dirname(extensionPath), CLAUDE_CODE) }),
  antigravity = require('./engines/antigravity/plugin'), autostart = (o) => require('./agent-host/autostart').reconcile(o),
  stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const id = idOf(extensionPath);
  if (!id) return { codex: 'no manifest', claude: 'no manifest', antigravity: 'no manifest', autostart: 'no manifest' };
  if (!copies.plan(path.dirname(extensionPath), id, { home }).lastCopy) {
    return { codex: 'other copies', claude: 'other copies', antigravity: 'other copies', autostart: 'other copies' };
  }

  const fromCodex = async () => {
    const codexHome = names.codexHomeIn(env, home);
    if (!plugin.installedVersions(codexHome).length) return 'not installed';
    try {
      const extension = () => beside(path.dirname(extensionPath), CODEX)[0] || '';
      const { kept } = await opener({ env, home: agentTowerHome, extension })((engine) => engine.uninstallPlugin());
      log(`removed the work plan plugin from ${codexHome}${kept ? `; its plans were copied to ${kept}` : ''}`);
      return 'removed';
    } catch (e) {
      log(`the work plan plugin was not removed from ${codexHome}: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  /* removeSync() runs no program for a plugin Claude Code does not list, and deletes its marketplace folder. */
  const CLAUDE_RESULT = { removed: 'removed', 'not registered': 'not installed', failed: 'failed' };
  const fromClaude = () => {
    const config = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
    try {
      let claude = '';
      try { claude = String(findClaude() || ''); } catch (_) { claude = ''; }
      const r = claudePlan.removeSync({ claude, env, config, home: agentTowerHome || path.join(home, '.agent-tower'), stamp });
      if (r.outcome !== 'not registered') log(`Claude Code: ${r.said}`);
      return CLAUDE_RESULT[r.outcome] || r.outcome;
    } catch (e) {
      log(`Claude Code: the work plan plugin was not removed from ${config}: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  /* No program is needed: the plugin is a folder of its own, and Antigravity's settings keep only the user's choice. */
  const fromAntigravity = () => {
    const agyHome = antigravity.homeIn(env, home);
    const dir = antigravity.pluginDir(agyHome);
    try {
      const r = antigravity.uninstall({ home: agyHome });
      if (r.config === 'left') {
        log(`Antigravity: ${dir} is not the work plan plugin Agent Tower put there, so it was left in place`);
        return 'another plugin';
      }
      if (!r.removed && r.config !== 'removed') return 'not installed';
      const config = { removed: ` and its entry in ${antigravity.configFile(agyHome)}`, unparsed: `; ${antigravity.configFile(agyHome)} could not be read as JSON, so it was left as it is`, none: '' }[r.config] || '';
      log(r.removed ? `Antigravity: removed the work plan plugin from ${dir}${config}; its plans stay in ${r.plans}`
        : `Antigravity: took the work plan plugin's entry out of ${antigravity.configFile(agyHome)}; its plans stay in ${r.plans}`);
      return 'removed';
    } catch (e) {
      log(`Antigravity: the work plan plugin was not removed from ${dir}: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  /* The entry of the folder of the conversation host's files, found from this home as src/agent-host/dirs.js home()
     finds it. */
  const fromAutostart = async () => {
    const base = agentTowerHome || (env.AGENT_TOWER_HOST_HOME ? path.resolve(env.AGENT_TOWER_HOST_HOME) : path.join(home, '.agent-tower'));
    try {
      const r = await autostart({ wanted: false, force: true, d: require('./agent-host/dirs').dirs(base), env });
      if (r && r.state === 'absent') {
        if (r.changed) log(`removed the entry that starts the conversation host with no window, and its launcher, from ${base}`);
        return r.changed ? 'removed' : 'not installed';
      }
      log(`the entry that starts the conversation host with no window was not removed: ${(r && r.reason) || 'no answer'}`);
      return 'failed';
    } catch (e) {
      log(`the entry that starts the conversation host with no window was not removed: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  /* The scheduled tasks' commands under way, which no host may be left to stop. */
  try {
    const base = agentTowerHome || (env.AGENT_TOWER_HOST_HOME ? path.resolve(env.AGENT_TOWER_HOST_HOME) : path.join(home, '.agent-tower'));
    const n = require('./agent-host/schedule-commands').stopAllIn(base, 'uninstall');
    if (n) log(`asked ${n} scheduled command${n === 1 ? '' : 's'} still running to stop`);
  } catch (e) { log(`the scheduled commands still running were not asked to stop: ${(e && e.message) || e}`); }
  const codex = await fromCodex();
  const claude = fromClaude();
  return { codex, claude, antigravity: fromAntigravity(), autostart: await fromAutostart() };
}

/* The extension's id from the manifest in its folder, '' without one. */
function idOf(extensionPath) {
  try {
    const m = require(path.join(extensionPath, 'package.json'));
    return m && m.publisher && m.name ? `${m.publisher}.${m.name}` : '';
  } catch (_) { return ''; }
}

function startIfUninstalling(extensionPath, { copies = require('../chat/src/shared/installed-copies'), spawn } = {}) {
  const id = extensionPath ? idOf(extensionPath) : '';
  if (!id || !copies.beingUninstalled(extensionPath, id)) return false;
  copies.detachHook(extensionPath, spawn, path.join('src', 'uninstall.js'));
  return true;
}

if (require.main === module) run().catch((e) => console.log(`the uninstall hook stopped: ${(e && e.message) || e}`));

module.exports = { run, startIfUninstalling };
