// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Claude Code conversations in this window: src/claude-workplan, run at activation and every ten
 * minutes until the conversation host does it. Each pass keeps the plugin's staged copy up to date and registered,
 * writes config.json and the reader's time zone for the hooks, and follows the token mode: Interface features has
 * Claude Code stop loading the plugin, and the next mode load it again. While Claude Code loads another copy of the
 * plugin, from another marketplace, this one is not registered beside it (others()), so that a conversation does not
 * run both copies' hooks.
 *
 *   config.json   { enabled, brief, tellTimeZone, replyImages, skillSearch } from Agent Tower's token mode, as for OpenCode
 *                 (src/host/work-plan.js); in Custom, agentTower.chat.workPlan, agentTower.chat.conversationBrief and
 *                 agentTower.chat.tellClaudeYourTimeZone decide.
 *
 * Python is looked for at activation, and again on each pass while none has been found: on a machine without one the
 * plugin is staged with no hooks and no skills, and once the user has fetched Python (src/host/work-plan.js offers it)
 * the next pass stages it with them.
 *
 * In Restricted Mode nothing runs until the workspace is trusted.
 */
const plan = require('../claude-workplan');
const tokenMode = require('../shared/token-mode');
const planOffer = require('./plan-offer');
const hookSettings = require('../shared/hook-settings');
const runtime = require('../shared/python-runtime');
const { findProgram } = require('../../../src/engines/claude/launch');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellClaudeYourTimeZone' });
/* Whether the chat pages draw a reply's images, and so whether the plugin tells Claude it can show one. */
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const EVERY_MS = 10 * 60 * 1000;

/*
 * deps:
 *   vscode, storage      the API, and this extension's global storage folder (the marker in config.json)
 *   log(line)            optional
 *   zone()               optional: the reader's time zone, written for the hooks
 *   find, claude, env    for tests: python-runtime's findPython, the claude program's path, the environment
 *   home                 for tests: the folder the plugin's marketplace copy is kept under (~/.agent-tower)
 */
function createClaudeWorkPlan({ vscode, storage, log = () => {}, zone = () => '', find = runtime.findPython, claude, env = process.env, home } = {}) {
  const subs = [];
  const config = plan.configDir(env);
  let python = null;
  let started = false;
  let running = null;
  let timer = null;
  let problem = null;
  const trusted = () => vscode.workspace.isTrusted !== false;
  const program = () => (claude !== undefined ? claude : findProgram({ env }));

  function runs(id) {
    const key = KEYS[id];
    if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
    const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
    if (by !== null) return by;
    const [section, name] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
    return vscode.workspace.getConfiguration(section).get(name, true) !== false;
  }
  const values = () => {
    const unloaded = tokenMode.unloadsPlugin(tokenMode.modeNow(vscode));
    return { enabled: runs('workPlan'), brief: runs('conversationBrief'), tellTimeZone: runs('timeZone'),
      replyImages: !unloaded && vscode.workspace.getConfiguration('agentTower.chat').get('replyImages', true) !== false,
      skillSearch: tokenMode.skillSearchValue(vscode), ...planOffer.offerValues(vscode) };
  };

  function writeSettings() {
    if (!trusted()) return false;
    try {
      const wrote = hookSettings.writeHookSettings(plan.planDir(config), values(), { marker: storage });
      if (wrote) log(`Claude Code work plan settings: ${JSON.stringify(values())}`);
      return wrote;
    } catch (e) { log(`writing the Claude Code work plan settings failed: ${e.message}`); return false; }
  }

  /* The reader's zone for tell-time-zone.py. */
  function writeZone(zone) {
    if (!zone || !trusted()) return false;
    try { return hookSettings.writeClientZone(plan.planDir(config), zone); } catch (e) { log(`writing the time zone for Claude Code failed: ${e.message}`); return false; }
  }

  const said = (what, r) => {
    problem = r && r.ok === false ? { step: r.step || what, said: r.said || r.error || '' } : null;
    log(`Claude Code work plan: ${what}: ${r && r.ok === false ? `${r.step || 'failed'}: ${r.said || r.error || ''}` : (r && (r.said || r.state)) || 'done'}`);
  };

  async function locate() {
    try { python = await find(undefined, runtime.pythons(storage)); } catch (e) { log(`looking for Python failed: ${e.message}`); }
    log(python ? `Claude Code work plan Python: ${python.executable} (${python.version})` : 'Claude Code work plan Python: none found');
  }

  async function followMode() {
    const r = await plan.followTokenMode({ unload: tokenMode.unloadsPlugin(tokenMode.modeNow(vscode)), claude: program(), env, config });
    if (r !== 'left') log(`Claude Code work plan: the token mode is ${tokenMode.labelOf(tokenMode.modeNow(vscode))}: ${r}`);
    return r;
  }

  /* One pass; a pass already running is waited for rather than run twice. Resolves to the registration's answer, or
     null when nothing was registered. */
  function sync() {
    if (!trusted()) return Promise.resolve(null);
    if (running) return running;
    running = (async () => {
      if (!python) await locate();
      const other = plan.listed(config, plan.REF) ? [] : plan.others({ config });
      if (other.length) {
        said('the plugin', { ok: false, step: 'registering the plugin', said: `Claude Code loads ${other.join(' and ')}, so this copy is not registered beside it` });
        return null;
      }
      const reg = await plan.register({ claude: program(), env, config, home, python });
      if (!reg.ok || reg.changed) said('the plugin', reg);
      writeSettings();
      writeZone(zone());
      await followMode();
      return reg;
    })().catch((e) => { log(`Claude Code work plan: ${(e && e.message) || e}`); return null; }).finally(() => { running = null; });
    return running;
  }

  async function start() {
    if (started || !trusted()) return;
    started = true;
    await sync();
    timer = setInterval(() => { sync(); }, EVERY_MS);
    if (timer.unref) timer.unref();
  }

  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if ([...Object.values(KEYS), REPLY_IMAGES].some((k) => e.affectsConfiguration(k)) || tokenMode.affectsSkillSearch(e) || planOffer.affectsOffer(e)) writeSettings();
    if (e.affectsConfiguration(tokenMode.SETTING)) { writeSettings(); if (trusted()) followMode().catch(() => {}); }
  }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));

  return {
    start,
    sync,
    writeSettings,
    writeZone,
    values,
    planDir: () => plan.planDir(config),
    problem: () => problem,
    get python() { return python; },
    dispose() {
      if (timer) clearInterval(timer);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createClaudeWorkPlan, KEYS, EVERY_MS };
