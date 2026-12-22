// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs a script or a function of the work plan plugin in its Python form and in its Node form on the same input and
 * says where the two differ: the check that a script's Node form does what its Python form does. Where the Python form
 * is not there, it runs the Node form alone and compares what it wrote with the case's expected value: the Node form's
 * output kept from a run in which the two forms agreed.
 *
 *   node test/py-js/compare.js [--keep] [--python <program>] [--expected | --write-expected] [--expected-dir <folder>]
 *                              <case.json>...
 *
 * A case's expected value is test/py-js/expected/<case>.<system>.json (--expected-dir names another folder), one for
 * each system in EXPECTED_ON below, as the Node form's output differs from one system to the next: paths, line ends,
 * the calls a system leaves out. Without --expected or --write-expected, a case whose Python form (the .py the case
 * runs) is there is run in both forms, and one whose Python form is not is compared with its expected value. With
 * --expected, every case is compared with its expected value and Python is not run. With --write-expected, every case
 * is run in both forms and, when they agree, the Node form's output is written as its expected value; a case the two
 * forms disagree on, or one with a part not made because of the Python that runs (python_below, below), gets none and
 * its line says why. A case with no expected value on a system that keeps them differs ("FAIL"); on a system that keeps
 * none (macOS) the case is "skip", as it is not compared. python_below, a version of Python's own reading, applies only
 * where Python runs: an expected value holds every call and is compared whatever Python there is or is not. skip_on
 * applies in every mode: what a system does not run has no expected value there.
 *
 * What is kept as an expected value is what the Node form wrote, put as for the comparison of the two forms (below)
 * with the scripts named as if each with a .js had its .py beside it, so that it reads the same once the .py files are
 * gone; and then with what one machine and one checkout give and another does not put back as a name in braces: the
 * repository's folder as "{REPO}", the system's temporary folder as "{TMP}", the home folder of the user running the
 * check as "{USERHOME}", this machine's name as "{HOSTNAME}" and "{HOST}" (as below), its machine id as "{MACHINE_ID}",
 * the inode of its pid namespace as "{PID_NS}", and on Windows the same in lower case as "{repo}", "{tmp}" and so on.
 *
 * Both forms run from a plugin's own hooks folder, chat/<agent>-plugin/agent-work-plan/hooks/ (run node build/copies.js
 * first), where <name>.py and <name>.js stand side by side with the agent's own plan_agent. Each side gets a root
 * folder of its own, made fresh from the case's files; "{ROOT}" in the case's arguments, standard input and
 * environment is that folder, and in what a side wrote it is put back as "{ROOT}", so the two can be compared.
 * "{ROOT/}" is the same folder written with forward slashes, which a JSON file can hold as it is on Windows too. On
 * Windows the folder in lower case, as os.path.normcase() writes it, is put back as "{root}", so that a side that
 * lowered it and one that did not still differ.
 * "{HOSTNAME}" in the same places, and in the paths of the case's files, is this machine's name as
 * socket.gethostname() gives it, and "{HOST}" the name of its folder under the host's run/ (dirs.js hostName()):
 * the first label of that name, every other character than a letter, digit, _ or - as _, at most 64 characters.
 * HOME is {ROOT}/home unless the case sets it, and on Windows so are USERPROFILE, and APPDATA and LOCALAPPDATA below
 * it. Neither side is given the variables of this check's own environment that name the plugin's, Agent Tower's or an
 * agent's folders or conversation (AGENT_WORK_PLAN_*, AGENT_TOWER_*, CLAUDE*, CODEX_*, OPENCODE_*, XDG_*, and VSCODE_*,
 * ELECTRON_*, HOOK_RUNNER_* and NODE_OPTIONS), only those the case sets, so that a case gives the same wherever it is
 * run from: a test harness's or an agent's own. Python runs as `python3` (--python or PYTHON to change it) with
 * PYTHONDONTWRITEBYTECODE=1 and PYTHONIOENCODING=utf-8 (on Windows Python's pipes are cp1252 otherwise); Node is the
 * program running this check. On Windows a line end of \r\n counts as \n in what either side wrote: Python writes
 * text there with \r\n and the Node scripts with \n, and each side reads the other's. argparse writes the choices of
 * an "invalid choice" error with repr() in some Python releases and with str() in others ("(choose from 'a', 'b')" or
 * "(choose from a, b)"), where the Node scripts write them with repr(): such a list is written without the quotes in
 * what either side wrote. Exit status 0 when every case agrees, 1 when one does not, 2 for a case that cannot be read.
 *
 * The name of one of the plugin's scripts is the one place the two forms differ on purpose: each names the scripts in its
 * own form. A command that runs one, "<python> <hooks>/<name>.py" from Python and "<Agent Tower's launcher>
 * <hooks>/<name>.js" from Node, is put back as "<run <name>>", quoted or not; a launcher with a .py script, or Python
 * with a .js one, is left as it is. On Windows the launcher is a path written with backslashes, which shlex.quote()
 * quotes, where Python here is a bare python3, which it does not: the Node form then asks PowerShell for "& " before
 * the quoted program (plan_common.launcher_quoted()) and the Python form does not, so there the "& " in front of a
 * quoted launcher and the sentence that asks for it ("In PowerShell, put & and a space in front of ...") are taken out
 * of what either side wrote. Any other "<name>.py" or "<name>.js", for a script the hooks folder has a .py of, is
 * put back as "<name>.<script>"; from Node, "<name>.py" only while the folder has no <name>.js yet, as that script still
 * runs only in Python, so a Node script that names another script's Python form once that has a Node one is found.
 *
 * A case is a JSON file:
 *   agent     "claude", "codex", "opencode" or "antigravity": whose hooks folder (default "claude")
 *   dir       a folder under the agent's agent-work-plan/ (e.g. "vendor/skillfind") to take the module or script from
 *             instead of hooks/: there `module` is a dotted name in a package ("skillfind.core", imported as Python
 *             imports it, required as <dir>/skillfind/core.js) and `script` a package run as a program (python -m
 *             <script>, node <dir>/<script>/__main__.js)
 *   files     a folder beside the case copied as each root, or an object { "<path under the root>": "<text>" }
 *   rename    with a folder: { "<path in the folder>": "<path under the root>" }, files moved once copied, so that a
 *             name the repository keeps out of its own paths (not ASCII) can still be tested
 *   env       { NAME: value } added to the environment
 *   mask      [pattern, ...]: regular expressions whose matches in any output or file become "<masked>" on both sides
 *             (a time, a pid)
 *   python_below  "<major>.<minor>": the case is run only when the Python that runs is older than that, as a call's
 *             (below); with a later one it is not run and its line is "skip" rather than "ok" or "FAIL"
 *   skip_on   [<process.platform>, ...]: the case is not run on those systems, as a call's (below), and its line is
 *             "skip"
 *   needs     [<absolute path>, ...]: files of the system the case reads that some machines leave out, as a zone
 *             database without its right/ zones: where one is not there the case is not run and its line is "skip"
 * and for a script:
 *   script    the script's name without .py or .js, e.g. "plan-row"
 *   args      its arguments
 *   stdin     its standard input: a string, or { "file": "<file beside the case>" } (with "bytes": true its bytes as
 *             they are, with no placeholders filled, for input that is not UTF-8), or a value written as JSON
 *   stdin_as  "pipe" (default) or "file": the standard input given through a pipe, or as a file under the root opened
 *             for reading, which is how a here-document reaches a command and what a script that checks whether it was
 *             given input sees
 *   stderr    "exact" (default), "ignore", or "empty": whether both wrote nothing there (a traceback and a stack differ)
 * Compared: exit status, standard output, standard error as `stderr` says, and every file under the root afterwards.
 * Or for functions of a module:
 *   module    the module's name, e.g. "plan_common"
 *   calls     [{ "function": "<name>", "args": [...], "kwargs": { ... } } | { "get": "<name>" }, ...], each made in turn
 *             in one process per side; kwargs is the options object the Node form takes last. A value that cannot be
 *             written as JSON is compared by its kind. An exception is compared by its class name and message, a
 *             TypeError by its class alone: its wording for an argument of the wrong type changes from one Python to
 *             the next. A call with "skip_on": [<process.platform>, ...] is not made on those systems: a path written
 *             for POSIX is a different, unusual path on Windows, where each Python version reads it its own way. A
 *             call with "python_below": "<major>.<minor>" is made only when the Python that runs is older than that:
 *             its reading changed in that version of Python, and the Node form keeps the older one. A call with
 *             "unordered": true returns a list in the order a folder is listed in, which the file system chooses
 *             (os.listdir and glob.glob give no order): its items are compared, and kept as an expected value, in order
 *             of their JSON text.
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
/* The folder of the cases' expected values, the systems they are kept for, and a case's (see above). */
const { EXPECTED, EXPECTED_ON, expectedPath } = require('./expected-values');

const REPO = path.join(__dirname, '..', '..');
const AGENTS = ['claude', 'codex', 'opencode', 'antigravity'];
const hooksOf = (agent) => path.join(REPO, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks');

/* Python's side of a calls case: reads the case's calls on stdin, prints one JSON line of results. It takes its two
   arguments, the folder and the module, out of sys.argv before it imports the module, so that a function that reads
   sys.argv sees none of them: run-event's table() takes sys.argv[1] as the plugin's data folder, and would have Python
   write its bytecode under the plugin's hooks folder in the repository. */
const PY_CALLS = `
import json, sys, importlib
base, name = sys.argv[1], sys.argv[2]
del sys.argv[1:]
sys.path.insert(0, base)
mod = importlib.import_module(name)
def plain(v):
    if isinstance(v, (set, frozenset)):
        return sorted(plain(x) for x in v)
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    if isinstance(v, dict):
        return {str(k): plain(x) for k, x in v.items()}
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if hasattr(v, "pattern") and hasattr(v, "flags"):
        return {"pattern": v.pattern}
    return {"kind": type(v).__name__}
out = []
for c in json.load(sys.stdin):
    try:
        if "get" in c:
            out.append({"value": plain(getattr(mod, c["get"]))})
        else:
            out.append({"value": plain(getattr(mod, c["function"])(*c.get("args", []), **c.get("kwargs", {})))})
    except BaseException as e:
        out.append({"raised": type(e).__name__, "message": str(e)})
print(json.dumps(out))
`;

/* Node's side of a calls case, which takes its two arguments out of process.argv as Python's side does. */
const JS_CALLS = `
const fs = require('fs');
const path = require('path');
const [base, name] = process.argv.splice(1, 2);
const mod = require(path.join(base, ...name.split('.')) + '.js');
const plain = (v) => {
  if (v instanceof Set) return [...v].map(plain).sort();
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof RegExp) return { pattern: v.source };
  if (v && typeof v === 'object' && v.constructor && v.constructor.name === 'PyFloat') return v.value;
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = plain(v[k]); return o; }
  if (['boolean', 'number', 'string'].includes(typeof v)) return v;
  return { kind: typeof v };
};
const out = [];
for (const c of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  try {
    if ('get' in c) out.push({ value: plain(mod[c.get]) });
    else {
      const kw = c.kwargs && Object.keys(c.kwargs).length ? [c.kwargs] : [];
      out.push({ value: plain(mod[c.function](...(c.args || []), ...kw)) });
    }
  } catch (e) { out.push({ raised: (e && (e.name !== 'Error' ? e.name : e.constructor && e.constructor.name)) || 'Error', message: String(e && e.message !== undefined ? e.message : e) }); }
}
process.stdout.write(JSON.stringify(out) + '\\n');
`;

/* Python's side of a script case with a `dir`: the package run as python -m runs it. */
const PY_PACKAGE = `
import runpy, sys
sys.path.insert(0, sys.argv[1])
name = sys.argv[2]
sys.argv = [name] + sys.argv[3:]
runpy.run_module(name, run_name="__main__", alter_sys=True)
`;

/* This machine's name, and the name of its folder under the host's run/ (dirs.js hostName()). */
const HOSTNAME = os.hostname();
const HOST = (HOSTNAME.split('.')[0] || 'localhost').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'localhost';

/* The variables of this check's environment a side is not given (see above): the plugin's, Agent Tower's and the
   agents' own, which would point a script at folders outside the root or name a conversation for it. */
const NOT_INHERITED = /^(?:AGENT_WORK_PLAN_|AGENT_TOWER_|CLAUDE|CODEX_|OPENCODE_|VSCODE_|ELECTRON_|XDG_|HOOK_RUNNER_|NODE_OPTIONS$)/i;

/* The file case `c` runs in the form with extension `ext` ("py" or "js"): its module, its script, or its package's
   __main__. */
function sideFile(c, ext) {
  const hooks = hooksOf(c.agent || 'claude');
  const base = c.dir ? path.join(path.dirname(hooks), ...c.dir.split('/')) : hooks;
  if (c.module) return path.join(base, ...c.module.split('.')) + `.${ext}`;
  return c.dir ? path.join(base, c.script, `__main__.${ext}`) : path.join(hooks, `${c.script}.${ext}`);
}

/* `value` with "{ROOT}", "{HOST}" and "{HOSTNAME}" in every string replaced. */
function fill(value, root) {
  if (typeof value === 'string') {
    return value.split('{ROOT/}').join(root.replace(/\\/g, '/')).split('{ROOT}').join(root)
      .split('{HOSTNAME}').join(HOSTNAME).split('{HOST}').join(HOST);
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, root));
  if (value && typeof value === 'object') { const o = {}; for (const k of Object.keys(value)) o[k] = fill(value[k], root); return o; }
  return value;
}

/* A fresh root for one side, made from the case's files. */
function rootFor(c, caseDir) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'py-js-'));
  fs.mkdirSync(path.join(root, 'home'), { recursive: true });
  if (typeof c.files === 'string') {
    fs.cpSync(path.join(caseDir, c.files), root, { recursive: true });
    for (const [from, to] of Object.entries(c.rename || {})) {
      const dest = path.join(root, fill(to, root));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(path.join(root, from), dest);
    }
  }
  else if (c.files && typeof c.files === 'object') {
    for (const [rel, text] of Object.entries(c.files)) {
      const f = path.join(root, fill(rel, root));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      /* A file given as a value is filled first and written as JSON after, so that a root with backslashes in it
         (Windows) is escaped in the file as JSON escapes it. */
      fs.writeFileSync(f, typeof text === 'string' ? fill(text, root) : `${JSON.stringify(fill(text, root), null, 1)}\n`);
    }
  }
  return root;
}

/* Every file under `root`, as { "<relative path>": "<text>" }, sorted. */
function treeOf(root) {
  const out = {};
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      /* Python's compiled files: __pycache__ beside a module, and pycache, where a script that sets sys.pycache_prefix
         to a folder of its data keeps them (hook_runner.py, from Python 3.8). */
      if (e.isDirectory()) { if (e.name !== '__pycache__' && e.name !== 'pycache') walk(r); } else if (e.isFile()) out[r] = fs.readFileSync(path.join(root, r), 'utf8');
    }
  };
  walk('');
  return out;
}

/* The ways this side's root can appear in what it wrote: as it is, resolved, with forward slashes, and each of those
   as a JSON string holds it (a Windows path's backslashes doubled), longest first. */
function rootForms(root) {
  const forms = new Set();
  for (const r of [fs.realpathSync(root), root]) {
    for (const p of [r, r.replace(/\\/g, '/')]) {
      const once = JSON.stringify(p).slice(1, -1);
      forms.add(p); forms.add(once); forms.add(JSON.stringify(once).slice(1, -1));
    }
  }
  return [...forms].sort((a, b) => b.length - a.length);
}

/* A script run by Python, or by Agent Tower's Node launcher, each word quoted or not. */
const RUNS = [
  /(['"]?)([^\s'"]*\bpython[0-9.]*(?:\.exe)?)\1 (['"]?)([^\s'"]*[\\/])?([A-Za-z0-9_-]+)\.py\3(?![A-Za-z0-9_.-])/g,
  /(['"]?)([^\s'"]*\brun-node(?:\.cmd)?)\1 (['"]?)([^\s'"]*[\\/])?([A-Za-z0-9_-]+)\.js\3(?![A-Za-z0-9_.-])/g,
];

/* On Windows: the "& " in front of a quoted launcher, and the sentence asking PowerShell for it (see above). */
const PS_CALL = /& (?=(['"])[^\s'"]*\b(?:python[0-9.]*(?:\.exe)?|run-node(?:\.cmd)?)\1 )/g;
const PS_ASKED = / In PowerShell, put & and a space in front of (?:either command line|that command line|the command)\./g;

/* The scripts of hooks folder `hooks`: `py`, the names with a .py there, and `js`, those of them with a .js too. */
function scriptsOf(hooks) {
  let names = [];
  try { names = fs.readdirSync(hooks); } catch (_) { /* no folder: no names */ }
  const py = new Set(names.filter((n) => n.endsWith('.py')).map((n) => n.slice(0, -3)));
  return { py, js: new Set([...py].filter((n) => names.includes(`${n}.js`))) };
}

/* A script's name with .py or .js, not inside a longer name. */
const SCRIPT_NAME = /(?<![A-Za-z0-9_.-])([A-Za-z0-9_-]+)\.(py|js)(?![A-Za-z0-9_.-])/g;

/* The list of choices in argparse's "invalid choice" error, and the list with each choice written as str() writes it:
   a choice repr() wrote as '<word>' without its quotes. */
const CHOICES = /\(choose from ([^()\n]*)\)/g;
const unquoted = (list) => list.split(', ').map((c) => (/^'[^'\\]*'$/.test(c) ? c.slice(1, -1) : c)).join(', ');

/* `text` from side `side` ("py" or "js") with this side's root written as "{ROOT}", the plugin's scripts named as
   above (`scripts`, scriptsOf() the case's hooks folder), the choices of an argparse error as str() writes them, and
   the case's masks applied. */
function norm(text, root, masks, side, scripts = { py: new Set(), js: new Set() }) {
  let t = String(text);
  if (process.platform === 'win32') t = t.replace(/\r\n/g, '\n');
  t = t.replace(CHOICES, (all, list) => `(choose from ${unquoted(list)})`);
  for (const form of rootForms(root)) t = t.split(form).join('{ROOT}');
  if (process.platform === 'win32') {
    for (const form of rootForms(root)) if (form.toLowerCase() !== form) t = t.split(form.toLowerCase()).join('{root}');
    t = t.replace(PS_CALL, '').replace(PS_ASKED, '');
  }
  for (const re of RUNS) t = t.replace(re, (all, q1, prog, q2, dir, name) => `<run ${name}>`);
  t = t.replace(SCRIPT_NAME, (all, name, ext) => {
    const own = side === 'py' || ext === 'js' || !scripts.js.has(name);
    return own && scripts.py.has(name) ? `${name}.<script>` : all;
  });
  for (const m of masks) t = t.replace(m, '<masked>');
  return t;
}

/* The scripts of hooks folder `hooks` as an expected value names them: every name with a .js, as if its .py were
   beside it (see above). */
function expectedScriptsOf(hooks) {
  let names = [];
  try { names = fs.readdirSync(hooks); } catch (_) { /* no folder: no names */ }
  const js = new Set(names.filter((n) => n.endsWith('.js')).map((n) => n.slice(0, -3)));
  return { py: js, js };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* What one machine and one checkout give and another does not, as [pattern, name] (see above), read once: the paths
   in each of the ways rootForms() writes a root, longest first, and then this machine's names and ids. */
let MACHINE = null;
function machineForms() {
  if (MACHINE) return MACHINE;
  const windows = process.platform === 'win32';
  const paths = [];
  const addPath = (p, name) => {
    if (typeof p !== 'string' || !p) return;
    let real = p;
    try { real = fs.realpathSync(p); } catch (_) { /* not there: as given */ }
    for (const r of new Set([p, real])) {
      for (const q of [r, r.replace(/\\/g, '/')]) {
        const once = JSON.stringify(q).slice(1, -1);
        for (const f of [q, once, JSON.stringify(once).slice(1, -1)]) {
          paths.push([f, `{${name}}`]);
          if (windows && f.toLowerCase() !== f) paths.push([f.toLowerCase(), `{${name.toLowerCase()}}`]);
        }
      }
    }
  };
  addPath(REPO, 'REPO');
  addPath(os.tmpdir(), 'TMP');
  addPath(os.userInfo().homedir, 'USERHOME');
  if (windows) addPath(process.env.USERPROFILE, 'USERHOME');
  /* A path only where it ends: /tmp is not the start of /tmpfiles. */
  const out = [...new Map(paths.map(([f, n]) => [f, n]))].sort((a, b) => b[0].length - a[0].length)
    .map(([f, n]) => [new RegExp(`(?<![A-Za-z0-9_])${escapeRe(f)}(?![A-Za-z0-9_])`, 'g'), n]);
  const words = [[HOSTNAME, 'HOSTNAME'], [HOST, 'HOST']];
  for (const file of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    let id = '';
    try { id = fs.readFileSync(file, 'utf8').trim(); } catch (_) { /* none */ }
    if (/^[0-9a-fA-F]{32}$/.test(id)) { words.push([id, 'MACHINE_ID']); break; }
  }
  for (const [w, name] of words) {
    if (w.length < 3) continue;
    out.push([new RegExp(`(?<![A-Za-z0-9])${escapeRe(w)}(?![A-Za-z0-9])`, 'g'), `{${name}}`]);
    if (w.toLowerCase() !== w) out.push([new RegExp(`(?<![A-Za-z0-9])${escapeRe(w.toLowerCase())}(?![A-Za-z0-9])`, 'g'), `{${name.toLowerCase()}}`]);
  }
  let ns = '';
  try { ns = fs.readlinkSync('/proc/self/ns/pid'); } catch (_) { /* not Linux */ }
  const inode = /^pid:\[(\d+)\]$/.exec(ns);
  if (inode) out.push([new RegExp(`(?<![0-9])${inode[1]}(?![0-9])`, 'g'), '{PID_NS}']);
  MACHINE = out;
  return out;
}

/* `text` the Node form wrote in a case, as its expected value holds it (see above). */
function normExpected(text, root, masks, hooks) {
  let t = norm(text, root, masks, 'js', expectedScriptsOf(hooks));
  for (const [re, name] of machineForms()) t = t.replace(re, name);
  return t;
}

/* The Python that runs the cases, and its version as [major, minor], read once. */
const PYTHON = { program: process.env.PYTHON || 'python3', version: null };
function pythonVersion() {
  if (PYTHON.version === null) {
    const r = childProcess.spawnSync(PYTHON.program, ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])'], { encoding: 'utf8' });
    PYTHON.version = String(r.stdout || '').trim().split('.').map(Number);
  }
  return PYTHON.version;
}
/* Whether version `v` ([major, minor]) is older than "<major>.<minor>" `than`. */
const older = (v, than) => { const [a, b] = than.split('.').map(Number); return v[0] < a || (v[0] === a && v[1] < b); };
/* The calls of case `c` this system makes: with `withPython`, those the Python that runs makes too (python_below). */
const callsHere = (c, withPython = true) => (c.calls || []).filter((call) => !(Array.isArray(call.skip_on) && call.skip_on.includes(process.platform))
  && !(withPython && typeof call.python_below === 'string' && !older(pythonVersion(), call.python_below)));

function runSide(c, caseDir, side, { python, calls = null }) {
  const root = rootFor(c, caseDir);
  const hooks = hooksOf(c.agent || 'claude');
  const base = c.dir ? path.join(path.dirname(hooks), ...c.dir.split('/')) : hooks;
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!NOT_INHERITED.test(k)) env[k] = v;
  const home = path.join(root, 'home');
  Object.assign(env, { HOME: home, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' });
  if (process.platform === 'win32') {
    Object.assign(env, { USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') });
  }
  Object.assign(env, fill(c.env || {}, root));
  const file = sideFile(c, side === 'py' ? 'py' : 'js');
  if (!fs.existsSync(file)) return { root, missing: file };
  let r;
  if (c.module) {
    const input = JSON.stringify(fill(calls || callsHere(c), root));
    r = side === 'py'
      ? childProcess.spawnSync(python, ['-c', PY_CALLS, base, c.module], { input, env, cwd: root, encoding: 'utf8' })
      : childProcess.spawnSync(process.execPath, ['-e', JS_CALLS, base, c.module], { input, env, cwd: root, encoding: 'utf8' });
  } else {
    let input = '';
    if (typeof c.stdin === 'string') input = fill(c.stdin, root);
    else if (c.stdin && typeof c.stdin === 'object' && typeof c.stdin.file === 'string') {
      input = c.stdin.bytes === true ? fs.readFileSync(path.join(caseDir, c.stdin.file)) : fill(fs.readFileSync(path.join(caseDir, c.stdin.file), 'utf8'), root);
    }
    else if (c.stdin !== undefined) input = JSON.stringify(fill(c.stdin, root));
    const prog = side === 'py' ? python : process.execPath;
    const filled = fill(c.args || [], root);
    const args = side === 'py' && c.dir ? ['-c', PY_PACKAGE, base, c.script, ...filled] : [file, ...filled];
    if (c.stdin_as === 'file') {
      /* Outside the root, so that the file is not among those compared. */
      const given = `${root}.stdin`;
      fs.writeFileSync(given, input);
      const fd = fs.openSync(given, 'r');
      try { r = childProcess.spawnSync(prog, args, { stdio: [fd, 'pipe', 'pipe'], env, cwd: root, encoding: 'utf8' }); } finally { fs.closeSync(fd); fs.rmSync(given, { force: true }); }
    } else r = childProcess.spawnSync(prog, args, { input, env, cwd: root, encoding: 'utf8' });
  }
  if (r.error) return { root, error: r.error.message };
  return { root, code: r.status, stdout: r.stdout, stderr: r.stderr, files: treeOf(root) };
}

/* A TypeError is compared by its class alone (see above). */
const shape = (r) => (r && r.raised === 'TypeError' ? { raised: 'TypeError' } : r);

/* Result `r` of `call` with the items of its list in order of their JSON text when the call is "unordered" (see above). */
function inOrder(call, r) {
  if (!call || call.unordered !== true || !r || !Array.isArray(r.value)) return r;
  const text = (x) => JSON.stringify(sorted(x));
  return { ...r, value: [...r.value].sort((a, b) => (text(a) < text(b) ? -1 : text(a) > text(b) ? 1 : 0)) };
}

/* The differences between the two sides of case `c`, as lines; [] when they agree. `calls` are the calls made. */
function differences(c, py, js, calls = callsHere(c)) {
  const masks = (c.mask || []).map((m) => new RegExp(m, 'g'));
  const scripts = scriptsOf(hooksOf(c.agent || 'claude'));
  const normPy = (t) => norm(t, py.root, masks, 'py', scripts);
  const normJs = (t) => norm(t, js.root, masks, 'js', scripts);
  const out = [];
  for (const [side, r] of [['Python', py], ['Node', js]]) {
    if (r.missing) out.push(`${side}: ${r.missing} is not there`);
    if (r.error) out.push(`${side}: could not run: ${r.error}`);
  }
  if (out.length) return out;
  const say = (what, a, b) => { if (a !== b) out.push(`${what} differs:\n  Python: ${JSON.stringify(a)}\n  Node:   ${JSON.stringify(b)}`); };
  if (c.module) {
    let a;
    let b;
    try { a = JSON.parse(normPy(py.stdout)); } catch (_) { return [`Python's calls did not finish: ${normPy(py.stderr).slice(-2000)}`]; }
    try { b = JSON.parse(normJs(js.stdout)); } catch (_) { return [`Node's calls did not finish: ${normJs(js.stderr).slice(-2000)}`]; }
    calls.forEach((call, i) => say(`call ${i + 1} (${call.get || call.function})`, JSON.stringify(sorted(inOrder(call, shape(a[i])))),
      JSON.stringify(sorted(inOrder(call, shape(b[i]))))));
    return out;
  }
  say('exit status', py.code, js.code);
  say('standard output', normPy(py.stdout), normJs(js.stdout));
  const mode = c.stderr || 'exact';
  if (mode === 'exact') say('standard error', normPy(py.stderr), normJs(js.stderr));
  else if (mode === 'empty') say('standard error being empty', py.stderr === '', js.stderr === '');
  const fa = py.files;
  const fb = js.files;
  for (const f of [...new Set([...Object.keys(fa), ...Object.keys(fb)])].sort()) {
    if (!(f in fa)) out.push(`file ${f}: only Node wrote it`);
    else if (!(f in fb)) out.push(`file ${f}: only Python wrote it`);
    else say(`file ${f}`, normPy(fa[f]), normJs(fb[f]));
  }
  return out;
}

/* `v` with the keys of every object in order, so that two results compare as text. */
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = sorted(v[k]); return o; }
  return v;
}

/* What the Node form wrote in case `c` (`js`, from runSide()), as an expected value holds it: { value }, or { error }
   when it did not run or its calls did not finish. `calls` are the calls made. */
function nodeValue(c, js, calls = callsHere(c, false)) {
  if (js.missing) return { error: `Node: ${js.missing} is not there` };
  if (js.error) return { error: `Node: could not run: ${js.error}` };
  const masks = (c.mask || []).map((m) => new RegExp(m, 'g'));
  const hooks = hooksOf(c.agent || 'claude');
  const n = (text) => normExpected(text, js.root, masks, hooks);
  if (c.module) {
    let b;
    try { b = JSON.parse(n(js.stdout)); } catch (_) { return { error: `Node's calls did not finish: ${n(js.stderr).slice(-2000)}` }; }
    return { value: { calls: b.map((r, i) => sorted(inOrder(calls[i], shape(r)))) } };
  }
  const value = { status: js.code, stdout: n(js.stdout) };
  const mode = c.stderr || 'exact';
  if (mode === 'exact') value.stderr = n(js.stderr);
  else if (mode === 'empty') value.stderr_empty = js.stderr === '';
  value.files = {};
  for (const name of Object.keys(js.files).sort()) value.files[name] = n(js.files[name]);
  return { value: sorted(value) };
}

/* The differences between expected value `want` of case `c` and what the Node form wrote (`got`, nodeValue()'s value), as
   lines; [] when they are the same. `calls` are the calls made. */
function expectedDifferences(c, want, got, calls) {
  if (c.module && want && Array.isArray(want.calls)) want = { ...want, calls: want.calls.map((r, i) => inOrder(calls[i], r)) };
  if (JSON.stringify(sorted(want)) === JSON.stringify(got)) return [];
  const out = [];
  const say = (what, a, b) => {
    const x = JSON.stringify(a);
    const y = JSON.stringify(b);
    if (x !== y) out.push(`${what} differs:\n  expected: ${x}\n  Node:     ${y}`);
  };
  if (c.module) {
    const a = want && Array.isArray(want.calls) ? want.calls : [];
    if (a.length !== got.calls.length) out.push(`the expected value has ${a.length} calls, and ${got.calls.length} were made`);
    calls.forEach((call, i) => say(`call ${i + 1} (${call.get || call.function})`, sorted(a[i]), got.calls[i]));
  } else {
    const w = want && typeof want === 'object' ? want : {};
    say('exit status', w.status, got.status);
    say('standard output', w.stdout, got.stdout);
    say('standard error', w.stderr, got.stderr);
    say('standard error being empty', w.stderr_empty, got.stderr_empty);
    const fa = w.files && typeof w.files === 'object' ? w.files : {};
    const fb = got.files;
    for (const name of [...new Set([...Object.keys(fa), ...Object.keys(fb)])].sort()) {
      if (!(name in fa)) out.push(`file ${name}: only Node wrote it`);
      else if (!(name in fb)) out.push(`file ${name}: only the expected value has it`);
      else say(`file ${name}`, fa[name], fb[name]);
    }
  }
  return out.length ? out : [`the expected value differs: ${JSON.stringify(sorted(want))}`];
}

const USAGE = 'usage: node test/py-js/compare.js [--keep] [--python <program>] [--expected | --write-expected] '
  + '[--expected-dir <folder>] <case.json>...\n';

function main(argv) {
  let keep = false;
  let python = PYTHON.program;
  /* 'auto': both forms where the Python form is there, else the expected value; 'expected'; 'write'. */
  let mode = 'auto';
  let expectedDir = EXPECTED;
  const files = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--keep') keep = true;
    else if (argv[i] === '--python') { python = argv[(i += 1)]; PYTHON.program = python; }
    else if (argv[i] === '--expected' || argv[i] === '--write-expected') {
      const m = argv[i] === '--expected' ? 'expected' : 'write';
      if (mode !== 'auto' && mode !== m) { process.stderr.write('--expected and --write-expected do not go together\n'); return 2; }
      mode = m;
    } else if (argv[i] === '--expected-dir') {
      if (i + 1 >= argv.length) { process.stderr.write(USAGE); return 2; }
      expectedDir = path.resolve(argv[(i += 1)]);
    } else files.push(argv[i]);
  }
  if (!files.length) { process.stderr.write(USAGE); return 2; }
  if (mode === 'write' && !EXPECTED_ON.includes(process.platform)) {
    process.stderr.write(`expected values are kept for ${EXPECTED_ON.join(' and ')} only, not for ${process.platform}\n`);
    return 2;
  }
  const shown = (p) => { const r = path.relative(process.cwd(), p); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : p; };
  let failed = 0;
  const result = (file, diff, how) => {
    if (diff.length) { failed += 1; process.stdout.write(`FAIL  ${file}${how}\n${diff.map((d) => `  ${d.replace(/\n/g, '\n  ')}`).join('\n')}\n`); } else process.stdout.write(`ok    ${file}${how}\n`);
  };
  const done = (sides) => {
    if (keep) process.stdout.write(`      roots: ${sides.map((r) => r.root).join(' ')}\n`);
    else for (const r of sides) fs.rmSync(r.root, { recursive: true, force: true });
  };
  for (const file of files) {
    let c;
    try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { process.stderr.write(`${file}: ${e.message}\n`); return 2; }
    if (c.agent && !AGENTS.includes(c.agent)) { process.stderr.write(`${file}: no agent ${c.agent}\n`); return 2; }
    if (!c.module === !c.script) { process.stderr.write(`${file}: a case names a script or a module\n`); return 2; }
    if (c.python_below !== undefined && !(typeof c.python_below === 'string' && /^\d+\.\d+$/.test(c.python_below))) {
      process.stderr.write(`${file}: python_below is "<major>.<minor>"\n`);
      return 2;
    }
    if (c.skip_on !== undefined && !Array.isArray(c.skip_on)) { process.stderr.write(`${file}: skip_on is a list of systems\n`); return 2; }
    if (Array.isArray(c.skip_on) && c.skip_on.includes(process.platform)) {
      process.stdout.write(`skip  ${file} (not made on ${process.platform})\n`);
      continue;
    }
    if (c.needs !== undefined && !(Array.isArray(c.needs) && c.needs.every((p) => typeof p === 'string' && path.isAbsolute(p)))) {
      process.stderr.write(`${file}: needs is a list of absolute paths\n`);
      return 2;
    }
    const missing = (c.needs || []).filter((p) => !fs.existsSync(p));
    if (missing.length) {
      process.stdout.write(`skip  ${file} (this machine has no ${missing.join(', ')})\n`);
      if (mode === 'write') process.stdout.write('      expected value not written: the case was not made\n');
      continue;
    }
    const dir = path.dirname(path.resolve(file));
    const expected = expectedPath(expectedDir, file);
    if (mode === 'expected' || (mode === 'auto' && !fs.existsSync(sideFile(c, 'py')))) {
      if (!EXPECTED_ON.includes(process.platform)) {
        process.stdout.write(`skip  ${file} (no expected values are kept for ${process.platform})\n`);
        continue;
      }
      let want;
      try { want = JSON.parse(fs.readFileSync(expected, 'utf8')); } catch (e) {
        result(file, [e.code === 'ENOENT' ? `no expected value for ${process.platform}: ${shown(expected)} is not there`
          : `the expected value ${shown(expected)} cannot be read: ${e.message}`], ' (expected value)');
        continue;
      }
      const calls = callsHere(c, false);
      const js = runSide(c, dir, 'js', { python, calls });
      const got = nodeValue(c, js, calls);
      result(file, got.error ? [got.error] : expectedDifferences(c, want, got.value, calls), ' (expected value)');
      done([js]);
      continue;
    }
    if (typeof c.python_below === 'string' && !older(pythonVersion(), c.python_below)) {
      process.stdout.write(`skip  ${file} (made only with a Python older than ${c.python_below}; this one is ${pythonVersion().join('.')})\n`);
      if (mode === 'write') process.stdout.write('      expected value not written: the case was not made\n');
      continue;
    }
    const calls = callsHere(c);
    const py = runSide(c, dir, 'py', { python, calls });
    const js = runSide(c, dir, 'js', { python, calls });
    const diff = differences(c, py, js, calls);
    result(file, diff, '');
    if (mode === 'write') {
      const left = callsHere(c, false).filter((call) => !calls.includes(call));
      let why = '';
      let got = null;
      if (diff.length) why = 'the two forms differ';
      else if (left.length) {
        why = `calls ${left.map((call) => c.calls.indexOf(call) + 1).join(', ')} are made only with an older Python than ${pythonVersion().join('.')}`;
      } else {
        got = nodeValue(c, js, calls);
        if (got.error) why = got.error;
      }
      if (why) process.stdout.write(`      expected value not written: ${why}\n`);
      else {
        fs.mkdirSync(path.dirname(expected), { recursive: true });
        fs.writeFileSync(expected, `${JSON.stringify(got.value, null, 1)}\n`);
        process.stdout.write(`      expected value written: ${shown(expected)}\n`);
      }
    }
    done([py, js]);
  }
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main, differences, fill, hooksOf, norm, PY_CALLS, JS_CALLS, sideFile };
