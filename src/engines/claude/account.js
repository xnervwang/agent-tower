// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's part of the session list's Account & usage section: accountInfo() and
 * onDidChangeAccountInfo() of src/engines/contract.js, in the shape docs/protocol.md gives a source's accountInfo().
 *
 * Sign-in says how the program signs in. Once a conversation's process has answered initialize, the answer's `account`
 * says it (apiProvider, apiKeySource, tokenSource), whatever a channel's own program set before starting it, until a
 * window signs the program in or out (accountChanged()): that answer is then out of date, as Claude Code's extension
 * drops what it kept of it on either, and is not used again; the process's next answer to initialize is. Otherwise it
 * is read the way the program decides it, in this order: Amazon Bedrock, Google Vertex AI or Microsoft Foundry
 * (CLAUDE_CODE_USE_BEDROCK, CLAUDE_CODE_USE_VERTEX, CLAUDE_CODE_USE_FOUNDRY); an API key (ANTHROPIC_API_KEY, an
 * apiKeyHelper in the settings, or the key .claude.json keeps from signing in with a Console account); an auth token
 * (ANTHROPIC_AUTH_TOKEN); a claude.ai account (CLAUDE_CODE_OAUTH_TOKEN, or the account .claude.json keeps); else none.
 * With an API key and a claude.ai token both set, the program sends only the key. The variables are the ones the program
 * gets: the extension's environment, the channel's over it, and the `env` of the settings files over those (user,
 * project, local, then managed, each over the one before). The managed ones are the managed-settings.json files, with
 * the files of managed-settings.d, and the MDM policy over them: on macOS the configuration profile, on Windows the
 * registry value under HKLM; the value under HKCU only when neither is there (managed.js signInTier). The MDM policy is
 * read in the background (managed.js), so the row says what the files say until it has been read. A forceLoginMethod
 * there is named in the hover. When nothing is found and the channel starts a program of its own (a wrapper), that
 * program decides. The hover says where it was read. Whether the key or the account still works is not checked.
 * When the program's answer names a provider, the hover also says where the variable that chose it is set: in the
 * environment of the program's process, where /proc/<pid>/environ can be read, else the place the lookup above finds
 * it in. For a key or a token the program names the source itself.
 *
 * The figures are those of the conversation in front, while a chat tab of this window has it open: the estimated cost,
 * the time spent in API calls, the time the conversation has run, and the lines added and removed, as Claude Code's own
 * session list shows them. They come from the program's get_usage answer (conv.usage()), asked once the process has
 * answered initialize and after every turn, as Claude Code's extension asks, and again each time a chat page's Account
 * and usage dialog opens on the conversation (refresh()), as that dialog asks; a conversation without usage() has the cost
 * of its turns' usage events. Once the process has ended, the cost-state record the program writes at the end of the
 * transcript has them too, and it counts when it comes after the newest reply: it is what a resumed process starts from.
 * The cost is left out with a claude.ai account, as the program leaves it out for a subscription. With a claude.ai
 * account there is no Sign-in row either.
 *
 * The bars are the usage meter that Claude Code's session list shows at its foot (meterBars()): the plan's 5-hour,
 * weekly and Fable windows. Their values are the last ones a program of the channel shown last reported, in a
 * rate_limit_event or a get_usage answer. The channel keeps them whichever of its conversations reported them
 * (heldWindows()), until a window signs the program in or out. A bar is graded against the program's warning share.
 * A bar near or at its limit shows even while the section is folded, because the panel opens its meter in that case.
 * With a cloud provider's sign-in there are no bars.
 *
 * The links: View details while a conversation is in front, for the Account and usage dialog of Claude Code's panel,
 * whose figures are in `details` (detailsOf); Sign in when no sign-in is found; Log out with a claude.ai account or the
 * key a Console account sign-in keeps, saying what the program would still sign in with once it has logged out
 * (stillSet: a provider's switch, an API key or token variable, or an apiKeyHelper), as Claude Code's own Sign out warns
 * of the variables. `details` also says whether a chat page shows Learn Claude Code for the conversation (onboardingOf).
 * `forcedLogin` is the way in a forceLoginMethod of the managed tier leaves the program, 'claudeai' or 'console', for
 * the chat page's sign-in page, which then offers only that one as Claude Code's panel does; it is left out otherwise.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pick } = require('../channels');
const procScan = require('../../proc-scan');
const sessions = require('./sessions');
const { managedSources, signInTier } = require('./managed');
const { wrapperSettingOf } = require('./launch');
const { withWindows, heldWindows, windowsOfUsage } = require('./program-notes');

const LABELS = Object.freeze({
  bedrock: 'Amazon Bedrock', vertex: 'Google Vertex AI', foundry: 'Microsoft Foundry', apiKey: 'API key', authToken: 'Auth token',
  claudeAi: 'claude.ai', wrapper: 'Set by the process wrapper', none: 'Not signed in',
});
const PROVIDER_VARS = Object.freeze([['bedrock', 'CLAUDE_CODE_USE_BEDROCK'], ['vertex', 'CLAUDE_CODE_USE_VERTEX'], ['foundry', 'CLAUDE_CODE_USE_FOUNDRY']]);
/* The settings file an administrator puts in place, which outranks the others. */
const MANAGED = Object.freeze({
  linux: '/etc/claude-code/managed-settings.json', darwin: '/Library/Application Support/ClaudeCode/managed-settings.json',
  win32: 'C:\\Program Files\\ClaudeCode\\managed-settings.json',
});
/* The keys of .claude.json that are read; the file is large and rewritten often, so it is parsed only when its text
   has one of them. */
const CONFIG_KEYS = Object.freeze(['primaryApiKey', 'oauthAccount']);
const NOT_YET = 'Claude Code reports the cost, time and code changes of a conversation after its first turn.';
const NO_CONVERSATION = 'The cost, time and code changes are shown for the Claude Code conversation in front, while a chat tab of this window has it open.';
/* A file changed this recently is read again on the next call: its timestamps are coarse, and a change made in the same
   tick as a read would otherwise go unseen. */
const RACY_MS = 3000;
/* Bytes read back from a transcript's end for its newest reply, which only a few rows follow. */
const BACK_BYTES = 4 << 20;
const CHUNK = 64 << 10;
const MODELS_SHOWN = 6;
const MAX_KEPT = 50;
/* The commands of the links; the chat pages register them. */
const COMMANDS = Object.freeze({ details: 'agentTower.chat.openClaudeAccountUsage', signIn: 'agentTower.chat.signIn', logOut: 'agentTower.chat.logOutOfClaude' });
/* The variables the program would still sign in with after logging out, in the order Claude Code's Sign out names
   the first one set. */
const STILL_SET = Object.freeze(['ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY']);
/* The program's name for the key a Console account sign-in keeps. */
const CONSOLE_KEY = '/login managed key';
/* The program's name for the claude.ai account it keeps, as the source of its token. */
const CLAUDE_AI_SOURCE = 'claude.ai';
/* The variables that turn the program's analytics off (the analytics_disabled of its answer to initialize). */
const ANALYTICS_OFF = Object.freeze(['DISABLE_TELEMETRY', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']);

const on = (v) => /^(1|true|yes|on)$/i.test(String(v === undefined || v === null ? '' : v).trim());
const set = (v) => typeof v === 'string' && v.trim() !== '';
const number = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const safe = (fn, otherwise) => { try { return fn(); } catch (_) { return otherwise; } };

/* "$0.42", "<$0.01", "$12.30". */
function cost(usd) {
  if (usd === null || usd === undefined) return '';
  if (usd > 0 && usd < 0.01) return '<$0.01';
  return '$' + usd.toFixed(2);
}
/* "0.8s", "45s", "2m 10s", "1h 3m". */
function duration(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms < 10000) return (Math.round(ms / 100) / 10) + 's';
  const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}
const lines = (n) => `${n} ${n === 1 ? 'line' : 'lines'}`;

/* The variable `name` as the program gets it from `layers` ([{ from, vars }], each over the ones before it):
   { value, from }, or null. */
function lookup(layers, name) {
  for (let i = layers.length - 1; i >= 0; i--) {
    const vars = layers[i] && layers[i].vars;
    if (vars && typeof vars === 'object' && typeof vars[name] === 'string') return { value: vars[name], from: layers[i].from };
  }
  return null;
}

/*
 * How the program signs in, from what it reads before it starts: `layers` as for lookup(), `helper` the settings file
 * that sets an apiKeyHelper ({ from }) or null, `config` the keys of .claude.json and `configFile` its path.
 * Returns { method, label, source }, `source` saying where it was found ('' for none).
 */
function methodOf({ layers = [], helper = null, config = {}, configFile = '.claude.json' } = {}) {
  const found = (method, source, more = {}) => ({ method, label: LABELS[method], source, ...more });
  for (const [method, name] of PROVIDER_VARS) {
    const v = lookup(layers, name);
    if (v && on(v.value)) return found(method, `${name} in ${v.from}`);
  }
  const key = lookup(layers, 'ANTHROPIC_API_KEY');
  if (key && set(key.value)) return found('apiKey', `ANTHROPIC_API_KEY in ${key.from}`);
  if (helper) return found('apiKey', `the apiKeyHelper in ${helper.from}`);
  if (config && set(config.primaryApiKey)) return found('apiKey', `the key ${configFile} keeps from signing in with a Console account`, { console: true });
  const token = lookup(layers, 'ANTHROPIC_AUTH_TOKEN');
  if (token && set(token.value)) return found('authToken', `ANTHROPIC_AUTH_TOKEN in ${token.from}`);
  const oauth = lookup(layers, 'CLAUDE_CODE_OAUTH_TOKEN');
  if (oauth && set(oauth.value)) return found('claudeAi', `CLAUDE_CODE_OAUTH_TOKEN in ${oauth.from}`);
  if (config && config.oauthAccount && typeof config.oauthAccount === 'object') return found('claudeAi', `the claude.ai account ${configFile} keeps`, { stored: true });
  return found('none', '');
}

/*
 * How a running program signs in, from the `account` of its answer to initialize: { method, label, source, plan }, or
 * null when the answer has none. `source` is the program's own name for where the key or token came from; `console`
 * is true for the key a Console account sign-in keeps.
 */
function methodOfAccount(account) {
  if (!account || typeof account !== 'object') return null;
  const provider = typeof account.apiProvider === 'string' ? account.apiProvider : '';
  if (PROVIDER_VARS.some(([m]) => m === provider)) return { method: provider, label: LABELS[provider], source: '', plan: '' };
  if (provider && provider !== 'firstParty') return { method: provider, label: provider, source: '', plan: '' };
  const keyFrom = set(account.apiKeySource) && account.apiKeySource !== 'none' ? account.apiKeySource : '';
  if (keyFrom) return { method: 'apiKey', label: LABELS.apiKey, source: keyFrom, plan: '', ...(keyFrom === CONSOLE_KEY ? { console: true } : {}) };
  const tokenFrom = set(account.tokenSource) && account.tokenSource !== 'none' ? account.tokenSource : '';
  if (tokenFrom === 'ANTHROPIC_AUTH_TOKEN' || tokenFrom === 'apiKeyHelper') return { method: 'authToken', label: LABELS.authToken, source: tokenFrom, plan: '' };
  if (tokenFrom) return { method: 'claudeAi', label: LABELS.claudeAi, source: tokenFrom, plan: set(account.subscriptionType) ? account.subscriptionType : '' };
  return { method: 'none', label: LABELS.none, source: '', plan: '' };
}

/* What a JSON file holds, parsed again only when its size or modification time changed. With `keys`, only those
   top-level keys, and only when its text names one of them. */
const kept = new Map();
function readKept(file, keys = null) {
  let st;
  try { st = fs.statSync(file); } catch (_) { kept.delete(file); return null; }
  const stamp = `${st.size}:${st.mtimeMs}`, hit = kept.get(file);
  if (hit && hit.stamp === stamp) return hit.value;
  let value = {};
  try {
    const text = fs.readFileSync(file, 'utf8');
    if (!keys || keys.some((k) => text.includes(`"${k}"`))) {
      const d = JSON.parse(text);
      value = !d || typeof d !== 'object' ? {} : !keys ? d : Object.fromEntries(keys.filter((k) => k in d).map((k) => [k, d[k]]));
    }
  } catch (_) { value = {}; }
  if (kept.size > MAX_KEPT) kept.clear();
  if (Date.now() - st.mtimeMs > RACY_MS) kept.set(file, { stamp, value }); else kept.delete(file);
  return value;
}

/* The managed settings files beside `managed` (a managed-settings.json), lowest first: the file, then the files of
   managed-settings.d in the order of their names, each over the ones before. */
function managedFiles(managed) {
  if (!managed) return [];
  let names = [];
  try { names = fs.readdirSync(path.join(path.dirname(managed), 'managed-settings.d')).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort(); } catch (_) { names = []; }
  return [managed].concat(names.map((n) => path.join(path.dirname(managed), 'managed-settings.d', n)));
}

/* The settings files the program reads for a conversation in `cwd`, lowest first: user, project, local, managed. */
function settingsFiles({ dir, cwd = '', platform = process.platform, managed = MANAGED[platform] } = {}) {
  const out = [path.join(dir, 'settings.json')];
  if (cwd) out.push(path.join(cwd, '.claude', 'settings.json'), path.join(cwd, '.claude', 'settings.local.json'));
  return out.concat(managedFiles(managed));
}

/* What a settings file holds for signing in: its object, null for one that is there and does not parse, undefined for
   one that is not there. */
function settingsOf(file) {
  let st;
  try { st = fs.statSync(file); } catch (_) { return undefined; }
  if (!st.isFile()) return undefined;
  const v = readKept(file);
  if (v && typeof v === 'object' && Object.keys(v).length) return v;
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return d && typeof d === 'object' && !Array.isArray(d) ? d : null; } catch (_) { return null; }
}

/* A channel's program that is not the claude program itself: it starts claude, and may set how it signs in. Claude
   Code's process wrapper (`wrapper: true`, launch.js withProcessWrapper) is one whatever its name. */
const wrapperOf = (channel) => {
  const p = channel && typeof channel.program === 'string' ? channel.program.trim() : '';
  return p && (channel.wrapper === true || !/^claude(\.exe|\.cmd)?$/i.test(path.basename(p))) ? p : '';
};
/* How the Sign-in hover names what starts the program of `channel` through `wrapper`, with the setting that names
   Claude Code's process wrapper. */
const startedThrough = (channel, wrapper) => (channel && channel.wrapper === true
  ? `Claude Code starts through its process wrapper ${wrapper} (${wrapperSettingOf(channel)})`
  : `The ${(channel && channel.name) || 'default'} channel starts Claude Code through ${wrapper}`);

/*
 * What the program of a channel reads before it starts, in its order: `layers` of variables as for lookup() (the
 * extension's environment, the channel's, the `env` of the user, project and local settings, then the managed tier),
 * `helper` the settings file that sets an apiKeyHelper, `tier` managed.js signInTier()'s answer, and `configDir` the
 * CLAUDE_CONFIG_DIR it gets ('' for none). The arguments are those of signInFromFiles().
 */
function programLayers({ env = process.env, channel = { name: '', program: '', env: {} }, cwd = '', home = os.homedir(), platform = process.platform,
  managed = MANAGED[platform], documents = [] } = {}) {
  const base = [{ from: 'the environment VS Code runs in', vars: env || {} }, { from: `the ${channel.name || 'default'} channel`, vars: channel.env || {} }];
  const dirVar = lookup(base, 'CLAUDE_CONFIG_DIR');
  const configDir = dirVar && set(dirVar.value) ? dirVar.value : '';
  const dir = configDir || path.join(home, '.claude');
  const layers = base.slice();
  let helper = null;
  for (const file of settingsFiles({ dir, cwd, platform, managed: '' })) {
    const s = readKept(file);
    if (!s || typeof s !== 'object') continue;
    if (s.env && typeof s.env === 'object' && !Array.isArray(s.env)) layers.push({ from: file, vars: s.env });
    if (set(s.apiKeyHelper)) helper = { from: file };
  }
  const files = [];
  for (const file of managedFiles(managed)) { const s = settingsOf(file); if (s !== undefined) files.push({ from: file, settings: s }); }
  const tier = signInTier({ documents: Array.isArray(documents) ? documents : [], files });
  layers.push(...tier.layers);
  if (tier.helper) helper = tier.helper;
  return { layers, helper, tier, configDir };
}

/*
 * The Sign-in row of a channel before its program runs: `env` the extension's environment, `channel` the channel
 * ({ name, program, env }), `cwd` the conversation's folder ('' for none), `home` the home folder, `managed` the managed
 * settings file, `documents` the MDM policy and the HKCU value as managed.js read them. `label` names the row.
 */
function signInFromFiles({ env = process.env, channel = { name: '', program: '', env: {} }, cwd = '', home = os.homedir(), platform = process.platform,
  managed = MANAGED[platform], documents = [], label = 'Sign-in' } = {}) {
  const { layers, helper, tier, configDir } = programLayers({ env, channel, cwd, home, platform, managed, documents });
  const configFile = configDir ? path.join(configDir, '.claude.json') : path.join(home, '.claude.json');
  const m = methodOf({ layers, helper, config: readKept(configFile, CONFIG_KEYS) || {}, configFile });
  const wrapper = wrapperOf(channel);
  if (m.method === 'none' && wrapper) {
    return { label, value: LABELS.wrapper, tooltip: `${startedThrough(channel, wrapper)}, which decides how it signs in.` };
  }
  const parts = [];
  if (m.source) parts.push(`Read from ${m.source}.`);
  else parts.push('No sign-in was found in the variables, the settings or .claude.json that Claude Code reads.');
  if (tier.login) parts.push(`${tier.login.from[0].toUpperCase()}${tier.login.from.slice(1)} sets forceLoginMethod to "${String(tier.login.value).slice(0, 40)}", which limits how Claude Code may sign in.`);
  if (wrapper) parts.push(`${channel.wrapper === true ? startedThrough(channel, wrapper) : `The channel starts Claude Code through ${wrapper}`}, which can change this.`);
  return { label, value: m.label, tooltip: parts.join(' '), method: m.method, ...(m.console ? { console: true } : {}), ...(m.stored ? { stored: true } : {}) };
}

/* The ways in a forceLoginMethod can leave, as Claude Code's panel takes the setting: a claude.ai account, or an
   Anthropic Console one. */
const FORCED_LOGINS = Object.freeze(['claudeai', 'console']);
/* The way in that the `login` of signInTier()'s answer leaves, or '' for none or a value the panel does not take. */
const forcedLoginOf = (tier) => (tier && tier.login && FORCED_LOGINS.includes(tier.login.value) ? tier.login.value : '');

/*
 * What the program still signs in with once `claude auth logout` has removed the claude.ai account and the Console key
 * it keeps, from `layers` and `helper` as programLayers() gives them: { name, from, note } for the first one set, or
 * null for none. A provider's switch comes first, as the program then uses that provider whatever else is set; then the
 * variables in the order Claude Code's Sign out names them; then an apiKeyHelper.
 */
function stillSet(layers, helper = null) {
  for (const [method, name] of PROVIDER_VARS) {
    const v = lookup(layers, name);
    if (v && on(v.value)) return { name, from: v.from, note: `Signed out of Claude, but ${name} is still set in ${v.from}, so Claude Code keeps using ${LABELS[method]}.` };
  }
  for (const name of STILL_SET) {
    const v = lookup(layers, name);
    if (v && set(v.value)) return { name, from: v.from, note: `Signed out, but ${name} is still set in ${v.from}. Claude Code may use it until it is unset.` };
  }
  if (helper) return { name: 'apiKeyHelper', from: helper.from, note: `Signed out, but the apiKeyHelper in ${helper.from} still gives Claude Code a key. Claude Code may use it until it is removed.` };
  return null;
}

/* stillSet() for the program of `channel` in `cwd`, read now; the arguments are those of signInFromFiles(). */
function stillSetFor({ env = process.env, channel = { name: '', program: '', env: {} }, cwd = '', home = os.homedir(), platform = process.platform,
  managed = MANAGED[platform], documents = [] } = {}) {
  const { layers, helper } = programLayers({ env, channel, cwd, home, platform, managed, documents });
  return stillSet(layers, helper);
}

/*
 * Whether Claude Code's panel would show its Learn Claude Code checklist for a program that signs in as `login`
 * (createAccount's signIn()), `info` being its process's answer to initialize while that says how it signs in (null
 * otherwise) and `variable(name)` a variable as the program gets it ({ value }, or null). The panel shows it for the
 * claude.ai account the program keeps while the program sends analytics, unless an experiment the program hears of
 * says otherwise; such experiments reach only Claude Code's own extension, so none is read here.
 */
function onboardingOf(login, info, variable) {
  if (info && info.account) {
    const m = methodOfAccount(info.account);
    return !!m && m.method === 'claudeAi' && m.source === CLAUDE_AI_SOURCE && info.analytics_disabled !== true;
  }
  if (!login || login.method !== 'claudeAi' || login.stored !== true) return false;
  return !ANALYTICS_OFF.some((name) => { const v = safe(() => variable(name), null); return !!v && on(v.value); });
}

/* The variable that chose a sign-in method of methodOfAccount() whose answer names no source: the provider's switch. */
function variableOfMethod(m) {
  const provider = PROVIDER_VARS.find(([method]) => method === m.method);
  return provider ? provider[1] : '';
}

/* Whether the environment of process `pid` (Linux's /proc/<pid>/environ) has variable `name`: true, false, or null
   when it cannot be read there, or is another user's (`uid`, `ownerOf` and `skip` are src/proc-scan.js readable()'s).
   Only the name is looked for; no value is kept. Read here at once: what the child process of src/proc-scan.js runs
   (its job `environHas`). */
function environHas(pid, name, { proc = '/proc', read = (f) => fs.readFileSync(f, 'latin1'), uid, ownerOf, skip } = {}) {
  if (!(Number.isInteger(pid) && pid > 0)) return null;
  if (!procScan.readable(proc, pid, { uid, ownerOf, skip })) return null;
  let block;
  try { block = read(path.join(proc, String(pid), 'environ')); } catch (_) { return null; }
  return String(block).split('\0').some((kv) => kv.startsWith(`${name}=`) && kv.length > name.length + 1);
}

/* How long environLater() keeps what it read of a process's environment. */
const ENVIRON_FRESH_MS = 60000;
const environReadings = new Map();
/*
 * environHas(pid, name) from a reading made in a child process with a time limit (src/proc-scan.js says why), kept for
 * ENVIRON_FRESH_MS: while there is none, this starts one and answers null, not known, which the next row that asks
 * after it has ended gets. `runner` is src/proc-scan.js's, this process's by default; `now` the clock.
 */
function environLater(pid, name, { runner = null, now = Date.now } = {}) {
  if (!(Number.isInteger(pid) && pid > 0) || process.platform !== 'linux') return null;
  const key = `${pid}\0${name}`;
  const was = environReadings.get(key);
  if (was && (was.reading || now() - was.at <= ENVIRON_FRESH_MS)) return was.value;
  const e = { at: now(), value: null, reading: true };
  environReadings.set(key, e);
  (runner || procScan.runner()).run('environHas', { pid, names: [name] }).then((r) => {
    const found = r.ok && Array.isArray(r.value) ? r.value.find((x) => Array.isArray(x) && x[0] === name) : null;
    e.value = found && typeof found[1] === 'boolean' ? found[1] : null;
  }, () => { e.value = null; }).then(() => {
    e.reading = false;
    e.at = now();
    if (environReadings.size > 200) for (const [k, v] of [...environReadings]) if (!v.reading && now() - v.at > ENVIRON_FRESH_MS) environReadings.delete(k);
  });
  return null;
}

/*
 * The Sign-in row from a program's answer to initialize; `running` says whether that process still runs. `where(name)`,
 * optional, says where variable `name` of the method was set ({ from }, or null), for a process that has stopped or whose
 * environment cannot be read or has not been read yet; `environ(pid, name)` reads that process's environment
 * (environLater: environHas in a child process).
 */
function signInFromProgram(info, { running = true, label = 'Sign-in', where = null, environ = environLater } = {}) {
  const m = methodOfAccount(info && info.account);
  if (!m) return null;
  const pid = Number.isInteger(info.pid) && info.pid > 0 ? info.pid : 0;
  const version = set(info.claude_code_version) ? info.claude_code_version : '';
  const what = [pid ? `pid ${pid}` : '', version ? `version ${version}` : ''].filter(Boolean).join(', ');
  const who = running ? 'this conversation\'s Claude Code process' : 'the Claude Code process that last ran this conversation';
  let tooltip = `Reported by ${who}${what ? ` (${what})` : ''}${m.source ? `: ${m.source}` : ''}.`;
  const name = variableOfMethod(m);
  if (name) {
    const inProcess = running && pid ? safe(() => environ(pid, name), null) : null;
    const at = inProcess === true ? null : typeof where === 'function' ? safe(() => where(name), null) : null;
    if (inProcess === true) tooltip += ` ${name} is set in the environment of process ${pid}.`;
    else if (at && at.from) tooltip += ` ${name} is set in ${at.from}.`;
  }
  if (m.plan) tooltip += ` Plan: ${m.plan}.`;
  return { label, value: m.label, tooltip, method: m.method, ...(m.console ? { console: true } : {}) };
}

/* Each model's cost, the most first, as [[model, usd]]. */
function modelCosts(usage) {
  if (!usage || typeof usage !== 'object') return [];
  return Object.entries(usage).filter(([m, u]) => m && u && typeof u === 'object' && number(u.costUSD) !== null)
    .map(([m, u]) => [m.slice(0, 120), u.costUSD]).sort((a, b) => b[1] - a[1]).slice(0, 20);
}
/* Figures with no cost, no API time and no line changed are those of a process that has not called the model yet, which
   the program also reports at its start. */
const complete = (f) => (['costUsd', 'apiMs', 'added', 'removed'].some((k) => f[k] !== null && f[k] > 0) ? f : null);

/* The figures of get_usage's `session`, or null. */
function figuresOfUsage(s) {
  if (!s || typeof s !== 'object') return null;
  return complete({ costUsd: number(s.total_cost_usd), apiMs: number(s.total_api_duration_ms), wallMs: number(s.total_duration_ms),
    added: number(s.total_lines_added), removed: number(s.total_lines_removed), models: modelCosts(s.model_usage) });
}

/* The figures of a transcript's cost-state record, or null. */
function figuresOfCostState(r) {
  if (!r || typeof r !== 'object') return null;
  return complete({ costUsd: number(r.totalCostUSD), apiMs: number(r.totalAPIDuration), wallMs: number(r.totalDuration),
    added: number(r.totalLinesAdded), removed: number(r.totalLinesRemoved), models: modelCosts(r.modelUsage) });
}

const REPLY = Buffer.from('"type":"assistant"'), COST_STATE = Buffer.from('"type":"cost-state"');

/*
 * { at, figures }: when the transcript's newest reply was written (epoch ms, 0 when it has no time, null when there is
 * no reply), and the figures of the cost-state record of `sessionId` after it, or null. A cost-state record before the
 * newest reply is out of date; one found when the transcript has no reply counts.
 */
function afterLastReply(file, sessionId, { bytes = BACK_BYTES } = {}) {
  let at = null, row = null, whole = false, fd;
  const visit = (line) => {
    if (!line.length || (!line.includes(COST_STATE) && !line.includes(REPLY))) return false;
    let r;
    try { r = JSON.parse(line.toString('utf8')); } catch (_) { return false; }
    if (!r || typeof r !== 'object') return false;
    if (r.type === 'cost-state') {
      if (!row && (!r.sessionId || r.sessionId === sessionId)) row = r;
      return false;
    }
    if (r.type !== 'assistant' || r.isSidechain === true) return false;
    const t = Date.parse(r.timestamp);
    at = Number.isFinite(t) ? t : 0;
    return true;
  };
  try {
    fd = fs.openSync(file, 'r');
    let pos = fs.fstatSync(fd).size, read = 0, rest = Buffer.alloc(0), done = false;
    while (!done && pos > 0 && read < bytes) {
      const n = Math.min(CHUNK, pos);
      pos -= n; read += n;
      const b = Buffer.alloc(n);
      fs.readSync(fd, b, 0, n, pos);
      const data = rest.length ? Buffer.concat([b, rest]) : b;
      let end = data.length;
      for (let i = data.length - 1; i >= 0 && !done; i--) {
        if (data[i] !== 0x0a) continue;
        if (visit(data.subarray(i + 1, end))) done = true;
        end = i;
      }
      rest = data.subarray(0, end);
      if (!done && pos === 0) { done = visit(rest); whole = true; }
    }
  } catch (_) {
    /* no transcript */
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  }
  return { at, figures: row && (at !== null || whole) ? figuresOfCostState(row) : null };
}

/* The rows of `f`; `withCost` false leaves the estimated cost out. */
function rows(f, { withCost = true } = {}) {
  if (!f) return [];
  const out = [];
  if (withCost && f.costUsd !== null) {
    const r = { label: 'Estimated cost', value: cost(f.costUsd) };
    const ms = Array.isArray(f.models) ? f.models : [];
    if (ms.length) {
      const tip = ms.slice(0, MODELS_SHOWN).map(([m, usd]) => `${m}: ${cost(usd)}`);
      if (ms.length > MODELS_SHOWN) tip.push(`and ${ms.length - MODELS_SHOWN} more`);
      r.tooltip = tip.join('\n');
    }
    out.push(r);
  }
  if (f.apiMs !== null) out.push({ label: 'Total duration (API)', value: duration(f.apiMs) });
  if (f.wallMs !== null) out.push({ label: 'Total duration (wall)', value: duration(f.wallMs) });
  if (f.added !== null || f.removed !== null) out.push({ label: 'Total code changes', value: `${lines(f.added || 0)} added, ${lines(f.removed || 0)} removed` });
  return out;
}

const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/* Each model's tokens and cost in get_usage's `model_usage`, the most costly first, models that are one under another
   name counted together: [{ model, inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens,
   webSearchRequests, costUsd }]. */
function modelUsage(usage) {
  if (!usage || typeof usage !== 'object') return [];
  const by = new Map();
  for (const [name, u] of Object.entries(usage)) {
    if (!name || !u || typeof u !== 'object') continue;
    const model = text(set(u.canonicalModel) ? u.canonicalModel : name, 120);
    const m = by.get(model) || { model, inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUsd: 0 };
    for (const k of ['inputTokens', 'outputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'webSearchRequests']) m[k] += count(u[k]);
    m.costUsd += count(u.costUSD);
    by.set(model, m);
  }
  return [...by.values()].sort((a, b) => b.costUsd - a.costUsd).slice(0, 20);
}

/* The names Claude Code's panel gives the plan's usage windows in its new look, in its Account and usage dialog and in
   the usage meter of its session list alike. */
const LIMIT_NAMES = Object.freeze({ five_hour: '5-hour limit', seven_day: 'Weekly limit', seven_day_sonnet: 'Weekly Sonnet limit',
  seven_day_overage_included: 'Fable limit' });
/* The share at which the panel grades a window as near its limit: the program's `meter.warning`, 100 without one. */
const warningOf = (meter) => (meter && typeof meter === 'object' && typeof meter.warning === 'number' && Number.isFinite(meter.warning) ? meter.warning : 100);
/* How the panel grades a window's share (0 to 100) against the warning share `warnAt`: 'full' at 100%, 'high' from
   `warnAt`, 'normal' below. */
const levelOf = (share, warnAt) => (share >= warnAt ? (share === 100 ? 'full' : 'high') : 'normal');
const TEAM_LIMITS = new Set(['team_daily', 'team_weekly']);

/* A team's own limits in get_usage's `rate_limits.limits`, as the dialog lists them after the plan's windows:
   [key, label, window], each labeled with its surface's display name, without control and format characters. */
function teamLimits(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list) {
    const surface = t && typeof t === 'object' && t.scope && typeof t.scope === 'object' && t.scope.surface && typeof t.scope.surface === 'object' ? t.scope.surface : null;
    const name = surface && typeof surface.display_name === 'string' ? surface.display_name.trim() : '';
    if (!TEAM_LIMITS.has(t && t.kind) || !name || name.length > 128 || typeof t.percent !== 'number' || !Number.isFinite(t.percent)) continue;
    out.push(['limits', name.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, ''), { utilization: t.percent, resets_at: typeof t.resets_at === 'string' ? t.resets_at : null }]);
  }
  return out;
}

/*
 * The plan's usage windows in get_usage's `rate_limits`, as Claude Code's Account and usage dialog lists them in its new
 * look: [{ label, window, percent, resetsAt, level }]. `window` is the window's key ('five_hour', 'seven_day',
 * 'seven_day_sonnet', 'model_scoped' for a model's own window, 'limits' for a team's), `resetsAt` in epoch ms (0 when
 * not given), and `level` the share graded against the program's warning share (levelOf). The weekly Sonnet window is
 * listed, as in the dialog, only for a Max or Team plan or a `subscription` of null. A model's own window is named
 * "<model> limit".
 */
function limitsOf(limits, subscription) {
  if (!limits || typeof limits !== 'object') return [];
  const sonnet = subscription === 'max' || subscription === 'team' || subscription === null;
  const windows = [['five_hour', LIMIT_NAMES.five_hour, limits.five_hour], ['seven_day', LIMIT_NAMES.seven_day, limits.seven_day],
    ...(sonnet ? [['seven_day_sonnet', LIMIT_NAMES.seven_day_sonnet, limits.seven_day_sonnet]] : []),
    ...(Array.isArray(limits.model_scoped) ? limits.model_scoped.map((s) => { const name = text(s && s.display_name, 60); return ['model_scoped', name && `${name} limit`, s]; }) : []),
    ...teamLimits(limits.limits)];
  const warnAt = warningOf(limits.meter);
  const out = [];
  for (const [window, label, w] of windows) {
    if (!label || !w || typeof w !== 'object' || typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) continue;
    const at = Date.parse(typeof w.resets_at === 'string' ? w.resets_at : '');
    const percent = Math.max(0, Math.min(100, w.utilization));
    out.push({ label, window, percent, resetsAt: Number.isFinite(at) ? at : 0, level: levelOf(percent, warnAt) });
  }
  return out.slice(0, 8);
}

/* Claude Code's panel's wording for the dialog's usage credits row: its label, and the two messages that say no more
   can be spent. */
const CREDIT_WORDS = Object.freeze({ label: 'Usage credits', spendLimit: 'You\u2019ve hit your monthly spend limit', outOfCredits: 'You\u2019re out of usage credits' });
/* The currencies that have their own symbol; any other is written as its code and a space. WHOLE_UNITS: the
   currencies whose amounts get_usage gives in whole units rather than in hundredths. */
const CURRENCY_SIGNS = Object.freeze({ USD: '$', EUR: '\u20ac', GBP: '\u00a3', JPY: '\u00a5', BRL: 'R$', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', SGD: 'S$' });
const WHOLE_UNITS = new Set(['JPY', 'KRW', 'VND']);
const finiteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/* An amount of `currency` in its hundredths, as the panel writes it: "$12.34", "\u00a51,234", "CHF 5.00"; `fit` leaves
   out the cents of a whole amount ("$50"). */
function money(amount, currency, fit) {
  const code = currency.toUpperCase();
  const sign = CURRENCY_SIGNS[code] || `${code} `;
  if (WHOLE_UNITS.has(code)) return `${sign}${Math.round(amount).toLocaleString('en-US')}`;
  const v = amount / 100;
  if (fit && v % 1 === 0) return `${sign}${v.toLocaleString('en-US')}`;
  return `${sign}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
/* A count of credits given in hundredths, as "12.5"; creditsWord() adds the noun: "12.5 credits", "1 credit". */
const creditCount = (n) => (Math.round(n) / 100).toLocaleString('en-US');
const creditsWord = (n) => { const t = creditCount(n); return `${t} ${t === '1' ? 'credit' : 'credits'}`; };

/*
 * The usage credits row, which the Account and usage dialog in Claude Code's new look lists under the plan's windows.
 * It is built from get_usage's `rate_limits.extra_usage` for a Pro, Max, Team or Enterprise plan (`subscription`) and
 * is { label, percent, value, notes, level }, or null when there is no row. With a monthly limit the row is a bar:
 * `percent` is the share spent (the answer's `utilization`, else spent over the limit), and a note reads
 * "$12.34 / $50.00 spent", in credits when the answer counts in credits. Without a limit the row has a `value`:
 * "Unlimited" on a Pro or Max plan, else what was spent. Each note is { text, stop }. `stop` marks the words that say
 * no more can be spent, which the dialog shows with a warning sign; on a Pro or Max plan they say the monthly spend
 * limit was hit, or that the credits ran out. `level` grades `percent` the same way as the plan's windows (levelOf).
 */
function creditsOf(limits, subscription) {
  const t = limits && typeof limits === 'object' ? limits.extra_usage : null;
  const personal = subscription === 'pro' || subscription === 'max';
  if (!t || typeof t !== 'object' || !(personal || subscription === 'team' || subscription === 'enterprise')) return null;
  const reason = t.disabled_reason;
  const stopped = personal && (t.spend_limit_reached === true || reason === 'org_spend_cap_reached');
  const cap = t.monthly_limit, used = t.used_credits;
  const row = ({ percent, value = '', notes = [] }) => {
    const share = percent === undefined ? undefined : Math.max(0, Math.min(100, percent));
    return { label: CREDIT_WORDS.label, percent: share, value, notes, level: share === undefined ? 'normal' : levelOf(share, warningOf(limits.meter)) };
  };
  const stopNote = (text) => ({ text, stop: true });
  if (!t.is_enabled && !(stopped && cap)) {
    if (stopped) return row({ notes: [stopNote(CREDIT_WORDS.spendLimit)] });
    return personal && reason === 'out_of_credits' ? row({ notes: [stopNote(CREDIT_WORDS.outOfCredits)] }) : null;
  }
  if (cap === null && personal) return row({ value: 'Unlimited' });
  if (!finiteNumber(used)) return null;
  const currency = t.currency === undefined || t.currency === null ? 'USD' : t.currency;
  if (typeof currency !== 'string' || !/^[a-z]{3}$/i.test(currency)) return null;
  const inCredits = t.shows_credits === true;
  if (cap === null) return row({ value: `${inCredits ? creditsWord(used) : money(used, currency, true)} spent` });
  if (!finiteNumber(cap)) return null;
  const fit = used % 100 === 0 && cap % 100 === 0;
  const spent = inCredits ? `${creditCount(used)} / ${creditsWord(cap)} spent` : `${money(used, currency, fit)} / ${money(cap, currency, fit)} spent`;
  return row({ percent: finiteNumber(t.utilization) ? t.utilization : cap > 0 ? (used / cap) * 100 : 100,
    notes: [{ text: spent, stop: false }, ...(stopped ? [stopNote(CREDIT_WORDS.spendLimit)] : [])] });
}

/*
 * The windows the dialog shows until its get_usage answer comes, as Claude Code's new look draws them over its
 * session list: the 5-hour and weekly windows the usage meter holds (`held`, heldWindows()), in limitsOf()'s shape, a
 * window already reset at 0% with no reset time; none unless the meter holds a 5-hour window.
 */
function knownLimitsOf(held, now = Date.now()) {
  if (!held || typeof held !== 'object' || !held.five_hour || typeof held.five_hour !== 'object') return [];
  const warnAt = warningOf(held.meter);
  const out = [];
  for (const window of ['five_hour', 'seven_day']) {
    const w = held[window];
    if (!w || typeof w !== 'object' || !finiteNumber(w.utilization)) continue;
    const at = finiteNumber(w.resetsAt) ? w.resetsAt * 1000 : NaN;
    const past = at <= now;
    const percent = past ? 0 : Math.max(0, Math.min(100, Math.round(w.utilization * 1e4) / 100));
    out.push({ label: LIMIT_NAMES[window], window, percent, resetsAt: past || !Number.isFinite(at) ? 0 : at, level: levelOf(percent, warnAt) });
  }
  return out;
}

/* The cloud-provider sign-in methods. With them the program reports no plan usage windows, and Claude Code's panel
   shows no usage meter. */
const CLOUD = Object.freeze(['bedrock', 'vertex', 'foundry']);
/* The usage meter's windows with their names, in the order Claude Code's session list shows them. */
const METER = Object.freeze(['five_hour', 'seven_day', 'seven_day_overage_included'].map((k) => Object.freeze([k, LIMIT_NAMES[k]])));

/*
 * The bars of the usage meter at the foot of Claude Code's session list, from the windows `held` (program-notes.js
 * heldWindows()): [{ label, percent, resetsAt, level }], `percent` the share used, rounded down to a whole percent as
 * the meter shows it, and 0 for a window already reset, `resetsAt` in epoch ms (0 when not known or past), and `level`
 * how the meter grades the share, taken to two decimal places: 'full' at 100%, 'high' from the program's
 * `meter.warning` (100 when it gives none), 'normal' below. The list shows a bar at 'high' or 'full' even while
 * Account & usage is folded, as the panel opens its meter for one.
 */
function meterBars(held, now = Date.now()) {
  if (!held || typeof held !== 'object') return [];
  const warnAt = warningOf(held.meter);
  const out = [];
  for (const [key, label] of METER) {
    const w = held[key];
    if (!w || typeof w !== 'object' || typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) continue;
    const timed = typeof w.resetsAt === 'number' && Number.isFinite(w.resetsAt);
    const past = timed && w.resetsAt * 1000 <= now;
    const share = past ? 0 : Math.min(100, Math.max(0, Math.round(w.utilization * 1e4) / 100));
    out.push({ label, percent: Math.floor(share), resetsAt: timed && !past ? w.resetsAt * 1000 : 0, level: levelOf(share, warnAt) });
  }
  return out;
}

/* The most entries kept of each list of what made up the usage, and the longest name and words kept. */
const BEHAVIOR_ROWS = 50;
const BEHAVIOR_TEXT = 300;
/* A share as the program gives one, a percent from 0 to 100, or null. */
const share = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : null);
/* The entries of `list` that have a name and a share, as { name, pct }, at most BEHAVIOR_ROWS. */
const namedShares = (list) => (Array.isArray(list) ? list : []).filter((x) => x && set(x.name) && share(x.pct) !== null)
  .slice(0, BEHAVIOR_ROWS).map((x) => ({ name: text(x.name, BEHAVIOR_TEXT), pct: share(x.pct) }));
/* The most messages a window's fix sends, and the longest message. */
const FIX_MESSAGES = 10;
const FIX_TEXT = 2000;
/* A window's fix as the program gives it: { keys, messages }, the keys of the advice it acts on and the messages that
   act on it, in the order they go. null without a message, or with one that is not text or is longer than FIX_TEXT, or
   with more than FIX_MESSAGES, since a fix cut short would send only part of what it does. */
const fixOf = (f) => {
  if (!f || typeof f !== 'object' || !Array.isArray(f.messages) || !f.messages.length || f.messages.length > FIX_MESSAGES) return null;
  if (!f.messages.every((m) => set(m) && m.length <= FIX_TEXT)) return null;
  return { keys: (Array.isArray(f.keys) ? f.keys : []).filter(set).slice(0, BEHAVIOR_ROWS).map((k) => text(k, 60)), messages: f.messages.slice() };
};
/*
 * What made up the usage of a plan's limits in the last day and the last week, as the program's get_usage answer gives it
 * (`behaviors`) and Claude Code's Account and usage dialog lists it under What's contributing to your limits usage?:
 * { day, week }, each { behaviors, recommendations, skills, agents, plugins, mcp_servers, fix }: `behaviors` [{ key,
 * pct }] the kinds of use the program counts (cache_miss, long_context and the others), `recommendations` [{ key, pct,
 * title, detail }] the program's own advice where it gives that instead (null when it does not), the next four the
 * shares of each skill, subagent, plugin and MCP server [{ name, pct }], and `fix` fixOf() of the window's, what the
 * dialog's Fix sends (null without one); null for an answer with neither window.
 */
function behaviorsOf(b) {
  if (!b || typeof b !== 'object') return null;
  const windowOf = (w) => {
    if (!w || typeof w !== 'object') return null;
    const kinds = (Array.isArray(w.behaviors) ? w.behaviors : []).filter((x) => x && set(x.key) && share(x.pct) !== null)
      .slice(0, BEHAVIOR_ROWS).map((x) => ({ key: text(x.key, 60), pct: share(x.pct) }));
    const advice = Array.isArray(w.recommendations) ? w.recommendations.filter((x) => x && set(x.key) && share(x.pct) !== null).slice(0, BEHAVIOR_ROWS)
      .map((x) => ({ key: text(x.key, 60), pct: share(x.pct), title: text(x.title, BEHAVIOR_TEXT), detail: text(x.detail, BEHAVIOR_TEXT) })) : null;
    return { behaviors: kinds, recommendations: advice, skills: namedShares(w.skills), agents: namedShares(w.agents), plugins: namedShares(w.plugins),
      mcp_servers: namedShares(w.mcp_servers), fix: fixOf(w.fix) };
  };
  const day = windowOf(b.day);
  const week = windowOf(b.week);
  return day || week ? { day, week } : null;
}

/*
 * What the Account and usage dialog shows for a conversation, from its process's answers: `signIn` { method, label,
 * plan }, `account` the email, organization and subscription type its answer to initialize gives, `figures` the cost,
 * times and lines of its newest get_usage answer ({ costUsd, apiMs, wallMs, added, removed }, null before one),
 * `models` modelUsage(), `subscription`, `limits` limitsOf() and `credits` creditsOf() (empty and null unless the
 * program reads a plan's limits), `known` the windows shown until the next answer comes (knownLimitsOf() of
 * `held`, the usage meter's windows), `at` when that answer came (epoch ms, 0 before one), and `onboarding`
 * whether the page shows Learn Claude Code (onboardingOf), and `behaviors` behaviorsOf() of the answer's, which Claude
 * Code's dialog shows for every sign-in but a cloud provider's (null then). The cost is left out with a claude.ai account.
 */
function detailsOf({ sessionId, title = '', login, info = null, report = null, onboarding = false, held = null, now = Date.now() }) {
  const a = info && info.account && typeof info.account === 'object' ? info.account : {};
  const plan = set(a.subscriptionType) ? text(a.subscriptionType, 60) : '';
  const s = report && report.session && typeof report.session === 'object' ? report.session : null;
  const withCost = !login || login.method !== 'claudeAi';
  const figures = s ? { costUsd: withCost ? number(s.total_cost_usd) : null, apiMs: number(s.total_api_duration_ms), wallMs: number(s.total_duration_ms),
    added: number(s.total_lines_added), removed: number(s.total_lines_removed) } : null;
  const models = s ? modelUsage(s.model_usage).map((m) => (withCost ? m : { ...m, costUsd: null })) : [];
  const subscription = report && set(report.subscription_type) ? text(report.subscription_type, 60) : '';
  const readsLimits = !!report && report.rate_limits_available === true;
  return {
    sessionId, title: text(title, 120),
    signIn: { method: login ? login.method || '' : '', label: login ? String(login.value || '') : '', plan },
    account: { email: text(a.email, 200), organization: text(a.organization, 200), subscriptionType: plan },
    figures, models, subscription,
    limits: readsLimits ? limitsOf(report.rate_limits, report.subscription_type) : [],
    credits: readsLimits ? creditsOf(report.rate_limits, report.subscription_type) : null,
    known: knownLimitsOf(held, now),
    at: report && Number.isFinite(report.at) ? report.at : 0,
    onboarding: onboarding === true,
    behaviors: report && !(login && CLOUD.includes(login.method)) ? behaviorsOf(report.behaviors) : null,
  };
}

/*
 * The engine's Account & usage. deps:
 *   channels()             the engine's channels (ctx.channels), the default first
 *   env                    the extension's environment
 *   cwd()                  optional: the folder for the project settings when no conversation is in front
 *   transcriptOf(conv)     optional: the conversation's transcript path, or ''; by default looked for in its channel's
 *                          Claude Code folder (sessions.transcriptOf)
 *   extraRows(sessionId)   optional: more rows for the conversation's figures, after these
 *   onReport(conv, session)   optional: hears each get_usage answer's `session` (its cost, times and model_usage) as it
 *                          comes, whether or not it is the conversation in front
 *   home, platform, managed, now   for checks
 *
 * The engine calls track(conv) for each Conversation it makes, and again each time it hands out one it made before
 * (subscribing again, as a disposed conversation drops its listeners); closed(id) when a chat tab lets one go,
 * release(conv) once it no longer keeps one that was let go, forget(id) when one is deleted, changed() when the channels
 * change, and accountChanged() when a window signed the program in or out.
 */
function createAccount(deps = {}) {
  const channelsOf = () => {
    const l = safe(() => (typeof deps.channels === 'function' ? deps.channels() : null), null);
    return Array.isArray(l) && l.length ? l : [{ name: 'Claude Code', program: '', args: [], env: {} }];
  };
  const env = deps.env || process.env;
  const now = deps.now || Date.now;
  const home = deps.home || os.homedir();
  const platform = deps.platform || process.platform;
  const managed = Object.prototype.hasOwnProperty.call(deps, 'managed') ? deps.managed : MANAGED[platform];
  /* The MDM policy and the HKCU value (managed.js), read in the background; this machine's unless the checks give
     their own. */
  const sources = deps.managedSources || (platform === process.platform ? managedSources() : null);
  const listeners = new Set();
  const entries = new Map();
  const transcripts = new Map();
  /* Each channel's usage windows (heldWindows()), from what any of its conversations' programs said last: one set for
     the account the channel signs in to, as Claude Code's extension holds one for all its sessions. */
  const held = new Map();

  const fire = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the listener's own */ } } };
  const sourcesSub = sources && typeof sources.onChange === 'function' ? safe(() => sources.onChange(fire), null) : null;
  const documents = () => (sources ? safe(() => sources.peek(), []) || [] : []);
  const channelEnv = (name) => ({ ...env, ...(pick(channelsOf(), name).env || {}) });
  const transcriptOf = (conv) => {
    if (typeof deps.transcriptOf === 'function') return safe(() => deps.transcriptOf(conv), '') || '';
    return safe(() => sessions.transcriptOf(conv.id, { cwd: conv.cwd, env: channelEnv(conv.channel()) }), '') || '';
  };
  const programInfo = (conv) => {
    const i = safe(() => (typeof conv.programInfo === 'function' ? conv.programInfo() : null), null);
    return i && typeof i === 'object' && typeof i.then !== 'function' ? i : null;
  };
  const channelOf = (conv) => String(safe(() => conv.channel(), '') || '');
  /* The process's answer to initialize while it still says how the program signs in: not the one a sign-in or sign-out
     made out of date. */
  const current = (e) => (e && e.info && e.info !== e.stale ? e.info : null);
  /* Stores the windows that a program of conversation `conv` reported as its channel's windows. Returns whether they
     changed. */
  const hold = (conv, windows) => {
    const name = pick(channelsOf(), channelOf(conv)).name;
    const before = held.get(name) || null;
    const next = heldWindows(before, windows);
    if (next === before) return false;
    if (next) held.set(name, next); else held.delete(name);
    return true;
  };

  /* Asks the program for its figures; an answer that comes after a later ask, or after the conversation was let go, is
     dropped. Resolves once the answer is kept, or dropped, never rejecting. */
  const ask = (e) => {
    if (typeof e.conv.usage !== 'function') return Promise.resolve();
    const n = ++e.asked;
    let p;
    try { p = Promise.resolve(e.conv.usage()); } catch (_) { return Promise.resolve(); }
    return p.then((r) => {
      const session = r && typeof r === 'object' && r.session && typeof r.session === 'object' ? r.session : null;
      if (session && typeof deps.onReport === 'function') safe(() => deps.onReport(e.conv, session), null);
      if (n !== e.asked || entries.get(e.conv.id) !== e) return;
      if (session) e.report = { session, subscription_type: r.subscription_type, rate_limits_available: r.rate_limits_available, rate_limits: r.rate_limits, behaviors: r.behaviors, at: now() };
      /* The plan's windows the answer gives go to the usage meter, as Claude Code's extension passes them on. */
      const moved = !!r && typeof r === 'object' && hold(e.conv, windowsOfUsage(r.rate_limits, now()));
      const f = figuresOfUsage(session);
      if (!f) { if (moved) fire(); return; }
      const before = JSON.stringify(e.live ? { ...e.live, at: 0 } : null);
      e.live = { ...f, at: now() };
      if (JSON.stringify({ ...e.live, at: 0 }) !== before || moved) fire();
    }, () => { /* the next turn asks again */ });
  };

  /* The program answered initialize: a new process, whose figures are asked for at once. */
  const noteProgram = (e) => {
    const info = programInfo(e.conv);
    if (!info || info === e.info) return false;
    e.info = info;
    e.infoChannel = channelOf(e.conv);
    ask(e);
    return true;
  };

  const onEvent = (e, ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'options') {
      const channel = channelOf(e.conv);
      if (noteProgram(e) || channel !== e.channel) { e.channel = channel; fire(); }
    } else if (ev.type === 'usage' && number(ev.costUsd) !== null) {
      e.costSum += ev.costUsd;
      e.costSeen = true;
      e.costAt = now();
      if (!e.live) fire();
    } else if (ev.type === 'turnEnd') {
      noteProgram(e);
      ask(e);
    } else if (ev.type === 'title') fire();
    else if (ev.type === 'rateLimit' && ev.windows) {
      /* The program reports that some of the plan's usage windows changed (program-notes.js windowsOf()). The limits
         shown are updated from them, as Claude Code's panel updates from each event's windows between its get_usage
         readings. */
      const base = e.report || { session: null, subscription_type: undefined, rate_limits_available: false, rate_limits: undefined, at: now() };
      const limits = withWindows(base.rate_limits, ev.windows);
      const moved = hold(e.conv, ev.windows);
      if (limits === base.rate_limits && base.rate_limits_available === true) { if (moved) fire(); return; }
      e.report = { ...base, rate_limits_available: true, rate_limits: limits, at: now() };
      fire();
    }
  };

  const track = (conv) => {
    if (!conv || typeof conv !== 'object' || typeof conv.id !== 'string' || !conv.id) return;
    let e = entries.get(conv.id);
    if (e) {
      try { e.unsub(); } catch (_) { /* gone */ }
      /* Another Conversation for the same id has a mapper of its own, whose first cost is the session's whole cost. */
      if (e.conv !== conv) { e.conv = conv; e.info = null; e.stale = null; e.costSum = 0; e.costSeen = false; }
    } else {
      e = { conv, unsub: () => {}, open: true, info: null, stale: null, infoChannel: '', channel: '', live: null, report: null, asked: 0, costSum: 0, costSeen: false, costAt: 0 };
      entries.set(conv.id, e);
    }
    e.open = true;
    e.channel = channelOf(conv);
    const entry = e;
    const off = safe(() => conv.on((ev) => onEvent(entry, ev)), null);
    e.unsub = typeof off === 'function' ? off : () => {};
    noteProgram(e);
    fire();
  };

  const keptFigures = (e) => {
    const file = transcriptOf(e.conv);
    if (!file) return null;
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    const stamp = `${file}:${st.size}:${st.mtimeMs}`, hit = transcripts.get(e.conv.id);
    if (hit && hit.stamp === stamp) return hit.value;
    const r = afterLastReply(file, e.conv.id);
    const value = r.figures ? { ...r.figures, at: r.at || 0 } : null;
    if (transcripts.size > MAX_KEPT) transcripts.clear();
    if (Date.now() - st.mtimeMs > RACY_MS) transcripts.set(e.conv.id, { stamp, value }); else transcripts.delete(e.conv.id);
    return value;
  };

  /* The newest figures of a conversation: the program's last answer, else its turns' cost, against the transcript's. */
  const figuresOf = (e) => {
    const running = !!safe(() => e.conv.running(), false);
    if (e.live && running) return e.live;
    const k = keptFigures(e);
    if (e.live) return k && k.at > e.live.at ? k : e.live;
    if (e.costSeen) {
      const own = { costUsd: e.costSum, apiMs: null, wallMs: null, added: null, removed: null, models: [], at: e.costAt };
      return k && k.costUsd !== null && k.costUsd >= e.costSum ? k : complete(own) || k;
    }
    return k;
  };

  /* Variable `name` as the program of `channel` in `cwd` gets it ({ value, from }), or null. */
  const variable = (name, { channel = '', cwd = '' } = {}) => {
    const ch = pick(channelsOf(), channel);
    return lookup(programLayers({ env, channel: ch, cwd, home, platform, managed, documents: documents() }).layers, name);
  };

  const signIn = (e) => {
    const chans = channelsOf();
    const ch = pick(chans, e ? channelOf(e.conv) : '');
    const label = chans.length > 1 ? `Sign-in (${ch.name})` : 'Sign-in';
    const cwd = e ? String(e.conv.cwd || '') : String(safe(() => (typeof deps.cwd === 'function' ? deps.cwd() : ''), '') || '');
    const of = { channel: ch.name, many: chans.length > 1, cwd };
    if (current(e) && e.infoChannel === ch.name) {
      const where = (name) => variable(name, { channel: ch.name, cwd });
      const r = signInFromProgram(e.info, { running: !!safe(() => e.conv.running(), false), label, where, ...(deps.environ ? { environ: deps.environ } : {}) });
      if (r) return { ...r, of };
    }
    return { ...signInFromFiles({ env, channel: ch, cwd, home, platform, managed, documents: documents(), label }), of };
  };

  /* The links for `login` (signIn()'s answer), the conversation in front being `shown`. */
  const linksOf = (login, shown) => {
    const out = [];
    const named = login.of.many ? [login.of.channel] : [];
    if (shown) out.push({ label: 'View details', command: COMMANDS.details, arguments: [{ sessionId: shown.conv.id }] });
    if (login.method === 'none') out.push({ label: 'Sign in', command: COMMANDS.signIn, arguments: ['claude', ...named] });
    if (login.method === 'claudeAi' || login.console) {
      const arg = named.length ? { channel: named[0] } : {};
      const still = safe(() => stillSetFor({ env, channel: pick(channelsOf(), login.of.channel), cwd: login.of.cwd, home, platform, managed, documents: documents() }), null);
      if (still) arg.stillSet = still;
      out.push({ label: 'Log out', command: COMMANDS.logOut, arguments: [arg] });
    }
    return out.slice(0, 3);
  };

  const row = ({ label, value, tooltip }) => (tooltip ? { label, value, tooltip } : { label, value });

  /* The way in a forceLoginMethod of the managed tier leaves the program of `of` (signIn()'s), as forcedLogin, or
     nothing. */
  const forcedOf = (of) => {
    const f = safe(() => forcedLoginOf(programLayers({ env, channel: pick(channelsOf(), of.channel), cwd: of.cwd, home, platform, managed, documents: documents() }).tier), '');
    return f ? { forcedLogin: f } : {};
  };

  function accountInfo(sessionId) {
    try {
      const e = typeof sessionId === 'string' && sessionId ? entries.get(sessionId) : null;
      const shown = e && e.open ? e : null;
      const login = signIn(shown);
      const top = login.method === 'claudeAi' ? [] : [row(login)];
      const links = linksOf(login, shown);
      const forced = forcedOf(login.of);
      /* The usage meter of the channel shown. It is the same whichever of the channel's conversations is in front, and
         also when none is. */
      const bars = CLOUD.includes(login.method) ? [] : meterBars(held.get(login.of.channel), now());
      if (!shown) return { rows: top.concat([{ label: 'This window', value: 'No conversation running', tooltip: NO_CONVERSATION }]), bars, links, ...forced };
      const more = { ...(shown.launchAt ? { launchChangedAt: shown.launchAt } : {}), ...forced };
      const said = current(shown) && shown.infoChannel === login.of.channel ? current(shown) : null;
      const onboarding = onboardingOf(login, said, (name) => variable(name, { channel: login.of.channel, cwd: login.of.cwd }));
      /* Until the program answers, the dialog shows the meter's windows, as the panel's dialog does. */
      const details = detailsOf({ sessionId: shown.conv.id, title: String(shown.conv.title || ''), login, info: current(shown), report: shown.report, onboarding,
        held: CLOUD.includes(login.method) ? null : held.get(login.of.channel), now: now() });
      const figures = rows(figuresOf(shown), { withCost: login.method !== 'claudeAi' });
      const extra = typeof deps.extraRows === 'function' ? safe(() => deps.extraRows(sessionId), []) : [];
      const all = figures.concat(Array.isArray(extra) ? extra.filter((r) => r && typeof r.label === 'string') : []);
      if (!all.length) return { rows: top.concat([{ label: 'This conversation', value: 'No figures yet', tooltip: NOT_YET }]), bars, links, details, ...more };
      return { rows: top, bars, links, details, conversation: { title: String(shown.conv.title || ''), rows: all }, ...more };
    } catch (_) {
      return null;
    }
  }

  return {
    track,
    /* Variable `name` as the program of a conversation gets it before it starts: { value, from }, or null. `o` is
       { channel, cwd }, the conversation's channel and folder. */
    variable,
    closed(id) { const e = entries.get(id); if (!e || !e.open) return; e.open = false; e.asked++; fire(); },
    /* The Account and usage dialog opens on conversation `id`: its program is asked for its figures again, as Claude
       Code's dialog asks get_usage each time it opens, so that the time the conversation has run is as of now.
       Resolves once that answer is kept (accountInfo() then gives it), at once for a conversation not open here or
       with no process running, whose figures stay those kept before; never rejects. */
    refresh(id) {
      const e = entries.get(id);
      if (!e || !e.open || !safe(() => e.conv.running(), false)) return Promise.resolve();
      return ask(e);
    },
    forget(id) { const e = entries.get(id); if (!e) return; try { e.unsub(); } catch (_) { /* gone */ } entries.delete(id); transcripts.delete(id); fire(); },
    /* The engine no longer keeps conversation `conv`, closed (index.js release()): its entry keeps what it has learnt
       for the conversation made for the same id next (track()), and in place of the object only what it reads of one
       that is not open, so that the object can go. An entry that holds another object, or one open again, is left. */
    release(conv) {
      const e = conv && typeof conv.id === 'string' ? entries.get(conv.id) : null;
      if (!e || e.conv !== conv || e.open) return;
      try { e.unsub(); } catch (_) { /* gone */ }
      e.unsub = () => {};
      const channel = channelOf(conv);
      e.conv = { id: conv.id, cwd: String(conv.cwd || ''), title: String(conv.title || ''), channel: () => channel, running: () => false, released: true };
    },
    /* For the checks: the ids whose entry holds the conversation object itself. */
    holding: () => [...entries.values()].filter((e) => !e.conv.released).map((e) => e.conv.id),
    changed: fire,
    /* Conversation `id`'s process is to be started otherwise (conversation.js launchChanged): its answer to initialize
       no longer says how its next program signs in, which the files say until that one answers. */
    programChanged(id) { const e = entries.get(id); if (!e) return; e.launchAt = now(); if (e.info) e.stale = e.info; fire(); },
    /* The channels or the process wrapper changed: a conversation whose process does not run, whose last process said
       how a program started before the change signed in, reads that from the settings until its next process answers.
       Each conversation's accountInfo() gives the time as launchChangedAt: a turn that failed to sign in before it says
       nothing of the program started after it (chat/src/host/claude-extras.js). */
    launchesChanged() {
      const at = now();
      for (const e of entries.values()) {
        e.launchAt = at;
        if (e.info && !safe(() => e.conv.running(), false)) e.stale = e.info;
      }
      fire();
    },
    /* A window signed the program in or out: the conversations' answers to initialize no longer say how it signs in,
       nor do the plan and limits of their last get_usage answers, nor the usage meter's windows, until their processes
       answer again. */
    accountChanged() {
      held.clear();
      for (const e of entries.values()) {
        if (e.info) e.stale = e.info;
        if (e.report) e.report = { ...e.report, subscription_type: undefined, rate_limits_available: false, rate_limits: undefined, behaviors: undefined };
      }
      fire();
    },
    accountInfo,
    onDidChangeAccountInfo(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      listeners.add(fn);
      return { dispose() { listeners.delete(fn); } };
    },
    dispose() {
      if (sourcesSub && typeof sourcesSub.dispose === 'function') safe(() => sourcesSub.dispose(), null);
      for (const e of entries.values()) { try { e.unsub(); } catch (_) { /* gone */ } }
      entries.clear();
      transcripts.clear();
      held.clear();
      listeners.clear();
    },
  };
}

module.exports = {
  createAccount, methodOf, methodOfAccount, signInFromFiles, signInFromProgram, programLayers, environHas, environLater, figuresOfUsage, figuresOfCostState,
  afterLastReply, rows, cost, duration, lookup, settingsFiles, managedFiles, LABELS, MANAGED, NOT_YET, NO_CONVERSATION,
  detailsOf, behaviorsOf, FIX_MESSAGES, FIX_TEXT, modelUsage, limitsOf, creditsOf, knownLimitsOf, CREDIT_WORDS, meterBars, METER, LIMIT_NAMES, CLOUD, COMMANDS, STILL_SET, stillSet, stillSetFor, onboardingOf, wrapperOf, ANALYTICS_OFF, forcedLoginOf, FORCED_LOGINS,
};
