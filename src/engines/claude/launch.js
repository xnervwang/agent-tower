// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine passes to the claude program, and where it finds the program for a channel without one.
 *
 * The program runs the way Claude Code's VS Code extension runs it: stream-json both ways with partial messages, the
 * user's messages echoed back with their ids, permission prompts over stdio, and the user, project and local settings
 * read, so instructions files, hooks, skills and plugins load as they do in a terminal; in a folder Claude Code does
 * not trust, the user's alone (trust.js). A channel's own arguments (src/engines/channels.js) come before these.
 *
 * Variables that tie a process to a Claude Code conversation already running (the one the editor may have been started
 * from) are not passed on: with them the program would take itself for that conversation's subprocess. Nor is the
 * port of another window's editor tools (CLAUDE_CODE_SSE_PORT, which Claude Code's extension sets in its terminals):
 * the program gets this window's editor tools from the engine (ide-tools.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const STREAM_ARGS = Object.freeze([
  '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--include-partial-messages',
  '--permission-prompt-tool=stdio', '--setting-sources=user,project,local', '--replay-user-messages',
]);
const PARENT_VARS = Object.freeze([
  'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_PID',
  'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_AGENT_SDK_VERSION',
  'AGENT_WORK_PLAN_PANEL_SESSION',
]);
/* Variables that connect the program to the editor tools of a VS Code window other than this one. */
const IDE_VARS = Object.freeze(['CLAUDE_CODE_SSE_PORT']);
/* Names the conversation the chat page shows, for the work plan plugin's hooks (plan_agent.py in_panel): the program
   runs as `claude -p` does, so its entry point does not say that a page draws its replies' images. */
const PANEL_SESSION_VAR = 'AGENT_WORK_PLAN_PANEL_SESSION';
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The setting sources the program takes (--setting-sources). */
const SOURCE_LIST = /^(?:user|project|local)(?:,(?:user|project|local))*$/;
const EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
/* The thinking budget Claude Code's panel starts the program with while Thinking is on, and gives it again when
   Thinking is turned back on. The program keeps to it with a model that takes a budget, and a model that thinks as
   much as it decides to (adaptive thinking) is asked the same with it or without. */
const THINKING_BUDGET = 31999;
/* The permission modes, in the order Claude Code's Shift+Tab goes through them; Don't ask (dontAsk), which denies what
   needs approval, comes first. */
const MODES = Object.freeze(['dontAsk', 'default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions']);
/* The permission mode a new conversation starts in, from the window's Claude Code settings `s` (the chat host's
   claudeSettings()). initialPermissionMode is the mode the setting names, or else the mode picked last, in the
   values of claudeCode.initialPermissionMode. '' when no mode is named: Claude Code then chooses. Bypass permissions
   gives the default mode: a conversation goes into it only from its mode menu, once its warning is confirmed
   (conversation.js). */
function startingMode(s) {
  const asked = s && typeof s.initialPermissionMode === 'string' ? s.initialPermissionMode : '';
  const m = asked === 'manual' ? 'default' : asked;
  if (!MODES.includes(m)) return '';
  return m === 'bypassPermissions' ? 'default' : m;
}
/* The folders VS Code and its remote servers install extensions in, under the home folder. */
const EXTENSION_DIRS = Object.freeze(['.vscode/extensions', '.vscode-server/extensions', '.vscode-insiders/extensions', '.vscode-server-insiders/extensions']);
/* Claude Code's VS Code extension, whose folder a window reports (claudeSettings().extensionPath). */
const EXTENSION_ID = 'anthropic.claude-code';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/*
 * The engine's arguments for one start. `session` is { resume } for a conversation that exists, or { id } for a new one
 * with its id chosen here; `at`, with resume, is the uuid of the record the conversation goes on from
 * (--resume-session-at): a rewind to before a message. A copy has a transcript of its own (fork.js) and is resumed.
 * `model`, `effort` and `permissionMode` are passed only when given and valid. Every start passes
 * --allow-dangerously-skip-permissions, which lets the program switch to bypassPermissions while it runs (it refuses
 * without) and does not start it in that mode: --permission-mode, or else the settings' defaultMode, decides that.
 * `settingSources`, a list of user, project and local such as 'user', replaces the setting sources STREAM_ARGS names.
 * `thinking` is 'on' or 'off' as Claude Code's panel starts the program: off with --thinking=disabled, on with
 * THINKING_BUDGET (--max-thinking-tokens); neither when not given. Whether thinking shows summaries is the user's
 * showThinkingSummaries setting, which the program reads itself.
 */
function argsFor({ session = {}, model = '', effort = '', permissionMode = '', settingSources = '', thinking = '' } = {}) {
  const sources = SOURCE_LIST.test(String(settingSources)) ? `--setting-sources=${settingSources}` : '';
  const args = STREAM_ARGS.map((a) => (sources && a.startsWith('--setting-sources=') ? sources : a));
  if (session.resume && SESSION_ID.test(session.resume)) args.push('--resume', session.resume);
  else if (session.id && SESSION_ID.test(session.id)) args.push('--session-id', session.id);
  if (session.resume && SESSION_ID.test(String(session.at || ''))) args.push('--resume-session-at', session.at);
  if (text(model)) args.push('--model', text(model));
  if (EFFORTS.includes(effort)) args.push('--effort', effort);
  if (MODES.includes(permissionMode)) args.push('--permission-mode', permissionMode);
  args.push('--allow-dangerously-skip-permissions');
  if (thinking === 'off') args.push('--thinking=disabled');
  else if (thinking === 'on') args.push(`--max-thinking-tokens=${THINKING_BUDGET}`);
  return args;
}

/*
 * An environment given to one conversation may carry, under AT_START, a function that gives the variables of each of
 * its starts from the others (atStart()): what is known only when the program starts, such as the conversation's
 * title. The key is a symbol and not enumerable, so the environment reads and copies as it did.
 */
const AT_START = Symbol('claude.atStart');
function atStart(env, fn) {
  const out = { ...(env || {}) };
  Object.defineProperty(out, AT_START, { value: fn, enumerable: false });
  return out;
}

/* `env` without the variables of a parent conversation or of another window's editor tools, with what its AT_START
   function adds. */
function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && !PARENT_VARS.includes(k) && !IDE_VARS.includes(k)) out[k] = v;
  const more = env && typeof env[AT_START] === 'function' ? (() => { try { return env[AT_START](out); } catch (_) { return null; } })() : null;
  return more && typeof more === 'object' ? more : out;
}

/*
 * The program's session name, which other Claude Code sessions find it by (its record in <config>/sessions/ and their
 * ListAgents): Claude Code names a session after its folder until it is renamed. The name given at start is the
 * conversation's title as a chat page shows it; it is not written to the transcript, so it is not a title of the
 * user's. A rename goes through the program (rename_session) and renames the session too.
 */
const SESSION_NAME_VAR = 'CLAUDE_CODE_SESSION_NAME';
const NAME_MAX = 80;
function sessionNamed(env, title) {
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
  return name ? { ...env, [SESSION_NAME_VAR]: name } : env;
}

/*
 * `env` with the Python environment at `sysPrefix` activated, as Claude Code's panel activates the workspace's
 * (claudeCode.usePythonEnvironment): VIRTUAL_ENV set to it and its bin folder (Scripts on Windows) first on PATH. As it
 * is without one.
 */
function pythonActivated(env, sysPrefix, { platform = process.platform } = {}) {
  const prefix = text(sysPrefix);
  if (!prefix) return env;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const key = Object.keys(env || {}).find((k) => (platform === 'win32' ? k.toUpperCase() === 'PATH' : k === 'PATH')) || 'PATH';
  const rest = env && typeof env[key] === 'string' && env[key] ? `${P.delimiter}${env[key]}` : '';
  return { ...env, VIRTUAL_ENV: prefix, [key]: `${P.join(prefix, platform === 'win32' ? 'Scripts' : 'bin')}${rest}` };
}

function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

/* The newest folder named like a version (v22.11.0, 20.1.0) in `dir`, or ''. */
function newestVersion(dir, readdir) {
  let names = [];
  try { names = readdir(dir); } catch (_) { return ''; }
  const v = (n) => (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(n) || []).slice(1).map(Number);
  const found = names.filter((n) => v(n).length === 3).sort((a, b) => { const x = v(a), y = v(b); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; });
  return found.length ? path.join(dir, found[0]) : '';
}

/* npm's global prefix as the user set it: npm_config_prefix, else the prefix line of ~/.npmrc; '' when neither says. */
function npmPrefix({ env = process.env, home = os.homedir(), read = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  const set = text(env.npm_config_prefix || env.NPM_CONFIG_PREFIX);
  if (set) return set;
  let rc = '';
  try { rc = read(path.join(home, '.npmrc')); } catch (_) { return ''; }
  const m = /^\s*prefix\s*=\s*(.+?)\s*$/m.exec(rc);
  return m ? m[1].replace(/^~(?=$|[\\/])/, home).replace(/^["']|["']$/g, '') : '';
}

/*
 * The places Claude Code's installers put the program, for an editor started without them on PATH: the native
 * installer's ~/.local/bin, the older ~/.claude/local, npm's global bin (the prefix the user set, ~/.npm-global, the
 * newest Node of nvm), Volta, Bun, Homebrew and /usr/local/bin; on Windows the native installer's
 * %USERPROFILE%\.local\bin, npm's global folder (the prefix the user set, %APPDATA%\npm), Bun's %USERPROFILE%\.bun\bin,
 * and the launchers of Volta (%VOLTA_HOME%\bin, by default under %LOCALAPPDATA%) and pnpm (%PNPM_HOME%, the same).
 */
function installedPrograms({ env = process.env, home = os.homedir(), platform = process.platform, readdir = (d) => fs.readdirSync(d), read } = {}) {
  if (platform === 'win32') {
    const p = path.win32;
    const appData = text(env.APPDATA) || p.join(home, 'AppData', 'Roaming');
    const localAppData = text(env.LOCALAPPDATA) || p.join(home, 'AppData', 'Local');
    const profile = text(env.USERPROFILE) || home;
    const prefix = npmPrefix({ env, home, read });
    return [
      p.join(profile, '.local', 'bin', 'claude.exe'),
      ...(prefix ? [p.join(prefix, 'claude.cmd')] : []),
      p.join(appData, 'npm', 'claude.cmd'),
      p.join(profile, '.bun', 'bin', 'claude.exe'),
      p.join(text(env.VOLTA_HOME) || p.join(localAppData, 'Volta'), 'bin', 'claude.cmd'),
      p.join(text(env.PNPM_HOME) || p.join(localAppData, 'pnpm'), 'claude.cmd'),
    ];
  }
  const prefix = npmPrefix({ env, home, read });
  const nvm = newestVersion(path.join(text(env.NVM_DIR) || path.join(home, '.nvm'), 'versions', 'node'), readdir);
  return [
    path.join(home, '.local', 'bin', 'claude'),
    path.join(home, '.claude', 'local', 'claude'),
    ...(prefix ? [path.join(prefix, 'bin', 'claude')] : []),
    path.join(home, '.npm-global', 'bin', 'claude'),
    ...(nvm ? [path.join(nvm, 'bin', 'claude')] : []),
    path.join(home, '.volta', 'bin', 'claude'),
    path.join(home, '.bun', 'bin', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ];
}

/* The program inside the Claude Code extension installed in folder `dir`, where the extension's own panel runs it. */
function programIn(dir, platform = process.platform) {
  return path.join(dir, 'resources', 'native-binary', platform === 'win32' ? 'claude.exe' : 'claude');
}

/*
 * The folder of Claude Code's extension as the window that gave `ctx` reports it, the one VS Code runs
 * (ctx.claudeSettings().extensionPath), as a list for extensionPrograms()'s `given`: [] when the window reports none, as
 * a window without the extension, or a context without a window, does. VS Code started with --extensions-dir, or a
 * portable VS Code, installs extensions in none of EXTENSION_DIRS.
 */
function givenExtension(ctx) {
  let s = null;
  try { s = ctx && typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { s = null; }
  const dir = s && typeof s.extensionPath === 'string' ? s.extensionPath.trim() : '';
  return dir && path.isAbsolute(dir) ? [dir] : [];
}

/* The programs inside Claude Code's VS Code extension: those of the extension folders `given` (givenExtension()), then
   those under EXTENSION_DIRS, the newest version first. */
function extensionPrograms({ home = os.homedir(), platform = process.platform, readdir = (d) => fs.readdirSync(d), given = [] } = {}) {
  const first = (Array.isArray(given) ? given : []).filter((d) => typeof d === 'string' && d).map((d) => programIn(d, platform));
  const found = [];
  for (const rel of EXTENSION_DIRS) {
    const dir = path.join(home, ...rel.split('/'));
    let names = [];
    try { names = readdir(dir); } catch (_) { continue; }
    for (const n of names) {
      const m = /^anthropic\.claude-code-(\d+)\.(\d+)\.(\d+)/.exec(n);
      if (m) found.push({ v: [Number(m[1]), Number(m[2]), Number(m[3])], p: programIn(path.join(dir, n), platform) });
    }
  }
  found.sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
  return [...new Set([...first, ...found.map((f) => f.p)])];
}

/*
 * The engine's own program, as { file, place }: the program inside Claude Code's VS Code extension, the one its panel
 * runs ('extension'), that of the extension folder the window reports (`given`, givenExtension()) first, else the
 * newest under the home folder's extension folders; else the first `claude` on PATH ('path'), else the first in the
 * places its installers use (installedPrograms, 'installer'); { file: '', place: '' } when there is none. `extensions`
 * and `fallbacks` replace the first and the last list. On Windows PATH is looked in as cmd.exe does, with the
 * extensions of PATHEXT, of those that start a program (.com, .exe, .bat, .cmd); a .cmd or .bat is started as the
 * program it runs (link.js).
 */
function programAndPlace({ env = process.env, platform = process.platform, exists = fileExists, fallbacks = null, extensions = null, home = os.homedir(), given = [] } = {}) {
  for (const f of extensions || extensionPrograms({ home, platform, given })) if (exists(f)) return { file: f, place: 'extension' };
  const win = platform === 'win32';
  const P = win ? path.win32 : path;
  const exts = win ? String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').map((e) => e.trim().toLowerCase()).filter((e) => /^\.(com|exe|bat|cmd)$/.test(e)) : [''];
  for (const dir of String(env.PATH || env.Path || '').split(win ? ';' : ':').map((d) => (win ? d.trim().replace(/^"(.*)"$/, '$1') : d)).filter(Boolean)) {
    for (const ext of exts) {
      const p = P.join(dir, 'claude' + ext);
      if (exists(p)) return { file: p, place: 'path' };
    }
  }
  for (const f of fallbacks || installedPrograms({ env, home, platform })) if (exists(f)) return { file: f, place: 'installer' };
  return { file: '', place: '' };
}

/* programAndPlace()'s file: the path of the engine's own program, or ''. */
const findProgram = (o) => programAndPlace(o).file;

/* Claude Code's own setting of the process wrapper, the one named where a window does not say which setting it read. */
const WRAPPER_SETTING = 'claudeCode.claudeProcessWrapper';

/* The window's settings that `ctx` reports (ctx.claudeSettings()), or null. */
function settingsOf(ctx) {
  try { return ctx && typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() || null : null; } catch (_) { return null; }
}

/*
 * Claude Code's process wrapper as the window that gave `ctx` reports it (ctx.claudeSettings().processWrapper): the
 * program Claude Code's VS Code extension starts instead of its own, '' for none. Organizations use it to start the
 * program in a container or with their own sign-in.
 */
function processWrapperOf(ctx) {
  const s = settingsOf(ctx);
  return s ? text(s.processWrapper) : '';
}

/*
 * The setting the process wrapper of `ctx` comes from (ctx.claudeSettings().processWrapperSetting), such as
 * agentTower.chat.claude.processWrapper; WRAPPER_SETTING when a wrapper is reported without it, '' with none.
 */
function processWrapperSettingOf(ctx) {
  const s = settingsOf(ctx);
  if (!s || !text(s.processWrapper)) return '';
  return text(s.processWrapperSetting) || WRAPPER_SETTING;
}

/*
 * `channels` started the way Claude Code's VS Code extension starts its program when a process wrapper is set: a
 * channel that names no program starts `wrapper`, with `bundled` as its first argument (findProgram()'s, the program
 * inside the extension when there is one; none for ''), and says so with `wrapper: true`, and with `wrapperSetting`
 * the setting that names the wrapper when `setting` is given. A channel with a program of its own is left as it is, and
 * so are all of them without a wrapper.
 */
function withProcessWrapper(channels, wrapper, bundled = '', setting = '') {
  const w = text(wrapper);
  const named = text(setting);
  const list = Array.isArray(channels) ? channels : [];
  if (!w) return list;
  return list.map((c) => (c && !text(c.program)
    ? { ...c, program: w, args: [...(bundled ? [bundled] : []), ...(Array.isArray(c.args) ? c.args : [])], wrapper: true, ...(named ? { wrapperSetting: named } : {}) }
    : c));
}

/* A file named as Claude Code's program is: the one inside its extension (programIn()) and the native installer's. */
const CLAUDE_FILE = /^claude(\.exe)?$/i;

/*
 * The paths a start of `channel` needs on disk: its program when it is named by a path (a bare name is looked for on
 * PATH), and the claude program it hands that program, which is the first argument of a channel started through the
 * process wrapper and any argument that is an absolute path to a file named claude.
 */
function startPaths(channel) {
  const out = [];
  const program = text(channel && channel.program);
  if (program && /[\\/]/.test(program)) out.push(program);
  const args = Array.isArray(channel && channel.args) ? channel.args : [];
  args.forEach((a, i) => {
    if (typeof a !== 'string' || !path.isAbsolute(a)) return;
    if ((i === 0 && channel.wrapper) || CLAUDE_FILE.test(path.basename(a))) out.push(a);
  });
  return [...new Set(out)];
}

/* The first of startPaths(channel) that is not on disk, or '' when they all are. */
function missingStartPath(channel, exists = fs.existsSync) {
  return startPaths(channel).find((p) => { try { return !exists(p); } catch (_) { return true; } }) || '';
}

/* The setting a channel started through the process wrapper names it by (withProcessWrapper()). */
const wrapperSettingOf = (channel) => (channel && text(channel.wrapperSetting)) || WRAPPER_SETTING;

/* What a chat page says when a channel starts the process wrapper and it cannot be started, as Claude Code's panel says
   it, naming `setting`, the setting the wrapper comes from. */
const wrapperMissing = (wrapper, setting = '') => `Claude Code could not be started: its process wrapper cannot be found or run. Set ${text(setting) || WRAPPER_SETTING} `
  + `to a program that runs Claude Code, or clear it. It is now set to ${wrapper}.`;

/* What a chat page says when no channel names a program and findProgram() finds none. */
const NOT_FOUND = 'Claude Code was not found: install Claude Code\'s VS Code extension, or install Claude Code so that `claude` runs in a '
  + 'terminal, or set "program" in a channel of the agentTower.chat.claude.channels setting to the path of the claude program.';

/* The error of a start whose program is the engine's own and is not there to run: none found (findProgram()), or the one
   found cannot be run. Its code is notFound, and it says Claude Code is not installed (`notInstalled`, `engine`), which a
   page offers to install it by. A program a channel names, and the process wrapper, are settings that an install would
   not mend, and give no such error. */
const notInstalledError = (message = NOT_FOUND) => Object.assign(new Error(message), { code: 'notFound', notInstalled: true, engine: 'claude' });

module.exports = {
  STREAM_ARGS, PARENT_VARS, IDE_VARS, PANEL_SESSION_VAR, SESSION_NAME_VAR, SESSION_ID, EFFORTS, MODES, startingMode, NOT_FOUND, notInstalledError, EXTENSION_ID, THINKING_BUDGET, argsFor, cleanEnv, atStart,
  sessionNamed, pythonActivated, findProgram, programAndPlace, extensionPrograms, programIn, givenExtension, installedPrograms, npmPrefix,
  processWrapperOf, processWrapperSettingOf, withProcessWrapper, wrapperSettingOf, wrapperMissing, WRAPPER_SETTING, startPaths, missingStartPath,
};
