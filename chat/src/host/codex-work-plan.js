// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Codex conversations in this window: the plugin agent-work-plan@agent-tower in Codex, through the
 * Codex engine's work plan methods (src/engines/codex/plugin.js). It runs against an app-server started for each pass
 * (localOpener, below), so it works the same whether the conversations run in this window or in the host.
 *
 * A pass runs once in each window, at activation, and again from the Install command: Python is looked for, the plugin
 * is installed when Codex's copy is not this one; the pass then follows the token mode, lists the hooks, and writes
 * config.json and the reader's time zone for the hooks. A pass asks nothing. Codex skips the hooks it does not trust
 * and runs the turn without them, and its own panel only shows Review hooks by the message box. The trust is asked
 * once a turn is about to run the hooks, over the message boxes of the window's Codex pages (trustAsk(), below), and
 * the message does not wait for the answer: a trust given then takes effect in the conversations from their next turn
 * (onTrusted). Whether Codex loads the plugin for the token mode is one setting for every editor sharing Codex's home,
 * so the window tells the engine its editor (vscode.env.machineId) and whether a choice is being made: the mode found at
 * the window's first look, a mode picked in it, the Install command; the latest choice made in any editor decides, and
 * a pass that makes none changes nothing (src/engines/codex/plugin.js followTokenMode). With nothing left to trust after an install the window made by itself, the status bar says so for a
 * moment. While the work plan does not run (Interface features, or Custom with
 * agentTower.chat.workPlan off), the pass at activation neither installs the plugin nor asks about its hooks; a change of
 * the token mode that has it run makes the pass again. A change of the settings config.json follows writes it again. In
 * Restricted Mode nothing runs until the workspace is trusted, and the commands say so. Once disposed, nothing more is
 * asked of Codex or of the user: a pass under way stops before its next step.
 *
 * What a pass found is kept in the extension's global storage with what it rests on (codex-plan-store.js): config.toml,
 * Codex's copy of the plugin, the staged marketplace and the plugin's own files in its data folder, by time and size,
 * the plugin this extension carries, the codex program, the Python found and the settings the pass writes. A pass that
 * finds all of it as it was takes those findings up and starts no app-server; one that met a failure, or found any of
 * it different after its look at Codex than before, keeps nothing, and the next pass looks again. The commands, a
 * trust and a change of the settings always go to Codex, and once they have, what was kept is dropped.
 *
 * Every window shares Codex's copy, and the build of Agent Tower that staged it is noted beside the staged marketplace
 * (src/engines/codex/plugin.js STAGED_BY). A window of an older build leaves a newer build's copy as it is, and one of a
 * build that cannot be put in order with the one that staged the copy leaves that copy while its window runs. A build
 * from before that note replaces any copy that is not its own as soon as its watch on config.toml sees the change. So
 * when such a build replaces a copy staged by this window's build or a newer one, the window holds back (BACK_OFF_MS):
 * it leaves that copy in place, says why once in its log and, the first time in the window, in a notification that
 * names the older builds of Agent Tower installed on this machine (olderInstalled), keeps nothing a pass found
 * meanwhile, and installs its own again when the wait is over. Codex keeps one trust for each hook, so the window offers
 * to trust the hooks only while Codex holds its own build's copy (the engine's pluginHooks `ours`): while it leaves an
 * older build's copy in place it says nothing about their trust, and facing another build's copy it says in the row
 * above the plan that the window of that build asks (NOT_OURS).
 *
 * Codex's config.toml can have Codex load the same plugin from another marketplace (agent-work-plan@<marketplace>,
 * plugin.js otherCopies). config.toml's entry for a copy that no installed extension keeps is removed first
 * (codex-strays.js), and so is the entry for a copy of an extension Agent Tower replaces (src/old-extensions.js),
 * whether or not that extension is still installed. This copy is installed and loaded whatever is left; while another
 * copy is still loaded beside it, a conversation runs both copies' hooks, and the row above the plan (planNotice(),
 * below) says so and names the other copy. While Codex loads another copy and not this one (because the user or the
 * token mode stopped this one), the plans are the other copy's: plansFrom() names its data folder in Codex's home
 * (<home>/plugins/data/<plugin>-<marketplace>, src/engines/codex/plugin-names.js), which the window reads the plans
 * from and never writes in, and onDidChangePlansFrom fires when that changes.
 *
 *   planNotice()  the row above a Codex conversation's plan (docs/protocol.md planNotice), the first of: another copy of
 *                 the plugin is loaded, the plugin is not installed, no Python, its hooks are not trusted; null when
 *                 none applies
 *   trustAsk()    what the window's Codex pages ask over their message boxes, { title, detail, busy }, or null:
 *                 raised by beforeTurn() while hooks wait for trust, once in the window for each list of them (and
 *                 Codex home), and answered with answerTrustAsk() (codex-trust-ask.js); it follows the list the
 *                 passes find, and goes once none waits
 *   checking()    whether a message is waiting on a pass (beforeTurn), as after an update the window's first pass
 *                 installs the new plugin; the page shows that wait
 *                 (codex-turn-gate.js createTrustWait)
 *   onDidChangeHooks
 *                 fires when the hooks waiting for trust, by key, hash and status, are not those the window last
 *                 listed: after an install or a load of the plugin, a trust, a stop; not for what a pass takes up from
 *                 an earlier look, which is what Codex holds still. The open Codex pages read Review hooks again then
 *                 (codex-hooks.js followPlan)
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
const tokenMode = require('../../../src/token-mode');
const planOffer = require('./plan-offer');
const runtime = require('../shared/python-runtime');
const pythonOffer = require('../shared/python-offer');
const noticeTime = require('../../../src/notice-time');
const codexSettings = require('./codex-settings');
const codexStrays = require('./codex-strays');
const planStore = require('./codex-plan-store');
const pythons = require('../claude-workplan/pythons');
const names = require('../../../src/engines/codex/plugin-names');
const { buildOrder, newerBuild } = require('../../../src/build-order');

const KEYS = Object.freeze({ workPlan: 'agentTower.chat.workPlan', conversationBrief: 'agentTower.chat.conversationBrief',
  timeZone: 'agentTower.chat.tellCodexYourTimeZone', resources: 'agentTower.chat.resources', scheduleTools: 'agentTower.chat.scheduleTools' });
/* The scheduled tasks' own switch, without which the scheduled-task tools are not offered. */
const SCHEDULED = 'agentTower.chat.scheduledTasks';
/* Whether the chat pages draw a reply's images, and so whether the plugin tells Codex it can show one. */
const REPLY_IMAGES = 'agentTower.chat.replyImages';
const OWN_SWITCHES = Object.freeze([KEYS.timeZone, codexSettings.KEYS.wakeUps, codexSettings.KEYS.detachedEndNotices]);
/* `download` is the row's way to Python where python.org has a build for this machine: it downloads at once and then
   installs the plugin, as the Install command does. It is not in the Command Palette; the chat pages' own download
   command is. */
const COMMANDS = Object.freeze({ install: `${brand.prefix}.installCodexWorkPlanPlugin`, stop: `${brand.prefix}.stopLoadingCodexWorkPlanPlugin`,
  trust: `${brand.prefix}.trustCodexWorkPlanHooks`, download: `${brand.prefix}.downloadPythonForCodexWorkPlan` });
/* True while the commands above can act: the workspace is trusted (package.json). */
const CONTEXT = `${brand.prefix}.codexWorkPlan`;
const EVERY_MS = 10 * 60 * 1000;
/* As the Claude Code side does (claude-work-plan.js): a pass this soon after Codex's config.toml or the installed
   extensions change, and how often the file is looked at. */
const SOON_MS = 3000;
const WATCH_MS = 5000;
/* How long a window leaves Codex's copy alone after a build without the STAGED_BY note replaced a copy staged by this
   build or a newer one (leftToOlder). Each time that build replaces this window's copy again within seconds, the next
   wait in the list applies, and the last one repeats after that. Such a build replaces the copy within one watch
   interval and one pass of its own, so each wait costs one install by this window and one by that build. A copy of
   this window's that lasts as long as the last wait starts the list over. */
const BACK_OFF_MS = Object.freeze([60e3, 2 * 60e3, 4 * 60e3, 8 * 60e3, 16 * 60e3, 30 * 60e3]);
/* How long a message to a Codex conversation waits for a pass under way before its turn starts (beforeTurn). */
const PASS_WAIT_MS = 15 * 1000;
/* How many times the trust dialog asks again when the hooks waiting for trust change while it is open. */
const TRUST_ROUNDS = 3;
const QUESTION = 'Trust the work plan hooks in Codex?';
/* The title of the ask on the Codex pages (trustAsk()). Being on a Codex page, it leaves out the dialog's "in Codex";
   in a page 300 pixels wide it takes one line of the card, and the card's words take five. */
const ASK_TITLE = 'Trust work plan hooks?';
/* What the Trust command says when no hook waits for trust. That means all of them are trusted only if Codex lists
   some: with its plugins feature off it lists no hooks at all, and while the plugin is not loaded it lists none of
   the plugin's. */
const ALL_TRUSTED = 'Every work plan hook in Codex is trusted already.';
const PLUGINS_OFF = 'Codex has its plugins feature off (features.plugins is false in config.toml), so it loads no plugin and runs none of '
  + 'the work plan hooks. There is nothing to trust while it is off.';
const NO_HOOKS = 'Codex lists none of the work plan hooks, so there is nothing to trust yet. They show up once Codex loads the plugin.';
/* The answers the pages' ask takes (answerTrustAsk). */
const PICKS = Object.freeze(['trust', 'show', 'later']);
const HOOKS_SCHEME = 'agenttower-codex-hooks';
const HOOKS_TITLE = 'Work plan hooks';
const GO = 'Trust them';
const SHOW = 'Show the hooks';
/* The trust dialog's way to Codex Settings, where the hooks can be trusted too. */
const SETTINGS = 'Open Codex settings';
/* What "Work plan hooks" adds when a hook listed there calls run-event.py: what the scripts it runs do on each event. */
const RUN_EVENT_NOTE = [
  "For each of the four events below, the listed command calls run-event.py, which runs the plugin's other scripts for that event one "
    + 'after another and sends their combined output to Codex.',
  'At the start of a turn, they tell the model which time zone you read the chat page in if that time zone differs from the one on the '
    + `machine running Codex. If ${brand.displayName}'s setting for images in replies is on, they tell the model that the chat page shows `
    + 'images and how to link one. If the turn starts with a message from another conversation, they tell the model where the message '
    + 'came from.',
  'After each tool call, they check the work plan. Once per turn, if work is underway and no row is marked in progress, they remind the '
    + 'model to mark one.',
  'At the end of a turn, if the turn changed something but left the work plan untouched, they remind the model to bring the work plan up '
    + 'to date.',
  'Both after each tool call and at turn end, they check how full the conversation context is and ask the model to update rows in '
    + 'progress before Codex automatically compacts the conversation. On those two events and at the start of a turn, they clear the marks '
    + 'that tell other VS Code windows this conversation is waiting for your approval.',
  'After compaction, they repeat the time-zone and reply-image notes that compaction dropped.',
].join('\n');
/* Said for a moment after an install the window made by itself left no hook waiting for trust. */
const TRUSTED_NOTE = 'The work plan hooks are trusted.';
const TRUSTED_NOTE_MS = 4000;
const INSTALLED_NOTE = 'The work plan plugin is installed in Codex, and its hooks are trusted.';
const RESTRICTED = `In Restricted Mode nothing is installed or changed. Trust the workspace first.`;
/* The error localOpener gives when there is no codex program to start, and the row's step and reason for it. */
const NO_CODEX = 'ENOCODEX';
const FIND_STEP = 'Finding the codex program of the Codex extension';
const FIND_WHERE = 'It is looked for in that extension\'s bin folder, and on PATH.';
const INSTALL_STEP = 'Installing it into Codex';
const READ_STEP = 'Reading what Codex holds of the plugin';
const GET_PYTHON = 'Download Python';

const WITHOUT_PYTHON = 'Until then the plugin is in Codex without its hooks, MCP server and skill, so nothing writes a work plan.';
const NOT_TRUSTED = Object.freeze({ title: 'Codex does not run the work plan hooks yet', description: 'click to trust them',
  detail: 'Codex runs a plugin\'s hooks only after you trust them, and the work plan plugin\'s are not trusted. Until they are, the open '
    + 'rows of a plan are not put in front of the model each turn and nothing reminds it at the end of one.',
  command: COMMANDS.trust, arguments: Object.freeze([]) });
/* The row, and what the Trust command says, while Codex holds another build's copy of the plugin, whose hooks wait for
   trust. */
const NOT_OURS = Object.freeze({ title: 'Work plan hooks are waiting for trust', description: 'click to see where',
  detail: 'Codex has another Agent Tower build\'s copy of the work plan plugin. Send a message to a Codex conversation in a window running '
    + 'that build to see the trust card. You can also trust the hooks in Codex Settings > Hooks.', command: COMMANDS.trust, arguments: Object.freeze([]) });
const NOT_OURS_SAY = `A window running the build whose plugin copy is in Codex will ask you to trust the hooks when you next `
  + 'send a message to a Codex conversation there. You can also trust them in Codex Settings > Hooks.';
const msgOf = (e) => String((e && e.message) || e || 'no reason was given');
/* What a failure said, or '' when it said nothing. */
const reasonOf = (e) => String((e && e.message) || (typeof e === 'string' ? e : '') || '');

/* What the row above the plan says while Codex loads other copies of the plugin, `ids`, and whether it loads this
   extension's copy too. */
function othersDetail(ids, oursLoaded) {
  const named = `${ids.join(', ')}, the same work plan plugin from another marketplace`;
  return oursLoaded
    ? `Codex loads ${named}, as well as ${brand.displayName}'s copy, so every Codex conversation runs the hooks of both: two plans and two of `
      + `every reminder. Stop Codex loading one of them; "Stop Loading the Work Plan Plugin in Codex" stops ${brand.displayName}'s.`
    : `Codex loads ${named}, and not ${brand.displayName}'s copy, so the plans shown are the ones that copy keeps. `
      + `"Install the Work Plan Plugin into Codex" loads ${brand.displayName}'s copy.`;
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

/* The channel a session's app-server is started for: the first of `channels()`, else Codex with no program of its own. */
function channelFrom(channels) {
  const { pick } = require('../../../src/engines/channels');
  const list = (() => { try { return channels(); } catch (_) { return []; } })();
  return pick(Array.isArray(list) && list.length ? list : [{ name: 'Codex', program: '', args: [], env: {} }]);
}
/* What is started for `channel` (src/engines/channels.js launchOf), or null with no codex program to start. */
function launchFor(channel, env, extension = () => '') {
  const { launchOf } = require('../../../src/engines/channels');
  return launchOf(channel, { program: channel.program ? '' : codexProgram(env, process.platform, { extension: String(extension() || '') }), args: ['app-server'], baseEnv: env });
}

/* What the app-server says as it ends (src/engines/codex/app-server.js). */
const ENDED = /^codex app-server ended:/;
/* The last such line the window logged for an app-server that ended on its own, in the extension's global storage. */
const ENDED_FILE = 'codex-app-server-ended.txt';
/* The line without what changes from one start to the next: times, and the terminal colours of the stderr quoted. */
const endedKey = (line) => String(line).replace(/\x1b\[[0-9;]*m/g, '').replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '').replace(/\s+/g, ' ').trim();

/*
 * Runs fn(engine) with the Codex engine's work plan methods (plugin.js create) against an app-server of Codex's first
 * channel (agentTower.chat.codex.channels), started by the first method that needs one and stopped when fn is done.
 * `home` stands for <home>/.agent-tower, where the plugin is staged and its plans backed up; `start` replaces
 * startAppServer for the tests; `extension()` gives the folder of Codex's extension VS Code reports (defaultProgram).
 * The app-server's end is not logged when this stopped it; one that ended on its own is logged once for each reason,
 * not again on each window load (ENDED_FILE in `storage`).
 */
function localOpener({ channels = () => [], env = process.env, storage = '', home, log = () => {}, start, extension = () => '' } = {}) {
  const endedFile = storage ? path.join(storage, ENDED_FILE) : '';
  const loggedEnd = (line) => {
    const key = endedKey(line);
    let was = '';
    try { was = endedFile ? fs.readFileSync(endedFile, 'utf8') : ''; } catch (_) { was = ''; }
    if (was === key) return;
    log(`codex app-server: ${line}`);
    if (!endedFile) return;
    try { fs.mkdirSync(storage, { recursive: true }); fs.writeFileSync(endedFile, key); } catch (_) { /* logged again next time */ }
  };
  /* An app-server this stopped had not ended on its own: the next one that does is logged whatever its reason. */
  const clearEnd = () => { if (endedFile && fs.existsSync(endedFile)) { try { fs.unlinkSync(endedFile); } catch (_) { /* logged once more */ } } };
  return async function open(fn) {
    const plugin = require('../../../src/engines/codex/plugin');
    const channel = channelFrom(channels);
    let starting = null;
    let stopping = false;
    let endedOwn = false;
    const server = () => starting || (starting = (async () => {
      const launch = launchFor(channel, env, extension);
      if (!launch) throw Object.assign(new Error('no codex program was found on PATH or in Codex\'s VS Code extension'), { code: NO_CODEX });
      const run = start || require('../../../src/engines/codex/app-server').startAppServer;
      let version = '0';
      try { version = require('../../../package.json').version; } catch (_) { /* unknown */ }
      return run({ program: launch.command, args: launch.args, env: launch.env }, { clientInfo: { name: 'agent_tower', title: 'Agent Tower', version },
        log: (line) => {
          if (!ENDED.test(line)) log(`codex app-server: ${line}`);
          else if (!stopping) { endedOwn = true; loggedEnd(line); }
        } });
    })());
    const api = { ctx: { agentTowerHome: home, storageDir: storage, env }, pick: () => channel, server,
      codexHomeOf: (s) => (s && s.info && s.info.codexHome) || '' };
    try {
      return await fn(plugin.create(api).engine);
    } finally {
      if (starting) {
        stopping = true;
        try { await (await starting).stop(); if (!endedOwn) clearEnd(); } catch (_) { /* never started */ }
      }
    }
  };
}

/* This extension's id, as the folders of its installed copies start with it. */
const EXTENSION_ID = 'xnervwang.agent-tower';
/*
 * The versions of the copies of this extension installed on this machine, in any editor's extensions folder, that are
 * older than `build` (src/build-order.js), lowest first. A folder the editor has marked for deletion counts: it stays
 * on disk while a window still runs it, which is the window the back-off notification is about.
 */
function olderInstalled(build, { home } = {}) {
  const copies = require('../shared/installed-copies');
  const { compareVersions } = require('../../../src/build-order');
  const out = new Set();
  for (const d of copies.roots(undefined, home)) {
    for (const dir of copies.liveCopies(d, EXTENSION_ID, {})) {
      const b = buildOrder(dir);
      if (b.version && newerBuild(build, b)) out.add(b.version);
    }
  }
  return [...out].sort(compareVersions);
}
/* The back-off notification, naming `versions` (olderInstalled) when there are any. */
function olderNotice(versions) {
  const who = versions.length ? `the older ${brand.displayName} ${versions.join(' or ')}` : `an older build of ${brand.displayName}`;
  return `Another VS Code window replaced the shared work plan plugin in Codex. Reload or close the window running ${who} `
    + 'to stop it from putting its copy back.';
}

/*
 * deps:
 *   vscode, storage      the API, and this extension's global storage folder (the marker in config.json, where a
 *                        Python may have been downloaded, and where a pass's findings are kept)
 *   log(line), zone()    optional: the log, and the reader's time zone
 *   channels()           Codex's channels, for the opener
 *   open(fn), find, download, env, home   for tests: in place of localOpener's, python-runtime's findPython and
 *                        download, the environment, and <home>/.agent-tower
 *   cacheStarts          for tests: in place of codex-starts.js codexStarts, for the look at Codex's cache
 *   everyMs              for tests: in place of EVERY_MS
 *   onTrusted()          optional: called once the hooks turn out trusted, whether the user said yes in a trust
 *                        dialog, the pages' ask or a command, or they already were;
 *                        the trust was written by another app-server than those of the open conversations
 *                        (codex-config-reload.js)
 *   source               for tests: the plugin tree whose version and digest the kept findings go by, in place of the
 *                        one this extension carries
 *   build, backOffMs     for tests: this build ({ version, installed }, src/build-order.js), which the engine's install
 *                        reads for itself, and BACK_OFF_MS
 *   olderBuilds()        for tests: in place of olderInstalled(build), the versions the back-off notification names
 */
function createCodexWorkPlan({ vscode, storage, log = () => {}, zone = () => '', channels = () => [], open, find = runtime.findPython,
  download = runtime.download, env = process.env, home, onTrusted = () => {}, soonMs = SOON_MS, watchMs = WATCH_MS, everyMs = EVERY_MS, source, cacheStarts,
  build = buildOrder(path.join(__dirname, '..', '..', '..')), backOffMs = BACK_OFF_MS, olderBuilds = () => olderInstalled(build) } = {}) {
  const subs = [];
  const say = (line) => log(`Codex work plan: ${line}`);
  const opener = open || localOpener({ channels, env, storage, home, log, extension: () => codexSettings.extensionPathOf(vscode) });
  const changed = new vscode.EventEmitter();
  subs.push(changed);
  const fromChanged = new vscode.EventEmitter();
  subs.push(fromChanged);
  let python = null;
  let started = false;
  let timer = null;
  let running = null;
  let queue = Promise.resolve();
  /* The hooks the pages' ask is about while it is up (trustAsk()), and the lists, keyed by Codex home, that Not now
     put it away for in this window. `askBusy` while the trust picked with Trust them is being saved. */
  let askList = null;
  let askBusy = false;
  const declined = new Set();
  const askChanged = new vscode.EventEmitter();
  subs.push(askChanged);
  /* How many beforeTurn calls are waiting on a pass (checking()). */
  let checks = 0;
  const checkingChanged = new vscode.EventEmitter();
  subs.push(checkingChanged);
  const countCheck = (d) => {
    const was = checks > 0;
    checks = Math.max(0, checks + d);
    if (was !== checks > 0 && !disposed) checkingChanged.fire(checks > 0);
  };
  /* Whether the plugin was just installed or loaded again by the window itself (a pass, or a change of the token mode),
     not by the Install command (listFresh). */
  let fresh = false;
  /* Whether the pass at activation left the plugin out because the work plan does not run, and Codex holds no copy. */
  let heldOff = false;
  let keptOnce = false;
  let codexHome = '';
  let review = [];
  /* How many of the plugin's hooks Codex listed the last time (null before any listing), and whether its plugins feature
     was off the last time the trust dialog looked (listIn). */
  let listedTotal = null;
  let pluginsOff = false;
  /* Whether a pass has listed the hooks waiting for trust in this window, and whether Codex held this build's copy
     then, so that this window may trust them. */
  let listed = false;
  let trustable = true;
  /* Those hooks as the window last listed them, by key, hash and status (onDidChangeHooks). */
  let shownHooks = '';
  const hooksListed = new vscode.EventEmitter();
  subs.push(hooksListed);
  const hooksKey = () => review.map((h) => `${h && h.key}\u0000${h && h.currentHash}\u0000${h && h.trustStatus}`).sort().join('\n');
  /* What the last look found (besides(), below). */
  let others = [];
  let oursLoaded = true;
  let lastSaid = '';
  let disposed = false;
  const problems = { others: null, install: null, python: null, trust: null };
  /* The findings of passes, kept between window loads (codex-plan-store.js), and how many steps of the pass under way
     failed: a pass with any is not kept. */
  const store = planStore.createStore(storage);
  let faults = 0;
  const fault = (line) => { faults++; say(line); };
  /* heldAt: when this window last found Codex's copy staged by this build or a newer one, or installed its own.
     backOff: the current wait while the copy is left to an older build, { round, at, until, timer } (leftToOlder).
     leftAlone: whether the pass under way left the copy alone; such a pass keeps none of its findings.
     toldNewer: the newer or tied build last named in the log. toldOlder: whether the back-off notification was shown. */
  let heldAt = 0;
  let backOff = null;
  let leftAlone = false;
  let toldNewer = '';
  let toldOlder = false;

  const trusted = () => vscode.workspace.isTrusted !== false;
  const writable = () => trusted();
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
    resources: own(KEYS.resources, true) !== false,
    scheduleTools: own(KEYS.scheduleTools, true) !== false, scheduledTasks: own(SCHEDULED, false) === true,
    skillSearch: tokenMode.skillSearchValue(vscode), replyImages: own(REPLY_IMAGES, true) !== false, ...planOffer.offerValues(vscode) });
  const interfaceMode = () => tokenMode.unloadsPlugin(tokenMode.modeNow(vscode));
  /* Whether the work plan runs in Codex conversations: the token mode, and in Custom the work plan's own setting. */
  const workPlanRuns = () => tokenMode.effective(vscode, KEYS.workPlan) !== false;
  /* For a command: in Restricted Mode it says why it does nothing. */
  const restricted = () => { if (trusted()) return false; tell(RESTRICTED); return true; };
  const flashTrusted = () => {
    if (!disposed && typeof vscode.window.setStatusBarMessage === 'function') vscode.window.setStatusBarMessage(TRUSTED_NOTE, TRUSTED_NOTE_MS);
  };

  function planNotice() {
    if (!trusted()) return null;
    return problems.others || problems.install || problems.python || problems.trust || null;
  }
  /* The other copies' data folders the plans are read from while Codex loads them and not this one. */
  function plansFrom() {
    if (oursLoaded || !others.length) return [];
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
    const h = hooksKey();
    if (h !== shownHooks) { shownHooks = h; hooksListed.fire(); }
    followAsk();
  }

  const notInstalled = (step, said) => ({ title: 'The plugin that writes work plans is not installed', description: 'click to try again',
    detail: `${step} failed. ${said || 'It gave no reason.'} Until this succeeds nothing writes a work plan, so the plan stays empty.`,
    command: COMMANDS.install, arguments: [] });
  /* The row for a step that failed with `err`: with no codex program to start, that is the step that failed. */
  const failedAt = (step, err) => (err && err.code === NO_CODEX ? notInstalled(FIND_STEP, FIND_WHERE) : notInstalled(step, reasonOf(err)));
  const noPython = () => pythonOffer.notice(runtime.pythons(storage), { download: COMMANDS.download, install: COMMANDS.install, without: WITHOUT_PYTHON });

  async function locate() {
    try { python = (await find(undefined, runtime.pythons(storage))) || null; } catch (e) { say(`looking for Python failed: ${msgOf(e)}`); python = null; }
    say(python ? `Python ${python.executable} (${python.version})` : 'no Python found');
  }

  /* python.org's build into the shared folder, one download at a time in this window; resolves to null when it failed,
     which is said. */
  const getPython = pythonOffer.single(async () => {
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Downloading Python ${runtime.VERSION} from python.org` },
      () => download(undefined, { userAgent: brand.packageName }));
    say(`python download: ${r.said}`);
    if (!r.ok) { ask('error', `Downloading Python failed. ${r.said}`); return null; }
    return r;
  });

  /* Runs fn() after the sessions before it. */
  function queued(fn) {
    const task = queue.then(() => (disposed ? null : fn()));
    queue = task.catch(() => {});
    return task;
  }
  /* Runs fn(engine) in a session of its own, after the ones before it. */
  const run = (fn) => queued(() => opener(fn));
  /* fn for a session that can change what Codex holds: once it has run, the findings kept from passes are dropped. */
  const changing = (fn) => async (e) => { try { return await fn(e); } finally { store.drop(); } };

  const configStat = () => {
    if (!codexHome) return null;
    try { const st = fs.statSync(path.join(codexHome, 'config.toml')); return `${st.mtimeMs}:${st.size}`; } catch (_) { return 'none'; }
  };

  /* Takes in what a look found, `ids` and `loaded` as for othersDetail(). */
  function besides(ids, loaded) {
    others = Array.isArray(ids) ? ids.slice() : [];
    oursLoaded = loaded !== false;
    problems.others = others.length ? othersNotice(others, oursLoaded) : null;
    if (others.length) sayOnce(`Codex loads ${others.join(', ')}${oursLoaded ? ' beside this copy' : ', and not this copy'}`);
  }

  /* Whether this window has told the engine its token mode as a choice (followMode). */
  let choseMode = false;
  const editorId = () => String((vscode.env && vscode.env.machineId) || '') || 'unknown-editor';
  /* Resolves to the engine's answer: 'unloaded', 'loaded', 'left', 'held' (another editor's later choice, or a newer
     build, decides) or 'failed'. `picked` for a change of the mode and the Install command; the window's first call
     tells the mode as found (chosen). */
  async function followMode(e, { picked = false } = {}) {
    try {
      const r = await e.pluginTokenMode({ unload: interfaceMode(), python, client: editorId(), mode: tokenMode.modeNow(vscode), chosen: !choseMode, picked });
      if (r !== 'failed') choseMode = true;
      if (r === 'held') sayOnce('whether Codex loads the plugin follows a token mode chosen later in another editor, or by a newer build of Agent Tower, so this window leaves it');
      else if (r !== 'left') say(`the token mode is ${tokenMode.labelOf(tokenMode.modeNow(vscode))}: ${typeof r === 'string' ? r : JSON.stringify(r)}`);
      if (r === 'failed') faults++;
      if (r === 'unloaded' || r === 'loaded') besides(others, r === 'loaded');
      return r;
    } catch (err) { fault(`following the token mode failed: ${msgOf(err)}`); return 'failed'; }
  }

  async function writeSettingsIn(e) {
    if (!writable()) return false;
    try {
      const wrote = await e.writePluginSettings({ settings: settings(), marker: storage });
      if (wrote) say(`settings: ${JSON.stringify(settings())}`);
      return !!wrote;
    } catch (err) { fault(`writing the settings failed: ${msgOf(err)}`); return false; }
  }
  async function writeZoneIn(e, z) {
    if (!z || !writable()) return false;
    try { return !!(await e.writePluginTimeZone({ zone: z })); } catch (err) { fault(`writing the time zone failed: ${msgOf(err)}`); return false; }
  }

  /* The row for the hooks waiting for trust: while the window leaves an older build's copy in place it says nothing,
     since it installs its own again later and asks about that copy's hooks then. */
  const trustRow = () => (!review.length ? null : trustable ? NOT_TRUSTED : backOff && Date.now() < backOff.until ? null : NOT_OURS);
  async function listHooks(e) {
    try {
      const st = await e.pluginHooks({ cwds: cwds() });
      review = st && Array.isArray(st.review) ? st.review : [];
      listedTotal = st && Number.isInteger(st.total) ? st.total : null;
      trustable = !st || st.ours !== false;
    } catch (err) { fault(`listing the hooks failed: ${msgOf(err)}`); review = []; listedTotal = null; trustable = true; }
    listed = true;
    problems.trust = trustRow();
  }
  /* The hooks listed after the window itself installed or loaded the plugin: with none waiting for trust, the status
     bar says so. */
  async function listFresh(e) {
    await listHooks(e);
    const was = fresh;
    fresh = false;
    if (was && !review.length) flashTrusted();
  }
  /* The hooks listed for the trust dialog, with the Codex home they are in, which the trust is checked against. */
  async function listIn(e) {
    try {
      const st = await e.pluginStatus({ python });
      if (st && st.home) codexHome = st.home;
      pluginsOff = !!(st && st.pluginsOff);
    } catch (err) { say(`reading Codex's home failed: ${msgOf(err)}`); }
    await listHooks(e);
  }

  /* The plans pluginStatus or installPlugin brought into the plan directory from where no registration points
     (src/engines/codex/plugin.js takeLeftPlans), for the log. */
  function sayTaken(r) {
    if (!r) return;
    for (const m of Array.isArray(r.moved) ? r.moved : []) say(`moved the plans of ${m.id} into this copy's plan directory (${(m.copied || []).length} conversation(s))`);
    if (r.took) say(`took ${r.took.files} file(s) of ${(r.took.conversations || []).length} conversation(s) from the plan copies ${(r.took.copies || []).join(', ')}`);
    if (r.takeError) fault(r.takeError);
  }

  /*
   * Whether this pass leaves Codex's copy to an older build, judging from what pluginStatus said (`st`). A copy staged
   * by this build or a newer one counts as held (heldAt). If this window has held a copy since its last wait began and
   * now finds one that is not its own, staged by an older build or with no note, that build put it back: the window
   * waits (BACK_OFF_MS), and a pass then installs its copy again. If no held copy came before it, as at a window's
   * first pass, the copy is replaced at once: the build that staged it may no longer be running anywhere.
   */
  function leftToOlder(st) {
    const t = Date.now();
    const by = st && st.stagedBy;
    if (by && !newerBuild(build, by)) { heldAt = t; return false; }
    if (st && st.installed && st.installed.current) return false;
    if (backOff && t < backOff.until) { leftAlone = true; return true; }
    if (!heldAt || (backOff && heldAt <= backOff.at)) return false;
    const last = backOffMs.length - 1;
    const round = backOff && t - heldAt < backOffMs[last] ? Math.min(backOff.round + 1, last) : 0;
    const wait = backOffMs[round];
    if (backOff) clearTimeout(backOff.timer);
    const timer = setTimeout(() => { if (!disposed) sync(); }, wait);
    if (timer.unref) timer.unref();
    backOff = { round, at: t, until: t + wait, timer };
    leftAlone = true;
    say(`an older build of Agent Tower${by ? ` (${by.version})` : ''} put its copy of the plugin back ${Math.round((t - heldAt) / 1000)} s after this window `
      + `last found its own build's copy, or a newer one's, in place; that copy is left there until ${new Date(t + wait).toISOString()} rather than replaced at once, which that build would undo within seconds`);
    if (!toldOlder) {
      toldOlder = true;
      let versions = [];
      try { versions = (olderBuilds() || []).filter((v) => typeof v === 'string' && v); } catch (_) { versions = []; }
      ask('warning', olderNotice(versions));
    }
    return true;
  }
  /* `placed`: Codex's cache held no copy of it, and the install put the copy in as that build staged it. */
  const tellNewer = (n, tie = false, placed = false) => {
    const k = JSON.stringify([n, tie, placed]);
    if (k === toldNewer) return;
    toldNewer = k;
    /* With its package's build id where its record has one (plugin.js stagedBy). */
    const which = `${n.version || 'no version'}${n.installed ? `, installed ${new Date(n.installed).toISOString()}` : ', no install time'}${n.id ? `, build ${n.id}` : ''}`;
    const into = placed ? '; Codex held no copy of it, so it was installed into Codex as that build staged it' : '';
    say(tie ? `the copy another build of Agent Tower installed (${which}) is left in place: the two builds cannot be put in order, and the window that staged it is still running${into}`
      : `the copy a newer build of Agent Tower installed (${which}) is left in place${into}`);
  };

  /* What a window does for the plugin. `load` goes to installPlugin; true is the Install command's, which installs
     whatever the work plan settings say. */
  async function keep(e, { load = 'keep' } = {}) {
    keptOnce = true;
    let st;
    try { st = await e.pluginStatus({ python }); } catch (err) { problems.install = failedAt(READ_STEP, err); return; }
    if (disposed) return;
    sayTaken(st);
    if (st && st.home) codexHome = st.home;
    if (st && Array.isArray(st.others) && st.others.length) st = await codexStrays.settle(e, st, { vscode, python, say, failed: () => { faults++; } });
    besides(st && st.others, !!st && st.load === 'loaded');
    heldOff = false;
    if (load !== true && !workPlanRuns()) {
      const versions = st && st.installed && st.installed.versions;
      heldOff = !Array.isArray(versions) || !versions.length;
      problems.install = null;
      problems.python = null;
      problems.trust = null;
      review = [];
      sayOnce(`the work plan does not run (${tokenMode.labelOf(tokenMode.modeNow(vscode))}), so the plugin is not installed and its hooks are not offered for trust`);
      for (const step of [(en) => followMode(en, { picked: load === true }), writeSettingsIn, (en) => writeZoneIn(en, zone())]) {
        if (disposed) return;
        await step(e);
      }
      return;
    }
    if (load !== true && leftToOlder(st)) problems.install = null;
    else if (load === true || !st.installed || !st.installed.current) {
      try {
        const r = await e.installPlugin({ load, python });
        if (r && r.skipped) throw new Error(r.skipped);
        if (r && (r.newer || r.tied)) {
          tellNewer(r.newer || r.tied, !r.newer, !!r.placed);
          if (r.placed && load !== true) fresh = true;
        } else {
          heldAt = Date.now();
          say(`installed the plugin ${(r && r.version) || ''} (${(r && r.python) || ''}, ${r && r.loaded ? 'loaded' : 'not loaded'})`);
          if (load !== true) fresh = true;
        }
        besides(others, !!(r && r.loaded));
        sayTaken(r);
        problems.install = null;
      } catch (err) { problems.install = failedAt(INSTALL_STEP, err); say(`installing the plugin failed: ${msgOf(err)}`); }
    } else problems.install = null;
    problems.python = python ? null : noPython();
    for (const step of [(en) => followMode(en, { picked: load === true }), listFresh, writeSettingsIn, (en) => writeZoneIn(en, zone())]) {
      if (disposed) return;
      await step(e);
    }
  }

  /* What the findings of a pass rest on now (codex-plan-store.js facts), with the Codex home they were read in, or null
     when they cannot be read. The digest of the plugin this extension carries is taken once. */
  let carried = null;
  function factsNow() {
    try {
      const plugin = require('../../../src/engines/codex/plugin');
      const channel = channelFrom(channels);
      const runEnv = { ...env, ...((channel && channel.env) || {}) };
      const launch = launchFor(channel, env, () => codexSettings.extensionPathOf(vscode));
      if (!carried) { const tree = source || plugin.SOURCE; carried = { version: plugin.pluginVersion(tree), digest: plugin.sourceDigest(tree) }; }
      const at = names.codexHomeIn(runEnv);
      const extensions = vscode.extensions && Array.isArray(vscode.extensions.all) ? vscode.extensions.all.map((x) => String(x && x.id).toLowerCase()).sort() : [];
      return { home: at, facts: planStore.facts({ home: at, stage: names.stageDir(home), source: carried, inputs: {
        home: at, program: launch ? [launch.command, planStore.statOf(launch.command)] : '', channel, python, settings: settings(),
        unload: interfaceMode(), runs: workPlanRuns(), zone: String(zone() || ''), cwds: cwds(), machine: pythons.machineName(runEnv),
        platform: process.platform, extensions } }) };
    } catch (err) { say(`what a look at Codex goes by could not be read: ${msgOf(err)}`); return null; }
  }
  const found = () => ({ codexHome, others: others.slice(), loaded: oursLoaded, heldOff, listed, review: review.slice(), trustable });
  const isHook = (h) => !!h && typeof h === 'object' && typeof h.key === 'string' && typeof h.currentHash === 'string';
  /* The state a pass with findings `f` (found(), above) leaves, as keep() leaves it; false for findings not in that form. */
  function takeUp(f) {
    if (!f || typeof f.codexHome !== 'string' || !f.codexHome || !Array.isArray(f.others) || !f.others.every(names.isOtherCopy)
      || !Array.isArray(f.review) || !f.review.every(isHook)) return false;
    keptOnce = true;
    codexHome = f.codexHome;
    besides(f.others, f.loaded !== false);
    problems.install = null;
    heldOff = !!f.heldOff;
    review = heldOff ? [] : f.review.slice();
    trustable = f.trustable !== false;
    if (f.listed) listed = true;
    problems.python = heldOff || python ? null : noPython();
    problems.trust = trustRow();
    shownHooks = hooksKey();
    return true;
  }

  /*
   * Python is looked for on every pass: one may have been installed or removed since the last. Then, when what an
   * earlier pass found is kept and nothing it went by has changed, that is taken up; otherwise Codex is looked at, and
   * what is found kept when no step failed and nothing it goes by changed while it was looked at.
   */
  /* The copies of the plugin that the extensions Agent Tower replaces installed are left in Codex's cache;
     plugin-strays.js dropOldCaches removes their cache folders once no codex program can still run those copies,
     reading the text of config.toml in CODEX_HOME `at`, so that this works even when nothing here starts Codex. The
     plugin's Python files are kept in what is staged for that CODEX_HOME until no codex program that may still run them
     is left (plugin-python.js lookAtOldPython), looked at the same way. Both run on every pass, and on every tick, since
     a codex program started earlier may end only after a pass. */
  function lookAtOldCaches(at) {
    if (!at) return;
    require('../../../src/engines/codex/plugin-strays').dropOldCaches(at, null, { starts: cacheStarts }).catch(() => { /* again on the next look */ });
    require('../../../src/engines/codex/plugin-python').lookAtOldPython(at, { starts: cacheStarts }).catch(() => { /* again on the next look */ });
  }

  async function pass() {
    await locate();
    if (disposed) return;
    const before = factsNow();
    if (before && before.home) lookAtOldCaches(before.home);
    if (before) {
      const kept = store.find(before.facts);
      if (kept.found && takeUp(kept.found)) {
        say(`nothing the look at Codex of ${new Date(kept.at).toISOString()} went by has changed, so what it found stands and Codex is not started`);
        return;
      }
      say(`looking at Codex: ${kept.why || 'the kept findings are not in a form this build reads'}`);
    }
    faults = 0;
    leftAlone = false;
    await opener((e) => keep(e));
    if (disposed || !before || faults || problems.install || !codexHome || leftAlone) return;
    const after = factsNow();
    if (after && JSON.stringify(after.facts) === JSON.stringify(before.facts) && require('../../../src/engines/codex/plugin').samePath(codexHome, after.home)) {
      const not = store.keep(after.facts, found());
      say(not ? `what it found is not kept: ${not}` : 'what it found is kept for the next window load');
    } else say('what the look goes by changed while Codex was looked at, so what it found is not kept');
  }

  /* One pass; a pass already waiting or running is joined rather than run twice. */
  function sync() {
    if (disposed) return Promise.resolve(null);
    if (!trusted()) { note(); return Promise.resolve(null); }
    if (running) return running;
    running = queued(pass)
      .catch((err) => { say(msgOf(err)); return null; })
      .finally(() => { running = null; passEnd = configStat(); fresh = false; note(); if (started) watchConfig(); });
    return running;
  }

  const askSig = (list) => `${codexHome}\u0001${list.map((h) => `${h.key}\u0000${h.currentHash}`).sort().join('\n')}`;
  function sinceWords(list) {
    const n = list.length, mod = list.filter((h) => h.trustStatus === 'modified').length;
    return !mod ? '' : n === 1 ? ': it has changed since you last trusted it'
      : mod === n ? `: all ${n} have changed since you last trusted them`
        : `: ${mod} ${mod === 1 ? 'has' : 'have'} changed since you last trusted ${mod === 1 ? 'it' : 'them'}, and ${n - mod} `
          + `${n - mod === 1 ? 'is' : 'are'} not trusted yet`;
  }
  /* How many hooks `list` holds and why they wait, as the trust dialog says it. */
  function needWords(list) {
    const n = list.length;
    return `${n === 1 ? 'One work plan hook needs' : `${n} work plan hooks need`} your trust${sinceWords(list)}.`;
  }
  let shownAsk = 'null';
  function trustAsk() {
    if (!askList) return null;
    const n = askList.length;
    return { title: ASK_TITLE, detail: `Codex skips ${n === 1 ? 'one work plan hook' : `${n} work plan hooks`} until you trust ${n === 1 ? 'it' : 'them'}`
      + `${sinceWords(askList)}. Trusted hooks run outside its sandbox, from your next message.`, busy: askBusy };
  }
  const paintAsk = () => {
    const a = JSON.stringify(trustAsk());
    if (a === shownAsk || disposed) return;
    shownAsk = a;
    askChanged.fire(trustAsk());
  };
  /* Updates the pages' ask after any change to the hooks waiting for trust: it closes when none is left, or in
     Restricted Mode. Not while Trust them is being saved: that write reports its own result. */
  function followAsk() {
    if (askList && !askBusy) {
      if (!review.length || !writable() || !trustable) askList = null;
      else if (askSig(review) !== askSig(askList)) askList = declined.has(askSig(review)) ? null : review.slice();
    }
    paintAsk();
  }
  function raiseAsk() {
    if (disposed || !writable() || !review.length || !trustable || askList || declined.has(askSig(review))) return;
    askList = review.slice();
    say(`asking on the Codex pages to trust ${askList.length} hook(s)`);
    paintAsk();
  }

  /*
   * Before each message the window sends a Codex conversation (codex-turn-gate.js), which starts a turn, the first
   * moment Codex would run the hooks: the pages ask to trust the ones waiting for it, and the message goes on without
   * waiting for the answer, Codex running the turn without them. Until a pass has listed the hooks, the message first
   * waits up to PASS_WAIT_MS for a pass under way, so that the turn runs the plugin it installs.
   */
  async function beforeTurn() {
    if (disposed || !trusted()) return;
    if (running && !listed) {
      let timer = null;
      countCheck(1);
      try {
        await Promise.race([running.catch(() => null), new Promise((r) => { timer = setTimeout(r, PASS_WAIT_MS); })]);
      } finally { clearTimeout(timer); countCheck(-1); }
    }
    raiseAsk();
  }

  /*
   * The answer to the pages' ask, `pick` one of PICKS: Show the hooks lists them in "Work plan hooks" and leaves the
   * ask up; Not now puts it away for that list in this window, the row above the plan and Review hooks still offering
   * the trust; Trust them has the engine write each hook's trusted_hash as Codex's own Trust does, for exactly the
   * hooks the ask named. When those, or Codex's home, changed meanwhile, nothing is written and the ask names the new
   * list instead, for the user to answer again. For Trust them it resolves to whether the hooks ended up trusted.
   */
  async function answerTrustAsk(pick) {
    if (disposed || !askList || askBusy || !PICKS.includes(pick)) return false;
    const list = askList;
    if (pick === 'show') { await showHooks(list).catch((err) => say(`showing the hooks failed: ${msgOf(err)}`)); return false; }
    if (pick === 'later') { declined.add(askSig(list)); askList = null; say('the trust ask on the Codex pages was dismissed'); paintAsk(); return false; }
    if (!writable()) return false;
    const home = codexHome;
    const shown = list.map((h) => ({ key: h.key, currentHash: h.currentHash }));
    askBusy = true;
    paintAsk();
    let r = null;
    let failed = null;
    try {
      r = await run(changing(async (e) => {
        const st = await e.pluginStatus({ python });
        if (home && st && st.home && st.home !== home) { codexHome = st.home; await listHooks(e); return { moved: st.home }; }
        return e.trustPluginHooks({ cwds: cwds(), shown });
      }));
    } catch (err) { failed = err; }
    askBusy = false;
    if (failed) {
      ask('error', `Could not trust the work plan hooks: ${msgOf(failed)}`);
      note();
      return false;
    }
    if (r && r.notOurs) {
      say('Codex holds another build\'s copy of the plugin, so its hooks were not trusted');
      trustable = false;
      review = Array.isArray(r.review) ? r.review : [];
      problems.trust = trustRow();
      askList = null;
      note();
      return false;
    }
    if (r && r.moved) say('the Codex home changed while the pages asked to trust the hooks; asking again about the new home\'s hooks');
    else if (r && r.changed) {
      say('the hooks waiting for trust changed');
      review = Array.isArray(r.review) ? r.review : [];
      problems.trust = review.length ? NOT_TRUSTED : null;
    }
    if ((r && (r.moved || r.changed)) && review.length) {
      askList = review.slice();
      note();
      return false;
    }
    if (!(r && (r.moved || r.changed))) say(`trusted ${(r && r.trusted) || 0} hooks`);
    review = [];
    problems.trust = null;
    askList = null;
    note();
    flashTrusted();
    trustedNow();
    return true;
  }

  let hooksText = '';
  const hooksChanged = new vscode.EventEmitter();
  subs.push(hooksChanged);
  if (typeof vscode.workspace.registerTextDocumentContentProvider === 'function') {
    subs.push(vscode.workspace.registerTextDocumentContentProvider(HOOKS_SCHEME, { onDidChange: hooksChanged.event, provideTextDocumentContent: () => hooksText }));
  }
  async function showHooks(list) {
    const what = (h) => (h.trustStatus === 'modified' ? 'changed since you last trusted it' : 'not trusted yet');
    hooksText = [`Codex is asking you to trust these hooks from the work plan plugin installed in ${codexHome || 'Codex'}:`, '',
      ...list.map((h) => `${h.eventName} (${what(h)}): ${h.command}`),
      ...(list.some((h) => /run-event\.py/.test(String(h.command || ''))) ? ['', RUN_EVENT_NOTE] : []),
      '', 'You can also trust them in Codex: Settings > Hooks.', ''].join('\n');
    const uri = vscode.Uri.from({ scheme: HOOKS_SCHEME, path: `/${HOOKS_TITLE}` });
    hooksChanged.fire(uri);
    if (typeof vscode.workspace.openTextDocument !== 'function' || typeof vscode.window.showTextDocument !== 'function') return;
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: true });
  }

  /*
   * Codex runs the plugin's hooks only once they are trusted, and asks again whenever the plugin's files change. The
   * user decides: this names how many wait in a dialog and writes the trust (answerTrustAsk). For the commands only,
   * which the user runs, the Trust command sets `command` (it lists the hooks first) and the Install command sets
   * `installed`.
   */
  async function trustFlow({ command = false, installed = false, list = null } = {}) {
    const question = (text, ...rest) => ask('warning', text, ...rest);
    let hooks = list;
    for (let round = 0; round < TRUST_ROUNDS; round++) {
      if (!hooks) {
        await run((e) => listIn(e));
        hooks = review;
      }
      const home = codexHome;
      note();
      if (!hooks.length) {
        if (command) tell(pluginsOff ? PLUGINS_OFF : listedTotal === 0 ? NO_HOOKS : ALL_TRUSTED);
        else if (installed) tell(INSTALLED_NOTE);
        trustedNow();
        return true;
      }
      if (!trustable) { tell(NOT_OURS_SAY); return false; }
      const n = hooks.length;
      const detail = `${needWords(hooks)} Codex runs trusted hooks outside its sandbox. Choose "${SHOW}" to review `
        + `${n === 1 ? 'the hook\'s command' : 'the hooks\' commands'}.`;
      let pick = await question(QUESTION, { modal: true, detail }, GO, SHOW, SETTINGS);
      if (pick === SHOW) {
        await showHooks(hooks).catch((err) => say(`showing the hooks failed: ${msgOf(err)}`));
        pick = await question(`Trust the ${n === 1 ? 'hook' : `${n} hooks`} listed in "${HOOKS_TITLE}"?`, GO, SETTINGS);
      }
      if (pick === SETTINGS) Promise.resolve(vscode.commands.executeCommand(`${brand.prefix}.openCodexSettings`)).catch((err) => say(`opening Codex Settings failed: ${msgOf(err)}`));
      if (pick !== GO) { problems.trust = NOT_TRUSTED; note(); return false; }
      if (!writable()) return false;
      const shown = hooks.map((h) => ({ key: h.key, currentHash: h.currentHash }));
      let r;
      try {
        r = await run(changing(async (e) => {
          const st = await e.pluginStatus({ python });
          if (home && st && st.home && st.home !== home) return { moved: st.home };
          return e.trustPluginHooks({ cwds: cwds(), shown });
        }));
      } catch (err) {
        ask('error', `Could not trust the work plan hooks: ${msgOf(err)}`);
        return false;
      }
      if (r && r.notOurs) { trustable = false; review = r.review || []; problems.trust = trustRow(); note(); tell(NOT_OURS_SAY); return false; }
      if (r && r.moved) { say('the Codex home changed while the trust dialog was open; listing the hooks again'); codexHome = r.moved; hooks = null; continue; }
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

  /* Looks at Codex again, whatever the last look found, and installs the plugin and has Codex load it. With no Python,
     where python.org has a build for this machine, it first offers to download one. */
  async function installCommand() {
    if (restricted()) return false;
    await locate();
    if (!python && runtime.build()) {
      const pick = await ask('info', 'Work plans need Python 3, and none was found.', { detail: `Download Python ${runtime.VERSION} from python.org `
        + `(11 MB), saved in ${runtime.home()}? Nothing is installed system-wide.` }, GET_PYTHON, 'Not now');
      if (pick === GET_PYTHON && await getPython()) await locate();
    }
    try { await run(changing((e) => keep(e, { load: true }))); } catch (err) { problems.install = failedAt(INSTALL_STEP, err); }
    note();
    const problem = planNotice();
    if (problem && problem !== NOT_TRUSTED && problem !== NOT_OURS && problem !== problems.others) {
      ask('error', `The work plan plugin is not ready in Codex. ${problem.detail || ''}`.trim());
      return false;
    }
    if (review.length) return trustFlow({ installed: true, list: review });
    tell(INSTALLED_NOTE);
    return true;
  }

  /* The row's download, asked first as the other work plans' Download Python command asks: python.org's build, then
     the plugin installed as the Install command installs it. */
  async function downloadCommand() {
    if (restricted()) return false;
    if (!runtime.build()) {
      tell(`python.org publishes an embeddable Python for Windows only. On this machine, install Python 3 and run `
        + `"${brand.displayName}: Install the Work Plan Plugin into Codex".`);
      return false;
    }
    const pick = await ask('info', `Download Python ${runtime.VERSION} from python.org?`, { modal: true, detail: `11 MB, saved in ${runtime.home()}.` }, 'Download');
    if (pick !== 'Download') return false;
    if (!(await getPython())) return false;
    return installCommand();
  }

  async function stopCommand() {
    if (restricted()) return false;
    try { await run(changing((e) => e.setPluginLoaded({ enabled: false }))); } catch (err) { ask('error', `Codex was not told to stop loading the work plan plugin: ${msgOf(err)}`); return false; }
    review = [];
    problems.trust = null;
    besides(others, false);
    note();
    tell(`Codex will not load the work plan plugin. It stays installed, with its hooks still trusted; run `
      + `"${brand.displayName}: Install the Work Plan Plugin into Codex" to load it again.`);
    return true;
  }

  async function trustCommand() {
    if (restricted()) return false;
    return trustFlow({ command: true });
  }

  function tick() {
    if (!trusted()) { note(); return; }
    lookAtOldCaches(codexHome);
    if (!keptOnce) sync();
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
  /* Codex's config.toml, where it records the copies it loads; watched once Codex has said where it keeps it. The
     watch reports changes against the file as it is at its own first look, which is made a moment after the call and
     later still on a busy machine, so a change between the end of the pass and that look would wait for the ten-minute
     pass. One look a watch interval later compares the file with the end of the pass (passEnd) itself. */
  let watched = '';
  let passEnd = null;
  const onConfig = (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) passSoon(); };
  const watchConfig = () => {
    const f = codexHome ? path.join(codexHome, 'config.toml') : '';
    if (f === watched || disposed) return;
    if (watched) fs.unwatchFile(watched, onConfig);
    watched = f;
    if (!f) return;
    fs.watchFile(f, { interval: watchMs, persistent: false }, onConfig);
    const seen = passEnd;
    const check = setTimeout(() => { if (!disposed && seen !== null && configStat() !== seen) passSoon(); }, watchMs);
    if (check.unref) check.unref();
  };

  async function start() {
    note();
    if (started || !trusted()) return;
    started = true;
    await sync();
    watchConfig();
    timer = setInterval(() => { tick(); watchConfig(); }, everyMs);
    if (timer.unref) timer.unref();
    /* An extension that keeps another copy installed or uninstalled here: the next pass need not wait ten minutes. */
    if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(passSoon));
  }

  subs.push(
    vscode.commands.registerCommand(COMMANDS.install, () => installCommand()),
    vscode.commands.registerCommand(COMMANDS.stop, () => stopCommand()),
    vscode.commands.registerCommand(COMMANDS.trust, () => trustCommand()),
    vscode.commands.registerCommand(COMMANDS.download, () => downloadCommand()),
    /*
     * A change of the token mode: the plugin follows it, fitted to the Python found now when it comes back from
     * Interface features, and once loaded again its hooks are listed, to be asked about before the next turn.
     */
    vscode.workspace.onDidChangeConfiguration((e) => {
      const mode = e.affectsConfiguration(tokenMode.SETTING);
      if (!mode && !tokenMode.affectsSkillSearch(e) && !planOffer.affectsOffer(e) && ![...Object.values(KEYS), REPLY_IMAGES, SCHEDULED].some((k) => e.affectsConfiguration(k))) return;
      if (!writable()) return;
      run(changing(async (en) => {
        let again = false;
        if (mode) {
          if (!interfaceMode()) await locate();
          const r = await followMode(en, { picked: true });
          if (r === 'loaded') { fresh = true; await listFresh(en); } else if (r === 'left' && heldOff && workPlanRuns()) again = true;
        }
        await writeSettingsIn(en);
        return again;
      })).then((again) => { if (again) sync(); }, (err) => say(msgOf(err)))
        .finally(() => { fresh = false; note(); });
    }),
    tokenMode.warnOutsideCustom(vscode, OWN_SWITCHES, { log }),
  );
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { start(); }));

  return {
    start,
    sync,
    beforeTurn,
    /* What the Codex pages ask about the hooks waiting for trust, or null (the header above); each change fires
       onDidChangeTrustAsk with the new value. */
    trustAsk,
    onDidChangeTrustAsk: askChanged.event,
    answerTrustAsk,
    /* Whether beforeTurn waits for a pass that had not listed the hooks when it was called, until that pass ends or for
       PASS_WAIT_MS; onDidChangeChecking fires with the new value. */
    checking: () => checks > 0,
    onDidChangeChecking: checkingChanged.event,
    /* Fires when the hooks waiting for trust are not those last listed (the header above). */
    onDidChangeHooks: hooksListed.event,
    /* The reader's zone for the time-zone hook, unless another copy of the plugin holds this one back. */
    writeZone: (z) => (z && writable() ? run((e) => writeZoneIn(e, z)).catch(() => false) : Promise.resolve(false)),
    settings,
    planNotice,
    plansFrom,
    onDidChangePlansFrom: fromChanged.event,
    /* Show Status's lines about the work plan in Codex as this window has it (src/engine-status.js): who looks after the
       plugin, what is to be fixed first (the row above the plan), the Python for its hooks, and `planDir`, the folder of
       the plans, or the other copy's that they are read from. Python is looked for again each time. */
    async statusLines({ planDir = '' } = {}) {
      await locate();
      const held = !trusted() ? '; Restricted Mode: nothing is written' : '';
      const n = planNotice();
      const from = plansFrom();
      const tried = runtime.pythons(storage).map((l) => l.join(' ')).join(', ');
      const py = python ? `${python.version} as ${python.launcher.join(' ')} (${python.executable})`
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
        const q = queue, r = running;
        await Promise.all([q, r]);
        await new Promise((res) => setImmediate(res));
        if (q === queue && running === null) return;
      }
    },
    dispose() {
      disposed = true;
      if (timer) clearInterval(timer);
      if (soon) clearTimeout(soon);
      if (backOff) clearTimeout(backOff.timer);
      if (watched) fs.unwatchFile(watched, onConfig);
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createCodexWorkPlan, localOpener, codexProgram, dataDirOf, olderInstalled, olderNotice, KEYS, OWN_SWITCHES, COMMANDS, CONTEXT, EVERY_MS, SOON_MS, WATCH_MS, BACK_OFF_MS, QUESTION, ASK_TITLE, PICKS,
  ALL_TRUSTED, PLUGINS_OFF, NO_HOOKS };
