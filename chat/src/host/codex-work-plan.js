// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Codex conversations in this window: the plugin agent-work-plan@agent-tower in Codex, through the
 * Codex engine's work plan methods (src/engines/codex/plugin.js). It runs against an app-server started for each pass
 * (localOpener, below), so it works the same whether the conversations run in this window or in the host.
 *
 * A pass runs once in each window, at activation, and again from the Install command: the plugin is installed when
 * Codex's copy is not this one, the token mode followed, its hooks offered for the user's trust (once `wanted()` says a
 * Codex conversation was started or opened in the window, else when it first does), and config.json and the
 * reader's time zone written for the hooks. A change of the settings config.json follows writes it again. In Restricted
 * Mode nothing runs until the workspace is trusted. Once disposed, nothing more is asked of Codex or of the user: a pass
 * under way stops before its next step.
 *
 * While Codex's config.toml has Codex load the same plugin from another marketplace (agent-work-plan@<marketplace>,
 * plugin.js otherCopies), a pass does none of that: a conversation would run both copies' hooks, with two plans and two
 * of every reminder. The row above the plan names the other copy. Every EVERY_MS, once config.toml has changed since
 * that look, a pass looks again, and installs this one when the other is no longer loaded. While this one is not loaded
 * beside it, the plans are the other copy's: plansFrom() names its data folder in Codex's home
 * (<home>/plugins/data/<plugin>-<marketplace>, src/engines/codex/plugin-names.js), which the window reads the plans
 * from and never writes in, and onDidChangePlansFrom fires when that changes.
 *
 *   planNotice()  the row above a Codex conversation's plan (docs/protocol.md planNotice), the first of: another copy of
 *                 the plugin is loaded, the plugin is not installed, no Python, its hooks are not trusted; null when
 *                 none applies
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
const tokenMode = require('../shared/token-mode');
const planOffer = require('./plan-offer');
const runtime = require('../shared/python-runtime');
const pythonOffer = require('../shared/python-offer');
const noticeTime = require('../shared/notice-time');
const codexSettings = require('./codex-settings');
const codexStrays = require('./codex-strays');
const { DOWNLOAD, RETRY } = require('./work-plan');
const names = require('../../../src/engines/codex/plugin-names');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellCodexYourTimeZone' });
/* Whether the chat pages draw a reply's images, and so whether the plugin tells Codex it can show one. */
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const OWN_SWITCHES = Object.freeze([KEYS.timeZone, codexSettings.KEYS.wakeUps, codexSettings.KEYS.detachedEndNotices]);
const COMMANDS = Object.freeze({ install: `${brand.prefix}.installCodexWorkPlanPlugin`, stop: `${brand.prefix}.stopLoadingCodexWorkPlanPlugin`,
  trust: `${brand.prefix}.trustCodexWorkPlanHooks` });
/* True while the commands above can act: the workspace is trusted (package.json). */
const CONTEXT = `${brand.prefix}.codexWorkPlan`;
const EVERY_MS = 10 * 60 * 1000;
/* As the Claude Code side does (claude-work-plan.js): a pass this soon after Codex's config.toml or the installed
   extensions change, and how often the file is looked at. */
const SOON_MS = 3000;
const WATCH_MS = 5000;
/* How long a Codex conversation about to start waits for a pass under way before it starts (beforeConversation). */
const PASS_WAIT_MS = 15 * 1000;
/* How many times the trust dialog asks again when the hooks waiting for trust change while it is open. */
const TRUST_ROUNDS = 3;
const HOOKS_SCHEME = 'agenttower-codex-hooks';
const HOOKS_TITLE = 'Work plan hooks';
const GO = 'Trust them';
const SHOW = 'Show the hooks';
/* The trust dialog's way to Codex Settings, where the hooks can be trusted too. */
const SETTINGS = 'Open Codex settings';

const WITHOUT_PYTHON = 'Until then the plugin is in Codex without its hooks, MCP server and skill, so nothing writes a work plan.';
const NOT_TRUSTED = Object.freeze({ title: 'Codex does not run the work plan hooks yet', description: 'click to trust them',
  detail: 'Codex runs a plugin\'s hooks only after you trust them, and the work plan plugin\'s are not trusted. Until they are, the open '
    + 'rows of a plan are not put in front of the model each turn and nothing reminds it at the end of one.',
  command: COMMANDS.trust, arguments: Object.freeze([]) });
const msgOf = (e) => String((e && e.message) || e || 'no reason was given');

/* What the row above the plan and the commands say while Codex loads another copy of the plugin: `ids`, and whether
   Codex loads this extension's copy too. */
function othersDetail(ids, oursLoaded) {
  const named = `${ids.join(', ')}, the same work plan plugin from another marketplace`;
  return oursLoaded
    ? `Codex loads ${named}, as well as ${brand.displayName}'s copy, so every Codex conversation runs the hooks of both: two plans and two of `
      + `every reminder. Stop Codex loading one of them; "Stop Loading the Work Plan Plugin in Codex" stops ${brand.displayName}'s.`
    : `Codex loads ${named}, so ${brand.displayName} does not install or load its own copy beside it: a conversation would run the hooks of `
      + `both. The plans shown are the ones that copy keeps, and ${brand.displayName} leaves them to it. Once Codex no longer loads it, `
      + `${brand.displayName} installs its own.`;
}

/* The data folder Codex gives the copy `id` of the plugin (<plugin>@<marketplace>) in Codex's home `home`, or '' for an
   id of another plugin or a marketplace name that is not one folder name. */
function dataDirOf(id, home) {
  if (!home || !names.isOtherCopy(id)) return '';
  const market = id.slice(names.PLUGIN.length + 1);
  if (/[\\/\0]/.test(market)) return '';
  return path.join(names.dataRoot(home), `${names.PLUGIN}-${market}`);
}
const othersNotice = (ids, oursLoaded) => ({ title: 'Another work plan plugin is loaded in Codex', description: 'click to look again',
  detail: othersDetail(ids, oursLoaded), command: COMMANDS.install, arguments: [] });

/* The codex program the engine starts for a channel that names none, picked as it picks it (src/engines/codex/index.js
   defaultProgram): the one in Codex's VS Code extension, else one on PATH. `o` is { home, arch } for the checks. */
function codexProgram(env = process.env, platform = process.platform, o = {}) {
  return require('../../../src/engines/codex/index').defaultProgram({ ...o, env, platform });
}

/*
 * Runs fn(engine) with the Codex engine's work plan methods (plugin.js create) against an app-server of Codex's first
 * channel (agentTower.chat.codex.channels), started by the first method that needs one and stopped when fn is done.
 * `home` stands for <home>/.agent-tower, where the plugin is staged and its plans backed up; `start` replaces
 * startAppServer for the tests.
 */
function localOpener({ channels = () => [], env = process.env, storage = '', home, log = () => {}, start } = {}) {
  return async function open(fn) {
    const plugin = require('../../../src/engines/codex/plugin');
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
    try {
      return await fn(plugin.create(api).engine);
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
 *                        <home>/.agent-tower
 *   onTrusted()          optional: once the trust dialog or command finds the hooks trusted, by its yes or already;
 *                        the trust was written by another app-server than those of the open conversations
 *                        (codex-config-reload.js)
 */
function createCodexWorkPlan({ vscode, storage, log = () => {}, zone = () => '', channels = () => [], open, find = runtime.findPython,
  env = process.env, home, wanted = () => true, onTrusted = () => {}, soonMs = SOON_MS, watchMs = WATCH_MS } = {}) {
  const subs = [];
  const say = (line) => log(`Codex work plan: ${line}`);
  const opener = open || localOpener({ channels, env, storage, home, log });
  const changed = new vscode.EventEmitter();
  subs.push(changed);
  const fromChanged = new vscode.EventEmitter();
  subs.push(fromChanged);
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
  /* Whether a pass has listed the hooks waiting for trust in this window. */
  let listed = false;
  /* The other copies of the plugin Codex loaded at the last look, and config.toml as it was then: while it is
     unchanged, so is that answer. */
  let others = [];
  /* Whether Codex loaded this copy as well when the other copies held it back. */
  let heldLoaded = false;
  let seenConfig = null;
  let lastSaid = '';
  let disposed = false;
  const problems = { others: null, install: null, python: null, trust: null };

  const trusted = () => vscode.workspace.isTrusted !== false;
  const blocked = () => others.length > 0;
  const writable = () => trusted() && !blocked();
  const ask = (kind, text, ...rest) => (disposed ? Promise.resolve(undefined)
    : Promise.resolve(noticeTime[kind](vscode, text, ...rest)).catch(() => undefined));
  const tell = (text) => { ask('info', text); };
  const trustedNow = () => {
    const failed = (err) => say(`after the trust: ${msgOf(err)}`);
    try { Promise.resolve(onTrusted()).catch(failed); } catch (err) { failed(err); }
  };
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
    return problems.others || problems.install || problems.python || problems.trust || null;
  }
  /* The other copies' data folders the plans are read from while they hold this copy back and Codex does not load it
     beside them; empty otherwise. */
  function plansFrom() {
    if (!blocked() || heldLoaded) return [];
    const home = codexHome || names.codexHomeIn(env);
    return others.map((id) => dataDirOf(id, home)).filter(Boolean);
  }
  let shownKey = null;
  let shownNotice = 'null';
  let shownFrom = '[]';
  /* The context key of the commands, the row above the plan and the folders the plans are read from, after anything
     that can change them. */
  function note() {
    if (disposed) return;
    const on = trusted();
    if (on !== shownKey) { shownKey = on; Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT, on)).catch(() => {}); }
    const n = JSON.stringify(planNotice());
    if (n !== shownNotice) { shownNotice = n; changed.fire(); }
    const f = JSON.stringify(plansFrom());
    if (f !== shownFrom) { shownFrom = f; say(f === '[]' ? 'the plans are read from this copy\'s folder' : `the plans are read from ${JSON.parse(f).join(', ')}`); fromChanged.fire(); }
  }

  const notInstalled = (step, said) => ({ title: 'The work plan plugin is not installed in Codex', description: 'click to try again',
    detail: `${step} failed: ${said}. Until this succeeds nothing writes a work plan, so the plan stays empty.`, command: COMMANDS.install, arguments: [] });
  const noPython = () => pythonOffer.notice(runtime.pythons(storage), { download: DOWNLOAD, install: RETRY, without: WITHOUT_PYTHON });

  async function locate() {
    try { python = (await find(undefined, runtime.pythons(storage))) || null; } catch (e) { say(`looking for Python failed: ${msgOf(e)}`); python = null; }
    looked = true;
    say(python ? `Python ${python.executable} (${python.version})` : 'no Python found');
  }

  /* Runs fn(engine) in a session of its own, after the ones before it. */
  function run(fn) {
    const task = queue.then(() => (disposed ? null : opener(fn)));
    queue = task.catch(() => {});
    return task;
  }

  const configStat = () => {
    if (!codexHome) return null;
    try { const st = fs.statSync(path.join(codexHome, 'config.toml')); return `${st.mtimeMs}:${st.size}`; } catch (_) { return 'none'; }
  };

  /* Codex loads other copies of the plugin, `ids`: nothing more is done for this one, and the row says why. */
  function holdBack(ids, oursLoaded) {
    others = ids.slice();
    heldLoaded = !!oursLoaded;
    seenConfig = configStat();
    problems.others = othersNotice(others, oursLoaded);
    problems.install = null;
    problems.python = null;
    problems.trust = null;
    review = [];
    sayOnce(`the plugin is left alone: Codex loads ${others.join(', ')}`);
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

  async function listHooks(e) {
    try {
      const st = await e.pluginHooks({ cwds: cwds() });
      review = st && Array.isArray(st.review) ? st.review : [];
    } catch (err) { say(`listing the hooks failed: ${msgOf(err)}`); review = []; }
    listed = true;
    problems.trust = review.length ? NOT_TRUSTED : null;
  }

  /* What a window does for the plugin. `load` goes to installPlugin. */
  async function keep(e, { load = 'keep' } = {}) {
    keptOnce = true;
    let st;
    try { st = await e.pluginStatus({ python }); } catch (err) { problems.install = notInstalled('Reading what Codex holds of the plugin', msgOf(err)); return; }
    if (disposed) return;
    if (st && st.home) codexHome = st.home;
    if (st && Array.isArray(st.others) && st.others.length) st = await codexStrays.settle(e, st, { vscode, python, say });
    const loadedHere = st && st.load === 'loaded';
    if (st && Array.isArray(st.others) && st.others.length) { holdBack(st.others, loadedHere); return; }
    others = [];
    seenConfig = null;
    problems.others = null;
    if (load === true || !st.installed || !st.installed.current) {
      try {
        const r = await e.installPlugin({ load, python });
        if (r && r.skipped && Array.isArray(r.others) && r.others.length) { holdBack(r.others, loadedHere); return; }
        if (r && r.skipped) throw new Error(r.skipped);
        say(`installed the plugin ${(r && r.version) || ''} (${(r && r.python) || ''}, ${r && r.loaded ? 'loaded' : 'not loaded'})`);
        problems.install = null;
      } catch (err) { problems.install = notInstalled('Installing the plugin into Codex', msgOf(err)); say(`installing the plugin failed: ${msgOf(err)}`); }
    } else problems.install = null;
    problems.python = python ? null : noPython();
    for (const step of [followMode, listHooks, writeSettingsIn, (en) => writeZoneIn(en, zone())]) {
      if (disposed) return;
      await step(e);
    }
  }

  async function pass(e) {
    if (!python) await locate();
    await keep(e);
  }

  /* One pass; a pass already waiting or running is joined rather than run twice. While another copy of the plugin held
     this one back and config.toml is as it was then, there is nothing to start Codex for. */
  function sync() {
    if (disposed) return Promise.resolve(null);
    if (!trusted()) { note(); return Promise.resolve(null); }
    if (blocked() && seenConfig !== null && seenConfig === configStat()) { note(); return Promise.resolve(null); }
    if (running) return running;
    running = run((e) => pass(e))
      .catch((err) => { say(msgOf(err)); return null; })
      .finally(() => { running = null; note(); offerTrust(); if (started) watchConfig(); });
    return running;
  }

  /* The hooks waiting for trust, offered once in a window for each list of them, and only once `wanted()` says the
     window has started or opened a Codex conversation. */
  function offerTrust() {
    if (disposed || !review.length || !writable() || !wanted()) return;
    const sig = review.map((h) => `${h.key}\u0000${h.currentHash}`).sort().join('\n');
    if (sig === offered) return;
    offered = sig;
    const list = review;
    offering = offering.then(() => trustFlow({ list })).catch((err) => say(`asking to trust the hooks failed: ${msgOf(err)}`));
  }

  /*
   * Before the window starts or opens a Codex conversation: the hooks waiting for trust are offered and the answer
   * waited for. Codex settles which hooks a conversation runs as it starts or resumes it, so a trust given after that
   * reaches only the conversations started later. Until a pass has listed the hooks, one under way is waited for up
   * to PASS_WAIT_MS first.
   */
  async function beforeConversation() {
    if (disposed || !trusted()) return;
    if (running && !listed) {
      let timer = null;
      await Promise.race([running.catch(() => null), new Promise((r) => { timer = setTimeout(r, PASS_WAIT_MS); })]);
      clearTimeout(timer);
    }
    offerTrust();
    await offering;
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
        trustedNow();
        return true;
      }
      const n = hooks.length, mod = hooks.filter((h) => h.trustStatus === 'modified').length;
      const since = !mod ? '' : mod === n ? `: ${n === 1 ? 'it has' : `all ${n} have`} changed since you last trusted ${n === 1 ? 'it' : 'them'}`
        : `: ${mod} changed since you last trusted them, and ${n - mod} ${n - mod === 1 ? 'is' : 'are'} not trusted yet`;
      const detail = `${n === 1 ? 'One work plan hook needs' : `${n} work plan hooks need`} your trust${since}. Codex runs trusted hooks outside `
        + `its sandbox. Choose "${SHOW}" to review ${n === 1 ? 'its command' : 'their commands'}.`;
      let pick = await ask('warning', 'Trust the work plan hooks in Codex?', { modal: true, detail }, GO, SHOW, SETTINGS);
      if (pick === SHOW) {
        await showHooks(hooks).catch((err) => say(`showing the hooks failed: ${msgOf(err)}`));
        pick = await ask('warning', `Trust the ${n === 1 ? 'hook' : `${n} hooks`} listed in "${HOOKS_TITLE}"?`, GO, SETTINGS);
      }
      if (pick === SETTINGS) Promise.resolve(vscode.commands.executeCommand(`${brand.prefix}.openCodexSettings`)).catch((err) => say(`opening Codex Settings failed: ${msgOf(err)}`));
      if (pick !== GO) { problems.trust = NOT_TRUSTED; note(); return false; }
      if (!writable()) { if (command && blocked()) tell(problems.others.detail); return false; }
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
      trustedNow();
      return true;
    }
    ask('warning', 'The work plan hooks kept changing while you were asked, so none was trusted. Try again.');
    return false;
  }

  /* Looks at Codex again whatever the last look found, and installs the plugin loaded unless another copy holds it
     back. */
  async function installCommand() {
    if (!trusted()) return false;
    await locate();
    try { await run((e) => keep(e, { load: true })); } catch (err) { problems.install = notInstalled('Installing the plugin into Codex', msgOf(err)); }
    note();
    const problem = planNotice();
    if (problem && problem !== NOT_TRUSTED) {
      ask('error', `The work plan plugin is not ready in Codex. ${problem.detail || ''}`.trim());
      return false;
    }
    if (review.length) return trustFlow({ command: true, list: review });
    tell('The work plan plugin is installed in Codex, and its hooks are trusted.');
    return true;
  }

  async function stopCommand() {
    if (!trusted()) return false;
    try { await run((e) => e.setPluginLoaded({ enabled: false })); } catch (err) { ask('error', `Codex was not told to stop loading the work plan plugin: ${msgOf(err)}`); return false; }
    review = [];
    problems.trust = null;
    if (blocked()) { heldLoaded = false; problems.others = othersNotice(others, false); }
    note();
    tell('Codex no longer loads the work plan plugin. "Install the Work Plan Plugin into Codex" loads it again.');
    return true;
  }

  async function trustCommand() {
    if (!trusted()) return false;
    if (blocked()) { tell(problems.others.detail); return false; }
    return trustFlow({ command: true });
  }

  function tick() {
    if (!trusted()) { note(); return; }
    if (!keptOnce || blocked()) sync();
    else note();
  }

  /* A pass soonMs from now, after the one running, if any: another copy of the plugin may have come or gone. One
     waiting already is enough. */
  let soon = null;
  const passSoon = () => {
    if (!started || soon || disposed) return;
    soon = setTimeout(async () => { soon = null; if (running) await running.catch(() => null); if (!disposed) sync(); }, soonMs);
    if (soon.unref) soon.unref();
  };
  /* Codex's config.toml, where it records the copies it loads; watched once Codex has said where it keeps it. */
  let watched = '';
  const onConfig = (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) passSoon(); };
  const watchConfig = () => {
    const f = codexHome ? path.join(codexHome, 'config.toml') : '';
    if (f === watched || disposed) return;
    if (watched) fs.unwatchFile(watched, onConfig);
    watched = f;
    if (f) fs.watchFile(f, { interval: watchMs, persistent: false }, onConfig);
  };

  async function start() {
    note();
    if (started || !trusted()) return;
    started = true;
    await sync();
    watchConfig();
    timer = setInterval(() => { tick(); watchConfig(); }, EVERY_MS);
    if (timer.unref) timer.unref();
    /* An extension that keeps another copy installed or uninstalled here: the next pass need not wait ten minutes. */
    if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(passSoon));
  }

  subs.push(
    vscode.commands.registerCommand(COMMANDS.install, () => installCommand()),
    vscode.commands.registerCommand(COMMANDS.stop, () => stopCommand()),
    vscode.commands.registerCommand(COMMANDS.trust, () => trustCommand()),
    vscode.workspace.onDidChangeConfiguration((e) => {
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
    /* Offers the hooks waiting for trust, as a pass does, now that `wanted()` may say yes. */
    offerTrust,
    beforeConversation,
    /* The reader's zone for the time-zone hook, unless another copy of the plugin holds this one back. */
    writeZone: (z) => (z && writable() ? run((e) => writeZoneIn(e, z)).catch(() => false) : Promise.resolve(false)),
    settings,
    planNotice,
    plansFrom,
    onDidChangePlansFrom: fromChanged.event,
    /* Show Status's lines about the work plan in Codex as this window has it (src/engine-status.js): who looks after the
       plugin, what is to be fixed first (the row above the plan), the Python for its hooks, and `planDir`, the folder of
       the plans, or the other copy's that they are read from. */
    statusLines({ planDir = '' } = {}) {
      const held = !trusted() ? '; Restricted Mode: nothing is written' : '';
      const n = planNotice();
      const from = plansFrom();
      const tried = runtime.pythons(storage).map((l) => l.join(' ')).join(', ');
      const py = python ? `${python.version} as ${python.launcher.join(' ')} (${python.executable})`
        : !looked ? 'not looked for yet'
          : `none found, tried ${tried}${runtime.build() ? `; "${brand.displayName}: Download Python for Work Plans" fetches one` : ''}`;
      return [
        `Codex work plan: ${brand.displayName} looks after the plugin${held}`,
        `Codex work plan, to fix first: ${n ? `${n.title}. ${n.detail || n.description || ''}`.trim() : 'nothing'}`,
        `Codex work plan, Python for the hooks: ${py}`,
        ...(from.length ? [`Codex plans: ${from.join(', ')}, read from the other copy`] : planDir ? [`Codex plans: ${planDir}`] : []),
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
      disposed = true;
      if (timer) clearInterval(timer);
      if (soon) clearTimeout(soon);
      if (watched) fs.unwatchFile(watched, onConfig);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createCodexWorkPlan, localOpener, codexProgram, dataDirOf, KEYS, OWN_SWITCHES, COMMANDS, CONTEXT, EVERY_MS, SOON_MS, WATCH_MS };
