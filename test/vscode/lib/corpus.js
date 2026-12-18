// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation corpus as the home folder of a window test (test/vscode/run.js and test/vscode/chat/run.js): a folder
 * made beforehand that holds what a user's home folder holds of the agents and of Agent Tower (Claude Code's
 * .claude/projects, Codex's .codex/sessions, OpenCode's data folder, Agent Tower's and the work plan's folders), and a
 * manifest.json that says what is in it. The run copies it into its own temporary root and uses the copy as the window's
 * home, so the folder given is never changed and two runs can use it at once.
 *
 * Given with --corpus <folder> or AGENT_TOWER_TEST_CORPUS=<folder> (given()); with neither, a run goes as before.
 *
 * manifest.json, at the corpus folder's top (it is not copied into the home folder):
 *   format      1
 *   home        the absolute path the corpus was written for. Every absolute path in its files under that folder, and
 *               every Claude Code project folder named after one (sessions.js: each character that is not a letter or a
 *               digit becomes '-'), is moved to the copy's path as it is copied (relocate()), in text files only: a
 *               binary file that holds the old path is counted in `binary` and left as it is.
 *   folders     the absolute paths of the workspace folders the conversations were started in, under `home` or not;
 *               a window of the run opens the first. A folder under `home` moves with it; one outside is made if missing.
 *   seed        what the corpus was made from, so that a failure can be made again elsewhere
 *   counts      { claude, codex, opencode }: how many conversations of each agent
 *   shapes      { <shape>: { claude: [id], codex: [id], opencode: [id] } }: the ids of each shape (SHAPES names those the
 *               window steps read); an agent with none can be left out
 *   listed      optional, { <folder>: { claude, codex, opencode } }: how many rows the session list should show for each
 *               agent in that folder once it has listed all of them
 *   seconds     how long making it took
 * Any other field is kept and ignored. A folder without manifest.json is taken as a home folder as it is.
 */
const fs = require('fs');
const path = require('path');

const ENV = 'AGENT_TOWER_TEST_CORPUS';
const MANIFEST = 'manifest.json';
const FORMAT = 1;
/* The shapes the window steps read from `shapes`. A corpus may name more. */
const SHAPES = Object.freeze(['compacted', 'prose-tool-tail', 'stop-hook-tail', 'mid-turn', 'subagent', 'bg-job', 'empty',
  'archived', 'pinned', 'grouped', 'colored', 'plain']);
/* A text file is one with no NUL byte in its first SNIFF bytes. */
const SNIFF = 8192;

/* The corpus folder this run was given: --corpus in `argv` (taken out of it) before AGENT_TOWER_TEST_CORPUS; '' for none. */
function given(argv = [], env = process.env) {
  const i = argv.indexOf('--corpus');
  if (i >= 0) {
    const v = argv[i + 1] || '';
    argv.splice(i, 2);
    if (!v) throw new Error('--corpus needs a folder');
    return path.resolve(v);
  }
  return env[ENV] ? path.resolve(env[ENV]) : '';
}

/* The name Claude Code gives the project folder of `cwd` (src/engines/claude/sessions.js). */
const projectName = (cwd) => String(cwd || '').replace(/[^a-zA-Z0-9]/g, '-');

/* The manifest of corpus folder `dir`, checked; null when it has none. */
function readManifest(dir) {
  const file = path.join(dir, MANIFEST);
  if (!fs.existsSync(file)) return null;
  let m;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} does not parse: ${e.message}`); }
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`${file} is not an object`);
  if (m.format !== FORMAT) throw new Error(`${file} has format ${JSON.stringify(m.format)}; this run reads format ${FORMAT}`);
  if (m.home !== undefined && (typeof m.home !== 'string' || !path.isAbsolute(m.home))) throw new Error(`${file}: home is not an absolute path`);
  if (m.folders !== undefined && (!Array.isArray(m.folders) || m.folders.some((f) => typeof f !== 'string' || !path.isAbsolute(f)))) {
    throw new Error(`${file}: folders is not a list of absolute paths`);
  }
  if (m.shapes !== undefined && (typeof m.shapes !== 'object' || Array.isArray(m.shapes) || !m.shapes)) throw new Error(`${file}: shapes is not an object`);
  return m;
}

/* Each file and folder under `root`, deepest first, as paths relative to it; links are listed, not followed. */
function walk(root) {
  const out = [];
  const go = (rel) => {
    let names = [];
    try { names = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const r = rel ? path.join(rel, d.name) : d.name;
      if (d.isDirectory()) go(r);
      out.push({ rel: r, dir: d.isDirectory(), file: d.isFile() });
    }
  };
  go('');
  return out;
}

/* `s` with each of `pairs` ([from, to]) replaced. */
const swap = (s, pairs) => pairs.reduce((v, [a, b]) => (a && v.includes(a) ? v.split(a).join(b) : v), s);

/*
 * Moves the corpus at `root`, written for home `from`, to home `to`: in the text of each text file, `from` (and its
 * JSON-escaped form where that differs) becomes `to`; in each file or folder name, Claude Code's project name of `from`
 * becomes that of `to`. Modification times are kept. Returns { rewritten, renamed, binary, long } counts, `long` being
 * names over Claude Code's 200 characters, which it would have cut and hashed.
 */
function relocate(root, from, to) {
  const out = { rewritten: 0, renamed: 0, binary: 0, long: 0 };
  if (!from || path.resolve(from) === path.resolve(to)) return out;
  const text = [[from, to]];
  const esc = (s) => JSON.stringify(s).slice(1, -1);
  if (esc(from) !== from) text.unshift([esc(from), esc(to)]);
  const names = [[projectName(from), projectName(to)]];
  const needle = Buffer.from(from);
  for (const e of walk(root)) {
    const abs = path.join(root, e.rel);
    if (e.file) {
      let buf;
      try { buf = fs.readFileSync(abs); } catch (_) { continue; }
      if (buf.indexOf(needle) >= 0 || (text.length > 1 && buf.indexOf(Buffer.from(text[0][0])) >= 0)) {
        if (buf.subarray(0, SNIFF).includes(0)) out.binary++;
        else {
          const st = fs.statSync(abs);
          fs.writeFileSync(abs, swap(buf.toString('utf8'), text));
          fs.utimesSync(abs, st.atime, st.mtime);
          out.rewritten++;
        }
      }
    }
    const base = path.basename(e.rel);
    const next = swap(base, names);
    if (next !== base) {
      if (next.length > 200) out.long++;
      const st = fs.lstatSync(abs);
      const dest = path.join(path.dirname(abs), next);
      fs.renameSync(abs, dest);
      if (!st.isSymbolicLink()) fs.utimesSync(dest, st.atime, st.mtime);
      out.renamed++;
    }
  }
  return out;
}

/* Whether `p` is `dir` or under it. */
const under = (p, dir) => { const r = path.resolve(p), d = path.resolve(dir); return r === d || r.startsWith(d + path.sep); };

/*
 * Copies corpus folder `dir` into `home`, which must not exist yet or be empty, and moves it to that path when its
 * manifest was written for another. Returns { manifest, home, from, folders, seconds, ...relocate()'s counts }, `from`
 * being the home it was written for ('' when the manifest names none) and `folders` the manifest's folders as they are
 * for this home, each made if missing.
 */
function install(dir, home) {
  const t0 = Date.now();
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`the corpus ${dir} is not a folder`);
  if (under(home, dir) || under(dir, home)) throw new Error(`the corpus ${dir} and the home folder ${home} overlap`);
  if (fs.existsSync(home) && fs.readdirSync(home).length) throw new Error(`the home folder ${home} is not empty`);
  const manifest = readManifest(dir);
  fs.mkdirSync(home, { recursive: true });
  for (const n of fs.readdirSync(dir)) {
    if (n === MANIFEST) continue;
    fs.cpSync(path.join(dir, n), path.join(home, n), { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
  }
  const from = manifest && manifest.home ? path.resolve(manifest.home) : '';
  const moved = relocate(home, from, home);
  const c = { manifest, home: path.resolve(home), from };
  const folders = ((manifest && manifest.folders) || []).map((f) => movedPath(c, f));
  for (const f of folders) fs.mkdirSync(f, { recursive: true });
  return { ...c, folders, seconds: (Date.now() - t0) / 1000, ...moved };
}

/* Path `p` of the corpus as it is in its copy `c` (install()'s result): moved to the copy's home when it was under the
   home the corpus was written for. */
function movedPath(c, p) {
  return c.from && under(p, c.from) ? path.join(c.home, path.relative(c.from, p)) : path.resolve(p);
}

/* The manifest's `listed` counts of folder `folder` of copy `c`, or null when it gives none. */
function listedIn(c, folder) {
  const l = c.manifest && c.manifest.listed;
  if (!l || typeof l !== 'object') return null;
  for (const [k, v] of Object.entries(l)) if (path.isAbsolute(k) && movedPath(c, k) === path.resolve(folder) && v && typeof v === 'object') return v;
  return null;
}

/*
 * The variables that point every folder of the agents and of Agent Tower into `home`, as a user who sets none of them
 * has them: Claude Code's folder is ~/.claude when CLAUDE_CONFIG_DIR is unset, so that one is left out (`unset` lists
 * it), and Agent Tower's host, chat and work plan folders follow HOME the same way.
 */
function envOf(home, platform = process.platform) {
  const set = { HOME: home, CODEX_HOME: path.join(home, '.codex') };
  if (platform === 'win32') Object.assign(set, { USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') });
  else Object.assign(set, { XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share'),
    XDG_STATE_HOME: path.join(home, '.local', 'state'), XDG_CACHE_HOME: path.join(home, '.cache') });
  return { set, unset: ['CLAUDE_CONFIG_DIR', 'AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_HOST_HOME', 'AGENT_WORK_PLAN_HOME', 'OPENCODE_CONFIG_DIR'] };
}

/* The ids of `shape` for `agent` in manifest `m`, [] when it has none. */
function idsOf(m, shape, agent) {
  const s = m && m.shapes && m.shapes[shape];
  const ids = s && Array.isArray(s[agent]) ? s[agent] : [];
  return ids.filter((x) => typeof x === 'string' && x);
}

/*
 * How far Codex has built its state database in `home` (<home>/.codex/state_<n>.sqlite, table backfill_state): the
 * corpus has Codex's rollouts and no database, and the first codex program to start on the home builds it from them,
 * in a second or two, while any other started meanwhile waits for it. A program killed while it builds, as a window's
 * is when the window reloads, leaves the build marked running: every codex program after it waits 30 s for it and
 * exits, Agent Tower's and Codex's own extension's alike, and lists nothing until Codex takes the build up again.
 * Promise of the status Codex records ('complete' once it is built, 'running' while it is being built or was left so),
 * or '' while there is no database or it cannot be read.
 */
async function codexBuild(home) {
  const db = require(path.join(__dirname, '..', '..', '..', 'src', 'engines', 'codex', 'state-db.js'));
  const file = db.stateDbOf(path.join(home, '.codex'));
  if (!file) return '';
  const rows = await db.query(file, 'select status from backfill_state').catch(() => null);
  return Array.isArray(rows) && rows[0] && typeof rows[0].status === 'string' ? rows[0].status : '';
}

/* One line on corpus `c` (install()'s result) for a run's log. */
function said(dir, c) {
  const m = c.manifest || {};
  const counts = m.counts ? Object.entries(m.counts).map(([k, v]) => `${v} ${k}`).join(', ') : 'no manifest';
  return `corpus ${dir} (${counts}${m.seed !== undefined ? `, seed ${m.seed}` : ''}) copied in ${c.seconds.toFixed(1)} s`
    + (c.rewritten || c.renamed ? `, moved to this home: ${c.rewritten} files rewritten, ${c.renamed} names changed` : '')
    + (c.binary ? `, ${c.binary} binary files left with the old path` : '') + (c.long ? `, ${c.long} names over 200 characters` : '');
}

module.exports = { ENV, MANIFEST, FORMAT, SHAPES, given, readManifest, relocate, install, movedPath, listedIn, envOf, idsOf, projectName, said, codexBuild };
