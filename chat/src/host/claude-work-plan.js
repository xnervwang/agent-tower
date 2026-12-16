// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Claude Code conversations in this window: src/claude-workplan, run at activation and every ten
 * minutes until the conversation host does it. Each pass keeps the plugin's staged copy up to date and registered,
 * writes config.json and the reader's time zone for the hooks, and follows the token mode: Interface features has
 * Claude Code stop loading the plugin, and the next mode load it again.
 *
 * Claude Code may load the plugin from another marketplace too. A copy no installed extension keeps, which an
 * extension's uninstall can leave behind, is disabled first (dropStrays()), and this one loaded in its place. While
 * Claude Code loads one an installed extension keeps (others()), this one is not registered beside it, or is disabled
 * when it is registered already, and enabled again once the other is gone: a conversation does not run both copies'
 * hooks. Either is told once in a notice. A pass also runs a few seconds after an extension is installed or
 * uninstalled in this window, and after Claude Code's record of installed plugins changes (read every WATCH_MS), as it
 * does when another extension starting beside this one registers its copy.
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
 * Outside Custom, a change to one of the Claude Code switches that only Custom reads (agentTower.chat.tellClaudeYourTimeZone,
 * agentTower.chat.claude.detachedEndNotices) is answered with a notice that it has no effect until the mode is Custom,
 * with Switch to Custom (tokenMode.warnOutsideCustom); src/host/work-plan.js says so for the switches every kind of
 * conversation shares.
 *
 * Python is looked for at activation, and again on each pass while none has been found: on a machine without one the
 * plugin is staged with no hooks and no skills, and once the user has fetched Python (src/host/work-plan.js offers it)
 * the next pass stages it with them.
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
const fs = require('fs');
const path = require('path');
const plan = require('../claude-workplan');
const tokenMode = require('../shared/token-mode');
const claudeSettings = require('./claude-settings');
const planOffer = require('./plan-offer');
const hookSettings = require('../shared/hook-settings');
const runtime = require('../shared/python-runtime');
const noticeTime = require('../shared/notice-time');
const { findProgram } = require('../../../src/engines/claude/launch');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellClaudeYourTimeZone' });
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

/*
 * deps:
 *   vscode, storage      the API, and this extension's global storage folder (the marker in config.json)
 *   log(line)            optional
 *   zone()               optional: the reader's time zone, written for the hooks
 *   find, claude, env    for tests: python-runtime's findPython, the claude program's path, the environment
 *   home                 for tests: the folder the plugin's marketplace copy is kept under (~/.agent-tower)
 *   installed(id)        for tests: whether extension `id` is installed; by default in this window or in any editor's
 *                        extensions folder on this machine
 *   soonMs, watchMs      for tests: SOON_MS and WATCH_MS
 */
function createClaudeWorkPlan({ vscode, storage, log = () => {}, zone = () => '', find = runtime.findPython, claude, env = process.env, home, now = Date.now,
  installed, soonMs = SOON_MS, watchMs = WATCH_MS } = {}) {
  const subs = [];
  const config = plan.configDir(env);
  let python = null;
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
  /* What a notice has said in this window, so that each is said once. */
  const told = new Set();
  const tellOnce = (key, text) => { if (told.has(key)) return; told.add(key); noticeTime.info(vscode, text); };

  function runs(id) {
    const key = KEYS[id];
    if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
    const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
    if (by !== null) return by;
    const [section, name] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
    return vscode.workspace.getConfiguration(section).get(name, true) !== false;
  }
  const values = () => ({ enabled: runs('workPlan'), brief: runs('conversationBrief'), tellTimeZone: runs('timeZone'),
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

  /* The token mode, and the other copies Claude Code loads: any still loaded keeps this one off. */
  async function followMode() {
    const other = plan.copiesLoaded(config);
    const r = await plan.follow({ unload: tokenMode.unloadsPlugin(tokenMode.modeNow(vscode)), others: other, claude: program(), env, config });
    const mode = tokenMode.labelOf(tokenMode.modeNow(vscode));
    if (r === 'yielded') log(`Claude Code work plan: Claude Code loads ${other.join(' and ')}, so this copy is disabled beside it`);
    else if (r === 'loaded') log(`Claude Code work plan: loaded again, as neither the token mode (${mode}) nor another copy keeps it off`);
    else if (r !== 'left') log(`Claude Code work plan: the token mode is ${mode}: ${r}`);
    readFrom(other);
    return r;
  }

  const notBeside = (other) => `Claude Code loads ${other.join(' and ')}, so this copy is not registered beside it`;
  const tellBeside = (other) => tellOnce(`beside:${other.join(',')}`, `Claude Code loads ${other.join(' and ')}, the work plan plugin of another extension, so Agent Tower's is not loaded beside it. Agent Tower shows the plans that plugin keeps, and leaves them to it.`);

  /* One pass; a pass already running is waited for rather than run twice. Resolves to the registration's answer, or
     null when nothing was registered. */
  function sync() {
    if (!trusted()) return Promise.resolve(null);
    if (running) return running;
    running = (async () => {
      if (!python) await locate();
      const strays = await plan.dropStrays({ claude: program(), env, config, installed: isInstalled });
      if (strays.dropped.length) {
        log(`Claude Code work plan: ${strays.dropped.join(' and ')}, which no installed extension keeps, disabled in Claude Code`);
        tellOnce(`strays:${strays.dropped.join(',')}`, `Claude Code was loading ${strays.dropped.join(' and ')}, a work plan plugin no installed extension keeps up to date. It is disabled, and Agent Tower's work plan plugin is loaded instead in the Claude Code conversations started from now on.`);
      }
      for (const l of strays.left) log(`Claude Code work plan: disabling ${l.ref} failed: ${l.said}`);
      const other = plan.copiesLoaded(config);
      if (other.length && !plan.listed(config, plan.REF)) {
        said('the plugin', { ok: false, step: 'registering the plugin', said: notBeside(other) });
        tellBeside(other);
        readFrom(other);
        return null;
      }
      const reg = await plan.register({ claude: program(), env, config, home, python });
      if (!reg.ok || reg.changed) said('the plugin', reg);
      /* The plans taken from the copies Claude Code Plus's uninstall left (chat/src/claude-workplan/index.js takeCopies). */
      if (reg.took) {
        const t = reg.took;
        log(`Claude Code work plan: ${t.files} file(s) taken from Claude Code Plus's plan copies${t.copies.length ? ` ${t.copies.join(', ')}` : ''}${t.error ? `: ${t.error}` : ''}`);
      }
      if (reg.newer && !told.has('newer')) {
        told.add('newer');
        log(`Claude Code work plan: the copy a newer build of Agent Tower staged (${reg.newer.version || 'no version'}${reg.newer.installed ? `, installed ${new Date(reg.newer.installed).toISOString()}` : ''}) is left in place`);
      }
      writeSettings();
      writeZone(zone());
      const followed = await followMode();
      if (followed === 'yielded') {
        said('the plugin', { ok: false, step: 'loading the plugin', said: `Claude Code loads ${other.join(' and ')}, so this copy is disabled beside it` });
        tellBeside(other);
      }
      sweep();
      return reg;
    })().catch((e) => { log(`Claude Code work plan: ${(e && e.message) || e}`); return null; }).finally(() => { running = null; });
    return running;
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
    log(`Claude Code work plan: stop loading: ${r.said}`);
    return r;
  }
  /* Install the Work Plan Plugin for Claude Code: staged, registered and enabled again. Resolves to register()'s
     answer; a copy from another marketplace that Claude Code loads is left alone, as a pass leaves it. */
  async function load() {
    if (!trusted()) return { ok: false, step: 'registering the plugin', said: 'this workspace is not trusted' };
    if (!python) await locate();
    const other = plan.copiesLoaded(config);
    if (other.length) return { ok: false, step: 'registering the plugin', said: notBeside(other) };
    const r = await plan.load({ claude: program(), env, config, home, python });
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
    if ([...Object.values(KEYS), REPLY_IMAGES].some((k) => e.affectsConfiguration(k)) || tokenMode.affectsSkillSearch(e) || planOffer.affectsOffer(e)) writeSettings();
    if (e.affectsConfiguration(tokenMode.SETTING)) { writeSettings(); if (trusted()) followMode().catch(() => {}); }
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
    get python() { return python; },
    dispose() {
      if (timer) clearInterval(timer);
      if (soon) clearTimeout(soon);
      if (watching) fs.unwatchFile(records, onRecords);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createClaudeWorkPlan, KEYS, OWN_SWITCHES, EVERY_MS, SOON_MS, WATCH_MS, COMMANDS };
