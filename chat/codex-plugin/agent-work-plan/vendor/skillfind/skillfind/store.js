'use strict';
/*
 * Where skillfind keeps its cache, search log and configuration: the port of
 * skillfind/store.py. The cache and the log live in the platform's cache
 * directory; if that cannot be written, a per-user directory under the system
 * temporary directory is used, but only when it is owned by the current user
 * and not readable by others; if neither works, nothing is cached or logged.
 */
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const py = require('./pycompat');
const core = require('./core');

const ospath = py.ospath;

const CACHE_VERSION = 1;
const LOG_MAX_ENTRIES = 1000;
const NO_LOG_ENV = 'SKILLFIND_NO_LOG';
const CACHE_DIR_ENV = 'SKILLFIND_CACHE_DIR';
const CONFIG_ENV = 'SKILLFIND_CONFIG';

const TEMP_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789_';

function _random_name(prefix) {
  const bytes = crypto.randomBytes(8);
  let s = prefix;
  for (const b of bytes) s += TEMP_CHARS[b % TEMP_CHARS.length];
  return s;
}

/* tempfile._mkstemp(dir=directory, prefix=prefix): an exclusively created file, mode 0600. */
function _mkstemp(directory, prefix) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const path = ospath.join(directory, _random_name(prefix));
    try {
      return [fs.openSync(path, 'wx', 0o600), path];
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      if (e.code === 'EACCES' && py.IS_WIN && ospath.isdir(directory)) continue;
      throw e;
    }
  }
  const err = new Error('No usable temporary file name found');
  err.code = 'EEXIST';
  throw err;
}

function _user_tag() {
  let name = null;
  for (const v of ['LOGNAME', 'USER', 'LNAME', 'USERNAME']) {
    if (process.env[v]) {
      name = process.env[v];
      break;
    }
  }
  if (name === null) {
    try {
      name = os.userInfo().username;
    } catch (e) {
      name = 'user';
    }
  }
  return String(name).replace(/[^A-Za-z0-9_.-]/g, '_') || 'user';
}

function _platform_cache_base() {
  if (py.IS_WIN) {
    return process.env.LOCALAPPDATA || ospath.expanduser(ospath.join('~', 'AppData', 'Local'));
  }
  if (process.platform === 'darwin') return ospath.expanduser(ospath.join('~', 'Library', 'Caches'));
  return process.env.XDG_CACHE_HOME || ospath.expanduser(ospath.join('~', '.cache'));
}

function _writable(directory) {
  try {
    fs.mkdirSync(directory, { recursive: true });
    const [fd, probe] = _mkstemp(directory, '.probe-');
    fs.closeSync(fd);
    fs.unlinkSync(probe);
    return true;
  } catch (e) {
    return false;
  }
}

/*
 * True when `directory` is owned by this user and closed to everyone else. Only
 * meaningful on POSIX; on Windows the temporary directory is already per user.
 */
function private_dir_ok(directory) {
  if (typeof process.geteuid !== 'function') return true;
  let st;
  try {
    st = fs.lstatSync(directory);
  } catch (e) {
    return false;
  }
  if (!ospath.isdir(directory) || st.isSymbolicLink()) return false;
  return st.uid === process.geteuid() && (st.mode & 0o077) === 0;
}

/* tempfile._gettempdir(): the first candidate a file can be created in, or null. */
let tempdirMemo;
function _gettempdir() {
  if (tempdirMemo !== undefined) return tempdirMemo;
  const candidates = [];
  for (const v of ['TMPDIR', 'TEMP', 'TMP']) if (process.env[v]) candidates.push(process.env[v]);
  if (py.IS_WIN) {
    candidates.push(ospath.expanduser('~\\AppData\\Local\\Temp'));
    if (process.env.SYSTEMROOT !== undefined) candidates.push(process.env.SYSTEMROOT + '\\Temp');
    candidates.push('c:\\temp', 'c:\\tmp', '\\temp', '\\tmp');
  } else {
    candidates.push('/tmp', '/var/tmp', '/usr/tmp');
  }
  let cwd = null;
  try {
    cwd = process.cwd();
  } catch (e) {
    cwd = null;
  }
  candidates.push(cwd === null ? '.' : cwd);
  tempdirMemo = null;
  for (let dir of candidates) {
    if (dir !== '.') dir = ospath.abspath(dir);
    for (let attempt = 0; attempt < 100; attempt++) {
      const name = ospath.join(dir, _random_name(''));
      let fd;
      try {
        fd = fs.openSync(name, 'wx', 0o600);
      } catch (e) {
        if (e.code === 'EEXIST') continue;
        if (e.code === 'EACCES' && py.IS_WIN && ospath.isdir(dir)) continue;
        break;
      }
      try {
        try {
          try {
            fs.writeSync(fd, 'blat');
          } finally {
            fs.closeSync(fd);
          }
        } finally {
          fs.unlinkSync(name);
        }
      } catch (e) {
        break;
      }
      tempdirMemo = dir;
      return dir;
    }
  }
  return tempdirMemo;
}

function _temp_fallback() {
  const base = _gettempdir();
  if (base === null) return null; // no temporary directory can be written, as in a read-only sandbox
  const directory = ospath.join(base, 'skillfind-' + _user_tag());
  try {
    fs.mkdirSync(directory, 0o700);
  } catch (e) {
    if (e.code !== 'EEXIST') return null;
  }
  if (!private_dir_ok(directory)) return null;
  return _writable(directory) ? directory : null;
}

/* The directory for the cache and the log, or null when nothing can be written. */
function cache_dir() {
  const override = process.env[CACHE_DIR_ENV];
  if (override) return _writable(override) ? override : null;
  const primary = ospath.join(_platform_cache_base(), 'skillfind');
  if (_writable(primary)) return primary;
  return _temp_fallback();
}

function config_path() {
  const override = process.env[CONFIG_ENV];
  if (override) return override;
  let base;
  if (py.IS_WIN) base = process.env.APPDATA || ospath.expanduser(ospath.join('~', 'AppData', 'Roaming'));
  else base = process.env.XDG_CONFIG_HOME || ospath.expanduser(ospath.join('~', '.config'));
  return ospath.join(base, 'skillfind', 'config.json');
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof py.PyFloat);
}

/* The user's configuration; missing or unreadable files give the defaults. */
function load_config() {
  let data = load_json(config_path());
  if (!isObject(data)) data = {};
  const exclude = data.exclude;
  return { exclude: Array.isArray(exclude) ? exclude.map(py.py_str) : [] };
}

function load_json(path) {
  try {
    return py.json_loads(py.read_text(path));
  } catch (e) {
    return null;
  }
}

function _replace_file(tmp, path) {
  fs.renameSync(tmp, path);
}

/* Write `data` as JSON through a temporary file and an atomic rename. Errors are ignored. */
function save_json(path, data) {
  let tmp = null;
  try {
    const made = _mkstemp(ospath.dirname(path), '.tmp-');
    tmp = made[1];
    try {
      fs.writeSync(made[0], py.json_dumps(data, { ensure_ascii: false, separators: [',', ':'] }));
    } finally {
      fs.closeSync(made[0]);
    }
    _replace_file(tmp, path);
    tmp = null;
  } catch (e) {
    /* ignored, as in the Python version */
  } finally {
    if (tmp) {
      try {
        fs.unlinkSync(tmp);
      } catch (e) {
        /* ignored */
      }
    }
  }
}

/*
 * Parsed skill files keyed by real path, reused while size and mtime stay the
 * same. An entry is dropped only when its file no longer exists, so searching
 * one list of skills never evicts the entries another list put there.
 */
class ContentCache {
  constructor(directory) {
    this.path = directory ? ospath.join(directory, ContentCache.FILE) : null;
    this.files = Object.create(null);
    this.changed = false;
    const data = this.path ? load_json(this.path) : null;
    if (
      isObject(data) &&
      py.numbers_equal(data.version, CACHE_VERSION) &&
      py.numbers_equal(data.analyzer, core.ANALYZER_VERSION) &&
      isObject(data.files)
    ) {
      this.files = data.files;
    }
  }

  static stamp(path) {
    const st = fs.statSync(path, { bigint: true });
    const size = Number.isSafeInteger(Number(st.size)) ? Number(st.size) : st.size;
    const mtime = Number.isSafeInteger(Number(st.mtimeNs)) ? Number(st.mtimeNs) : st.mtimeNs;
    return [size, mtime];
  }

  get(real, stamp) {
    const entry = Object.prototype.hasOwnProperty.call(this.files, real) ? this.files[real] : undefined;
    if (isObject(entry) && py.object_keys(entry).length && _stamps_equal(entry.stamp, stamp)) return entry;
    return null;
  }

  put(real, stamp, entry) {
    const pairs = py.object_keys(entry).filter((k) => k !== 'stamp').map((k) => [k, entry[k]]);
    const hadStamp = py.object_keys(entry).includes('stamp');
    let stored;
    if (hadStamp) {
      stored = py.ordered_object(py.object_keys(entry).map((k) => [k, k === 'stamp' ? stamp : entry[k]]));
    } else {
      stored = py.ordered_object(pairs.concat([['stamp', stamp]]));
    }
    this.files[real] = stored;
    this.changed = true;
    return stored;
  }

  save() {
    if (!this.path) return;
    const gone = py.object_keys(this.files).filter((p) => !ospath.exists(p));
    for (const p of gone) delete this.files[p];
    if (this.changed || gone.length) {
      save_json(
        this.path,
        py.ordered_object([
          ['version', CACHE_VERSION],
          ['analyzer', core.ANALYZER_VERSION],
          ['files', this.files],
        ])
      );
      this.changed = false;
    }
  }
}
ContentCache.FILE = 'content.json';

function _stamps_equal(a, b) {
  return (
    Array.isArray(a) && a.length === b.length && a.every((x, i) => py.numbers_equal(x, b[i]))
  );
}

function logging_disabled() {
  const value = process.env[NO_LOG_ENV] || '';
  return !!value && !['0', 'false', 'no'].includes(py.lower(py.strip(value)));
}

function log_path(directory) {
  return directory ? ospath.join(directory, 'searches.jsonl') : null;
}

/* Lines of a text file as Python's readlines() returns them, with universal newlines. */
function _read_lines(path) {
  const text = py.read_text(path);
  return text.match(/[^\n]*\n|[^\n]+$/g) || [];
}

/* Append one search to the log and keep only the last `limit` entries. */
function append_log(directory, keywords, results, { limit = LOG_MAX_ENTRIES } = {}) {
  const path = log_path(directory);
  if (!path) return;
  const entry = py.ordered_object([
    ['time', new py.PyFloat(py.py_round(Date.now() / 1000, 3))],
    ['keywords', Array.from(keywords)],
    ['results', results.map((r) => [r.name, new py.PyFloat(py.py_round(r.score, 3))])],
  ]);
  let lines;
  try {
    fs.appendFileSync(path, py.json_dumps(entry, { ensure_ascii: false }) + py.LINESEP, { encoding: 'utf8' });
    lines = _read_lines(path);
  } catch (e) {
    return;
  }
  if (lines.length > limit) {
    let tmp = null;
    try {
      const made = _mkstemp(directory, '.tmp-');
      tmp = made[1];
      try {
        fs.writeSync(made[0], py.text_out(lines.slice(-limit).join('')));
      } finally {
        fs.closeSync(made[0]);
      }
      _replace_file(tmp, path);
      tmp = null;
    } catch (e) {
      /* ignored */
    } finally {
      if (tmp) {
        try {
          fs.unlinkSync(tmp);
        } catch (e) {
          /* ignored */
        }
      }
    }
  }
}

function read_log(directory) {
  const path = log_path(directory);
  const out = [];
  if (!path) return out;
  let lines;
  try {
    lines = _read_lines(path);
  } catch (e) {
    return out;
  }
  for (const line of lines) {
    try {
      out.push(py.json_loads(line));
    } catch (e) {
      continue;
    }
  }
  return out;
}

module.exports = {
  CACHE_VERSION,
  LOG_MAX_ENTRIES,
  NO_LOG_ENV,
  CACHE_DIR_ENV,
  CONFIG_ENV,
  _user_tag,
  _platform_cache_base,
  _writable,
  private_dir_ok,
  _gettempdir,
  _temp_fallback,
  cache_dir,
  config_path,
  load_config,
  load_json,
  save_json,
  ContentCache,
  logging_disabled,
  log_path,
  append_log,
  read_log,
};
