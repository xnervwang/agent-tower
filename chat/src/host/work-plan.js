// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan in this window. The plugin and the shared scripts are copied to where OpenCode finds them
 * (src/workplan).
 *
 *   config.json   { enabled, brief, tellTimeZone, wakeUps, replyImages, skillSearch, unloaded } from Agent Tower's token mode
 *                 (../src/token-mode.js): Interface turns them off and sets unloaded, which the plugin treats as
 *                 being unloaded (opencode-plugin/agent-work-plan/index.js). skillSearch is Agent Tower's
 *                 agentTower.skillSearch, off in Interface (skillSearchValue).
 *                 Essential keeps the plan and the time-zone note without the brief, All keeps all three, and in Custom
 *                 agentTower.chat.workPlan, agentTower.chat.conversationBrief and
 *                 agentTower.chat.tellOpenCodeYourTimeZone decide; wakeUps, which has the plugin offer set_wakeup and
 *                 clear_wakeup (src/host/wakeups.js), is on in All features, and in Custom while
 *                 agentTower.chat.opencode.wakeUps is. replyImages is on outside Interface while
 *                 agentTower.chat.replyImages is: the chat page draws the local images a reply links. Written at
 *                 activation and on every change of those settings and of agentTower.skillSearch;
 *                 the plugin reads it at each user message, so a change applies from the next one.
 *   pythons/<machine> the Python this machine found (src/shared/python-runtime.js), one record per machine sharing
 *                 the home folder (src/workplan writeLauncher). The plugin runs its scripts on Node and reads no
 *                 record, so no row above the plan says when none was found; the records are for an OpenCode started
 *                 before an upgrade, which still runs the plugin of an earlier build on the Python its machine's
 *                 record names. Looking for Python, the offer of python.org's build on Windows once per machine and
 *                 Python version (src/shared/python-offer.js), and the commands to download one and to look again
 *                 stay for the Antigravity plugin, which still runs its hooks on Python and looks for it where this
 *                 window downloads it (src/host/antigravity-work-plan.js).
 *   OpenCode 1    keeps no plan. The user hears it once per workspace and OpenCode version (a reload starts a new
 *                 extension host, so memory alone would say it again), and a row above the plan keeps showing it.
 *
 * In Restricted Mode nothing is copied or written until the workspace is trusted.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const workplan = require('../workplan');
const tokenMode = require('../../../src/token-mode');
const planOffer = require('./plan-offer');
const hookSettings = require('../shared/hook-settings');
const runtime = require('../shared/python-runtime');
const pythonOffer = require('../shared/python-offer');
const noticeTime = require('../../../src/notice-time');

/* By the token mode's feature id. */
const KEYS = Object.freeze({ workPlan: `${brand.prefix}.workPlan`, conversationBrief: `${brand.prefix}.conversationBrief`,
  timeZone: `${brand.prefix}.tellOpenCodeYourTimeZone`, wakeUps: `${brand.prefix}.opencode.wakeUps`, resources: `${brand.prefix}.resources`,
  scheduleTools: `${brand.prefix}.scheduleTools` });
/* The scheduled tasks' own switch, without which the scheduled-task tools are not offered. */
const SCHEDULED = `${brand.prefix}.scheduledTasks`;
/* Whether the chat pages draw a reply's images, and so whether the plugin tells the model it can show one. */
const REPLY_IMAGES = `${brand.prefix}.replyImages`;
/* Download Python for Work Plans and Look for Python Again for Work Plans: the OpenCode plugin no longer runs on Python,
   and they stay for the Antigravity plugin, which does. */
const DOWNLOAD = `${brand.prefix}.downloadPython`;
const RETRY = `${brand.prefix}.findPython`;
const WITHOUT = 'Until then the plugin adds nothing to the conversations.';
/* How often this machine's Python record is marked as rewritten while the window stays open: well within the month after
   which another machine removes a record nobody rewrote (chat/src/claude-workplan/pythons.js RECORD_TTL_MS). */
const KEEP_RECORD_MS = 6 * 3600e3;
const TOLD_KEY = `${brand.prefix}.toldWorkPlanNeedsOpenCode2`;
/* A build as the plugin copy's note gives it (src/workplan install()), for the log: the note is the Claude Code copy's,
   so it reads as that one's does, with its package's build id where the note has one. */
const { stampText: buildText } = require('../claude-workplan');

/*
 * deps:
 *   vscode, extensionPath, storage   the API, this extension's folder, its global storage folder (the marker in config.json)
 *   tell(text)                       shows a message
 *   memo                             optional Memento (workspaceState) remembering which OpenCode version was told about
 *   log(line)                        optional
 *   find, download, build            python-runtime's, replaceable in tests
 */
function createWorkPlan({ vscode, extensionPath, storage, memo = null, tell = () => {}, log = () => {}, find = runtime.findPython, download = runtime.download,
  build = runtime.build }) {
  const noticed = new vscode.EventEmitter();
  const subs = [noticed];
  let installProblem = null;
  let pythonProblem = null;
  let python = null;
  let told = false;
  let oldOpenCode = null;
  let started = false;
  const trusted = () => vscode.workspace.isTrusted !== false;

  /* Whether feature `id` of the token mode runs now: outside Custom the mode's table decides, in Custom our own setting
     does. */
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
    return { enabled: runs('workPlan'), brief: runs('conversationBrief'), tellTimeZone: runs('timeZone'), wakeUps: !unloaded && runs('wakeUps'),
      resources: !unloaded && runs('resources'),
      scheduleTools: !unloaded && runs('scheduleTools') && vscode.workspace.getConfiguration(brand.prefix).get('scheduledTasks', false) === true,
      replyImages: !unloaded && vscode.workspace.getConfiguration(brand.prefix).get('replyImages', true) !== false,
      skillSearch: tokenMode.skillSearchValue(vscode), unloaded, ...planOffer.offerValues(vscode) };
  };

  function writeSettings() {
    if (!trusted()) return false;
    try {
      const wrote = hookSettings.writeHookSettings(workplan.planDir(), values(), { marker: storage });
      if (wrote) log(`work plan settings: ${JSON.stringify(values())} (${tokenMode.labelOf(tokenMode.modeNow(vscode))})`);
      return wrote;
    } catch (e) {
      log(`writing the work plan settings failed: ${e.message}`);
      return false;
    }
  }

  function install() {
    try {
      const r = workplan.install({ from: path.join(extensionPath, 'opencode-plugin') });
      if (r.changed) log(`work plan plugin copied to ${r.dir}`);
      if (r.newer) log(`work plan plugin: the copy a newer build of Agent Tower put in ${r.dir} (${buildText(r.newer)}) is left in place`);
      if (r.tie) log(`work plan plugin: the copy another build of Agent Tower put in ${r.dir} (${buildText(r.tie)}) is left in place: neither build is newer than the other`);
      installProblem = null;
    } catch (e) {
      installProblem = { step: 'Copying the work plan plugin', said: e.message };
      log(`${installProblem.step} failed: ${e.message}`);
    }
    noticed.fire();
    /* Whether this machine still runs an OpenCode that loaded the plugin of a build that ran the scripts on Python, which
       the copy keeps their Python files for until none is left (src/workplan install()). */
    Promise.resolve().then(() => workplan.notePythonGone())
      .catch((e) => log(`looking for OpenCode processes of an earlier build failed: ${(e && e.message) || e}`));
  }

  /* This machine's Python record (src/workplan writeLauncher), once Python was looked for: written when the answer
     changes, and marked as rewritten on every OpenCode start and every KEEP_RECORD_MS besides, once it is an hour old
     (chat/src/claude-workplan/pythons.js MARK_EVERY_MS), so that another machine sharing the home folder never removes
     it as a record nobody uses. The plugin no longer reads it: it is kept for an OpenCode started before an upgrade,
     whose plugin of an earlier build starts its scripts with the Python this record names. */
  let looked = false;
  const keepRecord = () => {
    if (!looked || !trusted()) return;
    try { workplan.writeLauncher(python); } catch (e) { log(`writing this machine's Python record failed: ${e.message}`); }
  };
  const keeper = setInterval(keepRecord, KEEP_RECORD_MS);
  if (keeper.unref) keeper.unref();
  subs.push({ dispose: () => clearInterval(keeper) });

  /* Looked for at start and by RETRY, for the record above and for the Antigravity plugin: each look fires
     onDidChangeNotice, on which the Antigravity work plan, while it has no Python, looks for one and installs its
     plugin again (chat/index.js, src/host/antigravity-work-plan.js sync). */
  async function findPython() {
    const tried = runtime.pythons(storage);
    let found = null;
    try { found = await find(undefined, tried); } catch (e) { log(`looking for Python failed: ${e.message}`); }
    python = found;
    looked = true;
    keepRecord();
    if (found) {
      log(`work plan Python: ${found.executable} (${found.version})`);
      pythonProblem = null;
    } else {
      pythonProblem = pythonOffer.notice(tried, { download: DOWNLOAD, install: RETRY, without: WITHOUT });
      log(`work plan Python: none found (tried ${tried.map((l) => l.join(' ')).join(', ')})`);
    }
    noticed.fire();
    return found;
  }

  /* One download at a time in this window, into the folder the Antigravity plugin looks for Python in as well
     (src/shared/python-runtime.js pythons). */
  const getPython = pythonOffer.single(() => vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `Downloading Python ${runtime.VERSION} from python.org` },
    async () => {
      const r = await download(undefined, { userAgent: brand.packageName });
      log(`python download: ${r.said}`);
      if (!r.ok) { Promise.resolve(noticeTime.error(vscode, `Downloading Python failed. ${r.said}`)).catch(() => {}); return false; }
      await findPython();
      tell(`Python is installed; the work plan starts with the next message.`);
      return true;
    }));

  async function start() {
    if (started || !trusted()) return;
    started = true;
    install();
    writeSettings();
    const found = await findPython();
    /* The offer to download Python, for the Antigravity plugin (DOWNLOAD). */
    if (!found) {
      await pythonOffer.offer({ ask: (message, ...buttons) => noticeTime.info(vscode, message, ...buttons), get: getPython })
        .catch((e) => log(`asking whether to download Python failed: ${e.message}`));
    }
  }

  subs.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (tokenMode.affectsSkillSearch(e) || planOffer.affectsOffer(e) || [...Object.values(KEYS), REPLY_IMAGES, SCHEDULED].some((k) => e.affectsConfiguration(k))) writeSettings();
    }),
    tokenMode.warnOutsideCustom(vscode, Object.values(KEYS), { log }),
    vscode.commands.registerCommand(DOWNLOAD, async () => {
      /* python.org's embeddable build is for Windows only: elsewhere the command says how to get one instead. */
      if (!build()) {
        Promise.resolve(noticeTime.info(vscode, `python.org publishes an embeddable Python for Windows only. `
          + `On this machine, install Python 3 and run "${brand.displayName}: Look for Python Again for Work Plans".`)).catch(() => {});
        return false;
      }
      const pick = await noticeTime.info(vscode, `Download Python ${runtime.VERSION} from python.org?`,
        { modal: true, detail: `11 MB, saved in ${runtime.home()}.` }, 'Download');
      return pick === 'Download' ? getPython() : false;
    }),
    vscode.commands.registerCommand(RETRY, () => findPython()),
  );
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));

  return {
    start,
    writeSettings,
    values,
    findPython,
    /* Adds the plugin's environment, its inline configuration and each conversation's folder for images (written
       without asking) to the options OpenCode starts with. Only while the plugin is in place: it is not copied in
       Restricted Mode, nor when copying failed. */
    launch(options) {
      const o = options || {};
      if (!fs.existsSync(path.join(workplan.pluginDir(), 'index.js'))) return { ...o, quietFolder: null };
      keepRecord();
      return { ...o, env: { ...(o.env || {}), ...workplan.pluginEnv() }, config: (line) => workplan.configFor(line),
        quietFolder: (id) => workplan.scratchDir(id) };
    },
    brief() { const v = values(); return v.enabled && v.brief; },
    /* `version` is what detect() found. */
    checkVersion(version) {
      const s = workplan.support(version);
      const text = String((version && version.text) || (version && version.major) || version || '');
      const was = oldOpenCode;
      oldOpenCode = s.workPlan ? null : { text, message: s.message };
      if ((was && was.text) !== (oldOpenCode && oldOpenCode.text)) noticed.fire();
      if (s.workPlan || told) return s;
      told = true;
      log(s.message);
      let seen = '';
      try { seen = memo ? memo.get(TOLD_KEY, '') : ''; } catch (_) { /* not remembered */ }
      if (seen === text) return s;
      tell(s.message);
      try { if (memo) Promise.resolve(memo.update(TOLD_KEY, text)).catch(() => {}); } catch (_) { /* told again next time */ }
      return s;
    },
    planNotice() {
      if (oldOpenCode) {
        return { title: 'Work plans need OpenCode 2', description: oldOpenCode.text ? `OpenCode ${oldOpenCode.text} is in use` : 'click to choose another OpenCode',
          detail: `${oldOpenCode.message} Click to set the OpenCode this extension starts.`, command: 'workbench.action.openSettings', arguments: [`${brand.prefix}.opencode.path`] };
      }
      if (installProblem) {
        return { title: 'The work plan plugin is not in place', description: 'reload the window to try again',
          detail: `${installProblem.step} failed: ${installProblem.said} ${WITHOUT}`, command: 'workbench.action.reloadWindow', arguments: [] };
      }
      /* None for a machine with no Python: the plugin runs its scripts on Node. */
      return null;
    },
    onDidChangeNotice: noticed.event,
    /* The row that offers Python while none was found, or null, which planNotice() no longer gives: for a Claude Code
       conversation's plan while Claude Code's plugin runs its hooks on Python (chat/index.js). */
    pythonNotice() { return pythonProblem; },
    get python() { return python; },
    dispose() { for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } } },
  };
}

module.exports = { createWorkPlan, KEYS, DOWNLOAD, RETRY, TOLD_KEY };
