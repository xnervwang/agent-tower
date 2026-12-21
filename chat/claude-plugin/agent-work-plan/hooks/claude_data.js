// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/claude_data.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Where the work plan plugin keeps Claude Code's plans, and where the supervisors' table is.
 *
 * Claude Code names a plugin's data folder <plugin>-<marketplace> in <config>/plugins/data (<config> being
 * CLAUDE_CONFIG_DIR, else ~/.claude); for Agent Tower's work plan plugin that is NAME. A hook is handed that folder by
 * Claude Code and uses it as it is given.
 *
 * The supervisors' table, the relay folder and their window entries are in the folder SUPERVISORS of Agent Tower's shared
 * folder (supervisors()).
 *
 * Each function takes its parameters in order, or by name in an options object given last ({ env }, { data, env }): a
 * last argument is that object when it is a plain object with at least one key and every key is a parameter name.
 * A call that fits none of the parameters raises the TypeError Python raised for it.
 *
 * Folders are put together as Python's os.path does (posixpath, or ntpath on Windows): the parts are joined as they are
 * given, without the clean-up Node's path.join does, and ~ is the home folder os.path.expanduser finds.
 *
 * Only Node's os module is required, so that a hook can ask this before it decides whether it has anything to do.
 */
const os = require('os');

/* The data folder of the plugin as Agent Tower registers it. */
const NAME = 'agent-work-plan-agent-tower';
/* For tests only: names the folder of the supervisors' table outright. A long-running process keeps the environment it
   was started with, so no running process takes the folder from it. */
const SUPERVISORS_ENV = 'AGENT_TOWER_SUPERVISORS';
/* The folder Agent Tower keeps the supervisors' table in, under its shared folder. */
const SUPERVISORS = 'supervisors';

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}

/* Whether Python takes `v` as true: an empty list or dict is false, as are None, False, 0 and ''. */
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : Boolean(v));

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. Indexed by code point, as
   Python indexes a str. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const i = n.indexOf('\\', 2);
      if (i === -1) return ['', p];
      let j = n.indexOf('\\', i + 1);
      if (j === i + 1) return ['', p];
      if (j === -1) j = c.length;
      return [c.slice(0, j).join(''), c.slice(j).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.join(a, ...parts) for `parts` that are strings. */
function join(a, ...parts) {
  const first = fspath(a);
  if (!WINDOWS) {
    let out = first;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(first);
  for (const b of parts) {
    const [bDrive, bRest] = splitdrive(b);
    if (bRest && SEPS.includes(bRest[0])) {
      if (bDrive || !drive) drive = bDrive;
      rest = bRest;
      continue;
    }
    if (bDrive && bDrive !== drive) {
      if (bDrive.toLowerCase() !== drive.toLowerCase()) {
        drive = bDrive;
        rest = bRest;
        continue;
      }
      drive = bDrive;
    }
    if (rest && !SEPS.includes(rest[rest.length - 1])) rest += '\\';
    rest += bRest;
  }
  if (rest && !SEPS.includes(rest[0]) && drive && drive.slice(-1) !== ':') return `${drive}\\${rest}`;
  return drive + rest;
}

/* os.path.isabs(s). */
function isabs(s) {
  const t = fspath(s);
  if (!WINDOWS) return t.startsWith('/');
  if (t.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(t)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}

/* os.path.expanduser('~'). On POSIX: HOME without its trailing slashes ('/' when nothing is left), else the home folder
   of the user's password entry, else '~'. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else '~'. */
function home() {
  const env = process.env;
  if (WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return join('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let userhome;
  if ('HOME' in env) userhome = env.HOME;
  else {
    try { userhome = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return userhome.replace(/\/+$/, '') || '/';
}

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound to the parameters as Python binds them: in order, then by name from a last options object. */
function bind(fn, names, required, given) {
  const args = [...given];
  const last = args[args.length - 1];
  let named = {};
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) {
      named = last;
      args.pop();
    }
  }
  const out = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(named)) {
    const i = names.indexOf(k);
    if (i < args.length) throw new TypeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = v;
  }
  if (args.length > names.length) {
    const takes = required === names.length ? `${names.length} positional argument${names.length === 1 ? '' : 's'}`
      : `from ${required} to ${names.length} positional arguments`;
    throw new TypeError(`${fn}() takes ${takes} but ${args.length} were given`);
  }
  const missing = names.slice(0, required).filter((k, i) => i >= args.length && !(k in named));
  if (missing.length) {
    const list = missing.map((k) => `'${k}'`);
    const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    throw new TypeError(`${fn}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
  }
  return out.map((v) => (v === undefined ? null : v));
}

/* What Python raised for an attribute a value does not have. */
class AttributeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AttributeError';
  }
}

/* The environment a function reads: `env`, or the process's when it is None. Anything but a mapping raises what Python's
   env.get() raised on it. */
function envOf(env) {
  if (env === null || env === undefined) return process.env;
  if (typeof env !== 'object' || Array.isArray(env)) throw new AttributeError(`'${typeName(env)}' object has no attribute 'get'`);
  return env;
}

const configDir = (env) => {
  const given = envOf(env).CLAUDE_CONFIG_DIR;
  return truthy(given) ? given : join(home(), '.claude');
};
const folderOf = (env) => join(join(configDir(env), 'plugins', 'data'), NAME);
const sharedHome = (env) => {
  const given = envOf(env).AGENT_WORK_PLAN_HOME;
  return truthy(given) ? given : join(home(), '.agent-work-plan');
};
const keptByAgentTower = (env) => {
  const e = envOf(env);
  const given = SUPERVISORS_ENV in e ? e[SUPERVISORS_ENV] : '';
  if (truthy(given) && isabs(given)) return given;
  return join(sharedHome(e), SUPERVISORS);
};

/* The plugin's data folder in `parent`, a <config>/plugins/data folder. */
function folder_in(...given) {
  const [parent] = bind('folder_in', ['parent'], 1, given);
  return join(parent, NAME);
}

/* Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
function config_dir(...given) {
  return configDir(bind('config_dir', ['env'], 0, given)[0]);
}

/* folder_in() for <config>/plugins/data, <config> being config_dir(env). */
function folder(...given) {
  return folderOf(bind('folder', ['env'], 0, given)[0]);
}

/* Agent Tower's shared folder: AGENT_WORK_PLAN_HOME, else ~/.agent-work-plan (its src/files.js sharedHome). */
function shared_home(...given) {
  return sharedHome(bind('shared_home', ['env'], 0, given)[0]);
}

/* The folder of the supervisors' table: SUPERVISORS in Agent Tower's shared folder. SUPERVISORS_ENV, set in a test,
   names it outright. */
function kept_by_agent_tower(...given) {
  return keptByAgentTower(bind('kept_by_agent_tower', ['env'], 0, given)[0]);
}

/* The folder of the supervisors' table, the relay folder and the window entries that go with them
   (kept_by_agent_tower()). `data`, the plugin data folder of the conversation asking, does not change it. */
function supervisors(...given) {
  return keptByAgentTower(bind('supervisors', ['data', 'env'], 0, given)[1]);
}

/* The folder of Claude Code's plans: `data` when given, the plugin data folder of the Claude Code conversation
   asking; else folder(env). */
function claude_plans(...given) {
  const [data, env] = bind('claude_plans', ['data', 'env'], 0, given);
  return truthy(data) ? data : folderOf(env);
}

module.exports = { NAME, SUPERVISORS_ENV, SUPERVISORS, folder_in, config_dir, folder, shared_home, kept_by_agent_tower, supervisors, claude_plans };
