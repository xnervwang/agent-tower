// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine (src/engines/contract.js): Codex's own `codex app-server`, driven as Codex's VS Code extension
 * drives it. One app-server runs for each channel, and the conversations the window opens on that channel are loaded
 * in it; it is started by the first request that needs it, and again after it exits, or once the window's channels
 * change how its channel starts Codex (channelsChanged), when the one before takes no new turn. Codex keeps its harness:
 * AGENTS.md, skills, hooks and plugins load from its CODEX_HOME as in its own panel.
 *
 * A conversation another process has loaded (Codex's panel, the terminal interface, `codex exec`) holds Codex's writer
 * lock, and only that process can drive it; session() refuses it with an `elsewhere` error
 * (src/engines/codex/holders.js), and onDidChangeSessions listeners get { sessionId, released: true } once it is let go
 * (src/engines/codex/elsewhere.js). One whose holder is letting it go, as the app-server of this window before a
 * reload is, opens once the lock is free.
 *
 * Codex writes a conversation down with its first turn, so one started here and never sent a message is gone once its
 * app-server stops, unless it moved to another channel, which writes it down to resume it there. Such a conversation is
 * kept in the engine's own folder (src/engines/unsent-ids.js): its tab,
 * restored after a reload, is still this engine's, and session() refuses it with a `notKept` error that says so, for
 * the chat pages to start a new one in its place. It is not looked for in other processes: the
 * window's app-server before the reload may hold it for a moment yet, and nothing can drive it again anyway. One
 * started with no folder open has no thread at all and opens again as it was (src/engines/codex/no-folder.js).
 *
 * A conversation made for a page that waits for its first message (createSession opts.standby), as the chat sidebar's
 * empty view has one, starts no thread either: Codex's thread/start takes no id of the client's, and a thread it starts
 * runs the MCP servers of config.toml from then on. It sends nothing (its standsBy()); the window starts a conversation
 * of its own for that message, with what was picked on the page (standby()).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const { startAppServer, adoptAppServer } = require('./app-server');
const { NO_ANSWER } = require('./rpc');
const checkpoint = require('./checkpoint');
const programCheck = require('./program-check');
const { createConversation, MODE_SETTINGS } = require('./conversation');
const { createTitles } = require('./model-title');
const documents = require('./documents');
const { readWhole } = require('./history-read');
const { forkOf, markFork } = require('./forked');
const { sessionInfoOf, historyEvents, userInputOf, secondsToMs } = require('./mapper');
const { named } = require('./items');
const { lockHolders, holderOfThread, isUnder, isHeldError, seesLocks, pidAlive, forWindow, HOST_ENV, HOSTS_DIR } = require('./holders');
const { configFor, windowFor, tidy } = require('./codex-config');
const { commandProcessesAway } = require('./background');
const { EngineError } = require('../contract');
const { launchOf, pick: pickChannel } = require('../channels');
const listFiles = require('./list-files');
const { createUnsentIds } = require('../unsent-ids');
const { createPausedQueues } = require('./paused-queues');
const { createHeldSettings } = require('./held-settings');
const { mergeOnce, profileStorageDirs } = require('../data-dir');
const { createMissingCwd, gone: folderGone } = require('./missing-cwd');
const { notAsked } = require('../../list-wanted');
const { realPath } = require('../../folders');
const noFolder = require('./no-folder');
const { configSettings, readPicks, menuOf } = require('./permission-picks');
const { newChoice } = require('./new-choice');
const FEATURES = require('./features');
const { usageLimitText } = require('./usage-limit');
const { UNSENT_NAME } = require('./first-title');
const { catalog, shown: catalogShown } = require('./model-catalog');
const { withoutGoalTools } = require('./model-offers');
const brand = require('../../../chat/src/brand');

/* Of a conversation, what a window reads at once through the conversation host, and the calls of its own (besides
   the parts' methods) a window may make there. */
const REMOTE_FIELDS = Object.freeze(['runsNow', 'runsUnasked', 'policy', 'backgroundWork', 'goal', 'wakeup', 'parent', 'readOnly', 'queued', 'sendBlocked', 'standsBy', 'holdsFirstMessage', 'resumable', 'memories']);
const REMOTE_CALLS = Object.freeze(['stopBackground', 'stopAllBackground', 'implementPlan', 'unqueue', 'editQueued', 'steerQueued', 'reorderQueued', 'resumeQueue', 'clearQueue', 'editMessage',
  'resumeInterrupted', 'resumeTurn', 'setMemories', 'setMemoryMode', 'dismissNudge', 'retrySafetyBuffered', 'stopSubagents', 'listModels']);
/* Of the engine's parts' methods, the ones a window does not call through the host: answered at once from what the
   window keeps (Account & usage), told by the host's meta (canTemporary), or used only inside the engine. */
const LOCAL_ONLY = Object.freeze(['accountInfo', 'onDidChangeAccountInfo', 'canTemporary', 'wakeupMessage', 'checkWakeups']);
/* A conversation's calls the conversation host makes itself, which no window reaches through it. */
const CONV_HOST_ONLY = Object.freeze(['setShown']);
/* The engine's own methods a window calls through the conversation host besides the router's: readHistory(), which a
   tab whose conversation another process holds draws from. */
const OWN_REMOTE_CALLS = Object.freeze(['readHistory']);

const ID = 'codex';
const LABEL = 'Codex';
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The source kinds of sub-agents' conversations. */
const SUBAGENT_SOURCES = Object.freeze(['subAgent', 'subAgentReview', 'subAgentCompact', 'subAgentThreadSpawn', 'subAgentOther']);
const RESUME_RETRY_MS = 2000;
/* After thread/unsubscribe, an app-server that keeps running can hold the conversation's lock for about a minute. */
const MOVE_WAIT_MS = 75000;
/* How long opening a conversation waits for a lock no live process holds, such as the one the app-server of the
   window before a reload leaves for a few seconds while it exits. */
const OPEN_WAIT_MS = 20000;
/* How long opening a conversation waits for a holder that is letting it go (holders.js LEAVING): Codex keeps the lock
   about a minute after another window closes the conversation. */
const LEAVING_WAIT_MS = 75000;
/* What the app-server answers to resuming a conversation it has no record of. */
const NO_RECORD = /no rollout found/i;
/* What thread/resume answers for a conversation in Codex's archive, which has to come out of it to open. */
const ARCHIVED = /\bis archived\b/i;
/* What thread/name/set answers for a thread Codex keeps nothing of on disk. */
const NO_METADATA = /does not support metadata updates/i;
/* The warning for conversations Codex would not take out of its archive, whose details the window's log has. */
const unarchiveWarning = (n) => `${n} conversation${n === 1 ? '' : 's'} could not be unarchived; the output "${brand.displayName} Chat" lists them.`;
/* The approval mode picked for a new conversation, kept in the engine's own folder (ownDir, below) for the next one. */
const MODE_FILE = 'codex-mode.json';
/* The memory switches picked for a new conversation, kept beside it for the next one. */
const MEMORY_FILE = 'codex-memories.json';
/* The keys of config.toml that set how Codex asks for approval: with any of them, a new conversation takes them. */
const APPROVAL_KEYS = Object.freeze(['approval_policy', 'sandbox_mode', 'approvals_reviewer', 'default_permissions']);
/* How long a listing waits for the fields a part reads for a row it has not read before (a goal, say); what comes
   later reaches the list with the next onDidChangeSessions. */
const ROW_FIELDS_WAIT_MS = 1500;
/* Every window's session list and the conversation host's own parts ask for the list, often at once and many times a
   second when several windows are open, and each listing is a few thread/list pages plus a read or two per row: listings
   of the same folders asked for while one runs share it, and one that ended less than LIST_REUSE_MS ago is given again
   while the engine has said nothing changed since (onDidChangeSessions). */
const LIST_REUSE_MS = 3000;
/* A window's listing is also given again, for up to QUIET_LIST_MS, while the engine has said nothing changed and what
   the list shows of Codex's own files it comes from (list-files.js) is as it was when the listing ended: their size and
   time, or where those changed, the rows of Codex's databases the list is made of. It then starts no app-server and does
   not count as a use of one, so an app-server no conversation runs on is let go (SERVER_IDLE_MS) while windows keep
   asking. What a listing has the app-server write, as it repairs the record of a conversation it finds on disk, is part
   of what the listing is compared with, so it does not make the next listing read Codex again. */
const QUIET_LIST_MS = 10 * 60 * 1000;
/* The folder the engine keeps its own files in: ctx.dataDir, or ctx.storageDir in the unit checks that give none. */
const ownDir = (ctx) => String((ctx && (ctx.dataDir || ctx.storageDir)) || '');
/* The modification time and size of file `f`, as one string; '' when there is none. */
function stampOf(f) {
  if (!f) return '';
  try { const st = fs.statSync(f); return `${st.mtimeMs}:${st.size}`; } catch (_) { return ''; }
}
/* A channel's app-server is stopped once no conversation of that channel is open and nothing but background reads
   (listSessions with opts.background, the conversation host's own parts, and the engine's own scans) has used it for
   this long: a conversation host no window is attached to then has no program left running for Codex, and can end. */
const SERVER_IDLE_MS = 2 * 60 * 1000;
const LISTINGS_KEPT = 20;
/* How many segments of an app-server's output its runner holds (src/agent-host/runner.js); the default is half this.
   The output holds every conversation of the channel, and a host that takes the app-server on reads it again
   from where the running turn began (adopt()). */
const KEEP_SEGMENTS = 8;

/* The codex program that Codex's VS Code extension ships under bin/<platform>/ in `extensionPath`. */
function bundledCodex(extensionPath, { platform = process.platform, arch = process.arch } = {}) {
  if (!extensionPath) return '';
  const bin = path.join(extensionPath, 'bin');
  let dirs;
  try { dirs = fs.readdirSync(bin); } catch (_) { return ''; }
  const a = { x64: 'x86_64', arm64: 'aarch64' }[arch] || arch;
  const p = { linux: 'linux', darwin: 'macos', win32: 'windows' }[platform] || platform;
  const exe = platform === 'win32' ? 'codex.exe' : 'codex';
  const want = dirs.find((d) => d.startsWith(p) && d.includes(a)) || dirs.find((d) => d.startsWith(p));
  const file = want ? path.join(bin, want, exe) : '';
  return file && fs.existsSync(file) ? file : '';
}

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };

/* The line of npm's .cmd launcher (cmd-shim) that runs the package's program, `"%dp0%\<path from the launcher's
   folder>" %*`, as npm's read-cmd-shim finds it; chat/src/opencode/server.js reads OpenCode's the same way. */
const CMD_SHIM_TARGET = /"%(?:~dp0|dp0%)\\([^"]+?)"\s+%[*]/;
/* The target triple of the codex.exe in npm's @openai/codex for each Windows arch, as its bin/codex.js names them. */
const WINDOWS_TRIPLES = Object.freeze({ x64: 'x86_64-pc-windows-msvc', arm64: 'aarch64-pc-windows-msvc' });

/*
 * The codex.exe that the .cmd launcher `file` runs, or '' when it runs none that is there. Node starts a .cmd only
 * through cmd.exe (CVE-2024-27980: EINVAL without the shell option), and neither this engine nor the conversation
 * host's runner starts a shell, so the program behind the launcher is started instead. npm's codex.cmd runs
 * @openai/codex's bin/codex.js, which runs vendor/<target triple>/bin/codex.exe of the platform's package
 * (@openai/codex-win32-x64), found as Node resolves that package from the script's real folder, else of its own
 * vendor folder; this looks in the same places. A launcher that names a codex.exe itself gives that.
 *   arch, readFile, exists(file), realpath(dir)   for the checks
 */
function cmdTarget(file, { arch = process.arch, readFile = fs.readFileSync, exists = isFile, realpath = fs.realpathSync } = {}) {
  let text;
  try { text = String(readFile(file)); } catch (_) { return ''; }
  const m = CMD_SHIM_TARGET.exec(text);
  if (!m) return '';
  const target = path.join(path.dirname(file), ...m[1].split('\\'));
  if (/\.exe$/i.test(target)) return /^codex\.exe$/i.test(path.basename(target)) && exists(target) ? target : '';
  const triple = WINDOWS_TRIPLES[arch];
  if (!triple || path.basename(target).toLowerCase() !== 'codex.js' || path.basename(path.dirname(target)).toLowerCase() !== 'bin') return '';
  let root = path.dirname(path.dirname(target));
  try { root = realpath(root); } catch (_) { /* as written */ }
  const exe = (pkg) => path.join(pkg, 'vendor', triple, 'bin', 'codex.exe');
  for (let dir = path.join(root, 'bin'); ; dir = path.dirname(dir)) {
    if (path.basename(dir).toLowerCase() !== 'node_modules') {
      const f = exe(path.join(dir, 'node_modules', '@openai', `codex-win32-${arch}`));
      if (exists(f)) return f;
    }
    if (path.dirname(dir) === dir) break;
  }
  return exists(exe(root)) ? exe(root) : '';
}

/*
 * The first codex on PATH that can be started without a shell: on Windows codex.exe, or the codex.exe behind a
 * codex.cmd (cmdTarget). `skipped` gets each launcher passed over because it runs no codex.exe that is there.
 */
function onPath(env = process.env, platform = process.platform, { arch = process.arch, skipped = [], ...seams } = {}) {
  const names = platform === 'win32' ? ['codex.exe', 'codex.cmd'] : ['codex'];
  const exists = seams.exists || isFile;
  for (const raw of String(env.PATH || env.Path || '').split(path.delimiter)) {
    const dir = raw.replace(/^"(.*)"$/, '$1');
    for (const n of names) {
      const f = dir && path.join(dir, n);
      if (!f || !exists(f)) continue;
      if (!/\.cmd$/i.test(n)) return f;
      const exe = cmdTarget(f, { arch, exists, ...seams });
      if (exe) return exe;
      skipped.push(f);
    }
  }
  return '';
}

/* The folder of the newest Codex extension installed for VS Code, VS Code Insiders or Cursor. */
function codexExtension(home = os.homedir()) {
  const roots = ['.vscode-server', '.vscode', '.vscode-insiders', '.vscode-server-insiders', '.cursor', '.cursor-server']
    .map((d) => path.join(home, d, 'extensions'));
  const compare = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    return 0;
  };
  let best = '';
  let bestVersion = [];
  for (const root of roots) {
    let names;
    try { names = fs.readdirSync(root); } catch (_) { continue; }
    for (const n of names) {
      const m = /^openai\.chatgpt-(\d+(?:\.\d+)*)/.exec(n);
      if (!m) continue;
      const v = m[1].split('.').map(Number);
      if (!best || compare(v, bestVersion) > 0) { best = path.join(root, n); bestVersion = v; }
    }
  }
  return best;
}

/*
 * The places Codex's installers put the program, for a VS Code started before one of them put it on PATH, as one
 * installed from its terminal is: the folder of OpenAI's install script (CODEX_INSTALL_DIR, else ~/.local/bin; on
 * Windows CODEX_INSTALL_DIR, else %LOCALAPPDATA%\Programs\OpenAI\Codex\bin), npm's global folder (the prefix the user
 * set, ~/.npm-global, on Windows %APPDATA%\npm, whose codex.cmd stands for the codex.exe it runs), Homebrew's
 * /opt/homebrew/bin and /usr/local/bin.
 */
function installedPrograms({ env = process.env, platform = process.platform, home = os.homedir(), read } = {}) {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const { npmPrefix } = require('../claude/launch');
  const prefix = npmPrefix({ env, home, read });
  if (platform === 'win32') {
    const p = path.win32;
    const local = text(env.LOCALAPPDATA) || p.join(home, 'AppData', 'Local');
    const appData = text(env.APPDATA) || p.join(home, 'AppData', 'Roaming');
    return [
      p.join(text(env.CODEX_INSTALL_DIR) || p.join(local, 'Programs', 'OpenAI', 'Codex', 'bin'), 'codex.exe'),
      ...(prefix ? [p.join(prefix, 'codex.cmd')] : []),
      p.join(appData, 'npm', 'codex.cmd'),
    ];
  }
  const p = path.posix;
  return [
    p.join(text(env.CODEX_INSTALL_DIR) || p.join(home, '.local', 'bin'), 'codex'),
    ...(prefix ? [p.join(prefix, 'bin', 'codex')] : []),
    p.join(home, '.npm-global', 'bin', 'codex'),
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
  ];
}

/* Whether `f` is a file a process can be started from; on Windows any file. `fsx` is fs, for the checks. */
function startable(f, platform, fsx = fs) {
  let st;
  try { st = fsx.statSync(f); } catch (_) { return false; }
  if (!st.isFile()) return false;
  if (platform === 'win32') return true;
  try { fsx.accessSync(f, fs.constants.X_OK); return true; } catch (_) { return false; }
}

/* The names OpenAI's desktop app has had on macOS: ChatGPT.app, and Codex.app before it, which an app installed under
   that name keeps, as Sparkle updates it in place. */
const DESKTOP_APPS = ['ChatGPT.app', 'Codex.app'];
/* The name of each folder the Windows app copies its programs into: 16 lowercase hex digits of their digest. */
const DESKTOP_COPY = /^[0-9a-f]{16}$/;

/*
 * The codex OpenAI's ChatGPT desktop app ships, which it does not put on PATH. On macOS the app's
 * Contents/Resources/codex-cli/bin/codex, the entry point its codex-package.json names, for each of DESKTOP_APPS in
 * /Applications, then ~/Applications. On Windows the app is an MSIX package, whose files under WindowsApps it does not
 * run: it copies codex.exe with the programs it needs beside it to %LOCALAPPDATA%\OpenAI\Codex\bin\<DESKTOP_COPY>\ and
 * runs that copy, making a folder of another name when its codex changes and removing the old one when it can; the
 * newest such folder that holds codex.exe is taken. None elsewhere. Each call looks again.
 *   applications   in place of /Applications, and fsx (fs) for the checks
 */
function desktopPrograms({ env = process.env, platform = process.platform, home = os.homedir(), applications = '/Applications', fsx = fs } = {}) {
  if (platform === 'darwin') {
    const p = path.posix;
    return DESKTOP_APPS.flatMap((app) => [applications, p.join(home, 'Applications')].map((dir) => p.join(dir, app, 'Contents', 'Resources', 'codex-cli', 'bin', 'codex')));
  }
  if (platform !== 'win32') return [];
  const p = path.win32;
  const local = (typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim()) || p.join(home, 'AppData', 'Local');
  const bin = p.join(local, 'OpenAI', 'Codex', 'bin');
  let names;
  try { names = fsx.readdirSync(bin); } catch (_) { return []; }
  let newest = '';
  let at = -Infinity;
  for (const name of names) {
    if (!DESKTOP_COPY.test(name)) continue;
    const dir = p.join(bin, name);
    let st;
    try { st = fsx.statSync(dir); } catch (_) { continue; }
    if (!st.isDirectory() || !startable(p.join(dir, 'codex.exe'), platform, fsx)) continue;
    if (st.mtimeMs > at) { newest = p.join(dir, 'codex.exe'); at = st.mtimeMs; }
  }
  return newest ? [newest] : [];
}

/* The first of desktopPrograms() that can be started, or ''. */
function desktopCodex(o = {}) {
  const platform = o.platform || process.platform;
  return desktopPrograms(o).find((f) => startable(f, platform, o.fsx || fs)) || '';
}

/* The first of installedPrograms() that can be started without a shell: a codex.cmd stands for the codex.exe behind it
   (cmdTarget), and one that runs none is passed over into `skipped`. */
function installedCodex({ env = process.env, platform = process.platform, arch = process.arch, home = os.homedir(), skipped = [], read } = {}) {
  for (const f of installedPrograms({ env, platform, home, read })) {
    if (!startable(f, platform)) continue;
    if (!/\.cmd$/i.test(f)) return f;
    const exe = cmdTarget(f, { arch });
    if (exe) return exe;
    skipped.push(f);
  }
  return '';
}

/*
 * The codex a channel that names none runs: the one Codex's VS Code extension ships, which its panel runs (it runs its
 * chatgpt.cliExecutable setting when that is set, as a channel here runs the program it names, and never one on PATH),
 * else the first codex on PATH (onPath, which fills `skipped`), else one where Codex's installers put it
 * (installedCodex), else the one OpenAI's ChatGPT desktop app ships (desktopCodex): a codex the user installed for the
 * terminal is the one a terminal there runs, and comes before one an app brought along. Each is looked for at each
 * call, so a codex installed meanwhile, or a new copy the desktop app made, is found without a reload. The engine's
 * program() and the window's work plan pass (chat/src/host/codex-work-plan.js) both pick it here, so the plugin is
 * installed by the program the conversations run. `extension` is the folder VS Code reports for Codex's extension
 * (ctx.codexSettings().extensionPath): VS Code started with --extensions-dir keeps its extensions outside the home
 * folder, where codexExtension() does not look. `applications` and `fsx` go to desktopPrograms(), for the checks.
 */
function defaultProgram({ env = process.env, platform = process.platform, arch = process.arch, home = os.homedir(), skipped = [], extension = '', applications, fsx } = {}) {
  return bundledCodex(extension, { platform, arch }) || bundledCodex(codexExtension(home), { platform, arch }) || onPath(env, platform, { arch, skipped })
    || installedCodex({ env, platform, arch, home, skipped }) || desktopCodex({ env, platform, home, applications, fsx }) || '';
}

/* The folder of Codex's extension the window's VS Code reports, as ctx.codexSettings() gives it, or ''. */
function reportedExtension(ctx) {
  try {
    const set = (ctx && typeof ctx.codexSettings === 'function' && ctx.codexSettings()) || {};
    return typeof set.extensionPath === 'string' ? set.extensionPath : '';
  } catch (_) { return ''; }
}

/* `efforts` holds the reasoning levels the model takes. */
function modelInfoOf(m) {
  const efforts = Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts : [];
  const modalities = Array.isArray(m.inputModalities) ? m.inputModalities : [];
  return {
    id: `${ID}/${m.id}`,
    invokeId: String(m.id),
    name: String(m.displayName || m.id),
    vendor: 'openai',
    providerId: ID,
    contextWindow: 0,
    maxOutputTokens: 0,
    supports: { tools: true, parallelTools: true, images: modalities.includes('image'), documents: false, temperature: false, promptCache: true, reasoning: efforts.length ? 'effort' : 'none' },
    known: false,
    efforts: efforts.map((e) => String(e.reasoningEffort)),
    defaultEffort: String(m.defaultReasoningEffort || ''),
  };
}

/*
 * ctx (src/engines/contract.js): this engine reads log, channels() and env, and codexSettings() when given: the
 * contextWindow setting (src/engines/codex/codex-config.js), applied to each conversation it starts, resumes or forks,
 * and skillsListBudget and disabledSkills, written into Codex's config.toml (skill-settings.js); followUpQueueMode,
 * what a message sent while a turn runs does, and reviewDelivery, where /review runs (conversation.js); and timeZone,
 * the reader's time zone, which each message tells Codex (tellTimeZone is for the work plan plugin's own sentence,
 * plugin.js). In the conversation host also journalMark(id), its mark of its journal of conversation `id`, which each
 * checkpoint keeps (checkpointOf). For tests also spawn, proc (the /proc folder), hostPid (in place of this extension
 * host's pid), home, version, openWaitMs (in place of OPEN_WAIT_MS), leavingWaitMs (in place of LEAVING_WAIT_MS),
 * moveWaitMs (in place of MOVE_WAIT_MS), serverIdleMs (in place of SERVER_IDLE_MS), quietListMs (in place of
 * QUIET_LIST_MS), initTimeoutMs (how long an app-server has to answer initialize: app-server.js), outputSchedule(fn,
 * ms) (in place of setTimeout for the waits after which what a running command printed is passed on, returning a
 * function that calls one off: live-output.js), relaunchLookMs (in place of conversation.js RELAUNCH_LOOK_MS),
 * alive(pid) (whether a process runs, where there is no /proc to read), platform and arch (in place of process.platform
 * and process.arch, for finding the program; platform also for whether /proc is read for commands left running,
 * src/engines/codex/background.js).
 */
function createEngine(ctx = {}) {
  /* The window and the conversation host both name the engine at the start of each line it logs. */
  const log = (line) => { try { if (ctx.log) ctx.log(line); } catch (_) { /* not logged */ } };
  /* What the engine keeps for every window goes into its own folder for the whole machine (ctx.dataDir). What the VS
     Code profiles' storage folders held is brought in once, before anything here reads it (the merge is done when
     mergeOnce returns). earlier-colors.js reads VS Code's own storage beside ctx.storageDir, and an earlier build may
     have downloaded a Python into ctx.storageDir (plugin.js). */
  const dataDir = ownDir(ctx);
  if (ctx.dataDir) mergeOnce({ to: ctx.dataDir, from: profileStorageDirs(ctx.storageDir), log });
  const baseEnv = ctx.env || process.env;
  const hostPid = Number(ctx.hostPid) || process.pid;
  const channelsOf = () => {
    const list = typeof ctx.channels === 'function' ? ctx.channels() : [];
    return Array.isArray(list) && list.length ? list : [{ name: LABEL, program: '', args: [], env: {} }];
  };
  const pick = (name) => pickChannel(channelsOf(), name);
  const version = ctx.version || (() => { try { return require('../../../package.json').version; } catch (_) { return '0'; } })();
  const servers = new Map();
  /* How a channel starts Codex: its program, arguments and variables. An app-server started otherwise than its channel
     now says takes no new turn (channelsChanged). Each absolute path among the program and its arguments is compared
     with its folder resolved (fs.realpathSync), so one folder reached by two paths (through a symbolic link, say) is no
     change; the file name itself is kept, since a toolbox's shims are links to one program that acts on the name it was
     called by. */
  const realFile = (p) => {
    if (typeof p !== 'string' || !p || !path.isAbsolute(p)) return p;
    try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch (_) { return p; }
  };
  const launchKey = (c) => JSON.stringify([realFile(String((c && c.program) || '').trim()), (c && Array.isArray(c.args)) ? c.args.map(realFile) : [], (c && c.env) || {}]);
  /* The entry of servers each handle was started as, kept once it is taken out of `servers`. */
  const entryOf = new WeakMap();
  /* The app-servers that take no new turn, as their channel would now start Codex otherwise or is gone, by handle, with
     their entry: each is stopped once every open conversation loaded in it has let go of it (settleRetired). */
  const retiring = new Map();
  /* The open conversations that have let go of each retiring app-server, while their move to the new one is under way. */
  const leftBy = new WeakMap();
  /* The requests that start a turn on their way to each app-server, by thread: { threadId: count }. */
  const STARTS = new Set(['turn/start', 'thread/compact/start', 'thread/queue/start', 'review/start']);
  const startsBy = new WeakMap();
  const startsOnWay = (s, threadId) => { const m = s && startsBy.get(s); return (m && m.get(String(threadId))) || 0; };
  /* Set by dispose(): an engine closed starts no app-server again, which nothing would stop. */
  let disposed = false;
  /* The subscription to the window's channel changes (channelsChanged). */
  let channelSub = null;
  /* Background reads run in this context (quietly): server() then neither counts as a use nor starts an app-server. */
  const quiet = new AsyncLocalStorage();
  const quietly = (fn) => quiet.run(true, fn);
  const serverIdleMs = Number.isFinite(ctx.serverIdleMs) ? ctx.serverIdleMs : SERVER_IDLE_MS;
  let idleTimer = null;
  /* Stops each app-server no open conversation runs on and nothing has used for serverIdleMs (SERVER_IDLE_MS). One a
     listing is still using (`busy`, listNow), or that has not answered a request sent to it yet, is in use: the
     reads a conversation is opened with, or a slow answer to any other part, are not cut off however long they take. */
  function stopIdle() {
    const at = Date.now();
    for (const [key, entry] of [...servers]) {
      if (!entry.handle || entry.handle.exited || entry.busy > 0 || entry.handle.pending > 0 || at - entry.usedAt < serverIdleMs) continue;
      if ([...open.values()].some((c) => c._channel === key)) continue;
      servers.delete(key);
      log(`stopped the app-server of channel ${key}: no conversation of it is open and nothing used it for ${Math.round(serverIdleMs / 1000)} s`);
      Promise.resolve(entry.handle.stop()).catch(() => {});
    }
    for (const h of [...retiring.keys()]) settleRetired(h);
    if (!servers.size && !retiring.size && idleTimer) { clearInterval(idleTimer); idleTimer = null; }
  }
  const watchIdle = () => {
    if (idleTimer || serverIdleMs <= 0) return;
    idleTimer = setInterval(stopIdle, Math.max(50, Math.min(30000, Math.round(serverIdleMs / 4))));
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  };
  /* fn() run with app-server `s` in use, as a listing uses its own (listNow): the idle sweep leaves it alone meanwhile,
     also while fn() waits with nothing on its way to it, and its idle time counts from the end, unless in a background
     read's context. */
  async function inUse(s, fn) {
    const entry = entryOf.get(s);
    if (entry) entry.busy = (entry.busy || 0) + 1;
    try {
      return await fn();
    } finally {
      if (entry) { entry.busy -= 1; if (quiet.getStore() !== true) entry.usedAt = Date.now(); }
    }
  }
  const open = new Map();
  const sessionListeners = new Set();
  const unsent = createUnsentIds({ dir: dataDir, log });
  /* The short titles a model gives new conversations (model-title.js), in temporary threads whose notifications are
     its own (route()). */
  const titles = createTitles({ log: (line) => log(`codex title: ${line}`) });
  /* The conversations the user stopped with follow-ups still queued; their queues stay paused when they are opened
     again (paused-queues.js). */
  const pausedQueues = createPausedQueues({ dir: dataDir, log });
  /* The picks made for each conversation that Codex has not applied yet; when a conversation is opened again, it starts
     from them (held-settings.js). */
  const heldSettings = createHeldSettings({ dir: dataDir, log });
  /* The models each channel's Codex lists (modelList), by channel name, { list, at }: channels can run Codexes with
     models of their own (another account, provider or profile). `serverChannel` is the channel of each app-server. */
  const modelsBy = new Map();
  const serverChannel = new WeakMap();
  const modelsOf = (key) => (modelsBy.get(key) || { list: [] }).list;
  const modelsHere = (s) => modelsOf(serverChannel.get(s) || '');
  /* Checkpoint savers by handle. Each app-server keeps a checkpoint with its runner in the conversation host
     (checkpoint.js), built from its open conversations (conversation.js durable()). */
  const savers = new WeakMap();
  const saverOf = (h) => (h && savers.get(h)) || null;
  /* Whether a line of the output of `h`, or of any other app-server of this engine, is being taken now. */
  const reading = (h) => (!!h && !!h.rpc && h.rpc.inLine) || [...servers.values()].some((e) => !!e.handle && !!e.handle.rpc && e.handle.rpc.inLine)
    || [...retiring.keys()].some((x) => !!x.rpc && x.rpc.inLine);
  /*
   * The conversation host's mark of its journal of conversation `c` (ctx.journalMark), taken with the checkpoint's
   * `offset`: every event of the output before that byte has been given, and none after it, so that a later host that
   * takes the app-server on cuts the journal there and has what follows told again (adoptNow() resumesAt). None while
   * `c` holds what a command printed for an event still to come (live-output.js), which comes from lines before
   * `offset`; none from a host that keeps no journal, or has no record of the conversation.
   */
  function markOf(c) {
    if (typeof ctx.journalMark !== 'function' || (typeof c._holdsOutput === 'function' && c._holdsOutput())) return null;
    try {
      const m = ctx.journalMark(c.id);
      return m && typeof m === 'object' ? m : null;
    } catch (e) { log(`the journal mark of ${c.id}: ${e.message}`); return null; }
  }
  function checkpointOf(h) {
    const entry = entryOf.get(h);
    if (!entry || h.exited || !h.durable) return null;
    /* While a line is being taken `offset` is already past it, and the events of that line may not all have been given:
       the checkpoint then has no marks, and is written again once the line is handled. */
    const mid = typeof ctx.journalMark === 'function' && reading(h);
    if (mid) { const sv = saverOf(h); if (sv) sv.saveAfter(); }
    const threads = {};
    for (const c of open.values()) {
      if (c._server !== h || typeof c._durable !== 'function') continue;
      if ((typeof c.standsBy === 'function' && c.standsBy()) || (typeof c.sendBlocked === 'function' && c.sendBlocked())) continue;
      const t = c._durable();
      const mark = mid ? null : markOf(c);
      threads[c.id] = mark ? { ...t, mark } : t;
    }
    return { engine: ID, format: checkpoint.FORMAT, channel: entry.channel.name, launch: launchKey(entry.channel), hostPid, suspended: false, info: h.info || {},
      offset: h.rpc ? h.rpc.offset : 0, nextId: h.rpc ? h.rpc.nextId : 1, threads };
  }
  /* Starts saving the checkpoint of app-server `h` if its runner can store one. */
  function keepCheckpoint(h) {
    if (!h || !h.durable || savers.has(h)) return;
    savers.set(h, checkpoint.createSaver({ build: () => checkpointOf(h), write: (st) => h.checkpoint(st), log }));
  }
  /* Writes every app-server's checkpoint now, for example after a conversation moves from one app-server to another. */
  const saveAll = () => { for (const h of [...[...servers.values()].map((e) => e.handle), ...retiring.keys()]) { const sv = saverOf(h); if (sv) sv.save(); } };

  /* The parts of the engine in files of their own (src/engines/codex/features.js), made once the engine is. */
  let features = [];
  const each = (name, ...args) => {
    const out = [];
    for (const f of features) {
      if (typeof f[name] !== 'function') continue;
      try { out.push(f[name](...args)); } catch (e) { log(`${name}: ${e.message}`); }
    }
    return out;
  };

  /* Bumped by every change the engine tells of, so that a listing kept from before it is not given again. */
  let listChanges = 0;
  const fireSessions = (ev) => { listChanges++; for (const fn of [...sessionListeners]) { try { fn(ev); } catch (e) { log(`session listener: ${e.message}`); } } };
  /* key -> { changes, base, running, rows, at, next }: the listing of those folders running or last ended
     (listShared); `base` what the list shows of Codex's files once it ended, { home, files, content } (list-files.js),
     or null when that changed while it ran. */
  const listings = new Map();
  /* Codex's home of each channel, as its app-server named it at the last listing. */
  const listHomes = new Map();
  const listHomeNow = () => listHomes.get(pick().name) || '';
  /* What the list shows of Codex's files in `home` now: { home, files, content }, `content` a Promise. */
  const listBase = (home) => ({ home, files: listFiles.stamp(home), content: listFiles.content(home).catch(() => null) });
  /* Promise of the rows a window's listing of `opts` is given again with no app-server (QUIET_LIST_MS), or null. */
  const quietRows = async (opts) => {
    const key = JSON.stringify(opts || {});
    const k = listings.get(key);
    const still = () => listings.get(key) === k && k.rows && !k.running && k.changes === listChanges && k.base;
    if (!k || !still()) return null;
    const quietMs = Number.isFinite(ctx.quietListMs) ? ctx.quietListMs : QUIET_LIST_MS;
    if (Date.now() - k.at >= quietMs) return null;
    const base = k.base;
    if (!base.home || base.home !== listHomeNow() || !base.files) return null;
    const files = listFiles.stamp(base.home);
    if (files !== base.files) {
      /* The files were written: the rows are still the list's if what it shows of them is the same. */
      const [was, now] = await Promise.all([base.content, listFiles.content(base.home).catch(() => null)]);
      if (was === null || now === null || was !== now || !still() || k.base !== base) return null;
      base.files = files;
    }
    return still() ? rowsCopy(k.rows) : null;
  };
  const rowsCopy = (rows) => rows.map((r) => ({ ...r }));
  /* Rows given again with no app-server read, with where each is open now (elsewhere.js keptRows). */
  const marked = (rows) => { each('keptRows', rows); return rows; };
  /* The rows the last listing of the same folders gave, else the newest listing's, else none. */
  const lastListed = (opts) => {
    const k = listings.get(JSON.stringify(opts || {}));
    const any = k && k.rows ? k : [...listings.values()].reverse().find((x) => x.rows);
    return any && any.rows ? rowsCopy(any.rows) : [];
  };
  async function listShared(opts, listNow) {
    const key = JSON.stringify(opts || {});
    const k = listings.get(key);
    if (k && k.running) {
      if (k.changes === listChanges) return rowsCopy(await k.running);
      if (!k.next) k.next = k.running.catch(() => {}).then(() => { k.next = null; return listShared(opts, listNow); });
      return k.next;
    }
    const reuseMs = Number.isFinite(ctx.listReuseMs) ? ctx.listReuseMs : LIST_REUSE_MS;
    if (k && k.rows && k.changes === listChanges && Date.now() - k.at < reuseMs) return rowsCopy(k.rows);
    const entry = { changes: listChanges, base: null, running: null, rows: null, at: 0, next: null };
    /* What the list shows of Codex's files before the listing, to know whether it changed while the listing ran. */
    const homeBefore = listHomeNow();
    const filesBefore = homeBefore ? listFiles.stamp(homeBefore) : '';
    const before = homeBefore ? listFiles.content(homeBefore).catch(() => null) : Promise.resolve(null);
    entry.running = listNow(opts).then(async (rows) => {
      /* The listing is compared with Codex's files as they are once it ended, what it had the app-server write in them
         included; unless what the list shows of them changed while it ran, which may have come after the part of the
         listing that reads it. Where the databases cannot be read, by the files' size and time alone. */
      const home = listHomeNow();
      const base = home ? listBase(home) : null;
      const [was, now] = await Promise.all([before, base ? base.content : null]);
      const same = was !== null && now !== null ? was === now : !!base && filesBefore === base.files;
      entry.base = base && homeBefore === home && same ? base : null;
      entry.rows = rows; entry.at = Date.now(); entry.running = null;
      return rows;
    }, (e) => { entry.running = null; if (listings.get(key) === entry) listings.delete(key); throw e; });
    listings.delete(key);
    listings.set(key, entry);
    while (listings.size > LISTINGS_KEPT) listings.delete(listings.keys().next().value);
    return rowsCopy(await entry.running);
  }
  /* One listing of the conversations of the window's folders opts.folders (listSessions gives it shared). */
  async function listNow(opts = {}) {
    const s = await server();
    /* A listing uses its app-server until it ends: the idle sweep leaves it alone meanwhile (stopIdle), and a listing for
       a window counts as a use from its end, a background one as none. */
    const entry = servers.get(pick().name);
    const background = quiet.getStore() === true;
    if (entry) entry.busy = (entry.busy || 0) + 1;
    try {
      return await listWith(s, opts);
    } finally {
      if (entry) { entry.busy -= 1; if (!background) entry.usedAt = Date.now(); }
    }
  }
  async function listWith(s, opts) {
    const part = features.find((f) => f && f.listing && typeof f.listing.rows === 'function');
    if (!part) throw new EngineError('unsupported', 'The Codex engine has no session list part');
    const rows = await part.listing.rows(s, opts);
    const channel = pick().name;
    const home = codexHomeOf(s);
    if (home) listHomes.set(channel, home);
    /* A part's sessionInfo() may answer with a Promise, for a row whose fields it has to read first: the listing
       waits for those a little (ROW_FIELDS_WAIT_MS) and goes on without the ones that take longer. */
    const later = [];
    const fieldsOf = (info, t) => {
      const reads = [];
      for (const more of each('sessionInfo', info, t)) {
        if (more && typeof more.then === 'function') reads.push(Promise.resolve(more).then((m) => Object.assign(info, m || {}), (e) => log(`sessionInfo: ${e.message}`)));
        else Object.assign(info, more || {});
      }
      return reads;
    };
    /* Whether a row belongs to the window with folders opts.folders (session-list.js inWindow). The engine's parts read
       nothing more for rows of other folders, such as the machine's newest conversations that the list asks Codex for,
       and the listing leaves them out. */
    const inWindow = typeof part.listing.inWindow === 'function' ? (cwd) => part.listing.inWindow(cwd, opts) : () => true;
    for (const { info, thread: t } of rows) {
      noteModel(info.id, t && t.model);
      /* One whose listed folder is gone may have gone on in another: its folder now, from the open conversation or
         Codex's thread/read. */
      const from = info.cwd;
      let reading = null;
      if (folderGone(from)) {
        const live = open.get(info.id);
        const known = folderNow.get(String(info.id));
        if (live && live.cwd) info.cwd = realPath(live.cwd);
        else if (known && known.from === from) { if (known.cwd) info.cwd = known.cwd; }
        else {
          reading = s.request('thread/read', { threadId: info.id, includeTurns: false }).then((r) => {
            const cwd = r && r.thread && typeof r.thread.cwd === 'string' && r.thread.cwd ? realPath(r.thread.cwd) : '';
            folderNow.set(String(info.id), { from, cwd });
            if (cwd) info.cwd = cwd;
          }, (e) => { folderNow.set(String(info.id), { from, cwd: '' }); log(`the folder of ${info.id}: ${e.message}`); });
        }
      }
      if (inWindow(info.cwd)) {
        if (reading) later.push(reading);
        later.push(...fieldsOf(info, t));
      } else if (reading) {
        /* The reading may move the row into one of the window's folders; its fields are read once it has. */
        later.push(reading.then(() => (inWindow(info.cwd) ? Promise.all(fieldsOf(info, t)) : null)));
      }
    }
    if (later.length) {
      let timer = null;
      await Promise.race([Promise.all(later), new Promise((r) => { timer = setTimeout(r, Number.isFinite(ctx.rowFieldsWaitMs) ? ctx.rowFieldsWaitMs : ROW_FIELDS_WAIT_MS); })]);
      clearTimeout(timer);
    }
    const given = rows.filter(({ info }) => inWindow(info.cwd));
    if (typeof part.listing.listed === 'function') part.listing.listed(given);
    return given.map(({ info }) => ({ ...info, channel: open.get(info.id) ? open.get(info.id)._channel : channel }));
  }

  /*
   * The program a channel that names none starts (defaultProgram). On Windows a codex.cmd on PATH stands for the
   * codex.exe it runs; one that runs none is passed over, said once.
   */
  const skippedSaid = new Set();
  async function program() {
    const skipped = [];
    const found = defaultProgram({ env: baseEnv, platform: ctx.platform || process.platform, arch: ctx.arch || process.arch, home: ctx.home || os.homedir(), skipped,
      extension: reportedExtension(ctx) });
    for (const f of skipped) {
      if (skippedSaid.has(f)) continue;
      skippedSaid.add(f);
      log(`${f} was passed over: it is a script that starts no codex.exe, and a script cannot be started without a shell`);
    }
    return found;
  }

  /* The open conversation that started sub-agent `threadId`, with the sub-agent's title, or null. */
  function parentOf(threadId) {
    for (const c of open.values()) {
      const title = typeof c._childTitle === 'function' ? c._childTitle(threadId) : undefined;
      if (title !== undefined) return { conv: c, title };
    }
    return null;
  }

  /* The token count Codex sends right after it answers thread/resume, by thread, when it is read before the
     conversation that resume opens is made: the conversation gets it once its opener has it (wrap). */
  const early = new Map();
  /* The open conversation a line of the app-server's output is for: the thread's own, else the one that started the
     sub-agent it comes from; null when the line belongs to no open conversation. */
  const ownerOf = (threadId) => (threadId ? open.get(threadId) || ((parentOf(threadId) || {}).conv || null) : null);
  /* Whether this line of `h`'s output was already read by the host `h` came from (adopt()): it starts before the byte
     its conversation replays from, or, for a line of no open conversation, before where that host stopped reading. */
  function readBefore(h, threadId) {
    if (!h || !(h._replayTo > 0) || !h.rpc || !h.rpc.inLine) return false;
    const at = h.rpc.lineStart;
    if (at >= h._replayTo) return false;
    const owner = ownerOf(threadId);
    return owner ? at < (typeof owner._skipBefore === 'function' ? owner._skipBefore() : 0) : true;
  }
  /* The lines app-server `h` holds back for a conversation while its turn is rebuilt from Codex's record (onGap()),
     queued in order; null while that conversation's lines are not being held. */
  const heldFor = (h, threadId) => {
    if (!h || !h._held || !h._held.size) return null;
    const owner = ownerOf(threadId);
    return owner && h._held.has(owner.id) ? h._held.get(owner.id) : null;
  };
  /* `channel` names the channel of `h`, the app-server that sent it. */
  function route(method, p, channel, h = null) {
    const threadId = String(p.threadId || (p.thread && p.thread.id) || '');
    if (readBefore(h, threadId)) return;
    /* A temporary thread that names a conversation is no conversation: nothing else sees what it sends. */
    if (titles.take(method, p)) return;
    const held = heldFor(h, threadId);
    if (held) { held.push(() => route(method, p, channel, h)); return; }
    const conv = threadId && open.get(threadId);
    if (conv) conv._onNotification(method, p);
    else if (method === 'thread/tokenUsage/updated' && threadId && opening.has(threadId)) early.set(threadId, p);
    /* A sub-agent's request answered elsewhere is settled in the conversation that showed it. */
    else if (method === 'serverRequest/resolved' && threadId) { const up = parentOf(threadId); if (up) up.conv._onNotification(method, p); }
    /* Codex writes a conversation down with its first turn, so from then on it is not one that was never sent. */
    if (method === 'turn/started' && threadId && unsent.get(threadId)) unsent.drop(threadId);
    each('onNotification', method, p, channel);
    if (method === 'thread/started' || method === 'thread/status/changed' || method === 'thread/name/updated' || method === 'turn/completed'
      || method === 'thread/archived' || method === 'thread/unarchived' || method === 'thread/deleted') fireSessions(threadId ? { sessionId: threadId } : {});
  }

  /* A sub-agent's thread is open in no tab: its approvals and questions go to the conversation that started it, which
     names the sub-agent they came from. */
  async function routeRequest(method, p, rpcId, h = null) {
    const threadId = String(p.threadId || p.conversationId || '');
    /* Answered by the conversation host before, or asked again quietly from the checkpoint (adopt()). */
    if (readBefore(h, threadId)) return NO_ANSWER;
    const held = heldFor(h, threadId);
    if (held) return new Promise((resolve, reject) => { held.push(() => routeRequest(method, p, rpcId, h).then(resolve, reject)); });
    const conv = threadId && open.get(threadId);
    if (conv) return conv._onServerRequest(method, p, rpcId);
    const up = threadId ? parentOf(threadId) : null;
    /* Named as the sub-agent's card and Codex's background agents panel name it (subagents.js subagentName), else by
       the name its events last gave it. */
    const shown = features.find((f) => f && typeof f.subagentName === 'function');
    if (up) return up.conv._onServerRequest(method, p, rpcId, { childId: threadId, title: (shown && shown.subagentName(threadId)) || up.title });
    throw { code: -32601, message: `${method} is for a thread that is not open in this window` };
  }

  /* The exit handler for `entry`'s app-server on channel `key`. */
  const exitOf = (entry, key) => () => {
    if (servers.get(key) === entry) servers.delete(key);
    if (entry.handle) { retiring.delete(entry.handle); const sv = saverOf(entry.handle); if (sv) sv.stop(); }
    /* The conversations loaded in it: another app-server of the same channel, started after its settings changed,
       runs turns of its own. */
    for (const [tid, c] of open) {
      if (entry.handle ? c._server !== entry.handle : c._channel !== key) continue;
      /* One with no turn running may still hold a sub-agent's request (conversation.js turnEnd). */
      if (c.status === 'idle' || c.turnRunning === false) { if (typeof c._serverGone === 'function') c._serverGone(); continue; }
      c._onNotification('turn/completed', { threadId: tid, turn: { id: '', status: 'failed', error: { message: 'Codex stopped (codex app-server exited)' } } });
    }
  };
  /* Makes `handle`, started here or taken on from an earlier conversation host, the app-server of `entry` on channel
     `key`. */
  function takeHandle(handle, entry, key) {
    entry.handle = handle;
    entryOf.set(handle, entry);
    keepCheckpoint(handle);
    /* Each request that starts a turn is counted from when it is sent to when it is answered: a conversation does not
       leave an app-server with one on its way (conversation.js runsHere). */
    const starts = new Map();
    startsBy.set(handle, starts);
    const ask = handle.request;
    handle.request = (method, params, o) => {
      const p = ask(method, params, o);
      const tid = STARTS.has(method) && params && params.threadId ? String(params.threadId) : '';
      if (!tid) return p;
      starts.set(tid, (starts.get(tid) || 0) + 1);
      const done = () => { const n = (starts.get(tid) || 1) - 1; if (n > 0) starts.set(tid, n); else starts.delete(tid); };
      Promise.resolve(p).then(done, done);
      return p;
    };
    serverChannel.set(handle, key);
  }

  /* The app-server of channel `name`, started when needed; quietly, one already running only. */
  function server(name) {
    const channel = pick(name);
    const key = channel.name;
    const background = quiet.getStore() === true;
    if (servers.has(key)) {
      const kept = servers.get(key);
      if (!background) kept.usedAt = Date.now();
      return kept.ready;
    }
    if (disposed) return Promise.reject(new EngineError('unsupported', 'The Codex engine has been closed'));
    if (background) return Promise.reject(new EngineError('unsupported', `No app-server of channel ${key} runs, and a background read starts none`));
    const entry = { channel, ready: null, handle: null, usedAt: Date.now() };
    entry.ready = (async () => {
      const launch = launchOf(channel, { program: channel.program ? '' : await program(), args: ['app-server'], baseEnv });
      if (!launch) throw programCheck.notInstalled(ctx.platform || process.platform);
      /* A channel's own program given as npm's codex.cmd: on Windows a script starts only through a shell, which neither
         this window nor a runner uses, so the codex.exe it runs is started instead. */
      if ((ctx.platform || process.platform) === 'win32' && /\.cmd$/i.test(launch.command)) {
        const exe = cmdTarget(launch.command, { arch: ctx.arch || process.arch });
        if (!exe) throw new EngineError('notFound', `The program of the Codex channel "${key}", ${launch.command}, is a script that starts no codex.exe here. Give the path of codex.exe itself.`);
        log(`channel ${key}: ${launch.command} starts ${exe}, which is started instead`);
        launch.command = exe;
      }
      /* A program that cannot be started is said before a start, naming it and its setting (program-check.js). */
      const why = programCheck.unusable(launch.command, { platform: ctx.platform || process.platform, env: launch.env });
      if (why) throw programCheck.notStarted(channel, launch.command, why, { platform: ctx.platform || process.platform });
      let handle = null;
      handle = await startAppServer({ program: launch.command, args: launch.args, env: { ...launch.env, [HOST_ENV]: String(hostPid) } }, {
        clientInfo: { name: 'agent_tower', title: 'Agent Tower', version },
        log,
        spawn: ctx.spawn,
        ...(ctx.spawn ? { keepSegments: KEEP_SEGMENTS } : {}),
        ...(Number.isFinite(ctx.initTimeoutMs) ? { initTimeoutMs: ctx.initTimeoutMs } : {}),
        onNotification: (method, p) => route(method, p, key, handle),
        onRequest: (method, p, id) => routeRequest(method, p, id, handle),
        onExit: exitOf(entry, key),
      });
      takeHandle(handle, entry, key);
      /* Its idle time counts from when it is ready, not from when it was asked for: a start can take a while. */
      entry.usedAt = Date.now();
      log(`app-server ${handle.pid} for channel ${key}: ${(handle.info && handle.info.userAgent) || ''}`);
      return handle;
    })();
    entry.ready.catch(() => { if (servers.get(key) === entry) servers.delete(key); });
    servers.set(key, entry);
    watchIdle();
    return entry.ready;
  }

  /* Codex's collaboration mode presets on handle `s`, read once as Codex's panel reads them: [{ name, mode }], one for
     each of plan and default, plan first; [] where the app-server has none. */
  function collabList(s) {
    if (!s._collab) {
      s._collab = s.request('collaborationMode/list', {}).then((r) => {
        const seen = {};
        for (const m of (r && Array.isArray(r.data) ? r.data : [])) {
          if (!m || m.mode == null) continue;
          const kind = m.mode === 'plan' ? 'plan' : 'default';
          if (!seen[kind]) seen[kind] = { name: String(m.name || kind), mode: kind };
        }
        return ['plan', 'default'].map((k) => seen[k]).filter(Boolean);
      }, (e) => { log(`collaborationMode/list: ${e.message}`); return []; }).then((list) => { s._collabList = list; return list; });
    }
    return s._collab;
  }

  /* The models Codex's popup lists, kept five minutes as Codex's page keeps them; the read itself is the one every part
     of the engine shares while it is under way (model-catalog.js). */
  async function modelList(s) {
    const key = serverChannel.get(s) || '';
    const kept = modelsBy.get(key);
    if (kept && kept.list.length && Date.now() - kept.at < 5 * 60 * 1000) return kept.list;
    const out = catalogShown(await catalog(s));
    const had = !!kept && kept.list.length > 0;
    modelsBy.set(key, { list: out, at: Date.now() });
    /* A conversation of this channel opened before its Codex listed its models (session() does not wait for them) has
       its efforts once they are listed. */
    if (!had && out.length) for (const c of open.values()) if (c && c._channel === key && typeof c.modelsListed === 'function') { try { c.modelsListed(); } catch (e) { log(`the efforts of ${c.id}: ${e.message}`); } }
    return out;
  }

  /* A model's ModelInfo with the window Codex was last seen working with for it, opened with the model_context_window
     the contextWindow setting gives it now; 0 until a model call has reported one. */
  function withWindow(m) {
    const info = modelInfoOf(m);
    const w = windows();
    if (!w) return info;
    const settings = tidy(typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : {});
    const id = String(m.id || m.model || '');
    return { ...info, contextWindow: w.ofModel(id, windowFor(settings.contextWindow, id)) || 0 };
  }

  /* The approval settings an answer to thread/start, thread/resume or thread/fork reports: { approvalPolicy, sandbox,
     approvalsReviewer, profile? }. */
  const policyOf = (r) => (r && r.approvalPolicy ? { approvalPolicy: r.approvalPolicy, sandbox: r.sandbox || null, approvalsReviewer: r.approvalsReviewer || 'user',
    ...(r.activePermissionProfile && r.activePermissionProfile.id ? { profile: String(r.activePermissionProfile.id) } : {}) } : null);
  /* The approval mode picked last on this machine, in any conversation, or '': Codex's composer starts new
     conversations in it and shows it in place of an open conversation's own (conversation.js keptOver). A window that
     runs its own engine (agentTower.chat.runInBackground off) shares the file with the others, so it reads the file
     again whenever its time or size has changed (stampOf). */
  const modeFile = dataDir ? path.join(dataDir, MODE_FILE) : '';
  let keptMode = null;
  let modeStamp = '';
  const readMode = () => {
    const stamp = stampOf(modeFile);
    if (keptMode !== null && stamp === modeStamp) return keptMode;
    modeStamp = stamp;
    keptMode = '';
    try { const d = JSON.parse(fs.readFileSync(modeFile, 'utf8')); if (d && MODE_SETTINGS[d.mode]) keptMode = d.mode; } catch (_) { /* none kept */ }
    return keptMode;
  };
  const keepMode = (m) => {
    if (!MODE_SETTINGS[m] || readMode() === m) return;
    keptMode = m;
    for (const c of open.values()) if (c && typeof c._keptModeChanged === 'function') { try { c._keptModeChanged(); } catch (e) { log(`the mode of ${c.id}: ${e.message}`); } }
    if (!modeFile) return;
    try { fs.mkdirSync(path.dirname(modeFile), { recursive: true }); fs.writeFileSync(modeFile, JSON.stringify({ mode: m })); } catch (e) { log(`the mode for new conversations could not be kept: ${e.message}`); }
    modeStamp = stampOf(modeFile);
  };
  /*
   * The approval settings a new conversation in `cwd` starts with, as Codex's panel picks them: the mode picked last;
   * else none, when config.toml sets how Codex asks (Codex then applies it); else Ask for approval.
   */
  async function startSettings(s, cwd) {
    const kept = readMode();
    if (kept) return MODE_SETTINGS[kept];
    const config = await folderConfig(s, cwd);
    if (config && APPROVAL_KEYS.some((k) => config[k] != null)) return null;
    return MODE_SETTINGS.ask;
  }
  /*
   * config.toml as Codex reads it for folder `cwd`. The Promise gives { config }, with config null where Codex gives
   * none, or { error } where Codex did not answer within ctx.configReadMs (when that is set). Read once for each
   * app-server and folder, as a project's .codex/config.toml can set its own; a read that failed is not kept, so that
   * the next one asks again.
   */
  function configReading(s, cwd) {
    if (!s._approvalConfig) s._approvalConfig = new Map();
    if (!s._approvalConfig.has(cwd)) {
      const wait = Number.isFinite(ctx.configReadMs) ? { timeoutMs: ctx.configReadMs } : undefined;
      const p = s.request('config/read', cwd ? { cwd } : {}, wait).then((r) => ({ config: (r && r.config) || null }), (e) => {
        log(`config/read for the approval settings: ${e.message}`);
        if (s._approvalConfig.get(cwd) === p) s._approvalConfig.delete(cwd);
        return { error: e };
      });
      s._approvalConfig.set(cwd, p);
    }
    return s._approvalConfig.get(cwd);
  }
  const folderConfig = (s, cwd) => configReading(s, cwd).then((r) => r.config || null);
  /* The parts of a new conversation the window's settings fix (codexSettings() newModel, newEffort): { model, effort }. */
  const fixedNew = () => {
    let set = null;
    try { set = typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : null; } catch (_) { set = null; }
    const v = (k) => !!(set && typeof set[k] === 'string' && set[k].trim());
    return { model: v('newModel'), effort: v('newEffort') };
  };
  /* Clears what handle `s` has cached from config.toml for new conversations (configReading(), folderless(),
     permission-picks.js), once the engine has written the file. */
  const forgetConfig = (s) => { if (s) { s._approvalConfig = null; s._noFolderConfig = null; s._permissionPicks = null; } };
  /* A part of a config key path, quoted where TOML does not allow it as a bare key. */
  const keyPart = (k) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));
  /*
   * The model and effort picked in a conversation's model menu, saved in config.toml on handle `s` for the
   * conversations started after it, the way setDefaultModelConfig in Codex's composer saves them. The keys are model and
   * model_reasoning_effort, in the profile that config.toml selects, if any; the app-server reads config.toml again.
   * While the window's settings fix the model or the effort of new conversations (codexSettings() newModel, newEffort),
   * that key is left as it is: a pick is the conversation's alone then.
   */
  async function keepModel(s, { model, effort }) {
    if (!s || !model) return;
    const fixed = fixedNew();
    const writesModel = !fixed.model;
    const writesEffort = !fixed.effort;
    if (!writesModel && !writesEffort) return;
    let profile = '';
    try {
      const r = await s.request('config/read', { includeLayers: false, cwd: null });
      profile = r && r.config && typeof r.config.profile === 'string' ? r.config.profile : '';
    } catch (e) { log(`config/read for the profile in use: ${e.message}`); }
    const at = profile ? `profiles.${keyPart(profile)}.` : '';
    const edits = writesModel ? [{ keyPath: `${at}model`, value: String(model), mergeStrategy: 'upsert' }] : [];
    if (writesEffort) edits.push({ keyPath: `${at}model_reasoning_effort`, value: effort ? String(effort) : null, mergeStrategy: 'upsert' });
    await s.request('config/batchWrite', { edits, filePath: null, expectedVersion: null, reloadUserConfig: true });
    forgetConfig(s);
  }
  /* Whether channel `name` is signed in with ChatGPT. */
  async function chatgptOn(name) {
    if (typeof engine.authState !== 'function') return false;
    try { const a = await engine.authState({ channel: name }); return !!a && a.authMethod === 'chatgpt'; } catch (_) { return false; }
  }
  /* A new conversation's model and effort (new-choice.js), from config.toml `config` and what `opts` asks for
     ({ model, effort }); the sign-in is read only where it can change the model: a config.toml model on the openai
     provider that Codex does not list. With no effort asked for, opts.effortFor ({ fixed, byModel }, the router's,
     src/engines/start-choice.js) gives the effort of the model this decides on, where that model takes it: the effort
     set for new conversations, else the one used last with that model, else config.toml's. `kept` says the effort came
     from it. */
  async function startChoice(s, name, config, opts = {}) {
    const models = modelsHere(s);
    const c = config || {};
    const own = String(c.model || '');
    const decides = !opts.model && !!own && (c.model_provider == null || c.model_provider === 'openai') && models.some((m) => m && m.isDefault)
      && !models.some((m) => m && (m.id === own || m.model === own));
    const choice = newChoice({ asked: opts.model || '', askedEffort: opts.effort || '', config: c, models, chatgpt: decides ? await chatgptOn(name) : false });
    const f = !opts.effort && opts.effortFor && typeof opts.effortFor === 'object' ? opts.effortFor : null;
    if (!f || !choice.model) return choice;
    const entry = models.find((m) => m && (m.id === choice.model || m.model === choice.model)) || null;
    const levels = entry && Array.isArray(entry.supportedReasoningEfforts) ? entry.supportedReasoningEfforts.map((e) => String((e && e.reasoningEffort) || '')) : null;
    const takes = (e) => !!e && (!levels || levels.includes(e));
    const byModel = f.byModel && typeof f.byModel === 'object' ? f.byModel : {};
    const effort = [String(f.fixed || ''), String(byModel[choice.model] || '')].find(takes);
    return effort ? { ...choice, effort, kept: true } : choice;
  }
  /*
   * The approval settings a new conversation starts with, from `approval` (startSettings()) and Codex's requirements
   * and permission profiles for its folder (`picks`, permission-picks.js readPicks), which Codex's composer also waits
   * for before it starts a new chat: Approve for me where the requirements make `model` run with automatic review;
   * none, leaving Codex to work them out, where the requirements leave out the mode picked last, or where no mode was
   * picked and `approval` is Ask for approval but the requirements do not allow the default profile.
   */
  function startUnder(approval, picks, model) {
    if (!picks) return approval;
    const menu = menuOf({ ...picks, model });
    if (menu.required && MODE_SETTINGS[menu.required]) return MODE_SETTINGS[menu.required];
    const kept = readMode();
    if (kept && !menu.modes.includes(kept)) return null;
    if (!kept && approval === MODE_SETTINGS.ask && !menu.defaultOk) return null;
    return approval;
  }
  /* The memory switches picked last for a new conversation ({ useMemories, generateMemories }), or null. */
  const memoryFile = dataDir ? path.join(dataDir, MEMORY_FILE) : '';
  let keptMemories;
  let memoryStamp = '';
  /* Read again when the file's time or size changes, like the approval mode. */
  const readMemories = () => {
    const stamp = stampOf(memoryFile);
    if (keptMemories !== undefined && stamp === memoryStamp) return keptMemories;
    memoryStamp = stamp;
    keptMemories = null;
    try {
      const d = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
      if (d && typeof d.useMemories === 'boolean' && typeof d.generateMemories === 'boolean') keptMemories = { useMemories: d.useMemories, generateMemories: d.generateMemories };
    } catch (_) { /* none kept */ }
    return keptMemories;
  };
  const keepMemories = (m) => {
    if (!m || typeof m.useMemories !== 'boolean' || typeof m.generateMemories !== 'boolean') return;
    keptMemories = { useMemories: m.useMemories, generateMemories: m.generateMemories };
    if (!memoryFile) return;
    try { fs.mkdirSync(path.dirname(memoryFile), { recursive: true }); fs.writeFileSync(memoryFile, JSON.stringify(keptMemories)); } catch (e) { log(`the memory switches for new conversations could not be kept: ${e.message}`); }
    memoryStamp = stampOf(memoryFile);
  };
  /* config.toml's memories table, as Codex's page reads it: each switch on unless set off. */
  const memoriesOfConfig = (config) => {
    const m = config && config.memories && typeof config.memories === 'object' ? config.memories : {};
    return { useMemories: m.use_memories !== false, generateMemories: m.generate_memories !== false };
  };
  /* The model each conversation last ran with, as the list and the requests that opened it said. */
  const threadModels = new Map();
  const noteModel = (id, model) => { if (id && model) threadModels.set(String(id), String(model).replace(/^codex\//, '')); };
  const modelIdOfConv = (c) => String((c && typeof c.getModel === 'function' && c.getModel()) || '').replace(/^codex\//, '');
  const effortOfConv = (c) => {
    try {
      const o = (c && typeof c.options === 'function' ? c.options() : []).find((x) => x && x.id === 'effort');
      return o && typeof o.value === 'string' ? o.value : '';
    } catch (_) { return ''; }
  };
  /* The model `id` runs with, from the first source that has one: a pick Codex has not applied yet, the model last
     seen, Codex's record; '' when none has one. */
  async function modelOf(s, id) {
    const picked = (heldSettings.get(id) || {}).model;
    if (picked) return String(picked);
    if (threadModels.has(id)) return threadModels.get(id);
    try {
      const r = await s.request('thread/read', { threadId: id, includeTurns: false });
      noteModel(id, r && r.thread && r.thread.model);
    } catch (_) { /* not known */ }
    return threadModels.get(id) || '';
  }
  /* The model and effort `id` runs with, as its open conversation has them, else as picked and not yet applied by Codex
     (heldSettings), else as Codex records them: { model, effort }, each '' when nothing says. */
  async function choiceOf(s, id) {
    const conv = open.get(id);
    if (conv) {
      const effort = ((typeof conv.options === 'function' ? conv.options() : []).find((o) => o && o.id === 'effort') || {}).value;
      return { model: modelIdOfConv(conv), effort: String(effort || '') };
    }
    const picked = heldSettings.get(id) || {};
    const over = (c) => ({ model: String(picked.model || c.model || ''), effort: String(picked.effort || c.effort || '') });
    try {
      const r = await s.request('thread/read', { threadId: id, includeTurns: false });
      const t = (r && r.thread) || {};
      noteModel(id, t.model);
      return over({ model: String(t.model || threadModels.get(id) || '').replace(/^codex\//, ''), effort: String(t.reasoningEffort || '') });
    } catch (_) {
      return over({ model: threadModels.get(id) || '', effort: '' });
    }
  }
  /*
   * What thread/fork of `id` on handle `s` carries beside where it forks: the source's model and effort, which Codex
   * would otherwise replace with config.toml's (Codex 0.177 measured), the `config` openConfig gives for that model, and
   * the approval settings of the source's mode, which Codex would also take from config.toml.
   */
  async function forkParams(s, id) {
    const { model, effort } = await choiceOf(s, id);
    const config = await openConfig(s, model || await modelOf(s, id));
    const withEffort = effort ? { ...(config || {}), model_reasoning_effort: effort } : config;
    const conv = open.get(id);
    const mode = conv && typeof conv.options === 'function' ? ((conv.options() || []).find((o) => o && o.id === 'mode') || {}).value : '';
    return { ...(model ? { model } : {}), ...(withEffort ? { config: withEffort } : {}), ...(MODE_SETTINGS[mode] || {}) };
  }
  /* The `config` for a request that opens a conversation of `model` on handle `s` (codex-config.js), or null, once the
     skill settings are in that app-server's config.toml (skill-settings.js), so that the conversation opens with them. */
  async function openConfig(s, model) {
    const settings = tidy(typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : {});
    const part = features.find((f) => f && f.skillSettings);
    if (part) await part.skillSettings.apply(s);
    return configFor(settings, model);
  }

  /* thread/resume of `id` on handle `s`. Codex may hold a conversation's writer lock for a while after another
     app-server let it go. With `raw`, Codex's own refusal is what fails once `waitMs` is over, as for a move between
     channels, which is not one held elsewhere. The app-server is in use until it ends (inUse), also while it waits
     between two tries with nothing on its way to it: the conversation being opened on it, or moved to it from another
     channel, is not open on it yet, and nothing else may keep it running. */
  function resume(s, id, { cwd = '', waitMs = 0, config = null, raw = false } = {}) {
    const end = Date.now() + waitMs;
    return inUse(s, async () => {
      for (;;) {
        try {
          return await s.request('thread/resume', { threadId: id, excludeTurns: true, ...(cwd ? { cwd } : {}), ...(config ? { config } : {}) }, { timeoutMs: 120000 });
        } catch (e) {
          if (!isHeldError(e)) throw e;
          if (Date.now() >= end) throw raw ? e : heldError(id, holderInfo(id, s));
          log(`thread/resume ${id}: its lock is still held, trying again`);
          await new Promise((r) => setTimeout(r, RESUME_RETRY_MS));
        }
      }
    });
  }

  /* The part that keeps the window Codex works with for each conversation (page-info.js), or null. */
  const windows = () => (features.find((f) => f && f.windows) || {}).windows || null;
  /* config.toml read for folder `cwd` on handle `s`, which says where the window of a conversation there comes from. */
  const prepareWindow = (s, cwd) => { const w = windows(); return w && w.prepare ? w.prepare(s, cwd) : Promise.resolve(null); };
  const windowSentOf = (config) => (config && Number(config.model_context_window) > 0 ? Number(config.model_context_window) : 0);
  /* Codex loaded `conv` on handle `s` with `config`: what it was given, and that its window is to be reported again. */
  function loadedAgain(conv, config) {
    conv._noteWindowSent(windowSentOf(config));
    const w = windows();
    if (w) w.reloaded(conv);
  }

  /* The threads whose thread/resume is on its way. */
  const opening = new Set();
  /* The forks this engine made, whose replays say where they go on from their source (forked.js), as Codex's panel
     marks a fork it has just made; one opened anew elsewhere, or after the engine restarts, is not marked. */
  const madeForks = new Set();
  const noteFork = (id, model) => { if (!id) return; madeForks.add(String(id)); noteModel(id, model); };
  /* The conversations whose working folder is gone (missing-cwd.js). */
  const missing = createMissingCwd({ log, home: ctx.home || os.homedir() });
  /* Codex's thread/list keeps the folder a conversation was recorded in after it goes on in another (missing-cwd.js),
     while thread/read gives the one it is in: the list reads that of a conversation whose listed folder is gone, kept
     here by id with the folder listed, { from, cwd } ('' when Codex gave none or the read failed), until it moves again. */
  const folderNow = new Map();
  /* The sign-in of each conversation's channel as authState() last answered it (its authMethod), by conversation id. */
  const authKinds = new Map();

  function wrap(s, channelName, thread, extra = {}) {
    /* The channel the conversation is on now: it moves between channels between turns, and is named before it is made. */
    const channelNow = () => { try { return conv ? conv._channel : channelName; } catch (_) { return channelName; } };
    const conv = createConversation({
      server: s, thread, existing: !!extra.existing, model: extra.model, effort: extra.effort, policy: extra.policy, log, models: () => modelsOf(channelNow()),
      /* What its pages list: the models of the channel it is on now, from the app-server that channel starts now; a
         list read before the channel's settings changed is read again (channelsChanged). */
      listModels: async () => (await modelList(await server(channelNow()))).map(withWindow),
      noFolder: extra.noFolder || '',
      standby: extra.standby === true,
      /* A short title from a model, on app-server `h`, for the conversation its first message named (model-title.js):
         asked of the channel's catalog, with the folder's MCP servers turned off. */
      askTitle: async (h, { cwd, words, model }) => {
        const [models, config] = await Promise.all([modelList(h).catch(() => []), folderConfig(h, cwd).catch(() => null)]);
        return titles.ask(h, { cwd, words, models, model, config });
      },
      /* The picks Codex had not applied when the conversation was last closed, and where its picks are kept until
         Codex applies them (held-settings.js); not for one made for a page that waits, or with no folder, which keep their
         picks themselves. */
      held: extra.held || null,
      holdSettings: extra.standby === true || extra.noFolder ? undefined : (picked) => {
        heldSettings.set(String(thread.id), picked);
        if (picked && picked.model) noteModel(thread.id, picked.model);
      },
      /* Codex's requirements and permission profiles for the conversation's folder, if they were read before the
         conversation was made. */
      picks: extra.picks || null,
      keepModel: (pick) => keepModel((conv && conv._server) || s, pick),
      picksRead: extra.picksRead === true,
      outputSchedule: ctx.outputSchedule,
      relaunchLookMs: ctx.relaunchLookMs,
      windowSent: windowSentOf(extra.config),
      keepMode,
      keptMode: readMode,
      pausedQueues,
      memories: extra.memories || null,
      keepMemories,
      forkMade: () => madeForks.has(String(thread.id)),
      home: ctx.home || os.homedir(),
      /* Where a message's text documents are written (documents.js): the CODEX_HOME of the conversation's app-server
         now, else Codex's default one. */
      codexHome: () => codexHomeOf((conv && conv._server) || s) || path.join(ctx.home || os.homedir(), '.codex'),
      /* The reader's time zone for each message's client time context, which Codex's panel gives with every message:
         ctx.codexSettings().timeZone, the zone the panel reports, else this host's own. tellTimeZone is the work plan
         plugin's own sentence about the zone (plugin.js), not this. */
      clientZone: () => {
        const set = (typeof ctx.codexSettings === 'function' && ctx.codexSettings()) || {};
        if (typeof set.timeZone === 'string' && set.timeZone) return set.timeZone;
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC'; } catch (_) { return 'Etc/UTC'; }
      },
      /* How /review is delivered: ctx.codexSettings().reviewDelivery, 'inline' (Codex's default) or 'detached'. */
      reviewDelivery: () => { try { return String((typeof ctx.codexSettings === 'function' && (ctx.codexSettings() || {}).reviewDelivery) || ''); } catch (_) { return ''; } },
      /* A review in a conversation of its own, as Codex's panel starts a detached one, with this conversation's model and
         effort: Promise of { id, cwd }. */
      reviewElsewhere: async (text) => {
        const effort = effortOfConv(conv);
        const other = await engine.createSession(conv.cwd, { model: modelIdOfConv(conv), ...(effort ? { effort } : {}), channel: conv._channel, threadSource: 'code_review' });
        other._startReview(text).catch((e) => log(`the review in ${other.id}: ${e.message}`));
        return { id: other.id, cwd: other.cwd };
      },
      /* Before the user's stop reaches Codex: the parts' aborting(conv), awaited. */
      beforeAbort: () => Promise.all(each('aborting', conv)),
      /* After that stop interrupted sub-agent `child`: the parts' subagentStopped(conv, child), awaited. */
      afterSubagentStop: (child) => Promise.all(each('subagentStopped', conv, child)),
      /* How the conversation's channel is signed in ('chatgpt', 'apikey', ... or ''), for the words of the suggestion
         of Approve for me: the authMethod of the last answer of authState(), asked again on each call; until one has
         come, what the account's rows say, where only a ChatGPT sign-in has an Email row or reads ChatGPT. */
      signInKind: () => {
        try {
          if (typeof engine.authState === 'function') {
            Promise.resolve(engine.authState({ sessionId: conv.id }))
              .then((a) => { authKinds.set(conv.id, String((a && a.authMethod) || '')); }, () => {});
            if (authKinds.has(conv.id)) return authKinds.get(conv.id);
          }
          const rows = typeof engine.accountInfo === 'function' ? ((engine.accountInfo(conv.id) || {}).rows || []) : [];
          return rows.some((r) => r && (r.label === 'Email' || (r.label === 'Sign-in' && r.value === 'ChatGPT'))) ? 'chatgpt' : '';
        } catch (_) { return ''; }
      },
      /* The line of a turn stopped at the usage limit, worded for the account of the conversation's channel. */
      usageLimitText: () => usageLimitText(typeof engine._usageLimitHint === 'function' ? engine._usageLimitHint(conv._channel) : null),
      /* What a message sent while a turn runs does: ctx.codexSettings().followUpQueueMode, 'queue' (Codex's default)
         or 'steer'. */
      followUp: () => { try { return String((typeof ctx.codexSettings === 'function' && (ctx.codexSettings() || {}).followUpQueueMode) || ''); } catch (_) { return ''; } },
      collaborationModes: () => (conv && conv._server && conv._server._collabList) || s._collabList || [],
      /* The folder a turn/start carries, when the conversation's own is gone (missing-cwd.js). */
      turnCwd: (cwd) => missing.beforeTurn(conv, cwd),
      collaborationMode: extra.collaborationMode || null,
      windowNow: () => { const w = windows(); return w ? w.now(conv) : 0; },
      windowFrom: (reported) => { const w = windows(); return w && w.from ? w.from(conv, reported) : null; },
      channel: channelName,
      channels: () => channelsOf().map((c) => c.name),
      commandProcesses: () => commandProcessesAway({ proc: ctx.proc || '/proc', roots: [conv && conv._server && conv._server.pid].filter(Boolean), threadId: conv && conv.id }),
      /*
       * A conversation moves between turns. The other channel's app-server is started first, so that a program that
       * does not start or does not answer leaves the conversation where it is. This window's app-server then lets the
       * conversation go: it stops when nothing else of its channel is open, which lets go of the conversation within
       * seconds, and otherwise keeps it about a minute, which a toast says. The other channel's resumes it. Codex
       * writes a conversation to disk with its first turn or a name, and only one on disk can be resumed by another
       * app-server, so one sent no message yet is named first (first-title.js UNSENT_NAME). One with no folder has no
       * thread, and only its record changes. When the other channel cannot resume it, it goes on in this channel: this
       * app-server takes it again, or, when it stopped, the next request starts one that does (conversation.js live()).
       * The error names both channels and what stopped the move.
       */
      moveTo: async (name, { persisted }) => {
        const from = conv._server;
        const fromName = conv._channel;
        const toName = pick(name).name;
        if (toName === fromName) return from;
        const seconds = (n) => `${n} second${n === 1 ? '' : 's'}`;
        const notMoved = (why, cause, tail = '') => Object.assign(new Error(`Not moved to channel ${toName}: ${why}. The conversation stays on channel ${fromName}${tail}.`),
          { engine: ID, channel: fromName, ...(cause ? { cause } : {}) });
        /* The other channel's app-server, stopped when no conversation of that channel is open. */
        const dropTo = (s) => {
          if ([...open.values()].some((c) => c._server === s)) return;
          const entry = servers.get(toName);
          if (entry && entry.handle === s) servers.delete(toName);
          Promise.resolve(s.stop()).catch(() => {});
        };
        let to;
        try {
          to = await server(name);
        } catch (e) {
          const m = String((e && e.message) || e || '');
          const late = /initialize timed out after (\d+)\s*s/.exec(m);
          throw notMoved(late ? `its Codex program did not answer within ${seconds(Number(late[1]))}` : `its Codex program did not start (${m.replace(/^codex app-server (?:did not|could not) start: /, '')})`, e);
        }
        /* One made for a page that waits for its first message has no thread and no record: it only takes the other
           channel's app-server. */
        if (typeof conv.standsBy === 'function' && conv.standsBy()) return to;
        if (typeof conv.sendBlocked === 'function' && conv.sendBlocked()) {
          const kept = unsent.get(conv.id);
          if (kept) unsent.add(conv.id, { ...kept, channel: toName });
          log(`conversation ${conv.id}, which has no folder, moved from channel ${fromName} to ${toName}`);
          fireSessions({ sessionId: conv.id });
          return to;
        }
        if (!persisted) {
          try {
            await from.request('thread/name/set', { threadId: conv.id, name: UNSENT_NAME }, { timeoutMs: 10000 });
          } catch (e) {
            dropTo(to);
            throw notMoved(`Codex did not keep the conversation, which has had no message yet (${(e && e.message) || e})`, e);
          }
        }
        await from.request('thread/unsubscribe', { threadId: conv.id }).catch(() => {});
        /* The other conversations loaded in the same app-server: one the channel started before its settings changed
           (retiring) is not the one it starts now. */
        const others = [...open.values()].some((c) => c !== conv && c._server === from);
        if (!others) {
          const entry = servers.get(fromName);
          if (entry && entry.handle === from) servers.delete(fromName);
          await from.stop();
        } else {
          conv._emit({ type: 'toast', level: 'info', at: Date.now(),
            text: `Moving this conversation to channel ${toName}. Codex on channel ${fromName} lets go of it within about a minute; a message sent meanwhile goes once it has moved.` });
        }
        const waitMs = others ? (Number.isFinite(ctx.moveWaitMs) ? ctx.moveWaitMs : MOVE_WAIT_MS) : 10000;
        let config = null;
        try {
          [config] = await Promise.all([openConfig(to, modelIdOfConv(conv)), prepareWindow(to, conv.cwd)]);
          await resume(to, conv.id, { waitMs, config, raw: true });
        } catch (e) {
          dropTo(to);
          const held = isHeldError(e);
          const why = held ? `Codex on channel ${fromName} did not let go of it within ${seconds(Math.round(waitMs / 1000))}` : `channel ${toName} could not open it (${(e && e.message) || e})`;
          if (others && !from.exited) {
            try {
              const [back] = await Promise.all([openConfig(from, modelIdOfConv(conv)), prepareWindow(from, conv.cwd)]);
              await resume(from, conv.id, { waitMs: 10000, config: back, raw: true });
              loadedAgain(conv, back);
            } catch (x) {
              log(`conversation ${conv.id} could not be taken back on channel ${fromName}: ${(x && x.message) || x}`);
              throw notMoved(why, e, `, but Codex there could not take it back (${(x && x.message) || x})`);
            }
          }
          log(`conversation ${conv.id} not moved from channel ${fromName} to ${toName}: ${(e && e.message) || e}`);
          throw notMoved(why, e, held ? '; try again in a minute' : '');
        }
        loadedAgain(conv, config);
        log(`conversation ${conv.id} moved from channel ${fromName} to ${toName}`);
        fireSessions({ sessionId: conv.id });
        setImmediate(saveAll);
        return to;
      },
      reattach: async () => {
        const to = await server(conv._channel);
        const [config] = await Promise.all([openConfig(to, modelIdOfConv(conv)), prepareWindow(to, conv.cwd)]);
        await resume(to, conv.id, { waitMs: 10000, config });
        loadedAgain(conv, config);
        log(`conversation ${conv.id} resumed after Codex restarted`);
        setImmediate(saveAll);
        return to;
      },
      /* Out of a background read's context, which starts no app-server. */
      relaunch: ({ persisted }) => quiet.exit(() => relaunch(conv, { persisted })),
      startsOnWay: (h) => startsOnWay(h, conv.id),
      /* The checkpoint of the app-server it is loaded in (checkpointOf), for a later conversation host. */
      save: () => { const sv = saverOf(conv && conv._server); if (sv) sv.save(); },
      saveSoon: () => { const sv = saverOf(conv && conv._server); if (sv) sv.saveSoon(); },
      saveAfter: () => { const sv = saverOf(conv && conv._server); if (sv) sv.saveAfter(); },
      /* Whether this engine was closed: it stops its app-servers, and a turn starts on none of them. */
      engineClosed: () => disposed,
      onDispose: (tid) => {
        open.delete(tid);
        missing.forget(tid);
        { const sv = saverOf(conv._server); if (sv) sv.save(); }
        /* One made for a page that waits has no thread to let go of. */
        if (extra.standby !== true) conv._server.request('thread/unsubscribe', { threadId: tid }).catch(() => {});
        if (retiring.has(conv._server)) settleRetired(conv._server);
      },
    });
    conv.engine = ID;
    /* Whether the conversation's program runs now (src/engines/contract.js runsNow): the app-server it is loaded in has
       not exited. */
    conv.runsNow = () => !!conv._server && !conv._server.exited;
    const added = [];
    for (const more of each('conversation', conv)) {
      for (const [k, v] of Object.entries(more || {})) if (!(k in conv)) { conv[k] = v; added.push(k); }
    }
    /* What a window reaches through the conversation host (src/engines/contract.js): the calls it may make, and the
       fields it reads from the host's snap of the conversation. */
    conv.remoteFields = REMOTE_FIELDS.filter((k) => typeof conv[k] === 'function');
    conv.remoteCalls = [...REMOTE_CALLS, ...added].filter((k, i, all) => all.indexOf(k) === i && typeof conv[k] === 'function'
      && !conv.remoteFields.includes(k) && !CONV_HOST_ONLY.includes(k) && !/^(on[A-Z]|_)/.test(k));
    open.set(conv.id, conv);
    { const sv = saverOf(s); if (sv) sv.save(); }
    /* Opened in an app-server its channel's settings changed under while it opened: it goes on in the one they start. */
    if (retiring.has(s)) conv._relaunch();
    /* After the opener's own continuation, which attaches its listeners: microtasks run before setImmediate. */
    const first = early.get(conv.id);
    if (first) { early.delete(conv.id); setImmediate(() => { if (open.get(conv.id) === conv) conv._onNotification('thread/tokenUsage/updated', first); }); }
    return conv;
  }

  /* This window's app-servers that have started, by channel. */
  const ownServers = () => [...servers].filter(([, e]) => e.handle && !e.handle.exited).map(([name, e]) => ({ name, pid: e.handle.pid, info: e.handle.info }));
  const codexHomeOf = (s) => (s && s.info && s.info.codexHome) || baseEnv.CODEX_HOME || '';

  /*
   * The window's channels changed (ctx.onDidChangeChannels), as Claude Code's engine takes the same change. An
   * app-server whose channel would now start Codex otherwise (another program, arguments or variables), or is gone,
   * takes no new turn: the next request for that channel starts one as the settings now say. Each open conversation
   * loaded in the old one goes on in the new one as soon as nothing of its own runs on the old one
   * (conversation.js relaunchNow), and the old one stops once every one of them has let go of it (settleRetired), so a
   * turn running there is not cut off. Each open conversation's pages get its options again, with the channel it reads
   * as now (readsAs), and the account part reads those channels' accounts again (account.js channelsChanged).
   */
  function channelsChanged() {
    if (disposed) return;
    const list = channelsOf();
    const gone = [];
    for (const [key, entry] of [...servers]) {
      const now = list.find((c) => c.name === key);
      if (now && launchKey(now) === launchKey(entry.channel)) continue;
      servers.delete(key);
      gone.push({ key, entry, why: now ? 'its channel now starts Codex otherwise' : 'its channel is gone' });
      /* Read again from the new app-server, the models listed before shown until then. */
      const m = modelsBy.get(key);
      if (m) m.at = 0;
      listHomes.delete(key);
    }
    for (const c of [...open.values()]) {
      const was = c._channel;
      const name = readsAs(c, list);
      /* Its pages list its models again where that channel now starts Codex otherwise, or it reads as another. */
      try { c._channelsChanged(name, gone.some((g) => g.key === name)); } catch (e) { log(`the options of ${c.id}: ${e.message}`); }
      const kept = name !== was ? unsent.get(c.id) : null;
      if (kept) unsent.add(c.id, { ...kept, channel: name });
    }
    for (const { key, entry, why } of gone) {
      const take = (h) => {
        if (!h || h.exited || disposed) return;
        retiring.set(h, entry);
        log(`the app-server ${h.pid} of channel ${key} takes no new turn: ${why}`);
        for (const c of [...open.values()]) if (c._server === h) c._relaunch();
        settleRetired(h);
        watchIdle();
      };
      if (entry.handle) take(entry.handle);
      else entry.ready.then(take, () => {});
    }
    each('channelsChanged', gone.map((g) => g.key));
    fireSessions({});
  }

  /* Codex's home a channel starts Codex with: its CODEX_HOME, else the engine's, else Codex's default. */
  const homeOfChannel = (c) => realPath((c && c.env && c.env.CODEX_HOME) || baseEnv.CODEX_HOME || path.join(ctx.home || os.homedir(), '.codex'));
  /* The channel conversation `c` reads as with the channels `list`, as a Claude Code conversation does
     (claude/channel-pin.js current): its own while the list has it; else the first channel that starts Codex with the
     home its app-server was started with, where Codex keeps its record; else the first. */
  function readsAs(c, list) {
    if (list.some((x) => x.name === c._channel)) return c._channel;
    const e = entryOf.get(c._server);
    const home = e ? homeOfChannel(e.channel) : '';
    const same = home ? list.find((x) => homeOfChannel(x) === home) : null;
    return (same || list[0]).name;
  }

  /* Stops retiring app-server `h` once every open conversation loaded in it has let go of it and nothing waits for an
     answer from it, which the idle sweep (stopIdle) and each conversation that lets go of it ask again. A Promise of
     its stop when it stops now, else null. */
  const settleSoon = new WeakSet();
  function settleRetired(h) {
    const entry = retiring.get(h);
    if (!entry) return null;
    if (h.exited) { retiring.delete(h); return null; }
    const left = leftBy.get(h);
    if ([...open.values()].some((c) => c._server === h && !(left && left.has(c)))) return null;
    if (entry.busy > 0 || h.pending > 0) {
      if (!settleSoon.has(h)) {
        settleSoon.add(h);
        const t = setTimeout(() => { settleSoon.delete(h); settleRetired(h); }, 200);
        if (t.unref) t.unref();
      }
      return null;
    }
    retiring.delete(h);
    log(`stopped the app-server ${h.pid} of channel ${entry.channel.name}, started before its settings changed: no conversation is loaded in it`);
    return Promise.resolve(h.stop()).catch(() => {});
  }

  /*
   * Conversation `conv` goes on in the app-server its channel starts now, leaving one that takes no new turn
   * (conversation.js relaunchNow). One sent no message yet is named first, so that Codex writes it down and the new one
   * can resume it (first-title.js UNSENT_NAME); the old one lets go of it, and stops once no other conversation is
   * loaded in it (settleRetired). While another conversation's turn keeps it running, Codex lets go of this one within
   * about a minute, which a toast says. One with no thread (made for a page that waits, or with no folder) only takes
   * the new app-server. Resolves with the new handle; rejects with words that name the channel.
   */
  async function relaunch(conv, { persisted }) {
    const from = conv._server;
    if (!from.exited && !retiring.has(from)) return from;
    const name = conv._channel;
    const threadless = (typeof conv.standsBy === 'function' && conv.standsBy()) || (typeof conv.sendBlocked === 'function' && !!conv.sendBlocked());
    let held = false;
    if (!from.exited) {
      if (!threadless && !persisted) await from.request('thread/name/set', { threadId: conv.id, name: UNSENT_NAME }, { timeoutMs: 10000 });
      if (!threadless) await from.request('thread/unsubscribe', { threadId: conv.id }).catch(() => {});
      if (!leftBy.has(from)) leftBy.set(from, new Set());
      leftBy.get(from).add(conv);
      const stopping = settleRetired(from);
      if (stopping) await stopping;
      else held = !from.exited;
    }
    const to = await server(name);
    if (threadless) return to;
    if (held && [...open.values()].some((c) => c !== conv && c._server === from && c._runsHere())) {
      conv._emit({ type: 'toast', level: 'info', at: Date.now(),
        text: `Codex on channel ${name} now starts as its settings say. This conversation goes on there once the Codex started before lets go of it, within about a minute; a message sent meanwhile goes then.` });
    }
    const waitMs = held ? (Number.isFinite(ctx.moveWaitMs) ? ctx.moveWaitMs : MOVE_WAIT_MS) : 10000;
    let config = null;
    try {
      [config] = await Promise.all([openConfig(to, modelIdOfConv(conv)), prepareWindow(to, conv.cwd)]);
      await resume(to, conv.id, { waitMs, config, raw: true });
    } catch (e) {
      const why = isHeldError(e) ? `the Codex started before its settings changed did not let go of it within ${Math.round(waitMs / 1000)} s; try again in a minute` : String((e && e.message) || e);
      throw Object.assign(new Error(`This conversation could not go on in Codex as channel ${name} now starts it: ${why}`), { engine: ID, channel: name, cause: e });
    }
    loadedAgain(conv, config);
    log(`conversation ${conv.id} goes on in the app-server ${to.pid} of channel ${name}, started as its settings now say`);
    fireSessions({ sessionId: conv.id });
    setImmediate(saveAll);
    return to;
  }

  /* The channel of this window's app-server that still has `id` loaded, as one does for a while after its tab
     closes, or ''. */
  function ownChannelHolding(id) {
    const own = ownServers();
    if (!own.length) return '';
    const held = lockHolders(id, { codexHome: codexHomeOf(own[0]), proc: ctx.proc || '/proc' });
    for (const pid of held || []) {
      const s = own.find((o) => isUnder(pid, o.pid, { proc: ctx.proc || '/proc' }));
      if (s) return s.name;
    }
    return '';
  }

  /* Throws an `elsewhere` error when another process has `id` loaded: `done` is what would have been done to it. A
     holder letting it go is refused with a word to try again, or passed when `leavingOk`. */
  function refuseHeld(id, s, done, who = 'it', { leavingOk = false } = {}) {
    const h = holderInfo(id, s);
    if (!h || (h.leaving && leavingOk)) return;
    if (h.leaving) {
      throw Object.assign(new EngineError('elsewhere', `Not ${done}: ${who} is still held by ${h.where}, which lets go within about a minute. Try again then.`),
        { engine: ID, retryable: true, where: h.where });
    }
    throw Object.assign(new EngineError('elsewhere', `Not ${done}: ${who} is open in ${h.where}. Close it there first.`), { engine: ID, where: h.where });
  }
  /*
   * The `elsewhere` error for `id` held by `h` (holderInfo), or by a process this system cannot name when `h` is null.
   * It is `retryable`: the elsewhere part (elsewhere.js) watches the conversation and tells onDidChangeSessions listeners
   * { sessionId, released: true } once nothing else holds it.
   */
  function heldError(id, h) {
    const message = !h ? `This conversation is open in another Codex process${seesLocks({ proc: ctx.proc || '/proc' }) ? '' : ', which this system cannot name'}`
      : h.leaving ? `This conversation is still held by ${h.where}. It opens here once that lets go, within about a minute.`
        : `This conversation is open in ${h.where}`;
    each('held', id, h);
    return Object.assign(new EngineError('elsewhere', message), { engine: ID, retryable: true, where: h ? h.where : '' });
  }
  /* The ids of `id`'s sub-agents and theirs, [] when Codex does not list them. */
  async function subAgentsOf(s, id) {
    try {
      const r = await s.request('thread/list', { limit: 100, ancestorThreadId: id, modelProviders: [], sourceKinds: SUBAGENT_SOURCES });
      return ((r && r.data) || []).map((t) => String((t && t.id) || '')).filter((x) => x && x !== id);
    } catch (e) {
      log(`thread/list of ${id}'s sub-agents: ${e.message}`);
      return [];
    }
  }

  /* `id`'s sub-agents and theirs as [{ id, title, running }]: the title its nickname, as Codex's list names a
     sub-agent, else its name or first words; `running` while Codex reports it active. [] when Codex does not list
     them. */
  async function subAgentThreadsOf(s, id) {
    try {
      const r = await s.request('thread/list', { limit: 100, ancestorThreadId: id, modelProviders: [], sourceKinds: SUBAGENT_SOURCES });
      return ((r && r.data) || []).filter((t) => t && t.id && String(t.id) !== id).map((t) => ({ id: String(t.id),
        title: String(t.agentNickname || t.name || t.preview || t.id).split('\n')[0].slice(0, 100), running: !!(t.status && t.status.type === 'active') }));
    } catch (e) {
      log(`thread/list of ${id}'s sub-agents: ${e.message}`);
      return [];
    }
  }

  /* What other than this window's own app-servers, on any channel, holds `id` (holders.js holderOfThread): null when
     nothing does, or when this system cannot tell before trying and no window's host record says. The host records are
     not judged by their age while this window has just woken with the machine, as the elsewhere part tells (waking()),
     and the time is ctx.now() when given, as the parts take it. */
  function holderInfo(id, s) {
    const records = features.find((f) => f && typeof f.waking === 'function');
    return holderOfThread(id, { codexHome: codexHomeOf(s), proc: ctx.proc || '/proc', exclude: ownServers().map((o) => o.pid).concat(s ? [s.pid] : []),
      hostPid, hosts: dataDir ? path.join(dataDir, HOSTS_DIR) : '', home: ctx.home || os.homedir(), alive: ctx.alive || pidAlive,
      now: typeof ctx.now === 'function' ? ctx.now() : Date.now(), waking: !!records && records.waking() });
  }
  /* The unsent entry of `id` (unsent-ids.js), or null when it has none or Codex has kept the conversation since: an
     entry stays until the conversation is opened again here, and the windows share them, so one whose first message
     was sent is still there. */
  async function stillUnsent(id, s) {
    const kept = unsent.get(id);
    if (!kept) return null;
    try { await s.request('thread/read', { threadId: id, includeTurns: false }); } catch (_) { return kept; }
    unsent.drop(id);
    return null;
  }
  /* Where another process has `id` loaded, or '' when none does, when its holder is letting it go, or when this system
     cannot tell before trying. */
  function holderOf(id, s) {
    const h = holderInfo(id, s);
    return h && !h.leaving ? h.where : '';
  }

  /*
   * Conversation `id` with no folder (no-folder.js) on handle `s` of channel `channelName`: no thread is started, and
   * it takes the model and effort asked for, else config.toml's, else model/list's default, and the approval mode a
   * new conversation starts with. `opts` are createSession's, or the unsent entry it was kept with. One made for a page
   * that waits for its first message (opts.standby) is not kept, nothing opening it again, unless opts.reopens asks for
   * that, as for a tab.
   */
  async function folderless(s, channelName, id, opts = {}) {
    await Promise.all([modelList(s).catch((e) => log(`model/list: ${e.message}`)), collabList(s)]);
    if (!s._noFolderConfig) s._noFolderConfig = s.request('config/read', {}).then((r) => (r && r.config) || {}, (e) => { log(`config/read: ${e.message}`); return {}; });
    const config = await s._noFolderConfig;
    const { model, effort } = await startChoice(s, channelName, config, opts);
    const approval = await startSettings(s, '');
    const policy = approval ? { approvalPolicy: approval.approvalPolicy, approvalsReviewer: approval.approvalsReviewer, sandbox: null, profile: approval.permissions }
      : config.approval_policy ? { approvalPolicy: config.approval_policy, sandbox: null } : null;
    const conv = wrap(s, channelName, { id, cwd: '', name: null, preview: '', model, reasoningEffort: effort }, { model, effort, policy, noFolder: noFolder.NO_FOLDER });
    if (opts.standby !== true || opts.reopens === true) unsent.add(id, { cwd: '', channel: channelName, model: opts.model ? String(opts.model).replace(/^codex\//, '') : '', effort: opts.effort, temporary: opts.temporary === true });
    return conv;
  }

  /*
   * A conversation in folder `cwd` on handle `s` of channel `channelName` for a page that waits for its first message
   * (createSession opts.standby): no thread is started and nothing of it is kept. It takes the model and effort a new
   * conversation starts with (startChoice(), new-choice.js), which config.toml for the folder decides unless they are
   * asked for: it is made only once Codex has given config.toml, so that its page never names a model config.toml does
   * not name, and not at all where Codex did not answer (configReading()); the approval mode a new conversation starts
   * with, else, where config.toml sets how Codex asks, the settings it sets, which Codex reports for a thread it starts
   * there; and the memory switches of config.toml with the ones picked last for a new conversation, as createSession
   * gives them to thread/start. A mode or memory switch picked on it is kept for the next new conversation, as on any
   * conversation before its first message; the window starts that one for the message (conversation.js standsBy).
   * opts.id, the id it had, is the one it is made with again (session() of one kept with opts.reopens).
   */
  async function standby(s, channelName, cwd, opts = {}) {
    const [, , read] = await Promise.all([modelList(s).catch((e) => log(`model/list: ${e.message}`)), collabList(s), configReading(s, cwd)]);
    if (read.error) throw new Error(`Codex did not give its settings for this folder (${read.error.message}). Try again.`);
    const config = read.config;
    const own = config || {};
    const { model, effort } = await startChoice(s, channelName, own, opts);
    const approval = await startSettings(s, cwd);
    const fromConfig = !approval && (own.approval_policy != null || own.sandbox_mode != null) ? configSettings(own) : null;
    const policy = approval ? { approvalPolicy: approval.approvalPolicy, approvalsReviewer: approval.approvalsReviewer, sandbox: null, profile: approval.permissions }
      : fromConfig ? { approvalPolicy: fromConfig.approvalPolicy, approvalsReviewer: fromConfig.approvalsReviewer, sandbox: fromConfig.sandbox } : null;
    const picked = opts.memories && typeof opts.memories === 'object' ? opts.memories : readMemories();
    const memories = { ...memoriesOfConfig(config), ...(picked || {}) };
    const id = typeof opts.id === 'string' && THREAD_ID.test(opts.id) ? opts.id : noFolder.threadId();
    return wrap(s, channelName, { id, cwd, name: null, preview: '', model, reasoningEffort: effort }, { model, effort, policy, memories, standby: true });
  }

  /* ---------- handing app-servers over from one conversation host to the next ---------- */

  /* Set by suspendNow(), with the pids of the app-servers it left running. */
  let suspended = false;
  const leftRunning = [];
  /* Whether conversation `c` has something going in its app-server that stopping it would cut off: a turn, a request
     that starts one on its way, messages in Codex's queue, work left running, a request waiting for an answer, a
     sub-agent's turn (conversation.js runsHere), or an active goal (Codex starts the goal's next turn by itself). */
  function keepsRunning(c) {
    try { if (typeof c._runsHere === 'function' && c._runsHere()) return true; } catch (_) { /* as if not */ }
    try { const g = typeof c.goal === 'function' ? c.goal() : null; return !!g && g.status === 'active'; } catch (_) { return false; }
  }
  /*
   * The conversation host hands over (suspend()). Each app-server that runs in a runner and has a busy conversation
   * (keepsRunning) stays up for the next host: it gets a last checkpoint marked `suspended`, its conversations are
   * released (conversation.js letGo(): no thread/unsubscribe, nothing more reported), and its runner is detached with
   * the app-server's input left open. Every other app-server is stopped after its conversations are released the same
   * way. No app-server starts after this. The engine's parts stop as they do when it is closed, or as their own
   * suspend() says.
   */
  async function suspendNow() {
    if (disposed) return;
    suspended = true;
    disposed = true;
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    if (channelSub && typeof channelSub.dispose === 'function') { try { channelSub.dispose(); } catch (_) { /* gone */ } }
    const entries = [...servers.values()];
    servers.clear();
    for (const e of entries) if (!e.handle) e.ready.then((h) => h.stop(), () => {});
    const handles = [...new Set([...entries.map((e) => e.handle).filter(Boolean), ...retiring.keys()])];
    retiring.clear();
    for (const h of handles) {
      const sv = saverOf(h);
      const convs = [...open.values()].filter((c) => c._server === h);
      const going = convs.filter(keepsRunning);
      let left = false;
      if (going.length && !h.exited && h.durable) {
        const st = checkpointOf(h);
        if (st) { st.suspended = true; left = h.checkpoint(st); }
      }
      if (sv) sv.stop();
      for (const c of convs) { try { c._letGo(); } catch (e) { log(`letting go of ${c.id}: ${e.message}`); } }
      if (left) {
        h.detach();
        leftRunning.push(Number(h.pid));
        log(`app-server ${h.pid} is left running for the next conversation host with ${convs.length} conversation(s), ${going.length} of them with something going: ${going.map((c) => c.id).join(', ')}`);
      } else Promise.resolve(h.stop()).catch(() => {});
    }
    for (const f of features) {
      const fn = f && (typeof f.suspend === 'function' ? f.suspend : typeof f.dispose === 'function' ? f.dispose : null);
      if (fn) { try { fn.call(f); } catch (e) { log(`suspend: ${e.message}`); } }
    }
    /* One tick, so that the send() calls letGo() ended can answer their windows before the host closes their records. */
    await new Promise((r) => setImmediate(r));
  }

  /*
   * Takes on the app-servers an earlier conversation host left running (adopt()): `children` are its runners
   * (src/agent-host/runners.js inventory()), each with its saved checkpoint in `kept` (checkpoint.js). One whose
   * checkpoint this engine cannot use, or that has no conversation left to take on, is stopped. Each other one becomes
   * its channel's app-server again if the channel still starts Codex the same way and has no app-server yet. Otherwise
   * it takes no new turn (retiring), and its conversations move to the channel's current app-server as soon as none of
   * their work runs on the old one. Each conversation of its checkpoint comes back open, as the earlier host had it.
   * Resolves { conversations: [{ conv, replaysTurn } or { conv, resumesAt }], start() }: replaysTurn names the turn its
   * checkpoint has running, which is told again from its first event ('' for none); resumesAt, given instead to one
   * with no turn running whose checkpoint has a mark of the conversation host's journal, where this host keeps one, is
   * that mark: the host cuts the journal there, and what came after it is told again as the output is read on, the
   * checkpoint having been written whether or not the earlier host handed over. start() quietly re-sends the open
   * requests that predate the replayed output, and replays each app-server's output from the earliest byte one of its
   * conversations needs.
   */
  async function adoptNow(children = []) {
    const list = Array.isArray(children) ? children : [];
    const taken = [];
    for (const child of list) {
      const why = disposed ? 'the engine is closed' : !child || typeof child.follow !== 'function' ? 'it cannot be followed' : checkpoint.unusable(child.kept);
      const threads = why ? [] : checkpoint.threadsOf(child.kept).filter((t) => !open.has(String(t.thread.id)));
      if (why || !threads.length) {
        log(`stopping the app-server ${(child && child.pid) || ''} an earlier host left: ${why || 'it has no conversation to take on here'}`);
        try { if (child) child.stop(3000); } catch (_) { /* gone */ }
        continue;
      }
      taken.push({ child, kept: child.kept, threads });
    }
    const out = [];
    const adopted = [];
    for (const { child, kept, threads } of taken) {
      const replayTo = Math.max(0, Number(kept.offset) || 0);
      const from = Math.min(replayTo, ...threads.map((t) => (Number(t.turnFrom) >= 0 ? Number(t.turnFrom) : replayTo)));
      const now = channelsOf().find((c) => c.name === kept.channel) || null;
      const key = now ? now.name : String(kept.channel || pick().name);
      const same = !!now && launchKey(now) === kept.launch && !servers.has(key);
      const entry = { channel: now || { name: key, program: '', args: [], env: {} }, ready: null, handle: null, usedAt: Date.now() };
      const a = { child, kept, threads, from, replayTo, entry, key, same, handle: null, convs: [], early: [], waits: [], caught: false, marked: 0 };
      let handle = null;
      handle = adoptAppServer(child, { offset: from, nextId: (Number(kept.nextId) || 1) + checkpoint.ID_GAP, info: kept.info, log,
        onNotification: (method, p) => route(method, p, key, handle), onRequest: (method, p, id) => routeRequest(method, p, id, handle),
        onExit: exitOf(entry, key), afterLine: () => { if (!a.caught && handle && handle.rpc.offset >= replayTo) caughtUp(a); } });
      handle._replayTo = replayTo;
      a.handle = handle;
      takeHandle(handle, entry, key);
      entry.ready = Promise.resolve(handle);
      const sv = saverOf(handle);
      if (sv) sv.hold();
      if (same) servers.set(key, entry);
      for (const t of threads) {
        const thread = { ...t.thread, turns: [] };
        try { await Promise.all(each('beforeOpen', handle, thread)); } catch (e) { log(`beforeOpen of ${thread.id}: ${e.message}`); }
        const conv = wrap(handle, key, thread, { existing: true, model: (t.now && t.now.model) || thread.model || '', effort: (t.now && t.now.effort) || '', policy: (t.now && t.now.policy) || null,
          collaborationMode: t.now && t.now.collab === 'plan' ? { mode: 'plan' } : null, memories: (t.now && t.now.memories) || null, held: heldSettings.get(thread.id) });
        const { early, reqs } = conv._takeOver(t, { replayTo });
        missing.attach(conv);
        a.convs.push(conv);
        for (const ask of early) a.early.push({ conv, ask });
        for (const r of reqs) a.waits.push(waitFor(a, conv, r));
        const turn = t.turn && t.turn.turnId ? String(t.turn.turnId) : '';
        const mark = !turn && typeof ctx.journalMark === 'function' && t.mark && typeof t.mark === 'object' ? t.mark : null;
        if (mark) a.marked += 1;
        out.push(mark ? { conv, resumesAt: mark } : { conv, replaysTurn: turn });
      }
      if (!same) retiring.set(handle, entry);
      each('adoptedHost', { hostPid: Number(kept.hostPid) || 0, pid: child.pid, threads: a.convs.map((c) => c.id) });
      adopted.push(a);
      const unread = Number(child.outputSize) > replayTo ? `; it wrote ${Number(child.outputSize) - replayTo} byte(s) while no host read it` : '';
      const how = child.handedOver === true ? ' as it handed over' : child.handedOver === false ? ' without handing it over' : '';
      log(`took on the app-server ${child.pid} of channel ${key} an earlier host left${how}${same ? '' : ', which takes no new turn here'}, with ${a.convs.length} conversation(s)${a.marked ? ` (${a.marked} back from their journal marks)` : ''}, reading its output again from byte ${from} (to ${replayTo})${unread}`);
    }
    if (adopted.length) watchIdle();
    return {
      conversations: out,
      start: () => {
        for (const a of adopted) {
          const h = a.handle;
          for (const { conv, ask } of a.early) {
            conv._restoreAsk(ask).then((r) => h.rpc.reply(ask.rpcId, r), (e) => h.rpc.replyError(ask.rpcId, e)).catch(() => {});
          }
          a.child.on('gap', (g) => onGap(a, g));
          a.child.follow(a.from);
          if (a.from >= a.replayTo) caughtUp(a);
        }
      },
    };
  }
  /* Once an app-server taken on has been read up to where the earlier host left it, how long a request that host sent
     may go unanswered before it counts as never written (conversation.js reqUnanswered()). */
  const RECOVER_MS = Number.isFinite(ctx.recoverMs) ? ctx.recoverMs : 30000;
  /* Waits for the answer to request `r`, which an earlier host sent for `conv` on app-server `a`. Replayed or still to
     come, the answer goes to the conversation as it went to that host (conversation.js reqAnswered()). */
  function waitFor(a, conv, r) {
    const w = { r, conv, answered: false, at: 0 };
    const h = a.handle;
    const starts = startsBy.get(h);
    const counts = STARTS.has(r.method) && starts;
    if (counts) starts.set(conv.id, (starts.get(conv.id) || 0) + 1);
    const done = () => { if (!counts) return; const n = (starts.get(conv.id) || 1) - 1; if (n > 0) starts.set(conv.id, n); else starts.delete(conv.id); };
    h.rpc.expect(r.id, r.method, { onAnswer: (at) => { w.at = at; } }).then(
      (value) => { w.answered = true; done(); conv._reqAnswered(r, { ok: true, value, at: w.at, old: w.at < a.replayTo }); },
      (e) => { w.answered = true; done(); if (!h.exited && !h.detached) conv._reqAnswered(r, { ok: false, value: e, at: w.at, old: w.at < a.replayTo }); },
    ).catch((e) => log(`the answer to ${r.method} an earlier host sent for ${conv.id}: ${(e && e.stack) || e}`));
    return w;
  }
  /*
   * The runner of app-server `a` no longer keeps its output from where it was asked for, but from `g.at` on (a gap):
   * the output is read on from there. A conversation whose running turn began before that byte has that turn rebuilt
   * from Codex's record instead (conversation.js tellFromRecord()); its lines are held back until then and taken in
   * order afterwards, and the requests still open in that turn are asked again. What was lost of a conversation with no
   * turn running is only logged: the earlier host read it.
   */
  function onGap(a, g) {
    const lostAt = Math.max(0, Number(g && g.at) || 0);
    const h = a.handle;
    if (!h || lostAt <= a.from) return;
    h.rpc.jumpTo(lostAt);
    log(`the output of the app-server ${h.pid} taken on is kept from byte ${lostAt} on, not from ${a.from}`);
    if (!h._held) h._held = new Map();
    for (const c of a.convs) {
      if (!(c._skipBefore() < lostAt) || !c.turnRunning) continue;
      const lines = [];
      h._held.set(c.id, lines);
      log(`conversation ${c.id}: the start of its turn is no longer kept with the output; it is told from Codex's record`);
      c._tellFromRecord({ replayTo: Math.max(a.replayTo, lostAt) }).then((open) => {
        for (const ask of open) c._askAgain(ask).then((r) => h.rpc.reply(ask.rpcId, r), (e) => h.rpc.replyError(ask.rpcId, e)).catch(() => {});
      }, (e) => log(`telling the turn of ${c.id} from Codex's record: ${(e && e.message) || e}`)).then(() => {
        h._held.delete(c.id);
        for (const go of lines.splice(0)) { try { go(); } catch (e) { log(`a line held for ${c.id}: ${(e && e.message) || e}`); } }
      });
    }
    if (lostAt >= a.replayTo) caughtUp(a);
  }
  /* Called once the replay of app-server `a` reaches where the earlier host stopped reading. Its conversations go on as
     their lines come, its checkpoint is written again, and what may have changed while no host was reading is fetched:
     the commands left running and Codex's queue of each conversation. If it takes no new turn here, its conversations
     move to the channel's current app-server as soon as none of their work runs on it. */
  function caughtUp(a) {
    if (a.caught) return;
    a.caught = true;
    for (const c of a.convs) { try { c._caughtUp(); } catch (e) { log(`${c.id} caught up: ${e.message}`); } }
    const sv = saverOf(a.handle);
    if (sv) sv.release();
    const waits = a.waits.filter((w) => !w.answered);
    if (waits.length) {
      const t = setTimeout(() => { for (const w of waits) if (!w.answered && open.get(w.conv.id) === w.conv) w.conv._reqUnanswered(w.r).catch(() => {}); }, RECOVER_MS);
      if (t.unref) t.unref();
    }
    for (const c of a.convs) {
      if (open.get(c.id) !== c) continue;
      Promise.resolve().then(() => c.checkBackground()).catch((e) => log(`the background work of ${c.id}: ${e.message}`));
      Promise.resolve().then(() => c._refreshQueue()).catch((e) => log(`the queue of ${c.id}: ${e.message}`));
      if (retiring.has(a.handle)) c._relaunch();
    }
    log(`the app-server ${a.handle.pid} taken on is read up to where the earlier host left it`);
  }

  const engine = {
    id: ID,
    label: LABEL,
    /* Each conversation sends `pending` once its turn is over (pending.js), so the conversation host may close it. */
    reportsPending: true,
    loginArgs: ['login'],
    program,
    async owns(id) {
      if (!THREAD_ID.test(String(id || ''))) return false;
      if (open.has(id) || unsent.get(id)) return true;
      try { const s = await server(); await s.request('thread/read', { threadId: id, includeTurns: false }); return true; } catch (_) { return false; }
    },
    /* The conversations of the window's folders opts.folders, read by the session list's part of the engine
       (src/engines/codex/session-list.js), each with the fields the other parts add and the channel it last ran on. */
    /* opts.background: a listing for the conversation host's own parts, which starts no app-server (with none
       running, the rows the last listing gave, marked as not asked of Codex, src/list-wanted.js NOT_ASKED: none
       before the first listing, and those of other folders after one) and does not keep one running (SERVER_IDLE_MS). */
    /* opts.hostPid: the extension host of the window asking, whose Codex panel a conversation held there is in
       (holders.js forWindow); the listing itself is shared by every window. */
    listSessions(opts = {}) {
      const { background, hostPid: asker, ...o } = opts && typeof opts === 'object' ? opts : {};
      const mine = (rows) => forWindow(rows, asker);
      const entry = servers.get(pick().name);
      if (background !== true) {
        /* Nothing changed since the last listing (quietRows): its rows, with no app-server started or kept. */
        return quietRows(o).then((kept) => {
          if (kept) return mine(marked(kept));
          const now = servers.get(pick().name);
          if (now) now.usedAt = Date.now();
          return listShared(o, listNow).then(mine);
        });
      }
      if (!entry) return Promise.resolve(notAsked(mine(marked(lastListed(o)))));
      return quietly(() => listShared(o, listNow)).then(mine);
    },
    /* The app-servers running, as the idle sweep sees them (stopIdle): [{ channel, pid, usedAt }], `usedAt` the time
       something other than a background read last used it. */
    appServers() {
      return [...servers].filter(([, e]) => e.handle && !e.handle.exited).map(([channel, e]) => ({ channel, pid: e.handle.pid, usedAt: e.usedAt }));
    },
    onDidChangeSessions(fn) { sessionListeners.add(fn); return { dispose: () => sessionListeners.delete(fn) }; },
    /*
     * The approval settings a new conversation in folder `cwd` starts with when no mode is asked for, as createSession()
     * starts one on the first channel: those of the mode startUnder() picks (the mode picked last, else Ask for
     * approval, as the requirements for the folder allow), else, where it leaves them to config.toml, config.toml's own
     * approval policy and sandbox, as Codex applies them (permission-picks.js configSettings): { approvalPolicy,
     * approvalsReviewer, sandbox, profile? }, as a conversation's policy() gives them. Null with no folder, and where
     * config.toml gives neither an approval policy nor a sandbox (only a permission profile, whose settings only the
     * thread Codex starts reports). The conversation host reads it for a scheduled task that starts such conversations
     * (src/agent-host/main.js codexStartsIn); no window calls it.
     */
    async newConversationPolicy({ cwd: folder = '' } = {}) {
      const cwd = String(folder || '');
      if (!cwd || cwd === '/') return null;
      const channel = pick();
      const s = await server(channel.name);
      const [, picks] = await Promise.all([modelList(s).catch((e) => log(`model/list: ${e.message}`)), readPicks(s, cwd)]);
      const own = (await folderConfig(s, cwd)) || {};
      const choice = await startChoice(s, channel.name, own, {});
      const approval = startUnder(await startSettings(s, cwd), picks, choice.model);
      if (approval) return { approvalPolicy: approval.approvalPolicy, approvalsReviewer: approval.approvalsReviewer, sandbox: null, profile: approval.permissions };
      if (own.approval_policy == null && own.sandbox_mode == null) return null;
      const c = configSettings(own);
      return { approvalPolicy: c.approvalPolicy, approvalsReviewer: c.approvalsReviewer, sandbox: c.sandbox };
    },
    /* With no folder, as when the window has none open, the conversation is one whose messages are refused, as Codex's
       panel refuses them ("Please open a folder or workspace to continue"), and no thread is started for it: Codex
       would run it in the app-server's own working folder, which is the extension host's (no-folder.js). With
       opts.standby, for a page that waits for its first message, no thread is started (standby()), and the session
       list is not told of it; with opts.reopens as well, for a page VS Code brings back after a restart as it does a
       tab, it is kept with the ones sent no message, and session() makes it again as it was, with no thread. One
       started in place of such a one, opts.replaces naming it, takes its record away. With opts.goal, for one started
       for a goal, its thread keeps Codex's goal tools, which a new thread has off while Persistent mode stands for Goal. */
    async createSession(folder, opts = {}) {
      const cwd = String(folder || '');
      const channel = pick(opts.channel);
      const s = await server(channel.name);
      const replaced = typeof opts.replaces === 'string' ? unsent.get(opts.replaces) : null;
      if (replaced && replaced.standby === true) unsent.drop(opts.replaces);
      if (!cwd || cwd === '/') {
        const conv = await folderless(s, channel.name, noFolder.threadId(), opts);
        if (opts.standby !== true) fireSessions({ sessionId: conv.id });
        return conv;
      }
      if (opts.standby === true) {
        const conv = await standby(s, channel.name, cwd, opts);
        if (opts.reopens === true) {
          unsent.add(conv.id, { cwd, channel: channel.name, model: opts.model ? String(opts.model).replace(/^codex\//, '') : '', effort: opts.effort, temporary: false, standby: true });
        }
        return conv;
      }
      /* The conversation's thread starts once Codex has given its requirements and permission profiles for the folder
         too, as Codex's composer sends a new chat's first message only then, so that it starts in the mode they allow
         (startUnder()). */
      const [, , here, picks] = await Promise.all([modelList(s).catch((e) => log(`model/list: ${e.message}`)), collabList(s), prepareWindow(s, cwd), readPicks(s, cwd)]);
      const own = await folderConfig(s, cwd);
      /* The page that waited for this message (opts.replaces), whose effort is taken when the options give none. */
      const waited = typeof opts.replaces === 'string' ? open.get(opts.replaces) : null;
      const waitedEffort = !opts.effort && waited && typeof waited.standsBy === 'function' && waited.standsBy() && typeof waited._effort === 'function'
        && modelIdOfConv(waited) === String(opts.model || '').replace(/^codex\//, '') ? String(waited._effort() || '') : '';
      const choice = await startChoice(s, channel.name, own, { model: opts.model, effort: opts.effort || waitedEffort, effortFor: opts.effortFor });
      /* The effort set for new conversations or used last with the model, which config.toml would otherwise replace. */
      const keptEffort = choice.kept === true ? String(choice.effort || '') : '';
      /* A temporary conversation is an ordinary thread (src/engines/codex/temporary.js); only the record of the ones
         sent no message says it was started as one. With no model asked for, Codex runs config.toml's for the folder,
         and model/list's default only when that names none; where config.toml's gives way to the default (startChoice()),
         the default is asked for. */
      const model = opts.model ? String(opts.model).replace(/^codex\//, '') : choice.replaced ? choice.model : '';
      const def = modelsHere(s).find((m) => m && m.isDefault);
      const runsOn = model || (here && here.model) || (def ? String(def.model || def.id || '') : '');
      const config = await openConfig(s, runsOn);
      const approval = startUnder(await startSettings(s, cwd), picks, model || choice.model);
      /* The memory switches of the new conversation, as Codex's panel gives those of its composer with thread/start:
         opts.memories, else the ones picked last for a new conversation; none given, Codex takes config.toml's. */
      const picked = opts.memories && typeof opts.memories === 'object' ? opts.memories : readMemories();
      const memories = { ...memoriesOfConfig(await folderConfig(s, cwd)), ...(picked || {}) };
      const memoryConfig = picked ? { 'memories.generate_memories': memories.generateMemories !== false, 'memories.use_memories': memories.useMemories !== false } : null;
      const withMemories = memoryConfig ? { ...(config || {}), ...memoryConfig } : config;
      const withEffort = keptEffort ? { ...(withMemories || {}), model_reasoning_effort: keptEffort } : withMemories;
      /* While Persistent mode stands for Goal (model-offers.js), the thread starts with Codex's goal tools off, as
         Codex's composer starts a new chat then and its terminal interface a fresh thread; not one started for a goal
         (opts.goal), which needs them. Threads opened again and forked keep what they have. */
      const offers = features.find((f) => f && typeof f.persistentGoal === 'function');
      const goalsOff = opts.goal !== true && !!offers && await offers.persistentGoal({ channel: channel.name, model: runsOn });
      const startConfig = goalsOff ? withoutGoalTools(withEffort) : withEffort;
      const r = await s.request('thread/start', { cwd, ...(model ? { model } : {}), ...(startConfig ? { config: startConfig } : {}), ...(approval || {}),
        ...(opts.threadSource ? { threadSource: String(opts.threadSource) } : {}) });
      noteModel(r.thread && r.thread.id, r.model || model);
      /* A model Codex does not list runs at the effort new-choice.js picks for a new conversation (the waiting page's,
         where it had one), which each turn then carries. */
      const effort = opts.effort || keptEffort || r.reasoningEffort || newChoice({ asked: r.model || model || choice.model, askedEffort: choice.effort, config: own, models: modelsHere(s) }).effort || '';
      const conv = wrap(s, channel.name, r.thread, { model: r.model || model, effort, policy: policyOf(r), config, memories, picks, picksRead: true });
      if (r && 'serviceTier' in r) each('tierOpened', conv.id, r.serviceTier);
      unsent.add(conv.id, { cwd, channel: channel.name, model, effort: opts.effort || keptEffort, temporary: opts.temporary === true });
      fireSessions({ sessionId: conv.id });
      return conv;
    },
    /*
     * A conversation whose holder is letting it go (the app-server of this window before a reload, or of a window that
     * closed it) is waited for. Without a lock list to read, one no host record explains is refused at the app-server's
     * first refusal: its holder is as likely the terminal interface as a window that went away. opts.folders, the
     * folders of the window that opens it, are where one whose own folder is gone goes on (missing-cwd.js), also when
     * it is already open here with none to go on in.
     */
    async session(id, opts = {}) {
      if (open.has(id)) {
        const conv = open.get(id);
        await missing.reopened(conv, opts.folders).catch((e) => log(`the folder of ${id}: ${e.message}`));
        return conv;
      }
      const keptEntry = unsent.get(id);
      /* One made for a page that waits for its first message and kept to open again (createSession opts.reopens). */
      const waited = !!keptEntry && keptEntry.standby === true && !noFolder.folderless(keptEntry);
      const channel = pick(((noFolder.folderless(keptEntry) || waited) && keptEntry.channel) || ownChannelHolding(id) || opts.channel);
      const s = await server(channel.name);
      /* One started with no folder has no thread to resume: it opens again as it was (no-folder.js). */
      if (noFolder.folderless(keptEntry)) return folderless(s, channel.name, id, keptEntry);
      /* Nor has one that waited for its first message: it is made again as it was, with the id it had. */
      if (waited) return standby(s, channel.name, String(keptEntry.cwd), { id, model: keptEntry.model, effort: keptEntry.effort });
      const kept = await stillUnsent(id, s);
      const h = kept ? null : holderInfo(id, s);
      if (h && !h.leaving) throw heldError(id, h);
      /* Codex's models are listed on the side: a conversation opens while they load, as on Codex's page, and has its
         efforts once they come (modelList). */
      modelList(s).catch((e) => log(`model/list: ${e.message}`));
      await Promise.all([collabList(s), opts.cwd ? prepareWindow(s, opts.cwd) : null]);
      /* Its memory switches as config.toml gives them, read while it opens: Codex reports neither for a conversation
         it opens. */
      const folderRead = folderConfig(s, String(opts.cwd || ''));
      const waitMs = h ? (Number.isFinite(ctx.leavingWaitMs) ? ctx.leavingWaitMs : LEAVING_WAIT_MS)
        : kept || seesLocks({ proc: ctx.proc || '/proc' }) ? (Number.isFinite(ctx.openWaitMs) ? ctx.openWaitMs : OPEN_WAIT_MS) : 0;
      if (h) log(`opening ${id}: still held by ${h.where}; waiting up to ${Math.round(waitMs / 1000)} s for it to let go`);
      /* Without its turns, which history() reads when the page asks for them. */
      let r;
      let config = null;
      const again = async () => { config = await openConfig(s, await modelOf(s, id)); return resume(s, id, { cwd: opts.cwd || '', waitMs, config }); };
      opening.add(id);
      try {
        r = await again().catch(async (e) => {
          /* A sub-agent Codex loads only with the conversation that started it opens unloaded (subagent-open.js). */
          for (const instead of await Promise.all(each('resumeFailed', s, id, e))) if (instead) return instead;
          if (!ARCHIVED.test(String((e && e.message) || ''))) throw e;
          /* Opened from Agent Tower's list, where Codex's archive is imported: it leaves Codex's archive to open. One
             Codex will not take out is listed in the log, and the error carries the warning that says so, as the
             one that counts what could not be unarchived and points to the log. */
          try {
            await s.request('thread/unarchive', { threadId: id });
          } catch (x) {
            const reason = String((x && x.message) || x || 'Codex refused');
            const r0 = await s.request('thread/read', { threadId: id, includeTurns: false }).catch(() => null);
            const t0 = (r0 && r0.thread) || {};
            const name = String(t0.name || t0.preview || id).split('\n')[0].slice(0, 200);
            log(`Could not unarchive:\n  "${name}" (${id}): ${reason}`);
            throw Object.assign(new Error(`Codex could not take this conversation out of its archive: ${reason}`), { engine: ID, detail: { warning: unarchiveWarning(1), reason } });
          }
          log(`conversation ${id} taken out of Codex's archive to open it`);
          fireSessions({ sessionId: id });
          return again();
        });
      } catch (e) {
        /* No record of it where every channel keeps its conversations: Codex has none of that id (contract.js
           `absent`). A channel of another CODEX_HOME may keep it, and then that cannot be told. */
        if (!kept && NO_RECORD.test(String((e && e.message) || '')) && e && typeof e === 'object') {
          const home = homeOfChannel(channel);
          if (channelsOf().every((c) => homeOfChannel(c) === home)) { try { e.absent = true; } catch (_) { /* a frozen error stays as it is */ } }
        }
        if (!kept || !NO_RECORD.test(String((e && e.message) || ''))) throw e;
        unsent.drop(id);
        throw Object.assign(new EngineError('notKept', 'Codex keeps a conversation only once its first message is sent, and this one had none'), { engine: ID, temporary: kept.temporary });
      }
      unsent.drop(id);
      noteModel(id, r.model);
      await Promise.all(each('beforeOpen', s, r.thread));
      opening.delete(id);
      /* Its name from Codex's session index when Codex's database row has none (src/engines/codex/items.js). */
      const thread = named(r.thread, codexHomeOf(s));
      const recorded = thread ? thread.cwd : '';
      await missing.opened(s, id, thread, { folders: opts.folders, codexHome: codexHomeOf(s) });
      if (thread && thread.cwd && thread.cwd !== recorded) { folderNow.delete(String(id)); fireSessions({ sessionId: id }); }
      const heldPicks = heldSettings.get(id);
      const conv = wrap(s, channel.name, thread, { existing: true, model: r.model, effort: r.reasoningEffort || '', policy: policyOf(r), config, collaborationMode: r.collaborationMode || null,
        memories: memoriesOfConfig(await folderRead), held: heldPicks });
      /* A speed picked but not yet applied by Codex is the one the conversation runs at from its next turn. */
      if (heldPicks && 'serviceTier' in heldPicks) each('tierOpened', conv.id, heldPicks.serviceTier);
      else if (r && 'serviceTier' in r) each('tierOpened', conv.id, r.serviceTier);
      /* Its last activity is when its last turn read ended, as its row of the session list has it (session-list.js), or
         that of its record when none is read, until a message is sent or answered: opening it again is no activity of
         its own. */
      const ends = (thread && Array.isArray(thread.turns) ? thread.turns : []).map((x) => secondsToMs(x && x.completedAt)).filter((x) => x > 0);
      const since = (ends.length ? Math.max(...ends) : 0) || secondsToMs(thread && thread.recencyAt) || secondsToMs(thread && thread.updatedAt);
      if (since && !('lastActiveAt' in conv)) {
        Object.defineProperty(conv, 'lastActiveAt', { get: () => Math.max(since, Number(conv.lastUserAt) || 0, Number(conv.lastReplyAt) || 0), enumerable: true, configurable: true });
      }
      missing.attach(conv);
      conv.on((ev) => { if (ev && ev.type === 'other' && ev.kind === 'cwdMissing' && ev.detail && ev.detail.to) { folderNow.delete(String(id)); fireSessions({ sessionId: id }); } });
      return conv;
    },
    async runningElsewhere(id) {
      if (open.has(id) || (unsent.get(id) && await stillUnsent(id, await server()))) return '';
      const entry = servers.get(pick().name);
      const h = holderInfo(id, entry && entry.handle);
      if (!h || h.leaving) return '';
      each('held', id, h);
      return h.where;
    },
    async listModels() {
      const s = await server();
      return (await modelList(s)).map(withWindow);
    },
    async defaultModel() {
      const s = await server();
      const list = await modelList(s);
      const m = list.find((x) => x.isDefault);
      return m ? withWindow(m) : null;
    },
    canRename: () => true,
    async renameSession(id, title) {
      const s = await server();
      /* Codex renames a conversation another process holds, so the name is set whoever has it open, and only Codex's
         own refusal is passed on. */
      const params = { threadId: id, name: String(title || '') };
      /* A short title a model is still working out for it does not replace this name. */
      const c = open.get(id);
      if (c && typeof c._renameAsked === 'function') c._renameAsked();
      try {
        await s.request('thread/name/set', params);
      } catch (e) {
        /* A thread Codex does not write down (one started as ephemeral) has nowhere to keep a name. */
        if (NO_METADATA.test(String((e && e.message) || ''))) {
          throw Object.assign(new EngineError('unsupported', 'This conversation cannot be renamed: Codex keeps no record of it to hold the name.'), { engine: ID });
        }
        /* Codex keeps no name for a conversation in its archive, and answers as if it had no record of it: it comes out
           of the archive for the rename and goes back once named, so that Codex's own list still has it archived. */
        if (!NO_RECORD.test(String((e && e.message) || ''))) throw e;
        try { await s.request('thread/unarchive', { threadId: id }); } catch (_) { throw e; }
        let named = null;
        try { await s.request('thread/name/set', params); } catch (x) { named = x; }
        const back = await s.request('thread/archive', { threadId: id }).then(() => null, (x) => x);
        log(`conversation ${id} taken out of Codex's archive to rename it, ${named ? 'not renamed' : 'renamed'}, and ${back ? `not archived again: ${back.message}` : 'archived again'}`);
        if (named) {
          throw new Error(`Not renamed: ${named.message}${back ? `; and it is no longer in Codex's archive, as Codex did not archive it again: ${back.message}` : ''}`);
        }
        if (back) {
          throw new Error(`Renamed, but Codex did not put it back in its archive, so Codex's own list shows it as not archived: ${back.message}`);
        }
      }
      fireSessions({ sessionId: id });
    },
    /* Deleting a conversation another process has loaded, or one whose sub-agent is open or running in this window or
       loaded by another process, would take the history away from under it, so each is refused, naming the sub-agent
       by its nickname as Codex's own list does. One Codex has no record of, as one started and sent no message once
       its app-server has stopped, has nothing left to delete, and is deleted. Resolves with { children }: the
       sub-agents Codex deleted with it, for their plans and records to go too. With `keepScratch` the scratch folders of
       the work plan plugin, and the documents in them, stay. */
    async deleteSession(id, { keepScratch = false } = {}) {
      const s = await server();
      refuseHeld(id, s, 'deleted');
      const kids = await subAgentThreadsOf(s, id);
      for (const k of kids) {
        const who = `its sub-agent "${k.title}"`;
        if (open.has(k.id) || k.running) throw Object.assign(new EngineError('elsewhere', `Not deleted: ${who} is open or running.`), { engine: ID });
        refuseHeld(k.id, s, 'deleted', who);
      }
      const conv = open.get(id);
      if (conv) conv.dispose();
      try {
        await s.request('thread/delete', { threadId: id });
      } catch (e) {
        if (NO_RECORD.test(String((e && e.message) || ''))) {
          /* Codex answers so for one it never wrote down; one whose file it still names on disk was not deleted. */
          const r = await s.request('thread/read', { threadId: id, includeTurns: false }).catch(() => null);
          const file = r && r.thread && r.thread.path;
          if (file && fs.existsSync(String(file))) throw e;
          log(`deleting ${id}: Codex has no record of it${unsent.get(id) ? ', as it was never sent a message' : ''}, so there is nothing of it to delete`);
        } else {
          if (!isHeldError(e)) throw e;
          throw Object.assign(new EngineError('elsewhere', `Not deleted: it is open in another Codex process${seesLocks({ proc: ctx.proc || '/proc' }) ? '' : ', which this system cannot name'}. Close it there first.`), { engine: ID });
        }
      }
      unsent.drop(id);
      /* The text documents its messages were sent with (documents.js) go with it, unless the scratch folder they are in
         is kept for Agent Tower to remove (keepScratch, docs/protocol.md Actions). */
      const docHome = codexHomeOf(s) || path.join(ctx.home || os.homedir(), '.codex');
      for (const x of keepScratch ? [] : [id, ...kids.map((k) => k.id)]) {
        await documents.drop(docHome, x).then((gone) => { if (gone.length) log(`deleted the ${gone.length === 1 ? 'document' : `${gone.length} documents`} of ${x}`); },
          (e) => log(`could not delete the documents of ${x}: ${(e && e.message) || e}`));
      }
      fireSessions({});
      return { children: kids.map((k) => k.id) };
    },
    async userMessages(id) {
      const s = await server();
      const r = await readWhole(s, id);
      const out = [];
      for (const turn of (r && r.thread && r.thread.turns) || []) {
        for (const item of turn.items || []) {
          if (item.type !== 'userMessage') continue;
          out.push({ id: String(item.id), text: userInputOf(item.content).text, at: Number(item.startedAtMs) || secondsToMs(turn.startedAt) });
        }
      }
      return out;
    },
    /* Replays a conversation without loading it, for a tab whose conversation another process holds. */
    async readHistory(id) {
      const s = await server();
      const r = await readWhole(s, id);
      const t = r && r.thread;
      const fork = await forkOf(s, t);
      return markFork(historyEvents(fork && fork.sourcePath ? { ...t, sourcePath: fork.sourcePath } : t), t, madeForks.has(String(id)) ? fork : null);
    },
    /* Hands the app-servers that have work in progress to the next conversation host, which takes them on with adopt()
       (suspendNow(), adoptNow()). */
    suspend: () => suspendNow(),
    adopt: (children) => adoptNow(children),
    async dispose() {
      disposed = true;
      if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
      each('dispose');
      for (const c of [...open.values()]) c.dispose();
      if (channelSub && typeof channelSub.dispose === 'function') { try { channelSub.dispose(); } catch (_) { /* gone */ } }
      const all = [...servers.values()];
      servers.clear();
      const old = [...retiring.keys()];
      retiring.clear();
      await Promise.all([...all.map((e) => e.ready.then((h) => h.stop(), () => {})), ...old.map((h) => Promise.resolve(h.stop()).catch(() => {}))]);
    },
  };
  /* Where conversation `id` goes on now that its listed folder `from` is gone, as the engine knows it (listWith): the
     open conversation's folder, else the one thread/read gave for that listed folder; '' when not known yet. */
  const folderOf = (id, from) => {
    const live = open.get(String(id));
    if (live && live.cwd) return realPath(live.cwd);
    const known = folderNow.get(String(id));
    return known && known.from === from && known.cwd ? known.cwd : '';
  };
  /* The pids of every app-server of this engine still running, those that take no new turn too; once it handed over,
     those it left running for the next host. */
  const serverPids = () => (suspended ? leftRunning.slice() : [...new Set([...[...servers.values()].map((e) => e.handle), ...retiring.keys()].filter((h) => h && !h.exited && !h.detached).map((h) => Number(h.pid)).filter((x) => x > 0))]);
  const api = { ctx, log, server, quietly, isQuiet: () => quiet.getStore() === true, open, fireSessions, holderOf, serverPids, subAgentsOf, subAgentThreadsOf, codexHomeOf, ownServers, pick, features, openConfig, modelOf, choiceOf, forkParams, noteFork, folderOf, forgetConfig };
  features = FEATURES.map((m) => {
    try { return m.create(api) || {}; } catch (e) { log(`feature: ${e.message}`); return {}; }
  });
  api.features = features;
  const fromParts = [];
  for (const f of features) {
    for (const [k, v] of Object.entries(f.engine || {})) if (!(k in engine)) { engine[k] = v; fromParts.push(k); }
  }
  /* What a window reaches through the conversation host: the parts' calls, and their change events. */
  const shared = fromParts.filter((k) => typeof engine[k] === 'function' && !LOCAL_ONLY.includes(k) && !k.startsWith('_'));
  engine.remoteEvents = shared.filter((k) => /^onDidChange/.test(k));
  engine.remoteCalls = [...shared.filter((k) => !/^on[A-Z]/.test(k)), ...OWN_REMOTE_CALLS.filter((k) => typeof engine[k] === 'function' && !shared.includes(k))];
  if (typeof ctx.onDidChangeChannels === 'function') {
    try { channelSub = ctx.onDidChangeChannels(() => channelsChanged()); } catch (e) { log(`channel changes: ${e.message}`); }
  }
  return engine;
}

module.exports = { createEngine, modelInfoOf, bundledCodex, codexExtension, reportedExtension, onPath, cmdTarget, defaultProgram, installedPrograms, installedCodex, desktopPrograms, desktopCodex, ID, LABEL };
