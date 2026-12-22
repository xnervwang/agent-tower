// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Antigravity conversations in this window: the plugin agent-work-plan in Antigravity's plugins folder
 * (src/engines/antigravity/plugin.js). A pass runs at activation and again when the token mode changes: the plugin is
 * installed when Antigravity's copy is not this build's, its scripts run by the Node launcher in this home
 * (src/node-launcher.js, which chat/index.js writes at activation), and config.json and the reader's time zone are written
 * for the hooks. Antigravity finds a plugin folder by itself, so nothing is registered and no program is run. A copy a
 * newer build of Agent Tower put there, or one a build neither newer nor older put there while its window runs, is left
 * in place (plugin.js install), and the log says so once for each such build. The Python files a copy fitted to Python
 * leaves for the conversations agy started before go once none of those can still run (plugin.js settleLegacy), and the
 * log says when.
 *
 * The token mode's Interface features turns the plugin off in its own plugin.json (setLoaded) and leaves UNLOADED_MARKER
 * beside the plans; the first pass in any other mode that finds the marker turns the plugin on again and removes it. A
 * plugin the user turned off in Antigravity's own settings (config.json's `plugins` table, which wins over plugin.json)
 * stays off: this window never writes that file. While the work plan does not run (Interface features, or Custom with
 * agentTower.chat.workPlan off) a pass does not install the plugin. In Restricted Mode nothing runs until the workspace
 * is trusted.
 *
 *   config.json   { enabled, brief, tellTimeZone, replyImages, skillSearch, unloaded } and the plan offer's numbers, from
 *                 the token mode as for Claude Code (claude-work-plan.js values()); in Custom, agentTower.chat.workPlan,
 *                 agentTower.chat.conversationBrief and agentTower.chat.tellAntigravityYourTimeZone decide. skillSearch
 *                 is always off
 *   planOn(full)  whether the work plan runs in Antigravity here (chat/index.js gives it the engine sources): the values
 *                 keep it on; with `full`, also outside Restricted Mode, with this build's plugin installed and loaded,
 *                 as the conversation host judges it (src/antigravity-plan-on.js). onDidChange fires after each pass.
 *   a notice      once in the window for the switch only Antigravity conversations have (OWN_SWITCHES) changed outside
 *                 Custom, with Switch to Custom (tokenMode.warnOutsideCustom). The work plan's and the brief's, which every
 *                 agent of the chat pages shares, are src/host/work-plan.js's to tell about.
 *
 * deps: vscode, storage (this extension's global storage folder: the marker in config.json), log(line), zone() (the
 * reader's time zone); for tests env, userHome, platform, launcher (the launcher's path, the one in userHome by default),
 * agy (plugin.js install's), everyMs (how long planOn(true) keeps what it found of the plugin).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const tokenMode = require('../../../src/token-mode');
const plugin = require('../../../src/engines/antigravity/plugin');
const planOnState = require('../../../src/antigravity-plan-on');
const planOffer = require('./plan-offer');
const nodeLauncher = require('../../../src/node-launcher');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellAntigravityYourTimeZone' });
const OWN_SWITCHES = Object.freeze([KEYS.timeZone]);
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* A build as the copy's marker gives it (plugin.js builtBy), for the log. */
const buildText = (b) => [b && b.version ? b.version : 'no version', b && b.installed ? `installed ${new Date(b.installed).toISOString()}` : 'not installed by VS Code',
  ...(b && b.id ? [`build ${b.id}`] : [])].join(', ');

function createAntigravityWorkPlan({ vscode, storage, log = () => {}, zone = () => '', env = process.env, userHome = os.homedir(),
  platform = process.platform, launcher = nodeLauncher.launcherPath({ home: userHome, platform }), agy, everyMs } = {}) {
  const subs = [];
  const home = plugin.homeIn(env, userHome);
  const state = planOnState.createAntigravityPlanOn({ home: () => home, ...(everyMs !== undefined ? { everyMs } : {}) });
  const changed = new vscode.EventEmitter();
  subs.push(changed);
  let started = false;
  let running = null;
  const told = new Set();
  const tellOnce = (key, line) => { if (!told.has(key)) { told.add(key); log(line); } };
  const trusted = () => vscode.workspace.isTrusted !== false;

  function runs(id) {
    const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
    if (by !== null) return by;
    const key = KEYS[id];
    if (!key) return true;
    return tokenMode.effective(vscode, key) !== false;
  }
  const values = () => ({ enabled: runs('workPlan'), brief: runs('conversationBrief'), tellTimeZone: runs('timeZone'),
    replyImages: vscode.workspace.getConfiguration('agentTower.chat').get('replyImages', true) !== false,
    /* Off whatever agentTower.skillSearch says: agy loads skills by their descriptions itself, and no skill list is
       written for an Antigravity conversation. A copy of the plugin an earlier build installed, which still runs the
       note, reads this file too. */
    skillSearch: 'off', unloaded: tokenMode.unloadsPlugin(tokenMode.modeNow(vscode)),
    ...planOffer.offerValues(vscode) });

  function writeSettings() {
    if (!trusted()) return false;
    try {
      const wrote = plugin.writeSettings(home, values(), { marker: storage });
      if (wrote) log(`Antigravity work plan settings: ${JSON.stringify(values())}`);
      return wrote;
    } catch (e) { log(`writing the Antigravity work plan settings failed: ${e.message}`); return false; }
  }
  function writeZone(z) {
    if (!z || !trusted()) return false;
    try { return plugin.writeClientZone(home, z); } catch (e) { log(`writing the time zone for Antigravity failed: ${e.message}`); return false; }
  }

  const marker = () => path.join(plugin.planDir(home), UNLOADED_MARKER);
  const agyOpts = agy ? { agy } : {};

  /* One pass; a pass already running is waited for rather than run twice. */
  function sync() {
    if (!trusted()) return Promise.resolve(null);
    if (running) return running;
    running = (async () => {
      const v = values();
      let r = null;
      if (v.unloaded) {
        const s = plugin.status({ home });
        if (s.ours && !fs.existsSync(marker())) {
          fs.mkdirSync(plugin.planDir(home), { recursive: true });
          fs.writeFileSync(marker(), `${new Date().toISOString()}\n`);
          plugin.setLoaded({ home, enabled: false });
          log('Antigravity work plan: turned off for the token mode Interface features');
        }
      } else if (v.enabled || plugin.status({ home }).ours) {
        r = await plugin.install({ home, launcher, platform, ...agyOpts });
        if (r.skipped) tellOnce('foreign', `Antigravity work plan: ${r.path} is another plugin of the same name, so the work plan plugin was not installed`);
        else if (r.changed) log(`Antigravity work plan: the plugin ${r.version} is in ${r.path} (${r.launcher})${r.fromPython ? ', in place of the copy fitted to Python, whose .py files stay while a conversation agy started before may run them' : ''}`);
        else if (r.newer) tellOnce(`newer ${buildText(r.newer)}`, `Antigravity work plan: the copy a newer build of Agent Tower put in ${r.path} (${buildText(r.newer)}) is left in place`);
        else if (r.tied) {
          tellOnce(`tied ${buildText(r.tied)}`, `Antigravity work plan: the copy another build of Agent Tower put in ${r.path} (${buildText(r.tied)}) is left in place: `
            + 'neither build is newer than the other, and the window that put it there is still running');
        }
        if (r.legacy === 'removed') log(`Antigravity work plan: the Python files left in ${r.path} for conversations started before it moved to Node are removed, none of those running now`);
        if (!r.skipped && fs.existsSync(marker())) {
          plugin.setLoaded({ home, enabled: true });
          fs.rmSync(marker(), { force: true });
          log('Antigravity work plan: turned on again, as the token mode does not keep it off');
        }
      }
      writeSettings();
      writeZone(zone());
      state.again();
      changed.fire();
      return r;
    })().catch((e) => { log(`Antigravity work plan: ${(e && e.message) || e}`); return null; }).finally(() => { running = null; });
    return running;
  }

  async function start() {
    if (started || !trusted()) return;
    started = true;
    await sync();
  }

  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(tokenMode.SETTING) || Object.values(KEYS).some((k) => e.affectsConfiguration(k))) {
      writeSettings();
      if (started) sync();
      return;
    }
    if (e.affectsConfiguration(REPLY_IMAGES) || tokenMode.affectsSkillSearch(e) || planOffer.affectsOffer(e)) writeSettings();
  }));
  subs.push(tokenMode.warnOutsideCustom(vscode, OWN_SWITCHES, { log }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));

  return {
    start,
    sync,
    writeSettings,
    writeZone,
    values,
    planDir: () => plugin.planDir(home),
    planOn: (full = false) => {
      const v = values();
      if (!state.on(v)) return false;
      return !full || (trusted() && state.loaded());
    },
    again: () => state.again(),
    onDidChange: changed.event,
    dispose() {
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createAntigravityWorkPlan, KEYS, OWN_SWITCHES, UNLOADED_MARKER };
