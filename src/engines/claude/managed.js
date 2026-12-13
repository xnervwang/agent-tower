// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The managed settings Claude Code reads from the system's device management, beside the managed-settings.json files
 * (account.js, retention.js read those):
 *
 *   macOS    the configuration profile of the managed preferences domain com.anthropic.claudecode, with the keys of
 *            managed-settings.json (nested settings as dictionaries, lists as arrays): the device's,
 *            /Library/Managed Preferences/com.anthropic.claudecode.plist, and the copy kept for the account,
 *            /Library/Managed Preferences/<user>/com.anthropic.claudecode.plist. Read with plutil -convert json.
 *   Windows  the `Settings` value (REG_SZ or REG_EXPAND_SZ) of HKLM\SOFTWARE\Policies\ClaudeCode, holding the JSON
 *            text of managed-settings.json, and the same value under HKCU, which the user can write. Read with
 *            reg.exe query.
 *
 * Claude Code ranks the sources: server-managed settings, then the profile or the HKLM value (the MDM policy), then
 * the managed-settings.json files, then the HKCU value, which it uses only when none of the sources above it is present.
 * By default it applies the highest one that holds a policy key (any key but wslInheritsWindowsSettings and
 * managedSourcesBehavior) and ignores the others, except for a few keys it reads from every source above HKCU, among
 * them `env`, merged variable by variable. Server-managed settings are not read here.
 *
 * Reading runs programs, so it is done without waiting on them, with a time limit, and its outcome is kept for a while:
 * peek() gives the last outcome at once (and starts a new read in the background when it is old), read() waits for a
 * fresh one. A source that cannot be read gives nothing, so that what the files say is used as before. Other systems
 * have none of these sources and run nothing.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');

const DOMAIN = 'com.anthropic.claudecode';
const MANAGED_PREFERENCES = '/Library/Managed Preferences';
const POLICY_KEY = 'SOFTWARE\\Policies\\ClaudeCode';
const PLUTIL = '/usr/bin/plutil';
/* Keys that say how the sources combine rather than what the policy is. */
const CONTROL_KEYS = Object.freeze(['wslInheritsWindowsSettings', 'managedSourcesBehavior']);
const TIMEOUT_MS = 5000;
/* How long an outcome is used before peek() reads again; Claude Code itself looks again every 30 minutes. */
const FRESH_MS = 5 * 60 * 1000;
const VALUE = /^[ \t]+Settings[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(.*?)[ \t]*\r?$/m;
const ANY_VALUE = /^[ \t]+Settings[ \t]+REG_\w+/m;

/* Whether `s`, a source's settings, holds a policy key. */
const hasPolicyKey = (s) => !!s && typeof s === 'object' && Object.keys(s).some((k) => !CONTROL_KEYS.includes(k) && s[k] !== null && s[k] !== undefined);

/* Runs `file` with `args`, resolving to { code, stdout, stderr, timedOut }; it never rejects. */
function execFile(file, args, { timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    try {
      childProcess.execFile(file, args, { encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
        resolve({ code: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(stdout || ''), stderr: String(stderr || ''), timedOut: !!(err && err.killed) });
      });
    } catch (e) { resolve({ code: null, stdout: '', stderr: String(e && e.message), timedOut: false }); }
  });
}

/* The reg.exe of the system folder. */
function regExe(env = process.env) {
  return path.win32.join(env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows', 'System32', 'reg.exe');
}

const userName = () => { try { return os.userInfo().username; } catch (_) { return process.env.USER || process.env.USERNAME || ''; } };

/*
 * The sources of `platform`, highest first: { id, kind, from, ... }, `kind` 'mdm' for the MDM policy and 'user' for
 * the one the user can write.
 */
function sourcesOf(platform = process.platform, { user = userName() } = {}) {
  if (platform === 'darwin') {
    const device = path.posix.join(MANAGED_PREFERENCES, `${DOMAIN}.plist`);
    const out = [{ id: 'profile', kind: 'mdm', file: device, from: `the configuration profile ${device}` }];
    if (user && !/[/\0]/.test(user) && user !== '.' && user !== '..') {
      const own = path.posix.join(MANAGED_PREFERENCES, user, `${DOMAIN}.plist`);
      out.push({ id: 'profile-user', kind: 'mdm', file: own, from: `the configuration profile ${own}` });
    }
    return out;
  }
  if (platform === 'win32') {
    return [
      { id: 'hklm', kind: 'mdm', key: `HKLM\\${POLICY_KEY}`, from: `the registry value HKLM\\${POLICY_KEY}\\Settings` },
      { id: 'hkcu', kind: 'user', key: `HKCU\\${POLICY_KEY}`, from: `the registry value HKCU\\${POLICY_KEY}\\Settings` },
    ];
  }
  return [];
}

/*
 * One source read: { id, kind, from, present, settings }. `present` says the source is there (Claude Code then does
 * not go below it to HKCU), `settings` is its object, null when it is there but cannot be read as one. A source that is
 * not there, or whose reading failed or took too long, is not returned.
 */
async function readSource(src, { exec = execFile, exists = (f) => fs.promises.stat(f).then((s) => s.isFile(), () => false), env = process.env, timeoutMs = TIMEOUT_MS } = {}) {
  const doc = (present, settings) => ({ id: src.id, kind: src.kind, from: src.from, present, settings });
  if (src.file) {
    if (!(await exists(src.file))) return null;
    const r = await exec(PLUTIL, ['-convert', 'json', '-o', '-', src.file], { timeoutMs });
    if (r.timedOut || r.code === null) return null;
    if (r.code !== 0) return doc(true, null);
    let v;
    try { v = JSON.parse(r.stdout); } catch (_) { return doc(true, null); }
    return doc(true, v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  }
  if (src.key) {
    const r = await exec(regExe(env), ['query', src.key, '/v', 'Settings'], { timeoutMs });
    if (r.timedOut || r.code === null) return null;
    /* No such key or value (exit 1, "unable to find"), or a failure that tells nothing about it. */
    if (r.code !== 0) return null;
    const m = VALUE.exec(r.stdout);
    if (!m) return ANY_VALUE.test(r.stdout) ? doc(true, null) : null;
    let v;
    try { v = JSON.parse(m[1]); } catch (_) { return doc(true, null); }
    return doc(true, v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  }
  return null;
}

/*
 * The sources of this machine, read in the background and kept. onChange() hears when an outcome differs from the one
 * before. The options other than onChange are for the checks.
 *   peek()   the documents last read ([] before the first read is done), starting a read when they are old
 *   read()   resolves to fresh documents
 */
function createManagedSources({ platform = process.platform, sources = sourcesOf(platform), exec = execFile, exists, env = process.env,
  timeoutMs = TIMEOUT_MS, freshMs = FRESH_MS, now = Date.now, onChange = () => {}, log = () => {} } = {}) {
  let docs = null, at = -Infinity, running = null;
  const listeners = new Set([onChange]);
  const refresh = () => {
    if (running) return running;
    running = (async () => {
      const got = [];
      for (const s of sources) {
        let d = null;
        try { d = await readSource(s, { exec, ...(exists ? { exists } : {}), env, timeoutMs }); } catch (e) { log(`${s.from} could not be read: ${e && e.message}`); d = null; }
        if (d) got.push(d);
      }
      const before = JSON.stringify(docs || []);
      docs = got;
      at = now();
      if (JSON.stringify(got) !== before) for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the listener's own */ } }
      return got;
    })().finally(() => { running = null; });
    return running;
  };
  return {
    peek() {
      if (!sources.length) return [];
      if (now() - at >= freshMs) refresh().catch(() => {});
      return docs || [];
    },
    async read() {
      if (!sources.length) return [];
      if (now() - at < freshMs && docs) return docs;
      return refresh();
    },
    onChange(fn) { if (typeof fn === 'function') listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
  };
}

let shared = null;
/* The one reader of this extension host's machine. */
const managedSources = () => shared || (shared = createManagedSources());

/*
 * What the managed tier gives for signing in, from `documents` (the sources read, highest first) and `files` (the
 * managed-settings.json files, lowest first, each { from, settings }, settings null for one that is there but does not
 * parse): { layers, helper, login }. `layers` are the `env` blocks as account.js lookup() takes them, lowest first:
 * `env` is merged variable by variable over the MDM policy and the files, and the HKCU value counts only when neither
 * is present. `helper` ({ from }) is the apiKeyHelper of the source applied, and `login` ({ value, from }) its
 * forceLoginMethod; with managedSourcesBehavior "merge" in the source applied, the highest source that sets one.
 */
function signInTier({ documents = [], files = [] } = {}) {
  /* A source counts when it holds a policy key, or is there and cannot be read (Claude Code does not start then). On
     macOS the device's profile comes before the account's copy. */
  const counts = (s) => s === null || hasPolicyKey(s);
  const mdm = documents.find((d) => d.kind === 'mdm' && d.present && counts(d.settings)) || null;
  const fileDocs = files.filter((f) => f && (f.settings === null || typeof f.settings === 'object'));
  const filesPresent = fileDocs.some((f) => counts(f.settings));
  const mdmPresent = !!mdm;
  const user = documents.find((d) => d.kind === 'user' && d.present && d.settings);
  const envOf = (s) => (s && s.env && typeof s.env === 'object' && !Array.isArray(s.env) ? s.env : null);
  /* The admin sources, highest first, each one or more documents (the files merge, the later over the earlier). */
  const admin = [];
  if (mdmPresent) admin.push([{ from: mdm.from, settings: mdm.settings }]);
  if (filesPresent) admin.push(fileDocs.slice().reverse());
  const tiers = admin.length ? admin : user && hasPolicyKey(user.settings) ? [[{ from: user.from, settings: user.settings }]] : [];
  const layers = [];
  for (const tier of tiers.slice().reverse()) for (const d of tier.slice().reverse()) { const e = envOf(d.settings); if (e) layers.push({ from: d.from, vars: e }); }
  const selected = tiers[0] || [];
  const merge = selected.some((d) => d.settings && d.settings.managedSourcesBehavior === 'merge');
  const first = (key, ok) => {
    for (const tier of merge ? tiers : tiers.slice(0, 1)) for (const d of tier) if (d.settings && ok(d.settings[key])) return { value: d.settings[key], from: d.from };
    return null;
  };
  const h = first('apiKeyHelper', (v) => typeof v === 'string' && v.trim() !== '');
  return { layers, helper: h ? { from: h.from } : null, login: first('forceLoginMethod', (v) => typeof v === 'string' && v !== '') };
}

module.exports = {
  createManagedSources, managedSources, sourcesOf, readSource, signInTier, hasPolicyKey, execFile, regExe,
  DOMAIN, MANAGED_PREFERENCES, POLICY_KEY, CONTROL_KEYS, TIMEOUT_MS, FRESH_MS,
};
