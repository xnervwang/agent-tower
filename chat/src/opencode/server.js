// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Finds the opencode executable and starts `opencode acp` for the process this module runs in: a VS Code window, or,
 * with agentTower.chat.runInBackground on, the conversation host (src/agent-host/) that a machine's windows share. ACP
 * runs over the child's stdin/stdout, so each of those processes has its own; all the conversations it holds share it.
 *
 * OpenCode 1.x serves an HTTP API from inside `acp` as well, on 127.0.0.1 and without a password unless
 * OPENCODE_SERVER_PASSWORD is set, which would let any local user run tools as us; so a random one is always set.
 * OpenCode 2.x `acp` starts a private server of its own (`serve --stdio --port 0`) that inherits the environment set
 * here (AWS credentials, the permission rules below), whether or not the machine's shared background service runs.
 *
 * OpenCode's other subcommands are different: `opencode api`, `session list`, `session export` and the like connect to
 * the shared background service, and start a lasting one with our environment when none runs, which the user's own
 * OpenCode would then use. On 2.x every subcommand this extension runs goes through subcommandArgs(), which adds
 * `--standalone` (a private server for that one command) to each one that would start a server.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');
const download = require('./download');

/* Each use of OpenCode looks for it again (findOpenCode), so one installed meanwhile needs no reload. How to install it
   is how src/engines/registry.js gives it. */
const STEPS = require('../../../src/engines/registry').byId('opencode').install;
const INSTALL_HINT = `Install OpenCode with \`${STEPS.posix}\` on macOS and Linux, or \`${STEPS.win32}\` on Windows, then try again. If OpenCode is `
  + 'installed somewhere else, set its path in your user settings, or in the remote machine\'s settings over Remote-SSH.';

/* Added to the notFound message where an archive is published for the machine (download.js). The command is not in the
   Command Palette; the Conversations sidebar shows its button in the OpenCode note once a conversation has failed to
   find OpenCode (src/host/session-source.js). */
const DOWNLOAD_HINT = `Or download OpenCode ${download.VERSION} with the Download OpenCode button in the OpenCode note of the Conversations sidebar.`;

class OpenCodeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function expandHome(p, home) {
  if (p === '~') return home;
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(home, p.slice(2));
  return p;
}

/* On Windows npm puts opencode.cmd beside a POSIX shell script named opencode, which only a shell can start. */
function candidates({ env, platform, home }) {
  const names = platform === 'win32' ? ['opencode.exe', 'opencode.cmd'] : ['opencode'];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  dirs.push(
    path.join(home, '.opencode', 'bin'),
    path.join(home, '.local', 'bin'),
    path.join(home, '.bun', 'bin'),
    path.join(home, '.npm-global', 'bin'),
    path.join(home, '.volta', 'bin'),
    path.join(home, '.local', 'share', 'pnpm'),
  );
  if (platform === 'win32') {
    if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'npm'));
    if (env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, 'opencode', 'bin'));
  } else {
    dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin');
  }
  const out = [];
  for (const d of dirs) for (const n of names) { const p = path.join(d, n); if (!out.includes(p)) out.push(p); }
  return out;
}

function isExecutable(p, platform) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (platform !== 'win32') fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch (_) {
    return false;
  }
}

/* The line of npm's .cmd launcher (cmd-shim) that runs the package's program, `"%dp0%\<path from the launcher's
   folder>" %*`, as npm's read-cmd-shim finds it. */
const CMD_SHIM_TARGET = /"%(?:~dp0|dp0%)\\([^"]+?)"\s+%[*]/;

function isScript(p, platform) {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(p);
}

/*
 * The opencode.exe that npm's opencode.cmd runs. Node starts a .cmd or .bat only through cmd.exe (CVE-2024-27980:
 * EINVAL without the shell option), and the arguments this extension passes carry the user's own text, such as a
 * conversation's title in `session.update`; so a script is never started, the program behind npm's launcher is. Both
 * npm packages (@opencode/cli, opencode-ai) name their binary bin/opencode.exe.
 */
function shimTarget(file, readFile = fs.readFileSync) {
  let text;
  try { text = String(readFile(file)); } catch (_) { return ''; }
  const m = CMD_SHIM_TARGET.exec(text);
  return m && /\.exe$/i.test(m[1]) ? path.join(path.dirname(file), ...m[1].split('\\')) : '';
}

function parseVersion(text) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(text || ''));
  return m ? { major: +m[1], minor: +m[2], patch: +m[3], text: m[0] } : null;
}

const versionCache = new Map();

function readVersion(bin) {
  let key = bin;
  try { const st = fs.statSync(bin); key = `${bin}\0${st.mtimeMs}\0${st.size}`; } catch (_) { /* uncached */ }
  if (versionCache.has(key)) return versionCache.get(key);
  const r = childProcess.spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 15000, env: subcommandEnv(), windowsHide: true });
  const v = parseVersion(`${r.stdout || ''} ${r.stderr || ''}`);
  versionCache.set(key, v);
  return v;
}

/*
 * The configured path when one is set, else the first match in PATH and then in the places the installers use, and
 * only then a downloaded copy, so that the user's own installation wins: the first of `downloaded` (a path or a list,
 * by default download.js executables(): this machine's build in this extension's folder, the copy an earlier build
 * unpacked, then OpenCode Agent Plus's) that is there, a copy in a folder not named for its build only when it gives
 * its version. A match
 * too old to list the conversations with (tooOld) is passed over for a later match or the download that is not, and
 * used when there is none. A configured path is used even when too old, and one that is not there is an error, not a
 * reason to use the download.
 * On Windows a .cmd or .bat found or configured stands for the opencode.exe it runs (shimTarget); one that runs no
 * opencode.exe is skipped, or is an error when configured.
 * Returns { path, version } (version may be null when `--version` printed nothing usable) or throws an OpenCodeError
 * whose message tells the user what to do.
 */
function findOpenCode(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const arch = opts.arch || process.arch;
  const home = opts.home || os.homedir();
  const executable = opts.isExecutable || ((p) => isExecutable(p, platform));
  const version = opts.readVersion || readVersion;
  const program = (p) => {
    if (!isScript(p, platform)) return p;
    const exe = shimTarget(p);
    return exe && executable(exe) ? exe : '';
  };
  const configured = typeof opts.configured === 'string' ? opts.configured.trim() : '';
  if (configured) {
    const p = expandHome(configured, home);
    if (!executable(p)) throw new OpenCodeError('configuredNotFound', `The OpenCode path in the settings (${p}) is not an executable file. ${INSTALL_HINT}`);
    const run = program(p);
    if (!run) throw new OpenCodeError('configuredNotFound', `The OpenCode path in the settings (${p}) is a script that does not start an opencode.exe; set the path of opencode.exe itself. ${INSTALL_HINT}`);
    return { path: run, version: version(run) };
  }
  let script = '';
  let old = null;
  for (const p of candidates({ env, platform, home })) {
    if (!executable(p)) continue;
    const run = program(p);
    if (!run) { if (!script) script = p; continue; }
    const found = { path: run, version: version(run) };
    if (!tooOld(found.version)) return found;
    if (!old) old = found;
  }
  const downloads = opts.downloaded !== undefined ? [].concat(opts.downloaded) : download.executables(home, platform, undefined, undefined, { arch });
  /* A copy in a folder not named for its build may be another machine's, on a home folder machines of two processors
     share, so it counts only once it gives its version here. */
  let d = null;
  for (const p of downloads) {
    if (!p || !executable(p)) continue;
    const v = version(p);
    if (v || download.namesBuild(p)) { d = { path: p, version: v }; break; }
  }
  if (d && !(old && tooOld(d.version))) return d;
  if (old) return old;
  const more = download.available(platform, arch) ? ` ${DOWNLOAD_HINT}` : '';
  const passed = script ? ` ${script} was skipped: it is a script that does not start an opencode.exe.` : '';
  /* The search found none: OpenCode is not installed, which Agent Tower offers to install (chat/src/host/agent-install.js). */
  const e = new OpenCodeError('notFound', `OpenCode was not found.${passed} ${INSTALL_HINT}${more}`);
  e.notInstalled = true;
  e.engine = 'opencode';
  throw e;
}

/* The first OpenCode its question tool's forms were seen to work with: 2.4.1 asks them as elicitation/create once the
   client declares elicitation.form. An earlier 2.x was not tried, and if it does not send them, a question would wait
   for an answer nobody can give. */
const QUESTIONS_FROM = Object.freeze({ major: 2, minor: 4, patch: 1 });

/* Whether `version` ({ major, minor, patch }) is QUESTIONS_FROM or later. */
function asksQuestions(version) {
  if (!version || typeof version !== 'object') return false;
  const a = [version.major, version.minor, version.patch].map((n) => Number(n) || 0);
  const b = [QUESTIONS_FROM.major, QUESTIONS_FROM.minor, QUESTIONS_FROM.patch];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

/* An OpenCode before this version has no `api` subcommand: it prints its help instead of answering. OpenCode 2 starts
   at 2.0.0. */
const OLDEST = Object.freeze({ major: 1, minor: 19, patch: 6, text: '1.19.6' });
/* The version read is kept for the program's path, modification time and size (readVersion), so an update in place is
   read anew. */
const UPDATE_HINT = 'Update it with npm install -g opencode-ai@latest.';

/* The -dev, -beta and -snapshot builds, old and new, are all numbered 0.0.0. */
function tooOld(version) {
  if (!version || typeof version !== 'object') return false;
  const a = [version.major, version.minor, version.patch].map((n) => Number(n) || 0);
  if (a.every((n) => n === 0)) return false;
  const b = [OLDEST.major, OLDEST.minor, OLDEST.patch];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

function tooOldError(version) {
  const v = version && version.text ? version.text : [version.major, version.minor, version.patch].join('.');
  return new OpenCodeError('tooOld', `OpenCode ${v} is too old: Agent Tower needs ${OLDEST.text} or later. ${UPDATE_HINT}`);
}

/* Default rules: ask before edits, commands, web fetches, paths outside the project and calls to OpenCode's own API.
 * From 2.7.0 on, a Code Mode fetch("opencode:///api/...") is checked against `opencode_api` rather than the shell
 * rules; a 2.x OpenCode before that takes any action name in a rule and simply never asks for this one, so the rule
 * goes in on every 2.x. From QUESTIONS_FROM on, the question tool asks through forms the chat page answers; before it
 * (1.x has no way to ask over ACP at all) the tool is off. `version` is the one findOpenCode() read, or just its
 * major. */
function permissionConfig(version) {
  const major = typeof version === 'number' ? version : (version && version.major) || 1;
  const questions = asksQuestions(version);
  if (major >= 2) {
    const rules = [
      { action: 'edit', resource: '*', effect: 'ask' },
      { action: 'shell', resource: '*', effect: 'ask' },
      { action: 'webfetch', resource: '*', effect: 'ask' },
      { action: 'external_directory', resource: '*', effect: 'ask' },
      { action: 'opencode_api', resource: '*', effect: 'ask' },
    ];
    if (!questions) rules.push({ action: 'question', resource: '*', effect: 'deny' });
    return { permissions: rules };
  }
  return { permission: { edit: 'ask', bash: 'ask', webfetch: 'ask', external_directory: 'ask', question: 'deny' } };
}

/* Objects merge key by key, arrays concatenate (rules from `extra` come last and win), anything else is replaced. */
function deepMerge(base, extra) {
  if (Array.isArray(base) && Array.isArray(extra)) return [...base, ...extra];
  if (base && extra && typeof base === 'object' && typeof extra === 'object' && !Array.isArray(base) && !Array.isArray(extra)) {
    const out = { ...base };
    for (const [k, v] of Object.entries(extra)) out[k] = k in out ? deepMerge(out[k], v) : v;
    return out;
  }
  return extra === undefined ? base : extra;
}

/* Our keys go in only where the inherited OPENCODE_CONFIG_CONTENT does not already set them. */
function mergeConfigContent(existing, ours) {
  let base = {};
  if (existing) {
    try { const v = JSON.parse(existing); if (v && typeof v === 'object' && !Array.isArray(v)) base = v; } catch (_) { /* replaced */ }
  }
  const out = { ...base };
  for (const [k, v] of Object.entries(ours)) if (!(k in out)) out[k] = v;
  return JSON.stringify(out);
}

/*
 * Whether OpenCode asks before edits, commands, web fetches and paths outside the project when it starts with
 * `permissions` and `env`: permissionConfig()'s rules go in only while `permissions` is on and the inherited
 * OPENCODE_CONFIG_CONTENT gives no permission rules of its own (mergeConfigContent). Otherwise OpenCode's own policy
 * applies; it is not read here, and OpenCode's built-in build agent runs tools without asking by default.
 */
function asksFirst({ permissions = true, env = {}, baseEnv = process.env } = {}) {
  if (!permissions) return false;
  const inherited = { ...baseEnv, ...env }.OPENCODE_CONFIG_CONTENT;
  if (!inherited) return true;
  let given = null;
  try { given = JSON.parse(inherited); } catch (_) { return true; }
  return !(given && typeof given === 'object' && !Array.isArray(given) && ('permission' in given || 'permissions' in given));
}

/*
 * What to run: { command, args, env }. `permissions: false` leaves OpenCode's own policy alone. `config` is more inline
 * configuration (a plugin, rules of its own) in the dialect of this version line, merged over ours. Autoupdate is off:
 * 1.x would otherwise fetch 2.x in the background and the next start would speak another dialect.
 */
function acpLaunch({ bin, version, env = {}, permissions = true, config = null, baseEnv = process.env, password }) {
  const major = (version && version.major) || 1;
  const merged = { ...baseEnv, ...env };
  merged.OPENCODE_SERVER_PASSWORD = password || crypto.randomBytes(24).toString('base64url');
  merged.OPENCODE_DISABLE_AUTOUPDATE = '1';
  let ours = permissions ? permissionConfig(version || major) : {};
  if (config && typeof config === 'object') ours = deepMerge(ours, config);
  if (Object.keys(ours).length) merged.OPENCODE_CONFIG_CONTENT = mergeConfigContent(merged.OPENCODE_CONFIG_CONTENT, ours);
  const args = major >= 2 ? ['acp'] : ['acp', '--hostname', '127.0.0.1'];
  return { command: bin, args, env: merged };
}

/* Subcommands that start no server and refuse `--standalone` (2.4.1: "Unrecognized flag: --standalone in command
   opencode debug paths"; `mcp add` writes the configuration file itself). */
const LOCAL_SUBCOMMANDS = Object.freeze(['debug paths', 'mcp add']);

/* `args` of an OpenCode subcommand other than `acp`, with `--standalone` added on 2.x unless the subcommand is one of
   LOCAL_SUBCOMMANDS (see the top of this file). */
function subcommandArgs(version, args) {
  const local = LOCAL_SUBCOMMANDS.includes(args.slice(0, 2).join(' '));
  return (version && version.major >= 2 && !local) ? [...args, '--standalone'] : [...args];
}

/* The environment for such a subcommand: ours, with autoupdate off as for `acp`. OpenCode writes every run's start and
   shutdown at INFO to one log file it never rotates, and the session list and usage figures run a subcommand on
   every refresh, so these log at WARN unless OPENCODE_LOG_LEVEL is set already. */
function subcommandEnv(env = {}, baseEnv = process.env) {
  const merged = { ...baseEnv, ...env, OPENCODE_DISABLE_AUTOUPDATE: '1' };
  if (!merged.OPENCODE_LOG_LEVEL) merged.OPENCODE_LOG_LEVEL = 'WARN';
  return merged;
}

/*
 * The variables of the environment OpenCode starts from that it reads for its providers and its configuration: the AWS
 * ones (its Bedrock provider's credential chain), a provider's API key, and its own configuration's place and content.
 * Its own password and autoupdate switch are left out: acpLaunch() sets them.
 */
const READ_FROM_ENV = /^(AWS_[A-Z0-9_]+|[A-Z][A-Z0-9_]*_API_KEY|OPENCODE_CONFIG(_DIR|_CONTENT)?)$/;

/* What `env` holds of READ_FROM_ENV, each value as a digest: { name: digest }. A value itself is not kept, as some are
   credentials. */
function envPrint(env) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) {
    if (typeof v === 'string' && READ_FROM_ENV.test(k)) out[k] = crypto.createHash('sha256').update(v).digest('hex').slice(0, 16);
  }
  return out;
}

/* The names whose values differ between two envPrint()s, one holding a name the other lacks included, sorted. */
function envDiffer(a, b) {
  const x = a || {};
  const y = b || {};
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).sort();
}

/*
 * stderr is kept as a short tail for error messages. The child exits on its own when stdin closes, so a crashed
 * extension host does not leave it behind.
 */
function startAcp(opts) {
  const launch = acpLaunch(opts);
  const spawn = opts.spawn || childProcess.spawn;
  const cwd = opts.cwd || os.homedir();
  const child = spawn(launch.command, launch.args, { cwd, env: launch.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let tail = '';
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { tail = (tail + d).slice(-4000); });
  }
  return { child, stderrTail: () => tail, args: launch.args };
}

/* Ends stdin and sends SIGTERM, then SIGKILL if the child has not exited after `graceMs`. */
function stopAcp(child, graceMs = 3000) {
  if (!child || child.exitCode !== null || child.signalCode) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } resolve(); }, graceMs);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    try { child.stdin.end(); } catch (_) { /* closed */ }
    try { child.kill('SIGTERM'); } catch (_) { /* gone */ }
  });
}

module.exports = {
  OpenCodeError,
  INSTALL_HINT,
  DOWNLOAD_HINT,
  findOpenCode,
  parseVersion,
  OLDEST,
  tooOld,
  tooOldError,
  permissionConfig,
  asksFirst,
  asksQuestions,
  QUESTIONS_FROM,
  mergeConfigContent,
  deepMerge,
  acpLaunch,
  startAcp,
  stopAcp,
  candidates,
  shimTarget,
  subcommandArgs,
  subcommandEnv,
  LOCAL_SUBCOMMANDS,
  READ_FROM_ENV,
  envPrint,
  envDiffer,
};
