// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The user's environment on Windows as a new sign-in gives it, for a scheduled task's command that runs while no VS
 * Code window is open (src/agent-host/schedule-commands.js). The host's own environment is not that: a host a window
 * started has the environment of that window (launch.js), which outlives it, and one the scheduled task of the system
 * started has the system's at that moment. So it is read from the registry: the system's variables
 * (HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment), then the user's (HKCU\Environment) over them,
 * Path the system's followed by the user's, each REG_EXPAND_SZ value expanded with what was read before it; and the
 * variables of the sign-in session that neither key holds (USERPROFILE, APPDATA, LOCALAPPDATA, TEMP and the like) from
 * the host's own environment. Names are compared without regard to case, as Windows compares them, and each comes once.
 *
 * It also gives the console code pages (HKLM\SYSTEM\CurrentControlSet\Control\Nls\CodePage OEMCP and ACP), by which
 * src/schedules/command-output.js reads a line that is not UTF-8.
 *
 *   parse(text)                     the values `reg.exe query <key>` printed: [{ name, type, value }]
 *   build(system, user, processEnv) the environment, as above
 *   read({ run, env })              Promise of { ok: true, env } or { ok: false, detail }; `run(args)` runs reg.exe
 *   codePages({ run })              Promise of { oem, acp } (numbers, 0 when not read)
 *
 * No editor API here.
 */
const childProcess = require('child_process');
const path = require('path');

const SYSTEM_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment';
const USER_KEY = 'HKCU\\Environment';
const CP_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage';
/* The sign-in session's own variables, which the registry keys do not hold. */
const SESSION = Object.freeze(['ALLUSERSPROFILE', 'APPDATA', 'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'COMPUTERNAME', 'HOMEDRIVE',
  'HOMEPATH', 'LOCALAPPDATA', 'LOGONSERVER', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'PUBLIC', 'SESSIONNAME', 'SystemDrive',
  'SystemRoot', 'TEMP', 'TMP', 'USERDOMAIN', 'USERDOMAIN_ROAMINGPROFILE', 'USERNAME', 'USERPROFILE', 'windir']);
const LINE = /^\s{2,}(\S(?:.*?\S)?)\s{2,}(REG_SZ|REG_EXPAND_SZ|REG_DWORD|REG_MULTI_SZ|REG_QWORD|REG_BINARY|REG_NONE)\s{2,}(.*)$/;
const LINE_EMPTY = /^\s{2,}(\S(?:.*?\S)?)\s{2,}(REG_SZ|REG_EXPAND_SZ)\s*$/;

function parse(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = LINE.exec(raw) || LINE_EMPTY.exec(raw);
    if (m) out.push({ name: m[1], type: m[2], value: m[3] === undefined ? '' : m[3] });
  }
  return out;
}

/* A map of names compared without case: get, set, entries in the order first set. */
function caseless() {
  const m = new Map();
  return {
    get: (k) => { const v = m.get(String(k).toLowerCase()); return v ? v[1] : undefined; },
    set: (k, v) => { const key = String(k).toLowerCase(); const had = m.get(key); m.set(key, [had ? had[0] : String(k), String(v)]); },
    has: (k) => m.has(String(k).toLowerCase()),
    object: () => Object.fromEntries([...m.values()]),
  };
}

/* `value` with each %NAME% that `env` has replaced by it. */
const expand = (value, env) => String(value).replace(/%([^%=]+)%/g, (all, name) => { const v = env.get(name); return v === undefined ? all : v; });

function build(system = [], user = [], processEnv = {}) {
  const env = caseless();
  for (const [k, v] of Object.entries(processEnv || {})) if (SESSION.some((s) => s.toLowerCase() === k.toLowerCase()) && typeof v === 'string') env.set(k, v);
  const take = (list) => {
    for (const x of list) {
      if (x.type !== 'REG_SZ' && x.type !== 'REG_EXPAND_SZ') continue;
      if (x.name.toLowerCase() === 'path') continue;
      env.set(x.name, x.type === 'REG_EXPAND_SZ' ? expand(x.value, env) : x.value);
    }
  };
  take(system);
  take(user);
  const pathOf = (list) => { const p = list.find((x) => x.name.toLowerCase() === 'path'); return p ? (p.type === 'REG_EXPAND_SZ' ? expand(p.value, env) : p.value) : ''; };
  const joined = [pathOf(system), pathOf(user)].filter(Boolean).join(';');
  if (joined) env.set('Path', joined);
  return env.object();
}

/* Runs reg.exe from the system folder with `args`: Promise of its output, or null when it failed. */
function regRun(args, { env = process.env } = {}) {
  return new Promise((resolve) => {
    try {
      childProcess.execFile(path.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'reg.exe'), args, { encoding: 'utf8', timeout: 10000, windowsHide: true, maxBuffer: 4 << 20 },
        (err, out) => resolve(err ? null : String(out || '')));
    } catch (_) { resolve(null); }
  });
}

async function read({ run = (a) => regRun(a), env = process.env } = {}) {
  const [sys, usr] = await Promise.all([run(['query', SYSTEM_KEY]), run(['query', USER_KEY])]);
  if (sys === null) return { ok: false, detail: `reg.exe could not read ${SYSTEM_KEY}` };
  return { ok: true, env: build(parse(sys), usr === null ? [] : parse(usr), env) };
}

async function codePages({ run = (a) => regRun(a) } = {}) {
  const out = await run(['query', CP_KEY]);
  const list = out === null ? [] : parse(out);
  const num = (n) => { const x = list.find((v) => v.name.toUpperCase() === n); return x ? Number(x.value) || 0 : 0; };
  return { oem: num('OEMCP'), acp: num('ACP') };
}

module.exports = { parse, build, read, codePages, expand, SYSTEM_KEY, USER_KEY, CP_KEY, SESSION };
