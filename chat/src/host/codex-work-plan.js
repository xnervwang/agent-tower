// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Codex conversations in this window: the plugin agent-work-plan@agent-tower in Codex, through the
 * Codex engine's work plan methods (src/engines/codex/plugin.js), and the take-over of Codex Plus's plans. It runs at
 * activation and every ten minutes until the conversation host does it, against an app-server started for each pass
 * (localOpener, below), so it works the same whether the conversations run in this window or in the host. Who keeps the
 * plugin is the switch record's codex part (src/switch-record.js, shared/switch-record.js here):
 *
 *   legacy      Codex Plus keeps it. Its plans are copied aside (precopyLegacyPlans), and taken over once Codex's
 *               config.toml no longer has Codex Plus's plugin, as when Codex Plus was uninstalled.
 *   migrating   the take-over: the part moves to migrating, migratePlugin copies the plans, removes Codex Plus's plugin
 *               and installs this one, Interface features has Codex stop loading it, and the part moves to agent-tower.
 *               One that stopped is run again by the next pass and ends the same.
 *   agent-tower  once in each window (at activation, or at the first pass after another window took over) and again from
 *               the Install command: what is left of Codex Plus's plugin is removed, the plugin installed when Codex's
 *               copy is not this one, the token mode followed, its hooks offered for the user's trust, and config.json
 *               and the reader's time zone written for the hooks. A change of the settings config.json follows writes
 *               it again.
 *
 * The switch record's lock is held only while the part moves (switchRecord.advance), not over migratePlugin: the lock
 * counts as stale after two minutes, an install on a slow machine can take longer, and each step of migratePlugin can
 * be run again.
 *
 * Registering Agent Tower's own plugin is not a take-over when Codex holds nothing of Codex Plus's: neither its plugin
 * nor its marketplace in config.toml, and none of its plan folders (noCodexPlus). Then all of the above goes ahead
 * whether or not the user turned the take-over on (agentTower.takeOverFromPlusExtensions, src/take-over.js), the part
 * moving to agent-tower through a take-over with nothing to take. While anything of Codex Plus's is there, nothing here
 * writes the switch record, Codex's config.toml or the plans unless the take-over is on, and the only thing asked of
 * Codex is that look, again only once config.toml or those folders change. While it is off the commands say so, and so
 * does the row above the plan when the record gives the plugin to Agent Tower all the same. In Restricted Mode nothing
 * runs until the workspace is trusted. takeOver() is what the take-over command runs.
 *
 *   planNotice()  the row above a Codex conversation's plan (docs/protocol.md planNotice), the first of: the take-over
 *                 stopped, the plugin is not installed, no Python, its hooks are not trusted, Codex Plus's plugin could
 *                 not be removed; null when none applies
 *   config.json   from the token mode (plugin.js settingsValues); in Custom, agentTower.chat.workPlan,
 *                 agentTower.chat.conversationBrief and agentTower.chat.tellCodexYourTimeZone decide; replyImages
 *                 follows agentTower.chat.replyImages outside Interface
 *   a notice      once in the window for each of the switches only Codex conversations have (OWN_SWITCHES) changed
 *                 outside Custom, with Switch to Custom (tokenMode.warnOutsideCustom). The work plan's and the brief's,
 *                 which every agent of the chat pages shares, are src/host/work-plan.js's to tell about.
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const switchRecord = require('../shared/switch-record');
const takeOver = require('../../../src/take-over');
const pluginNames = require('../../../src/engines/codex/plugin-names');
const tokenMode = require('../shared/token-mode');
const planOffer = require('./plan-offer');
const runtime = require('../shared/python-runtime');
const pythonOffer = require('../shared/python-offer');
const noticeTime = require('../shared/notice-time');
const codexSettings = require('./codex-settings');
const { DOWNLOAD, RETRY } = require('./work-plan');

const PART = 'codex';
const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellCodexYourTimeZone' });
/* Whether the chat pages draw a reply's images, and so whether the plugin tells Codex it can show one. */
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const OWN_SWITCHES = Object.freeze([KEYS.timeZone, codexSettings.KEYS.wakeUps, codexSettings.KEYS.detachedEndNotices]);
const COMMANDS = Object.freeze({ install: `${brand.prefix}.installCodexWorkPlanPlugin`, stop: `${brand.prefix}.stopLoadingCodexWorkPlanPlugin`,
  trust: `${brand.prefix}.trustCodexWorkPlanHooks` });
/* True while the commands above can act: the take-over is on and the codex part is Agent Tower's (package.json). */
const CONTEXT = `${brand.prefix}.codexWorkPlan`;
const EVERY_MS = 10 * 60 * 1000;
/* How many times the trust dialog asks again when the hooks waiting for trust change while it is open. */
const TRUST_ROUNDS = 3;
const HOOKS_SCHEME = 'agenttower-codex-hooks';
const HOOKS_TITLE = 'Work plan hooks';
const CODEX_PLUS = 'xnervwang.codex-plus';
const GO = 'Trust Them';
const SHOW = 'Show the Hooks';
const OPEN_SETTING = 'Open Setting';

const OFF_TEXT = `${brand.displayName} installs, updates and trusts the work plan plugin in Codex only while ${takeOver.SETTING} is on. `
  + 'It is off, so nothing was changed.';
const LEGACY_TEXT = 'Codex Plus still looks after the work plan plugin in Codex: the switch record on this machine gives it the codex part. '
  + `${brand.displayName} takes the plugin over once Codex Plus's is gone from Codex, as when Codex Plus is uninstalled.`;
const WITHOUT_PYTHON = 'Until then the plugin is in Codex without its hooks, MCP server and skill, so nothing writes a work plan.';
const OFF_NOTICE = Object.freeze({ title: `${brand.displayName} does not look after the work plan plugin in Codex`,
  description: 'click to open the setting that lets it',
  detail: `The switch record on this machine gives the work plan plugin in Codex to ${brand.displayName}, but ${takeOver.SETTING} is off, `
    + 'so the plugin is not installed, updated or trusted from here.',
  command: 'workbench.action.openSettings', arguments: Object.freeze([takeOver.SETTING]) });
const NOT_TRUSTED = Object.freeze({ title: 'Codex does not run the work plan hooks yet', description: 'click to trust them',
  detail: 'Codex runs a plugin\'s hooks only after you trust them, and the work plan plugin\'s are not trusted. Until they are, the open '
    + 'rows of a plan are not put in front of the model each turn and nothing reminds it at the end of one.',
  command: COMMANDS.trust, arguments: Object.freeze([]) });
const msgOf = (e) => String((e && e.message) || e || 'no reason was given');

/* The codex program the engine starts (src/engines/codex/index.js): one on PATH, else the one in Codex's VS Code
   extension. */
function codexProgram(env = process.env, platform = process.platform) {
  const names = platform === 'win32' ? ['codex.exe', 'codex.cmd'] : ['codex'];
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) {
    for (const n of names) {
      const f = dir && path.join(dir, n);
      try { if (f && fs.statSync(f).isFile()) return f; } catch (_) { /* not here */ }
    }
  }
  const codex = require('../../../src/engines/codex/index');
  return codex.bundledCodex(codex.codexExtension()) || '';
}

/*
 * Runs fn(engine) with the Codex engine's work plan methods (plugin.js create) against an app-server of Codex's first
 * channel (agentTower.chat.codex.channels), started by the first method that needs one and stopped when fn is done.
 * Its pluginStatus also gives legacyRegistered: the ids of Codex Plus's plugin that config.toml still has, which tells
 * when Codex Plus's plugin is gone. `home` stands for <home>/.agent-tower; `start` replaces startAppServer for the tests.
 */
function localOpener({ channels = () => [], env = process.env, storage = '', home, log = () => {}, start } = {}) {
  return async function open(fn) {
    const plugin = require('../../../src/engines/codex/plugin');
    const names = require('../../../src/engines/codex/plugin-names');
    const { pick, launchOf } = require('../../../src/engines/channels');
    const list = (() => { try { return channels(); } catch (_) { return []; } })();
    const channel = pick(Array.isArray(list) && list.length ? list : [{ name: 'Codex', program: '', args: [], env: {} }]);
    let starting = null;
    const server = () => starting || (starting = (async () => {
      const launch = launchOf(channel, { program: channel.program ? '' : codexProgram(env), args: ['app-server'], baseEnv: env });
      if (!launch) throw new Error('no codex program was found on PATH or in Codex\'s VS Code extension');
      const run = start || require('../../../src/engines/codex/app-server').startAppServer;
      let version = '0';
      try { version = require('../../../package.json').version; } catch (_) { /* unknown */ }
      return run({ program: launch.command, args: launch.args, env: launch.env }, { clientInfo: { name: 'agent_tower', title: 'Agent Tower', version },
        log: (line) => log(`codex app-server: ${line}`) });
    })());
    const api = { ctx: { agentTowerHome: home, storageDir: storage, env }, pick: () => channel, server,
      codexHomeOf: (s) => (s && s.info && s.info.codexHome) || '' };
    const methods = plugin.create(api).engine;
    const engine = {
      ...methods,
      async pluginStatus(o = {}) {
        const st = await methods.pluginStatus(o);
        const config = await plugin.readConfig(await server());
        return { ...st, legacyRegistered: names.LEGACY.filter((l) => config.plugins[l.id] !== undefined).map((l) => l.id) };
      },
    };
    try {
      return await fn(engine);
    } finally {
      if (starting) { try { await (await starting).stop(); } catch (_) { /* never started */ } }
    }
  };
}

/*
 * deps:
 *   vscode, storage      the API, and this extension's global storage folder (the marker in config.json, and where a
 *                        Python may have been downloaded)
 *   log(line), zone()    optional: the log, and the reader's time zone
 *   channels()           Codex's channels, for the opener
 *   open(fn), find, env, home   for tests: in place of localOpener's, python-runtime's findPython, the environment, and
 *                        the folder of the switch record
 */
function createCodexWorkPlan({ vscode, storage, log = () => {}, zone = () => '', channels = () => [], open, find = runtime.findPython,
  env = process.env, home } = {}) {
  const subs = [];
  const say = (line) => log(`Codex work plan: ${line}`);
  const opener = open || localOpener({ channels, env, storage, home, log });
  const changed = new vscode.EventEmitter();
  subs.push(changed);
  let python = null;
  let looked = false;
  let started = false;
  let timer = null;
  let running = null;
  let queue = Promise.resolve();
  let offering = Promise.resolve();
  let offered = '';
  let keptOnce = false;
  let codexHome = '';
  let review = [];
  /* config.toml as it was when Codex Plus's plugin was last found in it: while it is unchanged, so is that answer. */
  let seenConfig = null;
  /* Whether the last look found nothing of Codex Plus's in Codex (noCodexPlus), and what was looked at then. */
  let clean = false;
  let seenTraces = null;
  let lastSaid = '';
  const problems = { takeOver: null, install: null, python: null, trust: null, legacy: null };

  const trusted = () => vscode.workspace.isTrusted !== false;
  const allowed = () => takeOver.allowed(vscode);
  const state = () => switchRecord.read(PART, { home });
  /* Registering Agent Tower's own plugin takes nothing over when Codex holds nothing of Codex Plus's, so it goes ahead
     with the take-over off; anything that Codex Plus left there waits for the take-over. */
  const mayAct = () => allowed() || clean;
  const writable = () => trusted() && mayAct() && state() === 'agent-tower';
  const ask = (kind, text, ...rest) => Promise.resolve(noticeTime[kind](vscode, text, ...rest)).catch(() => undefined);
  const tell = (text) => { ask('info', text); };
  const sayOnce = (line) => { if (line !== lastSaid) { lastSaid = line; say(line); } };
  const cwds = () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath);

  const own = (key, d) => { const i = key.indexOf('.'); return vscode.workspace.getConfiguration(key.slice(0, i)).get(key.slice(i + 1), d); };
  /* What config.json is written from (plugin.js settingsValues). */
  const settings = () => ({ mode: tokenMode.modeNow(vscode), workPlan: own(KEYS.workPlan, true) !== false,
    conversationBrief: own(KEYS.conversationBrief, true) !== false, timeZone: own(KEYS.timeZone, true) !== false,
    skillSearch: tokenMode.skillSearchValue(vscode), replyImages: own(REPLY_IMAGES, true) !== false, ...planOffer.offerValues(vscode) });
  const interfaceMode = () => tokenMode.unloadsPlugin(tokenMode.modeNow(vscode));

  function planNotice() {
    if (!trusted()) return null;
    const s = state();
    const ours = s === 'migrating' || s === 'agent-tower';
    if (!mayAct()) return ours ? OFF_NOTICE : null;
    if (!ours) return null;
    if (s === 'migrating') return problems.takeOver;
    return problems.takeOver || problems.install || problems.python || problems.trust || problems.legacy || null;
  }
  let shownKey = null;
  let shownNotice = 'null';
  /* The context key of the commands and the row above the plan, after anything that can change them. */
  function note() {
    const on = trusted() && mayAct() && ['migrating', 'agent-tower'].includes(state());
    if (on !== shownKey) { shownKey = on; Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT, on)).catch(() => {}); }
    const n = JSON.stringify(planNotice());
    if (n !== shownNotice) { shownNotice = n; changed.fire(); }
  }

  const notInstalled = (step, said) => ({ title: 'The work plan plugin is not installed in Codex', description: 'click to try again',
    detail: `${step} failed: ${said}. Until this succeeds nothing writes a work plan, so the plan stays empty.`, command: COMMANDS.install, arguments: [] });
  const stopped = (step, said) => ({ title: 'Taking over Codex Plus\'s work plans stopped', description: 'click to try again',
    detail: `${step} failed: ${said}. The plans stay where they are, and the next try picks up from there.`, command: COMMANDS.install, arguments: [] });
  const legacyLeft = (said) => ({ title: 'Codex Plus\'s work plan plugin is still in Codex', description: 'click to try again',
    detail: `${brand.displayName} could not remove it: ${said}. While it is there, both plugins can add to a Codex conversation.`
      + (vscode.extensions.getExtension(CODEX_PLUS) ? ' Codex Plus is still installed in VS Code: uninstall it, or update it to a version that leaves the plugin to Agent Tower.' : ''),
    command: COMMANDS.install, arguments: [] });
  const noPython = () => pythonOffer.notice(runtime.pythons(storage), { download: DOWNLOAD, install: RETRY, without: WITHOUT_PYTHON });

  async function locate() {
    try { python = (await find(undefined, runtime.pythons(storage))) || null; } catch (e) { say(`looking for Python failed: ${msgOf(e)}`); python = null; }
    looked = true;
    say(python ? `Python ${python.executable} (${python.version})` : 'no Python found');
  }

  /* Runs fn(engine) in a session of its own, after the ones before it. */
  function run(fn) {
    const task = queue.then(() => opener(fn));
    queue = task.catch(() => {});
    return task;
  }

  const configStat = () => {
    if (!codexHome) return null;
    try { const st = fs.statSync(path.join(codexHome, 'config.toml')); return `${st.mtimeMs}:${st.size}`; } catch (_) { return 'none'; }
  };
  /* Whether config.toml has neither of Codex Plus's plugin ids; false whenever that cannot be told. */
  async function legacyGone(e) {
    if (seenConfig !== null && seenConfig === configStat()) return false;
    let st;
    try { st = await e.pluginStatus({ python }); } catch (err) { sayOnce(`reading Codex's configuration failed: ${msgOf(err)}`); return false; }
    if (st && st.home) codexHome = st.home;
    const left = st && Array.isArray(st.legacyRegistered) ? st.legacyRegistered : null;
    if (!left) return false;
    if (left.length) { seenConfig = configStat(); return false; }
    return true;
  }

  const legacyPlanDirs = () => (codexHome ? pluginNames.LEGACY.map((l) => path.join(codexHome, 'plugins', 'data', l.dataDir)) : []);
  const tracesStat = () => `${configStat()}|${legacyPlanDirs().filter((d) => fs.existsSync(d)).join(',')}`;
  /*
   * Whether Codex holds nothing of Codex Plus's: neither of its plugin ids nor its marketplace in config.toml, nothing
   * else of its plugin (its cache, its hooks' trust), and none of its plan folders. Sets `clean`. While what it found
   * last time is unchanged it does not ask Codex again. False whenever it cannot be told.
   */
  async function noCodexPlus(e) {
    if (seenTraces !== null && seenTraces === tracesStat()) return (clean = false);
    let st;
    try { st = await e.pluginStatus({ python }); } catch (err) { sayOnce(`reading Codex's configuration failed: ${msgOf(err)}`); return (clean = false); }
    if (st && st.home) codexHome = st.home;
    const left = st && Array.isArray(st.legacyRegistered) ? st.legacyRegistered : null;
    clean = !!left && !left.length && !(Array.isArray(st.legacy) ? st.legacy : []).length && !legacyPlanDirs().some((d) => fs.existsSync(d));
    seenTraces = clean ? null : tracesStat();
    return clean;
  }

  async function precopy(e) {
    try {
      const r = await e.precopyLegacyPlans();
      if (r && Array.isArray(r.copied) && r.copied.length) say(`copied aside the plans of ${r.copied.length} of Codex Plus's conversations`);
    } catch (err) { say(`copying Codex Plus's plans aside failed: ${msgOf(err)}`); }
  }

  /* The take-over transaction; returns whether the part is agent-tower at its end. */
  async function takeOverIn(e, by) {
    const fail = (step, said) => { problems.takeOver = stopped(step, said); say(`${step} failed: ${said}`); return false; };
    if (state() === 'legacy') {
      const moved = await switchRecord.advance(PART, 'migrating', { home, by });
      if (!moved.ok) return fail('Moving the codex part of the switch record to migrating', moved.error);
    }
    if (state() !== 'migrating') return state() === 'agent-tower';
    let r;
    try { r = await e.migratePlugin({ python }); } catch (err) { return fail('Taking Codex Plus\'s plugin over', msgOf(err)); }
    if (!r || r.skipped) return fail('Taking Codex Plus\'s plugin over', (r && r.skipped) || 'no answer');
    say(`took over the plans of ${(r.copied || []).length} conversations and installed the plugin`);
    if (interfaceMode()) await followMode(e);
    const done = await switchRecord.advance(PART, 'agent-tower', { home, by });
    if (!done.ok) return fail('Moving the codex part of the switch record to agent-tower', done.error);
    problems.takeOver = null;
    return true;
  }

  async function followMode(e) {
    try {
      const r = await e.pluginTokenMode({ unload: interfaceMode(), python });
      if (r !== 'left') say(`the token mode is ${tokenMode.labelOf(tokenMode.modeNow(vscode))}: ${typeof r === 'string' ? r : JSON.stringify(r)}`);
    } catch (err) { say(`following the token mode failed: ${msgOf(err)}`); }
  }

  async function writeSettingsIn(e) {
    if (!writable()) return false;
    try {
      const wrote = await e.writePluginSettings({ settings: settings(), marker: storage });
      if (wrote) say(`settings: ${JSON.stringify(settings())}`);
      return !!wrote;
    } catch (err) { say(`writing the settings failed: ${msgOf(err)}`); return false; }
  }
  async function writeZoneIn(e, z) {
    if (!z || !writable()) return false;
    try { return !!(await e.writePluginTimeZone({ zone: z })); } catch (err) { say(`writing the time zone failed: ${msgOf(err)}`); return false; }
  }

  async function dropLegacy(e) {
    try {
      await e.copyLegacyPlans();
      try {
        await e.removeLegacyPlugin();
      } catch (err) {
        if (!err || !err.pending) throw err;
        await e.copyLegacyPlans();
        await e.removeLegacyPlugin();
      }
      problems.legacy = null;
      say('removed what was left of Codex Plus\'s plugin');
    } catch (err) { problems.legacy = legacyLeft(msgOf(err)); say(`removing Codex Plus's plugin failed: ${msgOf(err)}`); }
  }

  async function listHooks(e) {
    try {
      const st = await e.pluginHooks({ cwds: cwds() });
      review = st && Array.isArray(st.review) ? st.review : [];
    } catch (err) { say(`listing the hooks failed: ${msgOf(err)}`); review = []; }
    problems.trust = review.length ? NOT_TRUSTED : null;
  }

  /* What a window does for the plugin while the part is agent-tower. `load` goes to installPlugin. */
  async function keep(e, { load = 'keep' } = {}) {
    keptOnce = true;
    let st;
    try { st = await e.pluginStatus({ python }); } catch (err) { problems.install = notInstalled('Reading what Codex holds of the plugin', msgOf(err)); return; }
    if (st && st.home) codexHome = st.home;
    if (st.legacy && st.legacy.length) await dropLegacy(e); else problems.legacy = null;
    if (load === true || !st.installed || !st.installed.current) {
      try {
        const r = await e.installPlugin({ load, python });
        if (r && r.skipped) throw new Error(r.skipped);
        say(`installed the plugin ${(r && r.version) || ''} (${(r && r.python) || ''}, ${r && r.loaded ? 'loaded' : 'not loaded'})`);
        problems.install = null;
      } catch (err) { problems.install = notInstalled('Installing the plugin into Codex', msgOf(err)); say(`installing the plugin failed: ${msgOf(err)}`); }
    } else problems.install = null;
    problems.python = python ? null : noPython();
    await followMode(e);
    await listHooks(e);
    await writeSettingsIn(e);
    await writeZoneIn(e, zone());
  }

  async function pass(e, { by = 'host' } = {}) {
    if (!python) await locate();
    let s = state();
    /* With the take-over off, only a Codex that holds nothing of Codex Plus's gets the plugin: an empty take-over. */
    if (!allowed() && !(await noCodexPlus(e))) return s;
    if (s === 'legacy' && !allowed()) {
      await takeOverIn(e, by);
      s = state();
    } else if (s === 'legacy') {
      await precopy(e);
      if (await legacyGone(e)) { await takeOverIn(e, by); s = state(); }
    } else if (s === 'migrating') {
      await takeOverIn(e, by);
      s = state();
    }
    if (s === 'agent-tower') await keep(e);
    return s;
  }

  /* One pass; a pass already waiting or running is joined rather than run twice. */
  function sync(opts = {}) {
    if (!trusted()) { note(); return Promise.resolve(null); }
    /* With the take-over off and what Codex Plus left unchanged since the last look, there is nothing to start Codex for. */
    if (!allowed() && seenTraces !== null && seenTraces === tracesStat()) { note(); return Promise.resolve(null); }
    if (running) return running;
    running = run((e) => pass(e, opts))
      .catch((err) => { say(msgOf(err)); return null; })
      .finally(() => { running = null; note(); offerTrust(); });
    return running;
  }

  /* The hooks waiting for trust, offered once in a window for each list of them. */
  function offerTrust() {
    if (!review.length || !writable()) return;
    const sig = review.map((h) => `${h.key}\u0000${h.currentHash}`).sort().join('\n');
    if (sig === offered) return;
    offered = sig;
    const list = review;
    offering = offering.then(() => trustFlow({ list })).catch((err) => say(`asking to trust the hooks failed: ${msgOf(err)}`));
  }

  let hooksText = '';
  const hooksChanged = new vscode.EventEmitter();
  subs.push(hooksChanged);
  if (typeof vscode.workspace.registerTextDocumentContentProvider === 'function') {
    subs.push(vscode.workspace.registerTextDocumentContentProvider(HOOKS_SCHEME, { onDidChange: hooksChanged.event, provideTextDocumentContent: () => hooksText }));
  }
  async function showHooks(list) {
    const what = (h) => (h.trustStatus === 'modified' ? 'changed since you last trusted it' : 'not trusted yet');
    hooksText = [`Codex is asking you to trust these hooks of the work plan plugin installed in ${codexHome || 'Codex'}:`, '',
      ...list.map((h) => `${h.eventName} (${what(h)}): ${h.command}`), '', 'You can also trust them in Codex: Settings > Hooks.', ''].join('\n');
    const uri = vscode.Uri.from({ scheme: HOOKS_SCHEME, path: `/${HOOKS_TITLE}` });
    hooksChanged.fire(uri);
    if (typeof vscode.workspace.openTextDocument !== 'function' || typeof vscode.window.showTextDocument !== 'function') return;
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: true });
  }

  /*
   * Codex runs the plugin's hooks only once they are trusted, and asks again whenever the plugin's files change. The
   * user decides: this names how many wait and, only on their yes, has the engine write what Codex's own Trust writes,
   * for exactly the hooks that were named. When those changed while the dialog was open, nothing is written and the new
   * list is asked about, always in a dialog, which shows how many wait and why. `command` for the Trust command, which
   * lists them first.
   */
  async function trustFlow({ command = false, list = null } = {}) {
    let hooks = list;
    for (let round = 0; round < TRUST_ROUNDS; round++) {
      if (!hooks) {
        await run((e) => listHooks(e));
        hooks = review;
      }
      note();
      if (!hooks.length) {
        if (command) tell('Every work plan hook in Codex is trusted already.');
        return true;
      }
      const n = hooks.length, mod = hooks.filter((h) => h.trustStatus === 'modified').length;
      const since = !mod ? '' : mod === n ? `: ${n === 1 ? 'it has' : `all ${n} have`} changed since you last trusted ${n === 1 ? 'it' : 'them'}`
        : `: ${mod} changed since you last trusted them, and ${n - mod} ${n - mod === 1 ? 'is' : 'are'} not trusted yet`;
      const detail = `${n === 1 ? 'One work plan hook needs' : `${n} work plan hooks need`} your trust${since}. Codex runs trusted hooks outside `
        + `its sandbox. Choose "${SHOW}" to review ${n === 1 ? 'its command' : 'their commands'}.`;
      let pick = await ask('warning', 'Trust the work plan hooks in Codex?', { modal: true, detail }, GO, SHOW);
      if (pick === SHOW) {
        await showHooks(hooks).catch((err) => say(`showing the hooks failed: ${msgOf(err)}`));
        pick = await ask('warning', `Trust the ${n === 1 ? 'hook' : `${n} hooks`} listed in "${HOOKS_TITLE}"?`, GO);
      }
      if (pick !== GO) { problems.trust = NOT_TRUSTED; note(); return false; }
      if (!writable()) { if (command) tell(allowed() ? LEGACY_TEXT : OFF_TEXT); return false; }
      const shown = hooks.map((h) => ({ key: h.key, currentHash: h.currentHash }));
      let r;
      try { r = await run((e) => e.trustPluginHooks({ cwds: cwds(), shown })); } catch (err) {
        ask('error', `Could not trust the work plan hooks: ${msgOf(err)}`);
        return false;
      }
      if (r && r.changed) { say('the hooks waiting for trust changed while the dialog was open; asking again'); hooks = r.review || []; review = hooks; continue; }
      say(`trusted ${(r && r.trusted) || 0} hooks`);
      review = [];
      problems.trust = null;
      note();
      return true;
    }
    ask('warning', 'The work plan hooks kept changing while you were asked, so none was trusted. Try again.');
    return false;
  }

  /* Whether a command can act now; says why not when it cannot. */
  function canAct({ migrating = false } = {}) {
    if (!trusted()) return false;
    if (!mayAct()) {
      ask('info', OFF_TEXT, OPEN_SETTING).then((pick) => { if (pick === OPEN_SETTING) vscode.commands.executeCommand('workbench.action.openSettings', takeOver.SETTING); });
      return false;
    }
    const s = state();
    if (s === 'legacy') { tell(LEGACY_TEXT); return false; }
    if (s === 'migrating' && !migrating) { tell(`The take-over of Codex Plus's work plans has not finished. "Install the Work Plan Plugin into Codex" finishes it.`); return false; }
    if (s !== 'migrating' && s !== 'agent-tower') { tell(`The switch record gives the codex part the state ${s}, which this version of ${brand.displayName} does not know.`); return false; }
    return true;
  }

  async function installCommand() {
    if (!canAct({ migrating: true })) return false;
    await locate();
    let s = null;
    try {
      s = await run(async (e) => {
        if (state() === 'migrating' && !(await takeOverIn(e, 'host'))) return state();
        await keep(e, { load: true });
        return state();
      });
    } catch (err) { problems.install = notInstalled('Installing the plugin into Codex', msgOf(err)); }
    note();
    const problem = planNotice();
    if (s !== 'agent-tower' || (problem && problem !== NOT_TRUSTED)) {
      ask('error', `The work plan plugin is not ready in Codex. ${(problem && problem.detail) || ''}`.trim());
      return false;
    }
    if (review.length) return trustFlow({ command: true, list: review });
    tell('The work plan plugin is installed in Codex, and its hooks are trusted.');
    return true;
  }

  async function stopCommand() {
    if (!canAct()) return false;
    try { await run((e) => e.setPluginLoaded({ enabled: false })); } catch (err) { ask('error', `Codex was not told to stop loading the work plan plugin: ${msgOf(err)}`); return false; }
    review = [];
    problems.trust = null;
    note();
    tell('Codex no longer loads the work plan plugin. "Install the Work Plan Plugin into Codex" loads it again.');
    return true;
  }

  async function trustCommand() {
    if (!canAct()) return false;
    return trustFlow({ command: true });
  }

  function tick() {
    if (!trusted()) { note(); return; }
    const s = state();
    if (s === 'legacy' || s === 'migrating' || (s === 'agent-tower' && !keptOnce)) sync();
    else note();
  }

  async function start() {
    note();
    if (started || !trusted()) return;
    started = true;
    await sync();
    timer = setInterval(tick, EVERY_MS);
    if (timer.unref) timer.unref();
  }

  subs.push(
    vscode.commands.registerCommand(COMMANDS.install, () => installCommand()),
    vscode.commands.registerCommand(COMMANDS.stop, () => stopCommand()),
    vscode.commands.registerCommand(COMMANDS.trust, () => trustCommand()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (takeOver.affects(e)) {
        note();
        if (allowed()) { if (started) sync(); else start(); }
        return;
      }
      const mode = e.affectsConfiguration(tokenMode.SETTING);
      if (!mode && !tokenMode.affectsSkillSearch(e) && !planOffer.affectsOffer(e) && ![...Object.values(KEYS), REPLY_IMAGES].some((k) => e.affectsConfiguration(k))) return;
      if (!writable()) return;
      run(async (en) => { if (mode) await followMode(en); await writeSettingsIn(en); }).catch((err) => say(msgOf(err))).finally(note);
    }),
    tokenMode.warnOutsideCustom(vscode, OWN_SWITCHES, { who: brand.displayName, log }),
  );
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));

  return {
    start,
    sync,
    /* What the take-over command does for Codex: Codex Plus's plans copied aside and taken over whether or not its plugin
       is still in Codex (migratePlugin removes it), then what a pass does. Only with the take-over on. Resolves to
       { ok, state, said? }. */
    async takeOver() {
      if (!trusted()) return { ok: false, state: state(), said: 'the workspace is not trusted' };
      if (!allowed()) { note(); return { ok: false, state: state(), said: `${takeOver.SETTING} is off` }; }
      if (!python) await locate();
      let s = null;
      try {
        s = await run(async (e) => {
          if (state() === 'legacy') await precopy(e);
          if (state() === 'legacy' || state() === 'migrating') await takeOverIn(e, 'take-over');
          if (state() === 'agent-tower') await keep(e);
          return state();
        });
      } catch (err) { say(msgOf(err)); s = state(); }
      note();
      offerTrust();
      return s === 'agent-tower' ? { ok: true, state: s } : { ok: false, state: s, said: (problems.takeOver && problems.takeOver.detail) || `the codex part is ${s}` };
    },
    /* The reader's zone for the time-zone hook, once the plugin is this extension's. */
    writeZone: (z) => (z && writable() ? run((e) => writeZoneIn(e, z)).catch(() => false) : Promise.resolve(false)),
    settings,
    planNotice,
    /* Show Status's lines about the work plan in Codex as this window has it (src/engine-status.js): who looks after the
       plugin, what is to be fixed first (the row above the plan), the Python for its hooks, and `planDir`, the folder of
       the plans. */
    statusLines({ planDir = '' } = {}) {
      const s = state();
      const keeper = s === 'agent-tower' ? `${brand.displayName} looks after the plugin`
        : s === 'migrating' ? `${brand.displayName} is taking the plugin over from Codex Plus`
          : s === 'legacy' ? 'Codex Plus looks after the plugin (the switch record gives it the codex part)'
            : `the switch record gives the codex part as "${s}", which this version does not know`;
      const held = !trusted() ? '; Restricted Mode: nothing is written'
        : !mayAct() ? `; ${takeOver.SETTING} is off, so nothing Codex Plus left in Codex is changed` : '';
      const n = planNotice();
      const tried = runtime.pythons(storage).map((l) => l.join(' ')).join(', ');
      const py = python ? `${python.version} as ${python.launcher.join(' ')} (${python.executable})`
        : !looked ? 'not looked for yet'
          : `none found, tried ${tried}${runtime.build() ? `; "${brand.displayName}: Download Python for Work Plans" fetches one` : ''}`;
      return [
        `Codex work plan: ${keeper}${held}`,
        `Codex work plan, to fix first: ${n ? `${n.title}. ${n.detail || n.description || ''}`.trim() : 'nothing'}`,
        `Codex work plan, Python for the hooks: ${py}`,
        ...(planDir ? [`Codex plans: ${planDir}`] : []),
      ];
    },
    onDidChangeNotice: changed.event,
    get python() { return python; },
    /* For tests: resolves once nothing queued here is left to run. */
    async whenIdle() {
      for (let i = 0; i < 20; i++) {
        const q = queue, o = offering, r = running;
        await Promise.all([q, o, r]);
        await new Promise((res) => setImmediate(res));
        if (q === queue && o === offering && running === null) return;
      }
    },
    dispose() {
      if (timer) clearInterval(timer);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createCodexWorkPlan, localOpener, codexProgram, KEYS, OWN_SWITCHES, COMMANDS, CONTEXT, EVERY_MS };
