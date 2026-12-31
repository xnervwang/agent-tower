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
 * log says when. An install that fails, as one whose old copy cannot be moved aside or written over while a process holds
 * it, is said once in the window with its reason, the rest of the pass done all the same; the pass runs again by
 * itself, retryFirstMs after the first failure and twice as long after each further one, at most RETRY_MOST_MS apart,
 * until the plugin is in place, and the log says each try.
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
 * From agy 1.6.2 on, agy keeps a plugin with hooks off until the user reviews its hooks in agy's /plugin (Antigravity's
 * CLI changelog, 1.6.2). Where agy records that review, and which ways of installing a plugin it holds for one, are not
 * documented, so nothing here writes a review for the user: the window asks agy instead (checkReview(): the engine's
 * pluginReview(), `agy plugin list --json` on the first channel), once after each pass, when the row above the plan or
 * planOn(true) is first read with the engine there, and again at most every reviewEveryMs while the plugin awaits a
 * review. While agy lists this copy as not enabled though Agent Tower's
 * files and config.json load it, the plugin counts as awaiting review: plugin.js setAwaitingReview() leaves its marker
 * beside the plans, which the conversation host reads too (plugin.js held()), planOn(true) is false, the row above an
 * Antigravity conversation's plan (planNotice(), docs/protocol.md) says how to review it, and once in the window a
 * warning says so, with Open Antigravity CLI, which runs agy on the first channel in a terminal and looks again when
 * that terminal closes. Once agy lists it as enabled, or the plugin is off for a reason of its own, the marker goes.
 *
 * deps: vscode, storage (this extension's global storage folder: the marker in config.json), log(line), zone() (the
 * reader's time zone), engine() (the Antigravity engine as the window sees it, with pluginReview(), or null before
 * the engines are made), engines() (the window's engines, for the first channel and the program of Antigravity's); for
 * tests env, userHome, platform, launcher (the launcher's path, the one in userHome by default), agy (plugin.js
 * install's), install (plugin.js install), everyMs (how long planOn(true) keeps what it found of the plugin),
 * reviewEveryMs (REVIEW_EVERY_MS), retryFirstMs (RETRY_FIRST_MS), now.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const tokenMode = require('../../../src/token-mode');
const plugin = require('../../../src/engines/antigravity/plugin');
const planOnState = require('../../../src/antigravity-plan-on');
const planOffer = require('./plan-offer');
const nodeLauncher = require('../../../src/node-launcher');
const noticeTime = require('../../../src/notice-time');
const { launchOf } = require('../../../src/engines/channels');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellAntigravityYourTimeZone' });
const OWN_SWITCHES = Object.freeze([KEYS.timeZone]);
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* How often agy is asked again whether it loads the plugin, as the row above the plan is read. */
const REVIEW_EVERY_MS = 60000;
/* When a pass whose install failed runs again: a minute after the first failure, twice as long after each further one,
   at most half an hour apart. */
const RETRY_FIRST_MS = 60000;
const RETRY_MOST_MS = 30 * 60000;
/* The warning of an install that failed, once in the window. */
const installWarning = (dir, why) => `Agent Tower couldn’t update the work plan plugin for Antigravity in ${dir}: ${why}. `
  + 'Antigravity conversations keep the copy already there until Agent Tower updates it, which it tries again by itself.';
const OPEN_AGY = 'Open Antigravity CLI';
const REVIEW_NOTICE = Object.freeze({
  title: 'Work plan plugin off in Antigravity',
  description: 'Review its hook commands in agy or the Antigravity app.',
  detail: 'Run agy, type /plugin, open the Installed tab, and select agent-work-plan. Press Space, read the hook commands, and press y '
    + 'to confirm when prompted. In the Antigravity app, open Plugins, then Installed, and choose Enable from the ⋮ menu beside '
    + 'agent-work-plan. Read the hook commands in the dialog and confirm.',
  command: '', arguments: [] });
const REVIEW_WARNING = 'Antigravity is keeping the work plan plugin off. Until agy loads it, Antigravity conversations have no work plan and '
  + "cannot be supervisors. Review the hook commands for agent-work-plan in agy's /plugin menu or in the Antigravity app.";
/* A build as the copy's marker gives it (plugin.js builtBy), for the log. */
const buildText = (b) => [b && b.version ? b.version : 'no version', b && b.installed ? `installed ${new Date(b.installed).toISOString()}` : 'not installed by VS Code',
  ...(b && b.id ? [`build ${b.id}`] : [])].join(', ');

function createAntigravityWorkPlan({ vscode, storage, log = () => {}, zone = () => '', env = process.env, userHome = os.homedir(),
  platform = process.platform, launcher = nodeLauncher.launcherPath({ home: userHome, platform }), agy, install = plugin.install, everyMs, engine = () => null, engines = () => [],
  reviewEveryMs = REVIEW_EVERY_MS, retryFirstMs = RETRY_FIRST_MS, now = Date.now } = {}) {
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
  /* The next pass after an install that failed, and the wait before the one after it. */
  let retryTimer = null;
  let retryWait = retryFirstMs;
  let warnedInstall = false;
  function installFailed(e) {
    const why = String((e && e.message) || e);
    const dir = plugin.pluginDir(home);
    if (!retryTimer && !disposed) {
      retryTimer = setTimeout(() => { retryTimer = null; sync(); }, retryWait);
      if (typeof retryTimer.unref === 'function') retryTimer.unref();
    }
    log(`Antigravity work plan: the plugin could not be put in ${dir}: ${why}; tried again in ${Math.round(retryWait / 1000)} s`);
    retryWait = Math.min(retryWait * 2, RETRY_MOST_MS);
    if (warnedInstall || disposed) return;
    warnedInstall = true;
    Promise.resolve(noticeTime.warning(vscode, installWarning(dir, why))).catch((err) => log(`Antigravity work plan: ${(err && err.message) || err}`));
  }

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
        let failed = null;
        try { r = await install({ home, launcher, platform, ...agyOpts }); } catch (e) { failed = e; }
        if (failed) installFailed(failed);
        else {
          retryWait = retryFirstMs;
          if (r.skipped) tellOnce('foreign', `Antigravity work plan: ${r.path} is another plugin of the same name, so the work plan plugin was not installed`);
          else if (r.changed) {
            log(`Antigravity work plan: the plugin ${r.version} is in ${r.path} (${r.launcher})${r.fromPython ? ', in place of the copy fitted to Python, whose .py files stay while a conversation agy started before may run them' : ''}`
              + `${r.inPlace ? ', written over the copy there file by file, as a process holds its folder' : ''}`);
          } else if (r.newer) tellOnce(`newer ${buildText(r.newer)}`, `Antigravity work plan: the copy a newer build of Agent Tower put in ${r.path} (${buildText(r.newer)}) is left in place`);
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
      }
      writeSettings();
      writeZone(zone());
      state.again();
      changed.fire();
      lookDue = true;
      checkReview(false).catch(() => {});
      return r;
    })().catch((e) => { log(`Antigravity work plan: ${(e && e.message) || e}`); return null; }).finally(() => { running = null; });
    return running;
  }

  /* Whether agy keeps this copy off for a review of its hooks, as the last look found it (or the marker another window
     left, before this one has looked); whether a look is due (none has been made since the window started or since the
     last pass); when the last look was; the look running now; and whether the warning was shown in this window. */
  let awaiting = !!plugin.awaitingReview(home);
  let lookDue = true;
  let lookedAt = -Infinity;
  let looking = null;
  let warned = false;
  let disposed = false;
  /* Runs agy on the first channel in a terminal of this window, for the user to review the plugin there; looks again
     once that terminal closes. */
  async function openAgy() {
    let e = null;
    try { e = (engines() || []).find((x) => x && x.id === 'antigravity') || null; } catch (_) { e = null; }
    const channels = e && typeof e.channels === 'function' ? e.channels() || [] : [];
    const l = channels.length ? launchOf(channels[0], { program: await e.program(), args: [], baseEnv: {} }) : null;
    if (!l) { log('Antigravity work plan: no agy to open for the review'); return false; }
    const t = vscode.window.createTerminal({ name: 'Antigravity: review plugins', shellPath: l.command, shellArgs: l.args, env: l.env });
    t.show(false);
    if (typeof vscode.window.onDidCloseTerminal === 'function') {
      const sub = vscode.window.onDidCloseTerminal((closed) => {
        if (closed !== t) return;
        sub.dispose();
        checkReview(true).catch(() => {});
      });
      subs.push(sub);
    }
    log(`Antigravity work plan: opened ${l.command} ${l.args.join(' ')} in a terminal for the review of the plugin`);
    return true;
  }
  function noteAwaiting(on, version) {
    try { plugin.setAwaitingReview(home, on ? { since: now(), version } : null); } catch (e) { log(`Antigravity work plan: ${(e && e.message) || e}`); }
    state.again();
    if (on === awaiting) return;
    awaiting = on;
    log(on ? `Antigravity work plan: agy ${version} lists the plugin as off though nothing here turned it off, so it waits for a review of its hooks in agy's /plugin`
      : 'Antigravity work plan: agy loads the plugin');
    if (!disposed) changed.fire();
    if (on && !warned && !disposed) {
      warned = true;
      Promise.resolve(noticeTime.warning(vscode, REVIEW_WARNING, OPEN_AGY)).then((pick) => (pick === OPEN_AGY ? openAgy() : undefined))
        .catch((e) => log(`Antigravity work plan: ${(e && e.message) || e}`));
    }
  }
  /* Asks agy whether it loads this copy (the engine's pluginReview) when `force`d, when a look is due, or while the
     plugin awaits a review and the last look was reviewEveryMs ago or more, so that the row goes soon after the user
     reviews it; otherwise agy is not run again. Resolves whether the plugin awaits a review. Only a copy Agent Tower's
     files and config.json load, while the work plan runs, is asked about; with no engine to ask, or when agy could not
     answer, what was known stays. */
  function checkReview(force = true) {
    if (looking) return looking;
    if (!force && !lookDue && !(awaiting && now() - lookedAt >= reviewEveryMs)) return Promise.resolve(awaiting);
    looking = (async () => {
      const v = values();
      const s = plugin.status({ home });
      if (!trusted() || !v.enabled || v.unloaded || !s.ours || !s.loaded) { lookedAt = now(); lookDue = false; noteAwaiting(false, ''); return awaiting; }
      let e = null;
      try { e = engine(); } catch (_) { e = null; }
      if (!e || typeof e.pluginReview !== 'function') return awaiting;
      let r;
      try { r = await e.pluginReview(plugin.PLUGIN); } catch (err) { tellOnce(`review ${(err && err.message) || err}`, `Antigravity work plan: whether agy loads the plugin could not be read: ${(err && err.message) || err}`); return awaiting; }
      lookedAt = now();
      lookDue = false;
      if (!r || !r.applies) { noteAwaiting(false, ''); return awaiting; }
      if (r.failed) { tellOnce(`review ${r.failed}`, `Antigravity work plan: ${r.command || 'agy plugin list --json'} ${r.failed}`); return awaiting; }
      const norm = (p) => { const x = path.resolve(p); return platform === 'win32' ? x.toLowerCase() : x; };
      const here = !r.path || norm(r.path) === norm(plugin.pluginDir(home));
      noteAwaiting(!!r.listed && r.enabled === false && here, r.version || '');
      return awaiting;
    })().finally(() => { looking = null; });
    return looking;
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
      if (!full) return true;
      if (started) checkReview(false).catch(() => {});
      return trusted() && state.loaded();
    },
    /* The row above an Antigravity conversation's plan: how to review the plugin while agy keeps it off for that, or
       null. */
    planNotice: () => {
      if (started) checkReview(false).catch(() => {});
      return trusted() && awaiting ? { ...REVIEW_NOTICE } : null;
    },
    checkReview: () => checkReview(true),
    again: () => state.again(),
    onDidChange: changed.event,
    dispose() {
      disposed = true;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createAntigravityWorkPlan, KEYS, OWN_SWITCHES, UNLOADED_MARKER, REVIEW_EVERY_MS, RETRY_FIRST_MS };
