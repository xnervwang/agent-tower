// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's lines for Show Status, from engine.statusRows(opts): a Promise of an array of lines, each one
 * starting with what it is about. In order:
 *
 *   the codex program     used by the channels that name none, and where it was found
 *   each channel          its app-server in this window: the process, the Codex version and CODEX_HOME its initialize
 *                         answer gave, the model provider Codex's config says, how many conversations are open on it.
 *                         A channel with no app-server running says what it would start, with which CODEX_HOME
 *   the work plan plugin  for each CODEX_HOME of the channels, whether its config.toml has Codex load the plugin
 *                         (agent-work-plan@agent-tower), which version Codex's plugin cache holds, whether that copy
 *                         is the one Agent Tower ships, and the same plugin from any other marketplace config.toml names
 *   the state database    for each CODEX_HOME, the state_<n>.sqlite Codex keeps there, the newest when there are several
 *   the account           for each CODEX_HOME with an app-server running here, the model provider its config.toml signs
 *                         in with, by the name config.toml gives it
 *   waiting for you       the conversations open in this window that wait for an approval or an answer
 *   the other parts       the lines each part of the engine gives with status() (features.js), in their order
 *
 * Nothing is started unless opts.start is true, which starts the default channel's app-server first, so that its line
 * names the version it runs or why it did not start. Without it, Show Status in a window that has not used Codex
 * starts no process.
 *
 * statusRows is called as a method of the engine: the program comes from the engine's own program().
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isOtherCopy } = require('./plugin-names');
const { providerOf } = require('./account');

const PLUGIN = 'agent-work-plan';
const MARKETPLACE = 'agent-tower';
const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`;
/* How long one part's status(), or Codex's config/read, may take before its line says it did not answer. */
const WAIT_MS = 5000;

/* The parts of a dotted TOML key, quotes taken off: plugins."a@b".enabled gives ['plugins', 'a@b', 'enabled']; null for
   a key that cannot be read this way. Escapes inside quotes are not read, which no plugin id needs. */
function keyParts(text) {
  const s = String(text).trim();
  const out = [];
  let i = 0;
  const blanks = () => { while (s[i] === ' ' || s[i] === '\t') i++; };
  while (i < s.length) {
    blanks();
    if (s[i] === '"' || s[i] === "'") {
      const end = s.indexOf(s[i], i + 1);
      if (end < 0) return null;
      out.push(s.slice(i + 1, end));
      i = end + 1;
    } else {
      const m = /^[A-Za-z0-9_-]+/.exec(s.slice(i));
      if (!m) return null;
      out.push(m[0]);
      i += m[0].length;
    }
    blanks();
    if (i < s.length) {
      if (s[i] !== '.') return null;
      i++;
    }
  }
  return out.length ? out : null;
}

/* The index of the first `=` outside quotes, or -1. */
function assignmentAt(line) {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
    else if (c === '=') return i;
  }
  return -1;
}

const same = (a, b) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);

/* The key paths config.toml in `home` assigns or opens as tables, each as its parts: [] when it cannot be read. */
function keyPathsIn(home) {
  let text;
  try { text = fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return []; }
  const out = [];
  let table = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const head = /^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (head) { table = keyParts(head[1]) || ['\0']; out.push(table); continue; }
    if (line.startsWith('[')) { table = ['\0']; continue; }
    const at = assignmentAt(line);
    const key = at < 0 ? null : keyParts(line.slice(0, at));
    if (key) out.push(table.concat(key));
  }
  return out;
}

/* The ids of the same plugin from other marketplaces that config.toml in `home` names under [plugins], in order. */
function otherCopiesIn(home) {
  const ids = keyPathsIn(home).filter((k) => k[0] === 'plugins' && isOtherCopy(k[1])).map((k) => k[1]);
  return [...new Set(ids)].sort();
}

/*
 * Whether config.toml in `home` has Codex load plugin `id`: 'loaded', 'not loaded' (enabled = false), or 'no entry' when
 * it does not name the plugin. Codex writes the entry as a [plugins."<id>"] section with `enabled` in it; an inline
 * table under [plugins] and a dotted key are read too, as someone editing the file may write them. An entry without
 * `enabled` is one Codex loads.
 *
 * Read without a TOML parser, because only this one key is wanted.
 */
function pluginLoadState(home, id = PLUGIN_ID) {
  let text;
  try { text = fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return 'no entry'; }
  const entry = ['plugins', id];
  const flag = ['plugins', id, 'enabled'];
  let table = [];
  let state = 'no entry';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const head = /^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (head) {
      table = keyParts(head[1]) || ['\0'];
      if (same(table, entry) && state === 'no entry') state = 'loaded';
      continue;
    }
    /* An array of tables, [[...]], is no plugin's entry. */
    if (line.startsWith('[')) { table = ['\0']; continue; }
    const at = assignmentAt(line);
    if (at < 0) continue;
    const key = keyParts(line.slice(0, at));
    if (!key) continue;
    const full = table.concat(key);
    const value = line.slice(at + 1).trim();
    if (same(full, flag)) {
      const m = /^(true|false)\b/.exec(value);
      if (m) state = m[1] === 'true' ? 'loaded' : 'not loaded';
    } else if (same(full, entry) && value.startsWith('{')) {
      const m = /\benabled\s*=\s*(true|false)\b/.exec(value);
      state = m && m[1] === 'false' ? 'not loaded' : 'loaded';
    }
  }
  return state;
}

/* The versions of `plugin` from `marketplace` in Codex's plugin cache of `home`: the folders there that hold a plugin
   manifest, in order. */
function cachedVersions(home, marketplace = MARKETPLACE, plugin = PLUGIN) {
  const dir = path.join(home, 'plugins', 'cache', marketplace, plugin);
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  return names.filter((v) => { try { return fs.statSync(path.join(dir, v, '.codex-plugin')).isDirectory(); } catch (_) { return false; } }).sort();
}

/* The Codex version in the user agent initialize answers with, which is "<client>/<version> (...)"; '' when it has
   none. */
function versionOf(userAgent) {
  const m = /^[^\s/]+\/(\d[^\s]*)/.exec(String(userAgent || ''));
  return m ? m[1] : '';
}

/* The folder config.toml in `home` has Codex install the plugin from ([marketplaces.agent-tower] source): where Agent
   Tower staged its copy for Codex. '' when config.toml names none. */
function marketplaceSource(home) {
  let text;
  try { text = fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return ''; }
  const want = ['marketplaces', MARKETPLACE, 'source'];
  let table = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const head = /^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (head) { table = keyParts(head[1]) || ['\0']; continue; }
    if (line.startsWith('[')) { table = ['\0']; continue; }
    const at = assignmentAt(line);
    const key = at < 0 ? null : keyParts(line.slice(0, at));
    if (!key || !same(table.concat(key), want)) continue;
    const value = line.slice(at + 1).trim();
    if (value.startsWith("'")) { const end = value.indexOf("'", 1); return end > 0 ? value.slice(1, end) : ''; }
    const m = /^"(?:[^"\\]|\\.)*"/.exec(value);
    try { return m ? JSON.parse(m[0]) : ''; } catch (_) { return ''; }
  }
  return '';
}

/*
 * How Codex's copy of the plugin in `home` stands against the one Agent Tower ships (plugin.js installState, which
 * compares the version and the digest of its files): against the plugin's tree beside this engine, or, where the engine
 * runs without that tree (the conversation host's copy of the engine holds none), against the copy Agent Tower staged
 * for Codex to install from, whose digest file holds the digest of the tree it was staged from. Null when there is
 * nothing to compare with.
 */
function shippedState(home, source) {
  const plugin = require('./plugin');
  try { return plugin.installState(home, source ? { source } : {}); } catch (_) { /* no plugin tree here */ }
  const staged = marketplaceSource(home);
  if (!staged) return null;
  let want = '', digest = '';
  try {
    want = plugin.pluginVersion(staged);
    digest = (fs.readFileSync(path.join(staged, PLUGIN, plugin.DIGEST_FILE), 'utf8').split(/\r?\n/)[0] || '').trim();
  } catch (_) { return null; }
  if (!want || !digest) return null;
  const versions = plugin.installedVersions(home);
  let why = 'current';
  if (!versions.length) why = 'not installed';
  else if (!versions.includes(want)) why = 'other version';
  else {
    const have = plugin.installedDigest(home, want);
    why = !have ? 'no digest' : have !== digest ? 'files differ' : 'current';
  }
  return { current: why === 'current', why, versions, want };
}

/* Whether Codex's copy of the plugin in `home` is the one Agent Tower ships (shippedState), as words for the plugin's
   line; '' when there is no copy to compare. `source` is the plugin's tree to compare with, plugin.js SOURCE when not
   given. */
function copyWords(home, source) {
  const st = shippedState(home, source);
  if (!st || !st.versions.length) return '';
  return st.current ? '; the same as the copy Agent Tower ships' : `; NOT the copy Agent Tower ships (${st.why}: Agent Tower ships ${st.want})`;
}

/* The plugin's line for CODEX_HOME `home`; `opts.source` as copyWords takes it. */
function pluginLine(home, { source } = {}) {
  const state = pluginLoadState(home, PLUGIN_ID);
  const versions = cachedVersions(home);
  const held = versions.length ? ` ${versions.join(', ')}` : '';
  let what;
  if (state === 'loaded') {
    what = versions.length ? `loaded (${PLUGIN_ID}${held})` : `config.toml loads ${PLUGIN_ID}, but Codex's plugin cache holds no copy of it`;
  } else if (state === 'not loaded') {
    what = `INSTALLED BUT NOT LOADED (config.toml sets enabled = false for ${PLUGIN_ID}${held ? `; the cache holds${held}` : ''})`;
  } else {
    what = versions.length
      ? `in Codex's plugin cache (${PLUGIN_ID}${held}), but config.toml has no [plugins."${PLUGIN_ID}"], so Codex does not load it`
      : `not installed (config.toml has no [plugins."${PLUGIN_ID}"])`;
  }
  if (state !== 'no entry') what += copyWords(home, source);
  const others = otherCopiesIn(home).map((id) => [id, pluginLoadState(home, id)]);
  const loaded = others.filter(([, s]) => s === 'loaded').map(([id]) => id);
  const off = others.filter(([, s]) => s === 'not loaded').map(([id]) => id);
  const are = (list) => (list.length === 1 ? 'is' : 'are');
  if (loaded.length) {
    what += `; ${loaded.join(', ')}, the same plugin from another marketplace, ${are(loaded)} loaded there ${state === 'loaded' ? 'as well' : 'instead'}`;
  } else if (off.length && state !== 'loaded') what += `; ${off.join(', ')}, the same plugin from another marketplace, ${are(off)} there but not loaded`;
  return `Codex work plan plugin in ${home}: ${what}`;
}

/* The state database Codex keeps in `home`: the state_<n>.sqlite with the highest n, or '' with none. */
function stateDbOf(home) {
  let names = [];
  try { names = fs.readdirSync(home); } catch (_) { return ''; }
  const found = names.map((n) => /^state_(\d+)\.sqlite$/.exec(n)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
  return found.length ? path.join(home, found[0][0]) : '';
}

/* What a conversation waiting for the user waits for, from its waitingKind. */
const WAIT_WORDS = { permission: 'an approval', question: 'a question', elicitation: 'a form to fill in' };

/* `p`, or a rejection once `ms` have gone by without it settling. */
function within(p, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/* A part's status() answer as lines: a string split at its line breaks, the strings of an array, nothing else. */
function linesOf(got) {
  const list = Array.isArray(got) ? got : [got];
  return list.filter((l) => typeof l === 'string').flatMap((l) => l.split(/\r?\n/)).filter((l) => l.trim());
}

/* An argument as a command line shows it: quoted only when it holds a space or a quote, and a Windows path's
   backslashes left as they are. */
const shown = (arg) => (!arg ? '""' : /[\s"']/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);

function create(api) {
  const { ctx } = api;
  const waitMs = Number.isFinite(ctx.statusWaitMs) ? ctx.statusWaitMs : WAIT_MS;
  const baseEnv = ctx.env || process.env;
  const userHome = () => ctx.home || os.homedir();
  /* The engine's channels as the settings give them now, the default first. */
  const channelList = () => {
    const list = typeof ctx.channels === 'function' ? ctx.channels() : [];
    return Array.isArray(list) && list.length ? list : [api.pick()];
  };
  /* The CODEX_HOME a channel's app-server runs with when it has not said. */
  const homeOf = (c) => (c.env && c.env.CODEX_HOME) || baseEnv.CODEX_HOME || path.join(userHome(), '.codex');
  const self = {
    engine: {
      async statusRows(opts = {}) {
        const startError = new Map();
        if (opts && opts.start === true) {
          const name = api.pick().name;
          try { await api.server(name); } catch (e) { startError.set(name, String((e && e.message) || e)); }
        }
        const program = this && typeof this.program === 'function' ? await Promise.resolve().then(() => this.program()).catch(() => '') : '';
        const lines = [];
        if (program) {
          let where = 'on PATH';
          try {
            const { codexExtension, bundledCodex } = require('./index');
            if (program === bundledCodex(codexExtension(userHome()))) where = 'in Codex\'s VS Code extension';
          } catch (_) { /* taken as found on PATH */ }
          lines.push(`Codex program: ${program} (${where})`);
        } else lines.push('Codex program: none on PATH or in Codex\'s VS Code extension');

        /* The running app-servers' handles are taken before anything is awaited, so none of them can have exited and
           been started again by asking for it. */
        const own = api.ownServers();
        const handles = new Map(own.map((o) => [o.name, api.server(o.name)]));
        const homes = [];
        const providers = new Map();
        const channels = channelList();
        const rows = await Promise.all(channels.map(async (c, i) => {
          const label = `Codex channel ${JSON.stringify(c.name)}${i === 0 ? ' (default)' : ''}`;
          const running = own.find((o) => o.name === c.name);
          if (running) {
            const info = running.info || {};
            const home = info.codexHome || homeOf(c);
            homes.push([i, home]);
            let provider = '';
            try {
              const r = await within(handles.get(c.name).then((h) => h.request('config/read', {}, { timeoutMs: waitMs })), waitMs);
              provider = String((r && r.config && r.config.model_provider) || '');
              const named = r && r.config ? providerOf(r.config) : null;
              if (named && !providers.has(home)) providers.set(home, named.region ? `${named.name} · ${named.region}` : named.name);
            } catch (e) { api.log(`status: config/read on channel ${c.name}: ${e.message}`); }
            const open = [...api.open.values()].filter((conv) => conv._channel === c.name).length;
            const version = versionOf(info.userAgent);
            return `${label}: app-server pid ${running.pid}${version ? `, Codex ${version}` : ''}, CODEX_HOME ${home}`
              + `${provider ? `, model provider ${provider}` : ''}, ${open} conversation${open === 1 ? '' : 's'} open`
              + `${info.userAgent ? ` (user agent: ${info.userAgent})` : ''}`;
          }
          homes.push([i, homeOf(c)]);
          if (startError.has(c.name)) {
            const why = startError.get(c.name);
            return /^codex app-server /.test(why) ? `${label}: ${why}` : `${label}: app-server did not start: ${why}`;
          }
          const command = c.program || program;
          const run = command ? [command, ...(c.args || []), 'app-server'].map(shown).join(' ') : '';
          return `${label}: no app-server started in this window; ${run ? `it would run ${run}` : 'there is no codex program for it to run'} with CODEX_HOME ${homeOf(c)}`;
        }));
        lines.push(...rows);
        const seen = new Set();
        for (const [, home] of homes.sort((a, b) => a[0] - b[0])) {
          if (seen.has(home)) continue;
          seen.add(home);
          lines.push(pluginLine(home));
          lines.push(`Codex state database in ${home}: ${stateDbOf(home) || '(not found)'}`);
          if (providers.has(home)) lines.push(`Codex account in ${home}: ${providers.get(home)} (the model provider in config.toml)`);
        }
        const waiting = [...api.open.values()].filter((c) => c && c.status === 'waiting');
        lines.push(`Codex waiting for you: ${waiting.length ? waiting.map((c) => `${String(c.title || c.id).split('\n')[0].slice(0, 80)} (${WAIT_WORDS[c.waitingKind] || 'a request'})`).join(', ') : 'nothing'}`);

        const parts = api.features.filter((f) => f && f !== self && typeof f.status === 'function');
        const answers = await Promise.all(parts.map((f) => within(Promise.resolve().then(() => f.status()), waitMs)
          .then(linesOf, (e) => [`Codex: a part of the engine gave no status: ${(e && e.message) || e}`])));
        for (const a of answers) lines.push(...a);
        return lines;
      },
    },
  };
  return self;
}

module.exports = { create, pluginLoadState, otherCopiesIn, cachedVersions, versionOf, pluginLine, stateDbOf, shown, PLUGIN_ID };
