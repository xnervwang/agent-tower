// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines' settings each window last gave the conversation host, kept on disk for the window's first folder, so
 * that a host no window has configured, as one started at boot for a scheduled task, can load the engines with them
 * (host.js noWindowConfigure). One file per folder, run/<host>/engines-config/<folder key>.json (folder-key.js), 0600 in
 * a 0700 folder, written whole through a temporary file and never through a link:
 *
 *   { format, writer, from, folder, realPath, at, engines, withheld }
 *
 * `writer` is the host that wrote it (src/schedules/format.js writerStamp()), `from` the window whose configure it holds
 * ({ build, installed, version } of its hello). Machines that share a home folder and a host name share run/<host>/: a
 * file another machine wrote (writer.machine, src/schedules/machine.js machineId()) is not read. `engines` has the shape of context.js pack() with only the fields listed below, so that
 * loadable() gives it to configure as a window would.
 *
 * What is kept is a list, field by field; a field not on it is not written, so one an engine adds later stays off the
 * disk until it is judged and listed. Environment variables go by name as well: of each channel's env, those of
 * STRUCTURAL_ENV are kept with their values, as they say which provider, account, region, model, proxy or folder of
 * conversations the program uses and are no credential (with them gone, a conversation would go to another account or
 * look for its history in the wrong folder); a name with KEY, TOKEN, SECRET, PASSWORD, CREDENTIAL or AUTH in it never
 * is, whatever list it is on, nor a value that looks like a credential. Every name is kept in envNames, so that a host
 * can tell which of the others its own environment lacks (loadable() `incomplete`). Never written:
 *   - the env of OpenCode's options, whole: it holds the Amazon Bedrock API key from VS Code's secret storage and
 *     whatever the user typed into agentTower.chat.opencode.environment. Of its variables, the work plan plugin's
 *     (chat/src/workplan pluginEnv()) the host works out for itself (loadable()), as the window does;
 *   - any other variable of a channel's env;
 *   - OpenCode's inline configuration given as an object (`config`), and any key of the per-line configurations
 *     (`configs`) other than the plugin list and the permission rules Agent Tower writes there;
 *   - any string that looks like a credential (looksSecret()): a known key or token form, a credential flag, a URL with
 *     a user and password in it or a credential in its query. A field withheld for that is named in `withheld`. A
 *     channel's arguments are kept whole or not at all: a part of them would start the program otherwise than the
 *     window would, so a channel without its arguments counts as incomplete.
 *
 * A file of a newer format than FORMAT is not read, and not replaced. A window's configure does not replace the file a
 * window of a newer build wrote (build-order.js newerBuild), as the machine's settings in context.js follow only a
 * window at least as new as the one that set them.
 */
const fs = require('fs');
const path = require('path');
const { privateDir, writeAtomic, readJson } = require('./files');
const { folderKey, KEY } = require('./folder-key');
const { newerBuild } = require('../build-order');
const { machineId } = require('../schedules/machine');

const FORMAT = 1;
const DIR = 'engines-config';

/* The fields of Claude Code's and Codex's own settings (chat/src/host/claude-settings.js, codex-settings.js) that are
   kept: switches, choices, names and the folders and program paths of their extensions. */
const CLAUDE_SETTINGS = Object.freeze(['detachedEndNotices', 'initialPermissionMode', 'thinkingLevel', 'windowName',
  'promptSuggestions', 'extensionPath', 'processWrapper', 'processWrapperSetting', 'disableLoginPrompt', 'newModel', 'newEffort']);
const CODEX_SETTINGS = Object.freeze(['contextWindow', 'skillsListBudget', 'disabledSkills', 'wakeUps', 'wakeUpsOff', 'detachedEndNotices', 'followUpQueueMode',
  'reviewDelivery', 'tellTimeZone', 'timeZone', 'extensionPath', 'resources', 'newModel', 'newEffort']);
/* OpenCode's own settings object, as the window gives it to the host: one switch (src/agent-host/opencode-ends.js), and
   the model and effort of its new conversations (src/engines/start-choice.js). */
const OPENCODE_SETTINGS = Object.freeze(['detachedEndNotices', 'newModel', 'newEffort']);
/* Antigravity's: the model and effort of its new conversations. */
const ANTIGRAVITY_SETTINGS = Object.freeze(['newModel', 'newEffort']);
/* The fields kept of each engine's own settings object, by the object's name (src/engines/registry.js ownSettings), and
   of each engine whose object has such a list, [its name, the list]. */
const KEPT_FIELDS = Object.freeze({ claudeSettings: CLAUDE_SETTINGS, codexSettings: CODEX_SETTINGS, opencodeSettings: OPENCODE_SETTINGS,
  antigravitySettings: ANTIGRAVITY_SETTINGS });
const SETTINGS = Object.freeze(Object.fromEntries(require('../engines/registry').ENGINES.filter((d) => d.ownSettings && KEPT_FIELDS[d.ownSettings])
  .map((d) => [d.id, [d.ownSettings, KEPT_FIELDS[d.ownSettings]]])));
/* The variables of a channel's env that are kept with their values: which provider (Amazon Bedrock, Google Vertex,
   Microsoft Foundry), which AWS profile, configuration file and region, which Vertex project and region, which
   endpoint, which models and effort, which proxy and certificate bundle, which telemetry and traffic switches, and the
   folder each program keeps its conversations in. */
const STRUCTURAL_ENV = Object.freeze([
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  'AWS_PROFILE', 'AWS_REGION', 'AWS_DEFAULT_REGION', 'AWS_CONFIG_FILE',
  'CLOUD_ML_REGION', 'ANTHROPIC_VERTEX_PROJECT_ID',
  'ANTHROPIC_BASE_URL', 'ANTHROPIC_BEDROCK_BASE_URL', 'ANTHROPIC_VERTEX_BASE_URL', 'OPENAI_BASE_URL',
  'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CODE_EFFORT_LEVEL',
  'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS',
  'DISABLE_TELEMETRY', 'DISABLE_ERROR_REPORTING', 'DISABLE_AUTOUPDATER', 'DISABLE_PROMPT_CACHING', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  'CLAUDE_CONFIG_DIR', 'CODEX_HOME',
]);
/* A name that is never kept with its value, on STRUCTURAL_ENV or not. */
const NEVER_ENV = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH/i;
const keepsValue = (name) => STRUCTURAL_ENV.includes(name) && !NEVER_ENV.test(name);
/* The engines whose settings a window carries: those package.json declares, in the order the windows load them
   (src/engines/registry.js settingsDeclared, chat/index.js). */
const registry = require('../engines/registry');
const ENGINES = Object.freeze(registry.ENGINE_IDS.filter((id) => registry.byId(id).settingsDeclared));

/* The forms of a credential. */
const SECRET_FORMS = Object.freeze([
  /* A URL with a user (and so perhaps a password) before its host. */
  /[a-z][a-z0-9+.-]*:\/\/[^/\s@]+@/i,
  /* A credential given as name=value or name: value, in a query, an argument or a header. */
  /(?:^|[?&;\s-])(?:api[-_]?key|access[-_]?key|secret(?:[-_]?key)?|client[-_]?secret|token|access[-_]?token|refresh[-_]?token|id[-_]?token|auth[-_]?token|password|passwd|pwd|credentials?|session[-_]?key|private[-_]?key|sig|signature|x-amz-signature|x-amz-security-token)\s*[=:]/i,
  /* A flag whose value, in the next argument, is a credential. */
  /^--?(?:[a-z0-9]+[-_])*(?:api[-_]?key|key|secret|token|password|passwd|credentials?|auth)$/i,
  /\b(?:authorization|bearer)\b/i,
  /* Known key forms: Anthropic and OpenAI keys, AWS access key ids, GitHub, Slack and Google tokens, JSON web tokens, a
     private key block. */
  /\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAIza[0-9A-Za-z_-]{30,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
]);

/* Whether text `s` looks like a credential, or holds one. */
function looksSecret(s) {
  if (typeof s !== 'string' || !s) return false;
  return SECRET_FORMS.some((re) => re.test(s));
}

/* Whether a JSON value has a string anywhere in it that looks like a credential. */
function holdsSecret(v, depth = 0) {
  if (depth > 20) return true;
  if (typeof v === 'string') return looksSecret(v);
  if (Array.isArray(v)) return v.some((x) => holdsSecret(x, depth + 1));
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => looksSecret(k) || holdsSecret(x, depth + 1));
  return false;
}

/* `v` as plain JSON (strings, numbers, booleans, null, and lists and objects of them), or undefined. */
function plain(v) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v;
  if (Array.isArray(v)) return v.map(plain).filter((x) => x !== undefined);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) { const p = plain(x); if (p !== undefined) out[k] = p; }
    return out;
  }
  return undefined;
}

/* A string field kept when it does not look like a credential; `note(name)` hears one withheld. */
function text(v, name, note) {
  const s = typeof v === 'string' ? v : '';
  if (looksSecret(s)) { note(name); return undefined; }
  return s;
}

const envNamesOf = (env) => (env && typeof env === 'object' && !Array.isArray(env) ? Object.keys(env).filter((k) => typeof k === 'string').sort() : []);

/* One channel ({ name, program, args, env }) as it is kept: { name, program, args?, env, envNames }, `env` the
   variables of STRUCTURAL_ENV only. Null when its name looks like a credential, which leaves nothing to know it by. */
function keepChannel(c, at, note) {
  if (!c || typeof c !== 'object') return null;
  const name = typeof c.name === 'string' ? c.name : '';
  if (looksSecret(name)) { note(`${at}`); return null; }
  const out = { name };
  const program = text(c.program, `${at}.program`, note);
  if (program !== undefined) out.program = program;
  const args = Array.isArray(c.args) ? c.args.filter((a) => typeof a === 'string') : [];
  if (args.some(looksSecret)) note(`${at}.args`); else out.args = args;
  out.envNames = envNamesOf(c.env);
  const env = {};
  for (const k of out.envNames) {
    if (!keepsValue(k) || typeof c.env[k] !== 'string') continue;
    if (looksSecret(c.env[k])) note(`${at}.env.${k}`); else env[k] = c.env[k];
  }
  out.env = env;
  return out;
}

/* The per-line OpenCode configurations Agent Tower writes (chat/src/workplan configFor): { plugin } for line 1,
   { plugins, permissions } for line 2. Other keys are withheld. */
function keepConfigs(configs, note) {
  if (!configs || typeof configs !== 'object') return null;
  const out = {};
  for (const [line, c] of Object.entries(configs)) {
    if (!/^[12]$/.test(line)) { note(`opencode.configs.${line}`); continue; }
    if (c === null) { out[line] = null; continue; }
    if (!c || typeof c !== 'object') continue;
    const kept = {};
    for (const [k, v] of Object.entries(c)) {
      const at = `opencode.configs.${line}.${k}`;
      if ((k === 'plugin' || k === 'plugins') && Array.isArray(v) && v.every((x) => typeof x === 'string')) {
        if (v.some(looksSecret)) note(at); else kept[k] = v.slice();
      } else if (k === 'permissions' && Array.isArray(v)) {
        const rules = v.filter((r) => r && typeof r === 'object').map((r) => ({ action: String(r.action || ''), resource: String(r.resource || ''), effect: String(r.effect || '') }));
        if (rules.some((r) => looksSecret(r.resource))) note(at); else kept.permissions = rules;
      } else note(at);
    }
    out[line] = kept;
  }
  return out;
}

/* OpenCode's options (context.js packOpenCode) as they are kept. */
function keepOpenCode(o, note) {
  if (!o || typeof o !== 'object') return null;
  const out = { permissions: o.permissions !== false, scratch: o.scratch === true, envNames: envNamesOf(o.env) };
  const bin = text(o.binaryPath, 'opencode.binaryPath', note);
  if (bin !== undefined) out.binaryPath = bin;
  if (typeof o.root === 'string' && o.root) { const r = text(o.root, 'opencode.root', note); if (r !== undefined) out.root = r; }
  if (Array.isArray(o.disabledProviders)) out.disabledProviders = o.disabledProviders.filter((x) => typeof x === 'string' && !looksSecret(x));
  const configs = keepConfigs(o.configs, note);
  if (configs) out.configs = configs;
  if (o.config && typeof o.config === 'object') note('opencode.config');
  return out;
}

/* Settings object `s` with only the fields of `keys`, each one whose value holds a credential withheld. */
function keepSettings(s, keys, at, note) {
  if (!s || typeof s !== 'object') return null;
  const out = {};
  for (const k of keys) {
    if (!(k in s)) continue;
    const v = plain(s[k]);
    if (v === undefined) continue;
    if (holdsSecret(v)) { note(`${at}.${k}`); continue; }
    out[k] = v;
  }
  return out;
}

/* A configure's packed engines (context.js pack()) as they are kept: { engines, withheld }. */
function keep(engines) {
  const withheld = [];
  const note = (f) => { if (!withheld.includes(f)) withheld.push(f); };
  const out = {};
  for (const id of ENGINES) {
    const e = engines && typeof engines === 'object' ? engines[id] : null;
    if (!e || typeof e !== 'object') continue;
    const kept = { channels: (Array.isArray(e.channels) ? e.channels : []).map((c, i) => keepChannel(c, `${id}.channels[${i}]`, note)).filter(Boolean) };
    const dir = text(e.storageDir, `${id}.storageDir`, note);
    kept.storageDir = dir === undefined ? '' : dir;
    if (id === 'opencode' && e.opencode) { const o = keepOpenCode(e.opencode, note); if (o) kept.opencode = o; }
    if (SETTINGS[id] && e[SETTINGS[id][0]]) { const s = keepSettings(e[SETTINGS[id][0]], SETTINGS[id][1], `${id}.${SETTINGS[id][0]}`, note); if (s) kept[SETTINGS[id][0]] = s; }
    out[id] = kept;
  }
  return { engines: out, withheld };
}

const dirOf = (d) => path.join(d.run, DIR);

/* Whether `p` is a link (or cannot be looked at as anything else). */
function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; }
}

const fromOf = (f) => ({ build: String((f && f.build) || ''), installed: Number(f && f.installed) || 0, version: String((f && f.version) || '') });

/*
 * Keeps the settings of a window's configure for its first folder. `folder` is that folder as the window names it,
 * `engines` the configure's packed engines, `from` the window ({ build, installed, version }), `writer` this host's
 * stamp (src/schedules/format.js writerStamp()). Resolves nothing: returns { written, file, why }, `why` one of 'no-folder' (none given, or it
 * cannot be resolved), 'link' (the folder or the file is a link), 'newer-format', 'newer-window'.
 */
function save(d, { folder, engines, from, writer, now = Date.now } = {}) {
  const k = folderKey(folder);
  if (!k) return { written: false, file: '', why: 'no-folder' };
  const dir = dirOf(d);
  const file = path.join(dir, `${k.key}.json`);
  if (isLink(dir) || isLink(file)) return { written: false, file, why: 'link' };
  const before = readJson(file);
  if (before && Number(before.format) > FORMAT) return { written: false, file, why: 'newer-format' };
  const who = fromOf(from);
  if (before && before.from && before.from.build !== who.build && newerBuild(fromOf(before.from), who)) return { written: false, file, why: 'newer-window' };
  const kept = keep(engines);
  privateDir(dir);
  writeAtomic(file, `${JSON.stringify({ format: FORMAT, writer: writer || null, from: who, folder: String(folder), realPath: k.realPath, at: now(), engines: kept.engines, withheld: kept.withheld }, null, 1)}\n`, 0o600);
  return { written: true, file, why: '' };
}

/* The files kept, [{ key, data }], with those of a newer format apart (`newer`) and those another machine wrote
   (`elsewhere`): { files, newer, elsewhere }. `machine` is this machine's id (machineId()). */
function readAll(d, { machine } = {}) {
  const dir = dirOf(d);
  const files = [];
  const newer = [];
  const elsewhere = [];
  const mine = machine || machineId();
  if (isLink(dir)) return { files, newer, elsewhere };
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return { files, newer, elsewhere }; }
  for (const n of names.sort()) {
    const m = /^([0-9a-f]{16})\.json$/.exec(n);
    if (!m || !KEY.test(m[1])) continue;
    const f = path.join(dir, n);
    if (isLink(f)) continue;
    const data = readJson(f);
    if (!data || !Number.isInteger(data.format) || data.format < 1) continue;
    if (data.format > FORMAT) { newer.push(m[1]); continue; }
    if (!data.engines || typeof data.engines !== 'object') continue;
    const w = data.writer;
    if (w && typeof w.machine === 'string' && w.machine && w.machine !== mine) { elsewhere.push(m[1]); continue; }
    files.push({ key: m[1], data });
  }
  return { files, newer, elsewhere };
}

/* The settings a host with no window loads: those of the newest build's window, and of those the latest written, of
   the files this machine wrote; null when none are kept. */
function newest(d, opts = {}) {
  const { files } = readAll(d, opts);
  let best = null;
  for (const f of files) {
    if (!best) { best = f; continue; }
    const a = fromOf(f.data.from), b = fromOf(best.data.from);
    if (a.build !== b.build && newerBuild(a, b)) { best = f; continue; }
    if (a.build !== b.build && newerBuild(b, a)) continue;
    if ((Number(f.data.at) || 0) > (Number(best.data.at) || 0)) best = f;
  }
  return best ? best.data : null;
}

/* The work plan plugin's variables in OpenCode's environment, as the window's chat/src/host/work-plan.js launch()
   adds them: only while the plugin is in place under `root` (OpenCode's options' root, where the window found it). */
function pluginEnvOf(root) {
  const workplan = require('../../chat/src/workplan');
  const r = typeof root === 'string' && root ? root : undefined;
  if (!fs.existsSync(path.join(workplan.pluginDir(r), 'index.js'))) return {};
  return workplan.pluginEnv({ hooksDir: workplan.scriptsDir(r), home: r || require('../../chat/src/paths').root() });
}

/*
 * What a host with no window gives configure from kept settings `data`, with environment `env` (login-env.js):
 * { engines, incomplete }. `engines` has pack()'s shape: each channel with the variables kept for it, over `env` as a
 * window's are over its own; OpenCode's options with the work plan plugin's variables alone (opts.pluginEnv(root),
 * pluginEnvOf() by default). `incomplete` lists what cannot start as the window would have started it: [{ engine,
 * channel?, missing?, withheld? }], a channel or OpenCode with a variable that neither was kept nor is in `env`
 * (`missing`, their names), or whose arguments, program or a variable's value was withheld.
 */
function loadable(data, env = {}, opts = {}) {
  const engines = {};
  const incomplete = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(env || {}, k);
  const pluginEnv = typeof opts.pluginEnv === 'function' ? opts.pluginEnv : pluginEnvOf;
  const withheld = Array.isArray(data && data.withheld) ? data.withheld : [];
  for (const id of ENGINES) {
    const e = data && data.engines ? data.engines[id] : null;
    if (!e || typeof e !== 'object') continue;
    const out = { storageDir: String(e.storageDir || ''), channels: [] };
    (Array.isArray(e.channels) ? e.channels : []).forEach((c, i) => {
      if (!c || typeof c !== 'object' || typeof c.name !== 'string') return;
      const own = {};
      for (const [k, v] of Object.entries(c.env && typeof c.env === 'object' ? c.env : {})) if (keepsValue(k) && typeof v === 'string') own[k] = v;
      out.channels.push({ name: c.name, program: typeof c.program === 'string' ? c.program : '', args: Array.isArray(c.args) ? c.args.slice() : [], env: own });
      const missing = (Array.isArray(c.envNames) ? c.envNames : []).filter((k) => !has(k) && !Object.prototype.hasOwnProperty.call(own, k));
      const held = withheld.filter((w) => w.startsWith(`${id}.channels[${i}].`)).map((w) => w.slice(`${id}.channels[${i}].`.length));
      if (missing.length || held.length) incomplete.push({ engine: id, channel: c.name, ...(missing.length ? { missing } : {}), ...(held.length ? { withheld: held } : {}) });
    });
    if (id === 'opencode' && e.opencode && typeof e.opencode === 'object') {
      const o = e.opencode;
      let derived = {};
      try { derived = pluginEnv(typeof o.root === 'string' ? o.root : '') || {}; } catch (_) { derived = {}; }
      out.opencode = { binaryPath: String(o.binaryPath || ''), env: { ...derived }, permissions: o.permissions !== false, configs: o.configs && typeof o.configs === 'object' ? o.configs : null,
        config: null, scratch: o.scratch === true, ...(Array.isArray(o.disabledProviders) ? { disabledProviders: o.disabledProviders.slice() } : {}),
        ...(typeof o.root === 'string' && o.root ? { root: o.root } : {}) };
      const missing = (Array.isArray(o.envNames) ? o.envNames : []).filter((k) => !has(k) && !Object.prototype.hasOwnProperty.call(derived, k));
      const held = withheld.filter((w) => w.startsWith('opencode.') && !w.startsWith('opencode.channels'));
      if (missing.length || held.length) incomplete.push({ engine: id, ...(missing.length ? { missing } : {}), ...(held.length ? { withheld: held } : {}) });
    }
    if (SETTINGS[id] && e[SETTINGS[id][0]] && typeof e[SETTINGS[id][0]] === 'object') out[SETTINGS[id][0]] = { ...e[SETTINGS[id][0]] };
    engines[id] = out;
  }
  return { engines, incomplete };
}

module.exports = { FORMAT, DIR, CLAUDE_SETTINGS, CODEX_SETTINGS, OPENCODE_SETTINGS, STRUCTURAL_ENV, NEVER_ENV, looksSecret, holdsSecret, keep, save, readAll, newest, loadable, pluginEnvOf, dirOf };
