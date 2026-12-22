// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Claude Code conversations in this window: src/claude-workplan, run at activation and every ten
 * minutes until the conversation host does it. Each pass keeps the plugin's staged copy up to date and registered,
 * writes config.json and the reader's time zone for the hooks, and follows the token mode: Interface features has
 * Claude Code stop loading the plugin, and the next mode load it again. The staged copy keeps the resources skill only
 * while resource registration runs (All features, or Custom with agentTower.chat.resources on), and a change of the
 * token mode or of that setting that turns it on or off stages the copy again at once (restage()); the copy goes by the
 * latest such choice of the windows that share it (src/claude-workplan stage()). The schedules skill is kept the same
 * way only while the scheduled-task tools are offered: agentTower.chat.scheduledTasks on, and the token mode running
 * them (All features, or Custom with agentTower.chat.scheduleTools on); config.json's scheduleTools says the same to the
 * script.
 *
 * Claude Code may load the plugin from another marketplace too. A copy no installed extension keeps, which an
 * extension's uninstall can leave behind, is disabled first (dropStrays()), and so is the copy of an extension Agent
 * Tower replaces, whether or not that extension is installed (src/claude-workplan kept()). Agent Tower's own copy is
 * registered and loaded whatever else Claude Code loads. A pass also runs a few seconds after an extension is
 * installed or uninstalled in this window, and after Claude Code's record of installed plugins changes (read every
 * WATCH_MS), as it does when another extension starting beside this one registers its copy.
 *
 * While this copy is not loaded and another is, the plans are the other copy's: plansFrom() names its data folder
 * (src/claude-workplan dataDirOf()), which the window reads the plans from and never writes in, and
 * onDidChangePlansFrom fires when that changes.
 *
 *   config.json   { enabled, brief, tellTimeZone, replyImages, skillSearch, unloaded } from Agent Tower's token mode, as
 *                 for OpenCode (src/host/work-plan.js); in Custom, agentTower.chat.workPlan,
 *                 agentTower.chat.conversationBrief and agentTower.chat.tellClaudeYourTimeZone decide. In Interface
 *                 features Claude Code stops loading the plugin, but a program that loaded it before goes on running
 *                 its hooks until it is started again; `unloaded` tells those hooks that the mode is on, and the notes
 *                 that have no setting of their own (the supervisor note, the note on a message from another
 *                 conversation) then add nothing, as in Codex. replyImages follows agentTower.chat.replyImages alone:
 *                 with `unloaded` the note on reply images adds nothing either, so a conversation that still runs the
 *                 plugin is not told that images stopped showing.
 *
 * Whether the token mode has Claude Code load the plugin is one choice for the machine, which a window that holds an
 * older mode than another window does not undo: each pass follows the mode with when this window took it up, as it
 * started or when the user then changed it here, and a window whose mode is the other way and older than the choice
 * kept for Claude Code's folder (src/claude-workplan follow() and LOADING_FILE) leaves Claude Code's settings alone, and
 * says so in the log once for each choice it defers to.
 *
 * A window of a build from before that record follows its own mode whatever the record says. When this window's change
 * is found undone on two passes in a row (follow() 'held'), it leaves Claude Code's settings as they are, says so once
 * in a notice (heldText()) and in the log, and only reads them on its passes, so that the two windows do not keep
 * changing them. The notice names the windows of this machine that do not note themselves in the record (src/
 * claude-workplan unnoted()), from the entries every Agent Tower window writes for the supervisors; once those have
 * gone, the next pass follows the mode again. When it names none, the window follows its mode again once the user
 * changes the mode here; and in both cases once Claude Code's settings are as the mode has them.
 *
 * Outside Custom, a change to one of the Claude Code switches that only Custom reads (agentTower.chat.tellClaudeYourTimeZone,
 * agentTower.chat.claude.detachedEndNotices) is answered with a notice that it has no effect until the mode is Custom,
 * with Switch to Custom (tokenMode.warnOutsideCustom); src/host/work-plan.js says so for the switches every kind of
 * conversation shares.
 *
 * The plugin's hooks run on Node through Agent Tower's launcher, so the plugin needs no Python. While Claude Code
 * conversations that started with a copy whose hooks ran Python may still run, the staged copy keeps that copy's
 * Python files, and the pass that finds none of them left removes them (src/claude-workplan/old-python.js), but for the
 * machines' Python records a window of an earlier build still rewrites; the log says when they went.
 *
 * Once a day, on the first pass of the day, the files of conversations whose transcript is gone and that nothing wrote
 * for a week are deleted (src/claude-workplan sweepOrphans()).
 *
 * stopLoading() and load() are the commands Stop Loading the Work Plan Plugin in Claude Code (COMMANDS.stop, which asks
 * first, as the plugin's skill descriptions then leave every conversation) and Install the Work Plan Plugin into Claude
 * Code (COMMANDS.install), which follows the token mode at once, as a pass does: in Interface features the plugin it
 * installed is not loaded; describe(id) and remove(id) say what deleting a conversation takes from the plans folder and
 * take it.
 *
 * In Restricted Mode nothing runs until the workspace is trusted.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const plan = require('../claude-workplan');
const tokenMode = require('../../../src/token-mode');
const claudeSettings = require('./claude-settings');
const planOffer = require('./plan-offer');
const hookSettings = require('../shared/hook-settings');
const pythons = require('../claude-workplan/pythons');
const oldPython = require('../claude-workplan/old-python');
const noticeTime = require('../../../src/notice-time');
const { findProgram } = require('../../../src/engines/claude/launch');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellClaudeYourTimeZone', resources: 'agentTower.chat.resources', scheduleTools: 'agentTower.chat.scheduleTools' });
/* The scheduled tasks' own switch, without which the scheduled-task tools are not offered. */
const SCHEDULED = 'agentTower.chat.scheduledTasks';
/* The token mode switches only Claude Code conversations have. */
const OWN_SWITCHES = Object.freeze([KEYS.timeZone, claudeSettings.KEYS.detachedEndNotices]);
/* Whether the chat pages draw a reply's images, and so whether the plugin tells Claude it can show one. */
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const EVERY_MS = 10 * 60 * 1000;
/* How long after an extension is installed or uninstalled, or the record of installed plugins changes, a pass runs. */
const SOON_MS = 3000;
/* How often the record of installed plugins is looked at. */
const WATCH_MS = 5000;
const COMMANDS = Object.freeze({ install: 'agentTower.chat.installClaudeWorkPlanPlugin', stop: 'agentTower.chat.stopLoadingClaudeWorkPlanPlugin' });
const STOP_ASK = 'Stop Claude Code loading the work plan plugin? This edits Claude Code\'s own settings, and saves the skill descriptions it loads in every conversation. Your plans are left as they are.';
const STOP_YES = 'Stop loading it';
/* What the window says once it has disabled copies of the work plan plugin that no installed extension keeps (`dropped`,
   their plugin refs), and the notice's button: VS Code shows a notification with a button in full but cuts one
   without a button to a single line, and this text does not fit on one line. There is nothing to choose, so
   the button is OK. */
const strayText = (dropped) => `Agent Tower disabled ${dropped.join(' and ')} in Claude Code, since no installed extension keeps `
  + `${dropped.length === 1 ? 'that work plan plugin' : 'those work plan plugins'} up to date. Claude Code conversations started from now on load Agent Tower's instead.`;
const STRAY_OK = 'OK';
/* The windows a hold names (src/claude-workplan unnoted()), as the notice says them: "the window of <name>", or "a
   window with no folder open" for one whose workspace has no name. */
function windowsText(by) {
  const named = [...new Set(by.map((w) => w.window).filter(Boolean))];
  const parts = named.map((n) => `the window of ${n}`);
  if (by.some((w) => !w.window)) parts.push(by.filter((w) => !w.window).length > 1 ? 'windows with no folder open' : 'a window with no folder open');
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/* What the window says once it leaves Claude Code's settings to a window of an earlier build (follow() 'held'): `h` is
   the hold ({ unload, by }), `mode` the token mode's name. VS Code cuts a notification without a button to one line,
   and this text does not fit on one; there is nothing to choose, so the button is OK. */
function heldText(h, mode) {
  const times = plan.UNDONE_TIMES === 2 ? 'twice' : `${plan.UNDONE_TIMES} times`;
  const head = `Claude Code's work plan plugin was turned back ${h.unload ? 'on' : 'off'} ${times} after this window turned it ${h.unload ? 'off' : 'on'} for the token mode ${mode}`;
  if (!h.by.length) {
    return `${head}, most likely by a window that runs an earlier version of Agent Tower. So this window now leaves Claude Code's settings as they are; `
      + 'reload or close that window, then change the token mode here, and this one follows it again.';
  }
  const many = h.by.length > 1;
  return `${head}. ${windowsText(h.by)} ${many ? 'run' : 'runs'} an earlier version of Agent Tower, which does not leave this to the window whose token mode was chosen last. `
    + `So this window now leaves Claude Code's settings as they are; reload or close ${many ? 'those windows' : 'that window'}, and this one follows its token mode again once `
    + `${many ? 'they have' : 'it has'} gone.`;
}
const HELD_OK = 'OK';
/* Why a hold ended (follow() turns.freed), for the log. */
const FREED = Object.freeze({ gone: 'the windows that changed it back have gone', changed: 'it was changed in this window',
  settled: 'Claude Code\'s settings are as it has them now', deferred: 'another window\'s later choice decides now' });
/* A build as STAGED_BY notes it (src/claude-workplan buildOf), for the log: with its package's build id where the note
   has one (stampText). */
const buildText = plan.stampText;

/*
 * deps:
 *   vscode, storage      the API, and this extension's global storage folder (the marker in config.json)
 *   log(line)            optional
 *   zone()               optional: the reader's time zone, written for the hooks
 *   claude, env          for tests: the claude program's path, the environment
 *   home                 for tests: the folder the plugin's marketplace copy is kept under (~/.agent-tower)
 *   installed(id)        for tests: whether extension `id` is installed; by default in this window or in any editor's
 *                        extensions folder on this machine
 *   soonMs, watchMs      for tests: SOON_MS and WATCH_MS
 *   shared               for tests: the folder whose supervisors/windows/ has every Agent Tower window's entry
 *                        (~/.agent-work-plan)
 */
function createClaudeWorkPlan({ vscode, storage, log = () => {}, zone = () => '', claude, env = process.env, home, now = Date.now,
  installed, soonMs = SOON_MS, watchMs = WATCH_MS, shared } = {}) {
  const subs = [];
  const config = plan.configDir(env);
  /* The day of the last sweep of the plans of conversations that are gone, on this machine's clock. */
  let sweptOn = '';
  let started = false;
  let running = null;
  let timer = null;
  let problem = null;
  const trusted = () => vscode.workspace.isTrusted !== false;
  /* The program a channel naming none starts: first the one inside Claude Code's extension as this window runs it. */
  const program = () => {
    if (claude !== undefined) return claude;
    const dir = claudeSettings.extensionPath(vscode);
    return findProgram({ env, given: dir ? [dir] : [] });
  };
  const isInstalled = installed || ((id) => {
    try { if (vscode.extensions && vscode.extensions.getExtension(id)) return true; } catch (_) { /* asked below */ }
    return plan.installedHere(id);
  });
  /* The data folders of the other copies whose plans are shown while this copy is not loaded (plansFrom()). */
  let from = [];
  const fromChanged = new vscode.EventEmitter();
  subs.push(fromChanged);
  /* `other`: the other copies Claude Code loads. Their folders, while this copy is not loaded beside them. */
  function readFrom(other) {
    const on = plan.listed(config, plan.REF) && plan.enabledIn(config, plan.REF);
    const next = on ? [] : other.map((ref) => plan.dataDirOf(ref, config)).filter(Boolean);
    if (JSON.stringify(next) === JSON.stringify(from)) return;
    from = next;
    log(next.length ? `Claude Code work plan: the plans are read from ${next.join(' and ')}` : 'Claude Code work plan: the plans are read from this copy\'s folder');
    fromChanged.fire();
  }
  /* The token mode this window follows and when it took it up (follow() `choice`): the mode it read as it started, or
     the one the user then changed it to. `writer` names this window in the record of the choices. */
  const writer = crypto.randomBytes(6).toString('hex');
  let held = null;
  const heldMode = () => {
    const mode = tokenMode.modeNow(vscode);
    if (!held || held.mode !== mode) held = { mode, at: now(), how: held ? 'changed' : 'started' };
    return held;
  };
  heldMode();
  /* Whether resource registration runs here, and when this window took that up, as it started or when the user changed
     the token mode or agentTower.chat.resources here: the choice the staged copy goes by (src/claude-workplan stage()),
     which keeps the resources skill only while registration runs. */
  let resourcesHeld = null;
  const resourcesChoice = () => {
    const on = runs('resources');
    if (!resourcesHeld || resourcesHeld.on !== on) resourcesHeld = { on, at: now(), writer };
    return resourcesHeld;
  };
  resourcesChoice();
  /* The same for the scheduled-task tools, and the schedules skill the staged copy keeps only while they are offered. */
  const schedulesRun = () => runs('scheduleTools') && !tokenMode.unloadsPlugin(tokenMode.modeNow(vscode))
    && vscode.workspace.getConfiguration('agentTower.chat').get('scheduledTasks', false) === true;
  let schedulesHeld = null;
  const schedulesChoice = () => {
    const on = schedulesRun();
    if (!schedulesHeld || schedulesHeld.on !== on) schedulesHeld = { on, at: now(), writer };
    return schedulesHeld;
  };
  schedulesChoice();
  const windowName = () => { try { return String((vscode.workspace && vscode.workspace.name) || ''); } catch (_) { return ''; } };
  const appName = () => { try { return String((vscode.env && vscode.env.appName) || ''); } catch (_) { return ''; } };
  /* What a notice has said in this window, so that each is said once. */
  const told = new Set();
  const tellOnce = (key, text, ...buttons) => { if (told.has(key)) return; told.add(key); noticeTime.info(vscode, text, ...buttons); };

  function runs(id) {
    const key = KEYS[id];
    if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
    const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
    if (by !== null) return by;
    const [section, name] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
    return vscode.workspace.getConfiguration(section).get(name, true) !== false;
  }
  const values = () => ({ enabled: runs('workPlan'), brief: runs('conversationBrief'), tellTimeZone: runs('timeZone'), resources: runs('resources'),
    scheduleTools: schedulesRun(),
    replyImages: vscode.workspace.getConfiguration('agentTower.chat').get('replyImages', true) !== false,
    skillSearch: tokenMode.skillSearchValue(vscode), unloaded: tokenMode.unloadsPlugin(tokenMode.modeNow(vscode)),
    ...planOffer.offerValues(vscode) });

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
    try { return hookSettings.writeClientZone(plan.planDir(config), zone, { machine: pythons.machineName() }); } catch (e) { log(`writing the time zone for Claude Code failed: ${e.message}`); return false; }
  }

  const said = (what, r) => {
    problem = r && r.ok === false ? { step: r.step || what, said: r.said || r.error || '' } : null;
    log(`Claude Code work plan: ${what}: ${r && r.ok === false ? `${r.step || 'failed'}: ${r.said || r.error || ''}` : (r && (r.said || r.state)) || 'done'}`);
  };

  /* What the staging found of an earlier copy's Python files (src/claude-workplan/old-python.js settle()), said in the
     log when it changes. */
  let pythonSaid = '';
  const saidPython = (p) => {
    if (!p || !p.state) return;
    const key = p.state === 'removed' ? `removed ${p.removed}` : p.state;
    if (key === pythonSaid) return;
    pythonSaid = key;
    const what = { 'python registered': 'the staged copy still registers Python hooks', none: '', recorded: 'the copy keeps the Python files of the copy it replaced',
      running: 'the copy keeps the Python files of the copy it replaced while a Claude Code conversation of this machine that started with that copy runs',
      'other machines': 'the copy keeps the Python files of the copy it replaced until each machine sharing this home folder has none of its Claude Code conversations left that started with that copy',
      rewritten: `the copy keeps the machines' Python records that a window of an earlier build still rewrites, until nothing has rewritten them for ${Math.round(oldPython.RECORD_KEEP_MS / 3600000)} hours`,
      removed: `the Python files of an earlier copy, ${p.removed}, were removed from the staged copy: no Claude Code conversation that started with that copy runs any more`,
      failed: `looking at the Python files of an earlier copy failed: ${p.error || ''}` }[p.state];
    if (what) log(`Claude Code work plan: ${what}`);
  };

  /* The choice another window made that this one deferred to, as said in the log, so that each is said once. */
  let deferredTo = '';
  /* What follow() keeps from pass to pass to tell when a window of an earlier build undoes this one's change, and the
     hold last said in the log. */
  const turns = {};
  let heldSaid = 0;
  /* After this window had Claude Code change its settings itself (a command, or registering the plugin again), what
     follow() noted of its last change is not what a later pass should find: the next change starts the count afresh. */
  const forgetOwn = () => { turns.set = null; turns.undone = 0; };
  async function followOnce() {
    const h = heldMode();
    const choice = { mode: h.mode, at: h.at, how: h.how, window: windowName(), app: appName(), writer };
    const r = await plan.follow({ unload: tokenMode.unloadsPlugin(h.mode), claude: program(), env, config, home, choice, turns, shared });
    const mode = tokenMode.labelOf(h.mode);
    if (turns.freed) {
      log(turns.freed === 'deferred' ? `Claude Code work plan: Claude Code's settings are no longer left to a window of an earlier build, as ${FREED.deferred}`
        : `Claude Code work plan: following the token mode (${mode}) again, as ${FREED[turns.freed] || turns.freed}`);
      turns.freed = '';
    }
    if (r === 'held') {
      const hold = turns.held;
      if (hold && hold.at !== heldSaid) {
        heldSaid = hold.at;
        const who = hold.by.length ? `the windows of this machine that note nothing in ${plan.loadingFile(home)}: `
          + hold.by.map((w) => `${w.window || 'no folder open'} (process ${w.pid}${w.start ? `, start ${w.start}` : ''})`).join(', ')
          : `no window of this machine that notes nothing in ${plan.loadingFile(home)} was found`;
        log(`Claude Code work plan: Claude Code's settings were changed back on ${plan.UNDONE_TIMES} passes in a row after this window followed the token mode (${mode}), `
          + `last written ${hold.since ? new Date(hold.since).toISOString() : 'at a time not known'}; ${who}. This window leaves them as they are until `
          + `${hold.by.length ? 'those windows have gone, ' : ''}the token mode changes here or the settings are as it has them`);
        tellOnce(`held:${hold.at}`, heldText(hold, mode), HELD_OK);
      }
    } else if (r === 'loaded') log(`Claude Code work plan: loaded again, as the token mode (${mode}) does not keep it off`);
    else if (r === 'deferred') {
      const rec = plan.loadingRecord({ home });
      const by = plan.loadingChoice({ home, config });
      const key = rec.newer ? 'newer' : by ? `${by.writer} ${by.at} ${by.unload}` : '';
      if (key !== deferredTo) {
        deferredTo = key;
        const since = `${h.how === 'changed' ? 'set here' : 'read as this window started'} ${new Date(h.at).toISOString()}`;
        const other = rec.newer ? `the record of that choice, ${plan.loadingFile(home)}, is of a later format than this build reads`
          : by ? `${by.window ? `the window of ${by.window}` : 'another window'}${by.app ? ` (${by.app})` : ''} follows ${tokenMode.labelOf(by.mode) || by.mode || 'another mode'}, `
            + `${by.how === 'changed' ? 'set there' : 'read as it started'} ${new Date(by.at).toISOString()}` : 'another window decides';
        log(`Claude Code work plan: the token mode here is ${mode} (${since}), and ${other}; this window leaves Claude Code's settings as they are`);
      }
    } else if (r !== 'left') log(`Claude Code work plan: the token mode is ${mode}: ${r}`);
    if (r !== 'deferred') deferredTo = '';
    readFrom(plan.copiesLoaded(config));
    return r;
  }
  /* One at a time, so that a change made while a pass follows the mode is followed after it. */
  let following = Promise.resolve();
  const followMode = () => {
    const next = following.then(followOnce, followOnce);
    following = next.catch(() => {});
    return next;
  };

  /* One pass; a pass already running is waited for rather than run twice. Resolves to the registration's answer, or
     null when nothing was registered. */
  function sync() {
    if (!trusted()) return Promise.resolve(null);
    if (running) return running;
    running = (async () => {
      const strays = await plan.dropStrays({ claude: program(), env, config, installed: isInstalled });
      if (strays.dropped.length) {
        log(`Claude Code work plan: ${strays.dropped.join(' and ')}, which no installed extension keeps, disabled in Claude Code`);
        tellOnce(`strays:${strays.dropped.join(',')}`, strayText(strays.dropped), STRAY_OK);
      }
      for (const l of strays.left) log(`Claude Code work plan: disabling ${l.ref} failed: ${l.said}`);
      const wasListed = plan.listed(config, plan.REF);
      const reg = await plan.register({ claude: program(), env, config, home, resources: resourcesChoice(), schedules: schedulesChoice() });
      if (!wasListed) forgetOwn();
      if (!reg.ok || reg.changed) said('the plugin', reg);
      saidPython(reg.python);
      /* The plans taken from the copies Claude Code Plus's uninstall left (chat/src/claude-workplan/index.js takeCopies). */
      if (reg.took) {
        const t = reg.took;
        log(`Claude Code work plan: ${t.files} file(s) taken from Claude Code Plus's plan copies${t.copies.length ? ` ${t.copies.join(', ')}` : ''}${t.error ? `: ${t.error}` : ''}`);
      }
      if (reg.newer && !told.has('newer')) {
        told.add('newer');
        log(`Claude Code work plan: the copy a newer build of Agent Tower staged (${buildText(reg.newer)}) is left in place`);
      }
      if (reg.tie && !told.has('tie')) {
        told.add('tie');
        log(`Claude Code work plan: the copy another build of Agent Tower staged (${buildText(reg.tie)}) is left in place: this build (${buildText(plan.buildOf())}) `
          + 'is not newer, nor is that one newer than this, so neither replaces the other\'s copy');
      }
      writeSettings();
      writeZone(zone());
      await followMode();
      sweep();
      return reg;
    })().catch((e) => { log(`Claude Code work plan: ${(e && e.message) || e}`); return null; }).finally(() => { running = null; });
    return running;
  }

  /* The copy staged again at once after a change that turns resource registration or the scheduled-task tools on or off
     here, so that the next conversation Claude Code starts lists the resources and schedules skills as the settings now
     have them: after a pass under way, which may have staged it as the settings had it before. */
  async function restage() {
    if (!started || !trusted()) return null;
    if (running) await running;
    const choice = resourcesChoice();
    const sChoice = schedulesChoice();
    try {
      const r = plan.stage({ home, resources: choice, schedules: sChoice, configs: [...new Set([path.resolve(config), ...plan.configsOf(undefined, home)])] });
      saidPython(r.python);
      const kept = (on, name) => `${on ? 'with' : 'without'} the ${name} skill`;
      if (r.changed) log(`Claude Code work plan: the plugin staged again ${kept(r.resources, 'resources')} and ${kept(r.schedules, 'schedules')}`);
      else if ((r.resources !== undefined && r.resources !== choice.on) || (r.schedules !== undefined && r.schedules !== sChoice.on)) {
        log(`Claude Code work plan: the staged plugin is ${kept(r.resources, 'resources')} and ${kept(r.schedules, 'schedules')}, as a window chose later`);
      }
      return r;
    } catch (e) { log(`Claude Code work plan: staging the plugin again failed: ${(e && e.message) || e}`); return null; }
  }

  /* The day's sweep of the files of conversations that are gone; later passes of the same day do nothing. */
  function sweep() {
    const d = new Date(now());
    const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (day === sweptOn) return null;
    sweptOn = day;
    try {
      const r = plan.sweepOrphans({ config, now: now() });
      if (r.deleted || r.why) log(`Claude Code work plan: ${r.deleted} file(s) of conversations that are gone deleted${r.why ? `; ${r.why}` : ''}`);
      return r;
    } catch (e) { log(`Claude Code work plan: the sweep of conversations that are gone failed: ${(e && e.message) || e}`); return null; }
  }

  /* Stop Loading the Work Plan Plugin for Claude Code. Resolves to { ok, said }. */
  async function stopLoading() {
    const r = await plan.stopLoading({ claude: program(), env, config });
    forgetOwn();
    log(`Claude Code work plan: stop loading: ${r.said}`);
    return r;
  }
  /* Install the Work Plan Plugin for Claude Code: staged, registered and enabled again. Resolves to register()'s
     answer. */
  async function load() {
    if (!trusted()) return { ok: false, step: 'registering the plugin', said: 'this workspace is not trusted' };
    const r = await plan.load({ claude: program(), env, config, home, resources: resourcesChoice(), schedules: schedulesChoice() });
    forgetOwn();
    said('installing the plugin', r);
    writeSettings();
    writeZone(zone());
    if (!r.ok) return r;
    /* The token mode decides at once whether Claude Code loads what was just installed, as a pass would. */
    let followed = '';
    try { followed = await followMode(); } catch (e) { log(`Claude Code work plan: following the token mode failed: ${(e && e.message) || e}`); }
    return followed === 'unloaded' ? { ...r, enabled: false, unloaded: true } : r;
  }

  /* A pass soonMs from now, after the one running, if any, since that one may have read the records before they
     changed; one waiting already is enough. */
  let soon = null;
  const passSoon = () => {
    if (!started || soon) return;
    soon = setTimeout(async () => { soon = null; if (running) await running; sync(); }, soonMs);
    if (soon.unref) soon.unref();
  };
  const records = path.join(config, 'plugins', 'installed_plugins.json');
  const onRecords = (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) passSoon(); };
  let watching = false;

  async function start() {
    if (started || !trusted()) return;
    started = true;
    await sync();
    timer = setInterval(() => { sync(); }, EVERY_MS);
    if (timer.unref) timer.unref();
    fs.watchFile(records, { interval: watchMs, persistent: false }, onRecords);
    watching = true;
  }

  subs.push(vscode.commands.registerCommand(COMMANDS.stop, async () => {
    const yes = await vscode.window.showWarningMessage(STOP_ASK, { modal: true }, STOP_YES);
    if (yes !== STOP_YES) return false;
    const r = await stopLoading();
    if (r.ok) noticeTime.info(vscode, `${r.said}. "Install the Work Plan Plugin into Claude Code" loads it again.`);
    else noticeTime.error(vscode, `Claude Code was not told to stop loading the work plan plugin: ${r.said}`);
    return r.ok;
  }), vscode.commands.registerCommand(COMMANDS.install, async () => {
    const r = await load();
    if (r.ok && r.unloaded) {
      noticeTime.info(vscode, `The work plan plugin is installed in Claude Code. The token mode is ${tokenMode.labelOf(tokenMode.modeNow(vscode))}, so Claude Code does not load it until the mode changes.`);
    } else if (r.ok) noticeTime.info(vscode, r.enabled ? `${r.said}, in the conversations it starts from now on.` : 'The work plan plugin is installed in Claude Code.');
    else noticeTime.error(vscode, `The work plan plugin is not ready in Claude Code: ${r.step}: ${r.said}`);
    return r.ok;
  }));
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if ([...Object.values(KEYS), REPLY_IMAGES, SCHEDULED].some((k) => e.affectsConfiguration(k)) || tokenMode.affectsSkillSearch(e) || planOffer.affectsOffer(e)) writeSettings();
    if (e.affectsConfiguration(tokenMode.SETTING)) { heldMode(); writeSettings(); if (trusted()) followMode().catch(() => {}); }
    const flipped = (resourcesHeld && resourcesHeld.on !== runs('resources')) || (schedulesHeld && schedulesHeld.on !== schedulesRun());
    if ([tokenMode.SETTING, KEYS.resources, KEYS.scheduleTools, SCHEDULED].some((k) => e.affectsConfiguration(k)) && flipped) restage();
  }));
  subs.push(tokenMode.warnOutsideCustom(vscode, OWN_SWITCHES, { log }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));
  /* An extension that keeps another copy installed or uninstalled here: the next pass need not wait ten minutes. */
  if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(passSoon));

  return {
    start,
    sync,
    writeSettings,
    writeZone,
    values,
    planDir: () => plan.planDir(config),
    /* The other copies' data folders the plans are read from while this copy is not loaded; empty while it is. */
    plansFrom: () => from.slice(),
    onDidChangePlansFrom: fromChanged.event,
    sweep,
    stopLoading,
    load,
    /* What deleting conversation `id` takes from the plans folder: [{ path, bytes, plan }]. */
    describe: (id) => plan.sideFiles(id, plan.planDir(config)),
    remove: (id) => plan.removeSessionFiles(id, plan.planDir(config)),
    problem: () => problem,
    dispose() {
      if (timer) clearInterval(timer);
      if (soon) clearTimeout(soon);
      if (watching) fs.unwatchFile(records, onRecords);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createClaudeWorkPlan, KEYS, OWN_SWITCHES, EVERY_MS, SOON_MS, WATCH_MS, COMMANDS, strayText, STRAY_OK, heldText, HELD_OK };
