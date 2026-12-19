// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This module keeps the codex programs the tests start from connecting anywhere but this machine. Codex 0.179 sends
 * model requests to the address of the model provider selected in config.toml. The built-in openai provider reads
 * openai_base_url from that file and ignores the OPENAI_BASE_URL environment variable. Without openai_base_url, it
 * sends requests to api.openai.com or chatgpt.com. When features.plugins is on (the default), the app-server fetches
 * the curated plugins from GitHub at each start. It runs git ls-remote, then contacts api.github.com and then
 * chatgpt.com's backend. When analytics is on, codex sends metrics to OpenAI's Statsig endpoint. Codex's own extension
 * enables analytics with --analytics-default-enabled. Signing in adds connections to ChatGPT's backend and token
 * refreshes. Codex's HTTP client (reqwest's default) and its WebSocket dialer (tokio-tungstenite with its proxy
 * feature) use HTTPS_PROXY, HTTP_PROXY, ALL_PROXY and NO_PROXY for their proxy settings. The plugin sync runs git,
 * which reads the same variables through curl.
 *
 *   start({ dir })          the guard: a proxy, in a process of its own, on 127.0.0.1 that answers a connection to any
 *                           other host with 403 and records it in <dir>/events.jsonl (one JSON object a line, kind
 *                           'connect' or 'http', with the host and port asked for), and passes one to 127.0.0.1,
 *                           localhost or ::1 on (kind 'local'), and one VS Code itself makes (kind 'window'). VS Code's
 *                           own requests reach the proxy only on Windows. The proxy recognizes them by the VS Code name
 *                           in Chromium's user agent. On Windows it also reads which program made a connection to
 *                           another host, with its parent processes. A connection from a program with no codex in
 *                           that chain, or from one whose name could not be read and that asked for one of
 *                           Anthropic's hosts, is refused all the same but recorded as kind 'other', not as codex's.
 *                           Resolves with
 *                           { dir, port, url, env(), events(), stop() }; env()
 *                           gives the variables that point a program's connections at the proxy, plus the one that
 *                           keeps codex's remote control from starting (proxyEnv()).
 *   watch(guard, onEvent)   reads the events file every 200 ms and calls onEvent for each new event except 'local' and
 *                           'window'. This includes starts a check refused (kind 'refused', from wrap() and
 *                           refuseIfFar()). Returns a function that reads the file once more before it stops watching.
 *   describe(event)         one line on an event, naming what was asked for.
 *   checkConfig({ codexHome, cwd, args, env })
 *                           { ok, problems, providers }: whether each model provider the configuration selects has its
 *                           address on 127.0.0.1, localhost or ::1: the model_provider of the profile in use, else the
 *                           top level's (openai when none), and every profile's, read from /etc/codex/config.toml (not
 *                           on Windows), CODEX_HOME's and each .codex/config.toml from the project's root (its .git)
 *                           down to `cwd`, and the -c overrides and --profile of `args`. A problem names the key and
 *                           the files read.
 *   writeLocalConfig(codexHome, { baseUrl })
 *                           preserves existing settings in CODEX_HOME's config.toml and adds the settings that keep
 *                           codex on this machine: a model provider at `baseUrl` (by default 127.0.0.1:9, where nothing
 *                           answers) when config.toml sets neither model_provider nor profile, the provider's table
 *                           kept as it is when the file already has that table; and openai_base_url at 127.0.0.1:9 (for
 *                           conversations whose rollout recorded the built-in openai provider: they keep using it when
 *                           resumed), analytics turned off, no metrics exporter and the plugins feature turned off,
 *                           each only where the file does not set it, and not in a table the file writes inline or with
 *                           dotted keys. Returns the file's path.
 *   wrap(real, at, guard)   writes a bash script at `at`. The script runs checkConfig with the CODEX_HOME, working
 *                           directory and arguments codex would use. If the check fails, the script records the
 *                           refusal, prints the reason to stderr and exits with status 1. Otherwise it runs `real` with
 *                           env()'s variables under the name used to start the script.
 *   guardExtensions(dir, guard)
 *                           puts such a program in place of the codex that each openai.chatgpt folder in extensions
 *                           folder `dir` ships, which Codex's own panel runs and Agent Tower runs for a channel that
 *                           names no program. The codex moves to bin/<platform>/.codex-net-guard/, beside links to the
 *                           files it finds next to itself. Returns { wrapped, skipped }. On Windows, a script cannot
 *                           replace codex.exe, so guardExtensions skips each codex.exe and gives the reason.
 *   guardPath(env, guard)   the same for the first codex on env's PATH: a folder holding the program is put first on
 *                           env.PATH. Returns the path to the codex that the wrapper takes precedence over, or '' if
 *                           there is none. On Windows it only finds the codex.exe or codex.cmd there and returns it,
 *                           leaving PATH as it is.
 *   guardProgram(real, guard, { codexHome, cwd, env })
 *                           what to start instead of a codex program `real` that a test names itself (a channel's
 *                           program, say): a wrapper of wrap() in <guard dir>/programs/; on Windows `real` itself,
 *                           whose configuration is checked now when `codexHome` is given, and whose starter (the
 *                           channel's env, or the window) must then give it env()'s variables.
 *   refuseIfFar({ codexHome, cwd, env }, guard)
 *                           checkConfig() once, now, recording a refusal (kind 'refused') when it fails: the check a
 *                           window gets before it starts when its codex cannot be wrapped (on Windows).
 *
 * On Windows, the window starts with env()'s variables. Codex's extension and Agent Tower pass the extension host's
 * environment to the codex programs they start. The window starts with http.proxySupport off so the extension host's
 * own requests bypass the proxy. VS Code's own requests (the marketplace, its CDN) then come to the proxy as well, with
 * Chromium's user agent, and are passed on as 'window'; before the window starts, VS Code's command line installs the
 * extensions without the proxy variables. refuseIfFar checks the configuration once before the window starts. If
 * refuseIfFar refuses the configuration, the current test step fails, but the window still starts with the proxy in its
 * environment.
 *
 * As a program: `node codex-net-guard.js --serve <dir>` is the proxy, which ends when its stdin does, and a wrapper
 * runs `node codex-net-guard.js --check <dir> [codex's arguments]` to check the configuration.
 */
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const LOCAL_HOSTS = Object.freeze(['127.0.0.1', 'localhost', '::1']);
const NO_PROXY = LOCAL_HOSTS.join(',');
const OFFICIAL = 'openai.chatgpt';
const EVENTS = 'events.jsonl';
const PORT_FILE = 'port';
/* The folder beside a wrapper that holds the codex it runs. */
const HIDDEN = '.codex-net-guard';
/* A wrapper's first lines carry this mark, so a wrapper is never wrapped again. */
const MARK = 'codex-net-guard wrapper';
const PROVIDER = 'local-test';
/* Port 9 (discard): no test listens there, so a turn sent to it fails on this machine. */
const NOWHERE = 'http://127.0.0.1:9/v1';
/* Built-in model providers whose address is on this machine unless CODEX_OSS_BASE_URL moves it. */
const LOCAL_BUILT_IN = Object.freeze({ ollama: 'http://localhost:11434/v1', lmstudio: 'http://localhost:1234/v1' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isLocalHost(h) {
  return LOCAL_HOSTS.includes(String(h || '').toLowerCase().replace(/^\[(.*)\]$/, '$1'));
}
function isLocalUrl(u) {
  try {
    const url = new URL(String(u));
    return /^(https?|wss?):$/.test(url.protocol) && isLocalHost(url.hostname);
  } catch (_) { return false; }
}

/* ---------- config.toml ---------- */

/* TOML as far as Codex's configuration uses it: tables, arrays of tables, dotted and quoted keys, strings of the four
   kinds, numbers, booleans, arrays and inline tables; a date is kept as its text. An error names the file and line. */
function parseToml(text, file = 'config.toml') {
  const root = {};
  let cur = root;
  let i = 0, line = 1;
  const n = text.length;
  const fail = (msg) => { throw new Error(`${file}:${line}: ${msg}`); };
  const skipWs = () => { while (i < n && (text[i] === ' ' || text[i] === '\t')) i++; };
  const skipComment = () => { if (text[i] === '#') while (i < n && text[i] !== '\n') i++; };
  const skipAll = () => {
    for (;;) {
      skipWs(); skipComment();
      if (text[i] === '\n') { i++; line++; continue; }
      if (text[i] === '\r') { i++; continue; }
      return;
    }
  };
  const escape = (multi) => {
    const c = text[i++];
    const map = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', e: '\x1b', '"': '"', '\\': '\\' };
    if (c in map) return map[c];
    if (c === 'u' || c === 'U') {
      const h = text.slice(i, i + (c === 'u' ? 4 : 8));
      if (!/^[0-9a-fA-F]+$/.test(h) || h.length !== (c === 'u' ? 4 : 8)) fail('a bad \\u escape');
      i += h.length;
      return String.fromCodePoint(parseInt(h, 16));
    }
    if (multi && /[ \t\r\n]/.test(c || '')) {
      i--;
      while (i < n && /[ \t\r\n]/.test(text[i])) { if (text[i] === '\n') line++; i++; }
      return '';
    }
    return fail(`a bad escape \\${c}`);
  };
  const basic = () => {
    if (text.startsWith('"""', i)) {
      i += 3;
      if (text[i] === '\r') i++;
      if (text[i] === '\n') { i++; line++; }
      let out = '';
      for (;;) {
        if (i >= n) fail('an unclosed """');
        if (text.startsWith('"""', i)) { i += 3; while (text[i] === '"') { out += '"'; i++; } return out; }
        const c = text[i++];
        if (c === '\\') { out += escape(true); continue; }
        if (c === '\n') line++;
        out += c;
      }
    }
    i++;
    let out = '';
    for (;;) {
      if (i >= n || text[i] === '\n') fail('an unclosed string');
      const c = text[i++];
      if (c === '"') return out;
      out += c === '\\' ? escape(false) : c;
    }
  };
  const literal = () => {
    if (text.startsWith("'''", i)) {
      i += 3;
      if (text[i] === '\r') i++;
      if (text[i] === '\n') { i++; line++; }
      const end = text.indexOf("'''", i);
      if (end < 0) fail("an unclosed '''");
      let e = end + 3;
      while (text[e] === "'") e++;
      const out = text.slice(i, e - 3);
      line += (out.match(/\n/g) || []).length;
      i = e;
      return out;
    }
    i++;
    const end = text.indexOf("'", i), nl = text.indexOf('\n', i);
    if (end < 0 || (nl >= 0 && nl < end)) fail('an unclosed string');
    const out = text.slice(i, end);
    i = end + 1;
    return out;
  };
  const key = () => {
    skipWs();
    if (text[i] === '"') return basic();
    if (text[i] === "'") return literal();
    const s = i;
    while (i < n && /[A-Za-z0-9_-]/.test(text[i])) i++;
    if (s === i) fail('a key was expected');
    return text.slice(s, i);
  };
  const dotted = () => {
    const parts = [key()];
    for (;;) { skipWs(); if (text[i] !== '.') return parts; i++; parts.push(key()); }
  };
  const setPath = (obj, parts, v) => {
    let o = obj;
    for (const p of parts.slice(0, -1)) {
      if (o[p] === undefined) o[p] = {};
      else if (!isObj(o[p])) fail(`${parts.join('.')} is set twice`);
      o = o[p];
    }
    const last = parts[parts.length - 1];
    if (Object.prototype.hasOwnProperty.call(o, last)) fail(`${parts.join('.')} is set twice`);
    o[last] = v;
  };
  const value = () => {
    skipWs();
    const c = text[i];
    if (c === '"') return basic();
    if (c === "'") return literal();
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) {
        skipAll();
        if (text[i] === ']') { i++; return arr; }
        arr.push(value());
        skipAll();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return arr; }
        fail('a , or ] was expected in an array');
      }
    }
    if (c === '{') {
      i++;
      const obj = {};
      skipWs();
      if (text[i] === '}') { i++; return obj; }
      for (;;) {
        const k = dotted();
        skipWs();
        if (text[i] !== '=') fail('an = was expected');
        i++;
        setPath(obj, k, value());
        skipWs();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return obj; }
        fail('a , or } was expected in an inline table');
      }
    }
    const s = i;
    while (i < n && !/[,\]}\s#]/.test(text[i])) i++;
    let raw = text.slice(s, i);
    /* TOML allows a space in place of the T between a date and a time. */
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && text[i] === ' ' && /^\d{2}:/.test(text.slice(i + 1, i + 4))) {
      const s2 = ++i;
      while (i < n && !/[,\]}\s#]/.test(text[i])) i++;
      raw += ` ${text.slice(s2, i)}`;
    }
    if (!raw) fail('a value was expected');
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    const num = raw.replace(/_/g, '');
    if (/^[+-]?(\d+(\.\d+)?([eE][+-]?\d+)?|inf|nan)$/.test(num)) return Number(num.replace(/inf$/, 'Infinity'));
    return raw;
  };
  const table = (parts, array) => {
    let o = root;
    parts.forEach((p, k) => {
      const last = k === parts.length - 1;
      if (last && array) {
        if (o[p] === undefined) o[p] = [];
        if (!Array.isArray(o[p])) fail(`${parts.join('.')} is not an array of tables`);
        const t = {};
        o[p].push(t);
        o = t;
        return;
      }
      if (o[p] === undefined) o[p] = {};
      o = Array.isArray(o[p]) ? o[p][o[p].length - 1] : o[p];
      if (!isObj(o)) fail(`${parts.join('.')} is not a table`);
    });
    return o;
  };
  while (i < n) {
    skipWs(); skipComment();
    if (i >= n) break;
    if (text[i] === '\r') { i++; continue; }
    if (text[i] === '\n') { i++; line++; continue; }
    if (text[i] === '[') {
      const array = text[i + 1] === '[';
      i += array ? 2 : 1;
      const parts = dotted();
      skipWs();
      if (text[i] !== ']' || (array && text[i + 1] !== ']')) fail('a ] was expected');
      i += array ? 2 : 1;
      cur = table(parts, array);
    } else {
      const k = dotted();
      skipWs();
      if (text[i] !== '=') fail('an = was expected');
      i++;
      setPath(cur, k, value());
    }
    skipWs(); skipComment();
    if (i < n && text[i] !== '\n' && text[i] !== '\r') fail('the line goes on after its value');
  }
  return root;
}

/* `b` on top of `a`: tables are merged key by key, and any other value in `b` replaces the one in `a`. */
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  return out;
}

/* The configuration files Codex reads for a start in `cwd`, lowest first: the system's, CODEX_HOME's, and the
   .codex/config.toml of each folder from the project's root down to `cwd`. The root is the nearest folder above with a
   .git (a folder with a HEAD, or a file), or `cwd` itself when there is none; CODEX_HOME's own .codex folder is
   skipped. Codex reads a project's files only when the project is trusted; this reads them all, which can only add
   problems. */
function configFiles(codexHome, cwd, platform = process.platform) {
  const out = [];
  const real = (f) => { try { return fs.realpathSync(f); } catch (_) { return path.resolve(f); } };
  const add = (f) => { if (fs.existsSync(f) && !out.some((x) => real(x) === real(f))) out.push(f); };
  if (platform !== 'win32') add('/etc/codex/config.toml');
  add(path.join(codexHome, 'config.toml'));
  if (cwd) {
    const dirs = [];
    const gitAt = (d) => {
      try { const st = fs.statSync(path.join(d, '.git')); return st.isFile() || fs.existsSync(path.join(d, '.git', 'HEAD')); } catch (_) { return false; }
    };
    let rootDir = '';
    for (let d = path.resolve(cwd); ; d = path.dirname(d)) { dirs.unshift(d); if (gitAt(d)) { rootDir = d; break; } if (path.dirname(d) === d) break; }
    for (const d of rootDir ? dirs : [path.resolve(cwd)]) {
      if (real(path.join(d, '.codex')) === real(codexHome)) continue;
      add(path.join(d, '.codex', 'config.toml'));
    }
  }
  return out;
}

/* Reads the -c key=value overrides and the --profile from codex's arguments `args`: { overrides: [[parts, value]],
   profile }. */
function cliOverrides(args) {
  const overrides = [];
  let profile = '';
  const take = (kv) => {
    const eq = kv.indexOf('=');
    if (eq <= 0) return;
    const k = kv.slice(0, eq).trim(), raw = kv.slice(eq + 1).trim();
    let v;
    try { v = parseToml(`v = ${raw}\n`).v; } catch (_) { v = raw; }
    overrides.push([k.split('.').map((p) => p.trim().replace(/^"(.*)"$/, '$1')), v]);
  };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a === '-c' || a === '--config') take(String(args[++i] || ''));
    else if (a.startsWith('--config=')) take(a.slice(9));
    else if (/^-c./.test(a)) take(a.slice(2));
    else if (a === '-p' || a === '--profile') profile = String(args[++i] || '');
    else if (a.startsWith('--profile=')) profile = a.slice(10);
  }
  return { overrides, profile };
}

/** Checks that each model provider a codex would select has its address on this machine, given the codex's arguments
    `args`, its folder `cwd` and CODEX_HOME `codexHome`: { ok, problems, providers: [{ id, where, url, from }] }. */
function checkConfig({ codexHome, cwd = process.cwd(), args = [], env = process.env } = {}) {
  const problems = [];
  let cfg = {};
  const files = configFiles(codexHome, cwd);
  for (const f of files) {
    try { cfg = merge(cfg, parseToml(fs.readFileSync(f, 'utf8'), f)); } catch (e) { problems.push(`${f} cannot be read as TOML (${e.message})`); }
  }
  const cli = cliOverrides(args);
  for (const [parts, v] of cli.overrides) {
    let o = cfg;
    for (const p of parts.slice(0, -1)) { if (!isObj(o[p])) o[p] = {}; o = o[p]; }
    o[parts[parts.length - 1]] = v;
  }
  const where = files.length ? files.join(', ') : `no config.toml (CODEX_HOME ${codexHome})`;
  const profiles = isObj(cfg.profiles) ? cfg.profiles : {};
  const tables = isObj(cfg.model_providers) ? cfg.model_providers : {};
  const providerOf = (scope) => (scope && typeof scope.model_provider === 'string' && scope.model_provider) || '';
  const top = providerOf(cfg) || 'openai';
  const picks = [];
  const inUse = cli.profile || (typeof cfg.profile === 'string' ? cfg.profile : '');
  if (inUse && !isObj(profiles[inUse])) problems.push(`the profile in use, "${inUse}", is not in ${where}`);
  picks.push(inUse && isObj(profiles[inUse]) && providerOf(profiles[inUse])
    ? { id: providerOf(profiles[inUse]), where: `profiles.${inUse}.model_provider (the profile in use)`, scope: profiles[inUse] }
    : { id: top, where: providerOf(cfg) ? 'model_provider' : 'model_provider (not set, so openai)', scope: cfg });
  for (const [name, p] of Object.entries(profiles)) {
    if (isObj(p) && providerOf(p)) picks.push({ id: providerOf(p), where: `profiles.${name}.model_provider`, scope: p });
  }
  const providers = [];
  for (const { id, where: key, scope } of picks) {
    const t = isObj(tables[id]) ? tables[id] : null;
    let url = '', from = '';
    if (t && typeof t.base_url === 'string') { url = t.base_url; from = `model_providers.${id}.base_url`; }
    else if (id === 'openai') {
      const own = typeof scope.openai_base_url === 'string' ? scope.openai_base_url : typeof cfg.openai_base_url === 'string' ? cfg.openai_base_url : '';
      if (own) { url = own; from = 'openai_base_url'; } else { url = 'https://api.openai.com/v1'; from = 'the built-in openai provider, as no openai_base_url is set'; }
    } else if (LOCAL_BUILT_IN[id]) {
      url = env.CODEX_OSS_BASE_URL || LOCAL_BUILT_IN[id];
      from = env.CODEX_OSS_BASE_URL ? 'CODEX_OSS_BASE_URL' : `the built-in ${id} provider`;
    } else from = t ? `model_providers.${id}, which has no base_url` : `"${id}", which no [model_providers.${id}] table in ${where} defines`;
    providers.push({ id, where: key, url, from });
    if (!isLocalUrl(url)) {
      problems.push(`${key} selects the model provider "${id}", whose address ${url ? `${url} (${from})` : `is not known (${from})`} is not on this machine (${LOCAL_HOSTS.join(', ')}); files read: ${where}`);
    }
  }
  return { ok: !problems.length, problems, providers };
}

/** Adds the settings that keep a codex on this machine to CODEX_HOME `codexHome`'s config.toml, leaving its other
    settings as they are. */
function writeLocalConfig(codexHome, { baseUrl = NOWHERE } = {}) {
  fs.mkdirSync(codexHome, { recursive: true });
  const file = path.join(codexHome, 'config.toml');
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { /* none yet */ }
  const was = text;
  const cfg = parseToml(text, file);
  if (text && !text.endsWith('\n')) text += '\n';
  let head = '';
  const tail = [];
  /* A conversation goes on with the provider its rollout recorded, not the one config.toml selects. Real conversations
     and the test corpus's were written by the built-in openai provider, so Codex opens their Responses WebSocket as
     soon as they are resumed. That provider takes openai_base_url, so it is pointed at this machine too. */
  if (cfg.openai_base_url === undefined) head += `openai_base_url = ${JSON.stringify(NOWHERE)}\n`;
  if (cfg.model_provider === undefined && cfg.profile === undefined) {
    head += `model_provider = "${PROVIDER}"\n`;
    if (!(isObj(cfg.model_providers) && cfg.model_providers[PROVIDER])) {
      tail.push(`[model_providers.${PROVIDER}]`, 'name = "Stand-in on this machine"', `base_url = ${JSON.stringify(baseUrl)}`,
        'wire_api = "responses"', 'requires_openai_auth = false', '');
    }
  }
  /* A key of table `name`: under its header when the file has one, else in a new table at the end. A table written
     another way (inline, or with dotted keys) is left as it is. */
  const put = (name, k, v) => {
    const t = cfg[name];
    if (isObj(t) && t[k] !== undefined) return;
    const header = new RegExp(`^[ \\t]*\\[[ \\t]*${name}[ \\t]*\\][ \\t]*(#.*)?$`, 'm');
    if (t === undefined) tail.push(`[${name}]`, `${k} = ${v}`, '');
    else if (header.test(text)) text = text.replace(header, (m) => `${m}\n${k} = ${v}`);
  };
  put('analytics', 'enabled', 'false');
  put('otel', 'metrics_exporter', '"none"');
  put('features', 'plugins', 'false');
  const out = `${head}${text}${tail.length ? `${text ? '\n' : ''}${tail.join('\n')}` : ''}`;
  parseToml(out, file);
  /* Codex reloads config.toml when it changes, so it is written only when something is added. */
  if (out !== was) fs.writeFileSync(file, out);
  return file;
}

/* ---------- the proxy ---------- */

/* VS Code's own requests, which on Windows come to the proxy too when the window has the guard's variables (the
   extension marketplace, its CDN): Chromium's user agent with VS Code's name in it. Codex's clients send no user agent
   on a CONNECT, and git sends its own. */
const isWindowOwn = (agent) => /\bCode\/\d/.test(agent) && /\bElectron\/\d/.test(agent);

function record(dir, e) {
  fs.appendFileSync(path.join(dir, EVENTS), `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`);
}

/* On Windows, where the whole window has the proxy's variables: the program at the other end of a connection to the
   proxy (port `to`) from port `from` of this machine, followed by its parent processes, nearest first: [{ pid, name }],
   [] when they could not be read. netstat reads the program's id quickly enough to find the connection still open
   (Claude Code's program closes one the proxy has not answered within some 20 ms); PowerShell then reads the names and
   the parents from the id. */
const WHO = (pid) => [
  '$all = @{}; foreach ($x in Get-CimInstance Win32_Process) { $all[[int]$x.ProcessId] = $x }',
  `$p = ${Number(pid)}; $seen = @{}`,
  'while ($p -gt 0 -and $all.ContainsKey($p) -and -not $seen.ContainsKey($p)) { $seen[$p] = 1; $x = $all[$p]; Write-Output "$($x.ProcessId)`t$($x.Name)"; $p = [int]$x.ParentProcessId }',
].join('\n');
/* The program id that netstat's output `text` lists for the connection from local port `from` to port `to`, or 0
   when it lists none. */
function pidIn(text, from, to) {
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*TCP\s+127\.0\.0\.1:(\d+)\s+127\.0\.0\.1:(\d+)\s+\S+\s+(\d+)\s*$/i.exec(line);
    if (m && Number(m[1]) === Number(from) && Number(m[2]) === Number(to) && Number(m[3]) > 0) return Number(m[3]);
  }
  return 0;
}
const runOut = (file, args) => new Promise((done) => {
  const child = cp.execFile(file, args, { encoding: 'utf8', timeout: 20000, windowsHide: true }, (err, out) => done(String(out || '')));
  /* PowerShell started with a pipe for its input can wait for it to close before it runs the command. */
  if (child.stdin) child.stdin.end();
});
/* The parent chain of each program already read, by its id: a program refused once asks again and again (Claude Code's,
   a dozen times in half a minute), and reading every program on the machine each time with PowerShell, several at
   once, would starve the window under test of CPU. One PowerShell runs at a time. */
const chains = new Map();
let chainQueue = Promise.resolve();
function chainOf(pid) {
  if (!chains.has(pid)) {
    const read = chainQueue.then(() => runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WHO(pid)])).then((out) => {
      const chain = out.split(/\r?\n/).map((l) => /^(\d+)\t(.+)$/.exec(l.trim())).filter(Boolean).slice(0, 16).map((m) => ({ pid: Number(m[1]), name: m[2] }));
      return chain.length ? chain : [{ pid, name: '' }];
    });
    chainQueue = read.catch(() => null);
    chains.set(pid, read);
  }
  return chains.get(pid);
}
function windowsProgramOf(from, to) {
  return runOut('netstat.exe', ['-ano', '-p', 'TCP']).then((text) => {
    const pid = pidIn(text, from, to);
    return pid ? chainOf(pid) : [];
  });
}

/* Whether `chain` (programOf's) includes a codex, as the program itself or as one of its parents (for a git that a
   codex started, say). */
const isCodex = (chain) => chain.some((x) => /^codex(\.exe)?$/i.test(String(x && x.name)));
/* Hosts of Anthropic's, which a codex reaches only through a model provider at one of them, and checkConfig() refuses a
   provider that is not on this machine before the codex starts: one asked for by a program whose name could not be
   read is another program's, such as Claude Code's, which connects to api.anthropic.com as it starts. */
const ANTHROPIC = /(^|\.)(anthropic\.com|claude\.ai|claude\.com)$/i;

/* The event to record for a connection to another host, `e`, made by program `chain`: kind 'other', the connection's
   own kind kept in `was`, when the chain was read and holds no codex (on Windows another program the window started,
   which the guard refuses but does not count against codex), or when it could not be read and the host is
   Anthropic's (`by: 'host'`); otherwise `e`, with the chain when it was read. */
function attribute(e, chain) {
  if (Array.isArray(chain) && chain.length && !(chain.length === 1 && !chain[0].name)) {
    return isCodex(chain) ? { ...e, program: chain } : { ...e, kind: 'other', was: e.kind, program: chain };
  }
  if (Array.isArray(chain) && ANTHROPIC.test(String(e.host || ''))) return { ...e, kind: 'other', was: e.kind, by: 'host', ...(chain.length ? { program: chain } : {}) };
  return Array.isArray(chain) && chain.length ? { ...e, program: chain } : e;
}

/* The proxy of guard folder `dir`, listening once it has written its port to <dir>/port. A connection to another host
   is answered once `programOf` has said which program made it. On Windows that is windowsProgramOf; elsewhere there is
   none, since only the wrapped codex programs use the proxy there. */
function serve(dir, { programOf = process.platform === 'win32' ? windowsProgramOf : null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const who = async (sock) => {
    if (!programOf || !sock || !sock.remotePort) return null;
    try { return await programOf(sock.remotePort, server.address().port); } catch (_) { return []; }
  };
  const server = http.createServer((req, res) => {
    let u = null;
    try { u = /^https?:\/\//i.test(req.url || '') ? new URL(req.url) : null; } catch (_) { u = null; }
    if (!u) { res.writeHead(404, { connection: 'close' }); res.end(); return; }
    const host = u.hostname.replace(/^\[(.*)\]$/, '$1');
    const port = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);
    const agent = String(req.headers['user-agent'] || '');
    if (isLocalHost(host) || isWindowOwn(agent)) {
      record(dir, { kind: isLocalHost(host) ? 'local' : 'window', host, port, ...(isLocalHost(host) ? {} : { agent }) });
      const up = http.request({ host, port, method: req.method, path: `${u.pathname}${u.search}`, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode || 502, r.headers);
        r.pipe(res);
      });
      up.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) { /* gone */ } });
      req.pipe(up);
      return;
    }
    who(req.socket).then((chain) => {
      record(dir, attribute({ kind: 'http', method: req.method, host, port, path: u.pathname, agent }, chain));
      res.writeHead(403, { 'content-type': 'text/plain', connection: 'close' });
      res.end('codex-net-guard: refused\n');
    });
  });
  server.on('connect', (req, sock) => {
    sock.on('error', () => {});
    const m = /^\[?([^\]]*?)\]?:(\d+)$/.exec(String(req.url || ''));
    const host = m ? m[1] : String(req.url || ''), port = m ? Number(m[2]) : 0;
    const agent = String(req.headers['user-agent'] || '');
    if (m && (isLocalHost(host) || isWindowOwn(agent))) {
      record(dir, { kind: isWindowOwn(agent) ? 'window' : 'local', host, port, ...(isWindowOwn(agent) ? { agent } : {}) });
      const up = net.connect(port, host, () => { sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); up.pipe(sock); sock.pipe(up); });
      up.on('error', () => sock.destroy());
      return;
    }
    who(sock).then((chain) => {
      record(dir, attribute({ kind: 'connect', host, port, agent }, chain));
      sock.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    });
  });
  /* What is not HTTP (a SOCKS greeting, say) is a connection too. */
  server.on('clientError', (err, sock) => {
    if (err && err.code !== 'ECONNRESET') record(dir, { kind: 'garbled', host: '', port: 0, error: String(err.code || err.message) });
    try { sock.destroy(); } catch (_) { /* gone */ }
  });
  server.listen(0, '127.0.0.1', () => {
    const tmp = path.join(dir, `${PORT_FILE}.${process.pid}`);
    fs.writeFileSync(tmp, String(server.address().port));
    fs.renameSync(tmp, path.join(dir, PORT_FILE));
  });
  return server;
}

function readEvents(dir) {
  let text = '';
  try { text = fs.readFileSync(path.join(dir, EVENTS), 'utf8'); } catch (_) { return []; }
  const out = [];
  for (const l of text.split('\n')) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch (_) { /* a line being written */ } }
  return out;
}

/* The proxy's variables, and the switch that keeps the app-server's remote control from starting: it would wait for a
   ChatGPT sign-in, saying so every second, to connect to chatgpt_base_url, and config.toml has no key that turns it off
   (features.remote_control is ignored; allow_remote_control is read only from the system's requirements.toml). */
function proxyEnv(url) {
  return { HTTPS_PROXY: url, HTTP_PROXY: url, ALL_PROXY: url, https_proxy: url, http_proxy: url, all_proxy: url, NO_PROXY, no_proxy: NO_PROXY,
    CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: '1' };
}

/** Starts the guard for folder `dir`: its proxy runs in a child process that exits when this process does. */
async function start({ dir, timeoutMs = 15000 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const portFile = path.join(dir, PORT_FILE);
  if (fs.existsSync(portFile)) throw new Error(`codex-net-guard: ${dir} already has a guard`);
  const child = cp.spawn(process.execPath, [__filename, '--serve', dir], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const end = Date.now() + timeoutMs;
  let port = 0;
  for (;;) {
    try { port = Number(fs.readFileSync(portFile, 'utf8')) || 0; } catch (_) { port = 0; }
    if (port) break;
    if (child.exitCode !== null || Date.now() > end) {
      try { child.kill(); } catch (_) { /* gone */ }
      throw new Error(`codex-net-guard: its proxy did not start (${child.exitCode === null ? `no port in ${timeoutMs} ms` : `it exited with ${child.exitCode}`})`);
    }
    await sleep(50);
  }
  child.unref();
  if (child.stdin && child.stdin.unref) child.stdin.unref();
  const url = `http://127.0.0.1:${port}`;
  return {
    dir, port, url,
    env: () => proxyEnv(url),
    events: () => readEvents(dir),
    stop: () => { try { child.stdin.end(); } catch (_) { /* gone */ } try { child.kill(); } catch (_) { /* gone */ } },
  };
}

/** Calls onEvent with each event of `guard` but 'local' and 'window', as soon as it is recorded; returns a function
    that stops watching. */
function watch(guard, onEvent, every = 200) {
  let seen = 0;
  const read = () => {
    const all = guard.events();
    for (const e of all.slice(seen)) if (e.kind !== 'local' && e.kind !== 'window') onEvent(e);
    seen = all.length;
  };
  const t = setInterval(read, every);
  if (t.unref) t.unref();
  return () => { clearInterval(t); read(); };
}

function describe(e) {
  if (e.kind === 'refused') {
    return `${e.before ? 'checked before the window started, the configuration a window\'s codex would start with reaches beyond this machine' : 'a codex was not started, as it could reach beyond this machine'}: `
      + `${(e.problems || []).join('; ')} (CODEX_HOME ${e.codexHome}, folder ${e.cwd})`;
  }
  if (e.kind === 'garbled') return `the guard's proxy got a connection that did not speak HTTP (${e.error})`;
  const how = e.kind === 'other' ? e.was : e.kind;
  const what = how === 'http' ? `${e.method} http://${e.host}${e.port === 80 ? '' : `:${e.port}`}${e.path || ''}` : `${e.host}:${e.port}`;
  const chain = Array.isArray(e.program) && e.program.length ? e.program.map((x) => `${x.name} (${x.pid})`).join(' started by ') : '';
  if (e.kind === 'other') {
    const who = chain && !e.by ? `${chain}, not a codex,` : `a program whose name could not be read${chain ? ` (${chain})` : ''}, not a codex as it asked for a host of Anthropic's,`;
    return `${who} tried to connect to ${what}${e.agent ? ` (${e.agent})` : ''} through the window's proxy on Windows; refused, and not counted against codex`;
  }
  return `a codex tried to connect to ${what}${e.agent ? ` (${e.agent})` : ''}${chain ? `: ${chain}` : ''}; the tests' codex programs may connect only to this machine`;
}

/* ---------- the program in place of codex ---------- */

const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

function isWrapper(file) {
  try {
    const fd = fs.openSync(file, 'r');
    try { const b = Buffer.alloc(256); const got = fs.readSync(fd, b, 0, 256, 0); return b.subarray(0, got).toString('latin1').includes(MARK); } finally { fs.closeSync(fd); }
  } catch (_) { return false; }
}

/** Writes a script at `at` that checks codex's configuration and then runs `real` through `guard`'s proxy. */
function wrap(real, at, guard) {
  if (process.platform === 'win32') throw new Error('codex-net-guard: the program in place of codex is a bash script, which Windows does not start for codex.exe');
  const vars = Object.entries(guard.env()).map(([k, v]) => `${k}=${quote(v)}`).join(' ');
  fs.writeFileSync(at, [
    '#!/bin/bash',
    `# ${MARK} (test/vscode/lib/codex-net-guard.js): checks the configuration codex would run with, then runs it with`,
    '# its connections sent to the guard\'s proxy, under the name this script was started by.',
    `${quote(process.execPath)} ${quote(__filename)} --check ${quote(guard.dir)} "$@" || exit 1`,
    `export ${vars}`,
    `exec -a "$0" ${quote(real)} "$@"`,
    ''].join('\n'));
  fs.chmodSync(at, 0o755);
  return at;
}

/** Replaces the codex in each openai.chatgpt folder under extensions folder `dir` with the script wrap() writes. */
function guardExtensions(dir, guard, platform = process.platform) {
  const wrapped = [], skipped = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return { wrapped, skipped }; }
  for (const n of names.filter((x) => x.toLowerCase().startsWith(`${OFFICIAL}-`) && !x.endsWith('.vsctmp'))) {
    const bin = path.join(dir, n, 'bin');
    let plats = [];
    try { plats = fs.readdirSync(bin); } catch (_) { continue; }
    for (const plat of plats) {
      const folder = path.join(bin, plat);
      const exe = path.join(folder, platform === 'win32' ? 'codex.exe' : 'codex');
      if (!fs.existsSync(exe)) continue;
      if (platform === 'win32') {
        skipped.push({ program: exe, why: `${exe} is left in place, as Windows cannot run a script in its stead: its config.toml is checked before the window starts, and the window gets the proxy's variables` });
        continue;
      }
      /* One already in place is left as it is: bash reads a script as it runs it, so a wrapper being started must not
         be written over. */
      if (!isWrapper(exe)) {
        const keep = path.join(folder, HIDDEN);
        const real = path.join(keep, 'codex');
        fs.mkdirSync(keep, { recursive: true });
        fs.renameSync(exe, real);
        for (const s of fs.readdirSync(folder)) {
          if (s === 'codex' || s === HIDDEN || fs.existsSync(path.join(keep, s))) continue;
          fs.symlinkSync(path.join('..', s), path.join(keep, s));
        }
        wrap(real, exe, guard);
      }
      wrapped.push(exe);
    }
  }
  return { wrapped, skipped };
}

/** Puts a wrap() wrapper for the first codex on env.PATH ahead of it on the PATH and returns that codex, or ''. On
    Windows it returns the first codex.exe or codex.cmd on the PATH and changes nothing. */
function guardPath(env, guard, platform = process.platform) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  if (platform === 'win32') {
    for (const d of String(env[key] || '').split(';').filter(Boolean)) {
      for (const n of ['codex.exe', 'codex.cmd']) { const f = path.join(d, n); if (fs.existsSync(f)) return f; }
    }
    return '';
  }
  const dirs = String(env[key] || '').split(path.delimiter).filter(Boolean);
  let real = '';
  for (const d of dirs) {
    const f = path.join(d, 'codex');
    try { fs.accessSync(f, fs.constants.X_OK); } catch (_) { continue; }
    if (fs.statSync(f).isFile() && !isWrapper(f)) { real = fs.realpathSync(f); break; }
  }
  if (!real) return '';
  const own = path.join(guard.dir, 'path');
  fs.mkdirSync(own, { recursive: true });
  wrap(real, path.join(own, 'codex'), guard);
  env[key] = [own, ...dirs].join(path.delimiter);
  return real;
}

/** What to start instead of codex program `real`: a wrapper script from wrap(), or on Windows `real` itself. */
function guardProgram(real, guard, { codexHome = '', cwd = process.cwd(), env = process.env, platform = process.platform } = {}) {
  if (platform === 'win32') {
    if (codexHome) refuseIfFar({ codexHome, cwd, env }, guard);
    return real;
  }
  if (isWrapper(real)) return real;
  const dir = path.join(guard.dir, 'programs');
  fs.mkdirSync(dir, { recursive: true });
  return wrap(path.resolve(real), path.join(fs.mkdtempSync(path.join(dir, 'p-')), 'codex'), guard);
}

/** checkConfig() now, recording a refusal in `guard` when it fails. */
function refuseIfFar({ codexHome, cwd = process.cwd(), env = process.env } = {}, guard) {
  const r = checkConfig({ codexHome, cwd, args: [], env });
  if (!r.ok) record(guard.dir, { kind: 'refused', codexHome, cwd, args: [], problems: r.problems, before: 'the window' });
  return r;
}

module.exports = {
  start, watch, describe, checkConfig, writeLocalConfig, wrap, guardExtensions, guardPath, guardProgram, refuseIfFar,
  parseToml, isLocalUrl, serve, readEvents, attribute, isCodex, pidIn, LOCAL_HOSTS, NO_PROXY, PROVIDER, NOWHERE, HIDDEN, MARK,
};

if (require.main === module) {
  const [mode, dir, ...rest] = process.argv.slice(2);
  if (mode === '--serve' && dir) {
    serve(dir);
    process.stdin.on('end', () => process.exit(0));
    process.stdin.on('error', () => process.exit(0));
    process.stdin.resume();
  } else if (mode === '--check' && dir) {
    const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
    let r;
    try { r = checkConfig({ codexHome, cwd: process.cwd(), args: rest, env: process.env }); } catch (e) { r = { ok: false, problems: [String(e.message)] }; }
    if (!r.ok) {
      try { record(dir, { kind: 'refused', codexHome, cwd: process.cwd(), args: rest, problems: r.problems }); } catch (_) { /* the reason still goes to stderr */ }
      process.stderr.write(`codex-net-guard: codex was not started: ${r.problems.join('; ')}\n`);
      process.exit(1);
    }
  } else {
    process.stderr.write('usage: node codex-net-guard.js --serve <dir> | --check <dir> [codex arguments]\n');
    process.exit(2);
  }
}
